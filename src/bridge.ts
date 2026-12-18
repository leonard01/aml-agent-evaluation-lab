// Optional local stdio adapter for private tunnels. Never accept a caller-supplied URL.
import { createInterface } from "node:readline";

const token = process.env.LAB_TOKEN;
if (!token) throw Error("No LAB_TOKEN in bridge environment");
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  let id: unknown = null;
  try {
    id = JSON.parse(line)?.id;
    const response = await fetch("http://127.0.0.1:8787/mcp", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: line,
    });
    if (!response.ok) throw Error("Upstream rejected request");
    if (response.status !== 202) console.log(JSON.stringify(await response.json()));
  } catch {
    if (id !== undefined)
      console.log(
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          error: {
            code: -32603,
            message: "Local MCP transport failed. Check server and run credentials.",
          },
        }),
      );
  }
}
