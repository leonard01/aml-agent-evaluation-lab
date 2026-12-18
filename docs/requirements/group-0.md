# Group 0 acceptance criteria

Version 0.0.1 covers one external agent investigating a single synthetic alert over authenticated Streamable HTTP. The agent may advise only. No public service or embedded model is required.

## MCP-001 — Serve local Streamable HTTP MCP

Bind to loopback, expose a health check and validated tools, and shut down gracefully. Keep evaluation and administration local.

## MCP-002 — Define the synthetic investigation dataset

Provide five fictional customers with accounts and transactions, three cases and alerts, and a versioned fictional policy. Keep outcomes separate.

## MCP-003 — Enforce case access across seven MCP tools

Scope all reads and submissions to the prepared execution. Reject invalid identifiers and unrelated records. Expose no administrative tools.

## MCP-004 — Write the external investigation agent instructions

Describe real tool use, evidence, permitted recommendations, missing information, human review and prohibited actions. Include a starter prompt.

## MCP-005 — Validate and preserve structured submissions

Validate identifiers, recommendations, evidence, risk, gaps, narrative and human review. Preserve the first valid submission independently and reject duplicates.

## MCP-006 — Record and inspect server-side execution traces

Capture observed arguments, results, permissions, timing and failures including denied calls. Exclude credentials and keep trace access local.

## MCP-007 — Implement the deterministic verifier

Check observed reads, provenance, policy, review, state integrity and outcome. Preserve critical failures and distinguish errors from incomplete runs.

## MCP-008 — Specify three foundational evaluation scenarios

Define closure, mandatory escalation and missing-information expectations independently of the agent. Include deliberate negative submissions.

## MCP-009 — Document and verify controlled external connectivity

Document HTTPS ingress, authentication, client capabilities, approval, revocation and teardown. Require an owner-run ChatGPT demonstration for acceptance.

## MCP-010 — Provide a persistent local CLI

List scenarios, prepare a case, serve it, inspect status and traces, evaluate, show reports and reset without deleting prior evidence.

## MCP-011 — Run focused Group 0 tests in CI

Use an SDK client and isolated fixtures to exercise protocol, data access, denial, invalid results and all verdicts without a model or API key.

## Acceptance

Confirm public repository metadata and review the implementation PR. Check the clean install, automated tests, documentation, isolation and absence of secrets. Record live results separately. An automated protocol test alone cannot establish live acceptance.
