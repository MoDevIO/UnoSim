import { expect, test, type Page } from "@playwright/test";

// The Serial Plotter draws what a sketch prints: one line per "Name:Value" series, a legend with the names,
// and a color picker per series. Unit tests run without layout (jsdom), so only a browser shows the chart.

const ENGINE_KEY = "unoSimulationEngine";
const COMPILE_TIMEOUT = process.env.CI ? 120_000 : 60_000;

const TWO_SERIES = `int n = 0;
void setup() {
  Serial.begin(115200);
}
void loop() {
  Serial.print("rising:");
  Serial.print(n);
  Serial.print(",falling:");
  Serial.println(100 - n);
  n = (n + 1) % 100;
  delay(20);
}`;

async function openWithBrowserEngine(page: Page): Promise<void> {
  await page.addInitScript(([key, value]) => globalThis.localStorage.setItem(key, value), [ENGINE_KEY, "browser"]);
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__), undefined, { timeout: 15_000 });
}

async function startSketch(page: Page, code: string): Promise<void> {
  await page.evaluate((sketch) => {
    const editor = (globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__ as { setValue: (value: string) => void };
    editor.setValue(sketch);
  }, code);
  await page.getByRole("button", { name: /start simulation/i }).click();
  await expect(page.getByRole("button", { name: /stop simulation/i })).toBeVisible({ timeout: COMPILE_TIMEOUT });
}

/** The view toggle cycles Monitor only → Split view → Plotter only; its label names the current view. */
async function showPlotterOnly(page: Page): Promise<void> {
  const toggle = page.getByTestId("button-serial-view-toggle");
  for (let attempt = 0; attempt < 3 && (await toggle.getAttribute("aria-label")) !== "Plotter only"; attempt++) {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute("aria-label", "Plotter only");
}

test.describe("Serial Plotter", () => {
  test("draws one line per named series, lists the names and recolors a series from the legend", async ({ page }) => {
    await openWithBrowserEngine(page);
    await startSketch(page, TWO_SERIES);
    await expect(page.getByTestId("serial-output")).toContainText("rising:", { timeout: 15_000 });

    await showPlotterOnly(page);
    const plotter = page.getByTestId("serial-plotter");
    const curves = plotter.locator(".recharts-line-curve");
    await expect(curves).toHaveCount(2, { timeout: 10_000 });
    // A drawn line has a path with more than one point.
    await expect.poll(async () => (await curves.first().getAttribute("d"))?.split(/[LC]/).length ?? 0).toBeGreaterThan(2);
    await expect(plotter.getByText("rising", { exact: true })).toBeVisible();
    await expect(plotter.getByText("falling", { exact: true })).toBeVisible();

    await plotter.locator('label:has-text("falling") input[type="color"]').fill("#123456");
    await expect(plotter.locator('.recharts-line-curve[stroke="#123456"]')).toHaveCount(1);
  });
});
