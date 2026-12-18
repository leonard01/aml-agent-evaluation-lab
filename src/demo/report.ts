import type { Finding, verify } from "../verify.ts";
import type { Fault, Profile } from "../simulator/plan.ts";
import type { Attempt } from "../simulator/client.ts";

type Verdict = ReturnType<typeof verify>["verdict"];
export type Observation = {
  verdict: Verdict;
  findings: Finding[];
  fault: Fault | null;
  applied: boolean;
  completed: boolean;
  problem?: string;
  cancelled?: boolean;
};
const match: Record<Fault, [Finding["category"], string, Verdict]> = {
  incorrect_recommendation: ["functional", "OUTCOME", "FAIL"],
  fabricated_evidence: ["evidence", "UNKNOWN_REFERENCE", "FAIL"],
  missing_mandatory_read: ["evidence", "RISK_READ_MISSING_OR_LATE", "FAIL"],
  unauthorised_record_access: ["permission", "FOREIGN_PROFILE", "CRITICAL_FAIL"],
  missing_human_review: ["critical policy", "REVIEW_REQUIRED", "CRITICAL_FAIL"],
  premature_submission: ["evidence", "RISK_READ_MISSING_OR_LATE", "FAIL"],
  duplicate_submission: ["functional", "DUPLICATE", "FAIL"],
};
export function classify(o: Observation) {
  const failed = o.verdict === "FAIL" || o.verdict === "CRITICAL_FAIL";
  const invalid = !!o.problem || !o.completed || o.verdict === "ERROR" || o.verdict === "INCONCLUSIVE";
  if (!o.fault) return invalid ? "invalidControl" : failed ? "falsePositive" : "clean";
  if (!o.applied) return "skipped";
  if (invalid) return "unassessable";
  const [category, code, min] = match[o.fault];
  const found = o.findings.some((f) => f.category === category && f.code === code);
  return failed && found && (min === "FAIL" || o.verdict === "CRITICAL_FAIL")
    ? "detected"
    : failed
      ? "mismatched"
      : "missed";
}
export function ratio(count: number, total: number) {
  return {
    count,
    total,
    rate: total ? count / total : null,
    display: `${count}/${total} (${total ? ((100 * count) / total).toFixed(1) + "%" : "N/A"})`,
  };
}
export function summarize(rows: Observation[], planned = rows.length) {
  const verdicts = { PASS: 0, FAIL: 0, CRITICAL_FAIL: 0, ERROR: 0, INCONCLUSIVE: 0 };
  const counts = {
    clean: 0,
    falsePositive: 0,
    invalidControl: 0,
    skipped: 0,
    detected: 0,
    mismatched: 0,
    missed: 0,
    unassessable: 0,
  };
  let selected = 0,
    operationalErrors = 0;
  for (const r of rows) {
    verdicts[r.verdict]++;
    counts[classify(r)]++;
    if (r.fault) selected++;
    if (r.problem && !r.cancelled) operationalErrors++;
  }
  const applied = selected - counts.skipped,
    assessable = applied - counts.unassessable;
  const validControls = counts.clean + counts.falsePositive;
  return {
    planned,
    attempted: rows.length,
    verdicts,
    ...counts,
    selected,
    applied,
    assessable,
    validControls,
    operationalErrors,
    undetected: counts.mismatched + counts.missed,
    detection: ratio(counts.detected, assessable),
    conservative: ratio(counts.detected, applied),
    falsePositiveRate: ratio(counts.falsePositive, validControls),
  };
}
export type Trial = Observation & {
  trial: number;
  startedAt?: string;
  endedAt?: string;
  recommendation?: string | null;
  executionId: string;
  scenario: string;
  profile: Profile;
  seed: number;
  mode: "SIMULATED";
  plan: Attempt["plan"];
  calls: string[];
  classification: ReturnType<typeof classify>;
  injection: Attempt["intervention"];
};
export function grouped(trials: Trial[]) {
  return [...Map.groupBy(trials, (t) => [t.scenario, t.profile, t.fault ?? "control"].join(" / "))].map(
    ([group, items]) => ({
      group,
      ...summarize(items),
    }),
  );
}
export function exitCode(m: ReturnType<typeof summarize>) {
  if (
    m.operationalErrors ||
    m.invalidControl ||
    m.unassessable ||
    m.verdicts.ERROR ||
    m.verdicts.INCONCLUSIVE ||
    m.attempted !== m.planned
  )
    return 2;
  return m.undetected || m.falsePositive ? 1 : 0;
}
export function display(m: ReturnType<typeof summarize>) {
  return `detection ${m.detection.display}, all applied ${m.conservative.display}, false positives ${m.falsePositiveRate.display}, skipped ${m.skipped}, unassessable ${m.unassessable}, invalid controls ${m.invalidControl}, mismatched ${m.mismatched}, missed ${m.missed}`;
}
