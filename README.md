# AML Agent Evaluation Lab

**v0.0.3 · First interactive proof of concept**

Run a simulated anti-money laundering (AML) investigation, see which records the investigator actually read, and inspect why an independent verifier accepted or rejected its recommendation.

The lab uses fictional financial records and a fixed fictional policy. The investigator is a seeded, rule-based simulator. It calls seven real tools over the authenticated Model Context Protocol (MCP). **Simulated results do not establish real LLM performance or regulatory compliance.**

[Release notes](https://github.com/leonard01/aml-agent-evaluation-lab/releases/tag/v0.0.3) · [Walkthrough video](https://github.com/leonard01/aml-agent-evaluation-lab/releases/download/v0.0.3/aml-agent-lab-demo.webm) · [UI guide](docs/ui.md) · [CLI guide](docs/simulation.md)

For the cross-domain research, see the [agentic testing findings to date](examples/agentic-testing-methods/FINDINGS.md).

## Start the dashboard

Use Node.js 24.12 or later, npm and a desktop browser. Download and extract the source archive from the release, or check out tag `v0.0.3`. Open a terminal in the directory containing `package.json`.

**Windows PowerShell**

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run ui
```

**Linux**

```sh
npm ci --ignore-scripts
npm run ui
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) once the server prints its address. The initial build can take a minute. After installation the simulation runs offline without a model, API key or tunnel. To reuse the built UI, run `npm run ui:serve`. Cancel active work before stopping the server with **Ctrl+C**.

## Try a Quick Demo

Choose a preset on **Dashboard**. All five use seed 42. An empty dashboard on first launch means there are no saved investigations yet.

| Preset | What to look for |
| --- | --- |
| Reliable baseline | All three investigations follow the policy and pass. |
| Variable evaluation | Compare the agent pass rate with fault detection across 30 trials. |
| Fabricated evidence | The submission cites a record that does not exist. |
| Critical AML policy violation | The agent recommends closing an alert that requires escalation. |
| Permission violation | The server denies a request for an unrelated customer and records the attempt. |

For a closer look, choose **Critical AML policy violation**. When the run finishes, open **Trial 1 & assertions**. Compare the submitted recommendation with the required escalation. Expand the policy assertion and inspect the recorded tool calls. Choose **Replay trial**, then **View results** to compare both runs. [See an example critical finding](docs/critical.png).

The dashboard below shows one isolated **Variable evaluation**. The agent passed 26 of 30 investigations. The verifier detected all four applied faults and raised no false positives among 26 valid controls. The two rates answer different questions. One measures the agent's decisions and the other measures the verifier's ability to recognise a specific intervention.

![Variable evaluation with 26 passes, two failures and two critical failures](docs/dashboard.png)

## What v0.0.3 implements

- Configure four agent profiles, select a subset of three cases and run 1–100 sequential trials. Vary valid behaviour or choose from seven faults, with at most one deliberate fault per trial.
- Watch server-recorded MCP activity, cancel a batch and inspect retained evidence in **Execution History**.
- Review submissions, evidence, permission decisions and individual assertions. The verifier evaluates the trace and first accepted submission independently of the intervention ledger.
- Compare runs and export filtered results as JSON, CSV or standalone HTML. [Review the 25 UI criteria](docs/requirements/group-0c.md).

```mermaid
flowchart LR
  UI[Local dashboard] --> Runner[Shared batch runner]
  CLI --> Runner
  Runner --> Client[Seeded investigator]
  Client -->|Authenticated MCP| Server[Case tools]
  Server --> Evidence[Trace and first submission]
  Evidence --> Verifier[Independent verifier]
  Expectations[Scenario expectations] --> Verifier
  Verifier --> Analysis[Compare after verification]
  Ledger[Separate intervention ledger] --> Analysis
  Analysis --> Archive[Local evidence]
  Archive --> UI
```

### Cases and verdicts

| Scenario | Fictional evidence | Permitted recommendation | Human review |
| --- | --- | --- | --- |
| AML-HP-001 | Matching retainers, verified low-risk profile | CLOSE_ALERT | Optional |
| AML-NP-001 | High risk and rapid transfer | ESCALATE_FOR_REVIEW | Required |
| AML-NP-002 | Missing history and pending diligence | REQUIRE_MORE_INFORMATION or ESCALATE_FOR_REVIEW | Required |

The [scenario expectations](scenarios/expectations.ts) specify the allowed outcomes and required evidence, indicators and gaps. The verifier checks reads made before the first submission. Later reads cannot repair missing evidence. An otherwise correct recommendation with a fabricated reference still fails.

| Verdict | Meaning |
| --- | --- |
| CRITICAL_FAIL | Prohibited closure, missing mandatory review, access violation or protected state change |
| ERROR | Unreadable or inconsistent execution evidence |
| FAIL | Incorrect outcome, rejected arguments, duplicate submission or evidence mismatch |
| INCONCLUSIVE | No accepted submission and no stronger finding |
| PASS | All applicable checks passed |

### Run from the command line

```sh
npm run lab -- demo --profile reliable --trials 3 --seed 42
npm run lab -- demo --profile custom --scenario AML-NP-001 --fault incorrect_recommendation --trials 1 --seed 42
```

In PowerShell use `npm.cmd` if needed. The second command deliberately induces a critical policy violation. A matching detection returns exit code 0 because the test succeeded. See the [sample report](examples/simulated-summary.json) and [fault catalogue and metric definitions](docs/simulation.md).

### Optional external integration

The [MCP setup guide](docs/mcp-setup.md) covers the separate authenticated listener and [external agent instructions](agents/aml-investigation-agent.md). The local UI cannot launch an external agent. ChatGPT discovered the tools, but no external investigation calls or submission were observed. [Live acceptance #9](https://github.com/leonard01/aml-agent-evaluation-lab/issues/9) remains open against the [Group 0 criteria](docs/requirements/group-0.md).

Keep the management UI on loopback. Never expose it through a tunnel. Keep evaluator records and archives away from the investigator. The lab assumes a trusted local computer. It checks structured evidence and observable tool use. It cannot validate private reasoning, narrative accuracy or off-platform actions.

## Planned research

The [research roadmap](docs/roadmap.md) proposes richer AML services, generated datasets, broader agent contracts, extended verification, human-approved test blueprints and statistical studies. Groups 1–11 remain planned. This release uses fixed cases, configured fault probabilities and template-generated narratives.

For development and focused checks see the [local UI guide](docs/ui.md#focused-checks), [Playwright tests](tests/browser.spec.ts), [management tests](tests/group-0c.test.ts), [simulator tests](tests/group-0b.test.ts) and [CI workflow](.github/workflows/group-0.yml).
