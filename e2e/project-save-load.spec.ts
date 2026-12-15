import { unzipSync, strFromU8 } from "fflate";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// "Save All Files" writes the sketch folder <name>/<name>.ino plus headers: into a folder the learner picks
// (Chromium's folder picker, one dialog) or, without a picker, as one <name>.zip that "Load Files" reads back.

const mainCode = "void setup() {\n  // my sketch\n}\nvoid loop() {}\n";
const headerCode = "#define LED 13\n";

type PickerMode = "memory" | "abort" | "none";

/** A folder named "Sketchbook" in memory: window.__savedTree maps file paths below it to their content. */
async function installPicker(page: Page, mode: PickerMode, preload: Record<string, string> = {}) {
  await page.addInitScript(
    ({ mode, preload }) => {
      const win = globalThis as unknown as Record<string, unknown>;
      if (mode === "none") {
        Object.defineProperty(win, "showDirectoryPicker", { value: undefined, configurable: true });
        return;
      }
      const tree: Record<string, string> = { ...preload };
      win.__savedTree = tree;
      const directory = (prefix: string, name: string): unknown => ({
        name,
        kind: "directory",
        __prefix: prefix,
        async getDirectoryHandle(child: string, options?: { create?: boolean }) {
          const path = `${prefix}${child}/`;
          if (!options?.create && !Object.keys(tree).some((key) => key.startsWith(path))) throw new DOMException("", "NotFoundError");
          return directory(path, child);
        },
        async getFileHandle(child: string, options?: { create?: boolean }) {
          const path = `${prefix}${child}`;
          if (!(path in tree)) {
            if (!options?.create) throw new DOMException("", "NotFoundError");
            tree[path] = "";
          }
          return {
            async createWritable() {
              let buffer = "";
              return {
                async write(data: string) {
                  buffer = data;
                },
                async close() {
                  tree[path] = buffer;
                },
              };
            },
          };
        },
        async isSameEntry(other: { __prefix?: string }) {
          return other.__prefix === prefix;
        },
      });
      win.showDirectoryPicker = async () => {
        if (mode === "abort") throw new DOMException("", "AbortError");
        return directory("", "Sketchbook");
      };
    },
    { mode, preload },
  );
}

const savedTree = (page: Page) => page.evaluate(() => (globalThis as unknown as { __savedTree: Record<string, string> }).__savedTree);

async function open(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as any).__MONACO_EDITOR__?.getValue()));
}

const setEditor = (page: Page, value: string) => page.evaluate((text) => (globalThis as any).__MONACO_EDITOR__.setValue(text), value);
const editorValue = (page: Page) => page.evaluate(() => (globalThis as any).__MONACO_EDITOR__.getValue() as string);

async function menu(page: Page, item: "Save All Files" | "Load Files" | "New File") {
  await page.getByRole("menuitem", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${item}`) }).click();
}

/** A main sketch with `mainCode` and one header, header_1.h, with `headerCode`. */
async function buildProject(page: Page) {
  await open(page);
  await menu(page, "New File");
  await setEditor(page, headerCode);
  await page.getByText("sketch.ino", { exact: true }).first().click();
  await setEditor(page, mainCode);
}

async function saveZip(page: Page, testInfo: { outputPath: (name: string) => string }) {
  const download = page.waitForEvent("download");
  await menu(page, "Save All Files");
  const file = await download;
  expect(file.suggestedFilename()).toBe("sketch.zip");
  const path = testInfo.outputPath("sketch.zip");
  await file.saveAs(path);
  return path;
}

test.describe("save and load a sketch project", () => {
  test("saves the sketch folder into the chosen folder and asks nothing the second time", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "directory picker only in Chromium");
    await installPicker(page, "memory");
    await buildProject(page);

    await menu(page, "Save All Files");
    await expect(page.getByText("Project saved", { exact: true })).toBeVisible();
    expect(await savedTree(page)).toEqual({ "sketch/sketch.ino": mainCode, "sketch/header_1.h": headerCode });

    await menu(page, "Save All Files");
    await expect(page.getByText(/Replace files in/)).toHaveCount(0);
  });

  test("asks before replacing files that are already in the folder", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "directory picker only in Chromium");
    await installPicker(page, "memory", { "sketch/sketch.ino": "OLD" });
    await buildProject(page);

    await menu(page, "Save All Files");
    await expect(page.getByText('Replace files in "sketch"?')).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    expect((await savedTree(page))["sketch/sketch.ino"]).toBe("OLD");

    await menu(page, "Save All Files");
    await page.getByRole("button", { name: "Replace" }).click();
    await expect.poll(async () => (await savedTree(page))["sketch/sketch.ino"]).toBe(mainCode);
  });

  test("does nothing when the folder dialog is closed", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "directory picker only in Chromium");
    await installPicker(page, "abort");
    await buildProject(page);

    const download = page.waitForEvent("download", { timeout: 1000 }).then(() => true, () => false);
    await menu(page, "Save All Files");
    expect(await download).toBe(false);
    await expect(page.getByText(/Project (saved|downloaded)/)).toHaveCount(0);
  });

  test("downloads one ZIP with the sketch folder where there is no folder picker", async ({ page }, testInfo) => {
    await installPicker(page, "none");
    await buildProject(page);

    const path = await saveZip(page, testInfo);
    const entries = unzipSync(new Uint8Array(readFileSync(path)));
    expect(Object.keys(entries).sort()).toEqual(["sketch/header_1.h", "sketch/sketch.ino"]);
    expect(strFromU8(entries["sketch/sketch.ino"]!)).toBe(mainCode);
    expect(strFromU8(entries["sketch/header_1.h"]!)).toBe(headerCode);
  });

  test("loads the saved ZIP again through Load Files", async ({ page }, testInfo) => {
    await installPicker(page, "none");
    await buildProject(page);
    const path = await saveZip(page, testInfo);

    await setEditor(page, "// something else\n");
    await page.locator('input[type="file"][accept*=".zip"]').setInputFiles(path);
    await page.getByRole("button", { name: "Replace sketch" }).click();

    await expect(page.getByText("header_1.h", { exact: true }).first()).toBeVisible();
    await expect.poll(() => editorValue(page)).toBe(mainCode);
    await page.getByText("header_1.h", { exact: true }).first().click();
    await expect.poll(() => editorValue(page)).toBe(headerCode);
  });
});
