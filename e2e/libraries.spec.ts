import { expect, test, type Page } from "@playwright/test";

// End-to-end check of the project libraries (ssot/ssot_function_definition_Libraries.md):
// the dialog from the Sketch menu, "Include" of AUnit, a real compile with the
// provisioned package and the AUnit results in the serial monitor of a browser run.

const ENGINE_KEY = "unoSimulationEngine";
const COMPILE_TIMEOUT = process.env.CI ? 120_000 : 60_000;

const TESTS = `
test(addition) {
  assertEqual(2 + 3, 5);
}

test(wrong) {
  assertEqual(2 + 2, 5);
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  aunit::TestRunner::run();
}
`;

async function open(page: Page, engine: "browser" | "host-mock"): Promise<void> {
  await page.addInitScript(([key, value]) => globalThis.localStorage.setItem(key, value), [ENGINE_KEY, engine]);
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__), undefined, { timeout: 15_000 });
}

const editorValue = (page: Page) => page.evaluate(() =>
  ((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__ as { getValue: () => string }).getValue());

async function setSketch(page: Page, code: string): Promise<void> {
  await page.evaluate((sketch) => {
    ((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__ as { setValue: (value: string) => void }).setValue(sketch);
  }, code);
}

/** "Libraries (n)" sits in the options menu of the file tabs (SSOT Libraries §5.1). */
async function expectLibrariesCount(page: Page, count: number): Promise<void> {
  await page.getByTitle("Options").click();
  await expect(page.getByRole("menuitem", { name: `Libraries (${count})` })).toBeVisible();
  await page.keyboard.press("Escape");
}

/** Ready once the dialog moved the focus into its search and its open animation, which scales it, is over. */
async function dialogReady(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Libraries" });
  await expect(dialog.getByRole("searchbox", { name: "Search libraries" })).toBeFocused();
  // A cancelled animation (an interrupted hover transition) rejects `finished`; it is over all the same.
  await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => undefined))));
  return dialog;
}

async function openDialog(page: Page) {
  await page.getByRole("menuitem", { name: "Sketch" }).click();
  await page.getByRole("menuitem", { name: "Libraries…" }).click();
  return dialogReady(page);
}

/** The options menu of the file tabs; narrow views have no main menu. */
async function openDialogFromOptions(page: Page) {
  await page.getByTitle("Options").click();
  await page.getByRole("menuitem", { name: /^Libraries \(/ }).click();
  return dialogReady(page);
}

const editorHasFocus = (page: Page) => page.evaluate(() =>
  ((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__ as { hasTextFocus: () => boolean }).hasTextFocus());

const clipped = (element: HTMLElement) => element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1;

async function includeLibrary(page: Page, query: string, entry: RegExp): Promise<void> {
  const dialog = await openDialog(page);
  await dialog.getByRole("searchbox", { name: "Search libraries" }).fill(query);
  await dialog.getByRole("button", { name: entry }).click();
  await dialog.getByRole("button", { name: "Include" }).click();
  await expect(dialog).toBeHidden();
}

const includeAUnit = (page: Page) => includeLibrary(page, "aunit", /AUnit 1\.7\.1/);

const RING_BUFFER = `
CircularBuffer<int, 3> buffer;

void setup() {
  Serial.begin(115200);
  for (int value = 1; value <= 5; value++) buffer.push(value);
  Serial.print("ring");
  while (!buffer.isEmpty()) {
    Serial.print(' ');
    Serial.print(buffer.shift());
  }
  Serial.println();
}

void loop() {
}
`;

test.describe("project libraries (SSOT Libraries)", () => {
  test("Include adds AUnit and its include; the browser run prints the AUnit results", async ({ page }) => {
    await open(page, "browser");
    await expectLibrariesCount(page, 0);
    await setSketch(page, TESTS);

    await includeAUnit(page);

    await expectLibrariesCount(page, 1);
    expect(await editorValue(page)).toBe(`\n#include <AUnit.h>\n${TESTS}`);
    await page.getByRole("button", { name: /start simulation/i }).click();
    const serial = page.locator('[data-testid="serial-output"]');
    await expect(serial).toContainText("TestRunner summary: 1 passed, 1 failed, 0 skipped, 0 timed out, out of 2 test(s).", { timeout: COMPILE_TIMEOUT });
    await expect(serial).toContainText("Assertion failed: (4) == (5).");
    await expect(serial).not.toContainText("/tmp/");
  });

  test("Include adds a further catalog package; the browser run uses it", async ({ page }) => {
    await open(page, "browser");
    await setSketch(page, RING_BUFFER);

    await includeLibrary(page, "ring buffer", /CircularBuffer 1\.4\.0/);

    await expectLibrariesCount(page, 1);
    expect(await editorValue(page)).toBe(`\n#include <CircularBuffer.hpp>\n${RING_BUFFER}`);
    await page.getByRole("button", { name: /start simulation/i }).click();
    await expect(page.locator('[data-testid="serial-output"]')).toContainText("ring 3 4 5", { timeout: COMPILE_TIMEOUT });
  });

  test("Open minimal example loads the Time example with its exact requirement and the clock runs", async ({ page }) => {
    await open(page, "browser");
    const dialog = await openDialog(page);
    await dialog.getByRole("searchbox", { name: "Search libraries" }).fill("time");
    await dialog.getByRole("button", { name: /^Time 1\.6\.1/ }).click();
    // Over the untouched start sketch without libraries nothing is lost: the example opens without asking.
    await dialog.getByRole("button", { name: "Open minimal example" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Replace current sketch?")).toHaveCount(0);

    await expect.poll(() => editorValue(page)).toContain("#include <TimeLib.h>");
    await expectLibrariesCount(page, 1);
    await page.getByRole("button", { name: /start simulation/i }).click();
    const serial = page.locator('[data-testid="serial-output"]');
    await expect(serial).toContainText("2026-01-01 12:00:00", { timeout: COMPILE_TIMEOUT });
    await expect(serial).toContainText("2026-01-01 12:00:01");
  });

  test("a written include gets a hint, and adding the package keeps the source", async ({ page }) => {
    await open(page, "browser");
    const code = `#include <AUnit.h>\n${TESTS}`;
    await setSketch(page, code);

    await expect(page.getByText("AUnit.h detected. AUnit is not in the project libraries yet.")).toBeVisible();
    await page.getByRole("button", { name: "Add AUnit 1.7.1" }).click();

    await expectLibrariesCount(page, 1);
    await expect(page.getByText("AUnit.h detected.")).toBeHidden();
    expect(await editorValue(page)).toBe(code);
  });

  test("list entries and the target file are not clipped, also with a long file path", async ({ page }) => {
    await open(page, "browser");
    const dialog = await openDialog(page);
    const entry = dialog.getByRole("button", { name: /AUnit 1\.7\.1/ });

    expect(await entry.evaluate(clipped)).toBe(false);

    await entry.click();
    const details = dialog.getByRole("region", { name: "AUnit 1.7.1" });
    const target = details.getByText(/^Target file: /);
    await expect(target).toBeVisible();
    // A file deep in folders, as in the reported screenshot; the details must wrap it, not overflow.
    await target.evaluate((element) => { element.textContent = `Target file: ${"AUnitMinimalExampleWithAVeryLongName".repeat(4)}.ino`; });
    expect(await details.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  });

  for (const { width, height } of [{ width: 1280, height: 800 }, { width: 390, height: 800 }]) {
    test(`search and list are flush on both edges at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, "browser");
      const dialog = await openDialogFromOptions(page);
      const search = await dialog.getByRole("searchbox", { name: "Search libraries" }).boundingBox();
      const list = await dialog.locator("ul").first().evaluate((element) => {
        const frame = element.closest(".unified-scroll-area") ?? element;
        const box = frame.getBoundingClientRect();
        return { x: box.x, width: box.width };
      });

      expect(search).not.toBeNull();
      expect(Math.abs((search?.x ?? 0) - list.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs((search?.width ?? 0) - list.width)).toBeLessThanOrEqual(0.5);
    });
  }

  test("the dialog keeps its height while searching and selecting", async ({ page }) => {
    await open(page, "browser");
    const dialog = await openDialog(page);
    const box = async () => (await dialog.boundingBox())?.height;

    const initial = await box();
    await dialog.getByRole("searchbox", { name: "Search libraries" }).fill("no such library");
    expect(await box()).toBe(initial);
    await dialog.getByRole("searchbox", { name: "Search libraries" }).fill("");
    await dialog.getByRole("button", { name: /AUnit 1\.7\.1/ }).click();
    expect(await box()).toBe(initial);
  });

  test("with XXXL text on a narrow view, name, status and example title wrap instead of overflowing", async ({ page }) => {
    await page.addInitScript(() => globalThis.localStorage.setItem("unoFontScale", "1.75"));
    await page.setViewportSize({ width: 640, height: 800 });
    await open(page, "browser");
    const dialog = await openDialogFromOptions(page);
    const entry = dialog.getByRole("button", { name: /AUnit 1\.7\.1/ });
    // A long status line, as for a required version missing here.
    await entry.evaluate((element) => {
      const status = document.createElement("span");
      status.textContent = "In project · Not available";
      element.insertBefore(status, element.children[1]);
    });

    const nameLine = entry.getByText("AUnit 1.7.1");
    expect((await nameLine.boundingBox())?.width ?? 0).toBeGreaterThan(60);
    expect(await entry.evaluate(clipped)).toBe(false);
    await entry.click();
    const details = dialog.getByRole("region", { name: "AUnit 1.7.1" });
    expect(await details.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  });

  test("on a low window with XXXL text the dialog scrolls as a whole, so a focused Include is fully visible", async ({ page }) => {
    await page.addInitScript(() => globalThis.localStorage.setItem("unoFontScale", "1.75"));
    await page.setViewportSize({ width: 640, height: 360 });
    await open(page, "browser");
    const dialog = await openDialogFromOptions(page);
    await dialog.getByRole("button", { name: /AUnit 1\.7\.1/ }).click();

    const include = dialog.getByRole("button", { name: "Include" });
    await include.focus();
    // Every corner of the button is the topmost element there: nothing clips or covers it, once the focus scroll is over.
    // The probes sit inside the rounded corners, which belong to the parent.
    const visible = () => include.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const inset = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) + 2;
      const corners = [[box.left + inset, box.top + inset], [box.right - inset, box.top + inset], [box.left + inset, box.bottom - inset], [box.right - inset, box.bottom - inset]];
      return corners.every(([x, y]) => element.contains(document.elementFromPoint(x, y)));
    });
    await expect.poll(visible).toBe(true);
  });

  test("closing returns the focus: Escape to the menu that opened it, Include to the editor", async ({ page }) => {
    await open(page, "browser");
    await setSketch(page, TESTS);

    await openDialog(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem", { name: "Sketch" })).toBeFocused();

    await includeAUnit(page);
    await expect.poll(() => editorHasFocus(page)).toBe(true);
  });

  test("the Legacy engine names why AUnit does not run there and does not start it", async ({ page }) => {
    let compileRequests = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/api/compile")) compileRequests++;
    });
    await open(page, "host-mock");
    await setSketch(page, TESTS);
    await includeAUnit(page);

    const dialog = await openDialog(page);
    await dialog.getByRole("button", { name: /AUnit 1\.7\.1/ }).click();
    await expect(dialog.getByText(/^Simulation \(Legacy\): not supported – /)).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /start simulation/i }).click();
    await page.waitForTimeout(1_000);
    expect(compileRequests).toBe(0);
    await expect(page.getByRole("button", { name: /stop simulation/i })).toBeHidden();
  });
});
