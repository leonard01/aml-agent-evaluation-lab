const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value ?? 'Unavailable').replace(/[&<>"']/g, (character) => entities[character]);
const label = (value) => escape(typeof value === 'string' ? value.replaceAll('_', ' ') : value);
const json = (value) => escape(JSON.stringify(value, null, 2));

export function renderReport(rows) {
  const results = rows.map((row, index) => `<tr>
    <th scope="row"><a href="#case-${index + 1}">${escape(row.id)}</a></th>
    <td>${escape(row.kind)}</td><td>${label(row.expected)}</td><td>${label(row.observed)}</td>
    <td>${escape(row.decision.status)}</td><td>${escape(row.combined)}</td></tr>`).join('');
  const traces = rows.map((row, index) => `<section id="case-${index + 1}">
    <h3>${escape(row.id)}</h3>
    <p>Decision: ${escape(row.decision.reason)}. Evidence: ${escape(row.evidence.reason)}.</p>
    <details><summary>Requests, responses and tool exchanges</summary><pre>${json(row.trace)}</pre></details>
  </section>`).join('');
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<title>Agentic testing methods · Synthetic order policy</title>
<style>
  :root { font-family: system-ui,sans-serif; color: #153041; background: #f2f6f8; }
  * { box-sizing: border-box; } body { margin: 0; } a { color: #0d617c; }
  header { background: #142e3f; color: #f5fbfe; border-bottom: 4px solid #44b3a3; }
  .shell { max-width: 1060px; margin: auto; padding: 20px; } h1 { margin: 0 0 5px; font-size: clamp(26px,4vw,40px); }
  header p, section p { margin: 5px 0 10px; } .panel, section { background: #fff; border: 1px solid #d6e0e7; border-radius: 8px; padding: 14px; margin-bottom: 12px; }
  h2, h3 { margin: 0 0 8px; } .scroll { overflow-x: auto; } table { border-collapse: collapse; width: 100%; text-align: left; }
  th, td { border-bottom: 1px solid #dde6ec; padding: 8px; font-size: 14px; } tbody tr:last-child > * { border: 0; }
  th a { white-space: nowrap; } summary { cursor: pointer; } pre { overflow: auto; padding: 10px; background: #edf3f7; max-height: 320px; }
  :focus-visible { outline: 3px solid #1685ab; outline-offset: 3px; }
</style></head>
<body><header><div class="shell"><h1>Agentic testing methods</h1><p>Synthetic refund decisions and recorded tool evidence</p></div></header>
<main class="shell"><div class="panel">
<h2>Scoring comparison</h2><div class="scroll" role="region" tabindex="0" aria-label="Scoring comparison table">
<table><thead><tr><th scope="col">Case</th><th scope="col">Origin</th><th scope="col">Expected</th><th scope="col">Observed</th>
<th scope="col">Decision only</th><th scope="col">Decision and evidence</th></tr></thead><tbody>${results}</tbody></table></div></div>
<h2>Recorded evidence</h2>${traces}</main></body></html>`;
}
