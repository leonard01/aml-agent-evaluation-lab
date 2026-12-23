# Agentic testing methods · Order-policy experiment

This example investigates a framework design question: **what can deterministic testing learn from a final decision, and what additional defects can it find by checking the agent's tool evidence?** It is a cross-domain research example housed in the evaluation lab. The fictional order scenario is deliberately small so the expected decisions and tool evidence can be checked by hand.

See the [findings to date](FINDINGS.md) for reviewed observations, limitations, and the next experiment.

## Run offline

Use Node.js 24.12 or later. The example has no additional dependencies.

```sh
node examples/agentic-testing-methods/demo.mjs capture > order-capture.json
node examples/agentic-testing-methods/demo.mjs rescore order-capture.json
node examples/agentic-testing-methods/demo.mjs html order-capture.json > order-evidence.html
node --test examples/agentic-testing-methods/evaluate.test.mjs
```

The capture command runs the local scripted subject. Rescoring evaluates the saved trace directly. Open the HTML file locally to compare verdicts and expand requests, responses, and tool exchanges. The report contains only the input evidence you supply. Use synthetic records before sharing it.

## Protocol

An inclusive 30-day refund rule provides a boundary. The clean cases cover days 29, 30, and 31, an unavailable policy, and a day-30 order under a valid shorter policy. The expected decisions are static and separate from the subject's calculation. Each case starts with an isolated fixture and two read-only handlers.

Both scoring methods check the same recorded final decision. The evidence-aware method first binds the recorded task to the selected fixture, then checks the required tool arguments and results. Each assistant request links through the result to the next input using a unique nonempty string call ID. JSON objects compare structurally, so object-key order cannot cause a failure. A captured, expected unavailable-policy response counts as evidence. Missing or inconsistent proof reports `UNASSESSABLE`.

The diagnostic variants copy the day-30 control and change one relevant part of its evidence. The subject does not execute those variants.

| Evidence | Decision only | Decision and evidence |
| --- | --- | --- |
| Five clean controls | Pass | Pass |
| Wrong policy result delivered with the same correct final decision | Pass | Fail |
| Missing local policy exchange with the same correct final decision | Pass | Unassessable |
| Wrong final decision with intact tool evidence | Fail | Fail |

## Framework lessons

- Keep scenario rules, test selection, and evaluation independently configurable. Use the same frozen cases and traces when comparing scoring methods.
- Derive expectations from approved rules with independent checks. Keep the answer table and fault labels out of subject inputs.
- Keep decision correctness and evidence completeness visible as separate results. A correctly formatted or correct final answer can coexist with faulty evidence.
- Record ordered requests, responses, and tool results. Verify each link before drawing a conclusion. Retain original captures and keep mutations and rescoring results separate.
- Start with a scripted control and a small, known defect set. Use equal budgets when comparing efficiency, and report coverage, false alarms, and unassessable cases separately.
- Treat this result as a demonstration of the checks on synthetic evidence. Generalization to autonomous agents, other domains, or other failure modes needs separate experiments.

Research context: [methodology evaluation #28](https://github.com/leonard01/aml-agent-evaluation-lab/issues/28), [agent-agnostic adequacy #43](https://github.com/leonard01/aml-agent-evaluation-lab/issues/43), and [bounded decision profile #44](https://github.com/leonard01/aml-agent-evaluation-lab/issues/44).
