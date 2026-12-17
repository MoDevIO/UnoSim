import { expect, test, type Page } from "@playwright/test";

// Every resize handle of the workspace follows the pointer for the whole drag, in the default layout and in the
// experimental column layout. The layout library sizes the panels, so only a browser shows the result.

const DRAG_PX = 150;
// A drag moves the handle by whole pixels; a border or rounding may cost one or two.
const TOLERANCE_PX = 3;

type Axis = "x" | "y";

async function openWorkspace(page: Page, experimental: boolean): Promise<void> {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript((value) => {
    globalThis.localStorage.setItem("unoExperimentalWorkspaceLayout", value);
    globalThis.localStorage.setItem("unoSimulationEngine", "browser");
  }, experimental ? "1" : "0");
  await page.goto("/");
  await page.waitForFunction(() => Boolean((globalThis as unknown as Record<string, unknown>).__MONACO_EDITOR__), undefined, { timeout: 15_000 });
}

/** The size of the panel before the handle, along the axis the handle moves on. */
async function panelBefore(page: Page, testId: string, axis: Axis): Promise<number> {
  return page.getByTestId(testId).evaluate((handle, horizontal) => {
    const rect = handle.previousElementSibling?.getBoundingClientRect();
    if (!rect) return -1;
    return horizontal ? rect.width : rect.height;
  }, axis === "x");
}

/** Drags the handle by `delta` pixels in many small steps, the way a hand does. */
async function drag(page: Page, testId: string, axis: Axis, delta: number): Promise<void> {
  const box = await page.getByTestId(testId).boundingBox();
  if (!box) throw new Error(`${testId} has no box`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(axis === "x" ? x + delta : x, axis === "y" ? y + delta : y, { steps: 15 });
  await page.mouse.up();
}

async function expectFollowsPointer(page: Page, testId: string, axis: Axis): Promise<void> {
  await expect(page.getByTestId(testId)).toBeVisible();
  const before = await panelBefore(page, testId, axis);
  await drag(page, testId, axis, -DRAG_PX);
  await expect
    .poll(async () => before - (await panelBefore(page, testId, axis)), { message: `${testId} after a ${DRAG_PX}px drag` })
    .toBeGreaterThanOrEqual(DRAG_PX - TOLERANCE_PX);
  expect(before - (await panelBefore(page, testId, axis))).toBeLessThanOrEqual(DRAG_PX + TOLERANCE_PX);
}

test.describe("workspace resize handles", () => {
  test("default layout: the column and the row handles follow the pointer", async ({ page }) => {
    await openWorkspace(page, false);
    await expectFollowsPointer(page, "horizontal-resizer", "x");
    await expectFollowsPointer(page, "vertical-resizer-output", "y");
    await expectFollowsPointer(page, "vertical-resizer-board", "y");
  });

  test("experimental layout: the column and the row handles follow the pointer", async ({ page }) => {
    await openWorkspace(page, true);
    await page.getByTestId("workspace-toggle-tutor").click();
    await expect(page.getByTestId("workspace-column-tutor")).toBeVisible();

    await expectFollowsPointer(page, "workspace-resizer-code-simulation", "x");
    await expectFollowsPointer(page, "workspace-resizer-simulation-tutor", "x");
    await expectFollowsPointer(page, "experimental-vertical-resizer-output", "y");
    await expectFollowsPointer(page, "vertical-resizer-board", "y");
  });

  test("experimental layout: the dragged column sizes stay when a column is added", async ({ page }) => {
    await openWorkspace(page, true);
    await drag(page, "workspace-resizer-code-simulation", "x", -DRAG_PX);
    const widths = () => page.evaluate(() => {
      const width = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().width ?? 0;
      return { code: width("workspace-column-code"), simulation: width("workspace-column-simulation") };
    });
    await expect.poll(async () => (await widths()).code).toBeLessThan(800 - DRAG_PX + TOLERANCE_PX);
    const dragged = await widths();

    await page.getByTestId("workspace-toggle-tutor").click();
    await expect(page.getByTestId("workspace-column-tutor")).toBeVisible();
    // Code and Simulation share less room now, in the proportion the drag left them.
    await expect
      .poll(async () => { const now = await widths(); return now.code / now.simulation; })
      .toBeCloseTo(dragged.code / dragged.simulation, 1);
  });
});
