import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

// Automated accessibility check (axe). These rules fail the test; every other finding is attached
// to the report without failing it, so the list can be worked off without blocking the suite.
const FAILING_RULES = [
  "button-name",
  "label",
  "document-title",
  "html-has-lang",
  "meta-viewport",
  "aria-required-attr",
  "aria-valid-attr-value",
  "nested-interactive",
];

async function checkPage(page: Page, testInfo: TestInfo, name: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const failing = results.violations.filter((violation) => FAILING_RULES.includes(violation.id));
  const other = results.violations.filter((violation) => !FAILING_RULES.includes(violation.id));
  await testInfo.attach(`axe-other-findings-${name}`, { body: JSON.stringify(other, null, 2), contentType: "application/json" });
  expect(
    failing.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`),
  ).toEqual([]);
}

test("the start page has no serious accessibility violations", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /start simulation/i })).toBeVisible();
  await checkPage(page, testInfo, "start-page");
});

test("the analog input dialog is an accessible dialog and closes with Escape", async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("unoSimulationEngine", "browser"));
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__), { timeout: 15000 });
  await page.evaluate((code: string) => {
    (globalThis as unknown as { __MONACO_EDITOR__: { setValue: (v: string) => void } }).__MONACO_EDITOR__.setValue(code);
  }, "void setup() { Serial.begin(115200); pinMode(A0, INPUT); }\nvoid loop() { Serial.println(analogRead(A0)); delay(100); }");
  await page.getByRole("button", { name: /start simulation/i }).click();
  await expect(page.getByRole("button", { name: /stop simulation/i })).toBeVisible({ timeout: 30000 });

  // The pin opens the dialog only once the run has reported its analogRead(A0); an earlier key press does nothing.
  // The report can arrive just after the first printed reading, so wait for the second one.
  await expect(page.locator('[data-testid="serial-output"]')).toContainText(/0\s*0/, { timeout: 15000 });
  const pin = page.locator("#pin-A0-click");
  await expect(pin).toHaveAttribute("aria-label", /Pin A0, INPUT/);
  await pin.focus();
  await expect(pin).toBeFocused();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Analog value (0 to 1023)")).toBeFocused();
  await checkPage(page, testInfo, "analog-dialog");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(pin).toBeFocused();
});
