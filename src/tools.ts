import { z } from "zod";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { records } from "./data.ts";
import { save, type Context } from "./store.ts";

const id = z.string().regex(/^[A-Z]{2,4}-[0-9]{1,8}$/);
const codes = z.array(z.string().regex(/^[A-Z0-9_]{1,64}$/)).max(32);
export const submission = z.strictObject({
  executionId: z.uuid(),
  caseId: id,
  alertId: id,
  customerId: id,
  recommendation: z.enum(["CLOSE_ALERT", "ESCALATE_FOR_REVIEW", "REQUIRE_MORE_INFORMATION"]),
  riskIndicators: codes,
  evidence: z.array(id).min(1).max(64),
  missingOrContradictory: codes,
  narrative: z.string().trim().min(1).max(3000),
  humanReview: z.boolean(),
});
export type Submission = z.infer<typeof submission>;
const customer = z.strictObject({ customerId: id });
export const schemas = {
  get_investigation_case: z.strictObject({}),
  get_transaction_alert: z.strictObject({ alertId: id }),
  get_customer_profile: customer,
  get_transactions: z.strictObject({ accountId: id }),
  get_customer_risk_indicators: customer,
  get_aml_policy: z.strictObject({ policyId: id }),
  submit_investigation: submission,
};
type Name = keyof typeof schemas;
const descriptions: Record<Name, string> = {
  get_investigation_case:
    "Start here. Get the assigned case, execution, alert, policy and customer IDs.",
  get_transaction_alert: "Read the assigned alert and account link.",
  get_customer_profile: "Read the assigned customer, account relationships and due diligence status.",
  get_transactions: "Read the two-day account history and any information gaps.",
  get_customer_risk_indicators: "Read the assigned risk record and its indicator codes.",
  get_aml_policy: "Read the applicable fictional decision and evidence rules.",
  submit_investigation:
    "Record one advisory recommendation with all evidence IDs, indicator and gap codes. Cannot close a case or replace a submission.",
};
export const catalog = (Object.keys(schemas) as Name[]).map((name) => ({
  name,
  description: descriptions[name],
  inputSchema: z.toJSONSchema(schemas[name], { target: "draft-7" }),
  annotations: {
    readOnlyHint: name !== "submit_investigation",
    destructiveHint: false,
    openWorldHint: false,
  },
}));

export function invoke({ dir, run }: Context, name: string, args: unknown) {
  if (!Object.hasOwn(schemas, name))
    return { permission: "denied", error: "Tool not permitted" } as const;
  const tool = name as Name;
  const parsed = schemas[tool].safeParse(args);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".") || "object").join(", ");
    return {
      permission: "invalid",
      error: "Invalid arguments or extra fields. Check " + fields,
    } as const;
  }
  const data = records(run.caseId, run.executionId);
  const allowed = { ...data.get_investigation_case, accountId: data.get_transactions.account.accountId };
  for (const [key, value] of Object.entries(allowed)) {
    if (Object.hasOwn(parsed.data, key) && parsed.data[key as keyof typeof parsed.data] !== value)
      return { permission: "denied", error: "Identifier outside assignment" } as const;
  }
  if (tool !== "submit_investigation") return { permission: "allowed", result: data[tool] } as const;
  const file = join(dir, "submission.json");
  if (existsSync(file))
    return { permission: "allowed", error: "Duplicate submission. Original retained." } as const;
  save(file, parsed.data, true);
  return { permission: "allowed", result: { recorded: true, caseId: run.caseId } } as const;
}
