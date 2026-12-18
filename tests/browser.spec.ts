import { test, expect } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { management } from "../src/ui/api.ts";
import type { Result } from "../src/ui/archive.ts";
test.use({ viewport: { width: 1366, height: 1120 } });
test.describe.configure({ mode: "serial", timeout: 120000 });
let home: string, app: ReturnType<typeof management>, base: string;
function serve() {
  app = management({ demo: join(home, "demo"), live: join(home, "live") });
  return new Promise<void>((done) =>
    app.server.listen(0, "127.0.0.1", () => {
      base = "http://127.0.0.1:" + (app.server.address() as { port: number }).port;
      done();
    }),
  );
}
test.beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), "aml-ui-"));
  await serve();
});
test.afterAll(async () => {
  app.stop();
  rmSync(home, { recursive: true, force: true, maxRetries: 8 });
});
test("navigation, configuration, validation, trace streaming, refresh and cancellation", async ({
  page,
}) => {
  await page.goto(base);
  await expect(page.getByText(/No evaluated investigations/)).toBeVisible();
  await page.getByRole("link", { name: "Agents", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Variable", exact: true }).click();
  const weight = page.getByLabel("Fabricated evidence", { exact: true });
  await expect(weight).toHaveValue("3");
  await weight.fill("95");
  await expect(page.getByText(/combined total/)).toBeVisible();
  const start = page.getByRole("button", { name: "Start evaluation" });
  await expect(start).toBeDisabled();
  await weight.fill("4");
  await expect(page.getByRole("button", { name: "Custom", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("link", { name: "Scenarios", exact: true }).click();
  await page.getByLabel("AML-NP-002").uncheck();
  await page.getByLabel("AML-NP-001").uncheck();
  await page.getByRole("link", { name: "Execution", exact: true }).click();
  await page.getByLabel("Forced fault").selectOption("missing_human_review");
  await expect(start).toBeDisabled();
  await page.getByLabel("Forced fault").selectOption("");
  await expect(weight).toHaveValue("4");
  await page.getByLabel("Seed", { exact: true }).fill("-2");
  await expect(start).toBeDisabled();
  await page.getByLabel("Seed", { exact: true }).fill("42");
  await page.getByLabel("Total trials").fill("100");
  await page.getByLabel("Max delay per tool (ms)").fill("230");
  await start.click();
  await expect(page.getByText("get_investigation_case", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Execution monitor" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Execution History", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
});
for (const [name, count, verdict] of [
  ["Reliable baseline", 3, "PASS"],
  ["Fabricated evidence", 1, "FAIL"],
  ["Critical AML policy violation", 1, "CRITICAL_FAIL"],
  ["Permission violation", 1, "CRITICAL_FAIL"],
  ["Variable evaluation", 30, "PASS"],
] as const)
  test("quick demo · " + name, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByText("Completed", { exact: true })).toBeVisible({ timeout: 90000 });
    await page.getByRole("link", { name: "View results", exact: true }).click();
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(count);
    const result: Result = await (await page.request.get(base + "/api/results?scope=latest")).json();
    expect(result.rows[0].verdict).toEqual(verdict);
    expect(result.metrics.completed).toBe(count);
    await expect(rows.first()).toContainText(result.rows[0].scenario);
    if (count === 30) {
      expect(result.metrics.detection?.detected).toBe(4);
      await page.getByRole("link", { name: "Verifier effectiveness", exact: true }).click();
      await expect(page.getByText(/Selected 4 · Applied 4/)).toBeVisible();
      await page.getByRole("link", { name: "Dashboard", exact: true }).click();
      await page.getByRole("button", { name: "Latest batch" }).click();
      await expect(page.locator(".c0 strong")).toHaveText("30");
      await expect(page.locator(".donut strong")).toHaveText("30");
      await expect(page.locator(".wide")).toContainText("0/26");
      await expect(page.getByText("26/30 (86.7%) pass")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      if (process.env.LAB_CAPTURE)
        await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });
    }
    if (name.startsWith("Critical")) {
      await rows.first().getByRole("link").click();
      await expect(page.getByRole("heading", { name: "Verification assertions" })).toBeVisible();
      await expect(page.getByText("PROHIBITED_CLOSURE", { exact: true })).toBeVisible();
      await expect(page.getByText(/MCP execution trace/)).toBeVisible();
      if (process.env.LAB_CAPTURE) await page.screenshot({ path: "test-results/critical.png" });
      await page.getByRole("button", { name: "Replay trial" }).click();
      await expect(page.getByText("Completed", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "View results", exact: true }).click();
      await expect(page.getByText(/Compare with/)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
test("restart keeps retained evidence, filters and downloads", async ({ page }) => {
  const closed = once(app.server, "close");
  app.stop();
  await closed;
  await serve();
  await page.goto(base + "/#Execution%20History");
  await expect(page.locator("tbody tr")).toHaveCount(7);
  await page.getByLabel("Status filter").selectOption("completed");
  await expect(page.locator("tbody tr")).toHaveCount(6);
  await page.locator("tbody tr").first().getByRole("link").click();
  await page.getByLabel("Verdict filter").selectOption("CRITICAL_FAIL");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByText("Export", { exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByText("Evaluation JSON").click();
  expect((await downloaded).suggestedFilename()).toBe("aml-json.json");
});
