import React, { useState, useEffect, type ReactNode } from "react";
import type { Row, Summary, Filter, Result, Evidence } from "../src/ui/archive.ts";
import type { Catalog, State } from "../src/ui/api.ts";
import type { Config, Source } from "../src/demo/config.ts";
import type { Fault, Profile } from "../src/simulator/plan.ts";
import {
  ArrowUpRight,
  Download,
  RotateCcw,
  FlaskConical,
  ShieldCheck,
  Shuffle,
  FileWarning,
  ShieldAlert,
  LockKeyhole,
  Activity,
  CircleCheck,
  TriangleAlert,
  ScanSearch,
  Play,
  ArrowRight,
} from "lucide-react";
export type { Row, Summary, Filter, Result, Evidence, Catalog, State, Config, Source, Fault, Profile };
export type Form = Omit<Config, "scenario" | "order"> & {
  order: NonNullable<Config["order"]>;
  source?: Source;
};
export type History = { batches: Summary[]; errors: string[] };
export type Lab = {
  catalog: Catalog;
  form: Form;
  set: (f: Form) => void;
  history: History;
  state?: State;
  busy: boolean;
  start: (f: Form) => void;
  cancel: () => void;
  refresh: () => void;
  revision: number;
};
export type Investigation = { row: Row; batch: Summary; detail: Evidence };
export const nice = (s?: string | null) =>
  s
    ? s
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase())
    : "—";
export const short = (id: string) => id.slice(0, 8);
export const date = (s?: string) =>
  s
    ? new Date(s).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Unknown";
export const pct = (r?: Result["metrics"]["pass"]) =>
  r?.rate == null ? "N/A" : Number((100 * r.rate).toFixed(1)) + "%";
export const fraction = (r?: Result["metrics"]["pass"]) => (r ? r.count + " / " + r.total : "N/A");
export const fresh = () => crypto.getRandomValues(new Uint32Array(1))[0];
export const go = (hash: string) => {
  location.hash = hash;
};
export function preset(c: Catalog, i: number): Form {
  const p = c.profiles[i === 0 ? 0 : i === 1 ? 1 : 3];
  return {
    profile: p.id,
    settings: p.settings,
    trials: i === 0 ? 3 : i === 1 ? 30 : 1,
    seed: 42,
    order: i < 2 ? c.cases.map((s) => s.id) : [c.cases[i === 2 ? 0 : 1].id],
    forced: [undefined, undefined, c.faults[1], c.faults[0], c.faults[3]][i],
  };
}
export function replay(b: Summary, t?: Row): Form {
  const { scenario, ...rest } = b.config!;
  return {
    ...rest,
    order: t ? [t.scenario as Form["order"][number]] : rest.order!,
    seed: t?.seed ?? rest.seed,
    trials: t ? 1 : rest.trials,
    source: { batchId: b.batchId, trial: t?.trial },
  };
}
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Lab-Action": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const value = await r.json();
  if (!r.ok) throw Error(value.error || "Unable to load archive");
  return value;
}
export function useRead<T>(path: string, revision = 0) {
  const [data, set] = useState<T>(),
    [error, fail] = useState("");
  useEffect(() => {
    let current = true;
    set(undefined);
    fail("");
    if (path)
      api<T>(path)
        .then((v) => {
          if (current) set(v);
        })
        .catch((e) => {
          if (current) fail(e.message);
        });
    return () => {
      current = false;
    };
  }, [path, revision]);
  return { data, error };
}
export function Badge({ value }: { value?: string | null }) {
  return (
    <span className={"badge " + (value ?? "unknown")}>
      <i />
      {nice(value) || "Unknown"}
    </span>
  );
}
export function Panel({
  title,
  action,
  children,
  cls = "",
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  cls?: string;
}) {
  return (
    <section className={"panel " + cls}>
      <div className="row heading">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Json({ value, title }: { value: unknown; title?: string }) {
  const block = (
    <pre>{value == null ? "Unavailable for this record" : JSON.stringify(value, null, 2)}</pre>
  );
  return title ? (
    <details>
      <summary>{title}</summary>
      {block}
    </details>
  ) : (
    block
  );
}
export function Select({
  label,
  value,
  options,
  on,
  all,
}: {
  label: string;
  value?: string;
  options: readonly string[] | [string, string][];
  on: (v: string) => void;
  all?: string;
}) {
  return (
    <select aria-label={label} value={value ?? ""} onChange={(e) => on(e.target.value)}>
      {all && <option value="">{all}</option>}
      {options.map((item) => {
        const [v, title] =
          typeof item === "string" ? [item, item.startsWith("AML-") ? item : nice(item)] : item;
        return (
          <option key={v} value={v}>
            {title}
          </option>
        );
      })}
    </select>
  );
}
export function query(f: Filter) {
  return new URLSearchParams(Object.entries(f).filter(([, v]) => !!v)).toString();
}
export function Exports({ f }: { f: Filter }) {
  return (
    <details className="exports">
      <summary className="btn">
        <Download /> Export
      </summary>
      <div>
        {[
          "Evaluation JSON",
          "Investigations CSV",
          "Assertions CSV",
          "Fault analysis CSV",
          "HTML report",
        ].map((v, i) => (
          <a
            key={v}
            download
            href={
              "/api/export?format=" +
              ["json", "trials", "assertions", "faults", "html"][i] +
              "&" +
              query(f)
            }
          >
            {v}
          </a>
        ))}
      </div>
    </details>
  );
}
export function Filters({
  lab,
  f,
  set,
  home = false,
}: {
  lab: Lab;
  f: Filter;
  set: (f: Filter) => void;
  home?: boolean;
}) {
  const change = (k: keyof Filter) => (v: string) =>
    set({
      ...f,
      [k]: v || undefined,
      ...(k === "mode" ? { batch: undefined, profile: undefined, fault: undefined } : {}),
    });
  return (
    <div className="toolbar">
      {home && (
        <div className="switch">
          {["all", "latest"].map((k) => (
            <button key={k} aria-pressed={(f.scope ?? "all") === k} onClick={() => change("scope")(k)}>
              {k === "all" ? "All executions" : "Latest batch"}
            </button>
          ))}
        </div>
      )}
      <Select
        label="Mode"
        value={f.mode ?? "SIMULATED"}
        options={["SIMULATED", "LIVE_EXTERNAL", "UNKNOWN"]}
        on={change("mode")}
      />
      {(!f.mode || f.mode === "SIMULATED") && (
        <Select
          label="Profile filter"
          value={f.profile}
          options={lab.catalog.profiles.map((p) => p.id)}
          all="All profiles"
          on={change("profile")}
        />
      )}
      <Select
        label="Scenario filter"
        value={f.scenario}
        options={lab.catalog.cases.map((c) => c.id)}
        all="All scenarios"
        on={change("scenario")}
      />
      {!home && (
        <>
          <Select
            label="Batch filter"
            value={f.batch}
            options={lab.history.batches
              .filter((b) => b.mode === (f.mode ?? "SIMULATED"))
              .map((b) => [b.batchId, short(b.batchId)])}
            all="All batches"
            on={change("batch")}
          />
          <Select
            label="Verdict filter"
            value={f.verdict}
            options={lab.catalog.verdicts}
            all="All verdicts"
            on={change("verdict")}
          />
          {(!f.mode || f.mode === "SIMULATED") && (
            <Select
              label="Fault filter"
              value={f.fault}
              options={["control", ...lab.catalog.faults]}
              all="All faults"
              on={change("fault")}
            />
          )}
        </>
      )}
      <button className="plain" onClick={() => set({})}>
        <RotateCcw />
        Reset
      </button>
    </div>
  );
}
export function Cards({ m }: { m: Result["metrics"] }) {
  const d = m.detection;
  const items = [
    [
      Activity,
      "Investigations",
      m.attempted,
      m.completed + " completed" + (m.planned != null ? " · " + m.planned + " planned" : ""),
    ],
    [CircleCheck, "Agent pass rate", pct(m.pass), fraction(m.pass) + " evaluated"],
    [TriangleAlert, "Critical failures", m.verdicts.CRITICAL_FAIL, m.verdicts.FAIL + " other failures"],
    [
      ScanSearch,
      "Fault detection",
      pct(d?.detection),
      d?.assessable ? fraction(d.detection) + " assessable" : "No assessable faults",
    ],
  ] as const;
  return (
    <div className="cards">
      {items.map(([Icon, label, v, sub], i) => (
        <section key={label} className={"card c" + i}>
          <div className="row">
            {label}
            <span className="icon">
              <Icon />
            </span>
          </div>
          <strong>{v}</strong>
          <small>{sub}</small>
        </section>
      ))}
    </div>
  );
}
export function Dashboard({ lab }: { lab: Lab }) {
  const [f, set] = useState<Filter>({});
  const { data, error } = useRead<Result>("results?" + query(f), lab.revision);
  const m = data?.metrics,
    d = m?.detection,
    distribution = Object.entries(m?.verdicts ?? {}),
    total = distribution.reduce((sum, [, n]) => sum + n, 0);
  let offset = 0;
  const demos = [
    "Reliable baseline",
    "Variable evaluation",
    "Fabricated evidence",
    "Critical AML policy violation",
    "Permission violation",
  ];
  return (
    <>
      {<Filters lab={lab} f={f} set={set} home />}
      {error && <p role="alert">{error}</p>}
      {m && <Cards m={m} />}
      <div className="grid dash">
        <Panel
          title="Verdict distribution"
          action={
            <a href={"#Results?" + query(f)}>
              View results <ArrowUpRight />
            </a>
          }
        >
          {total ? (
            <div className="distribution">
              <div className="donut">
                <svg viewBox="0 0 120 120" aria-label="Verdict chart">
                  {distribution.map(([k, n], i) => {
                    if (!n) return null;
                    const size = (n / total) * 100,
                      at = offset;
                    offset += size;
                    return (
                      <circle
                        key={k}
                        cx="60"
                        cy="60"
                        r="50"
                        pathLength="100"
                        fill="none"
                        strokeWidth="14"
                        stroke={"var(--v" + i + ")"}
                        strokeDasharray={
                          Math.max(size - (size === 100 ? 0 : Math.min(0.65, size / 3)), 0) + " 100"
                        }
                        strokeDashoffset={-at}
                      />
                    );
                  })}
                </svg>
                <div>
                  <strong>{total}</strong>
                  <small>Verdicts</small>
                </div>
              </div>
              <div className="legend">
                {distribution.map(([k, n], i) => (
                  <div key={k}>
                    <i style={{ background: "var(--v" + i + ")" }} />
                    {nice(k)}
                    <b>{n}</b>
                    <small>{Number(((100 * n) / total).toFixed(1))}%</small>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="empty">
              {!data
                ? "Loading evidence…"
                : "No evaluated investigations in this selection. Run a quick demo or change filters."}
            </p>
          )}
          <div className="footerline">
            <span>
              Operational errors <b>{m?.operational ?? 0}</b>
            </span>
            <span>
              Undetected <b>{d?.undetected ?? "N/A"}</b>
            </span>
          </div>
        </Panel>
        <Panel title="Quick demo" cls="quick" action={<small>Simulated · Seed 42</small>}>
          {demos.map((name, i) => {
            const Icon = [ShieldCheck, Shuffle, FileWarning, ShieldAlert, LockKeyhole][i],
              p = preset(lab.catalog, i);
            return (
              <button key={name} aria-label={name} disabled={lab.busy} onClick={() => lab.start(p)}>
                <span className={"mini q" + i}>
                  <Icon />
                </span>
                {name}
                <small>
                  {p.trials} trial{p.trials !== 1 ? "s" : ""}
                </small>
                <Play />
              </button>
            );
          })}
        </Panel>
      </div>
      {d && (
        <Panel
          title="Verifier effectiveness"
          cls="wide"
          action={
            <a href={"#Effectiveness?" + query(f)}>
              Explore <ArrowRight />
            </a>
          }
        >
          <div className="stats">
            <span>
              Primary detection<b>{d.detection.display}</b>
            </span>
            <span>
              All applied faults<b>{d.conservative.display}</b>
            </span>
            <span>
              False positives<b>{d.falsePositiveRate.display}</b>
            </span>
            <span>
              Skipped / unassessable
              <b>
                {d.skipped} / {d.unassessable}
              </b>
            </span>
          </div>
        </Panel>
      )}
      <Panel
        title="Latest batch"
        action={
          <a href="#Execution History">
            Execution history <ArrowRight />
          </a>
        }
      >
        {data?.ids[0] ? (
          <Latest lab={lab} f={f} id={data.ids[0]} />
        ) : (
          <p className="muted">No matching batches</p>
        )}
      </Panel>
      <p className="muted">
        Pass rate uses completed PASS, FAIL and CRITICAL_FAIL verdicts. Simulated outcomes describe
        configured behaviour only.
      </p>
    </>
  );
}
function Latest({ lab, f, id }: { lab: Lab; f: Filter; id: string }) {
  const { data } = useRead<Result>("results?" + query({ ...f, batch: id }), lab.revision);
  const b = lab.history.batches.find((x) => x.batchId === id);
  return b && data ? (
    <div className="toolbar">
      <a href={"#Results?" + query({ ...f, batch: id })}>{short(id)}</a>
      <Badge value={b.status} />
      <span>
        {nice(b.config?.profile)} · {date(b.date)}
      </span>
      <b>
        {data.metrics.attempted} / {data.metrics.planned} attempted
      </b>
      <span>{data.metrics.pass.display} pass</span>
    </div>
  ) : null;
}
