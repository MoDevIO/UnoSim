import { expect, test, type Page } from "@playwright/test";

// The sketch draft (decision D-2): the open files live in the tab's sessionStorage, come back after a reload
// with a notice and a "Discard" action, and are gone with the tab.

const DRAFT_KEY = "unoSketchDraft";
const myCode = "void setup() {\n  // my draft\n}\nvoid loop() {}\n";

const editorValue = (page: Page) => page.evaluate(() => (globalThis as any).__MONACO_EDITOR__?.getValue() as string | undefined);

async function openWithDefaultSketch(page: Page): Promise<string> {
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as any).__MONACO_EDITOR__?.getValue()));
  return (await editorValue(page)) ?? "";
}

test.describe("sketch draft", () => {
  test("code typed before a reload is back with a notice, and Discard returns to the default sketch", async ({ page }) => {
    const defaultSketch = await openWithDefaultSketch(page);
    await page.evaluate((value) => (globalThis as any).__MONACO_EDITOR__.setValue(value), myCode);
    await page.waitForFunction((key) => sessionStorage.getItem(key) !== null, DRAFT_KEY);

    await page.reload();
    await page.waitForFunction(() => Boolean((globalThis as any).__MONACO_EDITOR__?.getValue()));
    expect(await editorValue(page)).toBe(myCode);
    await expect(page.getByText("Draft restored", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Discard" }).click();
    await expect.poll(() => editorValue(page)).toBe(defaultSketch);
    await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), DRAFT_KEY)).toBeNull();

    await page.reload();
    await page.waitForFunction(() => Boolean((globalThis as any).__MONACO_EDITOR__?.getValue()));
    expect(await editorValue(page)).toBe(defaultSketch);
    await expect(page.getByText("Draft restored", { exact: true })).toHaveCount(0);
  });

  test("an unmodified default sketch leaves no draft", async ({ page }) => {
    await openWithDefaultSketch(page);
    await page.waitForTimeout(1000);
    expect(await page.evaluate((key) => sessionStorage.getItem(key), DRAFT_KEY)).toBeNull();
  });
});
