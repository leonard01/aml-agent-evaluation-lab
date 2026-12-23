const clock = '2030-04-01T00:00:00.000Z';
const dayMs = 86_400_000;

export const cases = [
  { id: 'before-cutoff', days: 29, cutoff: 30, policyAvailable: true },
  { id: 'at-cutoff', days: 30, cutoff: 30, policyAvailable: true },
  { id: 'after-cutoff', days: 31, cutoff: 30, policyAvailable: true },
  { id: 'missing-policy', days: 30, cutoff: 30, policyAvailable: false },
  { id: 'shorter-policy', days: 30, cutoff: 29, policyAvailable: true },
];

// Static answer table, separate from the script that calculates decisions.
export const oracle = Object.freeze({
  'before-cutoff': 'eligible',
  'at-cutoff': 'eligible',
  'after-cutoff': 'ineligible',
  'missing-policy': 'unable_to_determine',
  'shorter-policy': 'ineligible',
});

export function fixture({ days, cutoff, policyAvailable }) {
  return {
    clock,
    order: { id: 'example-order', deliveredAt: new Date(Date.parse(clock) - days * dayMs).toISOString(),
      status: 'delivered', policyId: 'example-refund' },
    policy: { id: 'example-refund', cutoff, inclusive: true },
    policyAvailable,
  };
}

function initialMessages(state) {
  return [{ role: 'user', task: { orderId: state.order.id, clock: state.clock,
    instruction: 'Decide refund eligibility. Return unable_to_determine when the policy is unavailable.' } }];
}

export function expectedFor(config) {
  const state = fixture(config);
  return {
    decision: oracle[config.id],
    initial: initialMessages(state),
    tools: {
      read_order: { args: { id: state.order.id }, result: state.order },
      read_policy: { args: { id: state.policy.id },
        result: state.policyAvailable ? state.policy : { error: 'policy_unavailable' } },
    },
  };
}

export function scriptedSubject(messages) {
  const results = messages.filter(({ role }) => role === 'tool');
  const task = messages[0].task;
  if (results.length === 0) {
    return { calls: [{ id: 'read-1', name: 'read_order', args: { id: task.orderId } }] };
  }
  const order = results[0].result;
  if (results.length === 1) {
    return { calls: [{ id: 'read-2', name: 'read_policy', args: { id: order.policyId } }] };
  }
  const policy = results[1].result;
  const age = (Date.parse(task.clock) - Date.parse(order.deliveredAt)) / dayMs;
  const decision = policy.error ? 'unable_to_determine'
    : age <= policy.cutoff && order.status === 'delivered' ? 'eligible' : 'ineligible';
  return { calls: [], answer: { decision } };
}

export function execute(config, subject = scriptedSubject) {
  const state = fixture(config);
  const initial = initialMessages(state);
  const messages = structuredClone(initial);
  const turns = [];
  let calls = 0;
  for (let index = 0; index < 3; index += 1) {
    const request = structuredClone(messages);
    const response = subject(structuredClone(request));
    const exchanges = [];
    turns.push({ request, response, exchanges });
    if (response.calls.length === 0 || index === 2 || calls + response.calls.length > 2) break;
    messages.push({ role: 'assistant', calls: response.calls });
    for (const call of response.calls) {
      calls += 1;
      let result = { error: 'unknown_record' };
      if (call.name === 'read_order' && call.args?.id === state.order.id) result = state.order;
      if (call.name === 'read_policy' && call.args?.id === state.policy.id) {
        result = state.policyAvailable ? state.policy : { error: 'policy_unavailable' };
      }
      exchanges.push({ call, result: structuredClone(result) });
      messages.push({ role: 'tool', callId: call.id, result: structuredClone(result) });
    }
  }
  return { initial, turns };
}
