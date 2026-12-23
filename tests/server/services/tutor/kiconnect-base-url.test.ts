import { afterEach, expect, it, vi } from "vitest";
import { config } from "../../../../server/config";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";

const configured = config.tutor.baseUrl;

afterEach(() => {
  vi.unstubAllGlobals();
  config.tutor.baseUrl = configured;
});

it("sends the key to the address configured now, not to the one known when the module loaded", async () => {
  const fetchMock = vi.fn(async (_url: string) => Response.json({ data: [{ id: "model" }] }));
  vi.stubGlobal("fetch", fetchMock);
  config.tutor.baseUrl = "http://127.0.0.1:9";
  await new KiconnectProvider().listModels("test-key");
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["http://127.0.0.1:9/models"]);
});
