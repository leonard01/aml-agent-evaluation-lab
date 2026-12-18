import { readFileSync } from "node:fs";
import { z } from "zod";
import { scenarios, type Scenario } from "../../scenarios/expectations.ts";
import { profiles, defaults, faults, settings } from "../simulator/plan.ts";

export const cases = Object.keys(scenarios) as Scenario[];
const flags = ["profile", "trials", "seed", "scenario", "fault", "config", "delay-ms"];
export function parse(args: string[]) {
  const values = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].slice(2),
      v = args[i + 1];
    if (!args[i].startsWith("--") || !flags.includes(key) || values.has(key) || !v || v.startsWith("--"))
      throw Error("Unknown, duplicate or incomplete flag: " + args[i]);
    values.set(key, v);
  }
  function integer(key: string, min: number, max: number, fallback: number) {
    const raw = values.get(key);
    if (raw === undefined) return fallback;
    if (!/^(0|[1-9]\d*)$/.test(raw) || +raw < min || +raw > max)
      throw Error(`--${key} must be an integer from ${min} to ${max}`);
    return Number(raw);
  }
  const profile = z.enum(profiles).parse(values.get("profile") ?? "reliable");
  const scenario = values.get("scenario") as Scenario | undefined;
  if (scenario && !cases.includes(scenario)) throw Error("Invalid scenario. Choose " + cases.join(", "));
  const forced = z.enum(faults).optional().parse(values.get("fault"));
  const file = values.get("config");
  if ((forced || file) && profile !== "custom")
    throw Error("--fault and --config require --profile custom");
  if (forced && !scenario) throw Error("Choose a specific --scenario for a forced fault");
  const config = file ? settings.parse(JSON.parse(readFileSync(file, "utf8"))) : defaults(profile);
  if (forced && Object.values(config.probabilities).some((n) => n > 0))
    throw Error("Do not combine forcing and probabilities");
  config.delayMs = integer("delay-ms", 0, 250, config.delayMs);
  return {
    profile,
    scenario: scenario ?? "cycle",
    trials: integer("trials", 1, 100, 3),
    seed: integer("seed", 0, 4294967295, 42),
    forced,
    settings: config,
  } as const;
}
export type Config = ReturnType<typeof parse> & { order?: Scenario[] };
export const scenarioOrder = (c: Config) => c.order ?? (c.scenario === "cycle" ? cases : [c.scenario]);
export const sourceSchema = z.strictObject({
  batchId: z.uuid(),
  trial: z.int().min(1).max(100).optional(),
});
export type Source = z.infer<typeof sourceSchema>;
export const requestSchema = z
  .strictObject({
    profile: z.enum(profiles),
    trials: z.int().min(1).max(100),
    seed: z.int().min(0).max(4294967295),
    order: z.array(z.enum(cases)).min(1).max(cases.length),
    forced: z.enum(faults).optional(),
    settings,
    source: sourceSchema.optional(),
  })
  .transform(({ source, ...input }, ctx) => {
    const order = cases.filter((k) => input.order.includes(k));
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (order.length !== input.order.length) fail("Duplicate scenario");
    if (input.forced) {
      if (
        input.profile !== "custom" ||
        order.length !== 1 ||
        Object.values(input.settings.probabilities).some(Boolean)
      )
        fail("Forcing needs Custom, one case and zero weights");
      if (input.forced === "missing_human_review" && !scenarios[order[0]].review)
        fail("Human review is optional for this case");
    }
    if (input.profile !== "custom") {
      const d = defaults(input.profile);
      if (
        faults.some((f) => d.probabilities[f] !== input.settings.probabilities[f]) ||
        input.settings.repeatRate !== d.repeatRate ||
        input.settings.alternativeRate !== d.alternativeRate
      )
        fail("Use Custom for edited behaviour");
    }
    const config: Config = {
      ...input,
      forced: input.forced,
      order,
      scenario: order.length === 1 ? order[0] : "cycle",
    };
    return { config, source };
  });
