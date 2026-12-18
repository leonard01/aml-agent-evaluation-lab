# Reviewing a local evaluation

## Scope and definitions

The dashboard defaults to SIMULATED evidence from all retained batches. Latest batch selects the newest matching batch. Profile, scenario and mode filters apply before aggregation. The Results page adds batch, verdict and selected fault. Click Reset to return to simulated evidence. Current versions store start times. For older records the archive uses the summary or run file modification time for ordering.

- Attempted counts started investigations. Planned counts include unstarted scheduled cases, with no planned denominator for filters depending on an observed outcome. Completed counts finished, evaluable investigations. Pass rate is PASS divided by completed PASS, FAIL and CRITICAL_FAIL decisions. ERROR, INCONCLUSIVE, cancelled and unfinished work do not enter that ratio. Raw verifier decisions remain visible even on partial work.
- The [simulation guide](simulation.md) defines the seven faults and denominator rules. A fault needs its mapped finding and severity. Primary detection counts assessable applications. Conservative detection counts all applications. Skipped selections are separate. The control denominator excludes invalid controls. N/A means no eligible denominator.
- Select a result to see retained records, the first submission, findings, intervention record, trace and explicit verifier checks. The original policy and expectations appear when retained. Older reports without checks have no retrospective assertion passes. A perimeter event without valid credentials is recorded separately from agent activity.
- The monitor displays the current trial's actual server events after each trace checkpoint. Earlier trials remain in Results. A sequence number and server instance identify replacement SSE snapshots. Progress follows completed verification. Cancel signals the runner, keeps already saved evidence and stops subsequent work. Refreshing the browser never starts or cancels a batch.

## Storage and replay

The UI serves files from dist and management endpoints at 127.0.0.1 on port 4173. Set LAB_UI_PORT before startup to change it. The CLI and UI both use LAB_DEMO_HOME when set. Otherwise Windows uses %LOCALAPPDATA%\aml-agent-evaluation-lab\.lab-demo and other platforms use .lab-demo. LAB_HOME selects the separate external archive, default .lab. Set that variable to the root used during external preparation to inspect earlier live assignments. Keep these roots distinct. The browser cannot choose an archive path.

A second CLI verification writes a new identified report and updates a pointer. The original report stays intact. For live runs the UI and CLI read the latest identified report. The UI performs no retrospective verification.

Each simulated batch owns a new UUID directory and each trial its own assignment, credential, ephemeral listener and evidence. CLI and UI writes cannot reuse batch directories. The management process admits one job at a time. Use a single UI instance. A stale running checkpoint whose process no longer exists appears interrupted on read. This check cannot distinguish PID reuse. Stop a run with Cancel before stopping the service with Ctrl+C. Recovery reads the last checkpoint and never resumes abandoned work.

Run again restores the original ordered subset, settings and seed. Replay trial uses one case with its derived seed and any original forcing. Editing a replay keeps its source link. Compare the resulting selection, application, verdict and finding codes. Missing or changed versions, data or settings limit reproducibility. Simulator version 0.0.2 identifies the unchanged behaviour algorithm. The verifier and app are version 0.0.3. Identifiers, elapsed time and ports vary even when behaviour matches.

Exports use the current Results scope. JSON includes the retained evidence. CSV tables contain investigation, assertion or grouped fault rows. Standalone HTML summarises the selection and replay procedure. Archive and export files may contain evaluator-only data. Do not supply them to an investigator. Use a separate archive root for tests or demonstrations intended for sharing.

## Trust boundary

Loopback access assumes a trusted local computer. The API checks Host, Origin, JSON content type and a custom action header for writes, applies strict input limits, and serves only named operations. It rejects linked archive entries and never accepts user-supplied file paths. The external MCP service exposes only seven authenticated case tools. Never tunnel the management port. No sandbox protects against malicious local programs, filesystem races or compromised dependencies. Keep exported evidence private and inspect free text before sharing. Use only fictional data.

## Focused checks

Run the install in the README, then the following from the repository root. Windows PowerShell users can substitute npm.cmd and npx.cmd.

```sh
npm run check
npm run build
npm run test:ui
npm run test:sim
npm run test:boundaries
npx playwright install chromium
npm run test:browser
```

The browser tests use the built assets, temporary archives, an ephemeral loopback port and a real Chromium session. They do not invoke an external model. CI installs Chromium with Linux system dependencies. See the [requirements](requirements/group-0c.md).
