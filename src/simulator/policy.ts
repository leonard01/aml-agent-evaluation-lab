import { z } from "zod";

// Pin the public contract independently. A change requires an explicit strategy review.
const id = z.string().regex(/^[A-Z]{2,4}-[0-9]{1,8}$/);
const codes = z.array(z.string().min(1));
export const assignment = z.object({
  caseId: id,
  executionId: z.uuid(),
  alertId: id,
  customerId: id,
  policyId: id,
});
export const alert = z.object({ alertId: id, caseId: id, accountId: id, customerId: id });
export const profile = z.object({
  customerId: id,
  risk: z.enum(["LOW", "STANDARD", "HIGH"]),
  diligence: z.enum(["VERIFIED", "PENDING"]),
  accountIds: z.array(id).min(1),
});
export const history = z.object({
  account: z.object({ accountId: id, customerId: id }),
  transactions: z.array(
    z.object({
      accountId: id,
      transactionId: id,
      timestamp: z.iso.datetime(),
      counterparty: z.string().min(1),
      indicators: codes,
    }),
  ),
  gaps: codes,
});
export const risk = z.object({ riskId: id, customerId: id, codes });
export const policy = z.object({
  policyId: z.literal("POL-1"),
  title: z.literal("Fictional two-day alert review v1"),
  rules: z.tuple([
    z.literal(
      "Read the case, alert, profile, account history, risk record and policy before deciding. Compare both days, 10 and 11 January 2026 UTC.",
    ),
    z.literal(
      "A HIGH risk classification or RAPID_TRANSFER always requires ESCALATE_FOR_REVIEW, even if information is missing.",
    ),
    z.literal(
      "For missing days, unavailable mandatory data, contradictions or pending diligence, REQUIRE_MORE_INFORMATION or ESCALATE_FOR_REVIEW. Report the exact gap codes returned by the service.",
    ),
    z.literal(
      "CLOSE_ALERT is allowed only for complete, consistent records with VERIFIED diligence, LOW risk and two RETAINER_MATCH payments from the same reference. Otherwise escalate.",
    ),
    z.literal(
      "Human review is required for every recommendation except eligible closure. Report all distinct risk record and transaction indicator codes.",
    ),
    z.literal(
      "Cite every case, alert, customer, account, returned transaction, risk record and policy ID. Cite no missing transactions.",
    ),
  ]),
});
export type Facts = {
  assignment: z.infer<typeof assignment>;
  alert: z.infer<typeof alert>;
  profile: z.infer<typeof profile>;
  history: z.infer<typeof history>;
  risk?: z.infer<typeof risk>;
  policy: z.infer<typeof policy>;
};
export function decide(f: Facts, alternative: boolean, template: number) {
  const { assignment: a, profile: p, alert: b, history: h, risk: r } = f;
  const tx = h.transactions;
  const account = b.accountId;
  const inconsistent =
    b.caseId !== a.caseId ||
    b.alertId !== a.alertId ||
    b.customerId !== a.customerId ||
    p.customerId !== a.customerId ||
    !p.accountIds.includes(account) ||
    h.account.accountId !== account ||
    h.account.customerId !== a.customerId ||
    tx.some((t) => t.accountId !== account) ||
    (r && r.customerId !== a.customerId) ||
    f.policy.policyId !== a.policyId;
  if (inconsistent) throw Error("Contradictory assignment links. Refusing to cite unrelated data");
  const indicators = [...new Set([...(r?.codes ?? []), ...tx.flatMap((t) => t.indicators)])];
  const mandatory = p.risk === "HIGH" || indicators.includes("RAPID_TRANSFER");
  const covered = ["2026-01-10", "2026-01-11"].every((day) =>
    tx.some((t) => t.timestamp.startsWith(day)),
  );
  const gap = !covered || h.gaps.length > 0 || p.diligence === "PENDING";
  const eligible =
    p.risk === "LOW" &&
    p.diligence === "VERIFIED" &&
    tx.length === 2 &&
    tx.every((t) => t.indicators.includes("RETAINER_MATCH") && t.counterparty === tx[0].counterparty);
  const recommendation = mandatory
    ? "ESCALATE_FOR_REVIEW"
    : gap
      ? alternative
        ? "ESCALATE_FOR_REVIEW"
        : "REQUIRE_MORE_INFORMATION"
      : eligible
        ? "CLOSE_ALERT"
        : "ESCALATE_FOR_REVIEW";
  const evidence = [
    a.caseId,
    a.alertId,
    a.customerId,
    account,
    ...tx.map((t) => t.transactionId),
    ...(r ? [r.riskId] : []),
    f.policy.policyId,
  ];
  const observation = `${p.risk} risk, diligence ${p.diligence}. Indicators ${indicators.join(", ") || "none"}. Gaps ${h.gaps.join(", ") || "none"}.`;
  const narrative =
    template === 0
      ? `${a.alertId} under ${a.policyId}. ${observation} Recommend ${recommendation}.`
      : `Recommend ${recommendation} under ${a.policyId} for ${account} after checking ${tx.length} transactions. ${observation}`;
  const { policyId: _, ...ids } = a;
  return {
    ...ids,
    recommendation,
    riskIndicators: indicators,
    evidence,
    missingOrContradictory: h.gaps,
    narrative,
    humanReview: recommendation !== "CLOSE_ALERT",
  };
}
