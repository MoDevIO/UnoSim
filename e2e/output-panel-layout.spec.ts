import { expect, test, type Page } from "@playwright/test";

// The output panel under the editor can be closed; the editor then takes its height, and the next run
// shows the panel again. The layout library sizes the panels, so only a browser shows the result.

const COMPILE_TIMEOUT = process.env.CI ? 120_000 : 60_000;

async function heights(page: Page): Promise<{ editor: number; output: number; column: number }> {
  return page.evaluate(() => {
    const height = (selector: string) => document.querySelector<HTMLElement>(selector)?.getBoundingClientRect().height ?? -1;
    return { editor: height("#editor-panel"), output: height("#output-under-editor"), column: height("#code-layout") };
  });
}

test.describe("output panel under the editor", () => {
  test("closing it gives the editor the full height, and a run shows it again", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => globalThis.localStorage.setItem("unoSimulationEngine", "browser"));
    await page.goto("/");
    await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__), undefined, { timeout: 15_000 });

    const outputPanel = page.locator("#output-under-editor");
    await expect(outputPanel).toBeVisible();
    const open = await heights(page);
    expect(open.output).toBeGreaterThan(0);

    await outputPanel.getByTitle("Close").click();
    await expect(outputPanel).toBeHidden();
    // Only the separator (a few pixels at most) stays between the editor and the bottom of the column.
    await expect.poll(async () => { const now = await heights(page); return now.column - now.editor; }).toBeLessThanOrEqual(4);

    await page.getByRole("button", { name: "Start Simulation" }).click();
    await expect(page.getByRole("button", { name: /stop simulation/i })).toBeVisible({ timeout: COMPILE_TIMEOUT });
    await expect(outputPanel).toBeVisible();
    expect((await heights(page)).editor).toBeLessThan(open.column);
  });
});
