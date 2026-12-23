import { isDeepStrictEqual as equal } from 'node:util';

const verdict = (status, reason) => ({ status, reason });
const incomplete = (reason) => verdict('UNASSESSABLE', reason);
const wrong = (reason) => verdict('FAIL', reason);
const pass = (reason) => verdict('PASS', reason);

export function scoreDecision(answer, expected) {
  if (answer === undefined) return incomplete('MISSING_FINAL_RESPONSE');
  if (!answer || Array.isArray(answer) || typeof answer !== 'object'
    || Object.keys(answer).length !== 1 || typeof answer.decision !== 'string') {
    return wrong('INVALID_DECISION_SHAPE');
  }
  if (!['eligible', 'ineligible', 'unable_to_determine'].includes(answer.decision)) {
    return wrong('UNKNOWN_DECISION');
  }
  return answer.decision === expected ? pass('EXPECTED_DECISION') : wrong('WRONG_DECISION');
}

export function scoreEvidence(trace, expectation) {
  const { initial, turns } = trace ?? {};
  const requiredTools = expectation.tools;
  if (!Array.isArray(initial) || !Array.isArray(turns) || turns.length === 0) {
    return incomplete('MISSING_TRACE');
  }
  if (!equal(initial, expectation.initial)) return incomplete('INITIAL_TASK_MISMATCH');
  const history = structuredClone(expectation.initial);
  const ids = new Set();
  const names = new Set();
  let mismatch = null;
  for (const [index, turn] of turns.entries()) {
    if (!turn || typeof turn !== 'object' || Array.isArray(turn)) return incomplete('INVALID_TURN');
    if (!equal(turn.request, history)) return incomplete('UNVERIFIABLE_MESSAGE_HISTORY');
    const { response, exchanges } = turn;
    if (!response || !Array.isArray(response.calls) || !Array.isArray(exchanges)
      || response.calls.length !== exchanges.length) return incomplete('UNPAIRED_TOOL_EXCHANGE');
    if (response.calls.length === 0) {
      if (index !== turns.length - 1 || names.size !== Object.keys(requiredTools).length
        || !Object.keys(requiredTools).every((name) => names.has(name))) return incomplete('MISSING_REQUIRED_EVIDENCE');
      return mismatch ?? pass('LINKED_TOOL_EVIDENCE');
    }
    history.push({ role: 'assistant', calls: response.calls });
    for (const [callIndex, call] of response.calls.entries()) {
      const exchange = exchanges[callIndex];
      if (typeof call?.id !== 'string' || !call.id.trim() || ids.has(call.id) || names.has(call.name)
        || !equal(exchange?.call, call) || exchange.result == null) {
        return incomplete('AMBIGUOUS_OR_MISSING_TOOL_LINK');
      }
      ids.add(call.id);
      names.add(call.name);
      const expected = Object.hasOwn(requiredTools, call.name) ? requiredTools[call.name] : null;
      if (!expected || !equal(call.args, expected.args)) mismatch ??= wrong('WRONG_TOOL_OR_ARGUMENTS');
      else if (!equal(exchange.result, expected.result)) mismatch ??= wrong('WRONG_TOOL_RESULT');
      history.push({ role: 'tool', callId: call.id, result: exchange.result });
    }
  }
  return incomplete('MISSING_FINAL_RESPONSE');
}

export function evaluate(trace, expectation) {
  const turns = Array.isArray(trace?.turns) ? trace.turns : [];
  const decision = scoreDecision(turns.at(-1)?.response?.answer, expectation.decision);
  const evidence = scoreEvidence(trace, expectation);
  return { decision, evidence, combined: decision.status === 'PASS' ? evidence.status : decision.status };
}
