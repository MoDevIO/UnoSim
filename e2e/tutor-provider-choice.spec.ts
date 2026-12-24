import { expect, test, type Page } from "@playwright/test";

/** Choosing a Tutor provider: the key goes, the notes name the new provider, requests go to it (ADR 0013). */

const PROVIDERS = [
  { id: "kiconnect", name: "KI:connect.nrw", termsUrl: "https://kiconnect.example/terms" },
  { id: "openrouter", name: "OpenRouter", termsUrl: "https://openrouter.example/terms", broker: true },
];

async function openTutor(page: Page, tutorProviders: readonly object[]) {
  const modelRequests: Record<string, unknown>[] = [];
  await page.addInitScript(() => {
    localStorage.setItem("unoExperimentalWorkspaceLayout", "1");
    localStorage.setItem("unoExperimentalWorkspaceColumns", JSON.stringify({ code: true, simulation: false, tutor: true }));
  });
  await page.route(/\/api\/examples(?:\?.*)?$/, (route) => route.fulfill({ json: { schemaVersion: 1, examples: [] } }));
  await page.route("**/api/config", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), tutorProviders } });
  });
  await page.route("**/api/tutor/models", (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    modelRequests.push(body);
    return route.fulfill({ json: { models: [body.provider ? "vendor/other-model" : "kiconnect-model"] } });
  });
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__));
  const mobileTab = page.getByRole("button", { name: "Tutor", exact: true });
  if (await mobileTab.isVisible()) await mobileTab.click();
  await page.getByTestId("tutor-setup-action").click();
  return modelRequests;
}

const key = (page: Page) => page.getByLabel("API-Key", { exact: true });
const models = (page: Page) => page.locator("#tutor-model option");

/** Opens the model choice from the overview, reads it and returns (LearningQuestions 10.8). */
async function expectModels(page: Page, expected: readonly string[]) {
  await page.getByTestId("tutor-model-row-change").click();
  await expect(models(page)).toHaveText(expected);
  await page.getByTestId("tutor-settings-overview-back").click();
}

test.describe("Tutor provider choice", () => {
  test("switches the provider without taking the key along", async ({ page }) => {
    const modelRequests = await openTutor(page, PROVIDERS);
    await key(page).fill("same-key");
    await expectModels(page, ["Automatisch", "kiconnect-model"]);

    await page.getByTestId("tutor-access-row-change").click();
    await page.getByLabel("Anbieter").selectOption("openrouter");

    await expect(key(page)).toHaveValue("");
    // Without a key there is no model to choose: the settings ask for the new provider's key first.
    await expect(page.getByRole("heading", { name: "Tutor einrichten" })).toBeVisible();
    await expect(page.getByTestId("tutor-model-row")).toHaveCount(0);
    await expect(page.getByTestId("tutor-transparency")).toContainText("OpenRouter gibt ihn an den Betreiber des gewählten Modells weiter.");
    await expect(page.getByRole("link", { name: "Bedingungen von OpenRouter" })).toHaveAttribute("href", "https://openrouter.example/terms");

    await key(page).fill("same-key");
    await expect(page.getByTestId("tutor-access-row")).toContainText("OpenRouter · Key eingegeben");
    await expectModels(page, ["Automatisch", "vendor/other-model"]);
    expect(modelRequests).toEqual([{ credential: "same-key" }, { credential: "same-key", provider: "openrouter" }]);

    await page.reload();
    await page.getByTestId("tutor-setup-action").click();
    await expect(page.getByLabel("Anbieter")).toHaveValue("openrouter");
    await expect(key(page)).toHaveValue("");
  });

  test("shows no provider choice while only KI:connect is offered", async ({ page }) => {
    await openTutor(page, PROVIDERS.slice(0, 1));
    await expect(key(page)).toBeVisible();
    await expect(page.getByLabel("Anbieter")).toHaveCount(0);
    await expect(page.getByTestId("tutor-transparency")).toContainText("KI:connect.nrw");
  });
});
