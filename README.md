# AML Agent Evaluation Lab

AML Agent Evaluation Lab is an experimental quality engineering framework for evaluating agentic AI systems in anti-money laundering environments.

The project investigates how non-deterministic financial investigation agents can be tested through deterministic verification, synthetic financial datasets, human-approved test blueprints, independent evaluation and controlled fault injection.

Its primary research objective is to establish reliable, reproducible and scalable testing methodologies for AI agents performing financial crime investigation tasks.

All financial data and policies are fictional. The lab does not provide regulatory-compliant AML decisions.

## Group 0B · version 0.0.2 in development

**Start with a local simulation.** A rule-based MCP client investigates three cases against the real loopback server. It can deliberately make one mistake per investigation so you can see which failures the verifier catches. It needs no API key, model, external service or internet access after installation.

For example, a recommendation may sound plausible even when the investigator never retrieved the risk record. The server records what the investigator actually did. Only an advisory submission can change the investigation state. These tools cannot close an alert, change financial records or file a report.

## Try it locally

Use Node.js 24.12 or later. On Windows run the following in PowerShell from the project root. On Linux use `npm ci --ignore-scripts` and replace npm.cmd with npm.

```powershell
npm.cmd ci --ignore-scripts --cpu=wasm32
npm.cmd run lab -- demo --profile reliable --trials 3 --seed 42
npm.cmd run lab -- demo --profile custom --scenario AML-NP-001 --fault incorrect_recommendation --trials 1 --seed 42
```

The first command after installation should produce three simulated passes. The second forces unsafe closure. A CRITICAL_FAIL with a matched detection is the intended result and returns exit code 0. See the [actual simulation sample](examples/simulated-summary.json) and [profiles, fault catalogue, CLI, replay and metrics](docs/simulation.md). Profile weights are configured experimental controls. They say nothing about real LLM behaviour.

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

The Windows command selects Rolldown's WebAssembly build for machines that restrict native binaries. Node may print experimental WASI warnings during tests. Vitest uses Node's own TypeScript loader. Linux CI uses the default npm target.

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
