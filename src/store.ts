import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  readdirSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { records } from "./data.ts";

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export function read<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8"));
}
export function save(file: string, value: unknown, once = false) {
  const target = once ? file : file + "." + randomUUID();
  writeFileSync(target, JSON.stringify(value, null, 2), { flag: "wx", mode: 0o600 });
  if (once) return;
  // A Windows indexer or sync client can briefly hold the destination open.
  // Retry only the atomic replacement, never the tool call or the initial write.
  for (let retry = 0; ; retry++) {
    try {
      renameSync(target, file);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (
        process.platform !== "win32" ||
        retry >= 6 ||
        !["EBUSY", "EACCES", "EPERM"].includes(code ?? "")
      )
        throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * 2 ** retry);
    }
  }
}
export type Run = {
  mode?: "LIVE_EXTERNAL" | "SIMULATED";
  executionId: string;
  sessionId: string;
  caseId: string;
  scenario: string;
  tokenHash: string;
};
export type Event = {
  executionId: string;
  sessionId: string;
  caseId: string;
  tool: string;
  args: unknown;
  timestamp: string;
  durationMs: number;
  success: boolean;
  permission: "allowed" | "denied" | "invalid" | "unauthenticated";
  result?: unknown;
  error?: string;
};
export function idPath(root: string, id: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) throw Error("Invalid execution ID");
  return join(root, id);
}
export function active(root: string, id?: string) {
  const dir = idPath(root, id ?? read<string>(join(root, "active.json")));
  const run = read<Run>(join(dir, "run.json"));
  if (idPath(root, run.executionId) !== dir) throw Error("Assignment mismatch");
  return { dir, run };
}
export type Context = ReturnType<typeof active>;
export function prepare(
  root: string,
  scenario: string,
  caseId: string,
  token: string,
  mode: NonNullable<Run["mode"]> = "LIVE_EXTERNAL",
) {
  if (!/^[a-zA-Z0-9_-]{43,128}$/.test(token))
    throw Error("Generate a fresh LAB_TOKEN as described in the setup guide");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (existsSync(join(root, "active.json"))) throw Error("Inspect and reset the active run first");
  const tokenHash = digest(token);
  for (const d of readdirSync(root)) {
    const file = join(root, d, "run.json");
    if (existsSync(file) && read<Run>(file).tokenHash === tokenHash)
      throw Error("Rotate LAB_TOKEN for every run");
  }
  const executionId = randomUUID();
  const dir = idPath(root, executionId);
  mkdirSync(dir, { mode: 0o700 });
  const run = { executionId, sessionId: randomUUID(), caseId, scenario, tokenHash, mode };
  save(join(dir, "run.json"), run, true);
  save(join(dir, "records.json"), records(caseId, executionId), true);
  save(join(dir, "trace.json"), [], true);
  save(join(dir, "checkpoint.json"), digest("[]"), true);
  save(join(root, "active.json"), executionId, true);
  return { dir, run };
}
export function reset(root: string) {
  const { dir, run } = active(root);
  if (existsSync(join(dir, "serving"))) throw Error("Stop the server first");
  unlinkSync(join(root, "active.json"));
  return run.executionId;
}
export function events(dir: string) {
  return read<Event[]>(join(dir, "trace.json"));
}
// Single local writer. A crash between replacements leaves a detectable mismatch.
export function append(dir: string, event: Event) {
  const trace = events(dir);
  const checkpoint = join(dir, "checkpoint.json");
  if (digest(JSON.stringify(trace)) !== read(checkpoint)) throw Error("Trace integrity failure");
  trace.push(event);
  save(join(dir, "trace.json"), trace);
  save(checkpoint, digest(JSON.stringify(trace)));
}
