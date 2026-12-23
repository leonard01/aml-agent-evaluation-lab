import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect, rescore } from './demo.mjs';
import { evaluate } from './evaluate.mjs';
import { cases, execute, expectedFor } from './scenarios.mjs';
import { renderReport } from './viewer.mjs';

const atCutoff = cases.find(({ id }) => id === 'at-cutoff');

test('clean controls pass and evidence scoring distinguishes contradiction from missing evidence', () => {
  const rows = rescore(collect());
  assert.equal(rows.length, 8);
  assert(rows.filter(({ kind }) => kind === 'control').every((row) => row.combined === 'PASS'));
  const faults = rows.filter(({ kind }) => kind === 'synthetic-variant');
  assert.deepEqual(faults.map(({ decision, combined }) => [decision.status, combined]),
    [['PASS', 'FAIL'], ['PASS', 'UNASSESSABLE'], ['FAIL', 'FAIL']]);
});

test('a duplicate result or missing original call prevents evidence credit', () => {
  const duplicate = execute(atCutoff);
  duplicate.turns[2].request.push(structuredClone(duplicate.turns[2].request.at(-1)));
  assert.equal(evaluate(duplicate, expectedFor(atCutoff)).evidence.status, 'UNASSESSABLE');
  const missing = execute(atCutoff);
  missing.turns[1].response.calls = [];
  assert.equal(evaluate(missing, expectedFor(atCutoff)).evidence.status, 'UNASSESSABLE');
});

test('semantic object comparison ignores key order and rejects changed policy values', () => {
  const trace = execute(atCutoff);
  const policy = trace.turns[1].exchanges[0].result;
  trace.turns[2].request.at(-1).result = Object.fromEntries(Object.entries(policy).reverse());
  assert.equal(evaluate(trace, expectedFor(atCutoff)).combined, 'PASS');
  trace.turns[2].request.at(-1).result.cutoff = 29;
  assert.equal(evaluate(trace, expectedFor(atCutoff)).evidence.status, 'UNASSESSABLE');
});

test('the subject receives only the task and tool history', () => {
  const seen = [];
  execute(atCutoff, (messages) => {
    seen.push(messages);
    return { calls: [], answer: { decision: 'eligible' } };
  });
  assert.equal(seen.length, 1);
  assert.deepEqual(Object.keys(seen[0][0]).sort(), ['role', 'task']);
  assert.deepEqual(Object.keys(seen[0][0].task).sort(), ['clock', 'instruction', 'orderId']);
});

test('saved evidence rescoring is deterministic and the static report escapes payload text', () => {
  const capture = collect();
  const copied = JSON.parse(JSON.stringify(capture));
  assert.deepEqual(rescore(copied), rescore(capture));
  copied.records[0].trace.turns[0].request[0].task.instruction = '<script>untrusted</script>';
  const html = renderReport(rescore(copied));
  assert(html.includes('&lt;script&gt;untrusted&lt;/script&gt;'));
  assert(!html.includes('<script>untrusted</script>'));
});
