import { expect, test, type Page } from "@playwright/test";

/** Model status, `Automatic` preview, substitute marker and the repeat with `Automatic` (ADR 0012, P4). */

const QUESTION = "Welche Aufgabe hat `pinMode`?";
const MODELS = {
  models: ["approved-model", "vendor-small", "other-model"],
  modelStatus: [
    { model: "approved-model", role: "approved", health: "cooling-down" },
    { model: "vendor-small", role: "fallback", health: "healthy" },
    { model: "other-model", role: "other", health: "healthy" },
  ],
  automatic: { model: "vendor-small", substitute: true },
};

async function openSettingsWithKey(page: Page) {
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
}

const modelOptions = (page: Page) => page.locator("#tutor-model option").allTextContents();

test.describe("Tutor model status", () => {
  test("shows the Automatic preview and marks substitute and paused models", async ({ page }) => {
    await openSettingsWithKey(page);
    await expect(page.getByTestId("tutor-model-row")).toContainText("Automatisch (vendor-small)");
    await expect(page.getByTestId("tutor-automatic-substitute")).toContainText("Ersatzmodell");
    await page.getByTestId("tutor-model-row-change").click();

    await expect.poll(() => modelOptions(page)).toEqual([
      "Automatisch (vendor-small)", "approved-model – pausiert", "vendor-small – Ersatz", "other-model",
    ]);
  });

  test("repeats a question rejected by a manual model with Automatic and marks the substitute answer", async ({ page }) => {
    const sentModels: (string | undefined)[] = [];
    await page.route("**/api/tutor/question", (route) => {
      const { model } = route.request().postDataJSON() as { model?: string };
      sentModels.push(model);
      if (model) return route.fulfill({ status: 400, json: { error: { code: "MODEL_REQUEST_REJECTED", message: "rejected" } } });
      return route.fulfill({ json: { question: QUESTION, responseStyle: "normal", provider: "kiconnect", model: "vendor-small", modelSubstitute: true } });
    });
    await openSettingsWithKey(page);
    await page.getByTestId("tutor-model-row-change").click();
    await expect.poll(() => modelOptions(page)).toContain("other-model");
    await page.locator("#tutor-model").selectOption("other-model");
    await page.getByTestId("tutor-settings-overview-back").click();
    await expect(page.getByTestId("tutor-model-row")).toContainText("other-model");
    await page.getByTestId("tutor-settings-back").click();

    await page.getByTestId("tutor-start-question").click();
    await expect(page.getByTestId("tutor-error-action")).toHaveText("Modell wählen");
    await page.getByTestId("tutor-error-automatic").click();

    await expect(page.getByTestId("tutor-question")).toContainText("pinMode");
    expect(sentModels).toEqual(["other-model", undefined]);
    await page.getByTestId("tutor-menu").click();
    await page.getByRole("menuitem", { name: /Einstellungen/ }).click();
    await expect(page.getByTestId("tutor-model-in-use"))
      .toHaveText("Letzte Antwort von vendor-small (Ersatzmodell, nicht fachlich geprüft) (von „Automatisch“ gewählt)");
    await page.getByTestId("tutor-model-row-change").click();
    await expect(page.locator("#tutor-model")).toHaveValue("auto");
  });

  test("shows the provider's limit at the model and switches to Automatic there", async ({ page }) => {
    await page.route("**/api/tutor/question", (route) => route.fulfill({ status: 429, json: { error: { code: "PROVIDER_RATE_LIMITED", message: "limit" } } }));
    await openSettingsWithKey(page);
    await page.getByTestId("tutor-model-row-change").click();
    await page.locator("#tutor-model").selectOption("other-model");
    await page.getByTestId("tutor-settings-overview-back").click();
    await page.getByTestId("tutor-settings-back").click();
    await page.getByTestId("tutor-start-question").click();
    await expect(page.getByTestId("tutor-error")).toContainText("Der Anbieter nimmt gerade keine weiteren Anfragen an");

    await page.getByTestId("tutor-menu").click();
    await page.getByRole("menuitem", { name: /Einstellungen/ }).click();
    await expect(page.getByTestId("tutor-model-row").getByRole("alert")).toContainText("ausgelastet");
    await page.getByRole("button", { name: "Automatisch verwenden" }).click();

    await expect(page.getByTestId("tutor-model-row")).toContainText("Automatisch (vendor-small)");
    await expect(page.getByTestId("tutor-api-key-view").getByRole("alert")).toHaveCount(0);
  });
});
