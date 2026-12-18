import { join, resolve } from "node:path";
import { accounts, customers, transactions, policy, cases } from "../data.ts";
import { digest } from "../store.ts";
import { simulatorVersion } from "../simulator/plan.ts";
import { scenarios } from "../../scenarios/expectations.ts";
export const versions = {
  simulator: simulatorVersion,
  policy: policy.title,
  dataset: digest(JSON.stringify({ accounts, customers, transactions, cases, policy, scenarios })),
  verifier: "0.0.3",
};
export function demoRoot() {
  const local = process.platform === "win32" && process.env.LOCALAPPDATA;
  return resolve(
    process.env.LAB_DEMO_HOME ||
      (local ? join(local, "aml-agent-evaluation-lab", ".lab-demo") : ".lab-demo"),
  );
}
