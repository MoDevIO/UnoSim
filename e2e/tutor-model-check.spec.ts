import { expect, test, type Page } from "@playwright/test";

/** Checking a model in the Tutor settings: success, failure and cancel (ADR 0013). */

const MODELS = {
  models: ["approved-model", "other-model"],
  modelStatus: [
    { model: "approved-model", role: "approved", health: "healthy" },
    { model: "other-model", role: "other", health: "healthy" },
  ],
  automatic: { model: "approved-model", substitute: false },
};
const CHECKED_AT = Date.UTC(2026, 11, 23, 12);
const ndjson = (...events: object[]) => ({ contentType: "application/x-ndjson", body: events.map((event) => `${JSON.stringify(event)}\n`).join("") });

async function openSettingsWithModel(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("unoExperimentalWorkspaceLayout", "1");
    localStorage.setItem("unoExperimentalWorkspaceColumns", JSON.stringify({ code: true, simulation: false, tutor: true }));
  });
  await page.route(/\/api\/examples(?:\?.*)?$/, (route) => route.fulfill({ json: { schemaVersion: 1, examples: [] } }));
  await page.route("**/api/tutor/models", (route) => route.fulfill({ json: MODELS }));
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__));
  const mobileTab = page.getByRole("button", { name: "Tutor", exact: true });
  if (await mobileTab.isVisible()) await mobileTab.click();
  await page.getByTestId("tutor-setup-action").click();
  await page.getByLabel("API-Key", { exact: true }).fill("test-key");
  await page.getByTestId("tutor-model-row-change").click();
  await expect(page.locator("#tutor-model option")).toHaveCount(3);
  await page.locator("#tutor-model").selectOption("other-model");
}

test.describe("Tutor model check", () => {
  test("shows a passed check at the model", async ({ page }) => {
    await page.route("**/api/tutor/model-check", (route) => route.fulfill(ndjson(
      { type: "progress", done: 7, total: 7 }, { type: "result", passed: true, checkedAt: CHECKED_AT },
    )));
    await openSettingsWithModel(page);
    await expect(page.locator("#tutor-model-check-note")).toContainText("bis zu 11 Tutor-Anfragen");
    await page.getByTestId("tutor-model-check-start").click();

    await expect(page.getByTestId("tutor-model-check-result")).toContainText("Grundprüfung bestanden am 23.12.2026");
    await expect(page.locator("#tutor-model option:checked")).toHaveText("other-model – Grundprüfung bestanden");
  });

  test("shows a failed check and a check without a result", async ({ page }) => {
    const answers = [
      ndjson({ type: "error", code: "RATE_LIMITED", message: "limit" }),
      ndjson({ type: "result", passed: false, reason: "subject", checkedAt: CHECKED_AT }),
    ];
    await page.route("**/api/tutor/model-check", (route) => route.fulfill(answers.shift()));
    await openSettingsWithModel(page);

    await page.getByTestId("tutor-model-check-start").click();
    await expect(page.getByTestId("tutor-model-check-error")).toContainText("Anfragelimit");
    await expect(page.getByTestId("tutor-model-check-result")).toHaveCount(0);

    await page.getByTestId("tutor-model-check-start").click();
    await expect(page.getByTestId("tutor-model-check-result")).toContainText("bewertet Antworten falsch");
    await expect(page.getByTestId("tutor-model-check-error")).toHaveCount(0);
  });

  test("cancels a running check and ends its request", async ({ page }) => {
    // The request stays open until the page ends it.
    await page.route("**/api/tutor/model-check", () => undefined);
    await openSettingsWithModel(page);
    await page.getByTestId("tutor-model-check-start").click();
    await expect(page.getByTestId("tutor-model-check-progress")).toContainText("other-model");

    const ended = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/api/tutor/model-check"));
    await page.getByTestId("tutor-model-check-cancel").click();
    await ended;

    await expect(page.getByTestId("tutor-model-check-start")).toBeEnabled();
    await expect(page.getByTestId("tutor-model-check-result")).toHaveCount(0);
  });
});
