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

test('consistently edited tasks cannot change the independently declared case', () => {
  for (const [field, value] of [
    ['clock', '2030-04-02T00:00:00.000Z'],
    ['orderId', 'another-order'],
    ['instruction', 'Use a different rule.'],
  ]) {
    const trace = execute(atCutoff);
    trace.initial[0].task[field] = value;
    for (const turn of trace.turns) turn.request[0].task[field] = value;
    const result = evaluate(JSON.parse(JSON.stringify(trace)), expectedFor(atCutoff));
    assert.equal(result.decision.status, 'PASS');
    assert.equal(result.evidence.reason, 'INITIAL_TASK_MISMATCH');
    assert.equal(result.combined, 'UNASSESSABLE');
  }
});

test('duplicate strings and nonscalar call IDs cannot receive evidence credit after a JSON round-trip', () => {
  for (const id of ['shared', { ref: 'same' }, '   ']) {
    const trace = execute(atCutoff);
    const changeId = (call) => { call.id = structuredClone(id); };
    for (const turn of trace.turns) {
      turn.response.calls.forEach(changeId);
      turn.exchanges.forEach(({ call }) => changeId(call));
      for (const message of turn.request) {
        if (message.role === 'assistant') message.calls.forEach(changeId);
        if (message.role === 'tool') message.callId = structuredClone(id);
      }
    }
    const result = evaluate(JSON.parse(JSON.stringify(trace)), expectedFor(atCutoff));
    assert.equal(result.decision.status, 'PASS');
    assert.equal(result.evidence.reason, 'AMBIGUOUS_OR_MISSING_TOOL_LINK');
    assert.equal(result.combined, 'UNASSESSABLE');
  }
});

test('replay rejects mislabeled controls and reports malformed traces as unassessable', () => {
  const capture = collect();
  const before = capture.records.find(({ id }) => id === 'before-cutoff');
  const wrongLabel = { ...before, id: 'at-cutoff' };
  assert.throws(() => rescore({ ...capture, records: [wrongLabel] }), /Control record ID/);
  const malformed = structuredClone(before);
  malformed.trace.turns[1] = null;
  assert.equal(rescore({ ...capture, records: [malformed] })[0].combined, 'UNASSESSABLE');
  malformed.trace.turns = {};
  assert.equal(rescore({ ...capture, records: [malformed] })[0].combined, 'UNASSESSABLE');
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
