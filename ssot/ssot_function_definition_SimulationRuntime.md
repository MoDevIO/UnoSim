# Funktionsbeschreibung: Simulations-Laufzeit (Emulationskern)

Status: current  
Zielrolle: feature-contract  
Ziel-SSOT für die Laufzeit des Emulationskerns `@unosim/avr-emulator`: Diagnosen und ihre Grenzen sowie Befehle und Ereignisse zwischen UI und Worker, Worker-Host und Headless-Lauf. Zeitmodell, Speichermodell, Überwachung des Workers und Modellannahmen kommen mit den Paketen P3.1 und P3.2 des Umsetzungsplans hinzu. Der Plan ist nicht normativ und wird nach Abschluss gelöscht; dieses Dokument gilt für das, was der Code umsetzt, und [ADR 0009](../docs/adr/0009-browser-emulation-runtime.md) hält die Entscheidungen fest.

## Governance-Grenzen

- Das Dokument beschreibt Verhalten des Pakets `packages/avr-emulator/`. Das Paket importiert nichts aus UnoSim.
- Die Anzeige der Diagnosen (Systemzeile, Debug-Konsole) und ihre Texte gehören zur UI und zu `docs/USER_GUIDE.md`; das Paket liefert strukturierte Ereignisse.
- Tests ergänzen `docs/TESTING_STANDARDS.md`.

## 1. Diagnosen

Der Emulator meldet genau fünf Fälle. Abruf: `emulator.takeDiagnostics()` liefert die Ereignisse seit dem letzten Aufruf, jedes mit `kind`, den Angaben des Falls und `simTimeMs`.

| `kind` | Bedingung | Angaben |
|---|---|---|
| `stack-overflow` | SP liegt unter `__bss_end` (`region: "bss"`) oder, falls `malloc` gelinkt ist und `__brkval` ungleich 0 ist, unter `__brkval` (`region: "heap"`) | `sp`, `limit` (Datenraumadressen) |
| `pc-out-of-program` | PC liegt hinter dem letzten programmierten Wort des Abbilds (gelöschter Flash) | `pc`, `programBytes` (Byteadressen) |
| `watchdog-reset` | Der Watchdog löst einen Reset aus (WDE gesetzt, WDIE nicht) | – |
| `sleep-interrupts-disabled` | `SLEEP` wird bei gesetztem SE-Bit und gelöschtem globalem Interrupt-Flag ausgeführt | `pc` (Byteadresse) |
| `serial-input-discarded` | Serielle Eingabe traf ein, während der USART-Empfänger aus war (vor `Serial.begin()` oder nach `Serial.end()`); die Bytes sind verloren, wie am echten Uno | `port`, `bytes` (Anzahl der verworfenen Bytes der Lage) |

### 1.1 Zeitpunkt der Prüfung

- Stack und PC werden am Ende jedes Rechenabschnitts (4000 Takte) geprüft; der Stack zusätzlich bei jedem Schreibzugriff auf SPL.
- `PUSH`, `CALL` und Interrupts ändern SP in avr8js ohne Hook. **Ein Überlauf, der vor der nächsten Prüfung zurückgeht, bleibt unerkannt.**
- `SLEEP` wird nur geprüft, solange das SE-Bit gesetzt ist (davor ist `SLEEP` wirkungslos).
- Ohne das Symbol `__bss_end` im ELF des Abbilds entfällt die Stack-Prüfung. `__brkval` fehlt, solange `malloc` nicht gelinkt ist; dann gilt nur `.bss`.

### 1.2 Wiederholung

Eine Bedingung wird einmal gemeldet und erst wieder, nachdem sie geendet hat (Stack über der Grenze, PC im Programm, SE gelöscht). Ein Watchdog-Reset wird bei jedem Reset erkannt. Gleiche Diagnosen desselben Laufs erscheinen höchstens einmal je simulierter Sekunde. Ausnahme `serial-input-discarded`: einmal je Lage und Port, erneut erst nachdem der Empfänger zwischendurch aktiv war (nie je Byte, nie als Serial-Ausgabe). Sinngemäße Anzeige: „Serielle Eingabe verworfen, weil der Empfänger noch nicht aktiv war (`Serial.begin()` ist noch nicht gelaufen).“

### 1.3 Watchdog-Reset

avr8js setzt beim Watchdog-Reset nur PC und SP zurück. Der Emulator baut deshalb, wie bei der RESET-Taste, eine neue Maschine aus demselben Abbild auf: EEPROM, äußere Pegel und Spannungen bleiben, Seriell-Eingaben, die noch nicht empfangen wurden, gehen verloren. Die simulierte Zeit läuft weiter.

### 1.4 Nicht erkannt

Schreibzugriffe über Arraygrenzen, Zugriffe auf freigegebenen Speicher, Heap-Fragmentierung und Zeiger, die in I/O-Register schreiben, wirken wie am echten Board und werden nicht gemeldet. `SLEEP` hält die CPU in der Simulation nicht an (avr8js setzt den Befehl nicht um); die Diagnose nennt nur den Fall mit gesperrten Interrupts.

## 2. Befehle und Ereignisse (Worker ↔ UI)

Typen: `Command`, `WorkerEvent`, `RunEvent` in `packages/avr-emulator/src/protocol/messages.ts`; Protokollversion `PROTOCOL_VERSION = 1` (steht in `ready`). Das Paket enthält die Typen, die Prüfung eingehender Befehle, die Bündelung und die UI-seitige Laufverwaltung; der Worker selbst (P1.12) und die Überwachung von außen (P3.2) setzen darauf auf.

### 2.1 Laufkennung

Der Hauptthread vergibt eine aufsteigende `runId` (`RunGate.runIdFor`). `load`, `start` und `reset` beginnen eine neue `runId`, alle übrigen Befehle tragen die aktuelle. Jedes Ereignis trägt die `runId` seines Laufs. `RunGate.accept` verwirft Ereignisse mit anderer `runId`; `RunGate.end()` (stop) beendet den Lauf in der UI sofort, spätere Ereignisse des Laufs fallen weg. Der Zustand `running`/`paused` gilt in der UI erst mit der `status`-Bestätigung zur aktuellen `runId`.

### 2.2 Befehle

| Befehl | Felder | Grenzen |
|---|---|---|
| `load` | `board` (gewählt), `artifactBoard`, `buildId`, `sha256`, `flash` (`ArrayBuffer`), `symbols` | bekannte Boards, `buildId` 1–256 Zeichen, `sha256` 64 Hexziffern, Flash 1 Byte bis 256 KiB |
| `start` | `timeoutMs`, optional `serialBaud` | 1000–300000 (1–300 s, E8); `serialBaud` 300–1000000 ganzzahlig: Rate, mit der ein Software-UART (ATtiny85) dekodiert, bis die Leitung die des Sketches zeigt (der Client sendet das Literal aus `Serial.begin()`); Hardware-USARTs ignorieren sie |
| `pause`, `resume`, `stop`, `reset` | – | – |
| `serialIn` | `port`, `text` | Port 0–3, 1 bis 4096 Byte UTF-8 |
| `setDigital` | `pin`, `level` | Pin 0–255, Pegel 0 oder 1 |
| `setAnalog` | `pin`, `value` | Pin 0–255, Wert 0–1023 ganzzahlig |

`parseCommand` prüft jede eingehende Nachricht; unbekannte Typen, fehlende oder falsche Felder und Werte außerhalb der Grenzen werden verworfen. Unbekannte Zusatzfelder werden ignoriert. Ob ein Pin zum Board gehört, prüft der Host.

### 2.3 Ereignisse

`ready` (Protokollversion, Board, `buildId`), `heartbeat` (simulierte Zeit), `status` (`running`, `paused`, `stopped`, Grund), `serial` (Port, Text), `pins` (letzter Zustand je geänderter Pin, Zähler), `usage`, `telemetry`, `diagnostic` (Abschnitt 1), `fault`.

### 2.4 Bündelung (`EventBatcher`)

- Höchstens eine Gruppe je 1/60 s; was dazwischen anfällt, wartet und geht nicht verloren (außer durch die Grenzen unten).
- Pins: letzter Zustand je Pin, `changeCount` summiert. Serial: je Port zusammenhängender Text; Reihenfolge von Serial, Diagnosen und Status bleibt erhalten, Pins und `usage` folgen am Ende der Gruppe.
- Telemetrie höchstens einmal je Sekunde: simulierte Zeit, Echtzeitfaktor, Pin-Änderungen und Serial-Zeichen je Sekunde, verworfene Serial-Zeichen.
- Schutz der UI: Serial-Text, der über 256 Ki wartende Zeichen hinausgeht, wird verworfen und in `serialCharsDropped` gezählt; ein Serial-Ereignis trägt höchstens 32 Ki Zeichen; höchstens 1000 wartende Status- und Diagnoseeinträge.

## 3. Worker-Host

`WorkerHost` (`packages/avr-emulator/src/worker/host.ts`, Einstieg `@unosim/avr-emulator/worker`, Verdrahtung `installWorker`) setzt die Befehle um. Er bleibt zwischen Läufen bestehen; `load` ersetzt die Maschine.

- **Prüfung:** Jede Nachricht geht durch `parseCommand`. Ungültige Nachrichten und Befehle mit anderer `runId` als der des laufenden Laufs werden verworfen; `load`, `start` und `reset` müssen eine höhere `runId` tragen als die bisherige.
- **`load`:** Wegen `artifactBoard ≠ board` (Artefakt für ein anderes Board als das gewählte) oder bei ungültigem Abbild (Größe, SHA-256) antwortet der Host mit `fault` und `status stopped` (Grund `fault`). Sonst baut er die Maschine auf und sendet `ready`. Das Timeout gilt ab `start`.
- **Bestätigungen:** `start` und `resume` → `status running`; `pause` → `status paused`; `stop` → `status stopped` (Grund `stop`); `reset` → `status running` bzw. `paused`; Timeout und interne Fehler enden mit `status stopped` (Grund `timeout` bzw. `fault`, bei `fault` zusätzlich das Ereignis `fault`). Bestätigungen gehen sofort hinaus, `serialIn`, `setDigital` und `setAnalog` warten auf das reguläre Paketintervall.
- **Ende eines Laufs:** Vor `status stopped` werden alle noch wartenden Ausgaben gesendet; danach wird der Zustand verworfen. Ein ersetzter Lauf (`load`) meldet kein `stopped`.
- **EEPROM:** Der Host behält den EEPROM-Inhalt je Board, solange der Worker lebt: Ein Lauf sieht, was der Lauf davor geschrieben hat (`load` ersetzt nur die Maschine); ein neuer Worker, also ein neu geladener Tab oder ein beendeter Worker, beginnt gelöscht (255).
- **Heartbeat:** etwa alle 500 ms, solange eine Maschine geladen ist, auch in der Pause.
- **Sammeln:** Alle 1/60 s holt der Host Pins, Serial-Ausgabe, `usage` und Diagnosen aus dem Emulator und gibt sie an den `EventBatcher`.
- **Pins, die das Board nicht hat,** und Analogwerte für Pins ohne ADC-Kanal werden wie ungültige Befehle verworfen.


## 3a. Browser-Backend und Überwachung (Hauptthread)

`BrowserRuntime` (`client/src/lib/runtime/browser-runtime.ts`) setzt `SimulationRuntime` auf den Worker um. Der Worker entsteht beim ersten Start und bleibt zwischen Läufen; nach einem Abbruch (Fehler, Frist, Stille) wird er beendet und beim nächsten Start neu erzeugt.

- **Ablauf:** `start` sendet `load` (Flash übertragen, nicht kopiert), wartet auf `ready` und sendet erst dann `start` (der zweite Befehl beginnt eine neue `runId`; `ready` des Ladelaufs würde sonst verworfen). Der Zustand `running` gilt mit der Bestätigung. `pause`/`resume` wirken nur im Zustand `running`/`paused`; `reset` (neue `runId`) nur in einem der beiden. `stop` beendet den Lauf in der UI sofort (`RunGate.end`), die Antwort des Workers fällt weg.
- **Ereignisse:** `serial` → `serial_output`; `pins` → `pin_state_batch` (je Pin `mode` 0/1/2, `value`, bei PWM `pwm`; unveränderte Zustände entfallen); `status` → `simulation_status`; `fault` → `operation_error` (`RUNTIME_FAILED`). Zusätzlich nur im Browser: `runtime_usage`, `runtime_diagnostic`, `runtime_telemetry` (der bestehende Handler ignoriert sie).
- **Systemzeilen** wie beim Server: `--- Simulation paused ---`, `--- Simulation resumed ---`, `--- Simulation stopped ---`, `--- Simulation timeout (Ns) ---`, jeweils mit Zeilenende, als `serial_output`.
- **Fristen** (`SupervisionLimits`): `ready` 15 s nach `load`; Bestätigung von `start`/`pause`/`resume`/`reset` 5 s; `stop` 2 s (danach `terminate()`); Heartbeat höchstens 3 s Stille, sobald die Maschine geladen ist (der Worker sendet etwa alle 500 ms, auch in der Pause). Wer eine Frist reißt, wird beendet; die UI bekommt `operation_error`, eine Fehlerzeile und `stopped`. Die Fristen gelten im sichtbaren Tab: Browser drosseln oder frieren verborgene Tabs ein, deshalb beginnt eine Frist, die dort abläuft, neu, und Stille zählt erst ab der Rückkehr (`document.visibilityState`).
- `error` und `messageerror` des Workers enden den Lauf auf dieselbe Weise.
- **Angezeigter Zustand:** wie bei jeder Laufzeit nur aus Bestätigungen (Abschnitt 3b). Ein Befehl, den der Worker in seinem Zustand nicht annimmt (Pause vor der Bestätigung des Laufs), ändert die Anzeige nicht.
- **Ohne Verbindung:** Die Steuerung eines Browser-Laufs braucht den Server nicht: Pause, Fortsetzen, Stop, serielle Eingabe und Pins gehen auch bei verlorener Verbindung und im pausierten Zustand (die Schaltfläche „Resume Simulation“ bleibt bedienbar). Nur ein neuer Start braucht den Server, denn er kompiliert; ein pausierter Lauf des Host-Mocks braucht ihn ebenfalls.
- **Änderung am Quelltext:** Eine Änderung an irgendeiner Datei des Projekts beendet einen laufenden, pausierten oder startenden Lauf (`queued`, nachdem der Start an die Laufzeit ging: bis zur Bestätigung des Workers bzw. des Servers oder bis zu einem freien Simulationsslot; die Bestätigung darf den alten Stand nicht mehr starten). Ein externer Start, der noch auf die Verbindung wartet, kompiliert erst danach und nimmt den neuen Stand. Maßgeblich ist der Inhalt aller Dateien, nicht der angezeigte Editorinhalt: Das Öffnen eines anderen Tabs ändert nichts am Lauf. Eine Änderung vor der Registrierung des Starts (Kompilieren, Nachladen) gehört zum Momentaufnahme-Verhalten des Compile-Starts: Der Lauf nimmt den kompilierten Stand.
- **Start im Gang:** Ein Browser-Start wartet zuerst auf das Nachladen der Emulator-Laufzeit. Stop, ein neuer Start, ein neuer Arbeitsbereich (Beispiel laden, alle Dateien ersetzen, `LOAD_CODE`) und ein verworfener Build beenden ihn: Nach dem Nachladen startet dann nichts, der Zustand bleibt, wie die Bedienung ihn gesetzt hat. Ein Start läuft mit dem Build, für den er gemacht wurde, nicht mit einem späteren oder verworfenen.
- Serielle Eingabe geht in Stücken zu höchstens 1024 Zeichen an den genannten Port (`sendSerial(text, port = 0)`, Port 0–3; der Host-Mock kennt nur Port 0 und ignoriert andere), nur im Zustand `running`. Ein `serial`-Ereignis eines Ports 1–3 wird zu `serial_output` mit `port`.

## 3b. Angezeigter Zustand (beide Laufzeiten)

Entschieden am 2026-12-01 (`RUNTIME-STATE-OWNER`). Browser-Emulation und Host-Mock folgen denselben Regeln; den Zustand besitzt allein der Simulations-Controller (`client/src/lib/runtime/run-state.ts`), alle übrigen Stellen melden ihm Befehle und Ereignisse.

- **Nur Bestätigungen:** `running` und `paused` gelten in der Oberfläche erst mit der Bestätigung der Laufzeit (`simulation_status` des Servers bzw. des Workers). Nach dem Start steht die Anzeige bis dahin auf `queued`; Pause und Fortsetzen ändern sie erst mit der Bestätigung. Lehnt die Laufzeit einen Befehl ab oder beantwortet sie ihn nicht, bleibt der zuletzt bestätigte Zustand stehen.
- **Stop wirkt sofort:** Stop setzt die Anzeige ohne Bestätigung auf `idle`. Ereignisse des gestoppten Laufs erscheinen danach nicht mehr: beim Browser über die `runId` (Abschnitt 2.1), beim Host-Mock, dessen Protokoll keine Laufkennung hat, indem der Client Ausgaben, Pins, I/O-Register und Telemetrie verwirft, bis der Server den Stop mit `stopped` beantwortet hat (jede `stop_simulation`-Nachricht erhält genau ein `stopped`). Statusmeldungen dazwischen gehören zum alten Lauf und ändern die Anzeige nicht. Ohne Antwort öffnet sich der Strom nach 5 s wieder, bei Verbindungsverlust sofort.
- **Befehl ohne Antwort:** Bleibt die Bestätigung von Pause oder Fortsetzen beim Host-Mock 5 s aus, meldet ein Hinweis („Pause not confirmed“ bzw. „Resume not confirmed“), dass der Befehl nicht bestätigt ist; die Anzeige bleibt beim letzten bestätigten Zustand, der Lauf geht weiter. Beim Browser gilt die Frist der Überwachung mit Abbruch (Abschnitt 3a). Für den Start gibt es keine solche Frist: Der Server kompiliert und wartet gegebenenfalls auf einen Simulationsslot.
- **`queued` hat einen Grund:** Der Controller unterscheidet, worauf ein Start wartet: die Serververbindung (externer Start vor dem Verbindungsaufbau), einen Simulationsslot (`queued` des Servers) oder die Bestätigung der Laufzeit. Nach außen (Anzeige, iframe-API) bleibt es bei `queued` und den bisherigen Client-Zuständen.

### Anbindung an die Controller (P3.4)

- `RuntimeHub` (`client/src/lib/runtime/runtime-hub.ts`) hält das Browser-Backend eines Tabs und merkt sich die Laufzeit des laufenden (oder letzten) Laufs; das Browser-Backend und das Artefakt-Schema werden erst beim ersten Browser-Start nachgeladen (`load()`), damit der Emulator nicht im initialen Bundle liegt. Die Ereignisse des Browser-Backends in der Form der Servernachrichten gehen über `WebSocketManager.injectMessage` in denselben Nachrichtenstrom wie die des Servers; der bestehende Handler wertet beide aus. Die Ereignisse des Host-Mocks kommen weiter über die Verbindung. Nur-Browser-Ereignisse gehen an `onBrowserEvent`.
- Befehle gehen bei beiden Laufzeiten über `SimulationRuntime`: Der Simulations-Controller besitzt den `HostMockRuntime` (er sendet über die abgesicherten Sender der Seite) und gibt Start, Pause, Fortsetzen, Stop, serielle Eingabe und Pinwerte mit `createRunCommands` (`client/src/lib/runtime/run-commands.ts`) an die Laufzeit des aktuellen Laufs: das Browser-Backend während eines Browser-Laufs, sonst den Host-Mock. Befehle eines Browser-Laufs, dessen Backend noch lädt, entfallen. Serielle Eingaben und Pinwerte eines Browser-Laufs erscheinen im Debug-Log als `browser: …`. Von außen gesetzte Werte über 1 an einem Analogeingang des gewählten Boards gelten als Analogwert. Ob ein Reset ohne Kompilieren möglich ist, entscheidet `RuntimeFeatures.resetWithoutCompile` der aktiven Laufzeit.
- Start: Die Auswahl der Laufzeit (P3.1) gilt für den nächsten Start. Liegt dem letzten Build kein Abbild (`artifact`) bei und bietet der Server den Host-Mock an, startet der Host-Mock (Rückfallebene); sonst meldet der Start einen Fehler. Stop, Pause und Fortsetzen eines Browser-Laufs brauchen keine Serververbindung.
- Verbindungsverhalten (P3.5): Ein Browser-Lauf läuft bei Verbindungsverlust weiter. `RuntimeHub.browserRunActive` gilt vom Start bis zum `stopped` des Browser-Backends; solange behält die Oberfläche `canSimulate` und `canUseRealtimeControls` (Stop, Pause, Seriell, Pins), Compile, Beispiele und Tutor bleiben offline und zeigen den Verbindungszustand wie bisher. Die Reconnect-Warteschlange des WebSocket-Managers betrifft nur den Host-Mock, weil Befehle eines Browser-Laufs sie nie berühren.
- Anzeigen (P3.6): Die Debug-Leiste zeigt bei einem Browser-Lauf `ENGINE: BROWSER` und den Echtzeitfaktor (Telemetrie, etwa einmal je Sekunde) statt Runner-Slot und WS-Punkt. Jede Diagnose erscheint als Systemzeile im Serial Monitor (Texte in `diagnostic-lines.ts`, Stil `--- … ---`) und zusätzlich als strukturiertes Ereignis `runtime_diagnostic`.
- Board (P4.5): Das gewählte Board (Tools → Board, localStorage `unoSelectedBoard`, sonst `defaultBoard` des Servers) steht im Compile-Request und im Startauftrag; der Worker lehnt ein Abbild für ein anderes Board ab. Ein Wechsel stoppt den Lauf und verwirft das Artefakt und den Compile-Zustand.
- iframe-API 1.5.0 (P4.7): `GET_STATE` liefert `{ board, boardName, runtime?, state }`; `SET_PIN_STATE`, `GET_PIN_STATE` und `BATCH_SET_PIN_STATE` (alles oder nichts) prüfen den Pin gegen das gewählte Board (`isBoardPin`) und lehnen einen fehlenden mit `pin <n> does not exist on <Boardname>` ab; ohne Board-Angabe wie bisher ungeprüft. Details in docs/EXTERNAL_API.md.
- Reset: Ist der Code unverändert und läuft ein Browser-Lauf, setzt der Reset die CPU zurück, ohne neu zu kompilieren.

## 4. Headless-Lauf

`runHeadless(image, { simMs, events, expectState, eeprom? })` (`packages/avr-emulator/src/headless/`) führt ein Abbild so schnell wie möglich ohne Wanduhr, Pacing und Timeout aus; das Ergebnis ist deterministisch. Das Werkzeug `npm run emulate -- <sketch.hex> [--elf …] [--ms …] [--events …] [--case …] [--repeat n] [--json]` ruft ihn auf.

Reize `events` (Zeit in simulierten ms, aufsteigend nicht erforderlich):

| Eintrag | Wirkung |
|---|---|
| `[ms, "serial", text, port?]` | Text an Serial-Port (Standard 0) |
| `[ms, "pin", pin, level]` | Pin von außen auf 0 oder 1 treiben |
| `[ms, "adcVolts", channel, volts]` (auch `"adc"`) | Spannung am ADC-Kanal (0 = A0 am Uno) |

Zustandsprüfungen `expectState`, ausgewertet zur angegebenen Zeit nach den Reizen derselben Zeit; ein Eintrag zur Endzeit des Laufs zählt mit:

| Eintrag | Prüfung |
|---|---|
| `[ms, "pin", pin, mode, level]` | Modus (`INPUT`, `OUTPUT`, `INPUT_PULLUP`) und Pegel |
| `[ms, "pwm", pin, duty]` | Tastverhältnis 0–255 |
| `[ms, "adcRaw", channel, value]` | Ergebnis der letzten Wandlung in ADCL/ADCH, nur gültig, solange ADMUX diesen Kanal wählt |

Unbekannte Arten, falsche Argumente und ein ADC-Kanal, den das Board nicht hat, sind ein Fehler vor dem Lauf. Das Ergebnis enthält Serial-Text je Port (unverändert, `println` endet mit CRLF), Pins, I/O-Funde, Diagnosen, die Prüfergebnisse und die Geschwindigkeit (simulierte je Wanduhrzeit). Das Werkzeug endet mit Code 1, wenn eine Prüfung fehlschlägt, und mit 2 bei Bedienfehlern.

## 5. Artefakt und Build-Identität

Der Compile (`ArduinoCompiler`, direkt und im Compile-Worker) baut nach einem erfolgreichen Build für jedes Katalogboard ein Artefakt (`artifact` im Compile-Ergebnis; Schema `shared/simulation-artifact.ts`): das Flash-Abbild des Pakets (benutzter Bereich ab Adresse 0 als Base64, Board, `flashBytes`, SHA-256, Symbole aus dem ELF) plus `buildId`. Ein Build für eine FQBN außerhalb des Katalogs oder mit nicht baubarem Abbild liefert kein Artefakt, der Compile gilt trotzdem als erfolgreich.

**Build-Identität (E15).** Sie umfasst das Format des Artefakts, den Sketch-Hash (Code, Header, Entry-File, FQBN), die FQBN mit Optionen, die `arduino-cli`-Version, ID und Version aller installierten Cores, einen Fingerabdruck der installierten Bibliotheken, die angeforderten Bibliotheken und die festen Build-Flags. `buildId` ist das SHA-256 ihrer kanonischen Form.

**Cache.** Der HEX-Cache und der Sofort-Cache behalten ihren Schlüssel (Sketch-Hash). Neben jedem Eintrag liegt `<schlüssel>.artifact.json` mit der Identität und – falls gebaut – dem Artefakt. Ein Treffer gilt nur, wenn der Sidecar existiert, lesbar ist und seine Identität der aktuellen gleicht (und ein enthaltenes Artefakt zur `buildId` passt). Fehlt der Sidecar oder weicht etwas ab (andere `arduino-cli`-, Core- oder Bibliotheksversion, andere angeforderte Bibliotheken oder Build-Flags), wird neu gebaut und der Eintrag überschrieben. Die Eviction entfernt den Sidecar mit dem HEX.

**Auslieferung.** `POST /api/compile` nimmt `artifact` nur in eine erfolgreiche Antwort auf und nur, wenn der Betrieb es ausliefern darf: im lokalen Profil ja, im Docker-Profil nein, bis es die Compile-Sandbox gibt (Plan P2.4, `docs/SECURITY.md`). Das Feld `binary` gibt es nie. Der In-Memory-Ergebniscache der Route hält das Ergebnis ohne `binary` und mit höchstens einem `artifact`; wo die Auslieferung verboten ist, steht es auch nicht im Cache. Die REST-Version ist `1.1.0` (Entscheidung E14; `1.0.0` bleibt akzeptiert), das Feld ist additiv.

