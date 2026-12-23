# UnoSim – Qualitätsaudit und Arbeitsplan (Stand 2026-12-13)

> **Nicht normativ (Stichtagsbericht mit Arbeitsplan).** Zweite Runde nach dem
> Audit vom 2026-12-10. Bestandsaufnahme von `main` @ `738d6f0f2` (geprüft am
> 2026-12-13), dazu die offenen PRs #498–#506. Geprüft wurden die
> Softwarequalität nach ISO/IEC 25010, die Tests, die Dokumentation und das
> Repository. Abschnitt 1.1 zieht die Bilanz der ersten Runde, Abschnitt 4.5
> analysiert die Entwicklungsgrafik und die Abhängigkeitsgraphen. Abschnitt 6
> enthält die neue Aufgabenliste, fortlaufend ab `QA-47`; wie eine
> Agenten-Session sie abarbeitet, regelt Abschnitt 5. Verbindliche Verträge
> bleiben die ADRs und SSOTs. [OPEN_POINTS.md](OPEN_POINTS.md) verweist unter
> `QA-2026-12b` hierher. Der Plan der ersten Runde steht in der Git-Historie
> (`git show 738d6f0f2:docs/QUALITY_AUDIT.md`).
>
> **Abschlussplan (Nachtrag 2026-12-13 abends, `main` @ `7dacfcc8a`;
> Startauftrag: `docs/proposals/qa-final-agent-prompt.md` (nach `QA-60` gelöscht)):** Die
> offenen Aufgaben sind am Code und an den CI-Logs nachgeprüft und neu gefasst
> (`QA-49`, `QA-51`, `QA-52`, `QA-56`), dazu kommen `QA-58`–`QA-60`. Ziel und
> belegte Flakes stehen in 6.F, die Runden A–C in 5.1.

**Inhalt:**
[1 Gesamtbewertung](#1-gesamtbewertung) ·
[2 Kennzahlen](#2-kennzahlen) ·
[3 ISO/IEC 25010](#3-bewertung-nach-isoiec-25010) ·
[4 Befunde](#4-befunde) ·
[5 Arbeitsweise](#5-arbeitsweise-für-agenten) ·
[6 Aufgaben](#6-aufgaben) ·
[7 Entscheidungen](#7-entscheidungen-nicht-autonom) ·
[8 Menschen](#8-aufgaben-für-menschen) ·
[9 Keine Aufgabe](#9-bewusst-keine-aufgabe)

Quellcode wird in diesem Dokument als Code-Span (`pfad:zeile`) genannt, nicht
verlinkt: Spätere Aufgaben verschieben Dateien, und ein Link würde dann das
Doku-Gate brechen. ✓ heißt, der Befund ist am Code oder durch eine Messung
nachgeprüft. **(R)** heißt, er ist beobachtet, aber nicht auf seine Ursache
geprüft; die Aufgabe prüft ihn zuerst.

---

## 1. Gesamtbewertung

**Gut (2).** Gegenüber dem 2026-12-10 („Gut (2–3)“) hat sich das Projekt
messbar verbessert:

- Alle Gates sind grün. SonarQube meldet 0 Befunde und 0 offene Hotspots bei
  86,8 % Coverage.
- Die blinden Flecken der ersten Runde sind geschlossen: Testcode ist
  typgeprüft (0 statt 501 Fehler), die Schichtregeln laufen ohne Zyklus, die
  Serial-Anzeige folgt der Baudrate, das Board ist per Tastatur bedienbar, ein
  verwaistes Compile-Lock heilt sich selbst.
- 57 PRs in drei Tagen (10.–12.12.), und `main` blieb grün: ein einmaliger
  Gateway-Fehler in 42 CI-Läufen.
- Die Abhängigkeitsgraphen zeigen die Schichtung jetzt sauber (4.5): Der Client
  erreicht kein Servermodul mehr (16.11.: 29), `shared` hängt nicht mehr von
  `server` ab, und kein Modul liegt in einem Zyklus (16.11.: 14).

Die neuen Befunde sind klein. Zwei davon schwächen aber Kontrollen, auf die
sich das Projekt verlässt:

| Blinder Fleck | Folge |
|---|---|
| Die E2E-Stabilitätsprüfung liest die Race-Zusammenfassung, bevor der Reporter sie schreibt | Sie meldet in jedem Lauf „stabil“; ihr Schwellwert greift nie. Ein flackernder Tutor-Test (LC-04) fällt nur in der Playwright-Zeile auf ✓ |
| Der dokumentierte Meldeweg für Sicherheitslücken ist abgeschaltet | `docs/SECURITY.md` verweist auf GitHub Private Vulnerability Reporting, das deaktiviert ist ✓ |
| Das Schließen der Ausgabe und das Zeichnen des Plotters hatten keinen E2E-Test | Eine Layout-Regression von react-resizable-panels 4 fiel nur in einer Messung auf (in #502 behoben, mit Test) ✓ |
| Die Major-Updates stauen sich als PRs | Neun PRs warten auf den Merge; React 19 bringt 582 `act()`-Warnungen und +79 kB im initialen Ladepfad ✓ |

### 1.1 Bilanz des Audits vom 2026-12-10

| Teil | Stand |
|---|---|
| Aufgaben QA-01–QA-46 | Alle 46 haben einen gemergten PR (#442–#492). Offen ist nur der Rest von `QA-40` (Temp-Sweep nach Alter, Docker-Flags je Aufruf) in #506. `QA-41` Schritt 3 ist **nicht nötig**: Der 60-s-Cache der Modellliste (#463) lässt einen Aufruf je Minute und Key, und ohne die Prüfung würde ein veraltetes Modell zum Fehler, statt still auf „Automatisch“ zu fallen. |
| Entscheidungen D-1–D-7 | Alle entschieden und umgesetzt: D-1 #489, #490 · D-2 #495 · D-3 über `QA-20` #492 · D-4 #493 · D-5 #494 (erster Lauf grün) · D-6: Vitest 5 #496 und TypeScript 7 #497 gemergt, die übrigen neun Kandidaten in acht PRs #498–#505 offen · D-7 #491 |
| Aufgaben für Menschen H-1–H-5 | H-1 erledigt (`gh-pages` hat 1 Commit, Klon 1,4 MB); H-2, H-3 und H-4 offen (8), wobei die Graphen `graph*.svg` aus H-4 inzwischen gewollt sind (4.5); H-5 bleibt |

## 2. Kennzahlen

Gemessen am 2026-12-13 auf `738d6f0f2` (`main`); zum Vergleich die Werte vom
2026-12-09/10 auf `dec4dce64`.

| Prüfung | 2026-12-10 | 2026-12-13 | nach Runde C (2026-12-14) |
|---|---|---|---|
| SonarQube (voller Scan mit Coverage) | Gate OK · 0 Bugs, 0 Vulnerabilities, 0 Code Smells, 0 offene Hotspots · Coverage 86,6 % (Line 88,8 %, Branch 83,8 %) · Duplikation 0,1 % · 70.003 NCLOC, 6.602 Funktionen | Gate OK · 0 Bugs, 0 Vulnerabilities, 0 Code Smells, 0 offene Hotspots · Coverage 86,8 % (Line 89,0 %, Branch 84,0 %) · Duplikation 0,1 % · 70.646 NCLOC, 6.668 Funktionen | Gate OK · 0 Bugs, 0 Vulnerabilities, 0 Code Smells, 0 offene Hotspots · Coverage 86,9 % (Line 89,2 %, Branch 83,9 %; nach den Tests dieses PR, vorher 86,6 %) · Duplikation 0,1 % · 71.082 NCLOC, 6.751 Funktionen (Gate-Lauf 2026-12-14, 10:26 UTC, vorher 09:13) |
| Unit-Tests (`npm run test:unit`) | 539 Dateien, 5.765 Tests grün (41 s App, 8 s Emulator), 1 übersprungen | 558 Dateien, 5.893 Tests grün (57 s App, 8 s Emulator), 1 übersprungen | 566 Dateien, 5.950 Tests grün (52 s App und Emulator zusammen), 1 übersprungen; fünfmal unter Dauerlast (Last bis 54) ohne Fehlschlag, mit und ohne Coverage |
| `tsc` für Produktion, `tests/`, `e2e/` | 0 / **501** / 0; `tests/` und `e2e/` in keinem Gate | 0 / 0 / 0, alle in `npm run check` (TypeScript 7.0.2, 3 s) | 0 / 0 / 0, alle in `npm run check` |
| Lint, Knip (beide Profile), dependency-cruiser, `npm run check:docs` | je 0 Befunde (468 Module, 1.811 Abhängigkeiten; 108 Markdown-Dateien) | je 0 Befunde (477 Module, 1.861 Abhängigkeiten, keine Zyklen; 89 Markdown-Dateien) | je 0 Befunde (480 Module, 1.876 Abhängigkeiten, keine Zyklen; 90 Markdown-Dateien) |
| Bundle, initialer Ladepfad | 693.517 von 745.000 Byte | 697.684 von 715.000 Byte (Puffer 17 kB). Mit React 19 (#499) 789.030 Byte, Grenze dort 813.000 | 811.501 von 836.000 Byte (nach `QA-49`; vorher 823.298 von 848.000) |
| `npm audit` | Produktion 0 · Dev 7 (1 niedrig, 6 moderat) | Produktion 0 · Dev 1 niedrig (esbuild; behoben in #505) | Produktion 0 |
| `npm outdated` | – | 56 Pakete: 19 Major (11 davon in den D-6-PRs), 2 Minor einer 0.x-Version (esbuild, monaco-editor 0.53 → 0.58), 35 Minor/Patch | – |
| Testsuite | 572 Vitest-Dateien, davon 1 in keinem Projekt; 12.801 `expect()`, 1,9 % schwach; 7 Snapshot-Assertions | 590 Vitest-Dateien in 7 Projekten und 6 `node:test`-Skripte, alle in der CI; 13.048 `expect()`, 2,5 % schwach (`toBeDefined`, `toBeTruthy`, `toBeFalsy`, `not.toBeNull`); 7 Snapshot-Assertions; 4.879 Testdefinitionen; kein `.only` | – |
| E2E | 126–128 Tests in Chromium, Smoke in Firefox und WebKit | 128 Tests in Chromium (1,5 min), davon 1 flaky (LC-04); Smoke in Firefox und WebKit in der CI | 139 Tests in vier Projekten (Chromium, `server-runs`, Firefox- und WebKit-Smoke), alle grün; Chromium dreimal mit `--repeat-each=3 --retries=0`; die CI scheitert jetzt an jedem Test, der seinen Retry brauchte |
| Komplexität | – | 52 von 5.890 Funktionen mit zyklomatischer Komplexität über 15 (8,8 je 1.000), Mittel 2,87; Sonar (Cognitive Complexity) 0 Befunde | – |
| `act()`-Warnungen der Client-Tests | – | 1 mit React 18; 582 in 12 Dateien mit React 19 (#499) | 0; ein Client-Test scheitert bei einem Update außerhalb von `act()` |
| Commits | 100 % Conventional Commits (letzte 300 ohne Merges) | 100 % (letzte 300 ohne Merges); 150 Commits und 57 PRs seit `dec4dce64` | – |
| CI | – | 42 Läufe „CI (Quality Gate & Coverage)“, 1 rot (einmaliger Gateway-Fehler), im Mittel 5 min; Lasttest-Workflow: 1 Lauf, grün | die letzten drei Läufe auf `main` (`eaae22a4`, `d2a8514b`, `b9c2a664`) grün mit `attempt` 1; Lasttest-Workflow manuell grün (Lauf 49263736446) |
| Repository | 169 MB, davon 148 MB im Branch `gh-pages`; `main` 20,7 MB | Klon von `main` 20 MB, von `gh-pages` 1,4 MB (1 Commit). Der lokale Arbeitsklon hält 206 MB, davon fast alles Altobjekte | – |
| Abhängigkeitsgraph des Clients | – | 275 Module, 910 Kanten, 0 Zyklen (16.11.: 241, 761, 14 Module in Zyklen) | – |

## 3. Bewertung nach ISO/IEC 25010

Note 1 = sehr gut … 5 = mangelhaft. In Klammern die Note vom 2026-12-10.

| Merkmal | Note | Stärke | Wichtigste Schwäche | Aufgaben |
|---|---|---|---|---|
| Funktionale Eignung | 2 (2–3) | Serial im Takt der Baudrate, Entwurf überlebt den Reload (D-2), Abnahmen M1–M3 | Vier deutsche Texte im experimentellen Arbeitsbereich ✓ | QA-47 |
| Leistungseffizienz | 2–3 (3) | Pin-Polling nur bei Änderung, inkrementeller Serial-Pfad, Backpressure | Ladepfad nahe der Grenze; React 19 und react-resizable-panels 4 heben ihn um 79 und 30 kB; selten genutzte UI im Index-Chunk ✓ | QA-49, D-8 |
| Kompatibilität | 2–3 (3) | Smoke in Firefox und WebKit, versionierte iframe-API | 19 Major-Versionen im Rückstand, davon 8 ohne PR (eine bewusst: `@types/node`) ✓ | D-9 |
| Interaktionsfähigkeit | 2–3 (3–4) | Board per Tastatur, axe-Check, Seitentitel, Zoom | Deutsche Reste in der englischen UI ✓ | QA-47 |
| Zuverlässigkeit | 2–3 (3) | Watchdog, Lock-Heilung, Fehlergrenzen je Panel, Run-Tokens | E2E-Stabilitätsprüfung ohne Wirkung, ein flackernder E2E-Test ✓; 582 `act()`-Warnungen mit React 19 ✓; ein Cleanup-Test kippt unter Last (R) | QA-48, QA-51, QA-52 |
| Sicherheit | 2 (2) | strenge CSP (`script-src 'self' blob:`), WebSocket-Limits, fail-closed Produktionskonfiguration; Docker-Aufrufe je Unterbefehl in #506 (offen) | Meldeweg abgeschaltet ✓; Sandbox-Basisimage auf schwimmendem Tag ✓ | D-10, H-2, QA-53 |
| Wartbarkeit | 2 (2–3) | Testcode typgeprüft, keine Zyklen, Schichtregeln, kebab-case, 0 Sonar-Befunde | Seiten-Hook (949 Zeilen, Fan-out 52) unverändert (9); ~60 Zeilen deutsche Kommentare ✓; Konfig-Reste ✓ | QA-47, QA-50 |
| Übertragbarkeit | 2 (2) | Docker-Profile, Node gepinnt, TypeScript 7 neben 6 | `npm ls` meldet einen ungültigen Peer (TypeScript-7-Alias) ✓; Tutor an KI:connect gebunden (`TUTOR-PROVIDER`) | QA-50 |

## 4. Befunde

Jeder Befund steht mit Beleg und Lösungsweg in der genannten Aufgabe oder
Entscheidung.

### 4.1 Software

| Befund | Aufgabe |
|---|---|
| Vier deutsche UI-Texte im experimentellen Arbeitsbereich: „Code anzeigen“, „Simulation anzeigen“, „Tutor anzeigen“ (`client/src/components/simulator/experimental-workspace.tsx:128-132`) und „Standardlayout wiederherstellen“ (`:517`) ✓ | QA-47 |
| Rund 60 Zeilen deutsche Code-Kommentare in 9 Dateien, vor allem der Kopf von `shared/logger.ts` und die Sandbox-Phasen `server/services/sandbox/execution-phases/*` ✓ | QA-47 |
| Der initiale Ladepfad liegt bei 697.684 von 715.000 Byte. React 19 (#499) und react-resizable-panels 4 (#502) heben ihn um 79 und 30 kB; der experimentelle Arbeitsbereich und das Beispielmenü liegen im Index-Chunk, obwohl das erste Bild sie nicht braucht ✓ | QA-49, D-8 |
| Der Client importiert den Typ `SeverityLevel` aus `shared/reserved-names-validator.ts`, einem Modul mit `node:crypto` (`client/src/components/features/parser-output.tsx:17`); der Build lässt den Typimport fallen, der Graph zeigt ihn als `crypto` ✓ | QA-50 |
| `/.vite/manifest.json` des Builds ist öffentlich (Express 4 liefert Dotfile-Ordner); mit Express 5 (#498) erledigt ✓ | – (#498) |
| Gut: Die Produktion startet ohne Gateway-Secret, Trusted Proxy und Beispiel-Hosts nicht (fail-closed); CSP, HSTS, COOP/CORP, `nosniff` und `no-referrer` sind gesetzt; unbekannte API-Pfade antworten mit JSON ✓ | – |

### 4.2 Tests

| Befund | Aufgabe |
|---|---|
| `e2e/global-teardown.ts` liest `test-results/race-condition-summary.json`, bevor `e2e/race-condition-reporter.ts:116` (`onEnd`) sie schreibt: Playwright ruft den Global-Teardown vor `onEnd` auf. Der Teardown meldet in jedem Lauf „No race-condition summary file found“ und „Environment is stable“, sein Schwellwert greift nie ✓ | QA-48 |
| LC-04 (`e2e/tutor-mocked-lifecycle.spec.ts:392`) war am 2026-12-13 auf `main` flaky: Ein Route-Callback leitete per `page.request.post` weiter, als der Test schon endete. Drei weitere Tutor-Specs haben dasselbe Muster ✓ | QA-48 |
| Mit React 19 (#499) schreiben die Client-Tests 582 `act()`-Warnungen in 12 Dateien (React 18: 1); die Tests sind grün, die Aktualisierungen außerhalb von `act` machen sie aber reihenfolgeabhängig ✓ | QA-51 |
| `tests/server/services/compile-build-path-cleanup.test.ts` scheiterte im pre-push mehrfach, wenn parallel andere Testläufe liefen; allein ist er grün. Der Wanduhr-Kostentest `tests/shared/parser-cost.test.ts` ist ein weiterer Kandidat (R) | QA-52 |
| 43 deutsche Testtitel und `describe`-Namen in `tests/server/services/serial-output-batcher.test.ts` (24) und `tests/client/serial-monitor-baudrate-rendering.test.tsx` (19), dazu deutsche Kommentare in beiden ✓ | QA-47 |
| Das Schließen der Ausgabe und das Zeichnen des Plotters hatten keinen E2E-Test; beide kommen mit #502 (`e2e/output-panel-layout.spec.ts`) und #500 (`e2e/serial-plotter.spec.ts`) ✓ | – (PRs) |
| Der CI-Job „Production Gateway Deployment“ (Installer-Topologie) scheiterte beim Warten auf das Gateway: `connect ECONNREFUSED 127.0.0.1:8443`. Fünfmal an verschiedenen PRs (#481, #500, #503, #507, #513, auch an einem reinen Doku-PR), jeweils grün beim Neustart ✓ | QA-56 |
| Die E2E-Stufe von `./run-tests.sh` dauert über 6 Minuten, die Browser-Suite allein 1,5 Minuten. Ursache ist der Firefox der Cross-Browser-Smoke-Tests: Playwrights Firefox-Build 1509 startet unter macOS 27 nicht (`sandbox_extension_issue_file_to_process failed … Operation not permitted`, danach CPU-Last bei 98 % bis zum Start-Timeout von 180 s je Test und Wiederholung); WebKit läuft in 15 s. Dazu kam Dauerlast durch `fileproviderd` und `cpptools` (zusammen rund zwei Kerne) ✓ | QA-57 |
| Stark: alle Vitest-Dateien in einem Projekt, kein `.only`, Fake-Timer in 57 Dateien, E2E fast nur über `data-testid` (253) und `getByRole` (197) | – |

### 4.3 Dokumentation

| Befund | Aufgabe |
|---|---|
| `docs/SECURITY.md:10` nennt als einzigen Meldeweg GitHub Private Vulnerability Reporting; es ist abgeschaltet (`{"enabled": false}`) ✓ | D-10, H-2 |
| `docs/OPEN_POINTS.md`: Die Zeile `QA-2026-12` und die Angabe zum Bundle-Budget (693.517 von 745.000 Byte) sind veraltet ✓ | erledigt (#507, QA-55) |
| `docs/PROJEKTBERICHT.md`: Entwicklungsgrafik und Tabelle endeten am 02.12. ✓ | erledigt (#507) |
| Gut: Die Sprachregel D-1 ist erfüllt: alle 16 SSOTs Deutsch, keine der 34 übrigen geprüften Doku-Dateien deutsch oder gemischt; `check:docs` prüft 89 Dateien ohne Befund ✓ | – |

### 4.4 Repository

| Befund | Aufgabe |
|---|---|
| Neun offene PRs (#498–#506): acht D-6-Updates und der Rest von `QA-40` ✓ | erledigt: alle gemergt (#498–#501, #503, #504 einzeln, der Rest gebündelt in #513) |
| `sonar-project.properties:6` und `:8` setzen `sonar.sources` doppelt; es gilt die zweite Zeile ✓ | QA-50 |
| `Dockerfile.sandbox:3` baut auf `debian:stable-slim`, das mit jeder Debian-Version springt; alle Basisimages sind nur per Tag referenziert, nicht per Digest ✓ | QA-53 |
| `npm ls` endet mit `ELSPROBLEMS`: Der Alias `@typescript/native` (TypeScript 7.0.2) unterschreitet die optionale Peer-Range von `@typescript-eslint/typescript-estree` (≥ 7.1). Folgenlos, solange das experimentelle tsgo-Backend nicht eingeschaltet ist ✓ | QA-50 |
| Neue Majors außerhalb von D-6: helmet 9 (Produktion), commitlint 21, jest-dom 8, plugin-react 6, concurrently 10, lint-staged 17, eslint-plugin-unicorn 81; dazu monaco-editor 0.58 und 35 Minor/Patch-Updates ✓ | D-9 |
| Die Abhängigkeitsgraphen entstehen von Hand, ohne Skript und Doku ✓ | QA-54 |
| Der lokale Arbeitsklon hält 206 MB, ein frischer Klon von `main` 20 MB ✓ | H-4 |

### 4.5 Grafiken

#### Entwicklungsgrafik

`docs/PROJEKTBERICHT_ENTWICKLUNG.svg` ist bis `738d6f0f2` (12.12.2026)
fortgeschrieben: 47 statt 42 Stichtage, dazu ein gemeinsames Label „10.–12.12.
Audit + Refactoring“ (die Marker liegen enger als eine Label-Breite).

- **Commits** 2.181 → 2.396 (+215 in zehn Tagen) und **Testdefinitionen**
  4.765 → 4.879 (+114). Der Anstieg liegt fast ganz am 10.–12.12. (+150
  Commits), getragen von der Umsetzung des Audits; steiler waren zuletzt
  30.09.–09.10. (+300 in neun Tagen) und der 19.10. (+103 an einem Tag).
- **LOC-Proxy** 75.966 → 76.617 (+651): Die Grafik zählt jetzt auch `tools/`
  und `scripts/`, wie SonarQube. Daher bleibt das Tutor-Evaluationstooling
  (QA-43, 4.441 Zeilen) beim Umzug aus `server/` nach `tools/` im Zählbereich;
  der künstliche Rückgang am 10.12. entfällt. Der Wert ist weiterhin ein
  Git-Snapshot-Proxy und nicht Sonars exaktes `ncloc`.
- **Komplexität** je 1.000 TS/TSX-Funktionen 10,2 → 10,2: Die absolute Zahl
  stieg leicht (68 → 69), ebenso der Nenner (6.683 → 6.755); die Erweiterung
  des Zählbereichs auf Tutor-Evaluation und weitere Werkzeuge ist damit
  sichtbar.
- Hinweis für die nächste Fortschreibung: Die Y-Achsen von Tests (5.000) und
  Commits (2.500) sind zu 98 % und 96 % ausgeschöpft; die Skalen in
  `scripts/project-history-chart.mjs` dann anheben. Erledigt mit der
  Fortschreibung bis zum 23.12.2026 (6.000 und 3.000).

#### Abhängigkeitsgraphen

`graph.svg`, `graph-archi.svg` und `graph-folder.svg` im Wurzelverzeichnis sind
lokal und ignoriert (`.gitignore`). Sie entstanden am 16.11.2026 von Hand und
sind am 13.12.2026 neu erzeugt. `graph.svg` stammte von madge; der Neubau nutzt
dependency-cruiser (schon Abhängigkeit des Projekts) mit madges Darstellung
(dunkler Grund, rot für Zyklen), weil madge nur als ungeprüfter Download
verfügbar gewesen wäre.

| Grafik | 16.11.2026 | 13.12.2026 |
|---|---|---|
| `graph.svg`: Module, die `client/src` erreicht | 241 Module, 761 Kanten; 170 Client, 42 `shared`, 29 `server`; 14 Module in Zyklen | 275 Module, 910 Kanten; 196 Client, 32 `shared`, 45 Emulator-Paket, 0 `server`; keine Zyklen |
| `graph-archi.svg`: Architektur der vier Wurzeln des Erreichbarkeits-Gates | 406 Knoten, 1.518 Kanten, 45 Cluster | 430 Knoten, 1.640 Kanten, 45 Cluster |
| `graph-folder.svg`: Ordnerebene | 40 Ordner, 212 Kanten, eine Kante `shared` → `server/services` | 39 Ordner, 208 Kanten, keine Kante von `shared` nach `server` |

- **Schichtung:** Kanten laufen nur noch von `client/src` und `server` nach
  `shared` (15 und 24 Ordnerkanten) und ins Emulator-Paket. Die Kante von
  `shared` nach `server` ist weg (`QA-33`, Regel `shared-not-to-app`); deshalb
  zieht der Client-Graph keine 29 Servermodule mehr mit (Compiler, Sandbox,
  Konfiguration).
- **Zyklen:** Am 16.11. lagen 14 Module in Zyklen, darunter
  `arduino-board.tsx`, die Pin-Polling-Engine, `use-tutor.ts`,
  `use-compile-and-run.ts`, `use-simulation-controller*.ts` sowie die Paare
  `shared/libraries.ts`/`library-catalog-schema.ts` und
  `shared/tutor-diagnostics.ts`/`tutor-diagnostic-description.ts`. Heute
  keines; das Gate `no-circular` hält es so.
- **Kopplung:** Den größten Fan-out hat weiter
  `use-arduino-simulator-page.tsx` (52 Importe, 16.11.: 53) – der Seiten-Hook
  bleibt das Kopplungszentrum (9). Neu unter den meistimportierten Modulen ist
  `settings-store.ts` (23 Importeure) aus `QA-34`, wie beabsichtigt. `boards.ts`
  (50) und `schema.ts` (29) bleiben die meistgenutzten gemeinsamen Module.
- **Wachstum:** Der Client-Graph wuchs um 34 Module, aber nur, weil
  dependency-cruiser das Emulator-Paket auflöst (45 Module), madge nicht. Ohne
  das Paket und die zwei Artefakt-Knoten sind es 13 Module weniger: 29
  Servermodule fallen weg, `shared` hat 10 weniger, der Client 26 mehr
  (Settings-Store, Sketch-Entwurf, Fehlergrenzen, Typen aus `QA-33`).
- **Artefakte:** Der Knoten `crypto` entsteht aus dem Typimport von
  `SeverityLevel` (4.1); `recharts/types/component` aus dem tiefen Typimport
  der Plotter-Legende; `.`, `fs` und `dns` im Ordnergraphen sind Wurzeldateien
  und Node-Kernmodule des Servers. Der Cluster `packages/avr-emulator/tests`
  vom 16.11. fehlt, weil der Neubau wie das Erreichbarkeits-Gate nur
  `packages/avr-emulator/src` einbezieht; seine Kanten liefen von den Tests zum
  Quellcode, nicht umgekehrt.
- **Lesbarkeit:** `graph.svg` misst 4.344 × 14.974 pt und taugt nur vergrößert;
  für Fragen zu einem Modul ist `npx depcruise --focus <regex>` besser.
  `QA-54` macht die Erzeugung reproduzierbar.

---

## 5. Arbeitsweise für Agenten

Dieser Abschnitt ist die Arbeitsanweisung. Er gilt für jede Session, die
Abschnitt 6 abarbeitet. Er ist für Claude Sonnet geschrieben und gilt für
jedes Modell.

### 5.1 Start und Fortsetzen

Startprompt für den Maintainer:

```text
Arbeite docs/QUALITY_AUDIT.md ab. Lies Abschnitt 5 (Arbeitsweise) und arbeite
die Aufgaben aus Abschnitt 6 in der Reihenfolge der Tabelle 6.0 ab, beginnend
mit der ersten offenen Aufgabe ohne PR. Halte dich genau an Abschnitt 5 und an
das Ziel in 6.F. Frag zwischen den Aufgaben nicht nach; halte nur an den
Stopp-Punkten aus 5.6 an. Gib zum Schluss den Bericht nach 5.7.
```

- **Runden des Abschlussplans (6.F):** Eine Session kann nicht mergen, die
  späteren Aufgaben hängen aber an gemergten PRs. Deshalb drei Runden mit
  demselben Prompt:
  - **Runde A:** `QA-52`, `QA-56`, `QA-51`, `QA-58`, `QA-49` (je ein PR).
    `QA-52` zuerst: Seine Flake kann sonst den pre-push jeder anderen Aufgabe
    blockieren.
    `QA-59` und `QA-60` werden zurückgestellt. Danach prüft und mergt der
    Maintainer die PRs.
  - **Runde B:** `QA-59` (Flake-Jagd und Null-Toleranz-Gate). Merge.
  - **Runde C:** `QA-60` (Startklar-Nachweis und Abschluss). Merge.
- **Fortsetzen** in einer neuen Session: derselbe Prompt. Erledigte Aufgaben
  erkennt die Session an ihren PRs (5.2).
- **Ohne Eingaben zwischen den Runden:** den Prompt mit `/loop` starten (ohne
  Intervall); Claude setzt nach jeder Runde selbst fort.
- **Voraussetzungen:**
  - Arbeitsbaum sauber auf `main`.
  - `gh auth status` zeigt einen Account mit Push-Recht.
  - Node 24.20.0.
  - Optional: SonarQube unter `localhost:9000` mit `SONAR_TOKEN`, Docker,
    `arduino-cli`. Fehlt etwas, gilt 5.4 (CI übernimmt).

### 5.2 Reihenfolge und Abhängigkeiten

1. Die Reihenfolge ist die Spalte „Reihe“ der Tabelle in 6.0. Aufgaben mit
   dem Status „merged“ oder „erledigt“ sind abgeschlossen.
2. **Gibt es schon einen PR** (offen oder gemergt), die Aufgabe überspringen.
   Nachsehen in der PR-Liste, die die Session **einmal** zu Beginn holt
   (5.8), nicht mit einer Abfrage je Aufgabe.
3. **Abhängigkeit „nach QA-xx“:** Die Aufgabe beginnt erst, wenn QA-xx gemergt
   ist (ebenfalls aus derselben Liste). Sonst die
   Aufgabe zurückstellen und mit der nächsten weitermachen. Am Ende der Liste
   alle zurückgestellten Aufgaben einmal erneut prüfen.
4. **„Wartet auf D-x“:** Nur umsetzen, wenn in Abschnitt 7 bei D-x unter
   „Entschieden:“ eine Entscheidung steht. Sonst überspringen.

### 5.3 Ablauf je Aufgabe

1. `git status --porcelain` muss leer sein (sonst 5.6, ganz anhalten). Dann
   `git fetch origin && git switch -c <branch> origin/main`. Den Branch-Namen
   gibt die Aufgabe vor.
2. Hat sich `package-lock.json` seit der letzten Installation geändert:
   `npm ci`.
3. **Befund nachprüfen:** die genannten Stellen lesen.
   - Weicht der Code ab, die Aufgabe an den Ist-Stand anpassen.
   - Ist der Befund schon behoben, keinen PR anlegen und die Aufgabe im
     Bericht als „nicht nötig“ führen.
4. Nur im beschriebenen Umfang umsetzen. Kleine Commits als Conventional
   Commits, Header höchstens 100 Zeichen, die Aufgaben-ID am Ende, z. B.
   `fix(e2e): check the race summary in the reporter (QA-48)`.
5. Die Tests aus der Aufgabe schreiben bzw. anpassen.
6. Die Prüfprofile der Aufgabe (5.4) laufen lassen; alles muss grün sein.
7. `git push -u origin <branch>`. Der pre-push-Hook prüft Erreichbarkeit,
   Unit-Tests und (mit `SONAR_TOKEN`) Sonar und dauert einige Minuten. Meldet
   Sonar neue Befunde: abfragen (5.4, Profil Q), in einem **neuen** Commit
   beheben und erneut pushen.
8. PR öffnen:
   `gh pr create --base main --title "<Commit-Header>" --body-file <Datei>`.
   Den Text nach 5.7 in eine temporäre Datei außerhalb des Repos schreiben.
   **Nicht mergen.**
9. `git switch main`, nächste Aufgabe.
10. Nach jeweils fünf Aufgaben und am Ende den CI-Stand aller offenen QA-PRs
    mit **einer** Abfrage prüfen (5.8, `statusCheckRollup`). Rote Checks auf dem jeweiligen Branch mit
    einem neuen Commit beheben. Nicht auf CI warten, bevor die nächste Aufgabe
    beginnt.

### 5.4 Prüfprofile

| Profil | Wann | Befehle |
|---|---|---|
| **A** | immer | `npm run check` · `npm run lint` · `npm run test:unit` · `npm run check:reachability` · `./run-tests.sh --knip-gate-only` (CI-Gate inkl. Produktionsprofil; `npx knip` allein reicht nicht) |
| **D** | Markdown geändert | `npm run check:docs` · `npm run test:docs` |
| **C** | Client geändert | `npm run build` (enthält das Bundle-Budget). Für die genannten E2E-Specs: Port 3000 frei (`lsof -i :3000`, sonst den alten Prozess beenden), `npm run build:client` (E2E testet den vorgebauten Client), dann `npx playwright test <spec>` |
| **S** | Server, Compile, Sandbox geändert | `npm run build`; Smoke-Start: `PORT=3099 NODE_ENV=test UNOSIM_SERVER_MODE=local node dist/index.js & SERVER_PID=$!`, `curl -sf --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:3099/api/health`, `kill $SERVER_PID`. Mit `arduino-cli`: `npm run test:integration` |
| **K** | Dockerfile, Compose, Sandbox-Images, CI, `process-executor.ts` | mit laufendem Docker: `npm run build:sandbox && npm run test:docker`; bei Deployment-Bezug `npm run test:deployment` (lang). Ohne Docker: im PR vermerken; die CI-Jobs „Docker Sandbox Integration“ und „Production Gateway Deployment“ müssen auf dem PR grün werden (Schritt 10) |
| **E** | vor PRs mit größerem Client-Anteil | `npm run build && npm run test:e2e`. Ohne `--reporter` aufrufen: ein Reporter auf der Kommandozeile ersetzt die konfigurierten, darunter den Race-Reporter |
| **Q** | bei jedem Push (pre-push-Hook mit `SONAR_TOKEN`) | neue Befunde: `curl -s -u "$SONAR_TOKEN:" "http://localhost:9000/api/issues/search?componentKeys=unosim&resolved=false&inNewCodePeriod=true"`. Ohne Token: im PR „Sonar lokal nicht gelaufen“ vermerken. Ein **frischer** Scan (für `QA-60` und jede Aussage „Gate OK“): `REQUIRE_RELEASE_GATE=1 ./run-tests.sh` oder `NODE_ENV=test UNOSIM_SERVER_MODE=local npm run sonar`; vorher und nachher das Datum in `api/project_analyses/search?project=unosim` vergleichen. Ein einfaches `./run-tests.sh` liest nur das alte Gate |
| **L** | Aufgaben gegen Flakes (`QA-52`, `QA-59`) | Lastnachweis: die betroffene Datei zehnmal hintereinander, während parallel `npm run test:unit:app` in einer Endlosschleife läuft; mit Coverage, wenn der Befund aus dem pre-push stammt. Vorlage: `scripts/stress-repeat.sh` aus `QA-52`. Das Protokoll (Anzahl Läufe, Fehlschläge, Systemlast `uptime`) gehört in den PR-Text |

### 5.5 Regeln

**Mit dieser Datei erlaubt (Freigabe des Maintainers):**
- Branches `<typ>/qa-<nr>-…` pushen und PRs gegen `main` öffnen.
- Tests ändern oder löschen, aber nur in diesen Fällen; der PR begründet jeden
  einzelnen Fall:
  - (a) Der getestete Code wird in der Aufgabe entfernt.
  - (b) Der Test schreibt das Fehlverhalten fest, das die Aufgabe behebt.
  - (c) Reine Typkorrektur, die die geprüfte Aussage nicht ändert.
  - (d) Der Test prüft deutsche Texte, die die Aufgabe übersetzt (QA-47).
  - (e) Der Test ist nachweislich flaky (Protokoll nach Profil L oder ein
    roter CI-Lauf), und die Änderung entfernt die Ursache, ohne die geprüfte
    Aussage abzuschwächen: auf das Ereignis warten statt auf die Uhr,
    Wachstum statt absoluter Zeit messen, Ressourcen sauber beenden. Nicht
    erlaubt sind dabei größere Timeouts, Retries, `skip` und gelockerte
    Erwartungen (`QA-52`, `QA-59`).
- CI-Jobs eigener PR-Branches mit `gh run rerun <run-id> --job <job-id>`
  wiederholen, um eine Flake nachzuweisen oder einen Fix zu belegen
  (`QA-56`, `QA-59`). Nicht, um einen roten Check „grün zu würfeln“: Ein
  roter Lauf wird erst analysiert, dann behoben.

  Alle anderen Teständerungen sind nicht erlaubt: die Aufgabe überspringen und
  im Bericht nennen.

**Verboten:**
- PRs mergen, außer auf ausdrücklichen Auftrag des Maintainers; `--no-verify`;
  `git commit --amend`; Force-Push; Rebase eines gepushten Branches.
- Repository-Einstellungen, Branch-Schutz, Secrets, Releases und Tags anfassen.
- `npm audit fix --force`. Major-Updates und neue Abhängigkeiten nur, wenn die
  Aufgabe sie nennt.
- Ein Gate unterdrücken statt beheben: kein neues `@ts-ignore`,
  `@ts-expect-error`, `eslint-disable` oder `NOSONAR`, keine
  Knip-Baseline-Einträge, keine dependency-cruiser-Ausnahmen, keine
  Testbudgets anheben.
- `CHANGELOG.md`, `docs/OPEN_POINTS.md` und diese Datei ändern (Ausnahme:
  QA-55 und QA-60). Den Changelog-Eintrag stattdessen im PR-Text vorschlagen. Einzige
  weitere Ausnahme: Bricht `npm run check:docs` wegen eines Links in dieser
  Datei auf eine verschobene Datei, den Link durch einen Code-Span ersetzen.

**Sprache:**
- Die UI ist Englisch. Nur der Tutor ist zweisprachig (DE/EN) über die
  Tutor-Strings.
- Commits, PR-Texte und Code-Kommentare sind Englisch.
- Doku ist Englisch, die SSOTs sind Deutsch (D-1); `docs/proposals/`, `evals/`, der Projektbericht und `QUALITY_AUDIT.md` sind ausgenommen.

**Technische Hinweise:**
- HTTP- und WebSocket-Tests, die einen Server starten, binden an `127.0.0.1`
  (`listen(0, "127.0.0.1")`, nie `listen(0)`). Sie gehören in die Liste
  `serializedHttpUnitTests` in [vitest.config.ts](../vitest.config.ts).
- Emulator-Tests halten die simulierte Zeit kurz (≤ ~200 ms); unter Coverage
  sind sie 5–25× langsamer.
- Importiert `server/` oder `shared/` neu aus `@unosim/avr-emulator`, braucht
  esbuild einen Alias in `build:server` und `build:worker` (sonst startet der
  Produktionscontainer nicht). Danach Smoke-Start (Profil S).
- **Optional ein eigener Worktree:**
  - eigenes `npm ci` (kein Symlink auf `node_modules`);
  - `.husky/_` muss ein echtes Verzeichnis sein (sonst `npx husky`);
  - `cache/tutor-uml` aus dem Haupt-Checkout kopieren.

### 5.6 Überspringen oder anhalten

**Überspringen** (im Bericht mit Grund nennen, mit der nächsten Aufgabe
weitermachen):
- Eine Abhängigkeit ist nicht gemergt (zurückstellen, 5.2).
- Die Aufgabe wartet auf eine Entscheidung.
- Ein Werkzeug fehlt, und die CI kann die Prüfung nicht übernehmen.
- Das Abnahmekriterium ist nach zwei ernsthaften Lösungsansätzen nicht
  erreichbar.
- Der Umfang wächst deutlich über die genannten Dateien hinaus (mehr als
  ~50 %). Dann den Branch lokal lassen und nicht pushen.

**Ganz anhalten** und berichten:
- Der Arbeitsbaum enthält fremde Änderungen.
- Ein Konflikt mit `main` lässt sich nur durch Raten der Absicht lösen.
- Pushes werden wiederholt abgelehnt, oder das Nutzungslimit ist erreicht.
- Ein Schritt bräuchte Admin-Rechte oder Secrets.
- Es gibt Anzeichen eines Sicherheitsvorfalls (z. B. Secrets im Repository).

### 5.7 PR-Text und Abschlussbericht

PR-Text (Englisch):

```markdown
## QA-xx: <title>

Finding and task: docs/QUALITY_AUDIT.md, QA-xx.

## Changes
- …

## Verification
- <each command of the task's profiles> → result
- Sonar: gate OK / not run (reason)

## Test changes
- none / <file>: <case (a)–(d)> because …

## Changelog proposal
- Fixed|Changed|Security|Internal: **…** …

## Notes
- deviations from the task, follow-ups
```

Der **Abschlussbericht** im Chat ist eine Tabelle aller Aufgaben dieser
Session: ID, PR, Stand (PR offen · CI grün/rot · übersprungen + Grund ·
nicht nötig). Darunter die zurückgestellten Aufgaben und die offenen
Entscheidungen.

### 5.8 Sparsamer Umgang mit `gh`

GitHub begrenzt die API (5.000 Anfragen je Stunde, die Suche 30 je Minute,
dazu sekundäre Limits für schnelle Folgen und viele schreibende Aufrufe). Eine
Session, die das Limit reißt, blockiert auch den Maintainer. Deshalb:

1. **Zu Beginn einmal das Budget prüfen:**
   `gh api rate_limit --jq '.resources | {core: .core.remaining, search: .search.remaining, graphql: .graphql.remaining}'`.
   Unter 500 bei `core` oder `graphql`: keine Wiederholungsserien starten,
   im Bericht nennen.
2. **Den Stand einmal holen und wiederverwenden.** Eine Abfrage liefert alle
   QA-PRs mit Status und Checks; das Ergebnis in eine Datei im Scratchpad
   schreiben und daraus lesen:

   ```bash
   gh pr list --state all --search "QA- in:title" --limit 100 \
     --json number,title,state,headRefName,mergedAt,statusCheckRollup \
     > "$SCRATCH/qa-prs.json"
   ```

   Neu holen nur nach eigenen Änderungen (PR angelegt, Push) und an den
   Kontrollpunkten aus 5.3, Schritt 10. Keine Suche je Aufgabe oder je ID.
3. **Warten ohne Abfrageschleife.** Auf einen Lauf mit
   `gh run watch <run-id> --exit-status --interval 60` warten, auf eine
   Änderung am PR mit `gh event listen --resource <pr-url> --timeout 30m`.
   Keine eigenen Schleifen mit `sleep` und `gh`-Aufruf; wenn doch nötig, dann
   höchstens ein Aufruf je 60 s. Nicht auf CI warten, solange es andere
   Arbeit gibt (5.3, Schritt 10).
4. **Logs einmal laden, lokal lesen.** `gh run view <run-id> --log-failed >
   "$SCRATCH/run-<run-id>.log"` (oder `--job <job-id>`), dann mit `grep`
   arbeiten. Nicht dasselbe Log mehrfach abrufen, kein `--log` ganzer Läufe,
   wenn `--log-failed` reicht.
5. **Wiederholungen nacheinander, mit Obergrenze.** Je Zeitpunkt läuft
   höchstens eine eigene Wiederholung (`gh run rerun <run-id> --job <job-id>`),
   die nächste erst nach dem Ende der vorigen. Obergrenzen: 15 für `QA-56`,
   5 je Job in `QA-59`. Die Job-ID einer Wiederholung kommt aus einer einzigen
   Abfrage `gh run view <run-id> --json jobs --jq '.jobs[]|[.databaseId,.name,.conclusion]|@tsv'`.
6. **Schreibende Aufrufe bündeln.** PR-Text in einer Datei vorbereiten und
   mit einem `gh pr create --body-file` anlegen; spätere Ergänzungen in einem
   `gh pr edit --body-file`, nicht als Folge von Kommentaren. Keine Labels,
   Reviews oder Kommentare, die die Aufgabe nicht verlangt.
7. **Mehrere Objekte in einem Aufruf.** Mehrere PRs oder Läufe mit
   `gh pr list`/`gh run list` und `--json` abfragen statt einzeln mit
   `gh pr view`; für Sonderfälle eine einzige `gh api graphql`-Abfrage.
   Branches in `QA-60` erst als Liste prüfen, dann nacheinander löschen.
8. **Bei Limit-Meldungen** (`API rate limit exceeded`, `secondary rate
   limit`, HTTP 403/429): nicht wiederholen, `gh api rate_limit` lesen, bis
   zur Rücksetzzeit mit anderer Arbeit weitermachen; ist keine mehr übrig,
   anhalten und berichten (5.6).

---

## 6. Aufgaben

### 6.0 Übersicht

Aufwand: S < ½ Tag · M ½–1 Tag · L 1–2 Tage. „Reihe“ ist die
Abarbeitungsreihenfolge (5.2); die Runden A–C stehen in 5.1. Der Status wurde
am 2026-12-14 aus GitHub übernommen.

| Reihe | ID | Runde | Aufgabe | Branch | Aufwand | Profile | Abhängig | Status |
|---|---|---|---|---|---|---|---|---|
| – | QA-47 | – | Deutsche Reste in UI, Kommentaren und Testtiteln | `refactor/qa-47-english-leftovers` | S | A, C | – | #509 merged (über #513) |
| – | QA-48 | – | E2E-Stabilität: Race-Prüfung im Reporter, Routen beenden | `test/qa-48-e2e-stability` | S | A, E | – | #508 merged (über #513) |
| – | QA-50 | – | Konfig- und Typ-Kleinkram | `chore/qa-50-config-tidy` | S | A, D | – | #510 merged (über #513) |
| – | QA-53 | – | Basisimages pinnen | `build/qa-53-pin-base-images` | S | A, K | – | #511 merged (über #513) |
| – | QA-54 | – | Abhängigkeitsgraphen reproduzierbar | `chore/qa-54-dependency-graphs` | S | A, D | – | #512 merged (über #513) |
| – | QA-55 | – | Abschluss der zweiten Runde | `docs/qa-55-close` | S | D | – | #514 merged |
| – | QA-57 | – | Lokale E2E-Stufe ohne hängenden Firefox | `docs/qa-55-close` | S | E | – | #514 merged; Rest in `QA-58` |
| 1 | QA-52 | A | Tests, die unter Last kippen | `test/qa-52-tests-under-load` | M | A, L | – | #516 merged |
| 2 | QA-56 | A | Gateway-Deployment-Job: Ursache finden und beheben | `ci/qa-56-gateway-flake` | M | A, K, L | – | #517 merged; Ursache nur teilweise (siehe 6.F) |
| 3 | QA-51 | A | `act()`-Warnungen beheben und als Gate sperren | `test/qa-51-act-warnings` | M | A | – | #518 merged |
| 4 | QA-58 | A | Lokale E2E-Stufe: kein Neubau bei aktuellem Build | `test/qa-58-e2e-no-rebuild` | S | A, E | – | #519 merged |
| 5 | QA-49 | A | Ladepfad entlasten: selten genutzte UI lazy laden | `perf/qa-49-lazy-ui` | M | A, C, E | – | #520 merged |
| 6 | QA-59 | B | Flake-Jagd und Null-Toleranz-Gate | `test/qa-59-zero-flake` | L | A, C, E, K, L | nach QA-56, QA-52, QA-51 | #522 merged |
| 7 | QA-60 | C | Startklar-Nachweis und Abschluss | `docs/qa-60-ready` | S | A, D, E, Q | nach allen anderen | dieser PR |

Nicht autonom und deshalb **nicht** im Plan: die Entscheidungen D-9 und D-10
(Abschnitt 7) und die Aufgaben für Menschen H-2–H-5 (Abschnitt 8). Eine
Session überspringt sie und nennt sie im Bericht als offen.

### 6.F Ziel des Abschlussplans

Nach Runde C gilt (Abnahme in `QA-60`):

1. **Nichts ist flaky.** Jede bekannte Flake ist an der Ursache behoben, nicht
   durch Retries, größere Timeouts oder `skip` verdeckt. Playwright bricht in
   der CI bei jedem als „flaky“ markierten Test ab (`failOnFlakyTests`); ein
   Retry bleibt nur, damit der Bericht Flakes von Fehlern unterscheidet.
2. **Die Kontrollen schlagen an, statt zu schweigen.** `act()`-Warnungen lassen
   einen Client-Test scheitern; ein Gateway-Ausfall nennt die Logs des
   Gateways; Kostentests messen Wachstum statt Wanduhrzeit.
3. **Alle Gates grün und frisch belegt:** `./run-tests.sh` mit
   `REQUIRE_RELEASE_GATE=1` vollständig grün (frischer Sonar-Scan, 0 neue
   Befunde), drei aufeinanderfolgende CI-Läufe auf `main` ohne Neustart eines
   Jobs, der wöchentliche Lasttest-Workflow einmal manuell grün.
4. **Startklar:** keine offenen QA-PRs, keine verwaisten Branches der Runde,
   `OPEN_POINTS.md` und `CHANGELOG.md` aktuell, der Arbeitsbaum sauber auf
   `main`.

**Belegte Flakes am 2026-12-13** (aus `gh run list` und den Job-Logs, Grundlage
für `QA-56` und `QA-59`):

| Ort | Fehlerbild | Häufigkeit | Stand |
|---|---|---|---|
| Job „Production Gateway Deployment“, Schritt Installer-Topologie | `Timed out waiting for installer gateway readiness: connect ECONNREFUSED 127.0.0.1:8443` nach 180 s; das Backend antwortet, Logs des Nginx-Containers fehlen | 7 von rund 47 CI-Läufen seit 11.12. (Läufe 48786702981, 48776321092, 49121816014, 49129858184, 49132972643, 49137554861, 49155380430, jeweils Versuch 1; der letzte am PR dieses Plans) | `QA-56` |
| `tests/integration/serial-flooding.test.ts` (T-FLOOD-01), Job „Docker Sandbox Integration“ | `Counter 0 expected at position 0, got 1 (113 of 114 received)`: die erste Zeile fehlt | 1× auf `main` (Lauf 48760418364, 11.12.) | `QA-59` |
| `tests/server/services/compile-build-path-cleanup.test.ts` | scheitert im pre-push unter paralleler Last | mehrfach lokal (11./12.12.) | `QA-52` |
| `tests/shared/parser-cost.test.ts` | Wanduhr-Grenze 1 s unter Coverage und Last | 1× lokal (13.12.) | `QA-52` |
| Client-Tests | 582 `act()`-Warnungen in rund 15 Dateien (gemessen am 13.12. abends auf `7dacfcc8a`) | jeder Lauf | `QA-51` |
| `e2e/tutor-mocked-lifecycle.spec.ts` LC-04 und drei weitere Tutor-Specs | Route-Callback nach Testende | behoben in #508 | in `QA-59` nachweisen |
| `e2e/scalability-many-clients.spec.ts` (33/40 getrennt), `tests/integration/library-catalog-packages.test.ts` (30-s-Timeout) | – | behoben (WebSocket-Limits im E2E-Profil, #480) | in `QA-59` nachweisen |

**Abnahme nach Runde C (2026-12-14, `QA-60`)**

1. **Nichts ist flaky: erfüllt, mit einer offenen Beobachtung.** Behoben an der
   Ursache: die Docker-Flake T-FLOOD (Produktfehler: stderr-Zeilen vor dem
   Runtime-Marker gingen verloren, #522), der E2E-Test `tutor-classic-uml`
   (zwei Ursachen: #522, #526; die zweite fand das neue CI-Gate), der Cleanup- und der Kostentest (#516), die `act()`-Warnungen (#518,
   dazu fünf Reihenfolge-Fehler aus `--sequence.shuffle`). Belege: die Unit-Suite
   fünfmal unter Dauerlast (Last bis 54), mit und ohne Coverage, ohne
   Fehlschlag; Chromium-E2E mit `--repeat-each=3 --retries=0`; je fünf grüne
   Wiederholungen von „Playwright E2E“, „Docker Sandbox Integration“,
   „Arduino Toolchain Integration“ und „Production Gateway Deployment“ auf #522.
   Playwright bricht in der CI bei jedem Test ab, der seinen Retry brauchte.
   Der Gateway-Ausfall (`bind() to 127.0.0.2:443 failed (98: Address in use)`)
   ist aufgeklärt: Auf manchen GitHub-Runnern lauscht der Prozess
   `outbound-proxy` des Runner-Images schon vor dem Test auf `127.0.0.2:443`
   (Zeitverlauf `installer-deployment-trace`, Lauf 49302634295,
   [TESTING_STANDARDS.md](TESTING_STANDARDS.md), „Deployment job failures
   (gateway)“). Der Test nutzt jetzt `127.0.0.77`.
2. **Die Kontrollen schlagen an, statt zu schweigen.** `act()`-Warnungen lassen
   einen Client-Test scheitern; ein Gateway-Ausfall nennt die Logs des
   Gateways; Kostentests messen Wachstum statt Wanduhrzeit.
3. **Alle Gates grün und frisch belegt:** `./run-tests.sh` mit
   `REQUIRE_RELEASE_GATE=1` vollständig grün (frischer Sonar-Scan, 0 neue
   Befunde), drei aufeinanderfolgende CI-Läufe auf `main` ohne Neustart eines
   Jobs, der wöchentliche Lasttest-Workflow einmal manuell grün.
4. **Startklar:** keine offenen QA-PRs, keine verwaisten Branches der Runde,
   `OPEN_POINTS.md` und `CHANGELOG.md` aktuell, der Arbeitsbaum sauber auf
   `main`.

**Belegte Flakes am 2026-12-13** (aus `gh run list` und den Job-Logs, Grundlage
für `QA-56` und `QA-59`):

| Ort | Fehlerbild | Häufigkeit | Stand |
|---|---|---|---|
| Job „Production Gateway Deployment“, Schritt Installer-Topologie | `Timed out waiting for installer gateway readiness: connect ECONNREFUSED 127.0.0.1:8443` nach 180 s; das Backend antwortet, Logs des Nginx-Containers fehlen | 7 von rund 47 CI-Läufen seit 11.12. (Läufe 48786702981, 48776321092, 49121816014, 49129858184, 49132972643, 49137554861, 49155380430, jeweils Versuch 1; der letzte am PR dieses Plans) | `QA-56` |
| `tests/integration/serial-flooding.test.ts` (T-FLOOD-01), Job „Docker Sandbox Integration“ | `Counter 0 expected at position 0, got 1 (113 of 114 received)`: die erste Zeile fehlt | 1× auf `main` (Lauf 48760418364, 11.12.) | `QA-59` |
| `tests/server/services/compile-build-path-cleanup.test.ts` | scheitert im pre-push unter paralleler Last | mehrfach lokal (11./12.12.) | `QA-52` |
| `tests/shared/parser-cost.test.ts` | Wanduhr-Grenze 1 s unter Coverage und Last | 1× lokal (13.12.) | `QA-52` |
| Client-Tests | 582 `act()`-Warnungen in rund 15 Dateien (gemessen am 13.12. abends auf `7dacfcc8a`) | jeder Lauf | `QA-51` |
| `e2e/tutor-mocked-lifecycle.spec.ts` LC-04 und drei weitere Tutor-Specs | Route-Callback nach Testende | behoben in #508 | in `QA-59` nachweisen |
| `e2e/scalability-many-clients.spec.ts` (33/40 getrennt), `tests/integration/library-catalog-packages.test.ts` (30-s-Timeout) | – | behoben (WebSocket-Limits im E2E-Profil, #480) | in `QA-59` nachweisen |

**Abnahme nach Runde C (2026-12-14, `QA-60`)**

1. **Nichts ist flaky: erfüllt, mit einer offenen Beobachtung.** Behoben an der
   Ursache: die Docker-Flake T-FLOOD (Produktfehler: stderr-Zeilen vor dem
   Runtime-Marker gingen verloren, #522), der E2E-Test `tutor-classic-uml`
   (zwei Ursachen: #522, #526; die zweite fand das neue CI-Gate), der Cleanup- und der Kostentest (#516), die `act()`-Warnungen (#518,
   dazu fünf Reihenfolge-Fehler aus `--sequence.shuffle`). Belege: die Unit-Suite
   fünfmal unter Dauerlast (Last bis 54), mit und ohne Coverage, ohne
   Fehlschlag; Chromium-E2E mit `--repeat-each=3 --retries=0`; je fünf grüne
   Wiederholungen von „Playwright E2E“, „Docker Sandbox Integration“,
   „Arduino Toolchain Integration“ und „Production Gateway Deployment“ auf #522.
   Playwright bricht in der CI bei jedem Test ab, der seinen Retry brauchte.
   **Offen:** Der Gateway-Ausfall (`bind() to 127.0.0.2:443 failed (98: Address
   in use)`, 1 von 17 Läufen mit Diagnose) hat einen unbekannten Halter. Jeder
   Lauf lädt jetzt den Zeitverlauf `installer-deployment-trace` hoch
   ([TESTING_STANDARDS.md](TESTING_STANDARDS.md), „Deployment job failures
   (gateway)“).
2. **Die Kontrollen schlagen an: erfüllt.** Ein Update außerhalb von `act()`
   lässt den Client-Test scheitern (#518); ein Gateway-Ausfall nennt Logs,
   Sockets und Docker-Ports (#517); die Kostentests `parser-cost`,
   `strip-comments-linear`, `sketch-facts-linear`, `aspect-detector` und
   `tutor-mermaid-regressions` messen Wachstum, wenn ihr Zeitlimit überschritten
   wird (#516, #522). Die übrigen Wanduhr-Tests (`bounded-array`,
   `websocket-direction-order`, `core/sanity` u. a.) blieben, weil sie keine
   Kostenentwicklung messen und unter Last nicht fehlschlugen.
3. **Gates frisch belegt: erfüllt.** `REQUIRE_RELEASE_GATE=1
   ./run-tests.sh` ist vollständig grün (Sonar frisch: Analyse 09:13 → 10:26
   UTC, 0 Befunde, Gate OK), `npm audit --omit=dev` 0, die E2E-Suite ohne
   Flake, die letzten drei Läufe auf `main` grün mit `attempt` 1, der
   Lasttest-Workflow manuell grün (Lauf 49263736446). Die Coverage lag nach dem
   Gate-Lauf bei 86,6 %, knapp unter den geforderten 86,8 % (Ursache: die neuen
   Deployment-Skripte laufen nur in der CI und zählen in Sonar mit 0 %). Mit
   Tests für die Tastaturbedienung des Beispielmenüs und die Signale des
   `ProcessController` steht sie bei 86,9 % (Line 89,2 %, Branch 83,9 %).
4. **Startklar: erfüllt.** Keine offenen QA-PRs, auf GitHub nur `main` und
   `gh-pages`, lokal nur `main`; `OPEN_POINTS.md` und `CHANGELOG.md` sind
   aktuell. Offen und nicht autonom waren D-9, D-10, H-2–H-5 (D-9, D-10, H-2
   und H-3 sind seit dem 2026-12-14 erledigt).

### Aufgaben

Die Reihenfolge steht in 6.0; erledigte Aufgaben bleiben als Beleg stehen.

#### QA-47 · Deutsche Reste in UI, Kommentaren und Testtiteln

Je Teil ein Commit.

- **Befund ✓:**
  - **UI:** `client/src/components/simulator/experimental-workspace.tsx:128-132`
    („Code anzeigen“, „Simulation anzeigen“, „Tutor anzeigen“) und `:517`
    („Standardlayout wiederherstellen“). Der Arbeitsbereich ist experimentell,
    aber über die Einstellungen erreichbar.
  - **Kommentare:** rund 60 Zeilen in 9 Dateien: der Kopf von
    `shared/logger.ts` (Z. 1–30), `server/services/sandbox/execution-phases/`
    (`start-`, `stream-`, `timeout-` und `cleanup-phase.ts`),
    `server/index.ts:162` und `:168`,
    `client/src/hooks/use-compile-and-run.ts:244` und `:255`,
    `client/src/hooks/use-ui-feedback-adapter.ts:131-133`,
    `client/src/main.tsx:1`. Kommentare, die deutsche Eingaben von Lernenden
    zitieren (Tutor), bleiben.
  - **Testtitel:** 43 Titel und `describe`-Namen in
    `tests/server/services/serial-output-batcher.test.ts` (24) und
    `tests/client/serial-monitor-baudrate-rendering.test.tsx` (19), dazu die
    deutschen Kommentare beider Dateien.
- **Schritte:**
  1. UI: „Show code“, „Show simulation“, „Show Tutor“, „Restore default
     layout“.
  2. Kommentare übersetzen; was nur den Code nacherzählt, löschen.
  3. Testtitel übersetzen, die geprüfte Aussage bleibt.
- **Tests:** `tests/client/experimental-workspace-layout.test.tsx:125` prüft
  „Code anzeigen“ (Fall (d)).
- **Changelog:** Fixed – the experimental workspace is in English.

#### QA-48 · E2E-Stabilität: Race-Prüfung im Reporter, Routen beenden

- **Befund ✓:**
  1. `playwright.config.ts:29` startet `e2e/global-teardown.ts`; es liest
     `test-results/race-condition-summary.json` und setzt den Schwellwert durch
     (`enforceThreshold`). Playwright ruft den Global-Teardown vor `onEnd` der
     Reporter auf, und `e2e/race-condition-reporter.ts:116` schreibt die Datei
     erst dort. Gemessen am 2026-12-13: Der Teardown meldet „No race-condition
     summary file found“ und „Environment is stable“, danach schreibt der
     Reporter die Datei. Der Schwellwert greift nie.
  2. LC-04 (`e2e/tutor-mocked-lifecycle.spec.ts:392`) war am 2026-12-13 auf
     `main` flaky: „Target page, context or browser has been closed while
     running route callback“. Ein `page.route`-Callback leitete per
     `page.request.post` weiter, als der Test schon endete. Dasselbe Muster
     haben `e2e/tutor-classic-uml.spec.ts`, `e2e/tutor-debug-graphics.spec.ts`
     und `e2e/tutor-review.spec.ts`.
- **Schritte:**
  1. Zusammenfassung und Schwellwert in `onEnd` des Reporters; `onEnd` darf
     den Status `failed` zurückgeben (`Reporter.onEnd` in
     `@playwright/test`). Den Teil im Teardown entfernen, die Leak-Prüfung
     bleibt dort.
  2. In den vier Specs am Testende `await page.unrouteAll({ behavior: "wait" })`,
     damit laufende Weiterleitungen fertig werden, bevor der Kontext schließt.
- **Tests:** Ein Unit-Test für den Reporter: Mit einem Treffer über dem
  Schwellwert liefert `onEnd` `{ status: "failed" }`. Die vier Specs je
  zehnmal (`--repeat-each=10`) ohne Flake.
- **Changelog:** Internal.

#### QA-50 · Konfig- und Typ-Kleinkram

Je Punkt ein Commit.

1. `sonar-project.properties:6` und `:8` setzen `sonar.sources` doppelt; die
   erste Zeile löschen.
2. `SeverityLevel` liegt in `shared/reserved-names-validator.ts`, das
   `node:crypto` nutzt; `ParserMessage` in `shared/schema.ts:338` schreibt
   denselben Typ aus (`1 | 2 | 3`). Den Typ nach `shared/schema.ts` legen und
   dort verwenden; `client/src/components/features/parser-output.tsx:17`
   importiert ihn von dort.
3. `npm ls` endet mit `ELSPROBLEMS` (4.4). In CONTRIBUTING („Two TypeScript
   packages“) vermerken, dass `npm ls` den Alias bis TypeScript 7.1 als
   ungültig meldet, und warum das folgenlos ist.

- **Changelog:** Internal.

#### QA-52 · Tests, die unter Last kippen

- **Befund ✓** (Cleanup-Test) **und (R)** (Kostentest):
  - `tests/server/services/compile-build-path-cleanup.test.ts` scheiterte im
    pre-push mehrfach (2026-12-11/12), zuletzt am 2026-12-13 beim Push dieses
    Plans (Systemlast 11). Das Fehlerbild ist eine **Kaskade**:
    1. Der erste Test (Z. 40) kompiliert 20 Sketche nacheinander mit
       gefälschtem CLI und läuft in den Test-Timeout von 30 s. Schon ohne
       Last braucht der erste Test allein 16 s (am 13.12. gemessen; unter Last war die Datei die
       langsamste der Unit-Suite mit 32,8 s), also etwa 0,8 s
       je Compile, obwohl das CLI gefälscht ist.
    2. Vitest bricht den abgelaufenen Test nicht ab; seine Compiles laufen
       weiter. Deshalb zählt der dritte Test zwei CLI-Aufrufe statt einem
       (`toHaveBeenCalledTimes(1)`, Z. 85), und der vierte findet einen
       fremden Ordner im Wurzelverzeichnis (Z. 99).
    Das Aufräumen selbst ist abgewartet (`server/services/arduino-compiler.ts`,
    `finally` mit `await robustCleanupDir(buildPath)`).
  - Am 2026-12-13 scheiterte die Coverage-Stufe des pre-push-Hooks einmal ohne
    Sonar-Befund. Die langsamste Datei war `tests/shared/parser-cost.test.ts`;
    sie misst je Eingabe die Wanduhrzeit gegen 1 s (`TIME_LIMIT_MS`).
- **Schritte:**
  1. **Werkzeug zuerst:** `scripts/stress-repeat.sh <anzahl> <vitest-args…>`:
     startet `npm run test:unit:app` als Dauerlast im Hintergrund (Schleife),
     führt die angegebene Datei `<anzahl>`-mal aus, zählt Fehlschläge, gibt
     `uptime` aus, beendet die Last sicher (`trap … EXIT`) und endet mit
     Status ≠ 0 bei einem Fehlschlag. Kein npm-Skript nötig; in
     [TESTING_STANDARDS.md](TESTING_STANDARDS.md) kurz nennen.
  2. Beide Befunde damit reproduzieren (mit `--coverage` wie im pre-push).
     Die Fehlermeldung des Cleanup-Tests im PR zitieren; erst dann ändern.
  3. **Cleanup-Test:** Zuerst messen, wofür ein Compile mit gefälschtem CLI
     rund 0,8 s braucht (`node --cpu-prof` über Vitest oder Zeitstempel je
     Phase von `compileInternal`: Gatekeeper-Slot, statische Analyse,
     IO-Registry, Cache-Schreiben, `robustCleanupDir`). Ist es Produktcode
     (z. B. eine feste Wartezeit oder eine Analyse, die doppelt läuft), dort
     beheben, mit Test; das verkürzt auch echte Compiles. Ist es
     Testaufbau (z. B. echte Analyse großer Sketche), den Test auf das
     Nötige fassen: Die Aussage „kein Build-Ordner bleibt zurück“ braucht
     keine 20 Compiles, wohl aber mehrere verschiedene (mindestens 3).
     Zusätzlich die Kaskade verhindern: Jeder Test bekommt eigenen
     CLI-Mock und eigenes Wurzelverzeichnis, und `afterEach` wartet, bis
     alle Compiles des Tests beendet sind. Den Timeout nicht anheben.
  4. **Kostentest:** Eine Hilfe `tests/helpers/linear-cost.ts` mit
     `expectLinearGrowth(run, makeInput)`: misst je Größe `n` und `2n` das
     Minimum aus drei Läufen und verlangt ein Verhältnis ≤ 3 (linear ≈ 2,
     quadratisch ≈ 4). `parser-cost.test.ts` nutzt sie: Die 1-s-Schwelle
     bleibt als **Vorfilter** (keine Budgets anheben); nur Eingaben über der
     Schwelle werden mit `expectLinearGrowth` nachgemessen, und erst ein
     Verhältnis > 3 lässt den Test scheitern. Ein Unit-Test der Hilfe zeigt,
     dass eine quadratische Funktion scheitert und eine lineare besteht.
- **Tests:** Beide Dateien bestehen mit `scripts/stress-repeat.sh 10 …` ohne
  Fehlschlag (Profil L, Protokoll im PR). Die quadratische Kontrolle der Hilfe
  scheitert wie erwartet.
- **Changelog:** Internal.

#### QA-53 · Basisimages pinnen

- **Befund ✓:** `Dockerfile.sandbox:3` baut auf `debian:stable-slim`, das mit
  jeder Debian-Hauptversion springt. Auch `docker:27-cli` (`Dockerfile:2`),
  `node:24.20.0` (`Dockerfile:5`, `:29`, `Dockerfile.compile-sandbox:8`) und
  `debian:bookworm-slim` (`Dockerfile.compile-sandbox:14`) sind nur per Tag
  referenziert. Ein Neubau kann so ohne Änderung im Repository ein anderes
  System liefern (Sandbox-Verhalten, Toolchain).
- **Schritte:**
  1. `stable` durch den Codenamen ersetzen, den es heute liefert:
     `trixie-slim` (Debian 13; das gebaute `unosim-sandbox` ist schon trixie).
     Nicht `bookworm-slim`: Das wäre ein Rückschritt um eine Debian-Version.
     Dass die Compile-Sandbox auf `bookworm-slim` (Debian 12) und die
     Laufzeit-Sandbox auf trixie baut, im PR nennen, aber nicht angleichen.
  2. Digests für alle Basisimages (`image:tag@sha256:…`), Aktualisierung im
     [RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md) beschreiben.
- **Tests:** Profil K.
- **Changelog:** Changed – sandbox images build from pinned base images.

#### QA-54 · Abhängigkeitsgraphen reproduzierbar

- **Befund ✓:** Die drei Graphen (4.5) entstanden von Hand, ohne Skript und
  Doku; H-4 der ersten Runde hielt sie für Altlasten.
- **Schritte:**
  1. Ein Skript unter `scripts/` und ein npm-Skript namens `graphs`:
     dependency-cruiser (`dot`, `archi`, `ddot`) und Graphviz, Ausgabe in
     einen ignorierten Ordner `graphs/`. Kein madge.
  2. Den Aufruf in [CONTRIBUTING.md](../CONTRIBUTING.md) nennen.
- **Tests:** Das Skript bricht ohne Graphviz mit einer klaren Meldung ab.
- **Changelog:** Internal.

#### QA-56 · Gateway-Deployment-Job: Ursache finden und beheben

- **Befund ✓:** Der Schritt „Ubuntu/VBox installer topology“ des Jobs
  „Production Gateway Deployment“ (`.github/workflows/ci.yml`, ab Z. 363)
  bricht mit `Timed out waiting for installer gateway readiness: Error: connect
  ECONNREFUSED 127.0.0.1:8443` ab; Liste der Läufe in 6.F. Der Neustart war
  jedes Mal grün. Was das Log zeigt und was fehlt (Lauf 48786702981):
  - `compose up -d` kehrt nach wenigen Sekunden zurück, das Backend startet
    sofort (Worker und Runner um 12:57:27) und antwortet; danach wartet
    `waitFor` 180 s (`scripts/deployment/installer-deployment.ts:400`) und
    sieht auf 8443 nie einen lauschenden Prozess.
  - Auf 8443 lauscht der Container `installer-gateway`
    (`tests/deployment/docker-compose.installer.yml`: `nginx:1.27-alpine`,
    `network_mode: host`, `depends_on … service_healthy`). Die Site rendert
    `scripts/ubuntu-vbox-render.sh nginx-site` (Z. 83–86: `listen` auf
    `127.0.0.1` und `127.0.0.2`, je 443 und 8443).
  - **Die Logs des Nginx-Containers fehlen:** `printBackendLogTail` gibt nur
    das Backend aus, und `teardown` entfernt alle Container, bevor der
    CI-Schritt „Diagnostics and leftover cleanup“ läuft. Ob Nginx nie
    startete, sofort beendet wurde (Konfiguration, Bind, Mount) oder hing, ist
    deshalb nicht belegt.
  - Das Image `nginx:1.27-alpine` ist in beiden Test-Compose-Dateien nur per
    Tag referenziert (`QA-53` hat die Dockerfiles gepinnt, nicht diese).
- **Schritte:**
  1. **Diagnose einbauen (eigener Commit):** Im `catch` von `main()` vor dem
     Teardown zusätzlich `docker compose … ps -a`, `docker compose … logs
     --no-color installer-gateway` und `ss -ltnp` (gefiltert auf 443, 8443,
     3000) ausgeben; dieselbe Diagnose in `scripts/deployment/gateway-deployment.ts`
     für dessen Gateway. Gemeinsame Hilfe in `deployment-support.ts`.
  2. **Schnell scheitern statt 180 s warten:** Vor dem HTTPS-Probe den Zustand
     des Gateway-Containers prüfen (`docker inspect -f '{{.State.Status}}'`);
     ist er `exited` oder `dead`, sofort mit Exit-Code und Logs scheitern. Das
     Warten auf `/api/readiness` bleibt, aber nur solange der Container läuft.
  3. **Reproduzieren:** Branch pushen, PR öffnen, dann den Job einzeln
     wiederholen, bis ein Ausfall mit Diagnose vorliegt, höchstens 15-mal:
     `gh run view <run-id> --json jobs --jq '.jobs[]|select(.name=="Production Gateway Deployment")|.databaseId'`,
     `gh run rerun <run-id> --job <job-id>`, `gh run watch <run-id> --exit-status`.
  4. **Ursache beheben**, je nach Diagnose. Mögliche Befunde und der
     passende Fix:
     - Nginx beendet sich (Konfigurations- oder Bind-Fehler): Konfiguration
       bzw. Startreihenfolge korrigieren; der Fix muss im Installer selbst
       (`scripts/ubuntu-vbox-render.sh`, `scripts/install-ubuntu-vbox.sh`)
       landen, wenn er dort genauso auftreten kann.
     - Nginx wird nie gestartet (Compose kehrt vor `service_healthy` zurück):
       `compose up -d --wait` verwenden oder auf den Zustand warten.
     - Image-Pull aus Docker Hub hängt oder scheitert (Rate-Limit): das Image
       per Digest pinnen und im Workflow vor dem Schritt mit begrenzter
       Wiederholung vorladen (`docker pull`, drei Versuche). Nur in diesem
       Fall ist eine Wiederholung zulässig, weil die Ursache außerhalb des
       Projekts liegt.
     - Kein Ausfall in 15 Wiederholungen: Diagnose und Schnell-Scheitern
       trotzdem als PR einreichen, die Ursache im PR als „nicht reproduziert“
       führen; `QA-59` beobachtet den Job weiter.
  5. Beide `nginx:1.27-alpine` per Digest pinnen (wie `QA-53`,
     Aktualisierung steht im [RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md)).
- **Tests:** Profil K. Nach dem Fix zehn aufeinanderfolgende Wiederholungen
  des Jobs ohne Ausfall (Run-IDs im PR). Lokal mit Docker zusätzlich ein
  Gegenbeweis: eine absichtlich kaputte Site-Konfiguration lässt den Lauf in
  unter 30 s mit den Nginx-Logs scheitern (nicht committen).
- **Changelog:** Internal.

#### QA-57 · Lokale E2E-Stufe ohne hängenden Firefox

- **Befund ✓** (gemessen am 2026-12-13, ruhiger Rechner, Last 2):
  - Browser-Projekt: 130 Tests in 1,3–1,6 Minuten. Server-Läufe: 3 Tests.
  - `webkit-smoke`: 3 Tests in 15 s. `firefox-smoke`: bricht in 420 s nicht
    ab; jeder Test und jede Wiederholung wartet den Start-Timeout von 180 s
    ab (`TimeoutError: browserType.launch`). Der Browser meldet
    `sandbox_extension_issue_file_to_process failed … Operation not
    permitted`. Die CI (Ubuntu) ist nicht betroffen.
  - `./run-tests.sh` startete alle vier Projekte (`npm run test:e2e`).
- **Umsetzung (in diesem PR):**
  1. `run-tests.sh` startet lokal nur `browser` und `server-runs`; mit
     `E2E_CROSS_BROWSER=1` laufen alle vier. Die CI ruft weiter alle Projekte
     auf.
  2. Die beiden Smoke-Projekte haben `launchOptions.timeout` von 60 s: Ein
     Browser, der nicht startet, scheitert nach einer Minute je Versuch.
- **Offen:** in `QA-58`.
- **Tests:** `npx playwright test --list --project=browser --project=server-runs`
  zeigt 133 Tests (alle Projekte: 139).
- **Changelog:** Internal.

#### QA-49 · Ladepfad entlasten: selten genutzte UI lazy laden

- **Befund ✓:** Mit React 19 (#499) und react-resizable-panels 4 (#502) misst
  der initiale Ladepfad 823.298 Byte; die Ratsche in
  `scripts/check-bundle-budget.mjs` liegt bei 848.000 (Stand 2026-12-13). Im
  Index-Chunk liegen nach einer Source-Map-Analyse unter anderem der
  experimentelle Arbeitsbereich (`experimental-workspace.tsx`, 9,0 kB; nur mit
  Einstellung und auf dem Desktop) und das Beispielmenü (`examples-menu.tsx`,
  10,6 kB) mit `client/src/lib/external-examples.ts` (5,5 kB).
- **Schritte:**
  1. Ausgangswert messen: `npm run build`, den Wert des Budget-Skripts im PR
     nennen. Für die Zuordnung zu Modulen in den Scratchpad mit
     `--sourcemap` bauen und `scripts/check-bundle-budget.mjs <dir>` aufrufen.
  2. `React.lazy` und `Suspense` für den Arbeitsbereich und den Inhalt des
     Beispielmenüs; der Auslöser bleibt im Header. Der Fallback hat feste
     Maße (kein Layout-Sprung) und eine `data-testid`, die E2E-Specs warten
     auf den Inhalt, nicht auf eine Zeit.
  3. Je weiteren Kandidaten (größte Module des Index-Chunks) prüfen, ob das
     erste Bild ihn braucht; nur eindeutige Fälle verschieben.
  4. Die Ratsche auf den neuen Messwert plus 3 % senken.
- **Tests:** Profile C und E, besonders `e2e/examples-availability.spec.ts`
  und die Layout-Specs, jeweils mit `--repeat-each=5` ohne Flake (ein
  Lazy-Chunk darf keine neue Wartebedingung erzeugen). Ein Unit-Test zeigt den
  Fallback, bis der Chunk geladen ist.
- **Changelog:** Changed – the page loads less code before it shows up.

#### QA-51 · `act()`-Warnungen beheben und als Gate sperren

- **Befund ✓:** Am 2026-12-13 abends auf `7dacfcc8a` schreibt
  `npx vitest run --project=unit-client` 582 Warnungen „An update to … inside
  a test was not wrapped in act(…)“ (alle 1.813 Tests grün). Häufigste Dateien
  (Zählung grob, aus dem Log): `tests/client/tutor-learning-support.test.tsx`
  (39 Blöcke), `tutor.test.tsx` (29), `examples-menu.availability.test.tsx`
  (13), `tutor-diagnostic-outcomes.test.tsx` (12),
  `monaco-error-suppressor.test.ts` (9), dazu
  `hooks/use-simulation-controller-edit-while-starting.test.tsx`,
  `hooks/use-backend-health.test.tsx`,
  `hooks/use-arduino-simulator-page.test.tsx`, `external-examples.test.tsx`
  und sechs Dateien mit je einer Warnung. Aktualisierungen außerhalb von
  `act` machen die Tests reihenfolgeabhängig.
- **Schritte:**
  1. Zählskript im Scratchpad: Log von `npx vitest run --project=unit-client`
     nach `not wrapped in act` durchsuchen und je Datei zählen (mit
     `--reporter=verbose`, damit die Zuordnung eindeutig ist).
  2. Je Datei ein Commit: asynchrone Aktualisierungen mit `await act(async
     () => …)`, `findBy…` oder `waitFor` auf das sichtbare Ergebnis abwarten;
     ausstehende Promises und Timer am Testende abschließen (Fake-Timer:
     `await act(() => vi.runOnlyPendingTimersAsync())`). Im Produktionscode
     nur ändern, wenn sich dort ein Fehler zeigt (z. B. ein `setState` nach
     dem Unmount); dann mit eigenem Test.
  3. **Gate:** In `tests/setup.ts` (nur Projekt `unit-client`) `console.error`
     beobachten und einen Test scheitern lassen, wenn er eine Meldung mit
     „not wrapped in act“ schreibt (in `afterEach` prüfen, die Meldung im
     Fehlertext zitieren). Andere `console.error` bleiben unberührt. Das Gate
     kommt als letzter Commit, wenn die Zählung 0 ist.
- **Tests:** `npm run test:unit` ohne `act()`-Warnung; ein Test des Gates
  zeigt, dass eine absichtlich ungewickelte Aktualisierung scheitert. Die
  Client-Tests zusätzlich dreimal mit `--sequence.shuffle` grün.
- **Changelog:** Internal.

#### QA-55 · Abschluss: Status, CHANGELOG, OPEN_POINTS

- **Schritte:**
  1. Den Status jeder Aufgabe aus GitHub in die Tabelle 6.0 eintragen
     (eine Abfrage nach 5.8).
  2. CHANGELOG: die Changelog-Vorschläge aller gemergten PRs dieser Runde
     unter `## Unreleased` eintragen, im Stil der vorhandenen Einträge.
  3. [OPEN_POINTS.md](OPEN_POINTS.md): die Zeile `QA-2026-12b` kürzen oder
     entfernen.
- **Changelog:** keiner.

#### QA-58 · Lokale E2E-Stufe: kein Neubau bei aktuellem Build

- **Befund ✓:** Rest von `QA-57`. Der `webServer`-Befehl in
  `playwright.config.ts` führt bei jedem Lauf `provision:libraries` und den
  Build aus (etwa eine halbe Minute), auch wenn `dist/` aktuell ist. Firefox
  1509 startet unter macOS 27 nicht; lokal ist der Smoke seit #514 nur auf
  Anforderung (`E2E_CROSS_BROWSER=1`), die CI (Ubuntu) ist nicht betroffen.
- **Schritte:**
  1. Den Neubau überspringen, wenn `dist/` jünger ist als alle Quellen, die
     er abbildet (Client, Server, `shared`, `packages/avr-emulator/src`,
     Build-Konfiguration), oder `E2E_SKIP_BUILD=1` gesetzt ist. In der CI
     nie überspringen (`CI` gesetzt). Prüfung als kleines Node-Skript unter
     `scripts/` mit Unit-Test (aktuell, veraltet, `dist/` fehlt).
  2. Firefox: `npx playwright --version` und den Cache prüfen. Gibt es eine
     neuere **Minor**-Version von `@playwright/test` mit einem neueren
     Firefox, diese im selben PR testen (Lockfile-Änderung erlaubt, kein
     Major). Startet Firefox damit lokal, den Hinweis in `run-tests.sh` und
     CONTRIBUTING anpassen; sonst bleibt es bei `E2E_CROSS_BROWSER=1` und der
     Hinweis bleibt.
- **Tests:** Profil E; zwei Läufe hintereinander, der zweite ohne Neubau
  (Zeit im PR). `npx playwright test --list` zeigt unverändert 133 Tests
  (Projekte `browser`, `server-runs`).
- **Changelog:** Internal.

#### QA-59 · Flake-Jagd und Null-Toleranz-Gate

Abhängig: nach `QA-56`, `QA-52` und `QA-51`.

- **Ziel:** 6.F, Punkte 1 und 2. Danach gibt es keinen bekannten flackernden
  Test mehr, und ein neuer fällt sofort auf.
- **Schritte:**
  1. **Unit unter Last:** `npm run test:unit` und `npm run test:coverage` je
     fünfmal unter Dauerlast (`scripts/stress-repeat.sh` sinngemäß für die
     ganze Suite). Jeder Fehlschlag wird eine Zeile in der PR-Tabelle (Datei,
     Test, Meldung) und an der Ursache behoben (Fall (e) in 5.5).
  2. **Wanduhr-Tests:** Alle Tests, die `performance.now()` oder `Date.now()`
     gegen eine Grenze prüfen
     (`git grep -lE "performance\.now\(\)|Date\.now\(\)" tests | xargs grep -lE "toBeLessThan"`,
     am 13.12. rund 20 Dateien, u. a. `strip-comments-linear`,
     `sketch-facts-linear`, `aspect-detector`, `unified-gatekeeper-performance`,
     `sandbox-performance`): je Datei entscheiden: Linearität mit
     `expectLinearGrowth` aus `QA-52`; reine Durchsatz- oder Lastmessungen
     gehören in das Projekt `load` (wöchentlicher Workflow), nicht in die
     Unit-Suite. Keine Grenze anheben.
  3. **E2E:** `npx playwright test --project=browser --repeat-each=3
     --retries=0` lokal (Profil E-Hinweise beachten: Port 3000 frei, Client
     vorgebaut). Jeder Fehlschlag wird an der Ursache behoben. Danach in
     `playwright.config.ts` `failOnFlakyTests: !!process.env.CI` setzen;
     `retries: 1` bleibt, damit der Bericht „flaky“ statt „failed“ zeigt. Den
     deutschen Kommentar an `retries` dabei englisch fassen.
  4. **Docker-Flake T-FLOOD-01** (`tests/integration/serial-flooding.test.ts`,
     6.F): Die erste Zeile fehlte. Prüfen, ob der Test die Ausgabe erst
     abonniert, nachdem der Prozess schon schreibt (dann zuerst abonnieren,
     dann starten), oder ob die Sandbox die erste Zeile wirklich verliert
     (dann ist es ein Produktfehler: beheben, mit Test). Mit Docker:
     `npm run test:docker` dreimal und die Datei zehnmal (Profil L); ohne
     Docker den CI-Job „Docker Sandbox Integration“ fünfmal wiederholen.
  5. **CI-Nachweis:** Auf dem PR die Jobs „Playwright E2E“, „Docker Sandbox
     Integration“, „Arduino Toolchain Integration“ und „Production Gateway
     Deployment“ je fünfmal wiederholen, alle grün (Run-IDs im PR). Dabei
     sind die früheren Flakes (Scalability 33/40, Toolchain-Timeout, LC-04)
     mit abgedeckt.
- **Tests:** wie in den Schritten; der PR enthält die Tabelle „gefunden –
  Ursache – Fix“ und die Protokolle. Findet die Jagd mehr als fünf
  unabhängige Ursachen, je weitere Ursache einen eigenen PR
  `test/qa-59-<kurzname>` öffnen; das Gate (Schritt 3) kommt als letzter PR.
- **Changelog:** Internal – CI fails on flaky end-to-end tests.

#### QA-60 · Startklar-Nachweis und Abschluss

Abhängig: nach allen anderen Aufgaben dieser Tabelle. Diese Aufgabe darf
`CHANGELOG.md`, `docs/OPEN_POINTS.md` und diese Datei ändern (5.5).

- **Schritte:**
  1. **Nachweis auf frischem `main`** (vor den Doku-Änderungen):
     `REQUIRE_RELEASE_GATE=1 ./run-tests.sh` vollständig grün, Sonar frisch
     (Datum vorher und nachher, 5.4 Q), 0 neue Befunde, Coverage nicht unter
     86,8 %; `npm audit --omit=dev` 0; `npm run test:e2e` ohne Flake.
  2. **CI:** die letzten drei Läufe von „CI (Quality Gate & Coverage)“ auf
     `main` grün mit `attempt` 1
     (`gh run list --workflow "CI (Quality Gate & Coverage)" --branch main --limit 3 --json conclusion,attempt`);
     den Lasttest-Workflow einmal manuell starten
     (`gh workflow run load-tests.yml`) und grün abwarten.
  3. **Aufräumen:** keine offenen PRs mit `QA-` im Titel; gemergte Branches
     dieser Runde löschen (`gh api -X DELETE repos/MoDevIO/UnoSim/git/refs/heads/<branch>`,
     nur gemergte, nie `main` oder `gh-pages`); `git fetch --prune`; lokal
     nur `main`.
  4. **Doku:** Status in Tabelle 6.0; Kennzahlen in Abschnitt 2 um eine
     Spalte „nach Runde C“ ergänzen (die Werte aus Schritt 1); die
     Changelog-Vorschläge der gemergten PRs unter `## Unreleased` in
     `CHANGELOG.md`; in [OPEN_POINTS.md](OPEN_POINTS.md) die Zeile
     `QA-2026-12b` auf die offenen Entscheidungen D-9, D-10 und die Aufgaben
     für Menschen kürzen und den Bundle-Wert aktualisieren.
- **Tests:** Profil D.
- **Abschlussbericht** nach 5.7, dazu ein Satz je Punkt aus 6.F: erfüllt
  (mit Beleg) oder nicht erfüllt (mit Grund).
- **Changelog:** keiner.

---

## 7. Entscheidungen (nicht autonom)

Der Maintainer trägt die Entscheidung unter „Entschieden:“ ein. Erst dann
setzt eine Session die zugehörige Aufgabe um. D-1–D-7 sind entschieden und
umgesetzt (1.1).

**D-8 · react-resizable-panels 4 mergen (#502)?**
- **Lage:** Version 4 ist eine Layout-Engine (Grid, Workspace, Tabs) in einem
  Modul. Sie belegt 55,7 kB statt 26,2 kB im Index-Chunk (+29,5 kB); UnoSim
  nutzt keine ihrer neuen Funktionen. Ein Adapter in
  `client/src/components/ui/resizable.tsx` hält die alte Schnittstelle. 2.1.9
  unterstützt React 19, die 2.x-Linie wird aber nicht weiterentwickelt.
- **Optionen:** mergen; oder #502 schließen und 2.1.9 behalten, bis ein Grund
  zum Wechsel kommt.
- **Empfehlung:** mergen und den Ladepfad mit `QA-49` zurückgewinnen (D-6 wollte
  aktuelle Majors, solange kein produktiver Betrieb läuft).
- **Entschieden:** (2026-12-13) Gemergt (#502, über #513), auf Auftrag des
  Maintainers, alle offenen PRs zu mergen. Der Ladepfad misst damit 823.298
  Byte, die Grenze liegt bei 848.000; `QA-49` holt ihn zurück.

**D-9 · Neue Major-Updates außerhalb von D-6**
- **Lage:** Seit D-6 erschienen helmet 9 (Produktion, Sicherheitsheader),
  @commitlint/cli und config-conventional 21, @testing-library/jest-dom 8,
  @vitejs/plugin-react 6, concurrently 10, lint-staged 17 und
  eslint-plugin-unicorn 81 (nach 80 in #504). Dazu monaco-editor 0.53 → 0.58
  (fünf Minor einer 0.x-Version) und 35 Minor/Patch-Updates. `@types/node`
  bleibt bei 24, solange die Laufzeit Node 24 ist.
- **Optionen:** wie D-6 jetzt, oder gesammelt nach dem Pilot.
- **Empfehlung:** nach den D-6-Merges wie D-6 (je Update ein PR mit vollem
  Gate-Lauf), helmet zuerst; die Minor/Patch-Updates als ein PR.
- **Entschieden:** (2026-12-14) Empfehlung. Umgesetzt: helmet 9 (#528),
  commitlint 21 (#529), jest-dom 8 (#530), @vitejs/plugin-react 6 (#531),
  concurrently 10 (#533), lint-staged 17 (#535), eslint-plugin-unicorn 81
  (#536), Minor/Patch als ein PR (#537). **Zurückgestellt:** `monaco-editor`
  0.58. Ab 0.54 nennt Monaco `dompurify` als Abhängigkeit (3.4.17);
  `npm audit` meldet sie als „high“, die Release-Stufe
  `npm audit --audit-level=high --omit=dev` würde rot. Die Lücke betrifft
  `SAFE_FOR_TEMPLATES`, das weder Monaco noch UnoSim setzt. Das heute genutzte
  0.53 liefert eine ältere Kopie (DOMPurify 3.1.7) mit, die `npm audit` nicht
  sieht. Ein `override` änderte den mitgelieferten Code nicht. Nächster Schritt:
  auf eine Monaco-Version mit korrigiertem DOMPurify warten; die Umstellung
  braucht dann nur neue Importpfade (`monaco-editor/editor/….js`) und entfernt
  die eigene Deklaration von `MonacoEnvironment`. `@types/node` bleibt bei 24.

**D-10 · Meldeweg für Sicherheitslücken**
- **Lage:** `docs/SECURITY.md:10` nennt GitHub Private Vulnerability Reporting
  als einzigen Weg; es ist abgeschaltet, H-2 ist seit 2026-12-10 offen. Wer
  eine Lücke melden will, findet keinen funktionierenden Weg.
- **Optionen:** Private Vulnerability Reporting aktivieren (H-2, braucht
  MoDevIO); oder bis dahin eine Kontaktadresse in SECURITY.md.
- **Empfehlung:** aktivieren; keine persönliche Adresse im Repository.
- **Entschieden:** (2026-12-14) Aktiviert: Private Vulnerability Reporting ist
  eingeschaltet (H-2), `docs/SECURITY.md` bleibt unverändert.

## 8. Aufgaben für Menschen

- **H-1 · Offene PRs prüfen und mergen:** erledigt am 2026-12-13. #498–#501,
  #503 und #504 einzeln in der Reihenfolge der Abhängigkeiten, der Rest
  gebündelt in #513 (ein CI-Lauf statt acht; GitHub markiert die
  Einzel-PRs dann als gemergt). Lehre: Löscht man den Branch eines PR, auf
  dem ein anderer aufbaut, schließt GitHub den Folge-PR; vorher dessen Basis
  auf `main` ändern.
- **H-2 · GitHub Private Vulnerability Reporting aktivieren:** erledigt am
  2026-12-14 (MoDevIO).
- **H-3 · Repository-Metadaten:** erledigt am 2026-12-14 (MoDevIO):
  Beschreibung mit allen Boards, Topics, Wiki abgeschaltet. Eine Homepage ist
  nicht gesetzt.
- **H-4 · Lokal:** erledigt (geprüft am 2026-12-16): `.git` hat 34 MB ohne lose
  Objekte, `tutor_reviews/`, `local-temp/`, `run-tests_output.log` und
  `.superpowers/` gibt es nicht mehr, `temp/` ist leer. Die Graphen
  `graph*.svg` sind gewollt (4.5) und bleiben.
- **H-5:** Die HUMAN-Punkte in [OPEN_POINTS.md](OPEN_POINTS.md)
  (`P7.3-PILOT`, `HW-RECORD`) und die markenrechtliche Prüfung von „Arduino“
  als Plattformbezeichnung (aus D-4).

## 9. Bewusst keine Aufgabe

- **Seiten-Hook `use-arduino-simulator-page.tsx` (949 Zeilen, Fan-out 52) und
  `tutor-service.ts` (1.689 Zeilen):** Umbau nur zusammen mit fachlicher Arbeit
  (wie `REFACTOR-BIG`); die heißen Pfade sind seit `QA-31`, `QA-32` und `QA-34`
  entschärft.
- **`QA-41` Schritt 3:** nicht nötig (1.1).
- **`style-src 'unsafe-inline'` in der CSP:** React und Radix setzen
  Inline-Styles; ein Nonce deckt Style-Attribute nicht ab. Das Risiko ist
  gering, solange `script-src` streng bleibt.
- **52 Funktionen mit zyklomatischer Komplexität über 15:** überholt seit dem
  2026-12-23. Die 21 Funktionen über 20 (größte: `SimCockpit` mit 32) sind
  zerlegt, und ESLint begrenzt Produktionscode auf 20. Der Rest (16–20) steht
  als `COMPLEXITY-15` in [OPEN_POINTS.md](OPEN_POINTS.md#maintenance).
- **`@types/node` 26:** bleibt bei 24 wie die Laufzeit.
- **Doppelte Unit-Läufe in der CI** (Shards und Coverage): bewusst so
  (Clean-Room-Nachweis gegenüber Coverage).
