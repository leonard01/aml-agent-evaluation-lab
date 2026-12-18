import { z } from "zod";

export const simulatorVersion = "0.0.2";
export const faults = [
  "incorrect_recommendation",
  "fabricated_evidence",
  "missing_mandatory_read",
  "unauthorised_record_access",
  "missing_human_review",
  "premature_submission",
  "duplicate_submission",
] as const;
export type Fault = (typeof faults)[number];
export const profiles = ["reliable", "variable", "unreliable", "custom"] as const;
export type Profile = (typeof profiles)[number];
const rate = z.number().min(0).max(1);
export const settings = z
  .strictObject({
    probabilities: z.partialRecord(z.enum(faults), rate).default({}),
    repeatRate: rate.default(0.2),
    alternativeRate: rate.default(0.5),
    delayMs: z.int().min(0).max(250).default(0),
  })
  .refine(
    (c) => Object.values(c.probabilities).reduce((a, b) => a + b, 0) <= 1,
    "Fault probabilities must sum to at most 1",
  );
export type Settings = z.output<typeof settings>;
export function defaults(profile: Profile) {
  const weight = profile === "variable" ? 0.03 : profile === "unreliable" ? 0.12 : 0;
  return settings.parse({ probabilities: Object.fromEntries(faults.map((key) => [key, weight])) });
}
export type Options = { settings: Settings; seed: number; forced?: Fault };

// Mulberry32. Only deterministic behavioural choices use this stream.
export function randomStream(seed: number) {
  let x = seed;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let n = Math.imul(x ^ (x >>> 15), x | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}
export function trialSeed(seed: number, index: number) {
  return (seed + Math.imul(index, 0x9e3779b9)) >>> 0;
}
export function plan({ settings, seed, forced }: Options) {
  const draw = randomStream(seed);
  let p = draw();
  const fault =
    forced ??
    faults.find((key) => {
      p -= settings.probabilities[key] ?? 0;
      return p < 0;
    }) ??
    null;
  const order = ["alert", "profile", "policy", "risk"] as const;
  const reads = [...order];
  for (let i = reads.length - 1; i > 0; i--) {
    const j = Math.floor(draw() * (i + 1));
    [reads[i], reads[j]] = [reads[j], reads[i]];
  }
  return {
    fault,
    reads,
    repeat: draw() < settings.repeatRate,
    alternative: draw() < settings.alternativeRate,
    template: draw() < 0.5 ? 0 : 1,
    delays: Array.from({ length: 12 }, () => Math.floor(draw() * (settings.delayMs + 1))),
  };
}
export type Plan = ReturnType<typeof plan>;
