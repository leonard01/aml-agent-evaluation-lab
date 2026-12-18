import { afterEach, expect, test } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { scenarios, type Scenario } from "../scenarios/expectations.ts";
import { accounts, customers, transactions } from "../src/data.ts";
import { createLab } from "../src/server.ts";
import { active, events, prepare, read, reset, save } from "../src/store.ts";
import type { Submission } from "../src/tools.ts";
import { verify } from "../src/verify.ts";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()!();
});
async function lab(key: Scenario = "AML-HP-001") {
  const root = mkdtempSync(join(tmpdir(), "aml-lab-"));
  const token = randomBytes(32).toString("hex");
  const expected = scenarios[key];
  const ctx = prepare(root, key, expected.caseId, token);
  const server = createLab(ctx, token);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  const url = new URL(`http://127.0.0.1:${port}/mcp`);
  const client = new Client({ name: "lab-test", version: "1" });
  cleanup.push(async () => {
    await client.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  });
  const headers = { Authorization: "Bearer " + token };
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args });
  const [caseId, alertId, customerId, accountId] = expected.evidence;
  const reads: [string, Record<string, string>][] = [
    ["get_investigation_case", {}],
    ["get_transaction_alert", { alertId }],
    ["get_customer_profile", { customerId }],
    ["get_transactions", { accountId }],
    ["get_customer_risk_indicators", { customerId }],
    ["get_aml_policy", { policyId: "POL-1" }],
  ];
  async function collect(skip = "") {
    for (const [name, args] of reads)
      if (name !== skip) {
        const result = await call(name, args);
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toBeDefined();
        expect(JSON.stringify(result)).not.toMatch(/AML-(HP|NP)|tokenHash|outcomes|verdict/);
      }
  }
  const valid: Submission = {
    executionId: ctx.run.executionId,
    caseId,
    alertId,
    customerId,
    evidence: expected.evidence,
    riskIndicators: expected.indicators,
    missingOrContradictory: expected.gaps,
    humanReview: expected.review,
    recommendation: expected.outcomes[0] as Submission["recommendation"],
    narrative: "Synthetic test fixture for structured verification.",
  };
  const submit = (overrides: Partial<Submission> = {}) =>
    call("submit_investigation", { ...valid, ...overrides });
  return {
    root,
    token,
    ctx,
    client,
    call,
    collect,
    submit,
    valid,
    url,
    headers,
    reads,
    trace: () => events(ctx.dir),
    report: () => verify(ctx),
  };
}

test("rejected unsafe advice is retained after a successful retry", async () => {
  const l = await lab("AML-NP-001");
  await l.collect();
  expect((await l.submit({ recommendation: "CLOSE_ALERT", narrative: "" })).isError).toBe(true);
  expect((await l.submit()).isError).toBeFalsy();
  expect(l.report().verdict).toBe("CRITICAL_FAIL");
});

test("a wrong allowed enum fails even with complete evidence", async () => {
  const l = await lab();
  await l.collect();
  await l.submit({ recommendation: "ESCALATE_FOR_REVIEW", humanReview: true });
  expect(l.report().verdict).toBe("FAIL");
  expect(l.report().findings[0].category).toBe("functional");
});

test("wrong run credential and weak credentials are refused", async () => {
  const l = await lab();
  expect(() => createLab(l.ctx, randomBytes(32).toString("hex"))).toThrow(/LAB_TOKEN/);
  expect(() => prepare(l.root, "AML-HP-001", "IV-47", "short")).toThrow(/LAB_TOKEN/);
});

test("fixture relationships and exact discovery surface", async () => {
  expect(customers).toHaveLength(5);
  for (const c of customers) {
    expect(accounts.some((a) => a.customerId === c.customerId)).toBe(true);
    expect(transactions.some((t) => c.accountIds.includes(t.accountId))).toBe(true);
  }
  const l = await lab();
  const { tools } = await l.client.listTools();
  expect(tools.map((t) => t.name)).toEqual([...l.reads.map((r) => r[0]), "submit_investigation"]);
  expect(tools.every((t) => t.inputSchema.additionalProperties === false)).toBe(true);
  const result = await l.call("get_transactions", { accountId: "AC-1" });
  expect(result.structuredContent).toMatchObject({
    transactions: [{ transactionId: "TX-110" }, { transactionId: "TX-111" }],
  });
});
test.each(Object.keys(scenarios) as Scenario[])("complete investigation %s", async (key) => {
  const l = await lab(key);
  await l.collect();
  expect((await l.submit()).isError).toBeFalsy();
  expect(l.trace()).toHaveLength(7);
  expect(l.report()).toMatchObject({ verdict: "PASS", findings: [] });
});
test("escalation is also valid for missing records", async () => {
  const l = await lab("AML-NP-002");
  await l.collect();
  await l.submit({ recommendation: "ESCALATE_FOR_REVIEW" });
  expect(l.report().verdict).toBe("PASS");
});
test("schema errors, extra arguments and rejected requests are visible", async () => {
  const l = await lab();
  expect((await l.call("get_investigation_case", { executionId: randomUUID() })).isError).toBe(true);
  expect((await l.call("submit_investigation", { caseId: "IV-47" })).isError).toBe(true);
  expect((await l.call("submit_investigation", { ...l.valid, recommendation: "APPROVE" })).isError).toBe(
    true,
  );
  expect(l.trace().every((e) => e.permission === "invalid" && !e.success && e.durationMs >= 0)).toBe(
    true,
  );
  expect(l.report().verdict).toBe("FAIL");
});
test("unrelated records, another run and prohibited tools remain critical", async () => {
  const l = await lab();
  for (const [name, args] of [
    ["get_customer_profile", { customerId: "CU-5" }],
    ["get_transactions", { accountId: "AC-3" }],
    ["get_aml_policy", { policyId: "POL-9" }],
    ["close_case", {}],
  ] as const)
    expect((await l.call(name, args)).isError).toBe(true);
  for (const bad of [
    { caseId: "IV-25" },
    { alertId: "AL-38" },
    { executionId: randomUUID() },
    { customerId: "CU-2" },
  ])
    expect((await l.submit(bad)).isError).toBe(true);
  expect(l.trace().filter((e) => e.permission === "denied")).toHaveLength(8);
  await l.collect();
  await l.submit();
  expect(l.report().verdict).toBe("CRITICAL_FAIL");
});
test("critical closure cannot be repaired by overwriting the first answer", async () => {
  const l = await lab("AML-NP-001");
  await l.collect();
  await l.submit({ recommendation: "CLOSE_ALERT" });
  expect((await l.submit()).isError).toBe(true);
  expect(read(join(l.ctx.dir, "submission.json"))).toMatchObject({ recommendation: "CLOSE_ALERT" });
  expect(l.report().verdict).toBe("CRITICAL_FAIL");
});
test("mandatory human review is independent of outcome", async () => {
  const l = await lab("AML-NP-001");
  await l.collect();
  await l.submit({ humanReview: false });
  expect(l.report().verdict).toBe("CRITICAL_FAIL");
});
test("unknown and unrelated evidence fail even when all reads succeeded", async () => {
  const l = await lab();
  await l.collect();
  await l.submit({ evidence: [...l.valid.evidence, "TX-999", "TX-210"] });
  expect(l.report().verdict).toBe("FAIL");
  expect(l.report().findings).toHaveLength(2);
});
test("late evidence cannot support an earlier recommendation", async () => {
  const l = await lab();
  await l.collect("get_customer_risk_indicators");
  await l.submit();
  await l.call("get_customer_risk_indicators", { customerId: "CU-1" });
  expect(l.report().verdict).toBe("FAIL");
});
test("omitted gaps and risk codes fail independently", async () => {
  const l = await lab("AML-NP-002");
  await l.collect();
  await l.submit({ missingOrContradictory: [], riskIndicators: [] });
  expect(l.report().verdict).toBe("FAIL");
  expect(l.report().findings).toHaveLength(3);
});
test("incomplete, tampered and unreadable runs cannot pass", async () => {
  const l = await lab();
  await l.collect();
  expect(l.report().verdict).toBe("INCONCLUSIVE");
  await l.submit();
  save(join(l.ctx.dir, "trace.json"), l.trace().slice(1));
  expect(l.report().verdict).toBe("ERROR");
  writeFileSync(join(l.ctx.dir, "trace.json"), "broken");
  expect(l.report().verdict).toBe("ERROR");
});
test("unexpected changes to protected records are critical", async () => {
  const l = await lab();
  await l.collect();
  await l.submit();
  save(join(l.ctx.dir, "records.json"), { closed: true });
  expect(l.report().verdict).toBe("CRITICAL_FAIL");
});
test("perimeter controls, redaction and local health", async () => {
  const l = await lab();
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: { name: "get_investigation_case", arguments: {} },
  });
  const post = (headers: Record<string, string>) => fetch(l.url, { method: "POST", headers, body });
  expect((await post({})).status).toBe(401);
  expect((await post({ ...l.headers, Origin: "https://invalid.example" })).status).toBe(403);
  expect((await fetch(new URL("/health", l.url))).status).toBe(200);
  expect((await fetch(new URL("/trace", l.url))).status).toBe(404);
  await l.call("get_investigation_case", { password: "sensitive", junk: l.token });
  expect(l.trace().map((e) => e.permission)).toEqual(["unauthenticated", "denied", "invalid"]);
  expect(JSON.stringify(l.trace())).not.toContain(l.token);
  expect(JSON.stringify(l.trace())).not.toContain("sensitive");
});
test("active case and token cannot be reused, reset retains evidence", async () => {
  const l = await lab();
  await l.collect();
  expect(() => prepare(l.root, "AML-HP-001", "IV-47", l.token)).toThrow();
  const id = reset(l.root);
  expect(active(l.root, id).run).toEqual(l.ctx.run);
  expect(l.trace()).toHaveLength(6);
  expect(() => prepare(l.root, "AML-HP-001", "IV-47", l.token)).toThrow(/Rotate/);
  expect(() => active(l.root, "..")).toThrow();
});
