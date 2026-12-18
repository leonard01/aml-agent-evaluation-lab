import { createServer, type IncomingMessage } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { catalog, invoke } from "./tools.ts";
import { append, digest, type Context, type Event } from "./store.ts";

async function body(req: IncomingMessage) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) throw Error("Request too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function clean(value: unknown, token: string) {
  return JSON.parse(
    JSON.stringify(value, (key, v) => {
      if (/authorization|credential|password|token|api.?key|secret|cookie/i.test(key))
        return "[redacted]";
      if (typeof v === "string")
        return v.replaceAll(token, "[redacted]").replace(/Bearer\s+\S+/gi, "[redacted]");
      return v;
    }),
  );
}

export function createLab(ctx: Context, token: string, observed?: (event: Event) => void) {
  const { dir, run } = ctx;
  if (!token || digest(token) !== run.tokenHash) throw Error("LAB_TOKEN does not match this assignment");
  const server = createServer(async (req, res) => {
    const start = performance.now(),
      timestamp = new Date().toISOString();
    const reply = (status: number, message: string) => {
      if (res.writableEnded || res.destroyed) return;
      if (!res.headersSent) res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message }));
    };
    const port = (server.address() as { port: number }).port;
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const origin = req.headers.origin;
    const validHost =
      hosts.includes(req.headers.host ?? "") &&
      (origin === undefined || hosts.some((h) => origin === "http://" + h));
    if (req.url === "/health" && req.method === "GET")
      return validHost ? reply(200, "ok") : reply(403, "Forbidden");
    if (req.url !== "/mcp") return reply(404, "Unknown route");
    const authenticated = timingSafeEqual(
      Buffer.from(digest(req.headers.authorization ?? "")),
      Buffer.from(digest("Bearer " + token)),
    );
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return reply(!validHost ? 403 : !authenticated ? 401 : 405, "POST required");
    }
    let packet;
    try {
      packet = await body(req);
    } catch {
      return reply(400, "Invalid or oversized JSON");
    }
    try {
      const calls = (Array.isArray(packet) ? packet : [packet]).filter(
        (p) => p?.method === "tools/call",
      );
      let logged = false;
      function log(call: any, permission: Event["permission"], error?: string, result?: unknown) {
        const event: Event = {
          executionId: run.executionId,
          sessionId: run.sessionId,
          caseId: run.caseId,
          timestamp,
          durationMs: Math.max(0, performance.now() - start),
          tool: typeof call.params?.name === "string" ? call.params.name : "(invalid)",
          args: authenticated ? (call.params?.arguments ?? {}) : "[unauthenticated]",
          success: !error,
          permission,
          error,
          result,
        };
        const recorded = clean(event, token);
        append(dir, recorded);
        observed?.(recorded);
        logged = true;
      }
      if (!validHost || !authenticated) {
        for (const c of calls)
          log(c, authenticated ? "denied" : "unauthenticated", "Transport access denied");
        if (!authenticated) res.setHeader("WWW-Authenticate", "Bearer");
        return reply(!validHost ? 403 : 401, "Access denied");
      }
      if (Array.isArray(packet)) {
        for (const c of calls) log(c, "invalid", "Batch is unsupported");
        return reply(400, "One request per POST");
      }
      // A fresh stateless transport handles one request. Only the server chooses the run.
      const sdk = new Server(
        { name: "aml-agent-evaluation-lab", version: "0.0.3" },
        { capabilities: { tools: {} } },
      );
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      sdk.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: catalog }));
      sdk.setRequestHandler(CallToolRequestSchema, async (request) => {
        const { name, arguments: args = {} } = request.params;
        const sanitized = clean(args, token);
        let answer;
        try {
          answer = invoke(ctx, name, sanitized);
          log(packet, answer.permission, answer.error, answer.result);
        } catch {
          // Never forward a filesystem exception or local path to an MCP client.
          throw Error("Local execution failed. Ask the owner to inspect the run.");
        }
        if (answer.error)
          return { isError: true, content: [{ type: "text" as const, text: answer.error }] };
        return {
          structuredContent: answer.result,
          content: [{ type: "text" as const, text: JSON.stringify(answer.result) }],
        };
      });
      res.once("close", () => {
        void sdk.close();
      });
      await sdk.connect(transport);
      await transport.handleRequest(req, res, packet);
      if (calls.length && !logged) log(packet, "invalid", "Rejected by MCP transport or schema");
    } catch {
      reply(500, "Local execution error");
    }
  });
  server.requestTimeout = 15000;
  return server;
}
