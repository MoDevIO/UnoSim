# UnoSim – Offene Punkte, TODOs und Ideen (OPL)

> **Nicht normativ.** Die einzige Stelle für alles Offene: priorisierte
> Reihenfolge, Aufgaben für Menschen, Entscheidungen, Ideen und Wartung.
> Stand 2026-12-05 gegen `main` @ `d9e26994f`. Erledigte Punkte werden aus
> dieser Liste entfernt (Verlauf: `git log`, [CHANGELOG.md](../CHANGELOG.md),
> [archive/refactoring/REFACTORING_OPL.md](archive/refactoring/REFACTORING_OPL.md)).
> Die Tabellen ab „Sicherheit und Verträge“ wurden zuletzt am 2026-10-11
> (Browser-Emulation und Refactoring-Analyse: 2026-10-24) im Detail geprüft;
> die Auswahl und Reihenfolge oben ist vom 2026-12-05.
> Normative Verträge bleiben ADRs und SSOTs.

Kein offener Punkt ist mit Risiko „hoch“ bewertet.

Statuswerte: `BLOCKED_DECISION` (wartet auf eine Entscheidung) · `DEFERRED`
(bewusst zurückgestellt) · `OPEN` (entschieden, noch nicht umgesetzt) ·
`HUMAN` (nur eine Person kann es tun, Anleitung verlinkt)

## Priorisierte Reihenfolge

Rang nach Wirkung und Blockadewirkung, nicht nach Aufwand. „Empfehlung“ ist ein
Vorschlag, keine Entscheidung.

| Rang | ID | Was zu tun ist | Aufwand | Warum jetzt |
|---|---|---|---|---|
| 1 | P7.3-TAG | Tag `v2.0.0-beta.1` setzen und pushen (Version und CHANGELOG sind mit #344 gemerged, der Tag fehlt auf `origin`); danach Pilot-Instanz ausrollen. Ablauf: [human-tests.md, Teil 7](proposals/human-tests.md) und [RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md). Die Anleitung nennt noch den Branch `feature/browser-emulation`; er ist nicht mehr vorhanden. Der CHANGELOG-Abschnitt `v2.0.0-beta.1` ist vom 2026-10-24, `main` trägt inzwischen viel unter „Unreleased“: entweder den Tag auf den damaligen Merge-Commit von #344 setzen oder eine neue Beta (`beta.2`) schneiden. | 10 min + Entscheidung über den Zeitpunkt | Schaltet das Semester-Fenster für `HOSTMOCK-REMOVAL` und alle `EMU-*`-Entscheidungen frei; Rückmeldungen aus dem Unterricht fehlen sonst |
| 2 | P0.1-ADR | ADR 0009 (Browser-Emulation) und ADR 0010 (Compile-Sandbox) stehen auf `Proposed`; Annahme durch die Maintainer | 30 min Lesen | Beide Verträge sind schon umgesetzt; schließt `S1-ASM` und macht die ADRs verbindlich |
| 3 | CI-376 | Zeitbudget `unit-coverage` (150 s Limit, [Issue #376](https://github.com/MoDevIO/UnoSim/issues/376)): erst messen (≥ 5 Läufe desselben Commits), dann Tests oder Budget anpassen | 1–2 h | Kann jeden PR rot färben, ohne dass ein Test fehlschlägt |
| 4 | DEC-QUICK | Fünf kleine Entscheidungen auf einmal treffen: `R10-HANDSHAKE`, `T3`, `D4`, `D5`, `D1` (Tabelle „Produktentscheidungen“). Empfehlung: `T3` Client-Ratings nicht als Mastery-Evidenz zählen (ADR 0007); `D4` gleitende TTL mit absoluter Obergrenze; `D5` vorhandene Grenzen genügen, bis der Pilot das Gegenteil zeigt; `R10-HANDSHAKE` Vertragstext anpassen statt Schema ändern | 1 h Entscheidung, danach je 1 kleiner PR | Alle fünf blockieren nur durch fehlende Antwort; jede Entscheidung ist klein |
| 5 | AVR8JS-PATCHES | Meldungen an avr8js absetzen (Entwürfe in [human-tests.md, Teil 5](proposals/human-tests.md)) | 30 min | Sechs eigene Korrekturen bleiben sonst bei jedem avr8js-Update ein Risiko |
| 6 | EXAMPLES-README | README von UnoSim-Examples um das Manifestfeld `board` ergänzen (Text fertig: [human-tests.md, Teil 6](proposals/human-tests.md)); Repository `UnoSim-Examples` | 15 min | Beispielmenü fragt sonst bei Boardwechsel ohne dokumentierten Vertrag |
| 7 | R10-SSOTREF | Verweis auf `ssot_function_tutor_model_registration.md` entfernen oder Datei versionieren (die Datei fehlt im Repository) | 10 min | Toter Verweis in einer normativen SSOT |
| 8 | PKG-NAME | `package.json` trägt noch den Template-Namen `rest-express` (Fund aus [QUALITY_AUDIT.md](QUALITY_AUDIT.md), Maßnahme 5); Name und Lockfile angleichen | 10 min | Kosmetik |
| 9 | HW-RECORD | Messungen mit Geräten: P0.3 auf dem schwächsten Schulgerät (Teil 1), 19 Uno-Fälle mit Messaufbau (Teil 2), P7.1 auf dem Referenz-Host (Teil 3), Nano/Mega/ATtiny85 mit ISP-Programmer (Teil 4), alle in [human-tests.md](proposals/human-tests.md) | je 0,5–2 Tage | Macht aus „derived“ „hardware“; kein Blocker für die Beta |
| 10 | PARSER-COST | Lasttest mit erzeugten krummen Eingaben je Regex-Muster in die Unit-Suite | 0,5 Tag | Einziger Punkt mit Denial-of-Service-Bezug im einen Serverprozess |
| 11 | A2-DEAD | `acquireCacheLock` und `drain()` samt 48 Testreferenzen entfernen (Teständerung braucht Freigabe) | 2 h | Toter Code; erst nach Freigabe der Teständerung |
| 12 | TUTOR-PROVIDER | Credential-Modell und Provider-Abstraktion festlegen ([Issue #243](https://github.com/MoDevIO/UnoSim/issues/243)) | Entscheidung + mehrere Tage | Größter strategischer Hebel (Tutor außerhalb NRW), aber keine Dringlichkeit |
| 13 | REFACTOR-BIG | `BUILD-IDENTITY-SERVICE`, `SOURCE-CONTEXT`, `EDITOR-INDENT`: nur zusammen mit fachlicher Arbeit in diesen Bereichen | Tage | Bewusst zurückgestellt, Fehler sind behoben |
| 14 | IDEEN | `EMU-*` und `HOSTMOCK-REMOVAL`: erst nach Pilot-Rückmeldungen und `v2.0.0` | – | Siehe Abschnitt „Erweiterungen“ |

Erledigt seit dem Audit vom 2026-11-30 und deshalb nicht mehr offen:
`QA-STATE`/`RUNTIME-STATE-OWNER` (#406, #407), `QA-PROXY`/`R10-PROXY` (#405),
`QA-ESLINT` (#401, #404), `QA-SONAR-EXCL` (#402), `QA-BUNDLE` (#400), `qs`-Override,
`SimulationControls`, `sonar.sourceEncoding`, Tests für `error-boundary` und
`safe-error-log-metadata`. Nicht neu geprüft: Puffer des Bundle-Budgets nach #400.

## Kurz-Backlog aus laufenden Pull Requests

Offene PRs sind keine offenen Punkte, nur Arbeit in Bewegung: #417 (Tutor:
Deklarationen und Aufrufe nach Umgebung einstufen) und #418 (Tutor: UML-Bild
ganz in der Frage zeigen).

## Sicherheit und Verträge

| ID | Befund | Risiko | Beleg | Status | Nötige Entscheidung |
|---|---|---|---|---|---|
| S1-ASM | Die GAS-Direktive `.include` im Inline-Assembler gibt die ersten Zeichen jeder Zeile einer lesbaren Datei als Fehlermeldung aus. Ein Textfilter lässt sich per String-Konkatenation umgehen. Im Docker-Profil kompiliert der REST-Compile seit P2.4 in der Compile-Sandbox (nur Dateien des öffentlichen Images lesbar); offen bleibt das lokale Profil (ein Entwickler, Loopback), Restrisiko in [SECURITY.md](SECURITY.md). | gering | Marker-Präfix in der Assemblermeldung reproduziert; Vertragstest `compile-sandbox-contract.test.ts` | BLOCKED_DECISION | Annahme von ADR 0010 durch die Maintainer; lokales Profil bewusst ohne Sandbox |
| R10-HANDSHAKE | [EXTERNAL_API.md](EXTERNAL_API.md) beschreibt einen initialen `handshake` mit `protocolVersion`. Der Server sendet ihn nur, wenn der Client eine `testRunId` mitschickt. | gering | [simulation.ws.ts:889-895](../server/routes/simulation.ws.ts#L889-L895) | BLOCKED_DECISION | Handshake immer senden (Schemaänderung, `testRunId` optional) oder Vertragstext anpassen |

## Produktentscheidungen

| ID | Befund | Risiko | Beleg | Status | Nötige Entscheidung |
|---|---|---|---|---|---|
| T3 | Vom Client gesendete `answerRating`-Werte zählen als Mastery-Evidenz, solange für die Frage keine gespeicherte Evidenz existiert. Wirkt nur auf den eigenen Lernstand, widerspricht aber der deterministischen Mastery aus ADR 0007. | gering | [curriculum-tutor-adapter.ts:493-515](../server/services/tutor/curriculum-tutor-adapter.ts#L493-L515), [learning-planner.ts:193-200](../server/services/tutor/curriculum/learning-planner.ts#L193-L200) | BLOCKED_DECISION | Dürfen Client-Ratings Mastery beeinflussen? |
| D1 | LEARN nach schwacher oder mittlerer Antwort, wenn das aktuelle Concept keine frische Frage mehr hat, das Topic aber noch andere Fragen bietet. Die SSOT regelt nur den Fall, dass das ganze Topic nicht mehr abfragbar ist (`content-exhausted`). | gering | [LearningQuestions §Zustandsübergänge](../ssot/ssot_function_definition_LearningQuestions.md) | BLOCKED_DECISION | Gewünschtes Tutor-Verhalten festlegen, dann SSOT ergänzen |
| D4 | Tutor-Sessions laufen nach einer absoluten TTL ab (Default 1 h, per `TUTOR_SESSION_TTL_MS` einstellbar), auch bei laufender Nutzung. | gering | [config.ts:412](../server/config.ts#L412), [course-content-session.ts:107](../server/services/course-content/course-content-session.ts#L107) | BLOCKED_DECISION | Absolute oder gleitende TTL? |
| D5 | Nur Host-Mock (Browser-Läufe belegen keinen Server-Slot): Ein laufender Sketch hält seinen Simulationsslot bis zum Lauf-Timeout (Default 60 s, Client-Maximum 300 s). Pausierte Läufe enden nach `SIMULATION_MAX_PAUSED_SECONDS` (600 s), jeder Container nach `SANDBOX_MAX_LIFETIME_SECONDS` (2 h). Einen Inaktivitäts-Timeout für laufende Simulationen gibt es nicht. | gering | [input-limits.ts:40-42](../shared/input-limits.ts#L40-L42), [config.ts:246-247](../server/config.ts#L246-L247) | BLOCKED_DECISION | Reichen die vorhandenen Grenzen, oder soll eine Simulation ohne Nutzerinteraktion früher enden? |
| HOSTMOCK-REMOVAL | Der Host-Mock bleibt nach ADR 0009 (E9) als Rückfallebene neben der Browser-Emulation; zwei Laufzeiten bedeuten doppelte Wartung (Runner-Pool, Laufzeit-Sandbox, WebSocket-Simulation, Mock-Tests). | gering | [ARCHITECTURE.md, Host-Mock als Rückfallebene](ARCHITECTURE.md#host-mock-als-rückfallebene) | DEFERRED | Nach `v2.0.0` und einem Semester ohne Rückfall: eigene ADR über den Abbau nach den dort festgeschriebenen Kriterien und Umfang |

## Erweiterungen

| ID | Befund | Risiko | Beleg | Status | Nötige Entscheidung |
|---|---|---|---|---|---|
| EMU-LINES | Laufzeitfunde der Browser-Emulation tragen keine Zeilennummer; Zeilen kommen nur aus der statischen Analyse. Möglich wären DWARF-Zeilentabelle und Rücksprungadresse. | gering | [IoRegistry-SSOT, Zusammenführung](../ssot/ssot_function_definition_IoRegistry.md#zusammenführung-von-statik-und-laufzeit-beide-backends) | DEFERRED | Lohnt der größere Build (ELF mit Debug-Zeilen) die Zeilen zur Laufzeit? |
| EMU-PINTABLE | Ein `digitalWrite` ohne Pegeländerung über die Pin-Tabelle des Cores ist zur Laufzeit nicht pin-genau zuzuordnen (nach LTO fehlen meist die Symbole); die statische Analyse findet ihn. | gering | [io-usage.ts](../packages/avr-emulator/src/io/io-usage.ts), ADR 0009 E7 | DEFERRED | Zuordnung über `lpm`-Zugriffe auf die Pin-Tabelle kurz vor dem PORT-Zugriff? |
| EMU-EEPROM | Der EEPROM-Inhalt bleibt je Board nur, solange der Worker des Tabs lebt; Neuladen der Seite löscht ihn. | gering | [host.ts:39](../packages/avr-emulator/src/worker/host.ts#L39) | DEFERRED | EEPROM im Browser speichern (localStorage je Board)? |
| EMU-TIMEOUT | Die Laufzeit ist im Browser wie im Host-Mock auf 1–300 s begrenzt, obwohl ein Browser-Lauf keine Server-Ressource belegt. | gering | [messages.ts:14](../packages/avr-emulator/src/protocol/messages.ts#L14), ADR 0009 E8 | DEFERRED | Längere oder unbegrenzte Läufe im Browser, mit welcher Bedienung? |
| EMU-WIRING | Keine Verdrahtung und keine externen Bauteile; Eingaben nur über Pins und Regler der Boardansicht. | gering | ADR 0009 E2 | DEFERRED | Eigene Entscheidung über Bauteile, falls der Unterricht sie braucht |
| EMU-BOARDS | Weitere Boards (ATtiny84, Raspberry Pi Pico mit rp2040js) sind nicht geplant. | gering | [shared/boards.ts](../shared/boards.ts) | DEFERRED | Bedarf aus dem Unterricht |
| TUTOR-PROVIDER | Der Tutor funktioniert nur mit KI:connect.nrw und persönlichen Keys; das beschränkt ihn praktisch auf Schulen und Hochschulen in NRW. | gering | [config.ts:667-670](../server/config.ts#L667-L670), [tutor.routes.ts:129](../server/routes/tutor.routes.ts#L129), [Issue #243](https://github.com/MoDevIO/UnoSim/issues/243) | BLOCKED_DECISION | Credential-Modell (nur persönliche Keys oder auch Server-Key) und Provider-Abstraktion festlegen |

## Wartung

| ID | Befund | Risiko | Beleg | Status | Nötige Entscheidung |
|---|---|---|---|---|---|
| A2-DEAD | Die Cache-Lock-API (`acquireCacheLock`) und `drain()` im Gatekeeper werden im Produktionscode nicht genutzt; 48 Testreferenzen hängen daran. | gering | [unified-gatekeeper.ts:259](../server/services/unified-gatekeeper.ts#L259), [unified-gatekeeper.ts:502](../server/services/unified-gatekeeper.ts#L502) | DEFERRED | Entfernen samt Tests (Teständerung braucht Freigabe) |
| BUILD-IDENTITY-SERVICE | Route, Compiler und Worker halten eigene Cache-Regeln (Fingerprints, Locks, Aufräumen); HEX, Ausgabe und Build-Record werden einzeln und in zwei Ablagen veröffentlicht, ohne gemeinsamen Veröffentlichungszeitpunkt. Die Umgehung der Build-Identität durch den Route-Cache ist behoben (#349). | gering | Analyse 24.10.2026, Paket 3; [arduino-compiler.ts](../server/services/arduino-compiler.ts), [compile-worker.ts](../server/services/workers/compile-worker.ts) | DEFERRED | Umbau: ein Compiler-Service besitzt Identität, Gültigkeit und das Build-Ergebnis als Einheit (Diagnosen, Abbild, Metadaten), Route und Worker nur Transport und Scheduling; Migration bestehender Cache-Einträge ist Teil des Pakets |
| SOURCE-CONTEXT | Teile der Oberfläche lesen das gewählte Board aus einem global veränderlichen Zustand (`lib/active-board.ts`), den die Seite beim Rendern schreibt; Projekt-Snapshot und Board werden nicht als gemeinsamer Kontext mit Quellstand weitergereicht. Die nachgewiesenen Fehler (Tutor ohne Board und Header, Registry nach Uno-Regel) sind behoben (#346, #347). | gering | Analyse 24.10.2026, Paket 2; [active-board.ts](../client/src/lib/active-board.ts) | DEFERRED | Verarbeitungskontext aus `SourceProject`, Board und Snapshot-Identität für Analyse, Compile, Tutor und UI-Helfer; Pins intern numerisch, Namen nur an den Grenzen |
| PARSER-COST | Die Parser (`shared/parser-patterns.ts`, `io-registry-parser`, `code-parser`, Tutor-Sketch-Fakten) werten Quelltext bis 128 KiB mit regulären Ausdrücken im einzigen Serverprozess aus. Zwei quadratische Fälle sind behoben (unterminierte Blockkommentare: 96 KB in 6,6 s; Feld-Deklarationen ohne schließende Klammer: 1,3 s). Geprüft wurden 14 krumme Eingaben an fünf Auswertungen, nicht jedes Muster beweisbar. | gering | [tests/shared/strip-comments-linear.test.ts](../tests/shared/strip-comments-linear.test.ts), [sketch-facts-linear.test.ts](../tests/server/services/tutor/sketch-facts-linear.test.ts) | DEFERRED | Ein Lasttest mit erzeugten krummen Eingaben je Muster (Zeitgrenze) in die Unit-Suite; Auswertung langer Quelltexte langfristig im Worker statt im Hauptprozess |
| AVR8JS-PATCHES | Das Paket korrigiert sechs Abweichungen von avr8js 0.21.1 im eigenen Code (RXC beim Schreiben von UCSR0B, REFS2 und GIMSK/GIFR sowie Timer-1-PWM des ATtiny85, Mega-Vektoren und Pin-Change-Verdrahtung). Ein Update von avr8js kann sie brechen oder überflüssig machen; die Meldungen an avr8js stehen aus. | gering | [README des Pakets](../packages/avr-emulator/README.md#avr8js-0211-corrections-and-known-differences) | OPEN | Meldungen an avr8js (Entwürfe in [human-tests.md](proposals/human-tests.md)); vor jedem Update die Korrekturen gegen die Tests prüfen |
| EDITOR-INDENT | Betrifft nur die **Einrückung beim Tippen** (Enter, Einrückungsregeln von Monaco): Sie rückt `case`-Marken und ein `else` zu einem verschachtelten `if` ohne Klammern nicht wie erwartet ein (die klammerlose Anweisung selbst rückt sie richtig ein, siehe `editor-typing.spec.ts`); Monacos zeilenweise Regeln können diese Fälle nicht unterscheiden. **„Format Code“** ist eine eigene Funktion und rückt diese Fälle nach der Programmstruktur ein ([SSOT CodeFormatting](../ssot/ssot_function_definition_CodeFormatting.md)); wer beim Tippen falsch eingerückt hat, korrigiert es damit. | gering | [arduino-language-configuration.ts](../client/src/lib/editor/arduino-language-configuration.ts), [editor-typing.spec.ts](../e2e/editor-typing.spec.ts) | DEFERRED | Einrückung beim Tippen über einen eigenen `onEnter`-Handler an den Formatter anbinden, oder so lassen |
| R10-SSOTREF | Die SSOT TutorQualityEvaluation verweist auf `ssot_function_tutor_model_registration.md`, die nicht im Repository liegt. | gering | [TutorQualityEvaluation:23](../ssot/ssot_function_definition_TutorQualityEvaluation.md) | DEFERRED | Datei versionieren oder Verweis entfernen (Owner) |

## Wo liegt was (bewusst nicht in diese Datei verschoben)

Diese Datei führt, was **offen** ist. Alles andere bleibt, wo es ist, weil es
Beleg, Verfahren oder Vertrag ist und nicht Aufgabe:

| Dokument | Rolle | Warum getrennt |
|---|---|---|
| [proposals/human-tests.md](proposals/human-tests.md) | Schritt-für-Schritt-Anleitungen zu den `HUMAN`-Punkten | Verfahren mit Befehlen, zu lang für eine Liste; wird mit dem Browser-Emulationsplan gelöscht |
| [proposals/browser-emulation-plan.md](proposals/browser-emulation-plan.md), [-status.md](proposals/browser-emulation-status.md) | Plan und Verlauf der Browser-Emulation | Historie mit PR-Belegen; wird nach Abschluss gelöscht |
| [QUALITY_AUDIT.md](QUALITY_AUDIT.md) | Stichtagsbericht vom 2026-11-30 | Momentaufnahme; sein Handlungsplan ist bis auf `PKG-NAME` erledigt |
| [superpowers/](superpowers/) | Pläne, Specs und Prompts je Feature | Entwurfsverlauf, nicht offen |
| [adr/](adr/), [../ssot/](../ssot/) | Entscheidungen und Verträge | Normativ |
| GitHub-Issues (#243, #376) | Diskussion zu einzelnen Punkten | Hier nur verlinkt |

**Ideen** gehören in den Abschnitt „Erweiterungen“ (Status `DEFERRED`, mit der
Frage, die ihre Umsetzung entscheidet). Eine neue Idee beginnt dort als Zeile;
kommt sie auf die Prioritätenliste, bekommt sie einen Rang.
