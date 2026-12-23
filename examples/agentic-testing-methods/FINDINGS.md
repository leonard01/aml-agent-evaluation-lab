# Agentic testing research · Findings to date

**Stage:** Initial proof of concept complete. The findings below cover small, controlled order-policy experiments. This page will grow as new experiments are reviewed.

## What we learned

| Practice | Observation | Implication |
| --- | --- | --- |
| **Write the expected outcome independently.** | A static answer table and clean controls made it possible to identify one planted cutoff error. At equal case counts, the boundary suite exposed the error and the representative suite missed it. | Use an approved rule and independently checked expectations. Include the exact boundary and nearby values when a rule changes at a cutoff. |
| **Check the decision and the supporting evidence.** | A correct answer passed final-answer scoring even when a deliberately edited trace carried the wrong policy. The evidence check failed the contradiction and marked a missing tool record unassessable. Both methods caught a wrong final decision. | Report decision correctness and evidence integrity separately. Keep failures, missing evidence, and clean controls visible. |
| **Verify what reached the agent.** | A reviewer found false passes when a recorded task could be edited consistently or when ambiguous call IDs broke provenance. Another check incorrectly failed reordered JSON fields. | Bind requests to the selected fixture. Link each actual assistant call, local result, and subsequent input with a unique ID. Compare JSON values structurally and verify saved bytes separately. |
| **Use matched conditions to test behavior.** | In small live comparisons, the agent changed its answer when a valid cutoff changed and returned the requested abstention when its policy lookup failed. | Change one condition at a time, verify the treatment reached the agent, and score each outcome against its own approved expectation. |
| **Save exchanges before deriving the report.** | A live runner saved the individual responses before its final summary failed. Offline rescoring rebuilt the report from those records. | Checkpoint evidence as the run proceeds. Keep aggregates reproducible from the raw record and verify them before acceptance. |

## Evidence and limits

The [offline example](README.md) reproduces five clean controls and three synthetic scoring variants. It can capture, rescore, and display the evidence without live inference. The live observations above are summaries of locally retained experiments. The repository contains synthetic evidence only.

The experiments covered one policy domain, a small set of inputs and seeded faults, and bounded read-only tools. They establish detection of the tested faults in those conditions. General detection rates, model reliability, multi-agent behavior, and performance across providers and domains remain unproven. A trace shows the inputs delivered and outputs observed, while the model's reasoning remains outside the evidence.

## Next experiment

Apply the same trace and scoring contract to a second fictional domain, such as support-ticket routing. Start with a clean control, a rule boundary, a wrong-but-linked result, and unavailable evidence. Derive expectations before execution, then compare decision-only and evidence-aware scoring on the same retained traces. Record defect detections, false positives, unassessable cases, and the denominator for each measure.

Once that transfer check works, compare specification-led, implementation-led, and hybrid test design with matched design effort and execution budgets on held-out cases. Keep provider execution and evaluation settings fixed while changing test design.

## How this page is maintained

For each reviewed experiment, update the observation, identify the conditions tested, link any public reproducible example or research issue, and state what the result leaves unproven. Label scripted controls, synthetic mutations, and summaries of live observations explicitly. Keep credentials, account information, live traces, and private review records outside the repository.

Research context: [methodology evaluation #28](https://github.com/leonard01/aml-agent-evaluation-lab/issues/28), [agent-agnostic adequacy #43](https://github.com/leonard01/aml-agent-evaluation-lab/issues/43), and [bounded decision profile #44](https://github.com/leonard01/aml-agent-evaluation-lab/issues/44).
