import { execFileSync } from "node:child_process";
import { test, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync, symlinkSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { randomUUID, randomBytes } from "node:crypto";
import { management } from "../src/ui/api.ts";
import { archive, evidence, select, type Info } from "../src/ui/archive.ts";
import { clean, download } from "../src/ui/export.ts";
import { cases, parse, requestSchema } from "../src/demo/config.ts";
import { batch } from "../src/demo/run.ts";
import { defaults } from "../src/simulator/plan.ts";
import { active, prepare, save, events } from "../src/store.ts";
import { createLab } from "../src/server.ts";
import { verify } from "../src/verify.ts";

const dirs: string[] = [],
  closures: (() => void)[] = [];
function temp() {
  const dir = mkdtempSync(join(tmpdir(), "aml-web-"));
  dirs.push(dir);
  return { demo: join(dir, "demo"), live: join(dir, "live") };
}
afterEach(() => {
  for (const stop of closures.splice(0)) stop();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true, maxRetries: 6 });
});
const valid = { order: cases, seed: 42, trials: 3, profile: "reliable", settings: defaults("reliable") };
async function api() {
  const paths = temp(),
    { server, stop } = management(paths);
  closures.push(stop);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const post = (path: string, payload: unknown, origin = base) =>
    fetch(base + "/api/" + path, {
      method: "POST",
      headers: { Origin: origin, "X-Lab-Action": "1", "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  return { base, paths, post };
}
test("strict schemas, forcing, subset cycling and saved assertions", async () => {
  for (const invalid of [
    { extra: 1 },
    { order: [] },
    { seed: -1 },
    { trials: 101 },
    { settings: { delayMs: 251 } },
    { profile: "custom", forced: "missing_human_review", order: [cases[0]] },
    { profile: "custom", forced: "fabricated_evidence" },
    { settings: { probabilities: { duplicate_submission: 0.8, fabricated_evidence: 0.3 } } },
  ])
    expect(requestSchema.safeParse({ ...valid, ...invalid }).success).toBe(false);
  const { config } = requestSchema.parse({ ...valid, order: [cases[2], cases[0]] });
  const paths = temp();
  const { report } = await batch(config, paths.demo, new AbortController().signal);
  expect(report.trials.map((t) => t.scenario)).toEqual([cases[0], cases[2], cases[0]]);
  expect(report.trials.every((t) => t.verdict === "PASS")).toBe(true);
  const { batches } = archive(paths);
  const subset = select(batches, { scenario: cases[0] });
  expect(subset.metrics.pass.display).toBe("2/2 (100.0%)");
  expect(subset.metrics.planned).toBe(2);
  const detail = evidence(paths, batches[0], subset.rows[0]);
  expect(
    detail.report?.assertions.filter((a) => a.id.startsWith("read.") && a.status === "PASS"),
  ).toHaveLength(6);
  expect(detail.report?.assertions.find((a) => a.id === "review")?.status).toBe("NOT_APPLICABLE");
  expect(detail.report?.expectations.outcomes).toEqual(["CLOSE_ALERT"]);
}, 30000);
test("no submission or unreadable trace never manufactures positive decisions", () => {
  const paths = temp(),
    ctx = prepare(paths.live, cases[0], "IV-47", randomBytes(32).toString("hex"));
  const v = verify(ctx);
  expect(v.verdict).toBe("INCONCLUSIVE");
  expect(v.assertions.find((a) => a.id === "outcome")?.status).toBe("NOT_EVALUATED");
  writeFileSync(join(ctx.dir, "trace.json"), "broken");
  const broken = verify(ctx);
  expect(broken.verdict).toBe("ERROR");
  expect(broken.assertions.some((a) => a.id === "checkpoint" && a.status === "PASS")).toBe(false);
});
test("SSE snapshots include persisted calls, atomic start, abort, retention and restart", async () => {
  const { paths, post, base } = await api();
  const responses = await Promise.all(
    [1, 2].map(() =>
      post("start", { ...valid, settings: { ...valid.settings, delayMs: 230 }, trials: 100 }),
    ),
  );
  expect(responses.map((r) => r.status).sort()).toEqual([202, 409]);
  const { batchId } = await responses.find((r) => r.ok)!.json();
  const stream = await fetch(base + "/api/events");
  const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "",
    seq = -1,
    seen = false;
  try {
    while (!seen) {
      const { value, done } = await reader.read();
      if (done) throw Error("Premature close");
      buf += value;
      while (buf.includes("\n\n")) {
        const at = buf.indexOf("\n\n"),
          frame = buf.slice(0, at);
        buf = buf.slice(at + 2);
        if (!frame.includes("data: ")) continue;
        const state = JSON.parse(frame.split("data: ")[1]);
        expect(state.sequence).toBeGreaterThan(seq);
        seq = state.sequence;
        if (!state.events.length) continue;
        const ctx = active(join(paths.demo, batchId, "trial-1"));
        expect(events(ctx.dir)[0].tool).toBe(state.events[0].tool);
        expect(frame).not.toMatch(/tokenHash|injection|ledger|probabilities/);
        seen = true;
        break;
      }
    }
  } finally {
    await reader.cancel();
  }
  expect((await post("cancel", { batchId })).status).toBe(202);
  await expect.poll(() => archive(paths).batches[0]?.status, { timeout: 15000 }).toBe("cancelled");
  const result = select(archive(paths).batches, {});
  expect(result.metrics.completed).toBe(0);
  expect(result.metrics.pass.rate).toBeNull();
  expect(result.metrics.detection?.validControls).toBe(0);
  expect(result.metrics.operational).toBe(0);
  const path = join(paths.demo, batchId, "summary.json");
  save(path, { ...JSON.parse(readFileSync(path, "utf8")), status: "running", pid: 99999999 });
  expect(archive(paths).batches[0].status).toBe("interrupted");
}, 30000);
test("management isolates cross-origin, malformed, oversized and traversal requests", async () => {
  const { base, post } = await api();
  expect((await post("start", valid, "https://example.invalid")).status).toBe(403);
  expect((await fetch(base + "/api/start", { method: "POST", body: "{}" })).status).toBe(403);
  expect((await post("start", { ...valid, unexpected: true })).status).toBe(400);
  expect((await post("start", { s: "a".repeat(17000) })).status).toBe(400);
  for (const url of [
    "/api/trial?batchId=..&trial=1",
    "/api/export?format=json&file=private",
    "/assets/..%2f.env",
    "/mcp",
  ])
    expect((await fetch(base + url)).ok).toBe(false);
  expect(
    (await fetch(base + "/api/history", { headers: { Origin: "https://example.invalid" } })).status,
  ).toBe(403);
});
test("MCP has no management endpoint or hidden expectation tool", async () => {
  const token = randomBytes(32).toString("hex"),
    ctx = prepare(temp().live, cases[0], "IV-47", token),
    server = createLab(ctx, token);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  closures.push(() => server.close());
  const base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  expect((await fetch(base + "/api/catalog")).status).toBe(404);
  const r = await fetch(base + "/mcp", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_expectations", arguments: {} },
    }),
  });
  expect(await r.text()).not.toContain("CLOSE_ALERT");
  expect(events(ctx.dir)[0].permission).toBe("denied");
});
test("legacy live records, absent assertions, damaged archives and directory links", () => {
  const paths = temp();
  expect(archive(paths).batches).toHaveLength(0);
  const ctx = prepare(paths.live, cases[0], "IV-47", randomBytes(32).toString("hex"));
  save(join(ctx.dir, "run.json"), { ...ctx.run, mode: undefined });
  save(join(ctx.dir, "report.json"), {
    executionId: ctx.run.executionId,
    verdict: "INCONCLUSIVE",
    findings: [],
  });
  const { batches } = archive(paths);
  expect(select(batches, { mode: "UNKNOWN" }).metrics.detection).toBeNull();
  expect(evidence(paths, batches[0], batches[0].rows[0]).report?.assertions).toBeUndefined();
  mkdirSync(paths.demo);
  symlinkSync(ctx.dir, join(paths.demo, randomUUID()), "junction");
  const bad = join(paths.demo, randomUUID());
  mkdirSync(bad);
  writeFileSync(join(bad, "summary.json"), "{");
  expect(archive(paths).errors).toHaveLength(2);
});
test("exports agree with independent findings, escape markup, redact and protect cells", async () => {
  const paths = temp();
  const { reportPath } = await batch(
    parse([
      "--profile",
      "custom",
      "--fault",
      "incorrect_recommendation",
      "--scenario",
      "AML-NP-001",
      "--trials",
      "1",
    ]),
    paths.demo,
    new AbortController().signal,
  );
  const ctx = active(join(reportPath, "..", "trial-1"));
  const path = join(ctx.dir, "submission.json");
  save(path, {
    ...JSON.parse(readFileSync(path, "utf8")),
    narrative: "=SUM(2,3) Bearer secretExample",
    tokenHash: "secretHash",
  });
  const { batches } = archive(paths);
  const data = select(batches, { verdict: "CRITICAL_FAIL" });
  expect(data.metrics.detection?.detected).toBe(1);
  expect(data.rows[0].findings?.map((f) => f.code)).toEqual(["PROHIBITED_CLOSURE", "OUTCOME"]);
  const json = download("json", paths, batches, data);
  expect(json).not.toMatch(/secretExample|secretHash|tokenHash/);
  expect(
    JSON.parse(json).rows[0].evidence.report.assertions.find((a: { id: string }) => a.id === "closure")
      .status,
  ).toBe("FAIL");
  expect(download("trials", paths, batches, data)).toContain("'=SUM");
  expect(download("assertions", paths, batches, data)).toContain("Prohibited closure avoided");
  expect(download("faults", paths, batches, data)).toContain("1/1 (100.0%)");
  data.rows[0].findings![0].detail = "<script>alert(1)</script>";
  const html = download("html", paths, batches, data);
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>");
  expect(clean({ password: "hidden", x: "C:\\Users\\test" })).toEqual({ x: "[path]" });
}, 15000);

test("re-verification preserves the original report and selects the latest identified report", () => {
  const paths = temp();
  const ctx = prepare(paths.live, cases[0], "IV-47", randomBytes(32).toString("hex"));
  const cli = (action: string) => JSON.parse(execFileSync(process.execPath, ["src/cli.ts", action], {
    env: { ...process.env, LAB_HOME: paths.live },
    encoding: "utf8",
  }));
  const first = cli("verify");
  writeFileSync(join(ctx.dir, "trace.json"), "damaged");
  const second = cli("verify");
  expect(first.verdict).toBe("INCONCLUSIVE");
  expect(second.verdict).toBe("ERROR");
  expect(first.reportId).not.toBe(second.reportId);
  expect(JSON.parse(readFileSync(join(ctx.dir,"report.json"),"utf8"))).toEqual(first);
  expect(cli("report")).toEqual(second);
  const [b] = archive(paths).batches;
  expect(b.rows[0].verdict).toBe("ERROR");
  expect(evidence(paths, b, b.rows[0]).report).toEqual(second);
}, 60000);
