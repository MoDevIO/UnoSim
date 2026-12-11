import { describe, expect, it } from "vitest";
import { API_ERROR_CODES, apiError, apiErrorBodySchema, parseApiError } from "@shared/api-error";

describe("api error envelope", () => {
  it("builds the envelope with and without a wait", () => {
    expect(apiError("NOT_FOUND", "Sketch not found")).toEqual({ error: { code: "NOT_FOUND", message: "Sketch not found" } });
    expect(apiError("RATE_LIMITED", "Slow down", 7)).toEqual({
      error: { code: "RATE_LIMITED", message: "Slow down", retryAfterSeconds: 7 },
    });
  });

  it("registers each code once, including the operation codes", () => {
    expect(new Set(API_ERROR_CODES).size).toBe(API_ERROR_CODES.length);
    for (const code of ["RATE_LIMITED", "SYSTEM_BUSY", "SIMULATION_ALREADY_ACTIVE", "SIMULATION_START_FAILED", "RUNTIME_UNAVAILABLE"]) {
      expect(API_ERROR_CODES).toContain(code);
    }
  });

  it("accepts what the builder produces and rejects other shapes", () => {
    expect(apiErrorBodySchema.safeParse(apiError("SYSTEM_BUSY", "Busy", 5)).success).toBe(true);
    expect(apiErrorBodySchema.safeParse({ error: "Sketch not found" }).success).toBe(false);
    expect(apiErrorBodySchema.safeParse({ message: "Internal Server Error" }).success).toBe(false);
    expect(apiErrorBodySchema.safeParse({ error: { code: "NOT_A_CODE", message: "x" } }).success).toBe(false);
    expect(apiErrorBodySchema.safeParse({ error: { code: "RATE_LIMITED", message: "x", retryAfterSeconds: 0 } }).success).toBe(false);
  });

  it("parses the envelope, also with codes it does not know", () => {
    expect(parseApiError(apiError("RATE_LIMITED", "Slow down", 7))).toEqual({ code: "RATE_LIMITED", message: "Slow down", retryAfterSeconds: 7 });
    expect(parseApiError({ error: { code: "FUTURE_CODE", message: "Later" } })).toEqual({ code: "FUTURE_CODE", message: "Later" });
  });

  it("tolerates a missing message and drops an invalid wait", () => {
    expect(parseApiError({ error: { code: "SOURCE_UNAVAILABLE" } })).toEqual({ code: "SOURCE_UNAVAILABLE", message: "" });
    expect(parseApiError({ error: { code: "RATE_LIMITED", message: "x", retryAfterSeconds: -1 } })).toEqual({ code: "RATE_LIMITED", message: "x" });
    expect(parseApiError({ error: { code: "RATE_LIMITED", message: "x", retryAfterSeconds: "5" } })).toEqual({ code: "RATE_LIMITED", message: "x" });
  });

  it.each([
    ["null", null],
    ["a string", "Bad Gateway"],
    ["an array", []],
    ["a plain error string", { error: "Sketch not found" }],
    ["a bare message", { message: "Internal Server Error" }],
    ["an error without a code", { error: { message: "x" } }],
    ["an empty code", { error: { code: "", message: "x" } }],
  ])("returns undefined for %s", (_name, body) => {
    expect(parseApiError(body)).toBeUndefined();
  });
});
