# Complexity plan

Plan for reducing the cyclomatic complexity of the production code. Non-normative; the open
point is `COMPLEXITY-15` in [OPEN_POINTS.md](OPEN_POINTS.md#maintenance). All numbers: commit
`d6fdb38fb`, 2026-12-23.

## Metric and targets

Measured is the **cyclomatic** complexity (ESLint rule `complexity`), which also counts `?.`, `??`
and default parameters. SonarQube limits the **cognitive** complexity to 15 (S3776); there are no
violations of that rule.

| Value | Before (`22bdf1f1d`) | Now | Target |
|---|---:|---:|---:|
| Functions above 20 | 21 | 0 | 0 (enforced by ESLint) |
| Functions above 15 | 74 of 7,200 | 49 of 7,306 | – |
| … per 1,000 functions | 10.3 | 6.7 | at most 5 (about 36 functions) |
| Maximum | 32 | 20 | 20, later 15 |
| Mean | 2.92 | 2.87 | below 3 |

## Steps

| # | Step | Status |
|---|---|---|
| 1 | Split the six server functions above 20 | done (`6ce253bb0`) |
| 2 | Split the eleven client functions above 20 | done (`ee2feaf89`, `eebdae65c`) |
| 3 | Split the four script functions above 20; limit the rule to 20 | done (`120d75282`, `9c2701584`) |
| 4 | `scripts/capacity-scenario-runner.ts`: add tests first (29 % branch coverage), then split its nine functions | deferred |
| 5 | Work through the other 40 functions in the order of the table below, then lower the ESLint limit to 15 | deferred |
| 6 | Split large files such as `server/services/tutor/tutor-service.ts` (1,751 lines) only together with functional work | open |
| 7 | Split four often-changed functions of 16–20: `resolveExamplesSourceConfig`, the WebSocket connection handler, `requestQuestion` in `use-tutor.ts` and, after adding tests, `SketchTabs` | done (`50c6ba195`, `54abe86d2`, `d6fdb38fb`) |

Why steps 4 and 5 are deferred (2026-12-23):

- Step 4: `capacity-scenario-runner.ts` has not changed since 23 November. It is a load-test tool, not part of
  the running application, and part of its values are flat chains of `?.` and `??`.
- Step 5: a limit of 15 would also force splits of functions that are easy to read. SonarQube reports none of
  them for cognitive complexity.

Split one of the remaining functions when its file is changed for functional reasons anyway. Take up step 4 when
the capacity runner needs a change.

## Rules for a split

- Behavior, texts, DOM and test ids stay the same; existing tests stay unchanged.
- If the branches concerned are not tested, add tests before splitting.
- Split at a real responsibility. Do not move operators into helpers only to lower the number: a flat
  list of `?.` or `??` is easy to read in spite of its value.
- No `eslint-disable` and no exceptions in the configuration.

## Remaining functions (16–20)

Order: complexity × commits that changed the file since 2026-09-01. The commit counts and the branch
coverage apply to the whole file, not to the function; "–" means that no coverage is recorded.
Commit counts are as of `eebdae65c`; line links show the position at the commit named above.

| # | File | Function | Complexity | Commits since 1 Sep | Commits since 23 Nov | Branch coverage |
|---:|---|---|---:|---:|---:|---:|
| 1 | [server/services/tutor/tutor-service.ts](../server/services/tutor/tutor-service.ts#L625) | `inspectLearningQuestion` | 17 | 68 | 10 | 89 % |
| 2 | [client/src/components/features/arduino-board.tsx](../client/src/components/features/arduino-board.tsx#L252) | `ArduinoBoard` | 20 | 32 | 12 | – |
| 3 | [client/src/components/features/app-header.tsx](../client/src/components/features/app-header.tsx#L379) | `DesktopMenuBar` | 20 | 23 | 8 | 54 % |
| 4 | [client/src/components/features/parser-output.tsx](../client/src/components/features/parser-output.tsx#L654) | `ParserOutput` | 17 | 23 | 6 | 93 % |
| 5 | [client/src/components/simulator/tutor-learning-step.tsx](../client/src/components/simulator/tutor-learning-step.tsx#L248) | `TutorQuestionStep` | 20 | 19 | 8 | 91 % |
| 6 | [client/src/components/features/parser-output.tsx](../client/src/components/features/parser-output.tsx#L419) | `renderRegistryOperationCell` | 16 | 23 | 6 | 93 % |
| 7 | [client/src/components/simulator/tutor-learning-step.tsx](../client/src/components/simulator/tutor-learning-step.tsx#L302) | `TutorLearningStep` | 17 | 19 | 8 | 91 % |
| 8 | [client/src/hooks/use-compile-controller.ts](../client/src/hooks/use-compile-controller.ts#L217) | arrow function, line 217 | 17 | 16 | 2 | 85 % |
| 9 | [server/services/workers/compile-worker.ts](../server/services/workers/compile-worker.ts#L169) | `processCompileRequest` | 16 | 16 | 4 | – |
| 10 | [server/services/course-content/embedded-tutor-annotation.ts](../server/services/course-content/embedded-tutor-annotation.ts#L67) | arrow function, line 67 | 19 | 13 | 1 | 88 % |
| 11 | [server/services/sandbox/docker-manager.ts](../server/services/sandbox/docker-manager.ts#L313) | `handleDockerExit` | 18 | 13 | 1 | 75 % |
| 12 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L224) | `waitForScenarioQuiescence` | 20 | 11 | 0 | 29 % |
| 13 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L602) | arrow function, line 602 | 20 | 11 | 0 | 29 % |
| 14 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L794) | `runCapacityScenario` | 20 | 11 | 0 | 29 % |
| 15 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L649) | `runtimeConfiguration` | 19 | 11 | 0 | 29 % |
| 16 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L685) | async arrow function, line 685 | 19 | 11 | 0 | 29 % |
| 17 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L400) | `applyClientCapacityTiming` | 18 | 11 | 0 | 29 % |
| 18 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L764) | `resolveScenarioCleanup` | 18 | 11 | 0 | 29 % |
| 19 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L911) | `validateCapacityScenarioOptions` | 18 | 11 | 0 | 29 % |
| 20 | [server/services/examples/http-provider.ts](../server/services/examples/http-provider.ts#L62) | `fetchText` | 17 | 11 | 2 | 93 % |
| 21 | [client/src/components/simulator/tutor-settings-view.tsx](../client/src/components/simulator/tutor-settings-view.tsx#L31) | `TutorSettingsView` | 20 | 9 | 6 | 87 % |
| 22 | [scripts/capacity-scenario-runner.ts](../scripts/capacity-scenario-runner.ts#L193) | `isScenarioQuiescent` | 16 | 11 | 0 | 29 % |
| 23 | [client/src/components/features/mobile-layout.tsx](../client/src/components/features/mobile-layout.tsx#L26) | `MobileLayout` | 16 | 10 | 3 | 97 % |
| 24 | [server/services/examples/source-provider.ts](../server/services/examples/source-provider.ts#L59) | `resolve` | 19 | 8 | 0 | 85 % |
| 25 | [server/services/tutor/uml/source.ts](../server/services/tutor/uml/source.ts#L379) | `proveFor` | 16 | 9 | 8 | 93 % |
| 26 | [client/src/components/simulator/use-arduino-simulator-page.tsx](../client/src/components/simulator/use-arduino-simulator-page.tsx#L71) | `useArduinoSimulatorPage` | 19 | 6 | 6 | 45 % |
| 27 | [server/services/registry-manager.ts](../server/services/registry-manager.ts#L307) | `getPerformanceMetrics` | 17 | 6 | 1 | 76 % |
| 28 | [client/src/components/features/examples-menu-panel.tsx](../client/src/components/features/examples-menu-panel.tsx#L298) | async arrow function, line 298 | 16 | 6 | 6 | 90 % |
| 29 | [client/src/components/simulator/arduino-simulator-page-layout.tsx](../client/src/components/simulator/arduino-simulator-page-layout.tsx#L88) | `LegacyWorkspaceLayout` | 16 | 6 | 6 | 52 % |
| 30 | [server/services/tutor/curriculum/sketch-facts.ts](../server/services/tutor/curriculum/sketch-facts.ts#L74) | `declaredArrays` | 16 | 6 | 0 | 85 % |
| 31 | [scripts/capacity-mixed-load.ts](../scripts/capacity-mixed-load.ts#L24) | `summarize` | 19 | 5 | 2 | – |
| 32 | [client/src/lib/tutor-review-store.ts](../client/src/lib/tutor-review-store.ts#L328) | `beginTutorReviewRequest` | 18 | 5 | 3 | 89 % |
| 33 | [server/services/tutor/model-profile.ts](../server/services/tutor/model-profile.ts#L58) | `restoreLearnedTemperatures` | 17 | 5 | 4 | 82 % |
| 34 | [client/src/lib/tutor-review-store.ts](../client/src/lib/tutor-review-store.ts#L302) | `requestRecord` | 16 | 5 | 3 | 89 % |
| 35 | [client/src/hooks/use-output-panel.ts](../client/src/hooks/use-output-panel.ts#L192) | arrow function, line 192 | 19 | 4 | 4 | 60 % |
| 36 | [server/services/tutor/uml/validate.ts](../server/services/tutor/uml/validate.ts#L486) | `proveArduinoActivity` | 18 | 4 | 2 | 93 % |
| 37 | [client/src/lib/websocket-manager.ts](../client/src/lib/websocket-manager.ts#L144) | `connect` | 17 | 4 | 3 | 71 % |
| 38 | [server/services/tutor/uml/service.ts](../server/services/tutor/uml/service.ts#L229) | `prepareTutorUml` | 17 | 4 | 2 | 93 % |
| 39 | [packages/avr-emulator/src/headless/cli.ts](../packages/avr-emulator/src/headless/cli.ts#L74) | `parseArguments` | 19 | 2 | 0 | – |
| 40 | [scripts/capacity-rest-compile.ts](../scripts/capacity-rest-compile.ts#L51) | `runRestCompileBatch` | 17 | 2 | 0 | 86 % |
| 41 | [client/src/hooks/use-websocket-handler.ts](../client/src/hooks/use-websocket-handler.ts#L143) | arrow function, line 143 | 16 | 2 | 2 | 72 % |
| 42 | [client/src/lib/debug-messages.ts](../client/src/lib/debug-messages.ts#L25) | arrow function, line 25 | 16 | 2 | 1 | 81 % |
| 43 | [client/src/utils/serial-screen.ts](../client/src/utils/serial-screen.ts#L290) | `csi` | 16 | 2 | 2 | 94 % |
| 44 | [server/services/tutor/model-catalog.ts](../server/services/tutor/model-catalog.ts#L191) | `parseFacts` | 19 | 1 | 1 | 91 % |
| 45 | [client/src/lib/runtime/run-state.ts](../client/src/lib/runtime/run-state.ts#L65) | `reduceRunState` | 18 | 1 | 1 | 95 % |
| 46 | [server/services/tutor/uml/svg.ts](../server/services/tutor/uml/svg.ts#L204) | arrow function, line 204 | 18 | 1 | 0 | 88 % |
| 47 | [tools/tutor-evaluation/anchor-corpus.ts](../tools/tutor-evaluation/anchor-corpus.ts#L453) | `checkTransport` | 17 | 1 | 1 | 92 % |
| 48 | [tools/tutor-evaluation/judge.ts](../tools/tutor-evaluation/judge.ts#L173) | `judgeEvidence` | 17 | 1 | 1 | 91 % |
| 49 | [server/services/tutor/uml/svg.ts](../server/services/tutor/uml/svg.ts#L153) | arrow function, line 153 | 16 | 1 | 0 | 88 % |

## Measuring again

This lists every production function above 15; at the commit named above, it returns the 49 in the table:

```bash
npx eslint --rule '{"complexity": ["error", 15]}' client/src server shared tools scripts packages/avr-emulator/src
```

The trend per 1,000 functions comes from `scripts/project-history.mjs` and is shown in
[PROJEKTBERICHT.md](PROJEKTBERICHT.md).
