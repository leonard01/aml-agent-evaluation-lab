import { existsSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { scenarios, type Scenario } from "../scenarios/expectations.ts";
import { active, events, prepare, read, reset, save } from "./store.ts";
import { createLab } from "./server.ts";
import { versions } from "./demo/versions.ts";
import { verify } from "./verify.ts";

const root = resolve(process.env.LAB_HOME || ".lab");
const token = process.env.LAB_TOKEN ?? "";
const [cmd, arg] = process.argv.slice(2);
function print(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

async function main() {
  if (cmd === "demo") {
    const { demo } = await import("./demo/run.ts");
    process.exitCode = await demo(process.argv.slice(3));
    return;
  }
  if (cmd === "list") return print(Object.keys(scenarios));
  if (cmd === "prepare") {
    if (!Object.hasOwn(scenarios, arg)) throw Error("Choose a scenario from list");
    const { run } = prepare(root, arg, scenarios[arg as Scenario].caseId, token);
    return print({ executionId: run.executionId, caseId: run.caseId });
  }
  if (cmd === "reset") return print({ archived: reset(root) });
  if (!["start", "stop", "status", "trace", "verify", "report"].includes(cmd))
    throw Error("Use demo, list, prepare SCENARIO, start, stop, status, trace, verify, report or reset");
  const ctx = active(root, ["start", "stop"].includes(cmd) ? undefined : arg);
  const { dir, run } = ctx;
  const lock = join(dir, "serving"),
    stop = join(dir, "stop"),
    report = join(dir, "report.json");
  switch (cmd) {
    case "start": {
      const server = createLab(ctx, token);
      save(lock, process.pid, true);
      if (existsSync(stop)) unlinkSync(stop);
      const cleanup = () => {
        if (existsSync(lock)) unlinkSync(lock);
      };
      process.once("exit", cleanup);
      server.on("error", (err) => {
        console.error(err.message);
        process.exitCode = 1;
      });
      server.listen(8787, "127.0.0.1", () => console.log("Listening on http://127.0.0.1:8787/mcp"));
      const poll = setInterval(() => {
        if (existsSync(stop)) shutdown();
      }, 250);
      poll.unref();
      function shutdown() {
        clearInterval(poll);
        server.close(() => {
          if (existsSync(stop)) unlinkSync(stop);
          cleanup();
          process.removeListener("exit", cleanup);
        });
      }
      process.once("SIGINT", shutdown);
      process.once("SIGTERM", shutdown);
      return;
    }
    case "stop":
      if (!existsSync(lock)) throw Error("Server already stopped");
      save(stop, true);
      return console.log("Shutdown requested");
    case "trace":
      return print(events(dir));
    case "status":
      return print({
        mode: run.mode ?? "UNKNOWN",
        executionId: run.executionId,
        caseId: run.caseId,
        scenario: run.scenario,
        serving: existsSync(lock),
        calls: events(dir).length,
        submitted: existsSync(join(dir, "submission.json")),
      });
    case "verify": {
      const reportId = crypto.randomUUID();
      const result = { ...verify(ctx), reportId, versions, mode: run.mode ?? "UNKNOWN" };
      if (existsSync(report)) {
        save(join(dir, "report-" + reportId + ".json"), result, true);
        save(join(dir, "latest-report.json"), reportId);
      } else save(report, result, true);
      return print(result);
    }
    case "report": {
      const ptr = join(dir, "latest-report.json");
      if (!existsSync(ptr)) return print(read(report));
      const id = read<string>(ptr);
      if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Invalid report ID");
      return print(read(join(dir, "report-" + id + ".json")));
    }
  }
}
try {
  await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : "Command failed");
  process.exitCode = 1;
}
