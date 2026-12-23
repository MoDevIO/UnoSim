# UnoSim – Open Points, TODOs, and Ideas (OPL)

> **Non-normative.** The single place for everything open: prioritized
> order, tasks for humans, decisions, ideas, and maintenance.
> As of 2026-12-16. Completed items are removed from
> this list (history: `git log`, [CHANGELOG.md](../CHANGELOG.md),
> [REFACTORING_OPL.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/refactoring/REFACTORING_OPL.md)).
> The tables from "Product decisions" onward were last reviewed in detail on
> 2026-10-11 (browser emulation and refactoring analysis: 2026-10-24);
> the selection and order at the top are from 2026-12-13.
> Normative contracts remain ADRs and SSOTs.

No item in the tables below is rated with risk "high". The findings of the
second audit round (2026-12-13) and the final plan are in `QA-2026-12b` (rank 1, only the open decisions remain).

Status values: `BLOCKED_DECISION` (waiting for a decision) · `DEFERRED`
(deliberately postponed) · `OPEN` (decided, not yet implemented) ·
`HUMAN` (only a person can do it, instructions linked)

## Prioritized order

Rank by impact and blocking effect, not by effort. "Recommendation" is a
suggestion, not a decision.

| Rank | ID | What to do | Effort | Why now |
|---|---|---|---|---|
| 1 | QA-2026-12b | Rest of the final plan, which is done (rounds A–C, D-9, and H-4; acceptance in [QUALITY_AUDIT.md](QUALITY_AUDIT.md) 6.F): only `monaco-editor` 0.58 remains. It waits for a release with a fixed DOMPurify (0.58.0 and the 0.59 dev build still pin 3.4.17, see D-9). H-5 is covered by ranks 2 and 3 and the trademark check of "Arduino" | Little | Nothing blocks other work |
| 2 | P7.3-PILOT | The rollout of `v2.0.0-beta.3` to all instances is done (2026-12-16); the capacity measurement before it was skipped. Open is the teaching itself: collect feedback as issues and fix it in PRs against `main` ([human-tests.md, part 7](proposals/human-tests.md), [RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md)). | Ongoing, no fixed effort | Unlocks the semester window for `HOSTMOCK-REMOVAL` and all `EMU-*` decisions; without feedback from teaching, nothing builds on experience |
| 3 | HW-RECORD | Measurements with devices: P0.3 on the weakest school device (part 1), 19 Uno cases with a measurement setup (part 2), P7.1 on the reference host (part 3), Nano/Mega/ATtiny85 with an ISP programmer (part 4), all in [human-tests.md](proposals/human-tests.md) | 0.5–2 days each | Turns "derived" into "hardware"; not a blocker for the beta |
| 4 | TUTOR-PROVIDER | Release the prepared providers one by one after a check with a real key ([issue #243](https://github.com/MoDevIO/UnoSim/issues/243)) | Hours per provider, needs a key | Largest strategic lever (Tutor outside NRW), but no urgency |
| 5 | REFACTOR-BIG | `BUILD-IDENTITY-SERVICE`, `SOURCE-CONTEXT`, `EDITOR-INDENT`: only together with functional work in these areas | Days | Deliberately postponed, defects are fixed |
| 6 | IDEEN | [Ideas](#ideas) and `HOSTMOCK-REMOVAL`: only after pilot feedback and `v2.0.0` | – | New features should build on experience from teaching |

Completed since the audit of 2026-12-10: all 46 tasks of `QA-2026-12` (#442–#492, rest of `QA-40` in #506), the decisions D-1–D-8 and the tasks `QA-47`, `QA-48`, `QA-50`, `QA-53` and `QA-54` (#508–#512, merged with #513). `QA-41` step 3 is not needed (see the audit, 1.1). Final plan done on 2026-12-14 (`QA-49`, `QA-51`, `QA-52`, `QA-56`, `QA-58`, `QA-59`, `QA-60`). Bundle budget on 2026-12-14: 811,501 of 836,000 bytes on the initial load path.

Completed since the audit of 2026-11-30 and therefore no longer open:
`QA-STATE`/`RUNTIME-STATE-OWNER` (#406, #407), `R10-SSOTREF` (#423, #424), `PKG-NAME` (#422), `R10-HANDSHAKE` (#426), `D5` (#427), `T3` (#428), `D4` (#429), `D1` (#430), parser patterns of `PARSER-COST` (#425), `QA-PROXY`/`R10-PROXY` (#405),
`QA-ESLINT` (#401, #404), `QA-SONAR-EXCL` (#402), `QA-BUNDLE` (#400), `qs` override,
`SimulationControls`, `sonar.sourceEncoding`, tests for `error-boundary` and
`safe-error-log-metadata`, `P0.1-ADR`/`S1-ASM` (#431), `A2-DEAD` (#432), time budget `CI-376` ([#376](https://github.com/MoDevIO/UnoSim/issues/376)).

## Security and contracts

The hardening items of the audit of 2026-12-10 are merged (`QA-06`, `QA-10`, `QA-28`, `QA-29`); the Docker flag list per call is in #506. The documented channel for vulnerability reports, GitHub private vulnerability reporting, is enabled since 2026-12-14. The residual risk of the local profile (compile without a sandbox, ADR 0010) is in [SECURITY.md](SECURITY.md).

## Product decisions

| ID | Finding | Risk | Evidence | Status | Decision needed |
|---|---|---|---|---|---|
| HOSTMOCK-REMOVAL | Per ADR 0009 (E9), the host mock remains as a fallback alongside browser emulation; two runtimes mean double maintenance (runner pool, runtime sandbox, WebSocket simulation, mock tests). | low | [ARCHITECTURE.md, Host mock as fallback](ARCHITECTURE.md#host-mock-as-fallback) | DEFERRED | After `v2.0.0` and a semester without fallback: a dedicated ADR on the removal, following the criteria and scope laid down there |

## Ideas

All ideas are `DEFERRED`: collected, not decided. The last column
names what must be clarified before an implementation. The order within a
group is not a priority.

### Tutor and learning

| ID | Idea | Evidence | To clarify before implementation |
|---|---|---|---|
| TUTOR-REPORT | After several Tutor questions, learners can request a report card. | [LearningQuestions, section 18](../ssot/ssot_function_definition_LearningQuestions.md#18-mvp-abgrenzung) | Feedback or grade? Grading is explicitly not part of the Tutor today. Are the ratings of the current session enough (then without a database)? |
| TUTOR-UML | Further UML notation in the diagrams: concurrency and swimlanes, aggregation, composition, and multiplicities | [UML profile](../ssot/ssot_function_definition_TutorUmlProfile.md) | Does teaching need them, and can they be evidenced from the sketch? |
| TUTOR-CHALLENGE | Challenge mode with small programming tasks | – | Who sets the tasks (Course Content or AI), and how is the solution checked? |
| TUTOR-TELEMETRY | Targeted questions about what actually happens during the run (pins, outputs, timings) | – | Which runtime data goes to the AI service? |
| TUTOR-COURSE | Instructors specify topics and learning objectives and configure the Tutor per course. | [ADR 0006](adr/0006-unified-course-content-and-tutor-strategy.md) | What should be configurable beyond today's content in Course Content? |
| TUTOR-PROVIDER | Learners choose KI:connect.nrw or OpenRouter and enter their own key. OpenAI, Google Gemini, Anthropic and Mistral are prepared but not released. | [ADR 0013](adr/0013-tutor-provider-and-model-check.md), [provider-definitions.ts](../server/services/tutor/provider-definitions.ts), [issue #243](https://github.com/MoDevIO/UnoSim/issues/243) | A key per provider: `npm run tutor:probe -- --provider <id>`, a model check and one learning round by hand, then `released: true` |
| TUTOR-MODEL-CHOICE | Compare the candidates at OpenRouter (TUT-07) and publish the passing ones as recommendations in `tutor/models.yaml`; until then the settings say that there is none. The software side is done. | [Plan](TUTOR_MODEL_CHOICE_PLAN.md) steps 6 and 7, [ADR 0014](adr/0014-tutor-model-recommendations.md) | Budget for the TUT-07 comparison at OpenRouter |
| TUTOR-QUOTA | Central AI quotas for institutions | – | Needs a server key; ADR 0013 covers personal keys only |
| TUTOR-PLUGIN | Separate the Tutor from the simulator like a plugin | – | Interface between simulator and Tutor; makes sense together with `TUTOR-PROVIDER` |

### Usage data and accounts

A larger extension that builds step by step: first `DATA-USAGE`, then
`DATA-LOGIN`, then `DATA-PROGRESS`. For the Tutor, UnoSim today stores neither
sketches nor answers permanently
([LearningQuestions](../ssot/ssot_function_definition_LearningQuestions.md)); each of these ideas therefore needs its own ADR
and a data protection decision.

| ID | Idea | Evidence | To clarify before implementation |
|---|---|---|---|
| DATA-USAGE | Store usage anonymously in a database | [ADR 0007](adr/0007-mastery-driven-tutor-progression.md) (no competence database) | What is the data needed for, what is captured (actions, sketches, answers), for how long, and who may see it? |
| DATA-LOGIN | Whoever wants to creates a login and assigns their own data to themselves. Without a login, everything stays anonymous. | [ADR 0008](adr/0008-optional-gateway-authentication.md) | Own accounts or login through the institution; consent (including of minors), access, and deletion |
| DATA-PROGRESS | Evaluate the learning progress | [LearningQuestions, section 18](../ssot/ssot_function_definition_LearningQuestions.md#18-mvp-abgrenzung) | Didactic decision: who sees the progress, and what follows from it? |

### Simulator and hardware

| ID | Idea | Evidence | To clarify before implementation |
|---|---|---|---|
| EMU-PARTS | Connect parts without wiring: choose a part (e.g. a blue LED) and assign pins to its terminals. UnoSim then draws the connections itself, very faintly. | ADR 0009 E2 (today no external parts) | New ADR; which parts first; does it also apply to the host mock; is the assignment stored with the sketch? |
| EMU-BOARDS | More boards (ATtiny84, Raspberry Pi Pico with rp2040js) | [shared/boards.ts](../shared/boards.ts) | Demand from teaching |
| EMU-EEPROM | Keep the EEPROM content beyond a page reload (today only as long as the tab's worker lives) | [host.ts:39](../packages/avr-emulator/src/worker/host.ts#L39) | Store the EEPROM in the browser (localStorage per board)? |
| EMU-TIMEOUT | Longer or unlimited runs in the browser (today 1–300 s as in the host mock) | [messages.ts:14](../packages/avr-emulator/src/protocol/messages.ts#L14), ADR 0009 E8 | With what kind of control? |

### Runtime feedback

| ID | Idea | Evidence | To clarify before implementation |
|---|---|---|---|
| EMU-LINES | Line numbers also for findings at runtime (today only from the static analysis) | [IoRegistry SSOT, merging](../ssot/ssot_function_definition_IoRegistry.md#zusammenführung-von-statik-und-laufzeit-beide-backends) | Is the larger build (ELF with debug lines) worth it? |
| EMU-PINTABLE | Also assign a `digitalWrite` without a level change to its pin at runtime (today only the static analysis finds it) | [io-usage.ts](../packages/avr-emulator/src/io/io-usage.ts), ADR 0009 E7 | Assignment via `lpm` accesses to the pin table shortly before the PORT access? |

### Libraries and projects

| ID | Idea | Evidence | To clarify before implementation |
|---|---|---|---|
| PROJ-PERSIST | Save, import, and export projects, including the required libraries | [Libraries SSOT, 8.4](../ssot/ssot_function_definition_Libraries.md#84-spätere-erweiterung-persistente-und-übertragbare-projekte) (requirements are already fixed) | In the browser, as a file, or with an account (`DATA-LOGIN`)? |
| LIB-EDIT | Remove selected libraries again and switch their version | [Libraries SSOT](../ssot/ssot_function_definition_Libraries.md) | What does the dialog look like? |
| LIB-MANAGER | Free library manager with import from GitHub and ZIP | [Libraries SSOT](../ssot/ssot_function_definition_Libraries.md) (today a deliberately curated catalog) | Resolution, security, and operation of third-party libraries |

## Maintenance

| ID | Finding | Risk | Evidence | Status | Decision needed |
|---|---|---|---|---|---|
| BUILD-IDENTITY-SERVICE | Route, compiler, and worker each hold their own cache rules (fingerprints, locks, cleanup); HEX, output, and build record are published individually and in two stores, without a common publication point in time. The bypass of the build identity by the route cache is fixed (#349). | low | Analysis 24.10.2026, package 3; [arduino-compiler.ts](../server/services/arduino-compiler.ts), [compile-worker.ts](../server/services/workers/compile-worker.ts) | DEFERRED | Restructuring: one compiler service owns identity, validity, and the build result as a unit (diagnostics, image, metadata), while route and worker only do transport and scheduling; migration of existing cache entries is part of the package |
| SOURCE-CONTEXT | Parts of the UI read the selected board from a globally mutable state (`lib/active-board.ts`) that the page writes while rendering; the project snapshot and board are not passed on as a shared context with a source revision. The proven defects (Tutor without board and header, registry by Uno rule) are fixed (#346, #347). | low | Analysis 24.10.2026, package 2; [active-board.ts](../client/src/lib/active-board.ts) | DEFERRED | Processing context from `SourceProject`, board, and snapshot identity for analysis, compile, Tutor, and UI helpers; pins numeric internally, names only at the boundaries |
| PARSER-COST | The parsers (`shared/parser-patterns.ts`, `io-registry-parser`, `code-parser`, Tutor sketch facts) evaluate source text up to 128 KiB with regular expressions in the single server process. The known quadratic cases are fixed, a run with crooked inputs and a time limit is in the unit suite; linearity is not proven for every pattern. | low | [tests/shared/parser-cost.test.ts](../tests/shared/parser-cost.test.ts) | DEFERRED | In the long term, evaluate long source texts in a worker instead of the main process |
| AVR8JS-PATCHES | The package corrects four defects of avr8js 0.21.1 in its own code (RXC on writing UCSR0B, REFS2 and GIMSK/GIFR, and Timer-1 PWM of the ATtiny85); in addition there is its own configuration for the Mega 2560, which avr8js does not ship. Not corrected by us are wrong status flags of some arithmetic instructions ([#186](https://github.com/wokwi/avr8js/issues/186), fix in [PR #187](https://github.com/wokwi/avr8js/pull/187) still open); compiled sketches do not read them according to the check of 2026-12-07, only reading `SREG` yourself or inline assembler would see them. An update of avr8js can break or obsolete the corrections; reported on 2026-12-07 as [#191](https://github.com/wokwi/avr8js/issues/191), [#192](https://github.com/wokwi/avr8js/issues/192), [#193](https://github.com/wokwi/avr8js/issues/193), [#194](https://github.com/wokwi/avr8js/issues/194). | low | [package README](../packages/avr-emulator/README.md#avr8js-0211-corrections-and-known-differences) | DEFERRED | Wait for a response from avr8js; before every update, check the corrections against the tests |
| EDITOR-INDENT | Concerns only the **indentation while typing** (Enter, Monaco's indentation rules): it does not indent `case` labels and an `else` to a nested `if` without braces as expected (it does indent the brace-less statement itself correctly, see `editor-typing.spec.ts`); Monaco's line-by-line rules cannot distinguish these cases. **"Format Code"** is a separate function and indents these cases by program structure ([SSOT CodeFormatting](../ssot/ssot_function_definition_CodeFormatting.md)); whoever indented wrongly while typing corrects it with that. | low | [arduino-language-configuration.ts](../client/src/lib/editor/arduino-language-configuration.ts), [editor-typing.spec.ts](../e2e/editor-typing.spec.ts) | DEFERRED | Connect the indentation while typing to the formatter through its own `onEnter` handler, or leave it as is |
| COMPLEXITY-15 | 49 of 7,306 production functions have a cyclomatic complexity of 16–20 (6.7 per 1,000; as of 2026-12-23). None is above 20, and ESLint keeps it that way. Nine of them are in `capacity-scenario-runner.ts`, which has little test coverage. | low | [COMPLEXITY_PLAN.md](COMPLEXITY_PLAN.md) (steps, reasons for deferring, and all 49 functions), `complexity` in [eslint.config.js](../eslint.config.js) | DEFERRED | Split one when its file is changed anyway, `capacity-scenario-runner.ts` only after it has tests; lower the ESLint limit to 15 when none is left |

## Where things live (deliberately not moved into this file)

This file lists what is **open**. Everything else stays where it is, because it
is evidence, procedure, or contract and not a task:

| Document | Role | Why separate |
|---|---|---|
| [proposals/human-tests.md](proposals/human-tests.md) | Step-by-step instructions for the `HUMAN` items | Procedure with commands, too long for a list; deleted together with the browser emulation plan |
| [proposals/browser-emulation-plan.md](proposals/browser-emulation-plan.md), [-status.md](proposals/browser-emulation-status.md) | Plan and history of the browser emulation | History with PR evidence; deleted after completion |
| [QUALITY_AUDIT.md](QUALITY_AUDIT.md) | Snapshot report of 2026-12-13 (second round) with work plan `QA-47`–`QA-55`, decisions D-8–D-10, and tasks for humans H-1–H-5; the first round (`QA-01`–`QA-46`, D-1–D-7) is in the Git history | Tasks with instructions and verification steps, too long for this list; the status is in the PRs (`QA-xx` in the title) |
| [adr/](adr/), [../ssot/](../ssot/) | Decisions and contracts | Normative |
| GitHub issues (#243) | Discussion on individual items | Only linked here |

**Ideas** belong in the section [Ideas](#ideas), in the matching group and
with the question that decides their implementation. Other documents refer
there instead of keeping their own idea lists. If an idea makes it onto the
priority list, it gets a rank.
