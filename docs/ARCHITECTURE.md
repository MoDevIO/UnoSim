# UnoSim Architekturübersicht

Status: current  
Zielrolle: architecture-overview

Diese Datei beschreibt die grundlegende Architektur von UnoSim mit Fokus auf Datenflüsse und Verantwortlichkeiten.

## Governance-Grenzen

- Dieses Dokument ist der aktuelle Architekturüberblick. Es beschreibt Komponenten, Datenflüsse, State Ownership und Betriebsmodell bewusst zusammenfassend.
- Verbindliche Detailentscheidungen bleiben in den ADRs: ursprünglicher
  Gateway-Vertrag in `adr/0001-authentication-and-gateway-contract.md` und
  optionale Benutzeranmeldung in
  `adr/0008-optional-gateway-authentication.md`, UnifiedScrollArea in
  `adr/0002-unified-scroll-area.md`, Skalierung/HA in
  `adr/0003-scalability-and-ha-model.md`, die historische
  Tutor-Pilotentscheidung in `adr/0004-repository-based-tutor-curriculum.md`,
  die dynamische Examples-Auswahl in
  `adr/0005-browser-scoped-external-examples.md` und der aktuelle
  Course-Content-/Tutor-Vertrag in
  `adr/0006-unified-course-content-and-tutor-strategy.md`.
- Die mastery-driven didaktische Phasenentscheidung ist in `adr/0007-mastery-driven-tutor-progression.md` normativ ergänzt.
- Als Entwurf (`Proposed`, noch nicht normativ) liegen
  `adr/0009-browser-emulation-runtime.md` (Browser-Emulation als Laufzeit,
  Host-Mock als Rückfallebene) und `adr/0010-compile-sandbox-and-flash-artifact.md`
  (Compile-Sandbox, Flash-Abbild, Build-Identität). Der Integrationsbranch
  `feature/browser-emulation` setzt sie um; dieses Dokument beschreibt den
  umgesetzten Stand. Bis zur Annahme können die Maintainer Entscheidungen
  daraus noch ändern.
- Externe iframe-API-Verträge liegen in `EXTERNAL_API.md`; Feature-Details liegen in den thematischen SSOT-Dateien unter `../ssot/`.
- Versionsverträge: REST `1.1.0` (`1.0.0` weiterhin akzeptiert; `Accept-Version`/`X-UnoSim-API-Version`), WebSocket `1.0.0` (`handshake.protocolVersion`, nur für Verbindungen mit `testRunId`) und iframe `postMessage` `1.5.0`; inkompatible Änderungen benötigen eine neue Major-Version und Migration.
- Neben normativer Dokumentation enthält der Tree als historisch oder nicht
  normativ gekennzeichnete Analysen, Pläne und Berichte (Kennzeichnung im
  Dokumentkopf). Sie beschreiben einen Stand oder eine Entscheidungsgrundlage,
  keinen Vertrag; maßgeblich bleiben dieses Dokument, die ADRs und die SSOTs.

## 📊 Datenfluss-Diagramm

```mermaid
graph TD
    A[Client/Browser] -->|REST /api/compile| B[UnoSim Server]
    B --> C[Arduino Compiler<br/>Docker: Compile-Sandbox]
    C -->|Artefakt: Flash-Abbild| A
    A -->|Artefakt, Befehle| W[Emulator im Web Worker<br/>@unosim/avr-emulator]
    W -->|Serial, Pins, Status| A
    A -.->|WebSocket, nur Host-Mock| B
    B -.->|Docker API| D[Sandbox Runner Pool]
    C -.->|Hex-Datei| D
    D -.->|Serial Output| B
```

Durchgezogen der Standardweg (Browser-Emulation), gestrichelt der Host-Mock
als Rückfallebene (nur Uno).

## 🏗️ Architekturkomponenten

### 1. Client (Frontend)
- **Verantwortung:** UI-Interaktion, WebSocket-Kommunikation, State-Management
- **Technologie:** React 18, TypeScript, Vite, TailwindCSS
- **Hauptkomponenten:**
  - `ArduinoSimulatorPage` – schlanker Seiteneinstieg; die Komposition liegt in `useArduinoSimulatorPage`
  - `useCompileAndRun` – Orchestrator für Compile→Start und State-Komposition
  - `useSimulatorExternalControl` – Externe Steuerung, Reconnect-Queue und Status-Events
  - `use-compile-controller.ts` – Compile-Mutation, Parser-/Registry-Updates und Compile-State
  - `use-simulation-controller.ts` – Simulation-Mutationen, WebSocket-Kommandos und Lifecycle
  - `use-ui-feedback-adapter.ts` – Toasts, Debug-Meldungen, Glitch- und Pin-Konflikt-Feedback
  - `useArduinoSimulatorPage` – Composition Root für ViewModels
  - `lib/runtime/` – Laufzeit-Schnittstelle `SimulationRuntime` mit den
    Umsetzungen `BrowserRuntime` (Worker, Überwachung, Übersetzung in die
    Nachrichten des WebSocket-Handlers) und `HostMockRuntime` (WebSocket),
    `RuntimeHub` (Browser-Backend und aktive Laufzeit eines Tabs),
    `run-commands.ts` (Befehle an die Laufzeit des aktuellen Laufs),
    `run-state.ts` (angezeigter Zustand, Besitzer ist der
    Simulations-Controller), Auswahlregeln
    (`runtime-selection.ts`, `board-selection.ts`, `runtime-config.ts`) und
    die Worker-Datei `emulator.worker.ts` (eigener Chunk, lädt erst beim
    ersten Browser-Start)
  - `lib/active-board.ts`, `lib/board-view.ts` – gewähltes Board und seine
    Ansicht (Grafiken je Board)

### 2. Emulationskern (`packages/avr-emulator`)
- **Verantwortung:** führt das Flash-Abbild eines kompilierten Sketches als
  AVR-Maschinencode aus; importiert nichts aus UnoSim
- **Technologie:** avr8js (exakt gepinnt, einzige Laufzeitabhängigkeit),
  TypeScript, privates Workspace-Paket `@unosim/avr-emulator`
- **Einstiege:** `.` (Emulator, Headless-Lauf), `./boards` (Pinbelegung ohne
  avr8js, auch im Server und in `shared/`), `./image` (HEX/ELF, Artefakt),
  `./protocol` (Worker-Protokoll ohne avr8js), `./worker` (Worker-Host)
- **Hauptkomponenten:** MCU-Profile (`mcu/`: ATmega328P, ATmega2560,
  ATtiny85 mit den Korrekturen an avr8js), Board-Hardware (`boards/`),
  Peripherie-Beobachtung (`io/`: Pins, PWM, ADC, serielle Ports samt
  Software-UART, Laufzeitfunde der I/O-Registry, Diagnosen), Zeitsteuerung
  (`runtime/`), Worker-Host mit Laufkennung und Heartbeat (`worker/`).
  Einzelheiten: [README des Pakets](../packages/avr-emulator/README.md),
  [SimulationRuntime-SSOT](../ssot/ssot_function_definition_SimulationRuntime.md)

### 3. Board-Katalog (`shared/boards.ts`)
- **Verantwortung:** Produktsicht der Boards: Name, FQBN, Core, angebotene
  Laufzeiten, Freigabestatus (`planned`, `preview`, `available`); die
  Hardware (Pins, MCU, Takt) kommt aus dem Emulationskern
- **Nutzer:** Compile-Route (FQBN-Allowlist), `GET /api/config`, Parser je
  Board (`shared/parsers/pin-context.ts`, `shared/board-pins.ts`), Tutor-Kontext,
  Client (Tools → Board). Vertrag: [Boards-SSOT](../ssot/ssot_function_definition_Boards.md)

### 4. UnoSim Server (Backend)
- **Verantwortung:** WebSocket-Server, REST-API, Compilation-Queue, Sandbox-Management
- **Technologie:** Node.js/Express, TypeScript, WebSocket (ws)
- **Hauptkomponenten:**
  - `routes/status.routes.ts` – Status- und Metriken-Endpunkte
  - `routes/simulation.ws.ts` – WebSocket-Registration und Komposition der Simulations-Handler
  - `routes/simulation/ws-message-router.ts` – Dekodierung, Validierung und Dispatch eingehender WebSocket-Nachrichten
  - `routes/simulation/ws-session-manager.ts` – Client-Session-State, Runner-Release und Worker-Total-Broadcasts
  - `routes/simulation/ws-output-buffer.ts` – Serial-Output-Batching und WebSocket-Sende-Helper
  - `services/compiler-with-fallback.ts` – Compilation mit Fallback-Mechanismus
  - `services/sandbox-runner-pool.ts` – Pool für Docker-Sandboxen
  - `services/sandbox-runner.ts` – Einzelne Sandbox-Instanz

### 5. Arduino Compiler
- **Verantwortung:** Sketch-Kompilierung, Header-Verarbeitung, Cache-Management
- **Technologie:** arduino-cli, im Docker-Profil in der Compile-Sandbox, lokal im Backend
- **Hauptkomponenten:**
  - `services/arduino-compiler.ts` – Haupt-Compiler-Logik
  - `services/compiler-with-fallback.ts` – Fallback-Mechanismus für Compilation
  - Cache: ein In-Memory-Ergebniscache der Route (ohne HEX) und ein
    Festplatten-Cache für HEX und Compiler-Ausgabe. Beide sind über die
    Sketch-Identität aus Code, Headern, Entry-File und FQBN adressiert;
    Worker-Pool und direkter Compiler teilen dieselben Einträge. Über die
    Gültigkeit entscheidet der Compiler: Er prüft seine Einträge gegen die
    vollständige Build-Identität (ADR 0010, E15), und der Ergebniscache der
    Route trägt dessen Build-Umgebung (`buildEnvironmentId`: Toolchain,
    Bibliotheken, Build-Optionen, Artefaktformat) im Schlüssel. Die
    Toolchain-Abfrage gilt fünf Minuten; gleichzeitige Aufrufer teilen eine
    laufende Abfrage.
  - Wo `arduino-cli` läuft, wählt `services/compiler/toolchain.ts` je Profil:
    lokal im Backend (`compiler/cli-runner.ts`), im Docker-Profil je Compile
    in einem Container des Images `unosim-compile-sandbox`
    (`compiler/sandboxed-cli-runner.ts`, `Dockerfile.compile-sandbox`; ohne
    Netz, Sketch read-only, Ergebnis gerahmt über stdout). Compile und
    Toolchain-Abfragen der Build-Identität gehen über denselben Weg. Beide Wege
    teilen die Auswertung der CLI-Ausgabe (`interpretCliRun`). Includes
    außerhalb des eingereichten Projekts (absolut, `..`, berechnet) werden vor
    dem Compile abgewiesen; das HEX verlässt den Server nicht, das Artefakt
    (Flash-Abbild) geht an den anfragenden Browser. Siehe [SECURITY.md](SECURITY.md).
  - Kapazität: Im Docker-Betrieb begrenzt der Worker-Pool (höchstens 8 Worker,
    höchstens 500 wartende Compiles, 30 s Wartezeit) und antwortet bei
    Erschöpfung mit `503 SYSTEM_BUSY`; abgestürzte Worker werden mit Backoff neu
    gestartet. Lokal und als Fallback bei ausgefallenem Pool begrenzt der
    Gatekeeper (`COMPILE_MAX_CONCURRENT`).

### 6. Sandbox Runner Pool (nur Host-Mock)
- **Verantwortung:** Verwaltung von Runner-Leases und Docker-Containern für die Sketch-Ausführung des Host-Mocks
- **Technologie:** Docker-API und pro Ausführung kurzlebige Sandbox-Container. Node.js Worker Threads gehören zum Compiler Worker Pool, nicht zum Runner-Pool.
- **Hauptmerkmale:**
  - **Runner-Pool:** Vorgehaltene Runner-Objekte; Sandbox-Container werden pro Ausführung gestartet und anschließend bereinigt.
  - **Wiederverwendung:** Jeder Lauf trägt eine Generation und ein Abbruchsignal. Ein gestoppter Lauf, der noch auf einen Start-Slot wartet, startet nicht mehr und berührt den Folgelauf auf demselben Runner nicht; Ereignisse eines ersetzten Kindprozesses werden verworfen. Den Reset vor der Wiederverwendung besitzt der Runner (`resetForReuse`).
  - **Verwaiste Container:** Jeder Sandbox-Container trägt das Label `unosim.owner` – `instance.<UNOSIM_INSTANCE_ID>` (Compose: `unosim-server`) oder ohne ID `<host>:<pid>`. Beim Start und am Ende eines geordneten Shutdowns entfernt das Backend die Container dieses Owners, auch nach Absturz oder Redeploy; Container anderer Owner bleiben unberührt.
  - **Shutdown:** Runner werden parallel (höchstens 8) und je Runner höchstens 6 s lang gestoppt, danach entfernt ein Label-Sweep Reste; Compose gibt dem Backend 15 s vor SIGKILL.
  - **Harte Lebensdauer:** `timeout --signal=KILL` beendet jede laufende Sandbox nach `SANDBOX_MAX_LIFETIME_SECONDS` (Standard 7200 s Wanduhrzeit), unabhängig vom Backend. `docker pause` friert diesen Timer ein; pausierte Läufe beendet deshalb das Backend nach insgesamt `SIMULATION_MAX_PAUSED_SECONDS` (Standard 600 s) Pausenzeit und gibt Runner, Admission und Container frei. Einen Inaktivitäts-Timeout für laufende Simulationen gibt es bewusst nicht: Ein Lauf hält seinen Slot höchstens bis zum Lauf-Timeout (Standard 60 s, Client-Maximum 300 s), und ein Sketch ohne Eingaben ist legitim aktiv.
  - **Isolation:** Jeder Sketch läuft in eigenem Container
  - **Ressourcenkontrolle:** CPU/Memory/PID-Limits pro Container

### 7. Execution pipeline (nur Host-Mock)
- **Verantwortung:** Sandbox-Lifecycle, Compile-Gatekeeping, Stream-Verarbeitung
- **Technologie:** TypeScript, Dependency-Injection via Context-Objekte
- **Extrahierte Phasen:**
  - `server/services/sandbox/execution-phases/prepare-phase.ts` – Compilation mit Gatekeeper
  - Weitere Phasen kapseln Cleanup, Timeout, Stream und Start

### 8. Parser-Module
- **Verantwortung:** Arduino C++ Code-Analyse, I/O-Registry, Hardware-Kompatibilität
- **Technologie:** TypeScript, funktionale Parser-Kombinatoren
- **Extrahierte Module:**
  - `shared/parsers/hardware-compatibility-parser.ts` – Pin-Konflikte, Pull-Up/Pull-Down Erkennung
  - `shared/parsers/pin-conflicts-parser.ts` – Pin-Mehrfachverwendung, Konfliktdetektion
  - `shared/parsers/structure-parser.ts` – Setup/Loop-Struktur, Funktionsdefinitionen
  - `shared/parsers/performance-parser.ts` – Timing-kritische Muster, delay()-Erkennung
  - `shared/parsers/serial-configuration-parser.ts` – Baud-Rate, Serial-Konfiguration

### Statische I/O-Analyse

Die statische Pin-/I/O-Analyse wird zentral durch `analyzeStaticIO(code)` in
`shared/io-registry-parser.ts` erzeugt. `CodeParser.parseAll()` erzeugt dieses
Ergebnis einmal und übergibt es an die Hardware- und Konfliktparser; die
Registry der Seite entsteht projektweit über `parseStaticIORegistryProject()`.
Nicht eindeutig statisch auflösbare Fälle bleiben konservativ ungelöst und
können weiterhin nur durch die Runtime-Erkennung sichtbar werden.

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

The old separate Tutor source is superseded. The in-tree curriculum files are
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

## 🔄 Datenflüsse im Detail

### Compile-Flow
1. Client sendet Code an Server via REST (`/api/compile`)
2. Server leitet an Compiler weiter (mit Fallback-Mechanismus)
3. Compiler kompiliert Code zu Artefakten/Diagnosen (mit Cache); im
   Docker-Profil läuft `arduino-cli` in der Compile-Sandbox
4. REST-Compile liefert das Compile-Ergebnis an den Client zurück, bei Erfolg
   mit dem Feld `artifact` (Flash-Abbild, Board, SHA-256, Symbole,
   `buildId`); das HEX verlässt den Server nicht

Der Host-Mock nutzt denselben Compilerpfad in der Prepare-Phase, startet den
Runner aber über den WebSocket-Simulationsfluss.

### Simulation-Flow (Browser-Emulation, Standard)
1. Client kompiliert (Compile-Flow) und hält das Artefakt des letzten Builds
2. `RuntimeHub` wählt die Laufzeit (Nutzerwahl → Server-Standard → erste
   nutzbare) und lädt beim ersten Browser-Start den Worker
3. `BrowserRuntime` sendet `load` mit dem Flash-Abbild, nach `ready` `start`;
   jeder Befehl trägt eine Laufkennung (`runId`), Ereignisse anderer Läufe
   werden verworfen
4. Der Worker emuliert in Echtzeit und sendet gebündelt Serial-, Pin-,
   Status- und Laufzeitereignisse sowie etwa alle 500 ms einen Heartbeat
5. `BrowserRuntime` übersetzt sie in die Nachrichten des WebSocket-Handlers;
   die UI wertet beide Laufzeiten gleich aus
6. Pause, Reset, serielle Eingabe und Pinwerte gehen als Befehle an den
   Worker; der Lauf übersteht einen Verbindungsverlust zum Server

### Simulation-Flow (Host-Mock, Rückfallebene)
1. Client sendet `start_simulation` via WebSocket
2. Server validiert Session und acquired Runner aus Pool
3. ExecutionManager startet Prepare-Phase (Compilation mit Gatekeeper)
4. Bei Erfolg: Runner führt Sketch aus und streamt Serial Output
5. Client empfängt Serial Output und aktualisiert UI
6. Bei `pause_simulation` oder `stop_simulation`: Runner wird gestoppt/returned

### Status-Flow
1. Client fragt `/api/status` ab; einfache Health-Probes nutzen `/api/health`, Compose-Readiness nutzt `/api/readiness`
2. Server aggregiert Metriken von:
   - Sandbox Runner Pool (verfügbare/genutzte Runner)
   - Compile-Kapazität (Worker-Pool im Docker-Betrieb, sonst Gatekeeper) und Sandbox-Start-Slots
   - Server-Konfiguration (zentral in `server/config.ts`)
3. Client zeigt Status in Header an

## 📌 Verantwortlichkeiten (State Ownership)

| Komponente | Verantwortung |
|-----------|---------------|
| `ArduinoSimulatorPage` | UI-State und ViewModel-Komposition |
| `useCompileAndRun` | Props-Merging, State-Komposition und Compile→Start-Orchestrierung |
| `use-compile-controller.ts` | Compile-Mutation, Compile-State, Parser-Messages und I/O-Registry |
| `use-simulation-controller.ts` | Simulation-State, Start/Stop/Pause/Resume und WebSocket-Sendelogik |
| `use-ui-feedback-adapter.ts` | UI-Seiteneffekte für Toasts, Debug-Ausgaben und Konfliktwarnungen |
| `useArduinoSimulatorPage` | Composition Root für Hook-Wiring, State-Derivation und UI-Seiten-Effekte |
| `useSimulatorExternalControl` | Externe API, Reconnect-Queue und Simulation-/Server-Status-Events |
| `simulation.ws.ts` | WebSocket-Registration, Handler-Komposition und Simulations-Orchestrierung |
| `ws-message-router.ts` | Raw-Message-Konvertierung, Protokollvalidierung und Handler-Dispatch |
| `ws-session-manager.ts` | Client-Session-State, Runner-Cleanup und Worker-Total-Broadcasts |
| `ws-output-buffer.ts` | Serial-Output-Batching und sichere WebSocket-Ausgabe |
| `sandbox-runner-pool.ts` | Runner-Lebenszyklus und Pool-Management |
| `arduino-compiler.ts` | Compilation und Cache-Logik |
| `RuntimeHub` | aktive Laufzeit eines Tabs, Wechsel nur im Leerlauf, Zustellung der Browser-Ereignisse |
| `BrowserRuntime` | Worker-Lebenszyklus, Laufkennung, Fristen und Heartbeat-Überwachung |
| `WorkerHost` (Paket) | Maschine im Worker, Zeitsteuerung, Bestätigungen, EEPROM je Board über Läufe |
| `shared/boards.ts` | Board-Katalog, angebotene Boards, FQBN-Allowlist |
| `lib/active-board.ts` | gewähltes Board für Pin-Store, Registry-Tabelle und Sketch-Analyse |
| Browser Settings | optionale, nur lokal persistierte Course-Content-Auswahl für Examples und Tutor |
| Course Content API | Ermittlung von Default oder request-scoped Browser-Override, immutable Revision und capability-scoped Status |
| `ExamplesRepository` / Course snapshot | gemeinsamer Repository-/Ref-Source-Cache, immutable Revision-Snapshots, Examples-Kernvalidierung, optionaler Tutor-Bundle-Status und atomare LKG-Aktivierung |
| Tutor planning path | `EffectiveTutorStrategy`, fact-grounded topic selection, deterministic planning und Built-in-Fallback |

`ArduinoSimulatorPageState` wird für die Page-Übergabe in sieben fachliche
ViewModels gegliedert:

| ViewModel | Inhalt |
|-----------|--------|
| `compile` | Compile-Status, Compile-Aktionen und Compiler-Panel-Zustand |
| `simulation` | Start/Stop/Pause/Resume, Simulation-Status und Timeout |
| `serial` | Serial-Ausgabe, Eingabe, View-Modus und Aktivitätsanzeigen |
| `pins` | Pin-Zustände, Pin-Monitor und Analog-/Digital-Steuerung |
| `files` | Tabs, Dateiaktionen, Editorbefehle und Datei-Input |
| `connection` | Backend-/WebSocket-Status, Worker- und Telemetriedaten |
| `layout` | Responsive Layout, Slots, Panel-Refs und globale UI-Aktionen |

## 🔒 Sicherheits- und Betriebsmodell

Der Gateway-Vertrag ist in ADR 0001
(`adr/0001-authentication-and-gateway-contract.md`) festgehalten; ADR 0008
(`adr/0008-optional-gateway-authentication.md`) präzisiert, dass
Benutzeranmeldung optional ist. Die folgenden Punkte sind eine
Architektur-Zusammenfassung und ersetzen die ADRs nicht.

### Browser-Laufzeit
- **Ausführung beim Nutzer:** Ein Browser-Lauf führt AVR-Maschinencode in
  avr8js in einem Web Worker aus. Der Sketch-Code wird interpretiert, nicht
  als JavaScript ausgeführt, und hat keinen Zugriff auf DOM, Netz oder
  Speicher der Seite. Er belastet nur den Tab des Nutzers, keine
  Server-Ressourcen.
- **Grenzen:** Fristen und Heartbeat im Hauptthread, Laufzeitgrenze 1–300 s
  ohne Pausen, begrenzte serielle Puffer, Prüfung des Artefakts beim Laden
  (Board, Größe, SHA-256). Einzelheiten: [SECURITY.md](SECURITY.md)

### Sandbox-Sicherheit (Host-Mock und Compile)
- **Isolation:** Jeder Host-Mock-Lauf und im Docker-Profil jeder Compile läuft in eigenem Docker-Container
- **Ressourcenlimits:** CPU, Memory, PID-Limits pro Container
- **Dateisystem:** Read-only Root-Dateisystem; read-only `/sandbox`-Bind-Mount für Sketch und Build-Quellen; beschreibbares `/sandbox-work`-tmpfs für Binary und relative Laufzeitdateien, begrenzt auf 64 MiB und 4096 Inodes; beschreibbares, auf 64 MiB begrenztes `noexec`-`/tmp`-tmpfs
- **Timeouts:** Laufzeit pro Simulation standardmäßig 60 Sekunden, je Start 1–300 Sekunden

### WebSocket-Sicherheit
- **Gateway-Identität:** Docker-Modus verlangt gültige `X-UnoSim-*`-Header;
  das Gateway darf eine Benutzeranmeldung verlangen oder den Subject aus der
  Client-IP ableiten (ADR 0008)
- **Origin-Check:** Im Gateway-Modus nur exakt erlaubte Origins; lokal zusätzlich derselbe Host. Der Check ersetzt keine Gateway-Identität.
- **Rate-Limiting:** Simulationsstarts pro Identität; alle Nachrichten einer Verbindung über einen Token-Bucket (500/s, Burst 1000, Überschuss wird verworfen); höchstens 1 MiB ausstehende Sketch-Eingabe
- **Ein Lebenszyklus pro Verbindung:** Eine WebSocket-Verbindung hält höchstens eine wartende, laufende oder pausierte Simulation. Ein weiterer Start wird mit `SIMULATION_ALREADY_ACTIVE` abgelehnt; ein Start direkt nach Stop wartet, bis Runner und Reservierung des vorigen Laufs freigegeben sind. Mehrere Verbindungen derselben Identität bleiben bis zum Limit pro Identität parallel möglich.
- **Heartbeat:** Ping alle 30 Sekunden (`WS_HEARTBEAT_INTERVAL_MS`); eine Verbindung ohne Pong wird getrennt und gibt Runner und Reservierung frei
- **Isolation:** Der Kompatibilitäts-Fallback für `start_simulation` ohne `code` nutzt nur den zuletzt kompilierten Code derselben Identität

### Runtime-Profile

- **Lokale Entwicklung (`UNOSIM_SERVER_MODE=local`):** Backend und
  Kompilierung laufen auf der Entwicklungsmaschine; Sketches laufen
  standardmäßig im Emulator im Browser, der Host-Mock als Rückfall als
  nativer Prozess. Eine lokale Session identifiziert den einzelnen
  vertrauenswürdigen Entwickler. Docker wird nicht verwendet.
- **Docker (`UNOSIM_SERVER_MODE=docker`):** Backend läuft im Container, jeder
  Compile in einer kurzlebigen Compile-Sandbox und jede Simulation des
  Host-Mocks in einer kurzlebigen Docker-Sandbox; Browser-Läufe brauchen keine
  Server-Sandbox. Ein vertrauenswürdiges Gateway ist verpflichtend;
  Benutzeranmeldung ist optional. Dockerfehler führen nicht zu lokaler
  Ausführung.
- **Docker-Testprofil:** Nur `NODE_ENV=test` darf mit
  `UNOSIM_DOCKER_TEST_BYPASS_GATEWAY=1` die externe Gateway-Identität
  ersetzen. Sandbox-Ausführung und Docker-Readiness bleiben aktiv.

### Host-Mock als Rückfallebene

Seit [ADR 0009](adr/0009-browser-emulation-runtime.md) (E9) ist die Emulation
im Browser die Laufzeit; der Host-Mock (Sketch als nativer Prozess gegen
einen Arduino-Mock, Steuerung über den WebSocket) bleibt bis zu einer eigenen
Entscheidung als Rückfallebene erhalten, nur für den Uno.

**Rückfall im Betrieb** (ohne Datenmigration; der Server speichert keine
Sketches):

| Wer | Weg | Wirkung |
|---|---|---|
| Betreiber | `UNOSIM_DEFAULT_RUNTIME=host-mock`, Neustart | neue Läufe starten im Host-Mock, „Emulation“ bleibt wählbar |
| Betreiber | `browser` aus `UNOSIM_RUNTIME_BACKENDS` entfernen, Neustart | nur noch Host-Mock; Boards ohne Host-Mock (Nano, Mega 2560, ATtiny85) werden nicht mehr angeboten |
| Nutzer | **File → Settings → Simulation engine → Legacy** | gilt ab dem nächsten Start, nur für den Uno |
| Betreiber | V1-Image (v1.0.1) wieder ausrollen | ganze Rückkehr ohne Änderung an `.env` und `storage/`; zurück auf V2 ebenso |

**Kriterien für den Abbau.** Der Host-Mock wird frühestens nach `v2.0.0`
entfernt, und nur mit einer eigenen ADR, wenn beide Bedingungen gelten:

1. Ein Semester Unterricht auf dem Release ohne Rückfall: Kein Betreiber hat
   `UNOSIM_DEFAULT_RUNTIME=host-mock` gesetzt oder `browser` abgeschaltet, um
   einen Fehler der Emulation zu umgehen, und kein offener Befund verlangt
   „Legacy“ als Ausweg.
2. Der Referenzkorpus (`tests/fixtures/runtime-corpus/`) ist über dieses
   Semester stabil grün, Ausnahmen der Klasse `hardware` sind ausgewiesen und
   nicht gewachsen.

Die ADR prüft außerdem, ob Einbettungen oder Werkzeuge den Simulationsteil
des WebSockets `1.0.0` direkt nutzen; die iframe-API hängt nicht daran.

**Umfang des Abbaus**, damit die spätere ADR ihn nicht neu ermitteln muss:

| Bereich | Bestandteile |
|---|---|
| Laufzeit im Server | `server/services/arduino-mock.ts`, `sketch-file-builder.ts`, `sketch-prototypes.ts`, `local-compiler.ts` (g++ im lokalen Profil) |
| Sandbox | `sandbox-runner-pool.ts`, `sandbox-runner.ts`, `sandbox/` (`execution-manager.ts`, `execution-phases/`, Stream- und Textbegrenzung), `simulation-admission-controller.ts`, Start-Semaphore, `Dockerfile.sandbox`, Variablen `SIMULATION_*` und `SANDBOX_*` |
| Verträge | Simulationsnachrichten des WebSockets (`start_simulation`, Pin- und Serial-Ereignisse des Servers) |
| Client | `client/src/lib/runtime/host-mock-runtime.ts`, Einstellung „Simulation engine“, Legacy-Abschnitt im Benutzerhandbuch |
| Tests | Timing- und Pausetests des Mocks (`tests/server/pause-resume-*.test.ts`, `timing-delay.test.ts`, `tests/integration/paused-run-budget.test.ts`), Docker-Gate-Teil der Laufzeit-Sandbox |
| Betrieb | Simulationsteil des [Kapazitätsmodells](CAPACITY_MODEL.md), Pausenbudget, Laufzeit-Sandbox in Installer und Deployment-Tests |

Bleiben: Compile-Sandbox, Compile-Worker-Pool, Gateway, iframe-API, Parser
und statische I/O-Registry. Der offene Punkt steht in
[OPEN_POINTS.md](OPEN_POINTS.md) (HOSTMOCK-REMOVAL).

### Zentrale Konfiguration
- **Zentrale Konfiguration:** `server/config.ts` als Single Source of Truth
- **Environment-Variablen:** Validierte Parser mit Type-Safety
- **Course Content:** Config bleibt Source of Truth für Default-Repository,
  Default-Ref und Refresh-TTL. Eine Browserpräferenz ist nur ein
  request-scoped Override für beide optionalen Fähigkeiten und keine zweite
  serverweite Konfiguration. Obsolete separate Tutor-Source-Variablen werden
  als Startup-Tombstones abgelehnt.
- **Status:** `server/config.ts` leitet Ausführung und
  Gateway-Identitätsprüfung aus dem Runtime-Profil ab. Frühere unabhängige
  Mode- und Compatibility-Schalter
  werden abgelehnt. Aktuelle Anforderungen stehen in `INSTALL_SERVER.md` und
  `SECURITY.md`.

## 📊 Metriken und Observability

Der UnoSim Server sammelt folgende Metriken:

- **Sandbox Runner:** Verfügbare, genutzte, maximale Runner
- **Compile Slots:** Aktive, queued, maximale Compilations
- **WebSocket Sessions:** Verbundene, verbindende Clients
- **Serial Output:** Bytes pro Sekunde, Drop-Rate
- **Pin States:** Änderungen pro Sekunde, Batch-Größen

Diese Metriken sind über `/api/status` und WebSocket-Events verfügbar. `/api/health` prüft nur die HTTP-Erreichbarkeit; `/api/readiness` meldet bereit, wenn alle angebotenen Backends bereit sind (Host-Mock: Sandbox-Pool; Browser-Emulation braucht serverseitig nur den Compiler). `/api/status` nennt die Backends.

Browser-Läufe messen im Worker: Echtzeitfaktor, Pinwechsel und Zeichen je
Sekunde, verworfene Zeichen (Telemetrie etwa einmal je Sekunde). Diese Werte
bleiben im Browser (Debug-Leiste), der Server sieht sie nicht.

## 🔄 Versionierung und API-Kontrakte

- **REST API:** Versionierung über `apiVersion`, den Response-Header
  `X-UnoSim-API-Version` und den optionalen Request-Header `Accept-Version`; die
  aktuellen Routen bleiben beispielsweise `/api/status`.
- **WebSocket:** Versionierung über Handshake-Nachrichten
- **Worker-Protokoll:** intern, versioniert im Paket (`protocolVersion` in
  `ready`); Client und Worker kommen immer aus demselben Build
- **Deprecation:** Legacy-Felder und API-Endpunkte werden mit `@deprecated` markiert und nach 2 Major-Releases entfernt

---

**Siehe auch:**
- [`adr/0001-authentication-and-gateway-contract.md`](adr/0001-authentication-and-gateway-contract.md) – ursprünglicher Gateway-Vertrag
- [`adr/0008-optional-gateway-authentication.md`](adr/0008-optional-gateway-authentication.md) – Benutzeranmeldung am Gateway ist optional
- [`adr/0004-repository-based-tutor-curriculum.md`](adr/0004-repository-based-tutor-curriculum.md) – historische, durch ADR 0006 supersedierte Tutor-Pilotentscheidung
- [`adr/0005-browser-scoped-external-examples.md`](adr/0005-browser-scoped-external-examples.md) – Zielarchitektur für dynamische External Examples
- [`adr/0006-unified-course-content-and-tutor-strategy.md`](adr/0006-unified-course-content-and-tutor-strategy.md) – aktueller einheitlicher Course-Content-/Tutor-Vertrag
- [`../ssot/ssot_function_definition_CourseContent.md`](../ssot/ssot_function_definition_CourseContent.md) – Normativer Course-Content-Vertrag
- [`../ssot/ssot_function_definition_ExternalExamples.md`](../ssot/ssot_function_definition_ExternalExamples.md) – Fachlicher Examples-Vertrag
- [`CAPACITY_HISTORICAL_PHASE_3_4.md`](CAPACITY_HISTORICAL_PHASE_3_4.md) – historische Kapazitätsmessung; aktuelle Werte in [`CAPACITY_MODEL.md`](CAPACITY_MODEL.md)
- [`TESTING_STANDARDS.md`](TESTING_STANDARDS.md) – Teststrategie und -konventionen

### Unabhängige Katalogwege für Beispiele

Das Beispiele-Menü lädt parallel `/api/examples/builtin/catalog` (lokale
Dateien aus `public/examples`, BuiltInProvider) und `/api/examples` (bisheriger
gemeinsamer Katalog mit externer Source-Auflösung). Es übernimmt aus dem zweiten
Ergebnis nur externe Einträge. Jede Gruppe hat eigene Lade-, Fehler- und
Retry-Zustände; lokale Beispiele warten nicht auf GitHub. Die lokale Antwort
verändert weder die externe Auswahl noch den Tutor-Kontext. Externe
Ref-Auflösung verwendet die begrenzte SHA-Repräsentation von GitHub, nicht
die vollständige Commit-Antwort.
