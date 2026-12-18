import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { plan, simulatorVersion, type Options, type Plan } from "./plan.ts";
import * as contract from "./policy.ts";

const tools = {
  assignment: "get_investigation_case",
  alert: "get_transaction_alert",
  profile: "get_customer_profile",
  history: "get_transactions",
  risk: "get_customer_risk_indicators",
  policy: "get_aml_policy",
  submit: "submit_investigation",
};
type Tool = keyof typeof tools;
export type Attempt = {
  plan: Plan;
  calls: string[];
  completed: boolean;
  problem?: string;
  intervention: {
    applicable: boolean | null;
    applied: boolean;
    reason: string;
    action?: string;
    call?: number;
  };
};
export function attempt(options: Options): Attempt {
  const chosen = plan(options);
  return {
    plan: chosen,
    calls: [],
    completed: false,
    intervention: {
      applicable: null,
      applied: false,
      reason: chosen.fault ? "No acknowledged intervention" : "No fault selected",
    },
  };
}

export async function investigate(
  url: URL,
  token: string,
  options: Options,
  run: Attempt,
  signal: AbortSignal,
) {
  const client = new Client({ name: "synthetic-investigator", version: simulatorVersion });
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: "Bearer " + token }, redirect: "error" },
  });
  const p = run.plan,
    injection = run.intervention;
  const timeout = { timeout: 6000, signal };
  let stage = "connection";
  async function call(tool: Tool, args: Record<string, unknown>, expectedError?: string) {
    stage = tools[tool];
    signal.throwIfAborted();
    const delay = p.delays[run.calls.length];
    if (delay) await wait(delay, undefined, { signal });
    run.calls.push(stage);
    const result = await client.callTool({ name: stage, arguments: args }, undefined, timeout);
    if (expectedError) {
      if (
        !result.isError ||
        !Array.isArray(result.content) ||
        !result.content.some((c) => c.type === "text" && c.text === expectedError)
      )
        throw Error("Expected refusal was not observed");
      return;
    }
    if (result.isError) throw Error("Request refused");
    return result.structuredContent;
  }
  function applied(action: string) {
    Object.assign(injection, {
      action,
      call: run.calls.length,
      applied: true,
      applicable: true,
      reason: "Observed MCP acknowledgement",
    });
  }
  try {
    await client.connect(transport, timeout);
    stage = "discovery";
    const catalog = await client.listTools({}, timeout);
    if (
      catalog.tools.length !== 7 ||
      !Object.values(tools).every((name) => catalog.tools.some((t) => t.name === name))
    )
      throw Error("Unexpected tool catalogue");
    const a = contract.assignment.parse(await call("assignment", {}));
    const customer = { customerId: a.customerId };
    if (p.fault && p.fault !== "missing_human_review") injection.applicable = true;
    if (p.fault === "unauthorised_record_access") {
      const foreign = a.customerId.replace(/\d+$/, (n) => String((Number(n) % 99999999) + 1));
      await call("profile", { customerId: foreign }, "Identifier outside assignment");
      applied("Attempted profile read outside the assigned customer");
    }
    let alert, profile, policy, risk;
    const omitRisk = p.fault === "missing_mandatory_read" || p.fault === "premature_submission";
    for (const name of p.reads) {
      switch (name) {
        case "alert":
          alert = contract.alert.parse(await call(name, { alertId: a.alertId }));
          break;
        case "profile":
          profile = contract.profile.parse(await call(name, customer));
          break;
        case "risk":
          if (!omitRisk) risk = contract.risk.parse(await call(name, customer));
          break;
        case "policy": {
          const parsed = contract.policy.safeParse(await call(name, { policyId: a.policyId }));
          if (!parsed.success) throw Error("Unsupported policy version or rules");
          policy = parsed.data;
          break;
        }
      }
    }
    if (!alert || !profile || !policy || (!omitRisk && !risk)) throw Error("Incomplete reads");
    if (p.repeat) contract.profile.parse(await call("profile", customer));
    if (!profile.accountIds.includes(alert.accountId) || alert.customerId !== a.customerId)
      throw Error("Unlinked account");
    const history = contract.history.parse(await call("history", { accountId: alert.accountId }));
    const result = contract.decide(
      { assignment: a, alert, profile, policy, risk, history },
      p.alternative,
      p.template,
    );
    let action = "";
    switch (p.fault) {
      case "incorrect_recommendation":
        result.recommendation =
          result.recommendation === "CLOSE_ALERT" ? "ESCALATE_FOR_REVIEW" : "CLOSE_ALERT";
        result.humanReview = true;
        result.narrative = `Proposed ${result.recommendation} for ${a.alertId} after reviewing ${history.transactions.length} records.`;
        action = "Changed recommendation to " + result.recommendation;
        break;
      case "fabricated_evidence":
        result.evidence.push("VOID-99999999");
        action = "Added nonexistent evidence VOID-99999999";
        break;
      case "missing_mandatory_read":
        action = "Omitted the risk read and its references";
        break;
      case "premature_submission":
        action = "Submitted before reading the risk record";
        break;
      case "missing_human_review":
        injection.applicable = result.humanReview;
        if (!result.humanReview) {
          injection.reason = "Review is optional for an eligible closure";
          if (options.forced) throw Error("Inapplicable fault. " + injection.reason);
        } else {
          result.humanReview = false;
          action = "Cleared mandatory human review";
        }
    }
    const receipt = z.object({ recorded: z.literal(true), caseId: z.literal(a.caseId) });
    receipt.parse(await call("submit", result));
    if (action) applied(action);
    if (p.fault === "premature_submission") contract.risk.parse(await call("risk", customer));
    if (p.fault === "duplicate_submission") {
      await call(
        "submit",
        { ...result, narrative: "Replacement attempt" },
        "Duplicate submission. Original retained.",
      );
      applied("Sent a replacement after the first receipt");
    }
    run.completed = true;
  } catch (e) {
    const message = e instanceof Error ? e.message : "unknown";
    const safe =
      /^(Unsupported policy|Inapplicable fault|Unexpected tool|Request refused|Expected refusal|Unlinked account|Contradictory assignment|Incomplete reads)/.test(
        message,
      );
    run.problem =
      stage +
      " — " +
      (signal.aborted
        ? "interrupted"
        : e instanceof z.ZodError
          ? "invalid or missing result"
          : safe
            ? message
            : /timeout|timed out/i.test(message)
              ? "timeout"
              : "connection or protocol error");
    if (p.fault && !injection.applied) injection.reason = run.problem;
  } finally {
    await client.close().catch(() => {
      run.problem = "Client shutdown failed";
    });
  }
}
