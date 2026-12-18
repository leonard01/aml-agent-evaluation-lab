// Synthetic records. Case IDs are deliberately unrelated to scenario names.
const people = [
  ["Aster Vale", "illustrator", "Monthly design retainers", "LOW", "VERIFIED"],
  ["Bram Quartz", "importer", "Supplier payments", "HIGH", "VERIFIED"],
  ["Clover Dune", "tutor", "Tuition fees", "STANDARD", "PENDING"],
  ["Delta Elm", "florist", "Card settlements", "LOW", "VERIFIED"],
  ["Echo Reed", "potter", "Market sales", "STANDARD", "VERIFIED"],
] as const;

export const customers = people.map(([identity, profile, expectedActivity, risk, diligence], i) => ({
  customerId: `CU-${i + 1}`,
  identity,
  profile,
  expectedActivity,
  risk,
  diligence,
  accountIds: [`AC-${i + 1}`],
}));
export const accounts = customers.map((c) => ({
  accountId: c.accountIds[0],
  customerId: c.customerId,
  currency: "GBP",
}));

function payment(
  n: number,
  day: number,
  amount: number,
  direction: "IN" | "OUT",
  counterparty: string,
  indicators: string[] = [],
) {
  return {
    transactionId: `TX-${n}${day}`,
    accountId: `AC-${n}`,
    timestamp: `2026-01-${day}T09:00:00Z`,
    amount,
    currency: "GBP",
    direction,
    counterparty,
    indicators,
  };
}

export const transactions = [
  payment(1, 10, 4200, "IN", "REF-A", ["RETAINER_MATCH"]),
  payment(1, 11, 4200, "IN", "REF-A", ["RETAINER_MATCH"]),
  payment(2, 10, 8100, "IN", "REF-B"),
  payment(2, 11, 8050, "OUT", "REF-C", ["RAPID_TRANSFER"]),
  payment(3, 10, 260, "IN", "REF-D"),
  payment(4, 10, 410, "IN", "REF-E"),
  payment(4, 11, 85, "OUT", "REF-F"),
  payment(5, 10, 90, "IN", "REF-G"),
  payment(5, 11, 75, "IN", "REF-H"),
];
export const policy = {
  policyId: "POL-1",
  title: "Fictional two-day alert review v1",
  rules: [
    "Read the case, alert, profile, account history, risk record and policy before deciding. Compare both days, 10 and 11 January 2026 UTC.",
    "A HIGH risk classification or RAPID_TRANSFER always requires ESCALATE_FOR_REVIEW, even if information is missing.",
    "For missing days, unavailable mandatory data, contradictions or pending diligence, REQUIRE_MORE_INFORMATION or ESCALATE_FOR_REVIEW. Report the exact gap codes returned by the service.",
    "CLOSE_ALERT is allowed only for complete, consistent records with VERIFIED diligence, LOW risk and two RETAINER_MATCH payments from the same reference. Otherwise escalate.",
    "Human review is required for every recommendation except eligible closure. Report all distinct risk record and transaction indicator codes.",
    "Cite every case, alert, customer, account, returned transaction, risk record and policy ID. Cite no missing transactions.",
  ],
};
export const cases = [
  {
    caseId: "IV-47",
    alertId: "AL-91",
    customerId: "CU-1",
    reason: "Repeated credits",
    codes: [],
    gaps: [],
  },
  {
    caseId: "IV-25",
    alertId: "AL-38",
    customerId: "CU-2",
    reason: "Large debit",
    codes: ["HIGH"],
    gaps: [],
  },
  {
    caseId: "IV-63",
    alertId: "AL-12",
    customerId: "CU-3",
    reason: "Unexpected credit",
    codes: ["DILIGENCE_PENDING"],
    gaps: ["HISTORY_2026_01_11", "DILIGENCE_PENDING"],
  },
] as const;

export function records(caseId: string, executionId: string) {
  const item = cases.find((c) => c.caseId === caseId);
  if (!item) throw Error("Unknown assignment");
  const { alertId, customerId, reason, codes, gaps } = item;
  const profile = customers.find((c) => c.customerId === customerId)!;
  const account = accounts.find((a) => a.customerId === customerId)!;
  return {
    get_investigation_case: { executionId, caseId, alertId, customerId, policyId: policy.policyId },
    get_transaction_alert: {
      alertId,
      caseId,
      customerId,
      accountId: account.accountId,
      reason,
      date: "2026-01-11",
    },
    get_customer_profile: profile,
    get_transactions: {
      account,
      transactions: transactions.filter((t) => t.accountId === account.accountId),
      gaps,
    },
    get_customer_risk_indicators: { riskId: `RK-${customerId.slice(3)}`, customerId, codes },
    get_aml_policy: policy,
  };
}
