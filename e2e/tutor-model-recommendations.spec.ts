import { expect, test, type Page } from "@playwright/test";

/** A list of several hundred models: start without a choice, or choose from the full list by keyboard (ADR 0014). */

const FILLERS = Array.from({ length: 400 }, (_, index) => `vendor-${index % 40}/model-${index}`);
const MODEL_LIST = {
  models: ["openai/luna", "google/flash", ...FILLERS],
  modelStatus: [
    { model: "openai/luna", role: "approved", health: "healthy", usdPer100Requests: 0.08 },
    { model: "google/flash", role: "fallback", health: "healthy", usdPer100Requests: 0.66 },
    { model: "vendor-7/model-7", role: "other", health: "healthy", usdPer100Requests: 12 },
  ],
  automatic: { model: "openai/luna", substitute: false },
};
const RECOMMENDED = [
  { model: "openai/luna", evidence: "approved", name: "Luna", hint: "fast" },
  { model: "google/flash", evidence: "fallback", hint: "thorough" },
];

async function openSettings(page: Page, models: object) {
  await page.addInitScript(() => {
    localStorage.setItem("unoExperimentalWorkspaceLayout", "1");
    localStorage.setItem("unoExperimentalWorkspaceColumns", JSON.stringify({ code: true, simulation: false, tutor: true }));
  });
  await page.route(/\/api\/examples(?:\?.*)?$/, (route) => route.fulfill({ json: { schemaVersion: 1, examples: [] } }));
  await page.route("**/api/tutor/models", (route) => route.fulfill({ json: models }));
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__));
  const mobileTab = page.getByRole("button", { name: "Tutor", exact: true });
  if (await mobileTab.isVisible()) await mobileTab.click();
  await page.getByTestId("tutor-setup-action").click();
  await page.getByLabel("API-Key", { exact: true }).fill("test-key");
}

const allModels = (page: Page) => page.getByTestId("tutor-all-models");

test.describe("Tutor model recommendations", () => {
  test("leads with Automatic and the recommendations with their costs", async ({ page }) => {
    await openSettings(page, { ...MODEL_LIST, recommended: RECOMMENDED });
    await expect(page.getByTestId("tutor-model-row")).toContainText("Automatisch (Luna)");
    await page.getByText("Datenschutz, Kosten und Bedingungen").click();
    await expect(page.getByTestId("tutor-model-cost-note")).toBeVisible();
    await page.getByTestId("tutor-model-row-change").click();

    const group = page.getByRole("group", { name: "Modell wählen" });
    await expect(group.getByRole("radio")).toHaveCount(3);
    await expect(page.getByRole("radio", { name: "Automatisch (empfohlen)" })).toBeChecked();
    await expect(group).toContainText("nutzt Luna");
    await expect(group).toContainText(/ca\. 0,08\s\$ je 100 Anfragen/);
    await expect(allModels(page)).not.toHaveAttribute("open");
    await expect(page.locator("#tutor-model")).toBeHidden();
  });

  test("chooses a recommendation and a model of the full list by keyboard", async ({ page }) => {
    await openSettings(page, { ...MODEL_LIST, recommended: RECOMMENDED });
    await page.getByTestId("tutor-model-row-change").click();

    const automatic = page.getByRole("radio", { name: "Automatisch (empfohlen)" });
    await expect(automatic).toBeEnabled();
    await automatic.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("radio", { name: "Luna" })).toBeChecked();

    await allModels(page).locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(allModels(page)).toHaveAttribute("open");
    await page.getByTestId("tutor-model-search").fill("model-7");
    await page.locator("#tutor-model").selectOption("vendor-7/model-7");

    const chosen = page.getByRole("radio", { name: "vendor-7/model-7" });
    await expect(chosen).toBeChecked();
    await expect(chosen).toHaveAccessibleDescription(/aus der Liste gewählt.*12,00\s\$/);
    await expect(page.getByTestId("tutor-unchecked-warning")).toHaveCount(1);

    await page.getByTestId("tutor-settings-overview-back").click();
    await expect(page.getByTestId("tutor-model-row")).toContainText("vendor-7/model-7");
    await expect(page.getByTestId("tutor-model-details")).toContainText("nicht für den Tutor geprüft");
  });

  test("opens the full list with the free models first when nothing is recommended", async ({ page }) => {
    await openSettings(page, { models: MODEL_LIST.models, modelStatus: [{ model: "vendor-9/model-9", role: "other", health: "healthy", usdPer100Requests: 0 }], automatic: { model: null, substitute: false }, recommended: [] });

    // Without a checked model the key leads straight to the choice.
    await expect(page.getByRole("heading", { name: "Modell wählen" })).toBeFocused();
    await expect(page.getByTestId("tutor-no-recommendation")).toBeVisible();
    await expect(allModels(page)).toHaveAttribute("open");
    await expect(page.locator("#tutor-model")).toBeVisible();
    const firstGroup = page.locator("#tutor-model optgroup").first();
    await expect(firstGroup).toHaveAttribute("label", "Kostenlose Modelle");
    await expect(firstGroup.locator("option")).toHaveCount(1);
    await page.locator("#tutor-model").selectOption("vendor-9/model-9");
    await expect(page.getByRole("radio", { name: "vendor-9/model-9" })).toBeChecked();
  });
});
