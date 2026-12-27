# Tutor Test Matrix

As of: 2026-11-11, improved 2026-11-12 (independent review, findings A–C and SD fake), based on `main` `c60eac9d8` plus the working branch `feature/tutor-test-completion`. Created and maintained as part of the Tutor test completion plan of 2026-11-11 (deleted, see Git history); work report: [report-tutor-test-completion.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/proposals/report-tutor-test-completion.md).

Status values exclusively: `covered`, `to be added`, `product finding`, `model measurement open`. `covered` means: the named assertions enforce the rule with a controlled provider; it is no evidence of model quality. Paths are deliberately given without links because planned files do not exist yet.

Gates: `TQ` = `npm run test:tutor-quality` (project `tutor-quality`, warning threshold 15000 ms, hard fail 30000 ms; without the four test files that start the real UML renderer, which run in `UN`), `UN` = `npm run test:unit` (`unit-node`, `unit-node-http`, `unit-client`), `E2E` = Playwright project `browser`.

## A. Existing coverage (task 1)

| Rule/case ID | Source | Test file and test name | Replaced component | Assertions | Gate | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Planner replaces provider question and metadata | LearningQuestions SSOT | `tests/server/services/tutor/tutor-quality-scenarios.test.ts` „lets an application-owned TutorPlan replace provider question and metadata“ | `LLMProvider` | question, topicId, questionId, learningPhase come from the plan | TQ, UN | covered (complemented by RC-01) |
| Repaired repetition at transition/blocked is retained | LearningQuestions SSOT | `tutor-quality-scenarios.test.ts` „retains a repaired %s/%s duplicate question“ | `LLMProvider` | question is neither candidate nor previous, phase, block reason | TQ, UN | covered (RC-02/03 add the success/replacement case) |
| State is kept on provider failure/invalid output | LearningQuestions SSOT | `tutor-quality-scenarios.test.ts` „does not commit state when the provider fails“, „rejects %s before committing progression state“ | `LLMProvider` | `stateAfter` equals `stateBefore` | TQ, UN | covered (RC-04 adds abort and a success control) |
| No question ID twice in a session | LearningQuestions SSOT | `session-question-repetition.test.ts`, `tutor-quality-scenarios.test.ts` „does not reuse a forbidden Question ID“ | `LLMProvider` | never the same ID twice | TQ, UN | covered |
| Mastery relation of evidence/difficulty | LearningQuestions SSOT | `tests/server/services/tutor/mastery-progression.test.ts` „uses the configured criteria …“ | – | single assertion accepts three states | TQ, UN | to be added (RC-05) |
| Learning-aid thresholds (2 clarifications, 3 attempts) | LearningQuestions SSOT | `tests/server/routes/tutor-learning-support.routes.test.ts` „thresholds and unlocks“ | Provider, course resolver | counters, unlocking | UN | covered (SD-03 adds boundaries and reference lock) |
| IT06.4 reference correction | LearningQuestions SSOT | `tutor-learning-support.routes.test.ts` „accepts 1 and 200 = 1 even when the model calls them wrong, and rejects 0 …“ | Provider | correction independent of fake rating | UN | covered (SD-02 adds band/review separation) |
| Retry with action identifier | LearningQuestions SSOT | `tutor-learning-support.routes.test.ts` „counts a repeated action once …“, „serializes parallel requests …“ | Provider | replay, conflict | UN | covered (SD-04 adds provider calls/evidence) |
| Separate clarification/help/answer | LearningQuestions SSOT | `tutor-learning-support.routes.test.ts` „typed inputs“, R4, N3, E3 | Provider | classification | UN | covered (SD-01 adds contrast pairs with counters) |
| Graphic missing/valid/unsafe | TutorQualityGates SSOT | `tests/server/services/tutor/tutor-graphic-matrix.test.ts` | `fetch` | diagnostics, text remains | TQ, UN | covered |
| Graphic ownership after planner decision | TutorQualityGates SSOT | `tests/server/services/tutor/tutor-graphic-finalization.test.ts` | Provider | ownership after acceptance | TQ, UN | covered (GQ-01/02 add to it) |
| Renderer safety | TutorQualityGates SSOT | `tests/client/tutor-mermaid-regressions.test.ts`, `tutor-graphic-lifecycle.test.tsx` | – | SVG after insertion | UN | covered |
| "Weiter" without request | LearningQuestions SSOT | `tests/client/tutor-next-question-real-route.test.tsx` „Continue makes no request …“ | `fetch`, generation | request count, booking | UN | covered (LC-01 adds browser) |
| Structure-code sanitizing (key `answer`) | Review format | `tests/client/tutor-review-structure.test.ts` | – | classification `answer` stays, free content masked, export valid, collector loses nothing | UN | covered (67 tests green, see report §2) |
| Review chain/findings | Review format | `tests/client/tutor-review-chain.test.ts`, `tutor-review-findings.test.ts` | – | chain, findings | UN | covered |
| Review/debug E2E | – | `e2e/tutor-review.spec.ts`, `e2e/tutor-debug-graphics.spec.ts` | Provider local | copy, graphic | E2E | covered (LC-01…05 add to it) |
| Evaluator judge/corpus | TutorQualityEvaluation SSOT | `tests/server/services/tutor/evaluation/judge.test.ts`, `anchor-corpus.test.ts`, `http-replay.test.ts` | Provider/judge fake | parser, quote sources, corpus digest | TQ, UN | covered (migration in task 8) |

## B. New cases (tasks 2–8)

The assertions are summarized briefly; the test names in the files carry the case ID. "Control" refers to the number in [report-tutor-test-completion.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/proposals/report-tutor-test-completion.md), section 6.

| Rule/case ID | Source | Test file and test name | Replaced component | Assertions | Gate | Status |
| --- | --- | --- | --- | --- | --- | --- |
| RC-01 Provider identifiers are no authority | LearningQuestions SSOT | `tests/server/services/tutor/tutor-response-contract.test.ts` „RC-01 …“ (initial question and dialog turn) | `LLMProvider` | foreign topicId/questionId/conceptId/phase change neither result nor state; evidence belongs to the answered question (control G1) | TQ, UN | covered |
| RC-02a/b Repetition after success vs. open weak question | LearningQuestions SSOT | ditto „RC-02 …“ | `LLMProvider` | exact and heuristic repetition becomes the transition question (`application-fallback`); new question stays `provider`; weak answer in the learning-aid cycle keeps the open question (G2) | TQ, UN | covered |
| RC-03a/b Plan question vs. transition/blocked | LearningQuestions SSOT | ditto „RC-03 …“ | `LLMProvider` | exact planner text and `questionId`; at transition/blocked the checked provider question stays, `content-exhausted` reported | TQ, UN | covered |
| RC-04a/b Abort/failure, control exactly one evidence | LearningQuestions SSOT | ditto „RC-04 …“ | `LLMProvider`, planner adapter | abort after planning, provider failure, and planner failure leave the state equal to `structuredClone(before)`; success adds exactly one observation (G3) | TQ, UN | covered |
| RC-05 Mastery follows indicators and question kinds, not difficulty | LearningQuestions SSOT | ditto „RC-05 …“ | – | mini topic: one indicator, only one question kind, rating below success threshold, trailing weakness ≠ mastered; same evidence at difficulty 10 and 90 decided the same | TQ, UN | covered |
| SD-01 Clarification/help/answer | LearningQuestions SSOT | `tests/server/routes/tutor-mocked-dialog.routes.test.ts` „SD-01 …“ | Provider (strict: four known prompt kinds, exact call plan per test, excess/unknown rejected and reported as an error after the test), course resolver | contrast pairs with the real classifier: question stays, no stars, no attempts, evidence unchanged, provider rating calls counted; factual answers count as an attempt and observation | UN (`unit-node-http`) | covered |
| SD-02 Reference decides against the model | LearningQuestions SSOT | ditto „SD-02 …“ | Provider (also the real `KiconnectProvider` with stubbed `fetch`) | `1` stays band 4–5 despite raw value 1; `0` not recognized despite raw value 5; review: draft raw rating 1 separate from the delivered value (G4) | UN | covered |
| SD-03 Skip/reference boundaries | LearningQuestions SSOT | ditto „SD-03 …“ | Provider | two clarifications: skip free, reference locked; reference exactly with the third own answer; after the reference no rating, no evidence | UN | covered |
| SD-04 Retry/replay/conflict | LearningQuestions SSOT | ditto „SD-04 …“ | Provider | identical retry: same answer, no second provider run, same evidence; different payload: 409 `SUPPORT_CONFLICT`; two actions = two observations | UN | covered |
| SD-05 Without reference model-dependent | LearningQuestions SSOT | ditto „SD-05 …“ | Provider | with changed code no reference; raw rating 1 is delivered unchanged; no statement about general correction ability | UN | covered |
| Strict SD fake itself | Improvement 2026-11-12 | ditto „the strict provider fake itself“ | – | positive control: regular flow exactly per plan; negative controls: call beyond plan → request fails, violation reported; unknown prompt kind rejected; missing planned call makes the final check fail (controls D1/D2) | UN (`unit-node-http`) | covered |
| CV-01 Dice sketch | Plan appendix A | `tests/server/services/tutor/tutor-context-variants.test.ts` „CV-01 …“, fixture `tests/fixtures/tutor-quality/TQ-REG-002-dice-context.ino` | Provider (recording only) | `show` without Serial, `Serial.begin` only init, println commented out, `t` local static unsigned long, never updated, `switchInit` never called (text operations, independent); facts: `serialCalls` empty; sent context without Serial | TQ, UN | covered |
| CV-02 Comments/renaming | Plan task 4 | ditto „CV-02 …“ | Provider (recording) | facts stay the same; calls the same except names; prompt contains the current names and not the old ones | TQ, UN | covered |
| CV-03 Active Serial call | Plan task 4 | ditto „CV-03 …“ | Planner | `print` fact only with an active call; series question applies only there (`null` for comment/block comment) | TQ, UN | covered |
| CV-04 Header | Plan task 4 | ditto „CV-04 …“ | Provider (recording) | declaration after header: once in the prompt, capacity 9 as in the main sketch; unchecked or changed header makes the reference inapplicable | TQ, UN | covered |
| CV-05 Reference binding | Plan task 4 | ditto „CV-05 …“ | – | reference available under checked code and rated (5/„Richtig“); `a = 37 → 200` allowed; changing statement, line, comment, type, suffix, macro, spacing, board → `not-applicable`, same raw rating stays | TQ, UN | covered |
| GQ-01 Graphic after question replacement | TutorQualityGates SSOT | `tests/server/services/tutor/tutor-graphic-question-contract.test.ts` „GQ-01 …“ | Network endpoint (real `KiconnectProvider`) | real planner replaces question → graphic discarded, `question-replaced`, same `diagramId` as the safety check, review `planner-question` + `graphic: discarded`; rating/feedback unchanged | TQ, UN | covered |
| GQ-02 Graphic stays | TutorQualityGates SSOT | ditto „GQ-02 …“; `tests/client/tutor-graphic-contract.test.tsx` „GQ-02 …“ | Network endpoint | edges/nodes in the text and in the SVG (3 nodes, 2 connections), same `diagramId`, `graphic: kept` | TQ, UN | covered |
| GQ-03 Missing/empty/safe/unsupported/blocked | TutorQualityGates SSOT | ditto „GQ-03 …“; client „GQ-03 …“ | Network endpoint | separate cases, fixed reasons server = renderer; missing/empty no rejection; question/rating/feedback unchanged; hints text-based | TQ, UN | covered |
| GQ-04 Held follow-up question | LearningQuestions SSOT | `tests/client/tutor-graphic-contract.test.tsx` „GQ-04 …“ | `fetch` | question and graphic invisible until "Weiter", then together, `displayed` and `rendered` once each | UN | covered |
| Factually wrong but safe graphic | Plan task 5/8 | Evaluator `TQ-GRAPH-PROCESS`, `TQ-GRAPH-NO-SOLUTION` | real model | model measurement pending; no semantic guard in the renderer | – | model measurement open |
| LC-01 Learning flow with reference | LearningQuestions SSOT | `e2e/tutor-mocked-lifecycle.spec.ts` „LC-01 …“ | local model endpoint, catalog | per step: stars (aria), counters, question, focus („1 von 2“), answer; reference „Richtig“ despite raw value 1; Weiter without request | E2E | covered |
| LC-02 Late answer after context change | LearningQuestions SSOT | ditto „LC-02 …“ | local model endpoint | menu item „Neue Lernrunde“ disabled during the request; example change resets; browser reports exactly `net::ERR_ABORTED` for the held request and no `finished`; only after release and proven completion of provider response, API response (200), and route are the Tutor states checked (control C2) | E2E | covered |
| LC-02 in the hook: late fulfilled answer despite ignored abort | LearningQuestions SSOT | `tests/client/tutor-late-dialog-answer.test.tsx` | `fetch` (ignores the abort signal) | old promise is actually fulfilled and its body read; question, history, transcript, and error state of the new context stay unchanged (control C1) | UN (`unit-client`) | covered |
| LC-03 Clear/DEBUG epoch | Review format | ditto „LC-03 …“; `tests/client/tutor-review-state-machine.test.ts` | local model endpoint | late result after clear: no step, no graphic/completion events, no `displayed`; fresh request complete; DEBUG off: nothing recorded, on: new run (G5) | E2E, UN | covered |
| LC-04 Filter, buffer overflow, key | Review format | ditto „LC-04 …“ | local model endpoint | 600 events + filter: all 4 factual answers in the review; key masked in answer and feedback; `learnerInput: answer` stays; export schema-valid | E2E | covered |
| LC-05 Invalid review block | Review format | ditto „LC-05 …“ | local model endpoint | question and stars usable; step carries `server.status: invalid`; next step complete | E2E | covered |
| Judge: initial question, fourth source, focus | TutorQualityEvaluation SSOT 9 | `tests/server/services/tutor/evaluation/tutor-judge-extended-evidence.test.ts` | Judge fake | initial evaluable without feedback; dialog/clarify/hint evaluable, reveal/skip excluded; quotes from `tutor.mermaid` exact, invented/cross-source rejected; no graphic-focus judge call without a delivered graphic; data stays data; parser `focus` | TQ, UN | covered |
| `TQ-DICE-*`, `TQ-GRAPH-*` with good and bad fake answers | Plan appendix B | `tests/server/services/tutor/evaluation/tutor-dialog-regressions.test.ts` | Tutor and judge fake | good answer passes; bad one produces exactly the finding (`criterion/<id>`, rating band, raw repetition); missing graphic `inconclusive`; severe single findings visible | TQ, UN | covered |
| `TQ-DICE-OBJECTION`: earlier false claim in the Tutor input | TutorQualityEvaluation SSOT R-TURN-6 | ditto „TQ-DICE-OBJECTION …“; `anchor-corpus.test.ts` „history feedback …“ | Tutor fake records the real provider prompt | real loader and runner: earlier feedback is in the block of earlier attempts, without rating; rated history empty; current question/answer present; judge fact quotes the same feedback verbatim; without history feedback no earlier claim in the prompt; parser limits `feedback` to 1000 characters and rejects foreign fields (controls A1–A4) | TQ, UN | covered |
| `TQ-GRAPH-NO-SOLUTION`: valid graphic pair | Plan appendix B | ditto „graphic cases …“ | Tutor and judge fake | one question with a unique answer `run`; context graphic (condition, unnamed action) passes; revealing graphic names `run()` at the asked node without "Lösung" and yields exactly `criterion/context-without-answer`; both delivered unchanged and judged as `tutor.mermaid`; the fake rule applies only to this pair (control B1) | TQ, UN | covered |
| Severe single findings visible | TutorQualityEvaluation SSOT R-VER-10 | ditto „severe single findings …“ | Provider/judge fake | one `critical-issue`: `warn`, exit code 0, but `severeFindings` and a report section | TQ, UN | covered |
| Real model quality of the cases in appendix B | Plan task 8 | `npm run eval:tutor-quality:real` | – | not run – no budget commissioned | – | model measurement open |

## Classic UML profile (2026-11-13)

All product/browser evidence uses controlled providers; the renderer cases
additionally use the real pinned PlantUML/JRE/font runtime. They do not prove
the quality of freely generated model proposals. Integration and final gates
are documented in
[report-tutor-classic-uml.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/proposals/report-tutor-classic-uml.md).

| Quality case | Concrete tests | Rule checked |
| --- | --- | --- |
| Empty setup/loop with comments | `uml/contract.test.ts`, `e2e/tutor-classic-uml.spec.ts` | no comment action, no invented end; text stays |
| Unclear data type question | `uml/contract.test.ts`, UML E2E | no global sketch class or unrelated chain of terms |
| IT08.6 function test, real question | `uml/contract.test.ts`, UML E2E | no linear target-value action or ready-made justification of the solution; exact question stays |
| Branching | `uml/export-contract.test.ts`, `uml/review-round1.test.ts`, UML E2E | real diamond, guards, both paths; reject mixed bracketing conservatively |
| Loop/Arduino runtime | `uml/review-round1.test.ts`, UML E2E | app-owned board/core catalog, setup once, loop repeated, back edge without end symbol |
| Classes | `uml/contract.test.ts`, `uml/evidence-boundaries.test.ts`, UML E2E | real declarations, visibility, members, and inheritance direction |
| Object interaction | `uml/contract.test.ts`, `uml/review-round1.test.ts`, UML E2E | order/call/return/self-call; no global binding on parameter shadowing |
| Different question on the same code | `uml/contract.test.ts` | known relevance/answer-revealing limits; general semantic suitability stays model measurement open |
| Attack in text | `uml/export-contract.test.ts`, `uml/svg.test.ts`, `tutor-uml-review.test.ts` | renderer labels stay data, no resources/active SVGs; credential sanitizing before storage |
| Runtime/queue/budget/abort | `uml/renderer.test.ts`, `uml/runtime.test.ts`, `uml/artifacts.test.ts`, `uml/service.test.ts` | fixed reasons, no paid extra call on a known outage, release/no factual commit after abort |
| Narrow/XXL/theme/enlarge | `uml-image.test.tsx`, `uml-browser.test.tsx`, UML E2E | natural minimum size, scrolling, blob release, keyboard, no new graphic from a display change |
| Retain/skip/Weiter/replay/reset/epochs | `tutor-uml.routes.test.ts`, `uml/support-artifacts.test.ts`, `tutor-uml-diagnostics.test.ts`, UML E2E | matching private references and cache without SVG; stale events stay discarded |

Short paths `uml/…` mean `tests/server/services/tutor/uml/…`; client files
are under `tests/client/`, route tests under `tests/server/routes/`.
