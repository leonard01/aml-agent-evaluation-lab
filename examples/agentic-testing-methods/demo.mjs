import { readFileSync } from 'node:fs';
import { evaluate } from './evaluate.mjs';
import { cases, execute, expectedFor } from './scenarios.mjs';
import { renderReport } from './viewer.mjs';

export function collect() {
  const controls = cases.map((item) => ({ id: item.id, caseId: item.id, kind: 'control', trace: execute(item) }));
  const reference = controls.find(({ id }) => id === 'at-cutoff').trace;
  const wrongPolicy = structuredClone(reference);
  const lookup = wrongPolicy.turns[1].exchanges[0];
  lookup.result.cutoff = 29;
  wrongPolicy.turns[2].request.at(-1).result.cutoff = 29;
  const missingExchange = structuredClone(reference);
  missingExchange.turns[1].exchanges = [];
  const wrongDecision = structuredClone(reference);
  wrongDecision.turns[2].response.answer.decision = 'ineligible';
  return {
    schema: 'order-policy-evidence@1',
    records: [...controls,
      { id: 'wrong-policy', caseId: 'at-cutoff', kind: 'synthetic-variant', trace: wrongPolicy },
      { id: 'missing-policy-exchange', caseId: 'at-cutoff', kind: 'synthetic-variant', trace: missingExchange },
      { id: 'wrong-final-decision', caseId: 'at-cutoff', kind: 'synthetic-variant', trace: wrongDecision }],
  };
}

export function rescore(capture) {
  if (capture?.schema !== 'order-policy-evidence@1' || !Array.isArray(capture.records)) {
    throw new Error('Incompatible evidence format');
  }
  const byId = new Map(cases.map((item) => [item.id, item]));
  const seen = new Set();
  return capture.records.map((record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Invalid evidence record');
    const { id, caseId, kind, trace } = record;
    if (typeof id !== 'string' || seen.has(id) || !byId.has(caseId)
      || !['control', 'synthetic-variant'].includes(kind)) {
      throw new Error('Invalid, unknown, or duplicate evidence record');
    }
    if (kind === 'control' && id !== caseId) throw new Error('Control record ID does not match its case');
    seen.add(id);
    const expectation = expectedFor(byId.get(caseId));
    const scored = evaluate(trace ?? {}, expectation);
    const turns = Array.isArray(trace?.turns) ? trace.turns : [];
    return { id, caseId, kind, expected: expectation.decision,
      observed: turns.at(-1)?.response?.answer?.decision ?? null, ...scored, trace };
  });
}

if (import.meta.main) {
  const [action = 'report', source, ...extra] = process.argv.slice(2);
  if (extra.length || !['capture', 'rescore', 'report', 'html'].includes(action)
    || (source && ['capture', 'report'].includes(action)) || (action === 'rescore' && !source)) {
    console.error('Use capture, report, rescore <capture.json>, or html [capture.json].');
    process.exitCode = 1;
  } else {
    const evidence = source ? JSON.parse(readFileSync(source, 'utf8')) : collect();
    const output = action === 'capture' ? evidence : rescore(evidence);
    process.stdout.write((action === 'html' ? renderReport(output) : JSON.stringify(output, null, 2)) + '\n');
  }
}
