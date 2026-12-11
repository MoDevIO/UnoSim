import { describe, expect, it, vi } from "vitest";
import { apiErrorCodeForStatus, sendApiError } from "../../../server/http/send-api-error";

function fakeResponse() {
  const json = vi.fn();
  const res = { setHeader: vi.fn(), status: vi.fn(() => ({ json })) };
  return { res, json };
}

describe("sendApiError", () => {
  it("sends the envelope and sets Retry-After to the same seconds", () => {
    const { res, json } = fakeResponse();
    sendApiError(res, 429, "RATE_LIMITED", "Too many requests", 12);
    expect(res.setHeader).toHaveBeenCalledWith("Retry-After", "12");
    expect(res.status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith({ error: { code: "RATE_LIMITED", message: "Too many requests", retryAfterSeconds: 12 } });
  });

  it("sets no Retry-After without a wait", () => {
    const { res, json } = fakeResponse();
    sendApiError(res, 404, "NOT_FOUND", "Sketch not found");
    expect(res.setHeader).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith({ error: { code: "NOT_FOUND", message: "Sketch not found" } });
  });

  it("derives a code from a bare HTTP status", () => {
    expect(apiErrorCodeForStatus(413)).toBe("PAYLOAD_TOO_LARGE");
    expect(apiErrorCodeForStatus(400)).toBe("BAD_REQUEST");
    expect(apiErrorCodeForStatus(422)).toBe("BAD_REQUEST");
    expect(apiErrorCodeForStatus(500)).toBe("INTERNAL");
    expect(apiErrorCodeForStatus(502)).toBe("INTERNAL");
  });
});
