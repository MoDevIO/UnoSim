# UnoSim Architecture Overview

Status: current  
Target role: architecture-overview

This file describes the basic architecture of UnoSim with a focus on data flows and responsibilities.

## Governance boundaries

- This document is the current architecture overview. It deliberately describes components, data flows, state ownership, and the operating model in summary form.
- Binding detailed decisions remain in the ADRs: the original
  gateway contract in `adr/0001-authentication-and-gateway-contract.md` and
  optional user login in
  `adr/0008-optional-gateway-authentication.md`, UnifiedScrollArea in
  `adr/0002-unified-scroll-area.md`, scalability/HA in
  `adr/0003-scalability-and-ha-model.md`, the historical
  Tutor pilot decision in `adr/0004-repository-based-tutor-curriculum.md`,
  the dynamic Examples selection in
  `adr/0005-browser-scoped-external-examples.md`, and the current
  Course Content/Tutor contract in
  `adr/0006-unified-course-content-and-tutor-strategy.md`.
- The mastery-driven didactic phase decision is normatively supplemented in `adr/0007-mastery-driven-tutor-progression.md`.
- Browser emulation is normatively laid down in `adr/0009-browser-emulation-runtime.md`
  (browser emulation as the runtime, host mock as the fallback) and
  `adr/0010-compile-sandbox-and-flash-artifact.md` (compile sandbox,
  flash image, build identity); both are accepted.
- UI components own their appearance and states; call sites pass layout classes
  and named variants only (`adr/0011-ui-components-own-appearance-and-state.md`).
- External iframe API contracts are in `EXTERNAL_API.md`; feature details are in the topical SSOT files under `../ssot/`.
- Version contracts: REST `1.1.0` (`1.0.0` still accepted; `Accept-Version`/`X-UnoSim-API-Version`), WebSocket `1.0.0` (`handshake.protocolVersion`, only for connections with `testRunId`), and iframe `postMessage` `1.5.0`; incompatible changes require a new major version and migration.
- Besides normative documentation, the tree contains analyses, plans, and reports
  marked as historical or non-normative (marking in the
  document header). They describe a state or a basis for decisions,
  not a contract; this document, the ADRs, and the SSOTs remain authoritative.

## 📊 Data flow diagram

```mermaid
graph TD
    A[Client/Browser] -->|REST /api/compile| B[UnoSim Server]
    B --> C[Arduino Compiler<br/>Docker: Compile Sandbox]
    C -->|Artifact: flash image| A
    A -->|Artifact, commands| W[Emulator in Web Worker<br/>@unosim/avr-emulator]
    W -->|Serial, pins, status| A
    A -.->|WebSocket, host mock only| B
    B -.->|Docker API| D[Sandbox Runner Pool]
    C -.->|HEX file| D
    D -.->|Serial Output| B
```

Solid lines show the standard path (browser emulation), dashed lines the host mock
as the fallback (Uno only).

## 🏗️ Architecture components

### 1. Client (frontend)
- **Responsibility:** UI interaction, WebSocket communication, state management
- **Technology:** React 19, TypeScript, Vite, TailwindCSS
- **Main components:**
  - `ArduinoSimulatorPage` – slim page entry point; the composition lives in `useArduinoSimulatorPage`
  - `useCompileAndRun` – orchestrator for compile→start and state composition
  - `useSimulatorExternalControl` – external control, reconnect queue, and status events
  - `use-compile-controller.ts` – compile mutation, parser/registry updates, and compile state
  - `use-simulation-controller.ts` – simulation mutations, WebSocket commands, and lifecycle
  - `use-ui-feedback-adapter.ts` – toasts, debug messages, glitch and pin-conflict feedback
  - `useArduinoSimulatorPage` – composition root for view models
  - `lib/runtime/` – runtime interface `SimulationRuntime` with the
    implementations `BrowserRuntime` (worker, monitoring, translation into the
    messages of the WebSocket handler) and `HostMockRuntime` (WebSocket),
    `RuntimeHub` (browser backend and active runtime of a tab),
    `run-commands.ts` (commands to the runtime of the current run),
    `run-state.ts` (displayed state, owned by the
    simulation controller), selection rules
    (`runtime-selection.ts`, `board-selection.ts`, `runtime-config.ts`), and
    the worker file `emulator.worker.ts` (own chunk, loads only on the
    first browser start)
  - `lib/active-board.ts`, `lib/board-view.ts` – selected board and its
    view (graphics per board)

### 2. Emulation core (`packages/avr-emulator`)
- **Responsibility:** executes the flash image of a compiled sketch as
  AVR machine code; imports nothing from UnoSim
- **Technology:** avr8js (pinned exactly, the only runtime dependency),
  TypeScript, private workspace package `@unosim/avr-emulator`
- **Entry points:** `.` (emulator, headless run), `./boards` (pin mapping without
  avr8js, also in the server and in `shared/`), `./image` (HEX/ELF, artifact),
  `./protocol` (worker protocol without avr8js), `./worker` (worker host)
- **Main components:** MCU profiles (`mcu/`: ATmega328P, ATmega2560,
  ATtiny85 with the corrections to avr8js), board hardware (`boards/`),
  peripheral observation (`io/`: pins, PWM, ADC, serial ports including
  software UART, runtime findings of the I/O registry, diagnostics), timing
  (`runtime/`), worker host with run identifier and heartbeat (`worker/`).
  Details: [package README](../packages/avr-emulator/README.md),
  [SimulationRuntime SSOT](../ssot/ssot_function_definition_SimulationRuntime.md)

### 3. Board catalog (`shared/boards.ts`)
- **Responsibility:** product view of the boards: name, FQBN, core, offered
  runtimes, release status (`planned`, `preview`, `available`); the
  hardware (pins, MCU, clock) comes from the emulation core
- **Users:** compile route (FQBN allowlist), `GET /api/config`, parser per
  board (`shared/parsers/pin-context.ts`, `shared/board-pins.ts`), Tutor context,
  client (Tools → Board). Contract: [Boards SSOT](../ssot/ssot_function_definition_Boards.md)

### 4. UnoSim server (backend)
- **Responsibility:** WebSocket server, REST API, compilation queue, sandbox management
- **Technology:** Node.js/Express, TypeScript, WebSocket (ws)
- **Main components:**
  - `routes/status.routes.ts` – status and metrics endpoints
  - `routes/simulation.ws.ts` – WebSocket registration and composition of the simulation handlers
  - `routes/simulation/ws-message-router.ts` – decoding, validation, and dispatch of incoming WebSocket messages
  - `routes/simulation/ws-session-manager.ts` – client session state, runner release, and worker total broadcasts
  - `routes/simulation/ws-output-buffer.ts` – serial output batching and WebSocket send helpers
  - `services/compiler-with-fallback.ts` – compilation with a fallback mechanism
  - `services/sandbox-runner-pool.ts` – pool for Docker sandboxes
  - `services/sandbox-runner.ts` – single sandbox instance

### 5. Arduino compiler
- **Responsibility:** sketch compilation, header processing, cache management
- **Technology:** arduino-cli, in the compile sandbox in the Docker profile, locally in the backend
- **Main components:**
  - `services/arduino-compiler.ts` – main compiler logic
  - `services/compiler-with-fallback.ts` – fallback mechanism for compilation
  - Cache: an in-memory result cache of the route (without HEX) and a
    disk cache for HEX and compiler output. Both are addressed by the
    sketch identity made of code, headers, entry file, and FQBN;
    the worker pool and the direct compiler share the same entries. The
    compiler decides on validity: it checks its entries against the
    full build identity (ADR 0010, E15), and the result cache of the
    route carries its build environment (`buildEnvironmentId`: toolchain,
    libraries, build options, artifact format) in the key. The
    toolchain query is valid for five minutes; concurrent callers share one
    running query.
  - Where `arduino-cli` runs is chosen per profile by `services/compiler/toolchain.ts`:
    locally in the backend (`compiler/cli-runner.ts`), in the Docker profile per compile
    in a container of the image `unosim-compile-sandbox`
    (`compiler/sandboxed-cli-runner.ts`, `Dockerfile.compile-sandbox`; no
    network, sketch read-only, result framed via stdout). Compile and
    toolchain queries of the build identity take the same path. Both paths
    share the evaluation of the CLI output (`interpretCliRun`). Includes
    outside the submitted project (absolute, `..`, computed) are rejected before
    the compile; the HEX does not leave the server, the artifact
    (flash image) goes to the requesting browser. See [SECURITY.md](SECURITY.md).
  - Capacity: In Docker operation, the worker pool is limited (at most 8 workers,
    at most 500 waiting compiles, 30 s wait time) and answers with
    `503 SYSTEM_BUSY` when exhausted; crashed workers are restarted with
    backoff. Locally and as a fallback when the pool has failed, the
    gatekeeper (`COMPILE_MAX_CONCURRENT`) applies the limit.

### 6. Sandbox runner pool (host mock only)
- **Responsibility:** management of runner leases and Docker containers for the sketch execution of the host mock
- **Technology:** Docker API and short-lived sandbox containers per execution. Node.js worker threads belong to the compiler worker pool, not to the runner pool.
- **Main features:**
  - **Runner pool:** Pre-held runner objects; sandbox containers are started per execution and cleaned up afterwards.
  - **Reuse:** Every run carries a generation and an abort signal. A stopped run that is still waiting for a start slot no longer starts and does not touch the following run on the same runner; events of a replaced child process are discarded. The runner owns the reset before reuse (`resetForReuse`).
  - **Orphaned containers:** Every sandbox container carries the label `unosim.owner` – `instance.<UNOSIM_INSTANCE_ID>` (Compose: `unosim-server`) or, without an ID, `<host>:<pid>`. At startup and at the end of an orderly shutdown, the backend removes the containers of this owner, even after a crash or redeploy; containers of other owners stay untouched.
  - **Shutdown:** Runners are stopped in parallel (at most 8) and for at most 6 s each, after which a label sweep removes leftovers; Compose gives the backend 15 s before SIGKILL.
  - **Hard lifetime:** `timeout --signal=KILL` ends every running sandbox after `SANDBOX_MAX_LIFETIME_SECONDS` (default 7200 s wall-clock time), independent of the backend. `docker pause` freezes this timer; paused runs are therefore ended by the backend after a total of `SIMULATION_MAX_PAUSED_SECONDS` (default 600 s) of pause time, which releases runner, admission, and container. There is deliberately no inactivity timeout for running simulations: a run holds its slot at most until the run timeout (default 60 s, client maximum 300 s), and a sketch without inputs is legitimately active.
  - **Isolation:** Every sketch runs in its own container
  - **Resource control:** CPU/memory/PID limits per container

### 7. Execution pipeline (host mock only)
- **Responsibility:** sandbox lifecycle, compile gatekeeping, stream processing
- **Technology:** TypeScript, dependency injection via context objects
- **Extracted phases:**
  - `server/services/sandbox/execution-phases/prepare-phase.ts` – compilation with gatekeeper
  - Further phases encapsulate cleanup, timeout, stream, and start

### 8. Parser modules
- **Responsibility:** Arduino C++ code analysis, I/O registry, hardware compatibility
- **Technology:** TypeScript, functional parser combinators
- **Extracted modules:**
  - `shared/parsers/hardware-compatibility-parser.ts` – pin conflicts, pull-up/pull-down detection
  - `shared/parsers/pin-conflicts-parser.ts` – multiple use of pins, conflict detection
  - `shared/parsers/structure-parser.ts` – setup/loop structure, function definitions
  - `shared/parsers/performance-parser.ts` – timing-critical patterns, delay() detection
  - `shared/parsers/serial-configuration-parser.ts` – baud rate, serial configuration

### Static I/O analysis

The static pin/I/O analysis is produced centrally by `analyzeStaticIO(code)` in
`shared/io-registry-parser.ts`. `CodeParser.parseAll()` produces this
result once and passes it to the hardware and conflict parsers; the
registry of the page is built project-wide via `parseStaticIORegistryProject()`.
Cases that cannot be resolved statically with certainty stay conservatively unresolved and
can still become visible only through runtime detection.

### Unified Course Content

Course Content is one effective public GitHub repository/ref selection with two
capability-scoped outputs: the Examples core capability and the optional Tutor
capability. The server resolves the ref to one immutable repository + revision
snapshot. Valid Examples remain usable when the optional Tutor descriptor,
manifest, topic, strategy, hash, or binding is invalid.

~~~text
Course Content repository + ref
        -> server ref resolution
        -> immutable repository + revision snapshot
             /                         \
        Examples                  Tutor topics/strategy
                                      -> fact matcher
                                      -> deterministic planner
                                      -> TutorService / LLMProvider
~~~

The Tutor uses the same SketchFactExtractor, TopicMatcher, LearningPlanner,
TutorService, and provider boundary established by the pilot. The normalized
EffectiveTutorStrategy is always present. The built-in built-in-default policy
is used without a repository, for Examples-only repositories, for topic
mismatches, and after any invalid Tutor capability. A valid repository strategy
may control the free Tutor without providing topics.

The current sketch remains factual authority. Embedded Example annotations only
prioritize applicable topics and strategies; edited code can make an embedded
topic inapplicable. They may also provide bounded teacher learning objectives,
which remain additional didactic emphasis and are passed separately from the
cleaned sketch source. Topic planning and strategy selection are independent: a
Topic describes what should be learned, learning objectives describe
Example-specific emphasis, while EffectiveTutorStrategy describes how the Tutor
teaches. Every normal Tutor request uses exactly one effective strategy,
including arbitrary/local sketches, strategy-only repositories, Topic
mismatches, Examples-only repositories, no repository, and invalid Tutor
capability fallback. A no-Topic free Tutor keeps a valid repository
defaultStrategy; it does not silently reset to built-in-default. Repository
data enters only structured didactic context. The application-owned
system prompt, safety rules, provider isolation, privacy rules, response
validation, and editor boundary are never repository-controlled.

For an active applicable Topic, the Tutor additionally tracks the application-
owned session-local didactic phase `LEARN`, `DEEPEN`, or `EXPAND`. Deterministic
Topic mastery is derived from the existing concept mastery criteria; the LLM
cannot declare mastery. After mastery, currently applicable unmastered Topics
are selected by normal precedence and remain in LEARN; only when none remain
does the mastered Topic enter DEEPEN. DEEPEN changes to EXPAND after bounded
successful transfer evidence. A changed sketch reruns Topic matching, and a
newly selected unmastered Topic starts in LEARN. An unresolved unmastered Topic
blocks DEEPEN/EXPAND in a safe `LEARN` content-exhaustion state. A mastered
Topic made inapplicable by a sketch edit is suspended, not erased; if it later
matches again in the same session, its retained DEEPEN/EXPAND phase resumes.
A free Tutor without an active Topic remains available with its
EffectiveTutorStrategy but does not claim formal Topic mastery. This state is
pinned to the same opaque Tutor session and immutable Course revision and is
not a persistent learner profile.

The server extracts an optional terminal `@unosim-tutor` annotation from only
the declared main `.ino` file before the Example leaves the Course Content
boundary. The browser/editor, compiler, and simulator receive cleaned source
without the annotation. A structurally recognized invalid or unterminated
annotation is stripped or hidden deterministically, keeps valid Examples
usable, and invalidates the complete repository Tutor capability; no partial
Tutor bundle or teacher metadata may leak to the student.

The old separate Tutor source is superseded. The curriculum files under tests/fixtures/ are
fixtures and authoring examples only. The normative details are in
[ssot_function_definition_CourseContent.md](../ssot/ssot_function_definition_CourseContent.md),
[adr/0006-unified-course-content-and-tutor-strategy.md](adr/0006-unified-course-content-and-tutor-strategy.md),
[adr/0007-mastery-driven-tutor-progression.md](adr/0007-mastery-driven-tutor-progression.md),
[ssot_function_definition_LearningQuestions.md](../ssot/ssot_function_definition_LearningQuestions.md),
and the deterministic quality gates in
[ssot_function_definition_TutorQualityGates.md](../ssot/ssot_function_definition_TutorQualityGates.md).

### Dynamic Course Content selection

Server/deployment configuration remains the default source. A browser may
select one public GitHub repository and ref as a non-sensitive personal
preference. That same override affects Examples and Tutor for that browser
only. It does not change the operator default or another browser's state.
Reset removes only the local override. The browser contacts UnoSim, never
GitHub, and does not provide authoritative revision identity.

~~~text
Browser Course Content preference
  -> request-scoped repository/ref metadata
  -> server validation and ref resolution
  -> immutable repository + revision context
  -> capability-scoped Examples/Tutor validation
  -> shared repository + revision cache
~~~

After the refresh TTL, a moving ref is resolved again. A new revision is
activated only after complete core validation and capability-scoped Tutor
validation. A Tutor-only failure leaves valid Examples active and activates no
partial Tutor bundle. Last-known-good content is scoped to the same
repository/ref and exact revision rules prevent cross-source fallback.

The initial default remains ttbombadil/unosim-examples with ref main.
Tutor question responses receive an opaque server-issued Course Content session
handle when repository context is active. Follow-up dialogs use that handle and
remain pinned to the server-derived revision; browser repository/ref/revision
metadata is request context only and never content authority. A new session
without an example pins the selection's current server revision. A loaded
external example keeps the revision it was loaded from while that snapshot is
still cached as resolved from the same repository/ref; otherwise only the
current revision is accepted and the route answers `409 COURSE_CONTENT_STALE`,
after which the client refreshes the catalog and asks for the example to be
reloaded. Changing the browser selection clears the client dialog and starts a
new context.
Requests of one Tutor session run one after another, so overlapping requests
(double submit, retry) cannot overwrite each other's progression evidence.
A session is owned by the authenticated subject and is committed only after a
successful Tutor response that involved the provider, so failed, rejected, or
aborted requests and provider-free dialog fallbacks leave no session behind. The store is process-local in-memory state with an absolute
one-hour TTL and bounds per subject, overall, and for the Tutor data of distinct
pinned revisions (`config.tutor.sessions`); eviction releases the least recently
used session or revision and its handle then reports an expired context.
Tutor session pinning is therefore supported by the current single-backend topology.
Horizontal multi-instance deployment would require shared Tutor-session state
or an explicitly designed equivalent such as sticky-session guarantees.
The detailed source contract remains in
[ssot_function_definition_ExternalExamples.md](../ssot/ssot_function_definition_ExternalExamples.md)
and [adr/0005-browser-scoped-external-examples.md](adr/0005-browser-scoped-external-examples.md).

## 🔄 Data flows in detail

### Compile flow
1. The client sends code to the server via REST (`/api/compile`)
2. The server forwards it to the compiler (with a fallback mechanism)
3. The compiler compiles the code into artifacts/diagnostics (with cache); in the
   Docker profile, `arduino-cli` runs in the compile sandbox
4. REST compile returns the compile result to the client, on success
   with the field `artifact` (flash image, board, SHA-256, symbols,
   `buildId`); the HEX does not leave the server

The host mock uses the same compiler path in the prepare phase but starts the
runner via the WebSocket simulation flow.

### Simulation flow (browser emulation, standard)
1. The client compiles (compile flow) and holds the artifact of the last build
2. `RuntimeHub` selects the runtime (user choice → server default → first
   usable) and loads the worker on the first browser start
3. `BrowserRuntime` sends `load` with the flash image, after `ready` `start`;
   every command carries a run identifier (`runId`), events of other runs
   are discarded
4. The worker emulates in real time and sends serial, pin,
   status, and runtime events in bundles, plus a heartbeat about every 500 ms
5. `BrowserRuntime` translates them into the messages of the WebSocket handler;
   the UI evaluates both runtimes the same way
6. Pause, reset, serial input, and pin values go as commands to the
   worker; the run survives a loss of the connection to the server

### Simulation flow (host mock, fallback)
1. The client sends `start_simulation` via WebSocket
2. The server validates the session and acquires a runner from the pool
3. ExecutionManager starts the prepare phase (compilation with gatekeeper)
4. On success: the runner executes the sketch and streams serial output
5. The client receives serial output and updates the UI
6. On `pause_simulation` or `stop_simulation`: the runner is stopped/returned

### Status flow
1. The client queries `/api/status`; simple health probes use `/api/health`, Compose readiness uses `/api/readiness`
2. The server aggregates metrics from:
   - Sandbox runner pool (available/used runners)
   - Compile capacity (worker pool in Docker operation, otherwise gatekeeper) and sandbox start slots
   - Server configuration (central in `server/config.ts`)
3. The client shows the status in the header

## 📌 Responsibilities (state ownership)

| Component | Responsibility |
|-----------|---------------|
| `ArduinoSimulatorPage` | UI state and view-model composition |
| `useCompileAndRun` | Props merging, state composition, and compile→start orchestration |
| `use-compile-controller.ts` | Compile mutation, compile state, parser messages, and I/O registry |
| `use-simulation-controller.ts` | Simulation state, start/stop/pause/resume, and WebSocket send logic |
| `use-ui-feedback-adapter.ts` | UI side effects for toasts, debug output, and conflict warnings |
| `useArduinoSimulatorPage` | Composition root for hook wiring, state derivation, and UI page effects |
| `useSimulatorExternalControl` | External API, reconnect queue, and simulation/server status events |
| `simulation.ws.ts` | WebSocket registration, handler composition, and simulation orchestration |
| `ws-message-router.ts` | Raw message conversion, protocol validation, and handler dispatch |
| `ws-session-manager.ts` | Client session state, runner cleanup, and worker total broadcasts |
| `ws-output-buffer.ts` | Serial output batching and safe WebSocket output |
| `sandbox-runner-pool.ts` | Runner lifecycle and pool management |
| `arduino-compiler.ts` | Compilation and cache logic |
| `RuntimeHub` | active runtime of a tab, switching only when idle, delivery of the browser events |
| `BrowserRuntime` | worker lifecycle, run identifier, deadlines, and heartbeat monitoring |
| `WorkerHost` (package) | machine in the worker, timing, acknowledgements, EEPROM per board across runs |
| `shared/boards.ts` | board catalog, offered boards, FQBN allowlist |
| `lib/active-board.ts` | selected board for pin store, registry table, and sketch analysis |
| Browser Settings | optional, locally persisted-only Course Content selection for Examples and Tutor |
| Course Content API | determination of default or request-scoped browser override, immutable revision, and capability-scoped status |
| `ExamplesRepository` / Course snapshot | shared repository/ref source cache, immutable revision snapshots, Examples core validation, optional Tutor bundle status, and atomic LKG activation |
| Tutor planning path | `EffectiveTutorStrategy`, fact-grounded topic selection, deterministic planning, and built-in fallback |

`ArduinoSimulatorPageState` is divided into seven domain
view models for the page handover:

| ViewModel | Content |
|-----------|--------|
| `compile` | Compile status, compile actions, and compiler panel state |
| `simulation` | Start/stop/pause/resume, simulation status, and timeout |
| `serial` | Serial output, input, view mode, and activity indicators |
| `pins` | Pin states, pin monitor, and analog/digital control |
| `files` | Tabs, file actions, editor commands, and file input |
| `connection` | Backend/WebSocket status, worker and telemetry data |
| `layout` | Responsive layout, slots, panel refs, and global UI actions |

## 🔒 Security and operating model

The gateway contract is laid down in ADR 0001
(`adr/0001-authentication-and-gateway-contract.md`); ADR 0008
(`adr/0008-optional-gateway-authentication.md`) clarifies that
user login is optional. The following points are an
architecture summary and do not replace the ADRs.

### Browser runtime
- **Execution on the user's side:** A browser run executes AVR machine code in
  avr8js in a web worker. The sketch code is interpreted, not executed
  as JavaScript, and has no access to the DOM, network, or
  storage of the page. It loads only the user's tab, not server
  resources.
- **Limits:** Deadlines and heartbeat in the main thread, run-time limit 1–300 s
  excluding pauses, bounded serial buffers, check of the artifact on load
  (board, size, SHA-256). Details: [SECURITY.md](SECURITY.md)

### Sandbox security (host mock and compile)
- **Isolation:** Every host mock run and, in the Docker profile, every compile runs in its own Docker container
- **Resource limits:** CPU, memory, PID limits per container
- **File system:** Read-only root file system; read-only `/sandbox` bind mount for the sketch and build sources; writable `/sandbox-work` tmpfs for the binary and relative runtime files, limited to 64 MiB and 4096 inodes; writable `noexec` `/tmp` tmpfs limited to 64 MiB
- **Timeouts:** Run time per simulation 60 seconds by default, 1–300 seconds per start

### WebSocket security
- **Gateway identity:** Docker mode requires valid `X-UnoSim-*` headers;
  the gateway may require user login or derive the subject from the
  client IP (ADR 0008)
- **Origin check:** In gateway mode only exactly allowed origins; locally additionally the same host. The check does not replace a gateway identity.
- **Rate limiting:** Simulation starts per identity; all messages of a connection through a token bucket (500/s, burst 1000, excess is discarded); at most 1 MiB of pending sketch input
- **One lifecycle per connection:** A WebSocket connection holds at most one waiting, running, or paused simulation. A further start is rejected with `SIMULATION_ALREADY_ACTIVE`; a start directly after stop waits until the runner and reservation of the previous run are released. Multiple connections of the same identity stay possible in parallel up to the per-identity limit.
- **Heartbeat:** Ping every 30 seconds (`WS_HEARTBEAT_INTERVAL_MS`); a connection without pong is disconnected and releases runner and reservation
- **Isolation:** The compatibility fallback for `start_simulation` without `code` uses only the most recently compiled code of the same identity

### Runtime profiles

- **Local development (`UNOSIM_SERVER_MODE=local`):** Backend and
  compilation run on the development machine; sketches run
  by default in the emulator in the browser, the host mock as a fallback as a
  native process. A local session identifies the single
  trusted developer. Docker is not used.
- **Docker (`UNOSIM_SERVER_MODE=docker`):** The backend runs in the container, every
  compile in a short-lived compile sandbox, and every simulation of the
  host mock in a short-lived Docker sandbox; browser runs need no
  server sandbox. A trusted gateway is mandatory;
  user login is optional. Docker errors do not lead to local
  execution.
- **Docker test profile:** Only `NODE_ENV=test` may replace the external
  gateway identity with `UNOSIM_DOCKER_TEST_BYPASS_GATEWAY=1`.
  Sandbox execution and Docker readiness stay active.

### Host mock as fallback

Since [ADR 0009](adr/0009-browser-emulation-runtime.md) (E9), emulation
in the browser is the runtime; the host mock (sketch as a native process against
an Arduino mock, controlled via the WebSocket) remains as a fallback until a
separate decision, for the Uno only.

**Fallback in operation** (without data migration; the server stores no
sketches):

| Who | Path | Effect |
|---|---|---|
| Operator | `UNOSIM_DEFAULT_RUNTIME=host-mock`, restart | new runs start in the host mock, "Emulation" remains selectable |
| Operator | remove `browser` from `UNOSIM_RUNTIME_BACKENDS`, restart | host mock only; boards without a host mock (Nano, Mega 2560, ATtiny85) are no longer offered |
| User | **File → Settings → Simulation engine → Legacy** | applies from the next start, for the Uno only |
| Operator | redeploy the V1 image (v1.0.1) | complete return without changes to `.env` and `storage/`; back to V2 likewise |

**Criteria for the removal.** The host mock is removed no earlier than after `v2.0.0`,
and only with a separate ADR, when both conditions hold:

1. One semester of teaching on the release without fallback: No operator has
   set `UNOSIM_DEFAULT_RUNTIME=host-mock` or turned off `browser` to work around
   an emulation defect, and no open finding requires
   "Legacy" as a way out.
2. The reference corpus (`tests/fixtures/runtime-corpus/`) is stably green over this
   semester, exceptions of class `hardware` are listed and
   have not grown.

The ADR also checks whether embeddings or tools use the simulation part
of the WebSocket `1.0.0` directly; the iframe API does not depend on it.

**Scope of the removal**, so that the later ADR does not have to determine it again:

| Area | Parts |
|---|---|
| Runtime in the server | `server/services/arduino-mock.ts`, `sketch-file-builder.ts`, `sketch-prototypes.ts`, `local-compiler.ts` (g++ in the local profile) |
| Sandbox | `sandbox-runner-pool.ts`, `sandbox-runner.ts`, `sandbox/` (`execution-manager.ts`, `execution-phases/`, stream and text limiting), `simulation-admission-controller.ts`, start semaphore, `Dockerfile.sandbox`, variables `SIMULATION_*` and `SANDBOX_*` |
| Contracts | Simulation messages of the WebSocket (`start_simulation`, pin and serial events of the server) |
| Client | `client/src/lib/runtime/host-mock-runtime.ts`, setting "Simulation engine", Legacy section in the user manual |
| Tests | Timing and pause tests of the mock (`tests/server/pause-resume-*.test.ts`, `timing-delay.test.ts`, `tests/integration/paused-run-budget.test.ts`), Docker gate part of the runtime sandbox |
| Operation | Simulation part of the [capacity model](CAPACITY_MODEL.md), pause budget, runtime sandbox in installer and deployment tests |

Staying: compile sandbox, compile worker pool, gateway, iframe API, parser,
and static I/O registry. The open point is in
[OPEN_POINTS.md](OPEN_POINTS.md) (HOSTMOCK-REMOVAL).

### Central configuration
- **Central configuration:** `server/config.ts` as the single source of truth
- **Environment variables:** Validated parsers with type safety
- **Course Content:** Config remains the source of truth for the default repository,
  default ref, and refresh TTL. A browser preference is only a
  request-scoped override for both optional capabilities and not a second
  server-wide configuration. Obsolete separate Tutor source variables are rejected
  as startup tombstones.
- **Status:** `server/config.ts` derives execution and
  gateway identity checking from the runtime profile. Former independent
  mode and compatibility switches
  are rejected. Current requirements are in `INSTALL_SERVER.md` and
  `SECURITY.md`.

## 📊 Metrics and observability

The UnoSim server collects the following metrics:

- **Sandbox runner:** Available, used, maximum runners
- **Compile slots:** Active, queued, maximum compilations
- **WebSocket sessions:** Connected, connecting clients
- **Serial output:** Bytes per second, drop rate
- **Pin states:** Changes per second, batch sizes

These metrics are available via `/api/status` and WebSocket events. `/api/health` checks only HTTP reachability; `/api/readiness` reports ready when all offered backends are ready (host mock: sandbox pool; browser emulation needs only the compiler on the server side). `/api/status` names the backends.

Browser runs measure in the worker: real-time factor, pin changes and characters per
second, discarded characters (telemetry about once per second). These values
stay in the browser (debug bar); the server does not see them.

## 🔄 Versioning and API contracts

- **REST API:** Versioning via `apiVersion`, the response header
  `X-UnoSim-API-Version`, and the optional request header `Accept-Version`; the
  current routes remain, for example, `/api/status`.
- **WebSocket:** Versioning via handshake messages
- **Worker protocol:** internal, versioned in the package (`protocolVersion` in
  `ready`); client and worker always come from the same build
- **Deprecation:** Legacy fields and API endpoints are marked with `@deprecated` and removed after 2 major releases

---

**See also:**
- [`adr/0001-authentication-and-gateway-contract.md`](adr/0001-authentication-and-gateway-contract.md) – original gateway contract
- [`adr/0008-optional-gateway-authentication.md`](adr/0008-optional-gateway-authentication.md) – user login at the gateway is optional
- [`adr/0004-repository-based-tutor-curriculum.md`](adr/0004-repository-based-tutor-curriculum.md) – historical Tutor pilot decision superseded by ADR 0006
- [`adr/0005-browser-scoped-external-examples.md`](adr/0005-browser-scoped-external-examples.md) – target architecture for dynamic External Examples
- [`adr/0006-unified-course-content-and-tutor-strategy.md`](adr/0006-unified-course-content-and-tutor-strategy.md) – current unified Course Content/Tutor contract
- [`../ssot/ssot_function_definition_CourseContent.md`](../ssot/ssot_function_definition_CourseContent.md) – normative Course Content contract
- [`../ssot/ssot_function_definition_ExternalExamples.md`](../ssot/ssot_function_definition_ExternalExamples.md) – domain Examples contract
- [CAPACITY_HISTORICAL_PHASE_3_4.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/CAPACITY_HISTORICAL_PHASE_3_4.md) – historical capacity measurement (Git history); current values in [`CAPACITY_MODEL.md`](CAPACITY_MODEL.md)
- [`TESTING_STANDARDS.md`](TESTING_STANDARDS.md) – test strategy and conventions

### Independent catalog paths for examples

The examples menu loads `/api/examples/builtin/catalog` (local
files from `public/examples`, BuiltInProvider) and `/api/examples` (the existing
shared catalog with external source resolution) in parallel. From the second
result it takes only external entries. Each group has its own loading, error, and
retry states; local examples do not wait for GitHub. A general example is a
single `<name>.ino` or a folder `<name>/` with `<name>.ino` and its `.h` files
(multi-file project, as in the Arduino IDE); only `libraries/` holds library
examples. The local response
changes neither the external selection nor the Tutor context. External
ref resolution uses the bounded SHA representation of GitHub, not
the full commit response.
