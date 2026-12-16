import { afterEach, describe, expect, it, vi } from "vitest";
import { describeCodeActivityProblem, fetchCodeActivityDiagram } from "@/lib/code-activity-api";
import { writeTutorLanguage } from "@/lib/tutor-language";
import type { CodeActivityProblem } from "@shared/code-activity";

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="900" viewBox="0 0 800 900"><text x="10" y="20" font-size="14">on();</text></svg>';
const image = { svg, width: 800, height: 900, bytes: new TextEncoder().encode(svg).length, rendererRevision: "test" };
const targets = [{ target: { kind: "sketch" as const }, label: "setup() / loop()" }];
const SKETCH = { kind: "sketch" as const };

const reply = (body: unknown, status = 200) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
const stub = (fetchMock: ReturnType<typeof vi.fn>) => vi.stubGlobal("fetch", fetchMock);
const ask = (sketch: Parameters<typeof fetchCodeActivityDiagram>[0] = { code: "void setup() {}" }, signal = new AbortController().signal) =>
  fetchCodeActivityDiagram(sketch, SKETCH, signal);

afterEach(() => {
  vi.unstubAllGlobals();
  writeTutorLanguage("de");
});

describe("fetchCodeActivityDiagram", () => {
  it("posts only the set fields, with the target", async () => {
    const fetchMock = reply({ status: "diagram", target: SKETCH, targets, image });
    stub(fetchMock);
    await ask({ code: "x", headers: [{ name: "a.h", content: "int a();" }], entryFile: "main.ino", board: "uno" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/uml/activity");
    expect(init).toMatchObject({ method: "POST", credentials: "include", headers: { "Content-Type": "application/json" } });
    expect(JSON.parse(init.body)).toEqual({ code: "x", headers: [{ name: "a.h", content: "int a();" }], entryFile: "main.ino", board: "uno", target: SKETCH });
    await ask({ code: "y" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ code: "y", target: SKETCH });
  });

  it("sends the Tutor language only when it is not German", async () => {
    const fetchMock = reply({ status: "diagram", target: SKETCH, targets, image });
    stub(fetchMock);
    writeTutorLanguage("en");
    await ask();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).language).toBe("en");
    writeTutorLanguage("de");
    await ask();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).not.toHaveProperty("language");
  });

  it("returns a checked image", async () => {
    stub(reply({ status: "diagram", target: SKETCH, targets, image }));
    expect(await ask()).toEqual({ kind: "diagram", image, targets });
  });

  it("refuses an image with a script", async () => {
    const bad = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="900" viewBox="0 0 800 900"><script>alert(1)</script></svg>';
    stub(reply({ status: "diagram", target: SKETCH, targets, image: { ...image, svg: bad, bytes: new TextEncoder().encode(bad).length } }));
    expect(await ask()).toEqual({ kind: "error", message: "The server sent an invalid diagram." });
  });

  it("refuses a body that is not the contract", async () => {
    stub(reply({ status: "diagram" }));
    expect(await ask()).toEqual({ kind: "error", message: "The server sent an invalid diagram." });
  });

  it("takes the server's message and wait from an error answer", async () => {
    stub(reply({ error: { code: "RATE_LIMITED", message: "Too many diagram requests. Please try again later.", retryAfterSeconds: 7 } }, 429));
    expect(await ask()).toEqual({ kind: "error", message: "Too many diagram requests. Please try again later.", retryAfterSeconds: 7 });
    stub(reply({ error: { code: "RUNTIME_UNAVAILABLE", message: "The diagram renderer is not installed on this server." } }, 503));
    expect(await ask()).toEqual({ kind: "error", message: "The diagram renderer is not installed on this server." });
  });

  it("uses a generic message for an unreadable error body", async () => {
    stub(vi.fn().mockResolvedValue(new Response("<html>", { status: 502 })));
    expect(await ask()).toEqual({ kind: "error", message: "The diagram could not be drawn." });
  });

  it("returns null when aborted and an error when the server cannot be reached", async () => {
    const controller = new AbortController();
    controller.abort();
    stub(vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")));
    expect(await ask({ code: "x" }, controller.signal)).toBeNull();
    stub(vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await ask()).toEqual({ kind: "error", message: "The server could not be reached." });
  });

  it("words an unsupported answer", async () => {
    stub(reply({ status: "unsupported", target: SKETCH, targets, problem: { reason: "unsupported-statement", detail: "statement", statement: "switch", file: "sketch.ino", line: 9 } }));
    expect(await ask({ code: "x" })).toEqual({ kind: "unsupported", targets, message: "line 9: switch cannot be shown in an activity diagram yet." });
  });
});

describe("describeCodeActivityProblem", () => {
  const at = { file: "main.ino", line: 4 };
  it.each<[CodeActivityProblem, string]>([
    [{ reason: "syntax", ...at }, "line 4: the code has a syntax error. Fix it and draw again."],
    [{ reason: "syntax" }, "The code has a syntax error. Fix it and draw again."],
    [{ reason: "preprocessor", ...at }, "line 4: this preprocessor line cannot be drawn. Only constants such as #define LED 13 and library includes such as #include <Servo.h> are supported."],
    [{ reason: "missing-callbacks" }, "The main file needs exactly one void setup() and one void loop()."],
    [{ reason: "runtime-override", name: "main", ...at }, "line 4: the sketch defines main(), which changes how setup() and loop() run."],
    [{ reason: "callback-reference", ...at }, "line 4: setup or loop is used as a value; the diagram cannot follow that."],
    [{ reason: "unsupported-board" }, "Activity diagrams are available for Arduino UNO, Nano and Mega 2560."],
    [{ reason: "unsupported-statement", detail: "statement", statement: "do-while", ...at }, "line 4: do-while cannot be shown in an activity diagram yet."],
    [{ reason: "unsupported-statement", detail: "return-not-last", ...at }, "line 4: code after this return never runs. Remove it and draw again."],
    [{ reason: "unsupported-statement", detail: "too-long", ...at }, "line 4: this statement is too long for one diagram node."],
    [{ reason: "unsupported-statement", detail: "empty-loop", ...at }, "line 4: a loop without a condition or without a body cannot be shown."],
    [{ reason: "unsupported-statement", detail: "empty-statement", ...at }, "line 4: an empty statement (;) cannot be shown."],
    [{ reason: "unsupported-statement", detail: "unreachable", ...at }, "line 4: this code never runs, because every path before it returns."],
    [{ reason: "nested-return", detail: "in-callback", ...at }, "line 4: a return inside a branch or loop of setup() or loop() cannot be shown yet."],
    [{ reason: "nested-return", detail: "in-loop", ...at }, "line 4: a return inside a loop cannot be shown yet."],
    [{ reason: "too-large" }, "The diagram is too large. Choose a single function or shorten the code."],
    [{ reason: "target-missing" }, "The selected function no longer exists. Choose another one."],
  ])("words %j", (problem, message) => {
    expect(describeCodeActivityProblem(problem, "main.ino")).toBe(message);
  });

  it("names the header when the problem is not in the main file", () => {
    expect(describeCodeActivityProblem({ reason: "syntax", file: "util.h", line: 3 }, "main.ino")).toBe(
      "util.h, line 3: the code has a syntax error. Fix it and draw again.",
    );
  });
});
