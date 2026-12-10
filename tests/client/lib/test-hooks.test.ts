import { afterEach, describe, expect, it, vi } from "vitest";
import { testHooksEnabled } from "@/lib/test-hooks";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("testHooksEnabled", () => {
  it("is on in the dev build", () => {
    vi.stubEnv("DEV", true);
    expect(testHooksEnabled()).toBe(true);
  });

  it("is off in a production build for a normal browser", () => {
    vi.stubEnv("DEV", false);
    vi.stubGlobal("navigator", { webdriver: false });
    vi.stubGlobal("__PLAYWRIGHT_TEST__", undefined);
    expect(testHooksEnabled()).toBe(false);
  });

  it("is on in a production build under browser automation", () => {
    vi.stubEnv("DEV", false);
    vi.stubGlobal("navigator", { webdriver: true });
    expect(testHooksEnabled()).toBe(true);
  });

  it("is on in a production build when a test sets the switch", () => {
    vi.stubEnv("DEV", false);
    vi.stubGlobal("navigator", { webdriver: false });
    vi.stubGlobal("__PLAYWRIGHT_TEST__", true);
    expect(testHooksEnabled()).toBe(true);
  });
});
