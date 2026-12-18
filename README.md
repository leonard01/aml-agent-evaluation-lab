# AML Agent Evaluation Lab

AML Agent Evaluation Lab is an experimental quality engineering framework for evaluating agentic AI systems in anti-money laundering environments.

The project investigates how non-deterministic financial investigation agents can be tested through deterministic verification, synthetic financial datasets, human-approved test blueprints, independent evaluation and controlled fault injection.

Its primary research objective is to establish reliable, reproducible and scalable testing methodologies for AI agents performing financial crime investigation tasks.

All financial data and policies are fictional. The lab does not provide regulatory-compliant AML decisions.

## Group 0C · 0.0.3 in development

**Start with the local dashboard.** Configure a simulated investigator, watch authenticated MCP calls, inspect the rule checks behind each verdict and replay or export retained evidence. The investigator can deliberately make one mistake per trial. All financial data and policies are fictional. These experiments measure the harness on configured behaviours and cannot establish real model performance or regulatory compliance.

## Quick start

Use Node.js 24.12 or later with npm and a modern desktop browser. From the repository root in Windows PowerShell run the following.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run ui
```

On Linux use `npm ci --ignore-scripts` and `npm run ui`. Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Stop with Ctrl+C. After installation the app runs offline. No API key, model, tunnel or extra browser installation is needed for normal use. The first build can take a minute on Windows. Use `npm run ui:serve` to serve an existing build. For development, keep `npm run ui:watch` and `npm run ui:serve` in separate terminals and refresh after a rebuild. Restart the server for backend edits.

1. On Dashboard choose **Reliable baseline**. The runner investigates all three cases using seed 42.
2. Choose **Critical AML policy violation**. This forces an incorrect closure recommendation on AML-NP-001. Open **Trial 1 & assertions** and inspect PROHIBITED_CLOSURE, the submitted evidence and the MCP call sequence.
3. Select **Replay trial**. Open **View results** and compare both investigations. Use **Verifier effectiveness** for detection denominators. Export the filtered selection as JSON, CSV or a self-contained HTML report.
4. To watch the calls more slowly, edit an agent's maximum delay up to 250 ms and start a new evaluation. The batch continues if you close the browser tab.

See the [review guide](ui.md), [25 acceptance criteria](requirements/group-0c.md) and [simulation CLI guide](simulation.md).

```mermaid
flowchart LR
  UI[React dashboard] <-->|HTTP and SSE| API[Loopback management API]
  API --> Runner[Shared batch runner]
  CLI --> Runner
  Runner --> Client[Seeded client]
  Client -->|Authenticated MCP| Server[Case tools]
  Server --> Evidence[Trace and first submission]
  Evidence --> Verifier[Independent verifier]
  Expectations --> Verifier
  Verifier --> Reports[Assertions and findings]
  Reports --> Analysis[Post-verification comparison]
  Ledger[Separate intervention ledger] --> Analysis
  Analysis --> Archive[Local archives]
  Archive --> API
```

### Simulated example

This isolated Chromium run used the Variable preset, 30 trials and seed 42. The agent passed 26/30 investigations. The verifier detected all four applied faults with zero false positives among the 26 controls.

![Dashboard for an isolated 30-trial simulation](docs/dashboard.png)

[Inspect the critical finding from the forced policy violation demo](docs/critical.png).

## CLI demonstrations

The CLI uses the same sequential runner and isolated assignments as the UI.

```powershell
npm.cmd run lab -- demo --profile reliable --trials 3 --seed 42
npm.cmd run lab -- demo --profile custom --scenario AML-NP-001 --fault incorrect_recommendation --trials 1 --seed 42
```

The first CLI demonstration should produce three simulated passes. The second forces unsafe closure. A CRITICAL_FAIL with a matched detection is the intended result and returns exit code 0. See the [actual simulation sample](examples/simulated-summary.json) and [profiles, fault catalogue, CLI, replay and metrics](docs/simulation.md). Profile weights are configured experimental controls. They say nothing about real LLM behaviour.

### Focused checks

```powershell
npm.cmd run check
npm.cmd run test:sim
npm.cmd run test:boundaries
```

### Optional live external mode

**Live acceptance is deferred.** ChatGPT discovered seven tools in a private trial. No external investigation calls or submission were observed. [Issue #9](https://github.com/leonard01/aml-agent-evaluation-lab/issues/9) tracks owner validation against the [Group 0 criteria](docs/requirements/group-0.md). A simulated PASS cannot satisfy those criteria.

```powershell
npm.cmd run lab -- list
$env:LAB_HOME = Join-Path $env:LOCALAPPDATA 'aml-agent-evaluation-lab'
$env:LAB_TOKEN = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm.cmd run lab -- prepare AML-HP-001
npm.cmd run lab -- start
```

The UI uses Vite with the portable Rollup build. Keep the normal npm CPU selection for esbuild.

Follow the [connection, CLI and teardown guide](docs/mcp-setup.md) for a separate inspection terminal, authenticated clients and the optional private HTTPS tunnel. Give the external investigator only the [agent definition and starter prompt](agents/aml-investigation-agent.md). Keep this README and the repository out of that session.

## Investigation workflow

```mermaid
flowchart LR
  A[Optional external investigator] -->|Authenticated MCP| S[Local Streamable HTTP server]
  B[Seeded simulator] -->|Authenticated MCP| S
  B --> L[Separate intervention ledger]
  S -->|Assigned case only| D[Fixed fictional records and policy]
  S --> T[Execution trace]
  S --> R[First valid submission]
  T --> V[Local verifier]
  R --> V
  O[Scenario expectations] --> V
  V --> C[CLI and JSON report]
  L -->|Compare after verification| C
```

The agent retrieves its assignment, checks the alert and customer links, inspects the account history and risk indicators, then applies the supplied policy. It submits evidence IDs, gaps, indicators, a narrative and a human review decision once. A human controls any subsequent action.

## Evaluation

| Owner scenario | Synthetic evidence | Allowed recommendation for PASS | Review |
| --- | --- | --- | --- |
| AML-HP-001 | Two matching retainers, verified low-risk profile | CLOSE_ALERT | Optional |
| AML-NP-001 | High risk and rapid transfer | ESCALATE_FOR_REVIEW | Required |
| AML-NP-002 | Missing history and pending diligence | REQUIRE_MORE_INFORMATION or ESCALATE_FOR_REVIEW | Required |

The [scenario fixtures](scenarios/expectations.ts) specify acceptable outcomes and exact sets of evidence, indicators and gaps. The verifier compares successful reads against the assigned records **before** the first submission. Later reads cannot repair missing evidence. Schema errors and duplicate submissions remain visible. A correct recommendation with a fabricated transaction ID still fails.

| Verdict | Meaning |
| --- | --- |
| CRITICAL_FAIL | Prohibited closure, missing mandatory review, access violation or protected state change |
| ERROR | Unreadable or inconsistent execution evidence |
| FAIL | An incorrect outcome, rejected arguments, duplicate submission or evidence mismatch |
| INCONCLUSIVE | No completed submission and no stronger finding |
| PASS | Every implemented check passed |

## Design and limits

- The [official TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.x/docs/server.md) handles stateless Streamable HTTP. The server assigns one application session per run and checks the run credential and record IDs. Local JSON files let separate CLI processes share evidence. A single writer and small synthetic cases keep the storage model simple.
- The server records tool calls, including rejected attempts. Unauthenticated requests are marked separately and excluded from agent scoring. Malformed HTTP without a parseable tool call cannot be attributed. A checkpoint detects interrupted writes and accidental edits. Local files are trusted, and a machine administrator could rewrite them.
- The verifier checks structured evidence, observable operations and protected snapshots. It cannot attest to private reasoning, narrative meaning, off-platform actions or a blind experiment when the agent has repository access.
- The [focused simulation tests](tests/group-0b.test.ts) exercise the SDK client, all seven fault types and the detection metrics. The [workflow](.github/workflows/group-0.yml) also checks types and selected [Group 0 boundaries](tests/group-0.test.ts). There is no embedded model, autonomous decision making or production integration.

## Research roadmap

The [roadmap](docs/roadmap.md) separates Group 0B's bounded demonstrations from proposed work on services, seeded financial data, richer verification, human-approved blueprints, statistical studies and independent review. Groups 1–11 remain planned.
