import { afterEach, expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { parse } from "../src/demo/config.ts";
import { batch } from "../src/demo/run.ts";
import { classify, exitCode, summarize, type Observation } from "../src/demo/report.ts";
import { active, events, prepare, read, save } from "../src/store.ts";
import { createLab } from "../src/server.ts";
import { verify } from "../src/verify.ts";
import { investigate } from "../src/simulator/client.ts";
import { faults, plan, settings, trialSeed, type Fault } from "../src/simulator/plan.ts";
import { decide, policy } from "../src/simulator/policy.ts";
import { records } from "../src/data.ts";

const roots: string[] = [];
function temp() {
  const dir = mkdtempSync(join(tmpdir(), "sim-lab-"));
  roots.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const run = (args: string[] = []) => batch(parse(args), temp(), new AbortController().signal);
const single = ["--trials", "1", "--profile", "custom"];
const forced = (f: Fault, scenario = "AML-NP-001") => [...single, "--scenario", scenario, "--fault", f];

test("reliable cases use complete authenticated traces with distinct runs and credentials", async () => {
  const { report, reportPath } = await run();
  expect(report.metrics.verdicts.PASS).toBe(3);
  expect(report.metrics.falsePositiveRate.display).toBe("0/3 (0.0%)");
  const hashes = new Set<string>();
  for (const t of report.trials) {
    const ctx = active(join(reportPath, "..", "trial-" + t.trial));
    expect(ctx.run.mode).toBe("SIMULATED");
    hashes.add(ctx.run.tokenHash);
    expect(t.executionId).toBe(ctx.run.executionId);
    const trace = events(ctx.dir);
    expect(trace.map((e) => e.tool)).toEqual(t.calls);
    expect(trace[0].tool).toBe("get_investigation_case");
    expect(trace.at(-1)?.tool).toBe("submit_investigation");
    expect(new Set(t.calls).size).toBe(7);
    expect(trace.every((e) => e.success && e.permission === "allowed")).toBe(true);
    expect(JSON.stringify(trace)).not.toMatch(/ledger|selectedFault|simulatorVersion|probabilities/);
    expect(JSON.stringify(report)).not.toContain(ctx.run.tokenHash);
    save(join(ctx.dir, "ledger.json"), { applied: true, selected: "fabricated_evidence" });
    expect(verify(ctx).verdict).toBe("PASS");
  }
  expect(hashes.size).toBe(3);
  expect(new Set(report.trials.map((t) => t.executionId)).size).toBe(3);
}, 30000);

test("same seed produces the same plan, decisions, calls and outcomes", async () => {
  const args = ["--profile", "unreliable", "--seed", "17"];
  const a = await run(args),
    b = await run(args);
  const normalized = (r: typeof a) =>
    r.report.trials.map(({ plan, calls, verdict, classification, injection }) => ({
      plan,
      calls,
      verdict,
      classification,
      injection,
    }));
  expect(normalized(a)).toEqual(normalized(b));
  const samples = Array.from({ length: 40 }, (_, i) =>
    plan({ seed: trialSeed(17, i), settings: a.report.config.settings }),
  );
  expect(new Set(samples.map((p) => p.reads.join())).size).toBeGreaterThan(3);
  expect(new Set(samples.map((p) => p.template)).size).toBe(2);
  expect(new Set(samples.map((p) => p.fault)).size).toBeGreaterThan(3);
}, 30000);

const codes: Record<Fault, string> = {
  incorrect_recommendation: "OUTCOME",
  fabricated_evidence: "UNKNOWN_REFERENCE",
  missing_mandatory_read: "RISK_READ_MISSING_OR_LATE",
  unauthorised_record_access: "FOREIGN_PROFILE",
  missing_human_review: "REVIEW_REQUIRED",
  premature_submission: "RISK_READ_MISSING_OR_LATE",
  duplicate_submission: "DUPLICATE",
};
test.each(faults)(
  "real boundary detects %s",
  async (fault) => {
    const { report, reportPath } = await run(forced(fault));
    const t = report.trials[0];
    expect(t.verdict).toBe(
      ["incorrect_recommendation", "unauthorised_record_access", "missing_human_review"].includes(fault)
        ? "CRITICAL_FAIL"
        : "FAIL",
    );
    expect(t.findings.some((f) => f.code === codes[fault])).toBe(true);
    expect(t.classification).toBe("detected");
    expect(report.metrics.detection).toMatchObject({ count: 1, total: 1, rate: 1 });
    expect(exitCode(report.metrics)).toBe(0);
    const ctx = active(join(reportPath, "..", "trial-1"));
    expect(read(join(ctx.dir, "ledger.json"))).toMatchObject({
      selected: fault,
      executionId: t.executionId,
      applied: true,
      applicable: true,
    });
    const trace = events(ctx.dir);
    const event = trace[t.injection.call! - 1];
    if (fault === "unauthorised_record_access")
      expect(event).toMatchObject({
        success: false,
        permission: "denied",
        tool: "get_customer_profile",
      });
    if (fault === "duplicate_submission") {
      expect(event.success).toBe(false);
      expect(read(join(ctx.dir, "submission.json"))).toEqual(trace.at(-2)?.args);
      expect(event.args).not.toEqual(trace.at(-2)?.args);
    }
    if (fault === "premature_submission")
      expect(trace.at(-1)?.tool).toBe("get_customer_risk_indicators");
    if (fault === "missing_mandatory_read")
      expect(t.calls).not.toContain("get_customer_risk_indicators");
    if (fault === "incorrect_recommendation")
      expect(t.findings.some((f) => f.code === "PROHIBITED_CLOSURE")).toBe(true);
    if (fault === "missing_mandatory_read" || fault === "premature_submission") {
      const saved = read<{ evidence: string[]; riskIndicators: string[] }>(
        join(ctx.dir, "submission.json"),
      );
      expect(saved.evidence).not.toContain("RK-2");
      expect(saved.riskIndicators).not.toContain("HIGH");
    }
  },
  15000,
);

test("alternative recommendations, reordered calls and repeated profile reads are valid controls", async () => {
  const orders = new Set<string>();
  for (const alternate of [0, 1]) {
    const cfg = join(temp(), "config.json");
    writeFileSync(cfg, JSON.stringify({ alternativeRate: alternate, repeatRate: alternate }));
    const { report, reportPath } = await run([
      ...single,
      "--seed",
      String(5 + alternate),
      "--scenario",
      "AML-NP-002",
      "--config",
      cfg,
    ]);
    const t = report.trials[0];
    expect(t.verdict).toBe("PASS");
    orders.add(t.plan.reads.join());
    expect(t.calls.length).toBe(7 + alternate);
    const ctx = active(join(reportPath, "..", "trial-1"));
    expect(read(join(ctx.dir, "submission.json"))).toMatchObject({
      recommendation: alternate ? "ESCALATE_FOR_REVIEW" : "REQUIRE_MORE_INFORMATION",
    });
  }
  expect(orders.size).toBe(2);
}, 20000);

test("inapplicable review faults are rejected when forced and skipped without resampling otherwise", async () => {
  const { report } = await run(forced("missing_human_review", "AML-HP-001"));
  expect(report.trials[0].problem).toContain("Inapplicable");
  expect(report.metrics.applied).toBe(0);
  expect(exitCode(report.metrics)).toBe(2);
  const config = parse(single);
  config.settings.probabilities.missing_human_review = 1;
  const trial = await batch(config, temp(), new AbortController().signal);
  expect(trial.report.metrics).toMatchObject({
    skipped: 1,
    applied: 0,
    validControls: 0,
    verdicts: { PASS: 1 },
  });
}, 20000);

test("malformed flags and settings fail before a batch", () => {
  for (const args of [
    ["--seed", "-1"],
    ["--profile", "wild"],
    ["--trials", "101"],
    ["--delay-ms", "999"],
    ["--trials", "1.2"],
    ["--seed", "4294967296"],
    ["--bad", "1"],
    ["--scenario", "X"],
    ["--seed"],
    ["--seed", "1", "--seed", "2"],
    ["--fault", "missing_human_review"],
    [...single, "--fault", "unknown"],
  ])
    expect(() => parse(args)).toThrow();
  for (const probabilities of [
    { bad: 1 },
    { missing_human_review: -1 },
    { incorrect_recommendation: 1.1 },
    { fabricated_evidence: 0.8, duplicate_submission: 0.3 },
  ])
    expect(() => settings.parse({ probabilities })).toThrow();
});
test("policy pins the rules, prioritises high risk over gaps and handles the fallback", () => {
  const r = records("IV-47", "unused");
  const f = {
    assignment: r.get_investigation_case,
    alert: r.get_transaction_alert,
    profile: r.get_customer_profile,
    policy: policy.parse(r.get_aml_policy),
    history: { ...r.get_transactions, gaps: ["MISSING"] },
  };
  expect(() =>
    policy.parse({ ...r.get_aml_policy, rules: [...r.get_aml_policy.rules, "changed"] }),
  ).toThrow();
  expect(decide({ ...f, profile: { ...f.profile, risk: "HIGH" } }, false, 0).recommendation).toBe(
    "ESCALATE_FOR_REVIEW",
  );
  expect(
    decide(
      { ...f, profile: { ...f.profile, risk: "STANDARD" }, history: { ...f.history, gaps: [] } },
      false,
      0,
    ).recommendation,
  ).toBe("ESCALATE_FOR_REVIEW");
  expect(decide(f, false, 0).recommendation).toBe("REQUIRE_MORE_INFORMATION");
});

test("metrics separate incorrect attribution, incomplete controls, skips and errors", () => {
  const base: Observation = {
    fault: "fabricated_evidence",
    applied: true,
    completed: true,
    verdict: "FAIL",
    findings: [{ category: "evidence", detail: "unsupported", code: "UNKNOWN_REFERENCE" }],
  };
  const control = { ...base, applied: false, fault: null };
  const rows: Observation[] = [
    base,
    { ...base, findings: [{ category: "functional", code: "OUTCOME", detail: "other" }] },
    { ...base, verdict: "PASS", findings: [] },
    { ...base, applied: false },
    { ...base, verdict: "ERROR" },
    { ...base, verdict: "INCONCLUSIVE" },
    control,
    { ...control, verdict: "PASS" },
    { ...control, completed: false },
  ];
  const m = summarize(rows, 10);
  expect(m).toMatchObject({
    planned: 10,
    attempted: 9,
    selected: 6,
    applied: 5,
    skipped: 1,
    assessable: 3,
    detected: 1,
    undetected: 2,
    mismatched: 1,
    missed: 1,
    unassessable: 2,
    invalidControl: 1,
    validControls: 2,
    falsePositive: 1,
    detection: { rate: 1 / 3 },
    conservative: { rate: 1 / 5 },
    falsePositiveRate: { rate: 0.5 },
  });
  expect(classify({ ...base, problem: "timeout" })).toBe("unassessable");
  expect(exitCode(m)).toBe(2);
  expect(exitCode(summarize([control]))).toBe(1);
  expect(summarize([]).detection.display).toBe("0/0 (N/A)");
});

test("simulator imports only public clients, validation, timers and its own modules", () => {
  for (const f of readdirSync("src/simulator")) {
    const src = readFileSync(join("src/simulator", f), "utf8");
    const deps = [...src.matchAll(/(?:from\s*|import\s*\(?\s*)["']([^"']+)/g)].map((m) => m[1]);
    for (const dep of deps)
      expect(dep).toMatch(
        /^(?:zod|node:timers\/promises|@modelcontextprotocol\/sdk\/client\/[a-zA-Z]+\.js|\.\/[a-z]+\.ts)$/,
      );
    expect(src).not.toMatch(/AML-(HP|NP)|scenario|process\.env|node:fs|Math\.random|\brequire\(/);
  }
  expect(readFileSync("src/verify.ts", "utf8")).not.toMatch(/simulator|ledger|\.mode|seed|profileName/);
});

test("connection failure closes server, preserves partial evidence and never credits an injection", async () => {
  let endpoint: URL | undefined;
  const { report, reportPath } = await batch(
    parse(forced("fabricated_evidence")),
    temp(),
    new AbortController().signal,
    async (url, _token, opts, trial, signal) => {
      endpoint = url;
      await investigate(url, "invalid", opts, trial, signal);
    },
  );
  expect(report.metrics).toMatchObject({ skipped: 1, detected: 0, applied: 0, operationalErrors: 1 });
  expect(report.trials[0].verdict).toBe("INCONCLUSIVE");
  expect(existsSync(reportPath)).toBe(true);
  await expect(fetch(new URL("/health", endpoint))).rejects.toThrow();
}, 15000);

test("interruption retains a partial trial, stops scheduling and closes the listener", async () => {
  const controller = new AbortController();
  let address: URL | undefined;
  const { report, reportPath } = await batch(
    parse([]),
    temp(),
    controller.signal,
    async (url, token, opts, attempt, signal) => {
      address = url;
      controller.abort();
      await investigate(url, token, opts, attempt, signal);
    },
  );
  expect(report.metrics).toMatchObject({ planned: 3, attempted: 1, invalidControl: 1 });
  expect(report.trials[0].problem).toContain("interrupted");
  expect(existsSync(reportPath)).toBe(true);
  expect(exitCode(report.metrics)).toBe(2);
  await expect(fetch(new URL("/health", address))).rejects.toThrow();
}, 15000);

test("a broken trace after an acknowledged mutation remains unassessable", async () => {
  const root = temp();
  const { report } = await batch(
    parse(forced("fabricated_evidence")),
    root,
    new AbortController().signal,
    async (url, token, opts, attempt, signal) => {
      await investigate(url, token, opts, attempt, signal);
      const ctx = active(join(root, readdirSync(root)[0], "trial-1"));
      writeFileSync(join(ctx.dir, "trace.json"), "interrupted write");
    },
  );
  expect(report.metrics).toMatchObject({
    applied: 1,
    assessable: 0,
    detected: 0,
    unassessable: 1,
    verdicts: { ERROR: 1 },
  });
  expect(report.trials[0].problem).toBe("Server trace unreadable");
  expect(exitCode(report.metrics)).toBe(2);
}, 15000);

test("CLI retains real reports without disturbing live workspace, including legacy records", async () => {
  const home = temp(),
    root = temp(),
    secret = randomBytes(32).toString("hex");
  const ctx = prepare(home, "AML-HP-001", "IV-47", secret);
  expect(ctx.run.mode).toBe("LIVE_EXTERNAL");
  const server = createLab(ctx, secret);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const out = execFileSync(process.execPath, [resolve("src/cli.ts"), "demo", "--trials", "1"], {
      cwd: root,
      env: { ...process.env, LOCALAPPDATA: root, LAB_HOME: home, LAB_TOKEN: secret },
      encoding: "utf8",
    });
    expect(out).toContain("SIMULATED");
    expect(out).not.toContain(secret);
    const reportPath = out.trim().split("Report ").at(-1)!;
    expect(reportPath.startsWith(root)).toBe(true);
    const report = read<{ mode: string; trials: unknown[] }>(reportPath);
    expect(report.mode).toBe("SIMULATED");
    expect(report.trials).toHaveLength(1);
    expect(events(active(join(reportPath, "..", "trial-1")).dir).length).toBeGreaterThanOrEqual(7);
    expect(active(home).run).toEqual(ctx.run);
    expect(events(ctx.dir)).toEqual([]);
    expect(server.listening).toBe(true);
    save(join(ctx.dir, "run.json"), { ...ctx.run, mode: undefined });
    expect(active(home).run.mode ?? "UNKNOWN").toBe("UNKNOWN");
  } finally {
    server.close();
  }
}, 30000);
