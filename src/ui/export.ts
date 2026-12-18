import { evidence, meta, type Roots, type Result, type Info } from "./archive.ts";
export const formats = ["json", "trials", "assertions", "faults", "html"] as const;
export type Format = (typeof formats)[number];
export function clean<T>(obj: T): T {
  return JSON.parse(
    JSON.stringify(obj, (key, value) => {
      if (/password|authorization|credential|secret|token|cookie|api.?key|^pid$/i.test(key))
        return undefined;
      if (typeof value !== "string") return value;
      return value
        .replace(
          /(?:Bearer\s+|(?:sk-|ghp_|github_pat_))\S+|(?:token|password|api.key|secret)\s*[:=]\s*\S+/gi,
          "[redacted]",
        )
        .replace(
          /(?:[A-Za-z]:[\\/]|\/(?:Users|home|tmp|var|private|etc|root|mnt|opt)\/)[^\n]*/gi,
          "[path]",
        );
    }),
  );
}
const str = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v ?? null));
const escape = (x: unknown) =>
  str(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
function csv(rows: Record<string, unknown>[], fallback: string[]) {
  const fields = rows.length ? Object.keys(rows[0]) : fallback;
  const line = (row: unknown[]) =>
    row
      .map((x) => {
        const s = str(x);
        return '"' + (/^\s*[=+\-@\t\r\n]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
      })
      .join(",");
  return [line(fields), ...rows.map((r) => line(fields.map((f) => r[f])))].join("\r\n");
}
export function download(format: Format, root: Roots, batches: Info[], result: Result) {
  const selected = batches.filter((b) => result.ids.includes(b.batchId));
  const data = clean({
    ...result,
    schemaVersion: 1,
    batches: selected.map(meta),
    rows: result.rows.map((r) => ({
      ...r,
      evidence: evidence(
        root,
        selected.find((b) => b.batchId === r.batchId)!,
        r,
      ),
    })),
  });
  if (format === "json") return JSON.stringify(data, null, 2);
  const { metrics: m, groups, scope } = data;
  const context = {
    scope,
    mode: scope.mode,
    passRate: m.pass.display,
    detection: m.detection?.detection.display ?? "N/A",
    conservative: m.detection?.conservative.display ?? "N/A",
    falsePositiveRate: m.detection?.falsePositiveRate.display ?? "N/A",
  };
  const base = (r: (typeof data.rows)[number]) => {
    const b = data.batches.find((x) => x.batchId === r.batchId)!;
    return {
      batchId: b.batchId,
      trial: r.trial,
      executionId: r.executionId,
      scenario: r.scenario,
      verdict: r.verdict ?? "NOT_EVALUATED",
      profile: r.profile,
      seed: r.seed,
      status: b.status,
      versions: b.versions ?? "UNKNOWN",
      ...context,
    };
  };
  if (format === "trials")
    return csv(
      data.rows.map((r) => ({
        ...base(r),
        recommendation: r.recommendation,
        narrative: r.evidence.submission?.narrative,
        fault: r.fault,
        applied: r.applied,
        classification: r.classification,
        findings: r.findings,
        problem: r.problem,
      })),
      ["batchId", "trial", "scenario", "verdict"],
    );
  if (format === "assertions")
    return csv(
      data.rows.flatMap((r) =>
        (r.evidence.report?.assertions ?? []).map((a) => ({
          ...base(r),
          batchStatus: base(r).status,
          assertionVersion: r.evidence.report?.assertionVersion,
          ...a,
        })),
      ),
      ["batchId", "trial", "id", "status"],
    );
  if (format === "faults")
    return csv(
      groups.map((g) => ({
        ...context,
        ...g,
        batches: data.batches.map((b) => [b.batchId, b.versions ?? "UNKNOWN", b.status]),
      })),
      ["group", "detected", "applied", "assessable"],
    );
  function table(head: string[], rows: unknown[][]) {
    return (
      "<table><thead><tr>" +
      head.map((h) => "<th>" + escape(h) + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows
        .map((row) => "<tr>" + row.map((v) => "<td>" + escape(v) + "</td>").join("") + "</tr>")
        .join("") +
      "</tbody></table>"
    );
  }
  const pre = (v: unknown) => "<pre>" + escape(JSON.stringify(v, null, 2)) + "</pre>";
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>AML evaluation report</title><style>body{max-width:1080px;margin:3em auto;font:15px system-ui;color:#15334a}td,th{border-bottom:1px solid #ccc;padding:8px;text-align:left}pre{white-space:pre-wrap;background:#eef5f5;padding:1em}td,pre{overflow-wrap:anywhere}table{width:100%}</style><h1>AML evaluation · ' +
    escape(scope.mode) +
    "</h1><p>Fictional policy. Only completed evaluated verdicts enter pass rate. Detection requires the matching finding on an assessable intervention. Simulation cannot establish model accuracy or regulatory validity. Narrative semantics are outside verification.</p>" +
    pre(context) +
    "<h2>Summary</h2>" +
    pre(m) +
    "<h2>Critical findings</h2>" +
    pre(data.rows.filter((r) => r.verdict === "CRITICAL_FAIL").map((r) => [r.executionId, r.findings])) +
    "<h2>Scenarios and interventions</h2>" +
    table(
      ["Group", "Detection", "All applied", "False positives"],
      groups.map((g) => [
        g.group,
        g.detection.display,
        g.conservative.display,
        g.falsePositiveRate.display,
      ]),
    ) +
    "<h2>Investigations</h2>" +
    table(
      ["Batch", "Trial", "Scenario", "Recommendation", "Verdict", "Intervention", "Findings"],
      data.rows.map((r) => [
        r.batchId,
        r.trial,
        r.scenario,
        r.recommendation,
        r.verdict,
        r.fault,
        r.findings,
      ]),
    ) +
    "<h2>Configuration and replay</h2><p>In Execution History choose the batch and Run again, or restore the ordered cases, weights, delay, seed and count below. Check versions before comparison. External runs require the owner workflow and may vary.</p>" +
    pre(data.batches) +
    "</html>"
  );
}
