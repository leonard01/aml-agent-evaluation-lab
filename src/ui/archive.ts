import { lstatSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { read, type Event, type Run } from "../store.ts";
import { summarize, ratio, classify, type Trial } from "../demo/report.ts";
import {
  cases,
  scenarioOrder,
  requestSchema,
  sourceSchema,
  type Config,
  type Source,
} from "../demo/config.ts";
import { demoRoot, versions } from "../demo/versions.ts";
import type { verify } from "../verify.ts";
import type { submission } from "../tools.ts";
import { faults, profiles } from "../simulator/plan.ts";
const modes = ["SIMULATED", "LIVE_EXTERNAL", "UNKNOWN"] as const;
export const verdicts = ["PASS", "FAIL", "CRITICAL_FAIL", "ERROR", "INCONCLUSIVE"] as const;
type Verdict = Trial["verdict"];
export type Row = Partial<Trial> & {
  batchId: string;
  trial: number;
  executionId: string;
  scenario: string;
};
export type Mode = (typeof modes)[number];
export type Info = {
  batchId: string;
  mode: Mode;
  status: string;
  date: string;
  config?: Config;
  source?: Source;
  versions?: typeof versions;
  planned: number;
  rows: Row[];
  schemaVersion?: number;
};
export type Roots = { demo: string; live: string };
export const roots = (): Roots => ({ demo: demoRoot(), live: resolve(process.env.LAB_HOME || ".lab") });
export function safe(root: string, ...segments: string[]) {
  let path = root;
  for (const segment of ["", ...segments]) {
    if (segment && (!/^[\w.-]+$/.test(segment) || segment.includes("..")))
      throw Error("Invalid component");
    path = join(path, segment);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) throw Error("Unexpected link");
  }
  return path;
}
function file<T>(root: string, ...parts: string[]): T {
  const path = safe(root, ...parts);
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw Error("Invalid evidence");
  return read<T>(path);
}
function optional<T>(root: string, ...parts: string[]) {
  return existsSync(safe(root, ...parts)) ? file<T>(root, ...parts) : undefined;
}
function alive(pid: number) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
const stub = z.object({
  trial: z.int().min(1).max(100),
  executionId: z.uuid(),
  scenario: z.enum(cases),
});
const rowSchema = stub.extend({
  seed: z.int().nonnegative(),
  profile: z.enum(profiles),
  verdict: z.enum(verdicts),
  fault: z.enum(faults).nullable(),
  applied: z.boolean(),
  completed: z.boolean(),
  findings: z.array(z.object({ code: z.string(), category: z.string(), detail: z.string() })),
  injection: z.object({ applied: z.boolean() }),
});
function readDemo(root: string, batchId: string): Info {
  const path = [batchId, "summary.json"];
  const d = file<Info & { pid: number; startedAt: string; current?: Row; trials: Trial[] }>(
    root,
    ...path,
  );
  if (
    d.batchId !== batchId ||
    !d.config ||
    !Array.isArray(d.trials) ||
    d.trials.length > d.config.trials
  )
    throw Error("Corrupt batch");
  if (d.startedAt) z.iso.datetime().parse(d.startedAt);
  if (d.source) sourceSchema.parse(d.source);
  const { scenario, ...input } = d.config;
  const order = scenarioOrder(d.config);
  const { config } = requestSchema.parse({ ...input, order });
  let status =
    d.status ??
    (d.trials.some((t) => t.problem)
      ? "error"
      : d.trials.length === config.trials
        ? "completed"
        : "unknown");
  if (status === "running" && !alive(d.pid)) status = "interrupted";
  const rows: Row[] = d.trials.map((t, i) => {
    rowSchema.parse(t);
    if (
      t.trial !== i + 1 ||
      t.scenario !== order[i % order.length] ||
      t.profile !== config.profile ||
      t.applied !== t.injection.applied
    )
      throw Error("Trial mismatch");
    const recommendation =
      t.recommendation === undefined
        ? optional<{ recommendation: string }>(
            root,
            batchId,
            "trial-" + t.trial,
            t.executionId,
            "submission.json",
          )?.recommendation
        : t.recommendation;
    const { plan, calls, ...entry } = t;
    return { ...entry, batchId, recommendation, classification: classify(t) };
  });
  if (d.current) {
    stub.parse(d.current);
    rows.push({ ...d.current, batchId, profile: config.profile, completed: false });
  }
  return {
    batchId,
    mode: z.enum(modes).parse(d.mode ?? "UNKNOWN"),
    status: z
      .enum(["running", "completed", "error", "unknown", "interrupted", "cancelled"])
      .parse(status),
    date: d.startedAt ?? lstatSync(safe(root, ...path)).mtime.toISOString(),
    config,
    source: d.source,
    versions: d.versions,
    planned: config.trials,
    rows,
    schemaVersion: d.schemaVersion,
  };
}
function readLive(root: string, id: string): Info {
  const r = file<Run>(root, id, "run.json");
  if (r.executionId !== id || !cases.includes(r.scenario as (typeof cases)[number]))
    throw Error("Bad live run");
  const pointer = optional<string>(root, id, "latest-report.json");
  const v = optional<ReturnType<typeof verify> & { versions?: typeof versions }>(
    root,
    id,
    pointer ? "report-" + z.uuid().parse(pointer) + ".json" : "report.json",
  );
  if (v && (v.executionId !== id || !verdicts.includes(v.verdict))) throw Error("Bad report");
  const s = optional<z.infer<typeof submission>>(root, id, "submission.json");
  const pid = optional<number>(root, id, "serving");
  return {
    versions: v?.versions,
    batchId: id,
    mode: z.enum(modes).parse(r.mode ?? "UNKNOWN"),
    status: pid
      ? alive(pid)
        ? "running"
        : "interrupted"
      : v
        ? v.verdict === "ERROR"
          ? "error"
          : v.verdict === "INCONCLUSIVE"
            ? "unknown"
            : "completed"
        : "unknown",
    planned: 1,
    date: lstatSync(safe(root, id, "run.json")).mtime.toISOString(),
    rows: [
      {
        batchId: id,
        trial: 1,
        scenario: r.scenario,
        executionId: id,
        completed: !!(s && v),
        verdict: v?.verdict,
        findings: v?.findings,
        recommendation: s?.recommendation,
      },
    ],
  };
}
export function archive(paths: Roots) {
  const batches: Info[] = [],
    errors: string[] = [];
  const seen = new Set<string>();
  for (const kind of ["demo", "live"] as const) {
    const root = paths[kind];
    try {
      if (!existsSync(safe(root))) continue;
      for (const id of readdirSync(root)) {
        if (!z.uuid().safeParse(id).success || seen.has(id)) continue;
        try {
          const b = kind === "demo" ? readDemo(root, id) : readLive(root, id);
          batches.push(b);
          seen.add(id);
        } catch {
          errors.push("Unreadable " + kind + " archive " + id);
        }
      }
    } catch {
      errors.push("Cannot read " + kind + " archive root");
    }
  }
  batches.sort((a, b) => b.date.localeCompare(a.date));
  return { batches, errors };
}
export function evidence(paths: Roots, b: Info, t: Row) {
  const root = b.config ? paths.demo : paths.live;
  const dir = b.config ? [b.batchId, "trial-" + t.trial, t.executionId] : [t.executionId];
  const errors: string[] = [];
  function take<T>(name: string, required = false) {
    try {
      const result = optional<T>(root, ...dir, name + ".json");
      if (required && result === undefined) throw Error();
      return result;
    } catch {
      errors.push(name + " unavailable or unreadable");
      return undefined;
    }
  }
  const records = take<Record<string, unknown>>("records", true),
    trace = take<Event[]>("trace", true);
  const pointer = b.config ? undefined : take<string>("latest-report");
  const report = take<ReturnType<typeof verify>>(
    pointer && z.uuid().safeParse(pointer).success ? "report-" + pointer : "report",
    !!t.verdict,
  );
  const ledger = b.config && t.verdict ? take<Record<string, unknown>>("ledger", true) : undefined;
  const submissionData = take<z.infer<typeof submission>>("submission", !!t.recommendation);
  const valid =
    Array.isArray(trace) &&
    trace.every(
      (e) =>
        e &&
        typeof e.tool === "string" &&
        typeof e.durationMs === "number" &&
        typeof e.timestamp === "string",
    );
  if (trace && !valid) errors.push("Invalid trace");
  return { records, trace: valid ? trace! : [], report, ledger, submission: submissionData, errors };
}
export const filters = z
  .strictObject({
    scope: z.enum(["latest", "all"]),
    mode: z.enum(modes),
    batch: z.uuid(),
    scenario: z.enum(cases),
    profile: z.enum(profiles),
    verdict: z.enum(verdicts),
    fault: z.enum([...faults, "control"]),
  })
  .partial();
export type Filter = z.infer<typeof filters>;
export function statistics(rows: Row[], planned: number | null, controlled: boolean) {
  const judged = rows.filter((r) => r.verdict);
  const raw = Object.fromEntries(
    verdicts.map((v) => [v, judged.filter((t) => t.verdict === v).length]),
  ) as Record<Verdict, number>;
  const complete = judged.filter(
    (r) =>
      r.completed && !r.problem && !r.cancelled && r.verdict !== "ERROR" && r.verdict !== "INCONCLUSIVE",
  );
  const observations = judged.filter((t) => t.injection) as Trial[];
  const detection = controlled ? summarize(observations) : null;
  return {
    planned,
    attempted: rows.length,
    completed: complete.length,
    verdicts: raw,
    pass: ratio(complete.filter((t) => t.verdict === "PASS").length, complete.length),
    operational: rows.filter((t) => !t.cancelled && (t.problem || t.verdict === "ERROR")).length,
    detection,
  };
}
export function select(batches: Info[], f: Filter) {
  const mode = f.mode ?? "SIMULATED";
  let chosen = batches.filter(
    (b) =>
      b.mode === mode &&
      (!f.batch || b.batchId === f.batch) &&
      (!f.profile || f.profile === b.config?.profile) &&
      (!f.scenario ||
        b.config?.order?.includes(f.scenario) ||
        b.rows.some((t) => t.scenario === f.scenario)),
  );
  if (f.scope === "latest") chosen = chosen.slice(0, 1);
  const rows = chosen
    .flatMap((b) => b.rows)
    .filter(
      (t) =>
        (!f.scenario || t.scenario === f.scenario) &&
        (!f.verdict || f.verdict === t.verdict) &&
        (!f.fault || (f.fault === "control" ? t.fault === null : t.fault === f.fault)),
    );
  const planned =
    f.verdict || f.fault
      ? null
      : chosen.reduce(
          (a, b) =>
            a +
            (!f.scenario || !b.config
              ? b.planned
              : Array.from(
                  { length: b.planned },
                  (_, i) => scenarioOrder(b.config!)[i % scenarioOrder(b.config!).length],
                ).filter((k) => k === f.scenario).length),
          0,
        );
  const controlled = mode === "SIMULATED" && (!chosen.length || chosen.some((b) => b.config));
  const metrics = statistics(rows, planned, controlled);
  const groups = controlled
    ? Array.from(
        Map.groupBy(
          rows.filter((t) => t.injection && t.verdict) as Trial[],
          (r) => r.scenario + " / " + (r.fault ?? "control"),
        ),
        ([group, trials]) => ({ group, ...summarize(trials) }),
      )
    : [];
  return { scope: { ...f, mode }, rows, metrics, groups, ids: chosen.map((b) => b.batchId) };
}
export function meta(b: Info) {
  const { rows, ...rest } = b;
  return { ...rest, metrics: statistics(rows, b.planned, b.mode === "SIMULATED" && !!b.config) };
}
export type Summary = ReturnType<typeof meta>;
export type Result = ReturnType<typeof select>;
export type Evidence = ReturnType<typeof evidence>;
