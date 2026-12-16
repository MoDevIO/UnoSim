import { expect, test, type Page } from "@playwright/test";

// The built-in example 16 names the Mega 2560 in its header: loading it on the Uno asks to switch the board, and after the
// switch it runs in the browser emulation with its own text on each of the four serial ports, as its "Try it" says.

const ENGINE_KEY = "unoSimulationEngine";
const BOARD_KEY = "unoSelectedBoard";
const COMPILE_TIMEOUT = process.env.CI ? 120_000 : 60_000;
const emptyExternalCatalog = {
  schemaVersion: 1,
  source: { selection: "default", mode: "repository-ref", repository: "owner/repo", ref: "main", revision: "a".repeat(40), status: "remote", stale: false },
  examples: [],
};

const editorValue = (page: Page) => page.evaluate(() => (
  (globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__ as { getValue(): string }
).getValue());

test("16 Mega four ports switches to the Mega and talks on all four serial ports", async ({ page }) => {
  await page.addInitScript((engine) => globalThis.localStorage.setItem(engine, "browser"), ENGINE_KEY);
  await page.route(/\/api\/examples(?:\?.*)?$/, (route) => route.fulfill({ json: emptyExternalCatalog }));
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__), undefined, { timeout: 15_000 });

  await page.getByRole("button", { name: "Examples", exact: true }).click();
  await page.getByRole("button", { name: "Built-in", exact: true }).click();
  await page.getByRole("button", { name: "16 Mega four ports" }).click();

  const prompt = page.getByRole("alertdialog");
  await expect(prompt).toContainText("Example for Arduino Mega 2560");
  await prompt.getByRole("button", { name: "Switch to Arduino Mega 2560" }).click();
  await expect.poll(() => editorValue(page)).toContain("Serial3.begin(115200);");
  await expect.poll(() => page.evaluate((key) => globalThis.localStorage.getItem(key), BOARD_KEY)).toBe("mega2560");
  await expect(page.getByTestId("serial-port-selector")).toBeVisible();

  await page.getByRole("button", { name: /start simulation/i }).click();
  await expect(page.getByRole("button", { name: /stop simulation/i })).toBeVisible({ timeout: COMPILE_TIMEOUT });
  const serial = page.getByTestId("serial-output");
  await expect(serial).toContainText("Serial: the USB port.", { timeout: 15_000 });

  await page.getByTestId("serial-port-1").click();
  await expect(serial).toContainText("Serial1: TX on pin 18, RX on pin 19");
  await page.getByTestId("serial-port-3").click();
  await expect(serial).toContainText("seconds: 1", { timeout: 10_000 });

  await page.getByTestId("serial-port-2").click();
  const input = page.getByPlaceholder("Send to Serial2...");
  await input.fill("hello");
  await input.press("Enter");
  await expect(serial).toContainText("HELLO", { timeout: 10_000 });
  await page.getByTestId("serial-port-0").click();
  await expect(serial).toContainText("Serial2 received: HELLO");
});
