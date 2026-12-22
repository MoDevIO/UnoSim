import { describe, expect, it, vi } from "vitest";
import type { TutorDialogTurn } from "@shared/tutor";
import { buildAssignmentGuidance, keepsAssignmentQuestion, namesAssignmentSite, revealsDiagramError, TUTOR_ASSIGNMENT_GUIDANCE_TEXT } from "../../../../server/services/tutor/assignment-prompt";
import { fillFallback } from "../../../../server/services/tutor/curriculum/aspect-schema";
import { createTutorProgressionState } from "../../../../server/services/tutor/curriculum/progression-state";
import { hasUnanchoredReference } from "../../../../server/services/tutor/question-concreteness";
import type { TutorPlanningContentContext } from "../../../../server/services/tutor/tutor-planning";
import { aspectFixtures, fixtureText, SITE_COMPLEXITY, TEMPERATURE_CONTROLLER } from "./support/aspect-fixtures";
import { createAspectSessionState } from "../../../../server/services/tutor/curriculum/competence-state";
import { curriculumTopicSchema, validateCurriculumTopic } from "../../../../server/services/tutor/curriculum/curriculum-schema";
import { parse as parseYaml } from "yaml";
import { CurriculumTutorAdapter } from "../../../../server/services/tutor/curriculum-tutor-adapter";
import { TutorService } from "../../../../server/services/tutor/tutor-service";
import { composeTutorSketchText } from "../../../../server/services/tutor/sketch-text";
import { setFocus } from "../../../../server/services/tutor/curriculum/aspect-planner";
import { runTutorQualityScenario } from "./support/tutor-quality-scenario-runner";

const revision = "4".repeat(40);
/** A difficulty that starts a new aspect on level 2 (explain), the level these scenarios walk up from. */
const EXPLAIN = 40;
const catalogTopic = validateCurriculumTopic(curriculumTopicSchema.parse(parseYaml(fixtureText("tutor-quality/TQ-REG-003-variables-and-serial.yaml"))));

function courseContent(withAspects = true, aspectIds?: readonly string[]): TutorPlanningContentContext & { progressionState: NonNullable<TutorPlanningContentContext["progressionState"]> } {
  return {
    revision,
    tutor: {
      status: "valid", manifest: { schemaVersion: 1, topics: [], strategies: [] }, topics: [catalogTopic], strategies: [],
      ...(withAspects ? { aspects: aspectFixtures(aspectIds) } : {}),
    },
    progressionState: createTutorProgressionState(revision),
  };
}

const NAMED = "Was geschieht in `loop()` mit den Anweisungen nach dem `if`, wenn `raw` den Wert 0 hat?";
const UNNAMED = "Was geschieht nach der ersten Verzweigung, wenn die Bedingung erfüllt ist?";

function initial(content: TutorPlanningContentContext, question: string, aspectPlanning = true) {
  return runTutorQualityScenario({ id: "aspect/initial", code: TEMPERATURE_CONTROLLER, action: { kind: "initial" }, provider: { kind: "result", result: { question } }, courseContent: content, aspectPlanning, difficulty: EXPLAIN });
}

function answer(content: TutorPlanningContentContext, question: string, rating: number, next: string, history: readonly TutorDialogTurn[] = []) {
  return runTutorQualityScenario({
    id: "aspect/dialog", code: TEMPERATURE_CONTROLLER, courseContent: content, aspectPlanning: true, difficulty: EXPLAIN,
    action: { kind: "dialog", question, answer: "Eine Antwort mit Bezug auf loop() und raw.", history },
    provider: { kind: "result", result: { question: next, feedback: "Rückmeldung.", answerRating: rating } },
  });
}

describe("aspect flow in the Tutor service", () => {
  it("names the site of an assignment by an identifier or by its code", () => {
    const site = { code: "(temperature < TEMP_MIN)", names: ["temperature", "TEMP_MIN"] };
    expect(namesAssignmentSite("Was passiert, wenn temperature kleiner ist?", site)).toBe(true);
    expect(namesAssignmentSite("Betrachte `( temperature<TEMP_MIN )`: was folgt?", { code: site.code, names: [] })).toBe(true);
    expect(namesAssignmentSite("Was passiert bei der Temperatur?", site)).toBe(false);
    expect(namesAssignmentSite("Was ist x?", { code: "x", names: [] })).toBe(false);
  });

  describe("beside a diagram with a built-in error (review8)", () => {
    /** The sketch of review8: one `if` chain in loop() whose first comparison the error diagram reverses. */
    const TRAFFIC_LIGHT = "const int SENSOR_PIN = A0;\nconst int LED_ROT = 9;\nconst int LED_GRUEN = 11;\nvoid setup() { pinMode(LED_ROT, OUTPUT); pinMode(LED_GRUEN, OUTPUT); }\nvoid loop() {\n  int wert = analogRead(SENSOR_PIN);\n  if (wert > 700) {\n    digitalWrite(LED_GRUEN, HIGH);\n  } else if (wert > 300) {\n    digitalWrite(LED_ROT, LOW);\n  } else {\n    digitalWrite(LED_ROT, HIGH);\n  }\n  delay(500);\n}\n";
    const LEAKING = "Vergleiche im gezeigten Aktivitätsdiagramm die erste Entscheidung in `loop()` zur geprüften Variable `wert` mit dem Sketch: Welche Stelle des Diagramms weicht vom Code ab, und wie würde sich der Sketch für LED- und Serial-Ausgabe verhalten, wenn der Diagrammablauf statt des Codes ausgeführt würde?";
    const CLEAN = "Vergleiche das gezeigte Aktivitätsdiagramm zur Prüfung von `wert` in `loop()` mit dem Code: Wo weicht es ab, und wie würde sich der Sketch verhalten, wenn er so abliefe wie im Diagramm?";

    it("finds a question that names the place, the kind of the error or a condition", () => {
      expect(revealsDiagramError(LEAKING)).toBe(true);
      expect.soft(revealsDiagramError("Welcher Fehler steckt in der oberen Raute zu `wert`?")).toBe(true);
      expect.soft(revealsDiagramError("Was ist an der zweiten geprüften Bedingung zu `wert` falsch?")).toBe(true);
      expect.soft(revealsDiagramError("Welche Zweige sind im Diagramm zu `wert` vertauscht?")).toBe(true);
      expect.soft(revealsDiagramError("Welcher Operator im Diagramm zu `wert` stimmt nicht?")).toBe(true);
      expect.soft(revealsDiagramError("Stimmt im Diagramm `wert < 700` mit dem Code überein?")).toBe(true);
      expect.soft(revealsDiagramError("Stimmt im Diagramm wert>=700 mit dem Code überein?")).toBe(true);
      expect(revealsDiagramError(CLEAN)).toBe(false);
      expect(revealsDiagramError("Unter welcher Bedingung leuchtet die LED, und wo weicht das Diagramm zu `wert` vom Code ab?")).toBe(false);
    });

    it("keeps the fallback questions of the error assignments free of such hints", () => {
      for (const assignment of aspectFixtures(["diagrams"]).flatMap(({ assignments }) => assignments).filter(({ graphic }) => graphic === "activity-error")) {
        expect(revealsDiagramError(fillFallback(assignment.fallback, { code: "(wert > 700)", function: "loop", name: "wert" })), assignment.id).toBe(false);
      }
    });

    it("applies the rule only to an error diagram", () => {
      const site = { function: "loop", line: 7, endLine: 13, code: "(wert > 700)", names: ["wert"] };
      expect(keepsAssignmentQuestion(LEAKING, { site, graphic: "activity-error" })).toBe(false);
      expect(keepsAssignmentQuestion(CLEAN, { site, graphic: "activity-error" })).toBe(true);
      expect(keepsAssignmentQuestion("Welcher Knoten gehört zur ersten Entscheidung `wert > 700`?", { site, graphic: "activity" })).toBe(true);
      expect(keepsAssignmentQuestion("Wo weicht das Diagramm ab?", { site, graphic: "activity-error" })).toBe(false);
    });

    it("delivers the fallback instead of the model's question that gives the error away, and keeps a clean one", async () => {
      const deliver = async (question: string) => {
        const context = { ...courseContent(true, ["branching", "diagrams"]), diagrams: true };
        context.progressionState.aspects = createAspectSessionState();
        setFocus(context.progressionState.aspects, "diagrams");
        const trace = await runTutorQualityScenario({ id: "aspect/error-diagram", code: TRAFFIC_LIGHT, action: { kind: "initial" }, provider: { kind: "result", result: { question } }, courseContent: context, aspectPlanning: true, difficulty: 100 });
        expect(trace.error).toBeUndefined();
        expect(trace.providerRequests[0]?.userPrompt).toContain("die erste Entscheidung");
        return trace.result;
      };
      const leaked = await deliver(LEAKING);
      expect(leaked?.questionId).toBe("diagrams-find-error");
      expect(leaked?.question).toContain("enthält genau einen Fehler");
      expect(revealsDiagramError(leaked?.question ?? "")).toBe(false);
      expect((await deliver(CLEAN))?.question).toBe(CLEAN);
    });
  });

  it("stays off without the switch and without aspect files: the Topic catalog plans", async () => {
    for (const trace of [await initial(courseContent(), NAMED, false), await initial(courseContent(false), NAMED, true)]) {
      expect(trace.error).toBeUndefined();
      expect(trace.providerRequests[0]?.userPrompt).not.toContain("Frageauftrag der Anwendung");
      expect(trace.providerRequests[0]?.userPrompt).toContain("variables-and-serial");
      expect(trace.stateAfter?.aspects).toBeUndefined();
    }
  });

  it("gives the model the assignment and keeps its question when it names the site", async () => {
    const content = courseContent();
    const trace = await initial(content, NAMED);
    const prompt = trace.providerRequests[0]?.userPrompt ?? "";

    expect(trace.error).toBeUndefined();
    expect(prompt).toContain("Frageauftrag der Anwendung");
    expect(prompt).toContain("Aspekt „Verzweigungen“, Stufe 2 von 4 (Erklären)");
    expect(prompt).toContain("`(raw == 0)`");
    expect(trace.result).toMatchObject({ question: NAMED, topicId: "aspect-branching", conceptId: "branching-level-2", indicatorId: "level-2", questionKind: "concept" });
    expect(content.progressionState.aspects?.open).toMatchObject({ aspectId: "branching", level: 2 });
    // The fallback wording is no prompt data: the model words the question itself.
    expect(prompt).not.toContain(content.progressionState.aspects?.open?.fallback ?? "?");
  });

  it("puts the fallback question in when the model's question does not name the site", async () => {
    const content = courseContent();
    const trace = await initial(content, UNNAMED);
    const fallback = content.progressionState.aspects?.open?.fallback;

    expect(trace.result?.question).toBe(fallback);
    expect(fallback).toContain("`(raw == 0)`");
    expect(hasUnanchoredReference(fallback ?? "", TEMPERATURE_CONTROLLER)).toBe(false);
  });

  it("carries the follow-up assignment per rating and takes the one of the given rating", async () => {
    const content = courseContent();
    const first = await initial(content, NAMED);
    const next = "Welcher Zweig läuft in `loop()`, wenn `temperature` genau `TEMP_MIN` ist, und warum?";
    const trace = await answer(content, first.result?.question ?? "", 5, next);
    const prompt = trace.providerRequests[0]?.userPrompt ?? "";

    expect(trace.error).toBeUndefined();
    expect(prompt).toContain("Frageauftrag der Anwendung für die Folgefrage");
    expect(prompt).toMatch(/- Bei answerRating 4 oder 5: Aspekt „Verzweigungen“, Stufe 3 von 4 \(Vorhersagen\)/);
    expect(prompt).toMatch(/- Bei answerRating 3: Aspekt „Verzweigungen“, Stufe 2 von 4 \(Erklären\)/);
    expect(prompt).toContain("Bei answerRating 1 oder 2 bleibt die aktuelle Frage offen");
    expect(trace.result).toMatchObject({ question: next, topicId: "aspect-branching", conceptId: "branching-level-3", questionKind: "prediction" });
    expect(content.progressionState.aspects?.competence.branching).toMatchObject({ level: 2, ratings: [5] });
  });

  it("does not change the session when it previews the follow-ups and the request fails", async () => {
    const content = courseContent();
    const first = await initial(content, NAMED);
    const before = JSON.stringify(content.progressionState);
    const failed = await runTutorQualityScenario({
      id: "aspect/failure", code: TEMPERATURE_CONTROLLER, courseContent: content, aspectPlanning: true,
      action: { kind: "dialog", question: first.result?.question ?? "", answer: "Eine Antwort." },
      provider: { kind: "error", error: new Error("provider down") },
    });
    expect(failed.error).toBeDefined();
    expect(JSON.stringify(content.progressionState)).toBe(before);
  });

  it("keeps the question after a weak answer and moves on after the second", async () => {
    const content = courseContent();
    const first = await initial(content, NAMED);
    const question = first.result?.question ?? "";
    const retained = await answer(content, question, 2, "Schau noch einmal auf `raw`: was geschieht nach dem `return`?");

    expect(retained.result?.questionId).toBe(first.result?.questionId);
    expect(content.progressionState.aspects?.open?.weakAttempts).toBe(1);
    const moved = await answer(content, retained.result?.question ?? "", 1, "Welche Größe vergleicht `(temperature < TEMP_MIN)` womit?");
    expect(moved.result).toMatchObject({ topicId: "aspect-branching", conceptId: "branching-level-1" });
  });

  it("delivers only questions that name a sketch element over a whole session, then hands over", async () => {
    const content = courseContent();
    let trace = await initial(content, NAMED);
    const history: TutorDialogTurn[] = [];
    const topics = new Set<string>();
    for (let turn = 0; turn < 16 && trace.result?.topicId?.startsWith("aspect-"); turn++) {
      const question = trace.result.question;
      expect(hasUnanchoredReference(question, TEMPERATURE_CONTROLLER), question).toBe(false);
      expect(question, question).toMatch(/`[^`]+`/);
      topics.add(trace.result.topicId ?? "");
      // The model ignores every assignment here, so each delivered question is the application's fallback.
      trace = await answer(content, question, 5, UNNAMED, history.slice(-8));
      expect(trace.error).toBeUndefined();
      history.push({ question, answer: "Antwort", answerRating: 5, responseStyle: "normal" });
    }
    expect([...topics].sort()).toEqual(["aspect-branching", "aspect-variables"]);
    expect(trace.result?.topicId).toBeUndefined();
    expect(trace.result?.progressionBlockedReason).toBe("content-exhausted");
  });

  describe("after the teacher's focus (F6)", () => {
    const focus = [{ id: "relais", title: "Die Relais", objective: "Die Relais einordnen.", questions: [{ kind: "concept" as const, text: "Welche Aufgabe hat `heaterRelay` in `loop()`?" }] }];
    const withFocus = (afterFocus?: "free" | "topics") => ({
      ...courseContent(),
      exampleId: "temperaturregler",
      exampleTutorAnnotation: { schemaVersion: 2 as const, focus, ...(afterFocus ? { afterFocus } : {}) },
    });

    it("asks the focus question first and the aspects after it", async () => {
      const content = withFocus();
      const first = await initial(content, NAMED);
      expect(first.result).toMatchObject({ question: focus[0]!.questions[0]!.text });
      expect(first.result?.topicId).not.toMatch(/^aspect-/);

      const second = await answer(content, first.result?.question ?? "", 5, NAMED);
      expect(second.result).toMatchObject({ question: NAMED, topicId: "aspect-branching", conceptId: "branching-level-2" });
    });

    it("stays with the free Tutor when the teacher set afterFocus to free", async () => {
      const content = withFocus("free");
      const first = await initial(content, NAMED);
      const second = await answer(content, first.result?.question ?? "", 5, NAMED);
      expect(second.result?.topicId ?? "").not.toMatch(/^aspect-/);
      expect(content.progressionState.aspects).toBeUndefined();
    });
  });

  it("starts the first aspect on the level the request's difficulty asks for", async () => {
    const levelAt = async (difficulty: number) => {
      const plan = await new CurriculumTutorAdapter().planInitial({ code: TEMPERATURE_CONTROLLER, history: [], difficulty, courseContent: courseContent() });
      if (!plan || "kind" in plan) throw new Error("plan expected");
      return [plan.topicId, plan.assignment?.level, plan.questionKind];
    };
    expect(await levelAt(1)).toEqual(["aspect-branching", 1, "recall"]);
    expect(await levelAt(100)).toEqual(["aspect-branching", 3, "prediction"]);
  });

  it("names the site for the diagram only when the assignment asks for one", async () => {
    const adapter = new CurriculumTutorAdapter();
    const content = { ...courseContent(), diagrams: true };
    const plan = await adapter.planInitial({ code: TEMPERATURE_CONTROLLER, history: [], difficulty: EXPLAIN, courseContent: content });
    if (!plan || "kind" in plan) throw new Error("plan expected");
    // The first question explains a branch: its diagram would show the answer.
    expect(adapter.questionGraphic({ code: TEMPERATURE_CONTROLLER, currentQuestion: plan.question, courseContent: content })).toBeUndefined();
    const next = await adapter.planFollowup({ code: TEMPERATURE_CONTROLLER, history: [], currentQuestion: plan.question, rating: 5, difficulty: EXPLAIN, courseContent: content });
    if (!next || "kind" in next) throw new Error("follow-up expected");
    expect(next.assignment?.graphic).toBeDefined();
    expect(adapter.questionGraphic({ code: TEMPERATURE_CONTROLLER, currentQuestion: next.question, courseContent: content })).toEqual({ kind: next.assignment?.graphic, siteCode: next.assignment?.site.code });
    expect(adapter.questionGraphic({ code: TEMPERATURE_CONTROLLER, currentQuestion: "Was ist ein Pin?", courseContent: content })).toBeUndefined();
  });

  it("promises no graphic to a request that cannot show one", async () => {
    const adapter = new CurriculumTutorAdapter();
    const content = courseContent();
    const plan = await adapter.planInitial({ code: TEMPERATURE_CONTROLLER, history: [], difficulty: 30, courseContent: content });
    if (!plan || "kind" in plan) throw new Error("plan expected");
    const next = await adapter.planFollowup({ code: TEMPERATURE_CONTROLLER, history: [], currentQuestion: plan.question, rating: 5, difficulty: 30, courseContent: content });
    if (!next || "kind" in next) throw new Error("follow-up expected");
    expect(next.assignment?.graphic).toBeUndefined();
    expect(adapter.questionGraphic({ code: TEMPERATURE_CONTROLLER, currentQuestion: next.question, courseContent: content })).toBeUndefined();
    expect(buildAssignmentGuidance(next.assignment)).not.toContain(TUTOR_ASSIGNMENT_GUIDANCE_TEXT.graphic);
  });

  it("offers the sketch's aspects for the learner to choose and names the chosen one", async () => {
    const adapter = new CurriculumTutorAdapter();
    const content = courseContent();
    const plan = await adapter.planInitial({ code: TEMPERATURE_CONTROLLER, history: [], difficulty: EXPLAIN, courseContent: content });
    if (!plan || "kind" in plan) throw new Error("plan expected");
    expect(plan.aspectChoices?.map(({ id, state }) => `${id}:${state}`)).toEqual(["branching:open", "variables:open"]);
    expect(plan.aspectFocus).toBeUndefined();
    const aspects = content.progressionState.aspects;
    if (!aspects) throw new Error("aspect state expected");
    setFocus(aspects, "variables");
    const next = await adapter.planFollowup({ code: TEMPERATURE_CONTROLLER, history: [], currentQuestion: plan.question, rating: 5, difficulty: EXPLAIN, courseContent: content });
    if (!next || "kind" in next) throw new Error("follow-up expected");
    expect([next.topicId, next.aspectFocus]).toEqual(["aspect-variables", "variables"]);
  });

  it("asks the aspects a teacher listed for the Example first", async () => {
    const adapter = new CurriculumTutorAdapter();
    const content = { ...courseContent(), exampleId: "temperaturregler", exampleTutorAnnotation: { schemaVersion: 2 as const, aspects: ["variables"] } };
    const plan = await adapter.planInitial({ code: TEMPERATURE_CONTROLLER, history: [], difficulty: EXPLAIN, courseContent: content });
    if (!plan || "kind" in plan) throw new Error("plan expected");
    expect(plan.topicId).toBe("aspect-variables");
  });

  it("asks to find the error in a diagram only when the request can show one", async () => {
    const adapter = new CurriculumTutorAdapter();
    const followUp = async (diagrams: boolean) => {
      const content = { ...courseContent(), ...(diagrams ? { diagrams: true } : {}) };
      const plan = await adapter.planInitial({ code: TEMPERATURE_CONTROLLER, history: [], difficulty: EXPLAIN, courseContent: content });
      if (!plan || "kind" in plan) throw new Error("plan expected");
      const next = await adapter.planFollowup({ code: TEMPERATURE_CONTROLLER, history: [], currentQuestion: plan.question, rating: 5, difficulty: EXPLAIN, courseContent: content });
      if (!next || "kind" in next) throw new Error("follow-up expected");
      return { next, graphic: adapter.questionGraphic({ code: TEMPERATURE_CONTROLLER, currentQuestion: next.question, courseContent: content }) };
    };
    const shown = await followUp(true);
    expect(shown.next.questionId).toBe("branching-find-diagram-error");
    expect(shown.next.assignment?.graphicNote).toContain("im Diagramm steht `temperature > TEMP_MIN`");
    expect(shown.next.question).not.toContain("TEMP_MIN");
    expect(shown.graphic?.kind).toBe("activity-error");
    expect(buildAssignmentGuidance(shown.next.assignment).join(" ")).toContain("Eingebauter Fehler, nur für deine Bewertung: Im Code lautet die Bedingung");
    // Beside a graphic the question asks for no label that is only read off it (review6).
    expect(buildAssignmentGuidance(shown.next.assignment)).toContain(TUTOR_ASSIGNMENT_GUIDANCE_TEXT.graphic);
    const hidden = await followUp(false);
    expect([hidden.next.questionId, hidden.next.assignment?.graphicNote]).toEqual(["branching-predict-value", undefined]);
    expect(buildAssignmentGuidance(hidden.next.assignment)).not.toContain(TUTOR_ASSIGNMENT_GUIDANCE_TEXT.graphic);
  });

  describe("with the aspects for functions, the program flow and diagrams", () => {
    const WITH_FUNCTION = `${TEMPERATURE_CONTROLLER}\nint clamp(int value, int limit) {\n  if (value > limit) {\n    return limit;\n  }\n  return value;\n}\nvoid report() { Serial.println(clamp(7, 5)); }\n`;
    const content = (ids: readonly string[], diagrams = true) => {
      return { ...courseContent(true, ids), ...(diagrams ? { diagrams: true } : {}) };
    };
    const start = async (code: string, context: ReturnType<typeof content>) => {
      const plan = await new CurriculumTutorAdapter().planInitial({ code, history: [], difficulty: EXPLAIN, courseContent: context });
      if (!plan || "kind" in plan) throw new Error("plan expected");
      return plan;
    };

    it("asks about a function of the sketch by its name, and about setup() and loop() as learners write them", async () => {
      const functions = await start(WITH_FUNCTION, content(["functions"]));
      expect(functions.topicId).toBe("aspect-functions");
      expect(functions.question).toMatch(/`(clamp|report)`/);
      const flow = await start(TEMPERATURE_CONTROLLER, content(["program-flow"]));
      expect(flow.topicId).toBe("aspect-program-flow");
      expect(flow.question).toMatch(/`(setup|loop)\(\)`/);
      expect(hasUnanchoredReference(flow.question)).toBe(false);
    });

    it("draws the diagram of a simple statement at difficulty 0 and of a complex one at difficulty 100", async () => {
      const diagramAt = async (difficulty: number) => {
        const context = content(["branching", "diagrams"]);
        context.progressionState.aspects = createAspectSessionState();
        setFocus(context.progressionState.aspects, "diagrams");
        const plan = await new CurriculumTutorAdapter().planInitial({ code: SITE_COMPLEXITY, history: [], difficulty, courseContent: context });
        if (!plan || "kind" in plan) throw new Error("plan expected");
        return [plan.topicId, plan.assignment?.level, plan.assignment?.site.function];
      };
      expect(await diagramAt(0)).toEqual(["aspect-diagrams", 1, "meldeBereitschaft"]);
      expect(await diagramAt(100)).toEqual(["aspect-diagrams", 3, "bewerteMesswert"]);
    });

    it("offers the diagram aspect only where a diagram can be shown, and plans it only on request", async () => {
      const offered = await start(TEMPERATURE_CONTROLLER, content(["branching", "diagrams"]));
      expect(offered.aspectChoices?.map(({ id }) => id)).toEqual(["branching", "diagrams"]);
      expect(offered.topicId).toBe("aspect-branching");
      const hidden = await start(TEMPERATURE_CONTROLLER, content(["branching", "diagrams"], false));
      expect(hidden.aspectChoices?.map(({ id }) => id)).toEqual(["branching"]);
      // Without another aspect the diagram aspect still waits for the learner's choice.
      const alone = await new CurriculumTutorAdapter().planInitial({ code: TEMPERATURE_CONTROLLER, history: [], difficulty: EXPLAIN, courseContent: content(["diagrams"]) });
      expect(alone).toMatchObject({ kind: "blocked", progressionBlockedReason: "content-exhausted" });
    });

    it("offers the aspects with a turn it did not plan, without changing the session, and none when switched off", async () => {
      const adapter = new CurriculumTutorAdapter();
      const context = content(["diagrams"]);
      const before = structuredClone(context.progressionState);
      // The diagram aspect alone is never planned unasked; the choice is what lets the learner ask for it.
      expect(adapter.aspectChoices({ code: TEMPERATURE_CONTROLLER, courseContent: context })?.aspectChoices?.map(({ id }) => id)).toEqual(["diagrams"]);
      expect(context.progressionState).toEqual(before);
      expect(adapter.aspectChoices({ code: "void setup() {}\nvoid loop() {}", courseContent: context })).toEqual({ aspectChoices: [] });
      expect(adapter.aspectChoices({ code: TEMPERATURE_CONTROLLER, courseContent: { ...context, aspectPlanning: false } })).toBeUndefined();
      expect(adapter.aspectChoices({ code: TEMPERATURE_CONTROLLER, courseContent: courseContent(false) })).toBeUndefined();
    });

    it("offers the start aspects before the first question, asking no provider and leaving the session as it is", async () => {
      const provider = { generateQuestion: vi.fn(), generateDialogResponse: vi.fn(), listModels: vi.fn() };
      const available = vi.fn().mockResolvedValue(true);
      const service = new TutorService(provider as never, new CurriculumTutorAdapter(), { renderer: { available } as never });
      const context = content(["branching", "diagrams"], false);
      const before = structuredClone(context.progressionState);
      const ids = (offered: { aspectChoices?: readonly { id: string }[] }) => offered.aspectChoices?.map(({ id }) => id);

      // The diagram aspect needs a request that can show the diagram the application builds.
      expect(ids(await service.startAspects({ code: TEMPERATURE_CONTROLLER, courseContent: context }))).toEqual(["branching"]);
      expect(ids(await service.startAspects({ code: TEMPERATURE_CONTROLLER, courseContent: context, graphicsProfile: "uml1-classic-v1" }))).toEqual(["branching", "diagrams"]);
      expect(context.progressionState).toEqual(before);
      expect(Object.values(provider).every((call) => call.mock.calls.length === 0)).toBe(true);
      expect(await service.startAspects({ code: TEMPERATURE_CONTROLLER, courseContent: { ...context, aspectPlanning: false } })).toEqual({});
    });

    it("offers the diagram aspect for a sketch that includes its own header, as a real request sends it", async () => {
      const service = new TutorService({ generateQuestion: vi.fn(), generateDialogResponse: vi.fn(), listModels: vi.fn() } as never, new CurriculumTutorAdapter(), { renderer: { available: vi.fn().mockResolvedValue(true) } as never });
      const ids = (offered: { aspectChoices?: readonly { id: string }[] }) => offered.aspectChoices?.map(({ id }) => id);
      const code = `#include "spare.h"\n${TEMPERATURE_CONTROLLER}`;
      const source = { entryFile: "sketch.ino", headers: [{ name: "spare.h", content: "#pragma once\nconst int SPARE_PIN = 4;\n" }] };
      const request = { code, source, courseContent: content(["branching", "diagrams"], false), graphicsProfile: "uml1-classic-v1" as const };
      expect(ids(await service.startAspects(request))).toEqual(["branching", "diagrams"]);
      // An include whose header the request does not carry still keeps the diagram away.
      expect(ids(await service.startAspects({ ...request, source: { entryFile: "sketch.ino" } }))).toEqual(["branching"]);
    });

    it("asks to find the error in the diagram of a sketch that includes its own header", async () => {
      const adapter = new CurriculumTutorAdapter();
      const code = composeTutorSketchText(`#include "spare.h"\n${TEMPERATURE_CONTROLLER}`, [{ name: "spare.h", content: "#pragma once\nconst int SPARE_PIN = 4;\n" }]);
      const context = { ...courseContent(), diagrams: true };
      const plan = await adapter.planInitial({ code, history: [], difficulty: EXPLAIN, courseContent: context });
      if (!plan || "kind" in plan) throw new Error("plan expected");
      const next = await adapter.planFollowup({ code, history: [], currentQuestion: plan.question, rating: 5, difficulty: EXPLAIN, courseContent: context });
      if (!next || "kind" in next) throw new Error("follow-up expected");
      expect(next.questionId).toBe("branching-find-diagram-error");
      expect(next.assignment?.graphicNote).toContain("im Diagramm steht `temperature > TEMP_MIN`");
    });

    it("delivers the aspects with a question the free Tutor asks after the aspects ran out", async () => {
      const trace = await runTutorQualityScenario({ id: "aspect/free-offer", code: TEMPERATURE_CONTROLLER, action: { kind: "initial" }, provider: { kind: "result", result: { question: NAMED } }, courseContent: content(["diagrams"]), aspectPlanning: true });
      expect(trace.result?.topicId?.startsWith("aspect-")).not.toBe(true);
      expect(trace.result?.aspectChoices?.map(({ id }) => id)).toEqual(["diagrams"]);
    });

    it("asks every question of a chosen diagram aspect with a diagram of a statement that can be drawn", async () => {
      const adapter = new CurriculumTutorAdapter();
      const context = content(["branching", "diagrams"]);
      const first = await start(TEMPERATURE_CONTROLLER, context);
      const aspects = context.progressionState.aspects;
      if (!aspects) throw new Error("aspect state expected");
      setFocus(aspects, "diagrams");
      let question = first.question;
      const seen: string[] = [];
      for (let turn = 0; turn < 4; turn++) {
        const next = await adapter.planFollowup({ code: TEMPERATURE_CONTROLLER, history: [], currentQuestion: question, rating: 5, difficulty: EXPLAIN, courseContent: context });
        if (!next || "kind" in next || next.topicId !== "aspect-diagrams") break;
        expect(adapter.questionGraphic({ code: TEMPERATURE_CONTROLLER, currentQuestion: next.question, courseContent: context })?.kind).toBe(next.assignment?.graphic);
        expect(next.assignment?.graphic).toBeDefined();
        seen.push(next.questionId);
        question = next.question;
      }
      expect(seen.length).toBeGreaterThanOrEqual(2);
      expect(seen).toContain("diagrams-find-error");
    });
  });
});
