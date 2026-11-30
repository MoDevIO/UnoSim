# UnoSim – Qualitätsaudit (Stand 2026-11-30)

> **Nicht normativ (Stichtagsbericht).** Einmalige Bestandsaufnahme der Code-, Test-, Build-, Sicherheits- und Architekturqualität gegen `main` @ `52ec411cc` (geprüft am 2026-11-30). Dies ist kein lebendes Vertragsdokument; verbindliche Verträge bleiben die ADRs und SSOTs, laufende offene Entscheidungen werden in [OPEN_POINTS.md](OPEN_POINTS.md) geführt.

---

## 1. Gesamtbewertung

**Gesamteindruck: Sehr reif, stark automatisiert und technisch diszipliniert.**

Alle statischen, strukturellen und Unit-/Quality-Gates sind grün; SonarQube weist für das Projekt `unosim` **0 Bugs, 0 Vulnerabilities, 0 Code Smells, 0 offene Security Hotspots** und ein bestandenes Quality Gate aus. Es bestehen keine akuten Produktions- oder Sicherheitsblocker.

Die wesentlichen Qualitätsrisiken liegen nicht in offenen Fehlern, sondern in **Wachstums- und Wartungsgrenzen**:
1. Das **Initial-Bundle-Budget ist zu 99,8 % ausgeschöpft** (nur noch **1.626 Bytes** Puffer).
2. Die **ESLint-Konfiguration** deckt nur 7 Einzelregeln ab (ohne `recommended` und ohne `react-hooks`-Regeln).
3. Einzelne **große Dateien** und **Coverage-Ausschlüsse/-Lücken** erschweren Änderungen an UI-Orchestrierung und Kernrouten.

---

## 2. Priorisierter Handlungsplan

Der folgende Handlungsplan ordnet alle Audit-Befunde nach Dringlichkeit, Entscheidungsbedarf und Umsetzungsaufwand.

### Übersicht

| Stufe | ID | Thema | Kernpunkt | Bereich |
| :--- | :--- | :--- | :--- | :--- |
| **Sofort (< 1 h)** | `QA-AUDIT-QS` | `qs`-Override auf `6.16.2` anheben | 3 moderate Befunde (`qs` über `body-parser`/`express`); der Override in `package.json` hält die verwundbare Version fest | Dependencies |
| **Sofort (< 1 h)** | `QA-DEL-SIMCTRL` | `SimulationControls` entfernen | Redundanter Wrapper mit nur einem Aufrufer; `AppHeader` direkt nutzen | Client / Cleanup |
| **Sofort (< 1 h)** | `QA-SONAR-ENC` | `\uFFFD` & `sonar.sourceEncoding=UTF-8` | Scanner-Encoding-Warnungen in `utf8.ts` und zwei Tests beheben | Qualitätssicherung |
| **Sofort (< 1 h)** | `QA-QUICK-TESTS` | Tests für `safe-error-log-metadata.ts` & `error-boundary.tsx` | Zwei kompakte Module (19 bzw. 64 Zeilen) mit 38,5–44,0 % Coverage absichern | Tests |
| **Sofort (< 1 h)** | `QA-ZOD-DOCS` | `ZOD-ADVISORY` & `SECURITY.md` bereinigen | Veralteten Zod-3-Hinweis entfernen, gültige `boundedArray`-Regel/Restrisiko behalten | Dokumentation |
| **Sofort (< 1 h)** | `QA-KNIP-HINTS` | `knip.json` bereinigen | `spikes/**` aus `ignore` entfernen; die `!`-Entry-Hinweise betreffen nur das Default-Profil | Tooling |
| **P1** | `QA-BUNDLE` | Initial-Bundle-Budget entlasten (`zod/mini`) | `initialPathJsBytes` bei 743.374 / 745.000 B (1.626 B Puffer) | Client / Build |
| **P2** | `QA-ESLINT` | `react-hooks` & `no-explicit-any` aktivieren | Schutz vor Hook-Fehlern und untypisierten `any`-Casts | Static Analysis |
| **P2** | `QA-SONAR-EXCL` | Coverage-Ausschlüsse für `routes.ts` & `simulation.ws.ts` prüfen | Vorhandene HTTP-Tests nutzen, zuerst lokal gegen Coverage-Gate prüfen | Qualitätssicherung |
| **P2** | `QA-PROXY` | Entscheidung zu `R10-PROXY` treffen | `BLOCKED_DECISION`: Netzwerk-Isolation im ADR als Betreiberpflicht festhalten | Security / ADR |
| **Nach Entscheidung** | `QA-STATE` | `useArduinoSimulatorPage.tsx` (`RUNTIME-STATE-OWNER`) | **Erst** Zustandssemantik inkl. Host-Mock festlegen, dann umbauen & testen | Client / Architektur |
| **Bei fachl. Änderung** | `QA-TUTOR-MOD` | Große Runtime-Dateien schrittweise schneiden | Kein eigenes Backlog-Paket; nur bei fachlicher Arbeit aufteilen | Server / Shared |

---

### Detailmaßnahmen

#### Sofort (Quick Wins, jeweils < 1 h)

##### 1. `QA-AUDIT-QS`: `qs`-Befunde beheben (Override anheben)
- **Befund:** `npm audit --omit=dev` meldet aktuell **0 Critical / 0 High** und **3 Moderate** Befunde rund um `qs` (`6.7.0 - 6.16.0`, über `body-parser` und `express@4.22.3` laut `package-lock.json`). Ursache ist der Override `overrides.express.qs` = `6.16.0` in [package.json](../package.json) (eingeführt in `46ffda941`), der genau die letzte verwundbare Version festhält; `npm audit fix` allein ändert daran nichts. `express@4.22.3` verlangt `qs ~6.16.0`, die Patch-Versionen `6.16.1`/`6.16.2` sind also ohne Major-Sprung kompatibel. Ein Upgrade auf Express 5 ist dafür nicht erforderlich (Express 5 kann unabhängig davon langfristig eingeplant werden).
- **Maßnahme:** Override auf `"qs": "6.16.2"` anheben und `npm install` ausführen.
- **Prüfung:** `npm audit --omit=dev` (erwartet: 0 Befunde) und `npm run test:unit`.

##### 2. `QA-DEL-SIMCTRL`: `SimulationControls.tsx` entfernen
- **Befund:** `client/src/components/simulator/SimulationControls.tsx` dupliziert das 47-zeilige Props-Interface von [app-header.tsx](../client/src/components/features/app-header.tsx) (77,0 % Duplication in SonarQube), macht sonst nichts außer `<AppHeader {...props} />` und hat genau einen Aufrufer ([ArduinoSimulatorPageLayout.tsx](../client/src/components/simulator/ArduinoSimulatorPageLayout.tsx)).
- **Maßnahme:** `client/src/components/simulator/SimulationControls.tsx` löschen und in [ArduinoSimulatorPageLayout.tsx](../client/src/components/simulator/ArduinoSimulatorPageLayout.tsx) direkt `AppHeader` verwenden.
- **Prüfung:** `npm run check`, `npm run lint` und `npm run test:knip`.

##### 3. `QA-SONAR-ENC`: `sonar.sourceEncoding=UTF-8` und `\uFFFD`-Escape
- **Befund:** In [sonar-project.properties](../sonar-project.properties) fehlt `sonar.sourceEncoding=UTF-8`. SonarScanner meldet Encoding-Warnungen u. a. für [utf8.ts](../packages/avr-emulator/src/io/utf8.ts) (verwendet ein literales Replacement-Zeichen), [attiny85-worker.test.ts](../packages/avr-emulator/tests/attiny85-worker.test.ts) und [serial.test.ts](../packages/avr-emulator/tests/serial.test.ts).
- **Maßnahme:** `sonar.sourceEncoding=UTF-8` in [sonar-project.properties](../sonar-project.properties) setzen und in den genannten Dateien `"\uFFFD"` als Escape verwenden.
- **Prüfung:** `npm run test:unit:emulator` (sowie nächster `npm run sonar`-Lauf).

##### 4. `QA-QUICK-TESTS`: Lücken in `safe-error-log-metadata.ts` und `error-boundary.tsx` schließen
- **Befund:** Zwei sehr kompakte Dateien weisen niedrige Coverage auf:
  - [safe-error-log-metadata.ts](../server/services/safe-error-log-metadata.ts) (19 Zeilen): **44,0 %** Coverage (Branch 33,3 %), sicherheitsrelevante Log-Aufbereitung.
  - [error-boundary.tsx](../client/src/components/ui/error-boundary.tsx) (64 Zeilen): **38,5 %** Coverage (Branch 25,0 %).
- **Maßnahme:** Gezielte Unit-Tests für Nicht-Error-Werte, `code`-Felder, Stack-Begrenzung sowie den Fallback-Render-/Reload-Pfad ergänzen.
- **Prüfung:** `npm run test:coverage`.

##### 5. `QA-ZOD-DOCS`: `ZOD-ADVISORY` in `OPEN_POINTS.md` und `SECURITY.md` bereinigen
- **Befund:** Sowohl `ZOD-ADVISORY` in [OPEN_POINTS.md](OPEN_POINTS.md) als auch [SECURITY.md](SECURITY.md) behaupten noch, die App nutze Zod 3 (`zod@3.25.76`) und `npm audit` melde `zod < 4.6.6` bis zur Migration. Tatsächlich verwendet [package.json](../package.json) bereits `zod@^4.6.7` und `npm audit` meldet Zod nicht mehr.
- **Maßnahme:** Den Zod-3-/Audit-Teil aus [OPEN_POINTS.md](OPEN_POINTS.md) und [SECURITY.md](SECURITY.md) streichen. **Wichtig:** Die weiterhin gültige Regel, dass jedes neue Array-Schema `boundedArray` ([bounded-array.ts](../shared/bounded-array.ts)) nutzt, sowie das dokumentierte Restrisiko bei Server→Client- bzw. Provider-Arrays nicht löschen, sondern verbindlich in [SECURITY.md](SECURITY.md) (oder einem SSOT) beibehalten. (Außerdem trägt [package.json](../package.json) noch den Template-Namen `"name": "rest-express"`.)
- **Prüfung:** `npm run check:docs`.

##### 6. `QA-KNIP-HINTS`: `knip.json` aufräumen
- **Befund:** `npx knip` meldet **27 Configuration Hints** (redundante `!`-Entry-Patterns in [knip.json](../knip.json) sowie `spikes/**` in `ignore`) und im `--production`-Lauf 1 `unlisted binary` (`tsx` in [calibrate-capacity.ts](../scripts/calibrate-capacity.ts)).
- **Einordnung:** Die 26 „Remove redundant entry pattern“-Hinweise erscheinen nur im Default-Profil, weil dort die `package.json`-Skripte dieselben Dateien bereits als Einstieg liefern. Das Gate läuft mit `--production`, das diese Skripte nicht auswertet: Ohne die `!`-Einträge meldet es 221 ungenutzte Dateien. Die Einträge bleiben deshalb. Das `unlisted binary` (`tsx`, per `spawn` in einem Entwicklerskript) gehört nicht zu den Typen, die das Gate prüft.
- **Maßnahme:** Nur `spikes/**` aus `ignore` entfernen (liegt ohnehin außerhalb der `project`-Muster; Ausgabe beider Profile unverändert).
- **Prüfung:** `npm run test:knip` und `./run-tests.sh --knip-gate-only`.

---

#### P1 – Akutes Build-Risiko

##### 7. `QA-BUNDLE`: Initial-Bundle-Budget wieder entlasten
- **Befund:** [check-bundle-budget.mjs](../scripts/check-bundle-budget.mjs) begrenzt `initialPathJsBytes` auf `745.000` Bytes. Der aktuelle Build (`npm run build`) liegt bei **743.374 Bytes** über 13 initial geladene Chunks – ein Restpuffer von nur **1.626 Bytes**. Das Limit wurde erst kürzlich von 710 KB auf 745 KB angehoben, weil die Umstellung auf Zod 4 rund 34 KB auf dem initialen Pfad hinzugefügt hat (`schemas`-Chunk: 89,63 KB).
- **Warum kein reines Lazy-Loading hilft:** Der Client validiert WebSocket-Nachrichten bereits beim Start mit Zod; daher bleibt Zod im initialen Importgraphen.
- **Maßnahme:** Prüfen, ob auf dem Client auf `zod/mini` (tree-shakeable, deutlich kleinerer Footprint) umgestellt werden kann oder ob sich nicht-initiale Zod-Schemas vom Startpfad trennen lassen, um wieder spürbar Puffer unter `745.000` Bytes zu gewinnen.
- **Prüfung:** `npm run build` (inkl. `npm run check:bundle`).

---

#### P2 – Mittelfristige Qualitäts- und Entscheidungspunkte

##### 8. `QA-ESLINT`: `react-hooks` und `no-explicit-any` in ESLint ergänzen
- **Befund:** [eslint.config.js](../eslint.config.js) prüft aktuell nur 7 Einzelregeln (`@typescript-eslint/no-unused-vars`, `prefer-readonly`, 5 `unicorn/*`-Regeln) und die Emulator-Importgrenze. Es fehlen `eslint-plugin-react-hooks` (`rules-of-hooks`, `exhaustive-deps`) sowie `@typescript-eslint/no-explicit-any`. Eine Suche über `client/src`, `server`, `shared` und `packages/avr-emulator/src` findet aktuell 24 echte `: any`-/`as any`-Vorkommen in 16 Dateien (oft `(globalThis as any)`-Test-/Debug-Hooks).
- **Maßnahme:** `eslint-plugin-react-hooks` und `@typescript-eslint/no-explicit-any` schrittweise einführen.
- **Prüfung:** `npm run lint`.

##### 9. `QA-SONAR-EXCL`: Coverage-Ausschlüsse von `routes.ts` und `simulation.ws.ts` zurücknehmen
- **Befund:** [sonar-project.properties](../sonar-project.properties) schließt neben Einstiegspunkten und UI-Primitives auch zentrale Server-Dateien wie [routes.ts](../server/routes.ts) und [simulation.ws.ts](../server/routes/simulation.ws.ts) (978 Zeilen) sowie große UI-Komponenten ([app-header.tsx](../client/src/components/features/app-header.tsx), [arduino-board.tsx](../client/src/components/features/arduino-board.tsx), [code-editor.tsx](../client/src/components/features/code-editor.tsx)) aus der Coverage-Messung aus.
- **Maßnahme:** Da für HTTP- und WebSocket-Routen umfangreiche Tests in `unit-node-http` existieren, zunächst lokal prüfen, welche Abdeckung [routes.ts](../server/routes.ts) und [simulation.ws.ts](../server/routes/simulation.ws.ts) erreichen und ob das Coverage-/Quality-Gate bei Rücknahme der Ausschlüsse stabil bleibt.

##### 10. `QA-PROXY`: Entscheidung zu `R10-PROXY` fällen
- **Befund:** In [OPEN_POINTS.md](OPEN_POINTS.md) als `BLOCKED_DECISION` geführt: Im Gateway-Modus wird `trust proxy` konfiguriert ([index.ts](../server/index.ts)), aber keine Quell-IP-Prüfung gegen `UNOSIM_TRUSTED_PROXY` im Code erzwungen. Wichtig für die Einordnung: Das Risiko wird bereits dadurch abgefedert, dass [access-control.ts](../server/security/access-control.ts) pro Request den Header `x-unosim-gateway-secret` gegen ein mindestens 32 Zeichen langes Secret prüft; ein Umgehen des Gateways erfordert also zusätzlich dieses Secret.
- **Maßnahme:** Keine Programmierarbeit nötig, solange die Entscheidung fehlt; empfohlen wird, die Netzwerk-Isolation als verbindliche Betreiberpflicht im ADR festzuhalten und den Punkt abzuschließen.

---

#### Nach Entscheidung (`RUNTIME-STATE-OWNER`)

##### 11. `QA-STATE`: `useArduinoSimulatorPage.tsx` entflechten und absichern
- **Befund:** [useArduinoSimulatorPage.tsx](../client/src/hooks/useArduinoSimulatorPage.tsx) hat 1.104 Zeilen und laut SonarQube **45,6 % Coverage** (**28,6 % Branch-Coverage** bei 112 Bedingungen). Der Zustand wird zwischen Controller, WebSocket-Handler, Seitenkomposition und `BrowserRuntime` geteilt (`RUNTIME-STATE-OWNER` in [OPEN_POINTS.md](OPEN_POINTS.md)).
- **Vorbedingung:** Wie in `RUNTIME-STATE-OWNER` festgehalten, muss **vor** einem Umbau oder breiten Unit-Tests für diesen Hook die gewünschte Zustandssemantik (einschließlich Host-Mock) verbindlich festgelegt werden – sonst frieren Tests nur das aktuelle Verhalten ein.
- **Maßnahme:** Nach Festlegung der Zustandssemantik die Zustandsführung im Controller bündeln, Hilfslogik aus [useArduinoSimulatorPage.tsx](../client/src/hooks/useArduinoSimulatorPage.tsx) herauslösen und die neuen Übergänge gezielt testen.

---

#### Nur bei fachlichen Änderungen

##### 12. `QA-TUTOR-MOD`: Große Dateien nur anlassbezogen aufteilen
- **Befund:** Einzelne Produktivdateien wie [tutor-service.ts](../server/services/tutor/tutor-service.ts) (1.686 Zeilen), [io-registry-parser.ts](../shared/io-registry-parser.ts) (1.144 Zeilen) oder [use-tutor.ts](../client/src/hooks/use-tutor.ts) (950 Zeilen) sind groß gewachsen. ([real-provider-evaluation.ts](../server/services/tutor/evaluation/real-provider-evaluation.ts) mit 1.536 Zeilen ist reines Offline-/Evaluierungs-Tooling, kein Laufzeitcode.)
- **Maßnahme:** Kein eigenes Refactoring-Paket anlegen, sondern bei ohnehin anstehenden fachlichen Änderungen in diesen Modulen schrittweise in kleinere Teilmodule schneiden. Weitere unterdurchschnittlich abgedeckte Dateien für nachgelagerte Verbesserungen bleiben [useSimulatorActions.ts](../client/src/hooks/useSimulatorActions.ts) (53,8 %), [useSimulatorUIState.tsx](../client/src/hooks/useSimulatorUIState.tsx) (62,1 %), [process-controller.ts](../server/services/process-controller.ts) (67,0 %), [execution-manager.ts](../server/services/sandbox/execution-manager.ts) (70,3 %) und [serial-monitor.tsx](../client/src/components/features/serial-monitor.tsx) (71,9 %).

---

## 3. Verifizierte Kennzahlen (Stand 2026-11-30)

### SonarQube (`unosim`, Quality Gate: `PASSED`)

| Metrik | Wert | Bewertung |
| :--- | :--- | :--- |
| Quality Gate | `PASSED` | Alle 4 New-Code-Bedingungen erfüllt |
| Bugs / Vulnerabilities / Code Smells | `0 / 0 / 0` | Reliability `A`, Security `A`, Maintainability `A` |
| Security Hotspots (offen) | `0` | 100,0 % reviewed |
| Coverage (gesamt / New Code) | `86,4 %` / `87,2 %` | Line `88,6 %`, Branch `83,5 %` (24.432 Lines to Cover) |
| Duplicated Lines Density | `0,2 %` | 7 Blöcke / 192 Zeilen auf 3 Dateien (`0,08 %` auf New Code) |
| Codebasis (NCLOC / Dateien / Funktionen) | `69.336` / `474` / `6.449` | Cyclomatic Complexity `17.687`, Cognitive Complexity `11.181` |

*Hinweis zur übrigen Duplizierung:* Neben `SimulationControls.tsx` / `app-header.tsx` betrifft der einzige weitere SonarQube-Duplizierungshinweis [tutor-core-strings.ts](../client/src/lib/tutor-core-strings.ts) (symmetrische DE/EN-Übersetzungsobjekte, kein Handlungsbedarf).

### Ausgeführte Gate-Läufe (2026-11-30)

- `npm run check`: **0 Fehler**
- `npm run lint`: **0 Fehler, 0 Warnungen**
- `npm run check:reachability`: **0 Verstöße** (458 Module, 1.766 Abhängigkeiten)
- `npm run check:docs`: **122 Markdown-Dateien bestanden**
- `npm run check:node-version`: **Node `24.20.0` konsistent**
- `npm run check:tutor-uml-runtime`: **OK** (Class/Activity/Sequence gerendert, 22 Fonts)
- `npm run test:unit`: **526 Testdateien bestanden** (`491` App + `35` Emulator, `5.677` Tests bestanden, `1` übersprungener Kapazitätstest)
- `npm run test:tutor-quality`: **90 Dateien / 1.235 Tests bestanden**
- `npm run test:security:inputs`: **5 Dateien / 47 Tests bestanden**
- `npm run test:knip`: **31/31 Gate-Tests bestanden**
- `npm run build`: **Erfolgreich** (`initialPathJsBytes`: `743.374` / `745.000` B)
- `npm audit --omit=dev`: **0 Critical, 0 High, 3 Moderate** (`qs` über `body-parser` und `express@4.22.3`)

*(Nicht neu ausgeführt in diesem Audit: `npm run test:integration`, `npm run test:docker`, `npm run test:e2e`.)*
