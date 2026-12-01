import { describe, expect, it } from "vitest";
import {
  INITIAL_RUN_STATE,
  acceptsRunEvent,
  classifyReport,
  reduceRunState,
  type RunAction,
  type RunState,
} from "../../../../client/src/lib/runtime/run-state";

const run = (...actions: RunAction[]): RunState => actions.reduce(reduceRunState, INITIAL_RUN_STATE);
const reported = (status: "running" | "paused" | "queued" | "stopped", fromBrowser = false): RunAction =>
  ({ type: "reported", status, fromBrowser });

describe("run state (SSOT SimulationRuntime §3b)", () => {
  describe("only confirmed states", () => {
    it("shows queued after a start until the runtime confirms the run", () => {
      expect(run({ type: "start" })).toEqual({ status: "queued", waitingFor: "confirmation", unansweredStops: 0 });
      expect(run({ type: "start" }, reported("running")).status).toBe("running");
    });

    it("keeps running after a pause until the pause is confirmed", () => {
      const pausing = run({ type: "start" }, reported("running"), { type: "pause" });
      expect(pausing).toMatchObject({ status: "running", pendingCommand: "pause" });
      expect(reduceRunState(pausing, reported("paused"))).toEqual({ status: "paused", unansweredStops: 0 });
    });

    it("keeps paused after a resume until the resume is confirmed", () => {
      const resuming = run({ type: "start" }, reported("running"), { type: "pause" }, reported("paused"), { type: "resume" });
      expect(resuming).toMatchObject({ status: "paused", pendingCommand: "resume" });
      expect(reduceRunState(resuming, reported("running"))).toEqual({ status: "running", unansweredStops: 0 });
    });

    it("ignores a pause outside running and a resume outside paused", () => {
      expect(run({ type: "start" }, { type: "pause" })).toEqual(run({ type: "start" }));
      expect(run({ type: "start" }, reported("running"), { type: "resume" })).toEqual(run({ type: "start" }, reported("running")));
    });

    it("ends the run when the runtime reports it stopped", () => {
      expect(run({ type: "start" }, reported("running"), reported("stopped"))).toEqual(INITIAL_RUN_STATE);
    });
  });

  describe("command without an answer", () => {
    it("drops the pending pause and keeps the confirmed state", () => {
      const state = run({ type: "start" }, reported("running"), { type: "pause" }, { type: "commandUnanswered", command: "pause" });
      expect(state).toEqual({ status: "running", unansweredStops: 0 });
    });

    it("leaves a newer command alone", () => {
      const resuming = run({ type: "start" }, reported("running"), { type: "pause" }, reported("paused"), { type: "resume" });
      expect(reduceRunState(resuming, { type: "commandUnanswered", command: "pause" })).toBe(resuming);
    });
  });

  describe("why a start is queued", () => {
    it("tells the connection, a simulation slot and the confirmation apart", () => {
      expect(run({ type: "waitForConnection" })).toMatchObject({ status: "queued", waitingFor: "connection" });
      expect(run({ type: "start" })).toMatchObject({ status: "queued", waitingFor: "confirmation" });
      expect(run({ type: "start" }, reported("queued"))).toMatchObject({ status: "queued", waitingFor: "slot" });
    });

    it("drops the reason once the run is confirmed", () => {
      expect(run({ type: "start" }, reported("queued"), reported("running"))).toEqual({ status: "running", unansweredStops: 0 });
    });
  });

  describe("stop takes effect at once", () => {
    it("is idle without waiting for the runtime", () => {
      expect(run({ type: "start" }, reported("running"), { type: "stop", viaServer: false })).toEqual(INITIAL_RUN_STATE);
    });

    it("drops the server's events and reports of the stopped run until the server answered the stop", () => {
      const stopped = run({ type: "start" }, reported("running"), { type: "stop", viaServer: true });
      expect(stopped).toEqual({ status: "idle", unansweredStops: 1 });
      expect(acceptsRunEvent(stopped)).toBe(false);
      expect(classifyReport(stopped, "running")).toBe("stale");
      expect(reduceRunState(stopped, reported("running"))).toBe(stopped);

      expect(classifyReport(stopped, "stopped")).toBe("stopAnswer");
      const answered = reduceRunState(stopped, reported("stopped"));
      expect(answered).toEqual(INITIAL_RUN_STATE);
      expect(acceptsRunEvent(answered)).toBe(true);
    });

    it("keeps a new start queued while the answer to the earlier stop arrives", () => {
      const restarted = run({ type: "start" }, reported("running"), { type: "stop", viaServer: true }, { type: "start" });
      const answered = reduceRunState(restarted, reported("stopped"));
      expect(answered).toEqual({ status: "queued", waitingFor: "confirmation", unansweredStops: 0 });
      expect(reduceRunState(answered, reported("running")).status).toBe("running");
    });

    it("counts each stop: every stop_simulation gets one stopped", () => {
      const twice = run({ type: "stop", viaServer: true }, { type: "stop", viaServer: true });
      const once = reduceRunState(twice, reported("stopped"));
      expect(acceptsRunEvent(once)).toBe(false);
      expect(acceptsRunEvent(reduceRunState(once, reported("stopped")))).toBe(true);
    });

    it("lets the browser runtime's reports and events through: they carry their run id", () => {
      const switched = run({ type: "stop", viaServer: true }, { type: "start" });
      expect(acceptsRunEvent(switched, true)).toBe(true);
      expect(reduceRunState(switched, reported("running", true))).toEqual({ status: "running", unansweredStops: 1 });
    });

    it("opens the event stream again when the stops stay unanswered", () => {
      const state = run({ type: "stop", viaServer: true }, { type: "stopsUnanswered" });
      expect(acceptsRunEvent(state)).toBe(true);
      expect(reduceRunState(INITIAL_RUN_STATE, { type: "stopsUnanswered" })).toBe(INITIAL_RUN_STATE);
    });
  });

  it("forgets the run and the unanswered stops when the server connection is lost", () => {
    expect(run({ type: "start" }, reported("running"), { type: "stop", viaServer: true }, { type: "connectionLost" })).toEqual(INITIAL_RUN_STATE);
  });

  it("ends a run without a status from the runtime, keeping the count of unanswered stops", () => {
    expect(run({ type: "start" }, { type: "ended" })).toEqual(INITIAL_RUN_STATE);
    expect(run({ type: "stop", viaServer: true }, { type: "start" }, { type: "ended" })).toEqual({ status: "idle", unansweredStops: 1 });
  });
});
