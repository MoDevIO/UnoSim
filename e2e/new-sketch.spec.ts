import { expect, test, type Page } from "@playwright/test";

// File → New Sketch, the options menu and Ctrl/⌘+Alt+N replace the project with the empty sketch of the
// Arduino IDE 2: one file named after the day, the board stays (SSOT NewSketch).

const ENGINE_KEY = "unoSimulationEngine";
const BOARD_KEY = "unoSelectedBoard";
const TEMPLATE =
  "void setup() {\n  // put your setup code here, to run once:\n\n}\n\n"
  + "void loop() {\n  // put your main code here, to run repeatedly:\n\n}\n";

async function open(page: Page, board?: "mega2560"): Promise<void> {
  await page.clock.setFixedTime(new Date(2026, 11, 17, 10, 0));
  await page.addInitScript(([engine, key, value]) => {
    globalThis.localStorage.setItem(engine, "browser");
    if (value) globalThis.localStorage.setItem(key, value);
  }, [ENGINE_KEY, BOARD_KEY, board ?? ""]);
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as { __MONACO_EDITOR__?: { getValue: () => string } }).__MONACO_EDITOR__?.getValue()));
}

const editorValue = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __MONACO_EDITOR__: { getValue: () => string } }).__MONACO_EDITOR__.getValue());
const setEditor = (page: Page, value: string) =>
  page.evaluate((text) => (globalThis as unknown as { __MONACO_EDITOR__: { setValue: (v: string) => void } }).__MONACO_EDITOR__.setValue(text), value);
const tabNames = (page: Page) => page.locator(".app-tab__main").allTextContents();

test.describe("New Sketch", () => {
  test("File → New Sketch asks before replacing changed files and opens the IDE sketch", async ({ page }) => {
    await open(page);
    await setEditor(page, "void setup() {}\nvoid loop() { /* my work */ }\n");

    await page.getByRole("menuitem", { name: "File", exact: true }).click();
    await page.getByRole("menuitem", { name: /^New Sketch/ }).click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("sketch_dec17a.ino replaces all open files of the current sketch.");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    expect(await editorValue(page)).toContain("my work");

    await page.getByRole("menuitem", { name: "File", exact: true }).click();
    await page.getByRole("menuitem", { name: /^New Sketch/ }).click();
    await dialog.getByRole("button", { name: "Replace sketch" }).click();

    await expect.poll(() => tabNames(page)).toEqual(["sketch_dec17a.ino"]);
    expect(await editorValue(page)).toBe(TEMPLATE);
    await expect(page.getByText("New sketch created", { exact: true })).toBeVisible();
  });

  test("the options menu replaces the untouched start sketch without asking and keeps the board", async ({ page }) => {
    await open(page, "mega2560");
    await expect(page.getByText("Arduino Mega 2560 Board")).toBeAttached();

    await page.getByRole("button", { name: "Options" }).click();
    await page.getByRole("menuitem", { name: "New Sketch" }).click();

    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect.poll(() => tabNames(page)).toEqual(["sketch_dec17a.ino"]);
    expect(await editorValue(page)).toBe(TEMPLATE);
    await expect(page.getByText("Arduino Mega 2560 Board")).toBeAttached();
    expect(await page.evaluate((key) => globalThis.localStorage.getItem(key), BOARD_KEY)).toBe("mega2560");
  });

  test("the options menu asks over the untouched start sketch when libraries are selected", async ({ page }) => {
    await open(page);
    const startCode = await editorValue(page);

    await page.getByRole("menuitem", { name: "Sketch", exact: true }).click();
    await page.getByRole("menuitem", { name: "Libraries…" }).click();
    const libraries = page.getByRole("dialog", { name: "Libraries" });
    await libraries.getByRole("searchbox", { name: "Search libraries" }).fill("aunit");
    await libraries.getByRole("button", { name: /AUnit 1\.7\.1/ }).click();
    await libraries.getByRole("button", { name: "Include" }).click();
    await expect(libraries).toBeHidden();
    // Back to the start code: only the library selection would be lost.
    await setEditor(page, startCode);

    await page.getByRole("button", { name: "Options" }).click();
    await expect(page.getByRole("menuitem", { name: "Libraries (1)" })).toBeVisible();
    await page.getByRole("menuitem", { name: "New Sketch" }).click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("sketch_dec17a.ino replaces all open files of the current sketch.");
    await dialog.getByRole("button", { name: "Replace sketch" }).click();
    await expect.poll(() => tabNames(page)).toEqual(["sketch_dec17a.ino"]);

    await page.getByRole("button", { name: "Options" }).click();
    await expect(page.getByRole("menuitem", { name: "Libraries (0)" })).toBeVisible();
  });

  test("Ctrl+Alt+N (⌥⌘N on the Mac) opens the same question, and the next new sketch of the day takes the next letter", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Options" }).click();
    await page.getByRole("menuitem", { name: "New Sketch" }).click();
    await expect.poll(() => tabNames(page)).toEqual(["sketch_dec17a.ino"]);

    await page.locator(".monaco-editor").first().click();
    await page.keyboard.press("ControlOrMeta+Alt+KeyN");
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("sketch_dec17b.ino replaces all open files of the current sketch.");
    await dialog.getByRole("button", { name: "Replace sketch" }).click();
    await expect.poll(() => tabNames(page)).toEqual(["sketch_dec17b.ino"]);
  });
});
