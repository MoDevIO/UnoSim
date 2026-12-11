import { expect, test } from "@playwright/test";

// The pins and the reset button of the board are operable without a mouse (WCAG 2.1.1, 4.1.2).

const SKETCH = `void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
}
void loop() {
  Serial.print("D2=");
  Serial.println(digitalRead(2));
  delay(100);
}`;

test("an input pin toggles by keyboard (Tab/focus and Enter)", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("unoSimulationEngine", "browser");
    localStorage.setItem("unoSelectedBoard", "uno");
  });
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__), { timeout: 15000 });
  await page.evaluate((code: string) => {
    (globalThis as unknown as { __MONACO_EDITOR__: { setValue: (v: string) => void } }).__MONACO_EDITOR__.setValue(code);
  }, SKETCH);

  await page.getByRole("button", { name: /start simulation/i }).click();
  await expect(page.getByRole("button", { name: /stop simulation/i })).toBeVisible({ timeout: 30000 });
  const serial = page.locator('[data-testid="serial-output"]');
  await expect(serial).toContainText("D2=0", { timeout: 30000 });

  const pin = page.locator("#pin-2-click");
  await expect(pin).toHaveAttribute("role", "button");
  await expect(pin).toHaveAttribute("aria-label", /Pin 2, INPUT/);
  await pin.focus();
  await expect(pin).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(serial).toContainText("D2=1", { timeout: 15000 });
});

test("the reset button can be focused and has a name", async ({ page }) => {
  await page.goto("/");
  const reset = page.locator("#reset-click");
  await expect(reset).toHaveAttribute("role", "button");
  await expect(reset).toHaveAttribute("aria-label", "Reset");
  await reset.focus();
  await expect(reset).toBeFocused();
});
