import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { TutorUmlRenderer } from "../server/services/tutor/uml/renderer";

// The editor's "Activity diagram" button through the real page, the real API and the pinned PlantUML runtime.
test.beforeAll(async () => {
  expect(await new TutorUmlRenderer().available(), "Provision the pinned runtime with npm run provision:tutor-uml before these real-renderer tests").toBe(true);
});

const BLINK_TWICE = [
  "void blinkTwice() {",
  "  digitalWrite(13, HIGH);",
  "  delay(200);",
  "  digitalWrite(13, LOW);",
  "}",
  "void setup() {",
  "  pinMode(13, OUTPUT);",
  "}",
  "void loop() {",
  "  blinkTwice();",
  "  delay(1000);",
  "}",
].join("\n");

async function editorWith(page: Page, code?: string) {
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as any).__MONACO_EDITOR__?.getValue()));
  if (code !== undefined) await page.evaluate((value) => (globalThis as any).__MONACO_EDITOR__.setValue(value), code);
}

const button = (page: Page) => page.getByRole("button", { name: "Activity diagram", exact: true });
const dialog = (page: Page) => page.getByTestId("code-activity-dialog");
const image = (page: Page) => dialog(page).getByRole("img");
async function drawn(page: Page, name: string) {
  const img = dialog(page).getByRole("img", { name });
  await expect(img).toBeVisible();
  expect(await img.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  return img;
}

test.describe("Activity diagram of the editor code", () => {
  test("draws the start sketch and the chosen function", async ({ page }, testInfo) => {
    await editorWith(page);
    await button(page).click();
    await expect(dialog(page)).toBeVisible();
    await drawn(page, "Activity diagram of setup() and loop()");
    await testInfo.attach("start-sketch.png", { body: await dialog(page).screenshot(), contentType: "image/png" });

    await page.evaluate((value) => (globalThis as any).__MONACO_EDITOR__.setValue(value), BLINK_TWICE);
    await dialog(page).getByRole("button", { name: "Redraw" }).click();
    await expect(dialog(page).getByRole("combobox", { name: "Diagram target" }).locator("option", { hasText: "blinkTwice()" })).toHaveCount(1);
    await dialog(page).getByRole("combobox", { name: "Diagram target" }).selectOption({ label: "blinkTwice()" });
    await drawn(page, "Activity diagram of blinkTwice()");
  });

  test("names the line and the statement it cannot draw", async ({ page }) => {
    await editorWith(page, "void setup() {}\nvoid loop() {\n  a();\n  switch (x) {\n    case 1: b(); break;\n  }\n}");
    await button(page).click();
    await expect(dialog(page)).toContainText("line 4");
    await expect(dialog(page)).toContainText("switch");
    await expect(image(page)).toHaveCount(0);
  });

  test("draws a sketch with a constant define", async ({ page }) => {
    await editorWith(page, "#define LED 13\nvoid setup() { pinMode(LED, OUTPUT); }\nvoid loop() { digitalWrite(LED, HIGH); }");
    await button(page).click();
    await drawn(page, "Activity diagram of setup() and loop()");
    await expect(dialog(page)).not.toContainText("preprocessor");
  });

  test("draws a function with an early return", async ({ page }) => {
    await editorWith(page, "int pick(int a) {\n  if (a) { return 1; }\n  x();\n  return 2;\n}\nvoid setup() {}\nvoid loop() {}");
    await button(page).click();
    await dialog(page).getByRole("combobox", { name: "Diagram target" }).selectOption({ label: "pick()" });
    await drawn(page, "Activity diagram of pick()");
  });

  test("labels the request with the Tutor language", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("unoTutorLanguage", "en"));
    await editorWith(page);
    const request = page.waitForRequest((candidate) => candidate.url().endsWith("/api/uml/activity"));
    await button(page).click();
    expect((await request).postDataJSON().language).toBe("en");
    await drawn(page, "Activity diagram of setup() and loop()");
  });

  test("saves the diagram as an SVG file", async ({ page }) => {
    await editorWith(page);
    await button(page).click();
    await drawn(page, "Activity diagram of setup() and loop()");
    const download = page.waitForEvent("download");
    await dialog(page).getByRole("button", { name: "Save SVG" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/-activity\.svg$/);
    const content = await readFile((await file.path())!, "utf8");
    expect(content.startsWith("<?xml") || content.startsWith("<svg")).toBe(true);
  });

  test("closes with Escape and returns focus to the button", async ({ page }) => {
    await editorWith(page);
    await button(page).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(button(page)).toBeFocused();
  });
});
