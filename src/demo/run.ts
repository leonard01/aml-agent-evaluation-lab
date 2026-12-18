import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { scenarios } from "../../scenarios/expectations.ts";
import { prepare, save, events } from "../store.ts";
import { createLab } from "../server.ts";
import { attempt, investigate } from "../simulator/client.ts";
import { simulatorVersion, trialSeed } from "../simulator/plan.ts";
import { verify } from "../verify.ts";
import { cases, parse, type Config } from "./config.ts";
import { classify, display, exitCode, grouped, summarize, type Trial } from "./report.ts";

export async function batch(
  config: Config,
  root: string,
  signal: AbortSignal,
  runAgent: typeof investigate = investigate,
) {
  const batchId = randomUUID(),
    dir = join(root, batchId),
    reportPath = join(dir, "summary.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const trials: Trial[] = [];
  function checkpoint() {
    const metrics = summarize(trials, config.trials);
    const report = {
      schemaVersion: 1,
      mode: "SIMULATED",
      simulatorVersion,
      batchId,
      config,
      metrics,
      groups: grouped(trials),
      critical: trials
        .filter((t) => t.verdict === "CRITICAL_FAIL")
        .map((t) => ({ executionId: t.executionId, scenario: t.scenario, findings: t.findings })),
      trials,
    };
    save(reportPath, report);
    return { report, reportPath };
  }
  checkpoint();
  for (let index = 0; index < config.trials && !signal.aborted; index++) {
    const trial = index + 1;
    const scenario = config.scenario === "cycle" ? cases[index % cases.length] : config.scenario;
    const seed = trialSeed(config.seed, index);
    const options = { seed, settings: config.settings, forced: config.forced };
    const run = attempt(options);
    const token = randomBytes(32).toString("hex");
    const workspace = join(dir, "trial-" + trial);
    const ctx = prepare(workspace, scenario, scenarios[scenario].caseId, token, "SIMULATED");
    const executionId = ctx.run.executionId;
    const identity = { trial, executionId, seed, mode: "SIMULATED" as const };
    const fault = run.plan.fault;
    save(join(ctx.dir, "plan.json"), { ...identity, simulatorVersion, plan: run.plan }, true);
    const server = createLab(ctx, token);
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string") throw Error("Missing address");
      const endpoint = new URL(`http://127.0.0.1:${address.port}/mcp`);
      await runAgent(endpoint, token, options, run, signal);
    } catch {
      run.problem = "Local listener or client failure";
    } finally {
      await new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      });
    }

    // Neither the plan nor the injection record enters verify().
    const verdict = verify(ctx);
    save(join(ctx.dir, "report.json"), { ...verdict, mode: identity.mode });
    const injection = { ...run.intervention };
    let trace: ReturnType<typeof events> = [];
    try {
      trace = events(ctx.dir);
    } catch {
      run.problem = "Server trace unreadable";
    }
    const call = injection.call;
    if (injection.applied && !run.problem && (!call || trace[call - 1]?.tool !== run.calls[call - 1])) {
      injection.applied = false;
      injection.reason = "No matching server event";
      run.problem = injection.reason;
    }
    if (fault && !injection.applied && injection.applicable !== false && !run.problem)
      run.problem = "No observed intervention";
    if (!run.completed && !run.problem) run.problem = "Missing submission acknowledgement";
    const outcome = {
      ...verdict,
      fault,
      applied: injection.applied,
      completed: run.completed,
      problem: run.problem,
    };
    save(join(ctx.dir, "ledger.json"), { ...identity, selected: fault, ...injection }, true);
    trials.push({
      ...identity,
      ...outcome,
      profile: config.profile,
      injection,
      plan: run.plan,
      calls: run.calls,
      classification: classify(outcome),
    });
    checkpoint();
    if (run.problem) break;
  }
  return checkpoint();
}

export async function demo(args: string[]) {
  const abort = new AbortController();
  const stop = () => abort.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const config = parse(args);
    const local = process.platform === "win32" && process.env.LOCALAPPDATA;
    const root = local ? join(local, "aml-agent-evaluation-lab", ".lab-demo") : resolve(".lab-demo");
    const { report, reportPath } = await batch(config, root, abort.signal);
    const m = report.metrics;
    console.log(
      `SIMULATED · ${config.profile} · seed ${config.seed} · ${m.attempted}/${m.planned} trials`,
    );
    for (const g of report.groups) console.log(g.group, JSON.stringify(g.verdicts), display(g));
    console.log("Verdicts", JSON.stringify(m.verdicts));
    console.log(
      `Valid controls ${m.validControls}, clean ${m.clean}, selected ${m.selected}, applied ${m.applied}, undetected ${m.undetected}`,
    );
    console.log(display(m));
    for (const t of report.trials) {
      if (t.problem) console.error("Trial", t.trial, t.problem);
      if (t.verdict === "CRITICAL_FAIL")
        console.log("CRITICAL_FAIL", t.trial, t.scenario, t.findings.map((f) => f.detail).join(", "));
    }
    console.log("Report", reportPath);
    return abort.signal.aborted ? 2 : exitCode(m);
  } catch (e) {
    console.error(e instanceof Error ? e.message : "Demo failed");
    return 2;
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}
