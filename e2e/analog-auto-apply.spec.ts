import { expect, test, type Page } from "@playwright/test";

// The analog pin dialog applies each value change at once by default (setting `unoAnalogAutoApply`);
// Cancel restores the value the pin had when the dialog opened. With auto-apply off only Confirm applies.

const ENGINE_KEY = "unoSimulationEngine";
const AUTO_APPLY_KEY = "unoAnalogAutoApply";
const COMPILE_TIMEOUT = process.env.CI ? 120_000 : 60_000;

const ANALOG_SKETCH = `void setup() {
  Serial.begin(115200);
}
void loop() {
  Serial.print("A0=");
  Serial.println(analogRead(A0));
  delay(50);
}`;

/** Long enough in setup() that the pin is operated before pinMode and analogRead have run. */
const SLOW_SETUP_SKETCH = ANALOG_SKETCH.replace("115200);", "115200);\n  Serial.println(\"setup\");\n  delay(5000);\n  pinMode(A0, INPUT);");

async function open(page: Page): Promise<void> {
  await page.addInitScript((engine) => globalThis.localStorage.setItem(engine, "browser"), ENGINE_KEY);
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__), undefined, { timeout: 15_000 });
}

async function startSketch(page: Page): Promise<void> {
  await page.evaluate((sketch) => {
    const editor = (globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__ as { setValue: (value: string) => void };
    editor.setValue(sketch);
  }, ANALOG_SKETCH);
  await page.getByRole("button", { name: /start simulation/i }).click();
  await expect(page.getByRole("button", { name: /stop simulation/i })).toBeVisible({ timeout: COMPILE_TIMEOUT });
  await expect(serial(page)).toContainText("A0=0", { timeout: 15_000 });
}

const serial = (page: Page) => page.locator('[data-testid="serial-output"]');

/** The value of the second-last `A0=` line in the serial output (the last one may still be arriving). */
async function lastA0(page: Page): Promise<number | null> {
  const text = (await serial(page).textContent()) ?? "";
  const values = [...text.matchAll(/A0=(\d+)/g)].map((m) => Number(m[1]));
  return values.at(-2) ?? null;
}

/** Waits until the sketch has printed `count` more `A0=` lines: several loops passed. */
async function waitForLoops(page: Page, count: number): Promise<void> {
  const lines = async () => ((await serial(page).textContent()) ?? "").split("A0=").length;
  const start = await lines();
  await expect.poll(lines, { timeout: 10_000 }).toBeGreaterThanOrEqual(start + count);
}

test.describe("analog pin dialog: auto-apply", () => {
  test("applies a change without Confirm and Cancel restores the old value", async ({ page }) => {
    await open(page);
    await startSketch(page);

    await page.locator("#pin-A0-click").click();
    const autoApply = page.getByRole("checkbox", { name: "Auto-apply" });
    await expect(autoApply).toBeChecked();
    await page.locator('input[type="number"]').fill("700");

    await expect.poll(() => lastA0(page), { timeout: 10_000 }).toBe(700);
    await expect(page.getByRole("dialog")).toBeVisible();

    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => lastA0(page), { timeout: 10_000 }).toBe(0);
  });

  test("with auto-apply off only Confirm applies the value, and the choice is remembered", async ({ page }) => {
    await open(page);
    await startSketch(page);

    await page.locator("#pin-A0-click").click();
    await page.getByRole("checkbox", { name: "Auto-apply" }).uncheck();
    expect(await page.evaluate((key) => globalThis.localStorage.getItem(key), AUTO_APPLY_KEY)).toBe("0");

    await page.locator('input[type="number"]').fill("300");
    // Several sketch loops pass without the value reaching the pin.
    await waitForLoops(page, 5);
    expect(await lastA0(page)).toBe(0);

    await page.getByRole("button", { name: "Confirm" }).click();
    await expect.poll(() => lastA0(page), { timeout: 10_000 }).toBe(300);
  });

  test("Escape restores the value the pin had when the dialog opened", async ({ page }) => {
    await open(page);
    await startSketch(page);

    await page.locator("#pin-A0-click").click();
    await page.locator('input[type="number"]').fill("512");
    await expect.poll(() => lastA0(page), { timeout: 10_000 }).toBe(512);

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => lastA0(page), { timeout: 10_000 }).toBe(0);
  });

  test("turning auto-apply on sends the value set so far", async ({ page }) => {
    await page.addInitScript((key) => globalThis.localStorage.setItem(key, "0"), AUTO_APPLY_KEY);
    await open(page);
    await startSketch(page);

    await page.locator("#pin-A0-click").click();
    const autoApply = page.getByRole("checkbox", { name: "Auto-apply" });
    await expect(autoApply).not.toBeChecked();
    await page.locator('input[type="number"]').fill("420");
    await waitForLoops(page, 5);
    expect(await lastA0(page)).toBe(0);

    await autoApply.check();
    await expect.poll(() => lastA0(page), { timeout: 10_000 }).toBe(420);
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  for (const how of ["click", "keyboard"] as const) {
    test(`a pin opens the dialog by ${how} before the sketch has used it, and the value reaches the sketch`, async ({ page }) => {
      await open(page);
      await page.evaluate((sketch) => {
        const editor = (globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__ as { setValue: (value: string) => void };
        editor.setValue(sketch);
      }, SLOW_SETUP_SKETCH);
      await page.getByRole("button", { name: /start simulation/i }).click();
      await expect(serial(page)).toContainText("setup", { timeout: COMPILE_TIMEOUT });

      const pin = page.locator("#pin-A0-click");
      if (how === "click") await pin.click();
      else await pin.press("Enter");
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.locator('input[type="number"]').fill("700");
      expect(await serial(page).textContent()).not.toContain("A0=");

      await expect.poll(() => lastA0(page), { timeout: 15_000 }).toBe(700);
      await expect(page.getByRole("dialog")).toBeVisible();
    });
  }
});
