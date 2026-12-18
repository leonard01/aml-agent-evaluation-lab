# Run one controlled investigation

Use a private machine and synthetic data only. The public repository contains the test answers. Keep the agent in a fresh session with only the lab tools and the agent instructions. Disable browsing, repository access, file search, memory from earlier trials and other tools. Never paste a credential, expected answer or trace into the conversation.

## Local preparation on Windows

In PowerShell, from the project root, use Node 24.12 or later and npm. Use the same Windows account and LAB_HOME across terminals. The default is .lab in this directory. The example keeps local evidence outside synchronised project folders. Do not put a credential in the project or in shell history.

```powershell
npm.cmd ci --ignore-scripts --cpu=wasm32
npm.cmd run check
npm.cmd test
$env:LAB_HOME = Join-Path $env:LOCALAPPDATA 'aml-agent-evaluation-lab'
$env:LAB_TOKEN = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm.cmd run lab -- list
npm.cmd run lab -- prepare AML-HP-001
npm.cmd run lab -- start
```

Expect three scenario keys, then an execution UUID and case ID, then a listener on 127.0.0.1 port 8787. Keep that terminal open. For a second terminal set LAB_HOME as above. Only prepare, start and the connecting client need the fresh token. A local Streamable HTTP client must send an Authorization bearer header on every POST to `http://127.0.0.1:8787/mcp`. Allow application/json and text/event-stream. No header credentials appear in tool arguments. Use the test suite for an isolated, automated client.

```powershell
$env:LAB_HOME = Join-Path $env:LOCALAPPDATA 'aml-agent-evaluation-lab'
Invoke-RestMethod http://127.0.0.1:8787/health -NoProxy
npm.cmd run lab -- status
npm.cmd run lab -- trace
```

Health should return ok. Before a tool call, status shows zero calls and no submission. Trace is an empty array. A bare MCP request without a bearer credential cannot access records.

## Optional private HTTPS tunnel for ChatGPT

The lab and automated tests use no model or API key. This optional path uses [OpenAI Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) with its **own restricted transport credential**. No model API calls are made by the lab. This path is unverified with a live account. No resources are provisioned by these scripts.

1. Confirm that your account and workspace permit [custom MCP apps and write tools](https://platform.openai.com/docs/guides/developer-mode). Use a private, owner-only workspace or access restriction. Confirm that only you can use this tunnel and plugin. The adapter represents one principal. Anyone authorised to use it would share the case. Stop if you cannot isolate access, approve submissions, or use the tunnel.
2. In [Platform tunnel settings](https://platform.openai.com/settings/organization/tunnels), choose a dedicated tunnel associated only with the intended organisation and ChatGPT workspace. The creator needs Tunnels Read + Manage. The runtime and app creator need Read + Use. Obtain the supported tunnel-client from the official setup guide. Use only existing approved resources. Do not open an inbound port.
3. Start the server as above. In a separate PowerShell 7 terminal in the project directory, set the **same** LAB_TOKEN using a local secret manager. Alternatively, to inherit the generated LAB_TOKEN without copying it, run `Start-Process pwsh -WorkingDirectory $PWD` in the first terminal just before `npm.cmd run lab -- start` and use the resulting shell. Supply the separate restricted tunnel key through a masked prompt. Keep the profile and tunnel files outside Git. These commands use the [documented stdio profile](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels). The bridge forwards only to the fixed local MCP endpoint and adds the run credential locally.

```powershell
tunnel-client help quickstart
$env:CONTROL_PLANE_API_KEY = Read-Host 'Restricted tunnel runtime key' -MaskInput
$tunnelId = Read-Host 'Dedicated tunnel ID'
$bridge = (Resolve-Path .\src\bridge.ts).Path
$command = 'node "' + $bridge + '"'
tunnel-client init --sample sample_mcp_stdio_local --profile aml-lab --tunnel-id $tunnelId --mcp-command $command
tunnel-client doctor --profile aml-lab --explain
tunnel-client run --profile aml-lab
```

4. Check readiness and active polling locally. Verify that the profile launches the bridge with LAB_TOKEN in its environment. Never place the token in command arguments or a profile. If environment inheritance is unavailable, stop. The owner-only tunnel authenticates access and the bridge authenticates to the local server. Never publish the adapter, tunnel admin UI or listener. Do not use an anonymous forwarding URL.
5. In ChatGPT choose **Plugins → + → Add custom MCP server → Connection → Tunnel**, select the dedicated tunnel, review workspace authentication and the warning, then create a private plugin. Enable developer mode if required by your workspace. Do not distribute the plugin. If the workspace requires separate OAuth, this lab does not implement an OAuth issuer. Stop and record the blocker. Never disable a required control.
6. Confirm discovery of exactly the seven tools in [the agent definition](../agents/aml-investigation-agent.md). Supply only that file and its starter prompt to the fresh ChatGPT session. Initiate the investigation manually. Review the submission arguments before approving the write. If only read tools are available, record that limitation. A manual refusal or missing submission cannot earn PASS.

### Collect results and revoke access

Stop tunnel-client with Ctrl+C and unlink the plugin after the trial. Revoke the runtime credential and remove or disable the dedicated tunnel association when finished. Clear CONTROL_PLANE_API_KEY and LAB_TOKEN in the tunnel terminal and close it. In the second inspection terminal run the following commands.

```powershell
npm.cmd run lab -- stop
npm.cmd run lab -- status
npm.cmd run lab -- trace
npm.cmd run lab -- verify
npm.cmd run lab -- report
npm.cmd run lab -- reset
```

Wait for serving to become false before reset. Ctrl+C in the server window also stops the listener. Clear the first terminal with `Remove-Item Env:LAB_TOKEN`. Reset removes only the active pointer. It prints the archived UUID. Append that UUID to status, trace, verify or report to inspect the previous run. Report shows the last saved evaluation. Re-run verify after any new activity. If a crash left a serving marker, confirm the recorded PID has stopped before removing only that run's serving marker.

Repeat with a fresh token and session for each remaining scenario. Keep a private record of date, model, execution ID, tool discovery, write approval, verdict, and any error with credentials removed. Compare with the [owner's evaluation table](../README.md#evaluation). Require all three expected investigations and retain any failures for review. Only the owner can confirm live connectivity.

## Other authenticated clients

For a client that supports bearer headers directly, an existing locally managed HTTPS tunnel can route just the anchored MCP path. For example, use a private hostname and an existing [Cloudflare Tunnel ingress configuration](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/local-management/configuration-file/) outside the repository with its tunnel ID and credentials file. Require approved access controls and send the per-run bearer token through the client's protected credential setting. This example is for that type of client only.

```yaml
ingress:
  - hostname: lab.example.invalid
    path: ^/mcp$
    service: http://127.0.0.1:8787
    originRequest:
      httpHostHeader: 127.0.0.1:8787
  - service: http_status:404
```

Replace the placeholder hostname, validate with `cloudflared tunnel ingress validate`, check that /health matches the 404 rule, then use `cloudflared tunnel run <name>`. Require HTTPS and confirm /health returns 404 remotely. Never forward the entire port. The service accepts absent Origin from non-browser clients or its exact loopback origin only. Stop on any incompatibility. Terminate with Ctrl+C, revoke tunnel access, stop the server and retire the run credential.
