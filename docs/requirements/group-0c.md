# Group 0C · Local evaluation UI

These criteria cover version 0.0.3. All scenarios are fictional. Each issue tracks five individually testable requirements.

| Requirement | Acceptance | Review surface |
| --- | --- | --- |
| [UI-001](https://github.com/leonard01/aml-agent-evaluation-lab/issues/22) · Local UI | Build the React and TypeScript app with Vite, serve it with the local API and reuse the CLI engine offline. | Build, local API |
| [UI-002](https://github.com/leonard01/aml-agent-evaluation-lab/issues/22) · Navigation | Provide six keyboard-accessible destinations with linked batches, trials and replay. | Sidebar and trial links |
| [UI-003](https://github.com/leonard01/aml-agent-evaluation-lab/issues/22) · Provenance | Distinguish simulated, external and unknown records. Only simulated jobs can start locally. | Mode filters and history |
| [UI-004](https://github.com/leonard01/aml-agent-evaluation-lab/issues/22) · Dashboard | Compute verdict distribution, pass rates, progress and detection ratios from retained records with explicit denominators. | Dashboard and archive service |
| [UI-005](https://github.com/leonard01/aml-agent-evaluation-lab/issues/22) · Filters | Apply scope, profile, case and mode filters consistently. Handle empty or legacy archives without double counting. | Dashboard and Results |
| [UI-006](https://github.com/leonard01/aml-agent-evaluation-lab/issues/23) · Profiles | Load four backend presets. Preserve edits as custom settings until reset. | Agents |
| [UI-007](https://github.com/leonard01/aml-agent-evaluation-lab/issues/23) · Fault weights | Validate seven categorical percentages and show the remaining control probability. | Agents |
| [UI-008](https://github.com/leonard01/aml-agent-evaluation-lab/issues/23) · Forced intervention | Require one applicable case and zero ordinary weights. Keep the previous mixture available. | Agents and server validation |
| [UI-009](https://github.com/leonard01/aml-agent-evaluation-lab/issues/23) · Valid variation | Expose repeat and alternative probabilities plus bounded per-call delay and defaults. | Agents |
| [UI-010](https://github.com/leonard01/aml-agent-evaluation-lab/issues/23) · Case selection | Inspect evaluator records and requirements. Cycle any nonempty subset in canonical order. | Scenarios and subset tests |
| [UI-011](https://github.com/leonard01/aml-agent-evaluation-lab/issues/24) · Run configuration | Validate resolved profile, scenario selection, trial count and unsigned seed on both sides. | Execution |
| [UI-012](https://github.com/leonard01/aml-agent-evaluation-lab/issues/24) · Execution | Use the sequential authenticated runner with isolated credentials and exclusive UI start. | Shared batch runner |
| [UI-013](https://github.com/leonard01/aml-agent-evaluation-lab/issues/24) · Monitoring | Stream persisted MCP events and verified progress with reconnectable snapshots. | Execution monitor and SSE |
| [UI-014](https://github.com/leonard01/aml-agent-evaluation-lab/issues/24) · Cancellation | Abort on request, retain partial evidence, reconcile interrupted jobs and exclude incomplete results from successful outcomes. | Cancel and history |
| [UI-015](https://github.com/leonard01/aml-agent-evaluation-lab/issues/24) · History | Browse persistent batches by status and profile, link to replay and flag malformed archives. | Execution History |
| [UI-016](https://github.com/leonard01/aml-agent-evaluation-lab/issues/25) · Results | Filter individual trials by batch, case, verdict, fault and profile with actual submissions and counts. | Results |
| [UI-017](https://github.com/leonard01/aml-agent-evaluation-lab/issues/25) · Investigation detail | Display historical records, expectations when available, submission, findings and execution provenance. | Trial detail |
| [UI-018](https://github.com/leonard01/aml-agent-evaluation-lab/issues/25) · Trace | Inspect chronological MCP events, permission outcomes, timings and escaped request and response data. | MCP execution trace |
| [UI-019](https://github.com/leonard01/aml-agent-evaluation-lab/issues/25) · Assertions | Persist explicit versioned checks with severity, observed and expected values, reasons and evidence while preserving verdicts. | Verifier and assertion tests |
| [UI-020](https://github.com/leonard01/aml-agent-evaluation-lab/issues/25) · Verifier effectiveness | Separate detection and false positives from pass rates and group real intervention outcomes by case and fault. | Verifier effectiveness |
| [UI-021](https://github.com/leonard01/aml-agent-evaluation-lab/issues/26) · Replay | Create linked runs from a trial or batch with original or edited settings and compare versions, interventions and results. | Run again and Compare |
| [UI-022](https://github.com/leonard01/aml-agent-evaluation-lab/issues/26) · Exports | Download scoped JSON, three CSV tables and static HTML with escaping, redaction and replay instructions. | Results download menu |
| [UI-023](https://github.com/leonard01/aml-agent-evaluation-lab/issues/26) · Local security | Enforce loopback, same-origin writes, strict schemas, bounded requests and safe archive access. Keep evaluator data outside MCP. | Management boundary tests |
| [UI-024](https://github.com/leonard01/aml-agent-evaluation-lab/issues/26) · Quick Demo | Run all five guided configurations through the ordinary runner and link to real results. | Dashboard presets |
| [UI-025](https://github.com/leonard01/aml-agent-evaluation-lab/issues/26) · Acceptance | Exercise the real backend and browser with isolated archives, focused boundary checks and a dedicated CI job. | Playwright and CI |
