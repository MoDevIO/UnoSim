# UnoSim – Offene Punkte, TODOs und Ideen (OPL)

> **Nicht normativ.** Die einzige Stelle für alles Offene: priorisierte
> Reihenfolge, Aufgaben für Menschen, Entscheidungen, Ideen und Wartung.
> Stand 2026-12-10. Erledigte Punkte werden aus
> dieser Liste entfernt (Verlauf: `git log`, [CHANGELOG.md](../CHANGELOG.md),
> [REFACTORING_OPL.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/refactoring/REFACTORING_OPL.md)).
> Die Tabellen ab „Produktentscheidungen“ wurden zuletzt am 2026-10-11
> (Browser-Emulation und Refactoring-Analyse: 2026-10-24) im Detail geprüft;
> die Auswahl und Reihenfolge oben ist vom 2026-12-05.
> Normative Verträge bleiben ADRs und SSOTs.

Kein Punkt in den Tabellen unten ist mit Risiko „hoch“ bewertet. Die
verifizierten Fehler des Audits vom 2026-12-10 stehen im Arbeitsplan
`QA-2026-12` (Rang 1).

Statuswerte: `BLOCKED_DECISION` (wartet auf eine Entscheidung) · `DEFERRED`
(bewusst zurückgestellt) · `OPEN` (entschieden, noch nicht umgesetzt) ·
`HUMAN` (nur eine Person kann es tun, Anleitung verlinkt)

## Priorisierte Reihenfolge

Rang nach Wirkung und Blockadewirkung, nicht nach Aufwand. „Empfehlung“ ist ein
Vorschlag, keine Entscheidung.

| Rang | ID | Was zu tun ist | Aufwand | Warum jetzt |
|---|---|---|---|---|
| 1 | QA-2026-12 | Rest des Arbeitsplans aus [QUALITY_AUDIT.md](QUALITY_AUDIT.md) (43 von 46 Aufgaben gemergt, `QA-46` ist der Abschluss): `QA-10` (Produktionsimage ohne root-Gruppe) übersprungen, weil `npm run test:deployment` lokal am Docker-Desktop-Socket scheitert, die CI muss entscheiden; `QA-20` (Dateinamen) wartet auf D-3; `QA-40` ohne Temp-Sweep und Docker-Flag-Liste je Unterbefehl, `QA-41` ohne Schritt 3 (explizites Modell ohne `listModels`); dazu die Entscheidungen D-1–D-7 und die Aufgaben für Menschen H-1–H-5 | ≈ 2 Tage ohne die Entscheidungen | Schließt die letzten Härtungen des Audits vom 2026-12-10 |
| 2 | P7.3-PILOT | Nach dem Tag `v2.0.0-beta.3` alle Instanzen darauf aktualisieren (ältere lehnen die aktuellen Tutor-Inhalte ab), vorher die Kapazität auf dem Server messen ([human-tests.md, Teile 7 und 3](proposals/human-tests.md), [RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md)). | 0,5 Tage + Entscheidung über den Zeitpunkt | Schaltet das Semester-Fenster für `HOSTMOCK-REMOVAL` und alle `EMU-*`-Entscheidungen frei; Rückmeldungen aus dem Unterricht fehlen sonst |
| 3 | HW-RECORD | Messungen mit Geräten: P0.3 auf dem schwächsten Schulgerät (Teil 1), 19 Uno-Fälle mit Messaufbau (Teil 2), P7.1 auf dem Referenz-Host (Teil 3), Nano/Mega/ATtiny85 mit ISP-Programmer (Teil 4), alle in [human-tests.md](proposals/human-tests.md) | je 0,5–2 Tage | Macht aus „derived“ „hardware“; kein Blocker für die Beta |
| 4 | TUTOR-PROVIDER | Credential-Modell und Provider-Abstraktion festlegen ([Issue #243](https://github.com/MoDevIO/UnoSim/issues/243)) | Entscheidung + mehrere Tage | Größter strategischer Hebel (Tutor außerhalb NRW), aber keine Dringlichkeit |
| 5 | REFACTOR-BIG | `BUILD-IDENTITY-SERVICE`, `SOURCE-CONTEXT`, `EDITOR-INDENT`: nur zusammen mit fachlicher Arbeit in diesen Bereichen | Tage | Bewusst zurückgestellt, Fehler sind behoben |
| 6 | IDEEN | [Ideen](#ideen) und `HOSTMOCK-REMOVAL`: erst nach Pilot-Rückmeldungen und `v2.0.0` | – | Neue Funktionen sollen auf Erfahrungen aus dem Unterricht aufbauen |

Erledigt seit dem Audit vom 2026-11-30 und deshalb nicht mehr offen:
`QA-STATE`/`RUNTIME-STATE-OWNER` (#406, #407), `R10-SSOTREF` (#423, #424), `PKG-NAME` (#422), `R10-HANDSHAKE` (#426), `D5` (#427), `T3` (#428), `D4` (#429), `D1` (#430), Parser-Muster von `PARSER-COST` (#425), `QA-PROXY`/`R10-PROXY` (#405),
`QA-ESLINT` (#401, #404), `QA-SONAR-EXCL` (#402), `QA-BUNDLE` (#400), `qs`-Override,
`SimulationControls`, `sonar.sourceEncoding`, Tests für `error-boundary` und
`safe-error-log-metadata`, `P0.1-ADR`/`S1-ASM` (#431), `A2-DEAD` (#432), Zeitbudget `CI-376` ([#376](https://github.com/MoDevIO/UnoSim/issues/376)). Puffer des Bundle-Budgets nach #400, gemessen am 2026-12-09: 693.517 von 745.000 Byte.

## Sicherheit und Verträge

Die Härtungen aus dem Audit vom 2026-12-10 stehen im Arbeitsplan `QA-2026-12` (u. a. `QA-06`, `QA-10`, `QA-28`, `QA-29`). Das Restrisiko des lokalen Profils (Compile ohne Sandbox, ADR 0010) steht in [SECURITY.md](SECURITY.md).

## Produktentscheidungen

| ID | Befund | Risiko | Beleg | Status | Nötige Entscheidung |
|---|---|---|---|---|---|
| HOSTMOCK-REMOVAL | Der Host-Mock bleibt nach ADR 0009 (E9) als Rückfallebene neben der Browser-Emulation; zwei Laufzeiten bedeuten doppelte Wartung (Runner-Pool, Laufzeit-Sandbox, WebSocket-Simulation, Mock-Tests). | gering | [ARCHITECTURE.md, Host-Mock als Rückfallebene](ARCHITECTURE.md#host-mock-als-rückfallebene) | DEFERRED | Nach `v2.0.0` und einem Semester ohne Rückfall: eigene ADR über den Abbau nach den dort festgeschriebenen Kriterien und Umfang |

## Ideen

Alle Ideen sind `DEFERRED`: gesammelt, nicht beschlossen. Die letzte Spalte
nennt, was vor einer Umsetzung zu klären ist. Die Reihenfolge innerhalb einer
Gruppe ist keine Priorität.

### Tutor und Lernen

| ID | Idee | Beleg | Vor der Umsetzung zu klären |
|---|---|---|---|
| TUTOR-REPORT | Nach mehreren Tutor-Fragen können Lernende ein Zeugnis anfordern. | [LearningQuestions, Abschnitt 18](../ssot/ssot_function_definition_LearningQuestions.md#18-mvp-abgrenzung) | Rückmeldung oder Note? Benotung ist heute ausdrücklich nicht Teil des Tutors. Reichen die Bewertungen der laufenden Sitzung (dann ohne Datenbank)? |
| TUTOR-UML | Weitere UML-Notation in den Diagrammen: Nebenläufigkeit und Swimlanes, Aggregation, Komposition und Multiplizitäten | [UML-Profil](../ssot/ssot_function_definition_TutorUmlProfile.md) | Braucht der Unterricht sie, und lassen sie sich aus dem Sketch belegen? |
| TUTOR-CHALLENGE | Challenge-Modus mit kleinen Programmieraufgaben | – | Wer stellt die Aufgaben (Course Content oder KI), und wie wird die Lösung geprüft? |
| TUTOR-TELEMETRY | Gezielte Fragen zu dem, was beim Lauf tatsächlich passiert (Pins, Ausgaben, Zeiten) | – | Welche Laufzeitdaten gehen an den KI-Dienst? |
| TUTOR-COURSE | Lehrende geben Themen und Lernziele vor und konfigurieren den Tutor je Kurs. | [ADR 0006](adr/0006-unified-course-content-and-tutor-strategy.md) | Was soll über die heutigen Inhalte im Course Content hinaus einstellbar sein? |
| TUTOR-PROVIDER | Der Tutor funktioniert nur mit KI:connect.nrw und persönlichen Keys; das beschränkt ihn praktisch auf Schulen und Hochschulen in NRW. Er soll auch anderswo nutzbar sein. | [config.ts:706-711](../server/config.ts#L706-L711), [tutor.routes.ts:152](../server/routes/tutor.routes.ts#L152), [Issue #243](https://github.com/MoDevIO/UnoSim/issues/243) | Credential-Modell (nur persönliche Keys oder auch Server-Key) und Provider-Abstraktion festlegen |
| TUTOR-QUOTA | Zentrale KI-Kontingente für Einrichtungen | – | Hängt an `TUTOR-PROVIDER` (Server-Key) |
| TUTOR-PLUGIN | Den Tutor wie ein Plugin vom Simulator trennen | – | Schnittstelle zwischen Simulator und Tutor; sinnvoll zusammen mit `TUTOR-PROVIDER` |

### Nutzungsdaten und Konten

Größere Erweiterung, die aufeinander aufbaut: erst `DATA-USAGE`, dann
`DATA-LOGIN`, dann `DATA-PROGRESS`. UnoSim speichert heute für den Tutor weder
Sketches noch Antworten dauerhaft
([LearningQuestions](../ssot/ssot_function_definition_LearningQuestions.md)); jede dieser Ideen braucht deshalb eine eigene ADR
und eine Datenschutzentscheidung.

| ID | Idee | Beleg | Vor der Umsetzung zu klären |
|---|---|---|---|
| DATA-USAGE | Die Nutzung anonym in einer Datenbank speichern | [ADR 0007](adr/0007-mastery-driven-tutor-progression.md) (keine Kompetenzdatenbank) | Wozu werden die Daten gebraucht, was wird erfasst (Aktionen, Sketches, Antworten), wie lange, und wer darf sie sehen? |
| DATA-LOGIN | Wer möchte, legt ein Login an und ordnet die eigenen Daten sich selbst zu. Ohne Login bleibt alles anonym. | [ADR 0008](adr/0008-optional-gateway-authentication.md) | Eigene Konten oder Anmeldung der Einrichtung; Einwilligung (auch von Minderjährigen), Auskunft und Löschen |
| DATA-PROGRESS | Lernverlauf auswerten | [LearningQuestions, Abschnitt 18](../ssot/ssot_function_definition_LearningQuestions.md#18-mvp-abgrenzung) | Didaktikentscheidung: Wer sieht den Verlauf, und was folgt daraus? |

### Simulator und Hardware

| ID | Idee | Beleg | Vor der Umsetzung zu klären |
|---|---|---|---|
| EMU-PARTS | Bauteile anschließen, ohne zu verdrahten: ein Bauteil wählen (z. B. eine blaue LED) und seinen Anschlüssen Pins zuordnen. UnoSim zeichnet die Verbindungen dann selbst, ganz schwach. | ADR 0009 E2 (heute keine externen Bauteile) | Neue ADR; welche Bauteile zuerst; gilt es auch für den Host-Mock; wird die Zuordnung mit dem Sketch gespeichert? |
| EMU-BOARDS | Weitere Boards (ATtiny84, Raspberry Pi Pico mit rp2040js) | [shared/boards.ts](../shared/boards.ts) | Bedarf aus dem Unterricht |
| EMU-EEPROM | Den EEPROM-Inhalt über das Neuladen der Seite hinaus behalten (heute nur, solange der Worker des Tabs lebt) | [host.ts:39](../packages/avr-emulator/src/worker/host.ts#L39) | EEPROM im Browser speichern (localStorage je Board)? |
| EMU-TIMEOUT | Längere oder unbegrenzte Läufe im Browser (heute 1–300 s wie im Host-Mock) | [messages.ts:14](../packages/avr-emulator/src/protocol/messages.ts#L14), ADR 0009 E8 | Mit welcher Bedienung? |

### Rückmeldungen zur Laufzeit

| ID | Idee | Beleg | Vor der Umsetzung zu klären |
|---|---|---|---|
| EMU-LINES | Zeilennummern auch für Funde zur Laufzeit (heute nur aus der statischen Analyse) | [IoRegistry-SSOT, Zusammenführung](../ssot/ssot_function_definition_IoRegistry.md#zusammenführung-von-statik-und-laufzeit-beide-backends) | Lohnt der größere Build (ELF mit Debug-Zeilen)? |
| EMU-PINTABLE | Ein `digitalWrite` ohne Pegeländerung auch zur Laufzeit dem Pin zuordnen (heute findet ihn nur die statische Analyse) | [io-usage.ts](../packages/avr-emulator/src/io/io-usage.ts), ADR 0009 E7 | Zuordnung über `lpm`-Zugriffe auf die Pin-Tabelle kurz vor dem PORT-Zugriff? |

### Bibliotheken und Projekte

| ID | Idee | Beleg | Vor der Umsetzung zu klären |
|---|---|---|---|
| PROJ-PERSIST | Projekte speichern, importieren und exportieren, samt benötigter Bibliotheken | [Libraries-SSOT, 8.4](../ssot/ssot_function_definition_Libraries.md#84-spätere-erweiterung-persistente-und-übertragbare-projekte) (Anforderungen stehen schon fest) | Im Browser, als Datei oder mit Konto (`DATA-LOGIN`)? |
| LIB-EDIT | Ausgewählte Bibliotheken wieder entfernen und ihre Version wechseln | [Libraries-SSOT](../ssot/ssot_function_definition_Libraries.md) | Wie sieht der Dialog aus? |
| LIB-MANAGER | Freier Bibliotheksmanager mit Import aus GitHub und ZIP | [Libraries-SSOT](../ssot/ssot_function_definition_Libraries.md) (heute bewusst kuratierter Katalog) | Auflösung, Sicherheit und Betrieb fremder Bibliotheken |

## Wartung

| ID | Befund | Risiko | Beleg | Status | Nötige Entscheidung |
|---|---|---|---|---|---|
| BUILD-IDENTITY-SERVICE | Route, Compiler und Worker halten eigene Cache-Regeln (Fingerprints, Locks, Aufräumen); HEX, Ausgabe und Build-Record werden einzeln und in zwei Ablagen veröffentlicht, ohne gemeinsamen Veröffentlichungszeitpunkt. Die Umgehung der Build-Identität durch den Route-Cache ist behoben (#349). | gering | Analyse 24.10.2026, Paket 3; [arduino-compiler.ts](../server/services/arduino-compiler.ts), [compile-worker.ts](../server/services/workers/compile-worker.ts) | DEFERRED | Umbau: ein Compiler-Service besitzt Identität, Gültigkeit und das Build-Ergebnis als Einheit (Diagnosen, Abbild, Metadaten), Route und Worker nur Transport und Scheduling; Migration bestehender Cache-Einträge ist Teil des Pakets |
| SOURCE-CONTEXT | Teile der Oberfläche lesen das gewählte Board aus einem global veränderlichen Zustand (`lib/active-board.ts`), den die Seite beim Rendern schreibt; Projekt-Snapshot und Board werden nicht als gemeinsamer Kontext mit Quellstand weitergereicht. Die nachgewiesenen Fehler (Tutor ohne Board und Header, Registry nach Uno-Regel) sind behoben (#346, #347). | gering | Analyse 24.10.2026, Paket 2; [active-board.ts](../client/src/lib/active-board.ts) | DEFERRED | Verarbeitungskontext aus `SourceProject`, Board und Snapshot-Identität für Analyse, Compile, Tutor und UI-Helfer; Pins intern numerisch, Namen nur an den Grenzen |
| PARSER-COST | Die Parser (`shared/parser-patterns.ts`, `io-registry-parser`, `code-parser`, Tutor-Sketch-Fakten) werten Quelltext bis 128 KiB mit regulären Ausdrücken im einzigen Serverprozess aus. Die bekannten quadratischen Fälle sind behoben, ein Lauf mit krummen Eingaben und Zeitgrenze steht in der Unit-Suite; bewiesen ist die Linearität nicht für jedes Muster. | gering | [tests/shared/parser-cost.test.ts](../tests/shared/parser-cost.test.ts) | DEFERRED | Auswertung langer Quelltexte langfristig im Worker statt im Hauptprozess |
| AVR8JS-PATCHES | Das Paket korrigiert vier Fehler von avr8js 0.21.1 im eigenen Code (RXC beim Schreiben von UCSR0B, REFS2 und GIMSK/GIFR sowie Timer-1-PWM des ATtiny85); dazu kommt die eigene Konfiguration für den Mega 2560, die avr8js nicht mitbringt. Nicht selbst korrigiert sind falsche Statusflags einiger Rechenbefehle ([#186](https://github.com/wokwi/avr8js/issues/186), Korrektur in [PR #187](https://github.com/wokwi/avr8js/pull/187) offen); kompilierte Sketches lesen sie nach der Prüfung vom 2026-12-07 nicht, nur eigenes Lesen von `SREG` oder Inline-Assembler sähe sie. Ein Update von avr8js kann die Korrekturen brechen oder überflüssig machen; gemeldet am 2026-12-07 als [#191](https://github.com/wokwi/avr8js/issues/191), [#192](https://github.com/wokwi/avr8js/issues/192), [#193](https://github.com/wokwi/avr8js/issues/193), [#194](https://github.com/wokwi/avr8js/issues/194). | gering | [README des Pakets](../packages/avr-emulator/README.md#avr8js-0211-corrections-and-known-differences) | DEFERRED | Auf Antwort von avr8js warten; vor jedem Update die Korrekturen gegen die Tests prüfen |
| EDITOR-INDENT | Betrifft nur die **Einrückung beim Tippen** (Enter, Einrückungsregeln von Monaco): Sie rückt `case`-Marken und ein `else` zu einem verschachtelten `if` ohne Klammern nicht wie erwartet ein (die klammerlose Anweisung selbst rückt sie richtig ein, siehe `editor-typing.spec.ts`); Monacos zeilenweise Regeln können diese Fälle nicht unterscheiden. **„Format Code“** ist eine eigene Funktion und rückt diese Fälle nach der Programmstruktur ein ([SSOT CodeFormatting](../ssot/ssot_function_definition_CodeFormatting.md)); wer beim Tippen falsch eingerückt hat, korrigiert es damit. | gering | [arduino-language-configuration.ts](../client/src/lib/editor/arduino-language-configuration.ts), [editor-typing.spec.ts](../e2e/editor-typing.spec.ts) | DEFERRED | Einrückung beim Tippen über einen eigenen `onEnter`-Handler an den Formatter anbinden, oder so lassen |

## Wo liegt was (bewusst nicht in diese Datei verschoben)

Diese Datei führt, was **offen** ist. Alles andere bleibt, wo es ist, weil es
Beleg, Verfahren oder Vertrag ist und nicht Aufgabe:

| Dokument | Rolle | Warum getrennt |
|---|---|---|
| [proposals/human-tests.md](proposals/human-tests.md) | Schritt-für-Schritt-Anleitungen zu den `HUMAN`-Punkten | Verfahren mit Befehlen, zu lang für eine Liste; wird mit dem Browser-Emulationsplan gelöscht |
| [proposals/browser-emulation-plan.md](proposals/browser-emulation-plan.md), [-status.md](proposals/browser-emulation-status.md) | Plan und Verlauf der Browser-Emulation | Historie mit PR-Belegen; wird nach Abschluss gelöscht |
| [QUALITY_AUDIT.md](QUALITY_AUDIT.md) | Stichtagsbericht vom 2026-12-10 mit Arbeitsplan `QA-01`–`QA-46`, Entscheidungen D-1–D-7 und Aufgaben für Menschen H-1–H-5 | Aufgaben mit Anleitung und Prüfschritten, zu lang für diese Liste; der Stand steht in den PRs (`QA-xx` im Titel) |
| [adr/](adr/), [../ssot/](../ssot/) | Entscheidungen und Verträge | Normativ |
| GitHub-Issues (#243) | Diskussion zu einzelnen Punkten | Hier nur verlinkt |

**Ideen** gehören in den Abschnitt [Ideen](#ideen), in die passende Gruppe und
mit der Frage, die ihre Umsetzung entscheidet. Andere Dokumente verweisen
dorthin, statt eigene Ideenlisten zu führen. Kommt eine Idee auf die
Prioritätenliste, bekommt sie einen Rang.
