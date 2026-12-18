import { createServer, type ServerResponse, type IncomingMessage } from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, extname } from "node:path";
import { z } from "zod";
import { scenarios } from "../../scenarios/expectations.ts";
import { records } from "../data.ts";
import { profiles, defaults, faults } from "../simulator/plan.ts";
import { batch, type Progress } from "../demo/run.ts";
import { versions } from "../demo/versions.ts";
import { cases, requestSchema, sourceSchema } from "../demo/config.ts";
import { archive, verdicts, meta, select, filters, evidence, roots, safe } from "./archive.ts";
import { clean, formats, download } from "./export.ts";

const catalog = {
  versions,
  cases: cases.map((id) => ({
    id,
    ...scenarios[id],
    records: records(scenarios[id].caseId, "preview"),
  })),
  profiles: profiles.map((id) => ({ id, settings: defaults(id) })),
  faults,
  verdicts,
};
export type Catalog = typeof catalog;
export type State = {
  sequence: number;
  instance: string;
  batchId?: string;
  planned: number;
  attempted: number;
  verified: number;
  status: string;
  scenario?: string;
  startedAt?: string;
  elapsed: number;
  error?: string;
  events: {
    trial: number;
    tool: string;
    timestamp: string;
    durationMs: number;
    success: boolean;
    permission: string;
  }[];
  outcomes: { trial: number; verdict: string; problem?: string; findings: string[] }[];
};
async function body(req: IncomingMessage) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const data of req) {
    size += data.length;
    if (size > 16384) throw Error();
    chunks.push(data);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".woff2": "font/woff2",
};
export function management(paths = roots(), dist = resolve("dist")) {
  const clients = new Set<ServerResponse>();
  let active: AbortController | undefined;
  const initial: State = {
    instance: randomUUID(),
    sequence: 0,
    planned: 0,
    attempted: 0,
    verified: 0,
    status: "idle",
    elapsed: 0,
    events: [],
    outcomes: [],
  };
  let state = { ...initial };
  function snapshot() {
    return "id: " + state.sequence + "\ndata: " + JSON.stringify(clean(state)) + "\n\n";
  }
  function publish() {
    state.sequence++;
    if (state.startedAt) state.elapsed = Date.now() - Date.parse(state.startedAt);
    if (!clients.size) return;
    const packet = snapshot();
    for (const c of clients)
      if (!c.destroyed && !c.writableEnded) {
        if (c.writableLength > 2000000) c.destroy();
        else c.write(packet);
      }
  }
  function observe(p: Progress) {
    const { planned, attempted, verified, batchId, status, startedAt, event, result } = p;
    const starting = state.attempted !== attempted;
    Object.assign(state, {
      planned,
      attempted,
      verified,
      batchId,
      status: active?.signal.aborted && status === "running" ? "cancelling" : status,
      startedAt,
    });
    if (p.scenario) state.scenario = p.scenario;
    if (starting) state.events = [];
    if (event) {
      const { tool, timestamp, durationMs, success, permission } = event;
      state.events.push({ trial: attempted, tool, timestamp, durationMs, success, permission });
    }
    if (result)
      state.outcomes.push({
        trial: result.trial,
        verdict: result.verdict,
        problem: result.problem,
        findings: result.findings.map((f) => f.detail),
      });
    if (status === "error") state.error = state.outcomes.at(-1)?.problem ?? "Local execution failed";
    publish();
  }
  const heartbeat = setInterval(() => {
    if (active) publish();
    else for (const c of clients) c.write(": connected\n\n");
  }, 1500);
  heartbeat.unref();
  const server = createServer(async (req, res) => {
    const reply = (code: number, data: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(clean(data)));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    try {
      const host = "127.0.0.1:" + (server.address() as { port: number }).port;
      const origin = "http://" + host;
      if (
        req.headers.host !== host ||
        (req.headers.origin && req.headers.origin !== origin) ||
        req.headers["sec-fetch-site"] === "cross-site"
      )
        return reply(403, { error: "Local origin required" });
      const raw = req.url ?? "";
      if (
        !raw.startsWith("/") ||
        raw.includes("..") ||
        raw.includes("\\") ||
        raw.startsWith("//") ||
        raw.length > 2048
      )
        return reply(400, { error: "Invalid URL" });
      const { pathname, searchParams } = new URL(raw, origin);
      const query = Object.fromEntries(searchParams);
      if (searchParams.size !== Object.keys(query).length) throw Error();
      if (req.method === "POST") {
        if (
          req.headers.origin !== origin ||
          req.headers["x-lab-action"] !== "1" ||
          req.headers["content-type"] !== "application/json"
        )
          return reply(403, { error: "Same-origin JSON required" });
        if (searchParams.size) throw Error();
        const payload = await body(req);
        if (pathname === "/api/cancel") {
          const { batchId } = z.strictObject({ batchId: z.uuid() }).parse(payload);
          if (!active || batchId !== state.batchId)
            return reply(409, { error: "Batch is no longer active" });
          state.status = "cancelling";
          active.abort();
          publish();
          return reply(202, { batchId });
        }
        if (pathname !== "/api/start") return reply(404, { error: "Unknown action" });
        if (active) return reply(409, { error: "An evaluation is already active" });
        const checked = requestSchema.safeParse(payload);
        if (!checked.success)
          return reply(400, {
            error:
              checked.error.issues.find((i) => i.code === "custom")?.message ?? "Invalid configuration",
          });
        const { source, config } = checked.data;
        if (source) {
          const from = archive(paths).batches.find((b) => b.batchId === source.batchId);
          if (!from?.config || (source.trial && !from.rows.some((r) => r.trial === source.trial)))
            throw Error();
        }
        safe(paths.demo);
        const id = randomUUID();
        state = {
          ...initial,
          batchId: id,
          sequence: state.sequence,
          events: [],
          outcomes: [],
          status: "running",
          planned: config.trials,
        };
        active = new AbortController();
        void batch(config, paths.demo, active.signal, undefined, { observe, id, source, owner: "ui" })
          .catch(() => {
            state.status = "error";
            state.error = "Batch failed. Check local archive access.";
            publish();
          })
          .finally(() => {
            active = undefined;
          });
        return reply(202, { batchId: id });
      }
      if (req.method !== "GET") return reply(405, { error: "Method unavailable" });
      if (pathname === "/api/events") {
        res.writeHead(200, { "Content-Type": "text/event-stream", Connection: "keep-alive" });
        clients.add(res);
        res.write(snapshot());
        res.once("close", () => clients.delete(res));
        return;
      }
      if (pathname === "/api/catalog") return reply(200, catalog);
      if (pathname.startsWith("/api/")) {
        const { batches, errors } = archive(paths);
        if (pathname === "/api/history") return reply(200, { batches: batches.map(meta), errors });
        if (pathname === "/api/trial") {
          const q = sourceSchema.extend({ trial: z.coerce.number().int().min(1).max(100) }).parse(query);
          const b = batches.find((b) => b.batchId === q.batchId);
          const row = b?.rows.find((t) => t.trial === q.trial);
          if (!row || !b) return reply(404, { error: "Missing trial" });
          return reply(200, { row, batch: meta(b), detail: evidence(paths, b, row) });
        }
        if (pathname === "/api/results") return reply(200, select(batches, filters.parse(query)));
        if (pathname === "/api/export") {
          const { format, ...f } = query;
          const fmt = z.enum(formats).parse(format);
          const data = download(fmt, paths, batches, select(batches, filters.parse(f)));
          const ext = ["json", "html"].includes(fmt) ? fmt : "csv";
          res.writeHead(200, {
            "Content-Type": ext === "json" ? "application/json" : "text/" + ext + "; charset=utf-8",
            "Content-Disposition": 'attachment; filename="aml-' + fmt + "." + ext + '"',
          });
          return res.end(data);
        }
        return reply(404, { error: "Unknown operation" });
      }
      const name = pathname === "/" ? "index.html" : pathname.slice(1);
      if (name !== "index.html" && !/^assets\/[\w.-]+\.(js|css|woff2)$/.test(name))
        return reply(404, { error: "Not found" });
      const asset = readFileSync(safe(dist, ...name.split("/")));
      res.writeHead(200, { "Content-Type": mime[extname(name)] });
      res.end(asset);
    } catch {
      if (!res.headersSent) reply(400, { error: "Invalid request or unavailable evidence" });
      else res.end();
    }
  });
  server.requestTimeout = 10000;
  function stop() {
    clearInterval(heartbeat);
    active?.abort();
    for (const c of clients) c.end();
    server.close();
  }
  server.on("close", () => clearInterval(heartbeat));
  return { server, stop };
}
