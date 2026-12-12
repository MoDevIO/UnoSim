# UnoSim – Qualitätsaudit und Arbeitsplan (Stand 2026-12-10)

> **Nicht normativ (Stichtagsbericht mit Arbeitsplan).** Bestandsaufnahme von
> `main` @ `dec4dce64` (geprüft am 2026-12-09 und 2026-12-10). Geprüft wurden
> die Softwarequalität nach ISO/IEC 25010, die Dokumentation und das
> Repository. Abschnitt 6 enthält eine sortierte Aufgabenliste. Eine
> Agenten-Session (geschrieben für Claude Sonnet) kann sie ohne Rückfragen
> abarbeiten; wie, regelt Abschnitt 5. Verbindliche Verträge bleiben die ADRs
> und SSOTs. [OPEN_POINTS.md](OPEN_POINTS.md) verweist unter `QA-2026-12`
> hierher. Das Audit vom 2026-11-30 ist erledigt und steht in der Git-Historie.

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
Doku-Gate brechen. ✓ heißt, der Befund ist am Code nachgeprüft. **(R)** heißt,
er stammt aus einem Code-Review und ist nicht nachgeprüft; die Aufgabe prüft
ihn zuerst.

---

## 1. Gesamtbewertung

**Gut (2–3).** UnoSim ist technisch sehr diszipliniert:

- SonarQube meldet keinen einzigen offenen Befund.
- Knip und das Erreichbarkeits-Gate laufen mit leerer Baseline.
- 5.765 Unit-Tests laufen in unter einer Minute.
- Sandbox- und Grenzschutz-Architektur sind sauber, der Emulationskern ist
  vorbildlich gekapselt.
- Die Commits folgen durchgängig den Conventional Commits.

Die Gates haben blinde Flecken, und genau dort liegen die verifizierten Fehler:

| Blinder Fleck | Folge |
|---|---|
| Testcode wird nicht typgeprüft | 501 Typfehler in 86 Testdateien |
| Kein Test mit echtem Frame-Timing | Serial-Anzeige bei ≤ 9600 Baud bis 16× zu langsam |
| Kein Test der Tastaturbedienung | Board-Pins und Reset per Tastatur nicht auslösbar |
| Kein Test der Erholung nach Absturz | Ein verwaistes Lock kann jeden Compile um 120 s verzögern |

Die Dokumentation ist inhaltlich genau, aber Lebenszyklus und Sprache sind
ungeordnet. Das Repository ist sauber geführt. 88 % seiner Größe ist aber
Coverage-Ballast im Branch `gh-pages`.

## 2. Kennzahlen

Gemessen am 2026-12-09 auf `dec4dce64`.

| Prüfung | Ergebnis |
|---|---|
| SonarQube (Scan 2026-12-07 17:38, Code identisch mit `dec4dce64`) | Gate OK · 0 Bugs, 0 Vulnerabilities, 0 Code Smells, 0 offene Hotspots · Coverage 86,6 % (Line 88,8 %, Branch 83,8 %) · Duplikation 0,1 % · 70.003 NCLOC, 6.602 Funktionen |
| Unit-Tests (`npm run test:unit`) | 539 Dateien, 5.765 Tests grün (41 s App, 8 s Emulator), 1 Test bewusst übersprungen |
| `tsc` für Produktion, `tests/`, `e2e/` | 0 / **501 Fehler in 86 Dateien** / 0; `tests/` und `e2e/` laufen in keinem Gate |
| Lint, Knip (beide Profile), dependency-cruiser, `npm run check:docs` | je 0 Befunde (468 Module, 1.811 Abhängigkeiten; 108 Markdown-Dateien) |
| Bundle, initialer Pfad | 693.517 von 745.000 Byte (Puffer 51 KB) |
| `npm audit` | Produktion 0 · Dev 7 (1 niedrig, 6 moderat) |
| Testsuite | 572 Vitest-Dateien, davon 1 in keinem Projekt; 12.801 `expect()`, davon 1,9 % schwach (`toBeDefined` u. ä.); 7 Snapshot-Assertions |
| Commits (letzte 300 ohne Merges) | 100 % Conventional Commits |
| Repository | 169 MB, davon 148 MB im Branch `gh-pages` (555 Coverage-Deploys); `main` selbst 20,7 MB |

## 3. Bewertung nach ISO/IEC 25010

Note 1 = sehr gut … 5 = mangelhaft.

| Merkmal | Note | Stärke | Wichtigste Schwäche | Aufgaben |
|---|---|---|---|---|
| Funktionale Eignung | 2–3 | breite Unit-, Integrations- und E2E-Suite; Abnahmen M1–M3 mit Hardware-Vergleich | Serial-Anzeige bei ≤ 9600 Baud zu langsam ✓ | QA-01 |
| Leistungseffizienz | 3 | Emulator im Worker, Bundle-Gate | Nachrichten-Queue der Seite wächst unbegrenzt ✓; 10-ms-Polling, Seitenwurzel rendert im Hot Path (R) | QA-02, QA-31, QA-32 |
| Kompatibilität | 3 | versionierte iframe-API mit Origin-Prüfung | E2E nur in Chromium ✓ | QA-37 |
| Interaktionsfähigkeit | 3–4 | Kontrast-Gate, responsive E2E, Tutor DE/EN über String-Tabellen | Board nicht per Tastatur ✓, kein Seitentitel ✓, Zoom gesperrt ✓, deutsche Texte in englischer UI ✓ | QA-04, QA-16, QA-21 |
| Zuverlässigkeit | 3 | Run-Tokens, Shutdown mit Frist, Browser-Lauf übersteht Verbindungsverlust | verwaistes Compile-Lock ✓; negativer Docker-Check bleibt ✓; Debug-Logs in Produktion nie sichtbar ✓; eine einzige Fehlergrenze (R) | QA-03, QA-07, QA-09, QA-25, QA-26 |
| Sicherheit | 2 | Sandboxes ohne Netz und Capabilities, timing-sicherer Secret-Vergleich, `boundedArray`, SSRF-Allowlist, 0 Produktions-Vulnerabilities | lockere CSP ✓; Embedding-Default mit Entwicklungs-Origins ✓; Rate-Limit-Schalter ungebunden ✓; WebSocket ohne Verbindungslimit (R) | QA-06, QA-10, QA-11, QA-12, QA-28, QA-29 |
| Wartbarkeit | 2–3 | Sonar A, 0,1 % Duplikation, Erreichbarkeits-Gate, keine TODOs | Testcode ungeprüft ✓; 23 Zyklen ✓; God-Hook (926 Zeilen) und God-Service (1.689 Zeilen); Namensmix ✓ | QA-22–24, QA-33, QA-34, QA-20 |
| Übertragbarkeit | 2 | Docker-Profile, Installer-Topologie in CI getestet, Node gepinnt | Tutor an KI:connect gebunden (bekannt, `TUTOR-PROVIDER`) | – |

## 4. Befunde

Jeder Befund steht mit Beleg und Lösungsweg in der genannten Aufgabe.

### 4.1 Software

| Befund | Aufgabe |
|---|---|
| Serial-Renderer gibt bei ≤ 9600 Baud ein Zeichen pro Frame aus (~60 statt 960 Zeichen/s) und verwirft ab 50.000 Zeichen still ✓ | QA-01 |
| Die Seiten-Instanz von `useWebSocket()` sammelt jede Nachricht und leert die Queue nie ✓ | QA-02 |
| Ein verwaistes Core-Cache-Lock lässt jeden Compile derselben Kombination 120 s warten, ohne zu heilen ✓ | QA-03 |
| Kein `<title>`, `maximum-scale=1`, Favicons mit 0 Byte, kein `lang` für Tutor-Deutsch ✓ | QA-04 |
| Override hält verwundbares `postcss-selector-parser` fest; totes `@rollup/rollup-darwin-arm64`; `@types/node` 22 bei Node 24 ✓ | QA-05 |
| `DISABLE_RATE_LIMIT` wirkt auch in Produktion; Embedding-Default erlaubt `localhost`; Altvariable `ALLOW_EMBED_ORIGINS` ✓ | QA-06 |
| DEBUG ist in Produktion unerreichbar; WebSocket-Verbindungen werden als WARN geloggt ✓; Test-IDs ungeprüft, CR/LF in Logs (R) | QA-07 |
| Unbekannte `/api`-Pfade liefern `index.html` mit 200 ✓ | QA-08 |
| Ein negativer Docker-Check bleibt ohne Ablauf gespeichert; nach jedem Worker-Fehler kompiliert der Hauptthread nach ✓ | QA-09 |
| `usermod -aG root node` im Produktionsimage ✓ | QA-10 |
| Der Job mit Schreibrechten führt `npm ci` und Tests aus; `gh-pages` wächst unbegrenzt ✓ | QA-11 |
| External API startet mit Origin `*`; Boardfarbe ungeprüft im Markup; Board-Ladefehler unsichtbar ✓/(R) | QA-12 |
| Board per Tastatur nicht bedienbar (WCAG 2.1.1, Stufe A) ✓ | QA-21 |
| Nur eine Fehlergrenze für die ganze App; neue Version mitten im Unterricht wirft den Code weg (R) | QA-25 |
| Compile ohne Abbruch bei Client-Abbruch, ohne Watchdog, ohne Speichergrenze (R) | QA-26 |
| CSP mit `'unsafe-inline' 'unsafe-eval'`, `connect-src` für jeden Host ✓ | QA-28 |
| WebSocket ohne Verbindungslimit und -rate (R) | QA-29 |
| Pin-Polling alle 10 ms mit Layout-Thrashing; Serial-Pfad verarbeitet bei jedem Update den ganzen Puffer (R) | QA-31, QA-32 |
| 23 Zyklen, 1× `shared` → `server`, 16 Schichtverletzungen im Client ✓ | QA-16, QA-33 |
| Einstellungen über untypisierte DOM-Events mit mehreren Wahrheiten ✓/(R); `safeStorage()` doppelt ✓ | QA-16, QA-34 |
| Kompatibilitätspfade obwohl alle Instanzen gemeinsam aktualisiert werden (bis 128 MB Heap) (R) | QA-35 |
| Vier verschiedene Fehlerformate der API (R) | QA-36 |
| `console.*` neben dem Logger, Test-Globals in Produktion (R); Monaco-Error-Suppressor entfernt DOM-Knoten ✓ | QA-38 |
| esbuild-Flags dreifach in npm-Skripten (dieselbe Duplikation ließ PR #282 scheitern) ✓ | QA-39 |
| Kleinbefunde Sandbox/Host-Mock und Tutor-Provider (R) | QA-40, QA-41 |
| WebSocket-Sendepuffer ohne Backpressure bzw. stilles Verwerfen (R) | QA-42 |

### 4.2 Tests

| Befund | Aufgabe |
|---|---|
| `npm run check` prüft nur `tests/tsconfig.tutor.json`; 501 Typfehler (51× `jest.MockedFunction`, 22× alte `vi.fn<A, R>`-Signatur, 16× private Zugriffe, Rest Schnittstellendrift) ✓ | QA-22–24 |
| `tests/e2e/` gehört zu keinem Vitest-Projekt und lief nie; `tests/core/basic.test.ts` prüft `1 + 1 = 2` ✓ | QA-13 |
| `scripts/test-install-ubuntu-vbox.sh` läuft in keinem Gate ✓ | QA-11 |
| Die Exclude-Liste von `unit-node` spiegelt drei Include-Listen von Hand ✓ | QA-15 |
| Der Serial-Unit-Test ersetzt rAF durch `setTimeout(cb, 0)`, E2E umgeht die Taktung ✓ | QA-01 |
| Kein axe-Check, E2E nur in Chromium ✓ | QA-21, QA-37 |
| Last-Tests und `playwright.scalability.config.ts` laufen in keinem automatischen Gate ✓ | D-5 |
| Stark: 1,9 % schwache Assertions, Fake-Timer in 52 Dateien, E2E fast nur über `data-testid` (252) und `getByRole` (190) | – |

### 4.3 Dokumentation

**Stärken:**
- Das README hat einen Einstieg nach Zielgruppen, [docs/README.md](README.md) einen guten Index.
- [ARCHITECTURE.md](ARCHITECTURE.md) ist aktuell, die ADRs sind einheitlich aufgebaut.
- Das Doku-Gate prüft Links, Anker, npm-Skripte und Codepfade.
- Die geprüften Standardwerte in [INSTALL_SERVER.md](INSTALL_SERVER.md) und die Zeilenanker in aktiven Dokumenten stimmen.
- Der CHANGELOG hat „Upgrade notes for operators“.
- Die UI weist auf die Übertragung des Sketches an KI:connect hin.

| Befund | Aufgabe |
|---|---|
| Lebenszyklus widerspricht der eigenen Regel („Erledigte Pläne werden gelöscht“): `docs/archive/` mit 20 Dateien, abgeschlossene Spikes, Logs als `.txt` ✓ | QA-17 |
| Normative Dokumente ([RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md), ADR 0009/0010, zwei SSOTs, Paket-README) hängen am Plan, der gelöscht werden soll ✓ | QA-18 |
| Veraltete Zahlen: Coverage-Tabelle in [TESTING_STANDARDS.md](TESTING_STANDARDS.md) als „aktuell“; README-Screenshots vom Mai; veraltete Agenten-Policy §2.1; ADR-Metadaten unvollständig ✓ | QA-19 |
| ~30 Konfigurationsvariablen fehlen in der Betreiberdoku ✓ | QA-30 |
| Kein Datenschutzabschnitt für Betreiber, kein Meldeweg für Sicherheitslücken ✓ | QA-27 |
| Keine Sprachregel: ADRs 9× Englisch und einer gemischt, SSOTs 14× Deutsch und 3× Englisch, Kapazitätsdoku gemischt ✓ | D-1 |
| Namensregel in TESTING_STANDARDS widerspricht der Mehrheit der Dateien ✓ | D-3, QA-20 |
| Kapazitätsdoku stammt überwiegend von vor M3 und behandelt fast nur den Host-Mock ✓ | QA-44 |
| Kein CONTRIBUTING, keine Issue- und PR-Vorlagen ✓ | QA-45 |
| Tag `v2.0.0-beta.1` fehlt, obwohl der CHANGELOG die Version führt ✓ | D-7 |

### 4.4 Repository

| Befund | Aufgabe |
|---|---|
| `gh-pages` hält 555 Coverage-Deploys (148 MB); jeder Klon lädt sie ✓ | QA-11, H-1 |
| `TH_Koeln_Logo.svg` im Wurzelverzeichnis byte-gleich mit `client/public/TH_Koeln_Logo.svg` ✓ | QA-13 |
| Zwei Public-Ordner, beide Favicons 0 Byte ✓ | QA-04 |
| `curriculum/` enthält eine einzige YAML-Datei, die nur Tests lesen ✓ | QA-14 |
| Generische Copilot-Datei `.github/instructions/sonarqube_mcp.instructions.md`, nirgends referenziert ✓ | QA-13 |
| Konfig-Leichen: `testIgnore` auf nicht existierende Spec, doppelte und Template-Einträge in `.gitignore`, tote ESLint-Ignores, `sonar.projectVersion=1.0`, doppelte Sonar-Flags, Skript-Aliase ✓ | QA-13, QA-15 |
| Offline-Tooling (13 Dateien, 4.441 Zeilen) im Laufzeitbaum; das Produktivimage liest UML-Beispiele aus `docs/` ✓ | QA-43 |
| Lokale, ignorierte Altlasten (~40 MB, darunter Antworten von Lernenden) ✓ | H-4 |
| Gut: ein Branch, keine verwaisten Remote-Branches, Hooks mit Gate statt Bypass | – |

---

## 5. Arbeitsweise für Agenten

Dieser Abschnitt ist die Arbeitsanweisung. Er gilt für jede Session, die
Abschnitt 6 abarbeitet. Er ist für Claude Sonnet geschrieben und gilt für
jedes Modell.

### 5.1 Start und Fortsetzen

Startprompt für den Maintainer:

```text
Arbeite docs/QUALITY_AUDIT.md ab. Lies Abschnitt 5 (Arbeitsweise) und arbeite
die Aufgaben aus Abschnitt 6 der Reihe nach ab, beginnend mit der ersten
Aufgabe ohne PR. Halte dich genau an Abschnitt 5. Frag zwischen den Aufgaben
nicht nach; halte nur an den Stopp-Punkten aus 5.6 an. Gib zum Schluss den
Bericht nach 5.7.
```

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

1. Die Reihenfolge ist die der Tabelle in 6.0: Stufe 1, dann 2, dann 3.
2. **Gibt es schon einen PR** (offen oder gemergt), die Aufgabe überspringen:
   `gh pr list --state all --search "QA-07 in:title" --json number,state,title`.
3. **Abhängigkeit „nach QA-xx“:** Die Aufgabe beginnt erst, wenn QA-xx gemergt
   ist (`gh pr list --state merged --search "QA-xx in:title"`). Sonst die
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
   `fix(client): render serial output at the baud rate (QA-01)`.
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
    prüfen (`gh pr checks <nr>`). Rote Checks auf dem jeweiligen Branch mit
    einem neuen Commit beheben. Nicht auf CI warten, bevor die nächste Aufgabe
    beginnt.

### 5.4 Prüfprofile

| Profil | Wann | Befehle |
|---|---|---|
| **A** | immer | `npm run check` · `npm run lint` · `npm run test:unit` · `npm run check:reachability` · `./run-tests.sh --knip-gate-only` (CI-Gate inkl. Produktionsprofil; `npx knip` allein reicht nicht) |
| **D** | Markdown geändert | `npm run check:docs` · `npm run test:docs` |
| **C** | Client geändert | `npm run build` (enthält das Bundle-Budget). Für die genannten E2E-Specs: Port 3000 frei (`lsof -i :3000`, sonst den alten Prozess beenden), `npm run build:client` (E2E testet den vorgebauten Client), dann `npx playwright test <spec>` |
| **S** | Server, Compile, Sandbox geändert | `npm run build`; Smoke-Start: `PORT=3099 NODE_ENV=test UNOSIM_SERVER_MODE=local node dist/index.js & SERVER_PID=$!`, `curl -sf --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:3099/api/health`, `kill $SERVER_PID`. Mit `arduino-cli`: `npm run test:integration` |
| **K** | Dockerfile, Compose, Sandbox-Images, CI | mit laufendem Docker: `npm run build:sandbox && npm run test:docker`; bei Deployment-Bezug `npm run test:deployment` (lang). Ohne Docker: im PR vermerken; die CI-Jobs „Docker Sandbox Integration“ und „Production Gateway Deployment“ müssen auf dem PR grün werden (Schritt 10) |
| **E** | vor PRs mit größerem Client-Anteil | `npm run build && npm run test:e2e` |
| **Q** | bei jedem Push (pre-push-Hook mit `SONAR_TOKEN`) | neue Befunde: `curl -s -u "$SONAR_TOKEN:" "http://localhost:9000/api/issues/search?componentKeys=unosim&resolved=false&inNewCodePeriod=true"`. Ohne Token: im PR „Sonar lokal nicht gelaufen“ vermerken |

### 5.5 Regeln

**Mit dieser Datei erlaubt (Freigabe des Maintainers):**
- Branches `<typ>/qa-<nr>-…` pushen und PRs gegen `main` öffnen.
- Tests ändern oder löschen, aber nur in diesen Fällen; der PR begründet jeden
  einzelnen Fall:
  - (a) Der getestete Code wird in der Aufgabe entfernt.
  - (b) Der Test schreibt das Fehlverhalten fest, das die Aufgabe behebt.
  - (c) Reine Typkorrektur (QA-22–24), die die geprüfte Aussage nicht ändert.
  - (d) Der Test prüft deutsche UI-Texte, die die Aufgabe übersetzt (QA-16).

  Alle anderen Teständerungen sind nicht erlaubt: die Aufgabe überspringen und
  im Bericht nennen.

**Verboten:**
- PRs mergen; `--no-verify`; `git commit --amend`; Force-Push; Rebase eines
  gepushten Branches.
- Repository-Einstellungen, Branch-Schutz, Secrets, Releases und Tags anfassen.
- `npm audit fix --force`. Major-Updates und neue Abhängigkeiten nur, wenn die
  Aufgabe sie nennt.
- Ein Gate unterdrücken statt beheben: kein neues `@ts-ignore`,
  `@ts-expect-error`, `eslint-disable` oder `NOSONAR`, keine
  Knip-Baseline-Einträge, keine dependency-cruiser-Ausnahmen, keine
  Testbudgets anheben.
- `CHANGELOG.md`, `docs/OPEN_POINTS.md` und diese Datei ändern (Ausnahme:
  QA-46). Den Changelog-Eintrag stattdessen im PR-Text vorschlagen. Einzige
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

---

## 6. Aufgaben

### 6.0 Übersicht

Aufwand: S < ½ Tag · M ½–1 Tag · L 1–2 Tage.

| ID | Stufe | Aufgabe | Branch | Aufwand | Profile | Abhängig | Status |
|---|---|---|---|---|---|---|---|
| QA-01 | 1 | Serial-Anzeige im Takt der Baudrate | `fix/qa-01-serial-pacing` | S | A, C | – | #442 merged |
| QA-02 | 1 | Nachrichten-Queue der Seite abschalten | `fix/qa-02-page-message-queue` | S | A, C | – | #443 merged |
| QA-03 | 1 | Compile-Lock heilt sich selbst | `fix/qa-03-core-cache-lock` | S | A, S | – | #444 merged |
| QA-04 | 1 | Seitentitel, Zoom, Favicon, Tutor-Sprache | `fix/qa-04-html-basics` | S | A, C | – | #445 merged |
| QA-05 | 1 | Abhängigkeiten aufräumen | `chore/qa-05-deps` | S | A, C, S | – | #446 merged |
| QA-06 | 1 | Sichere Defaults für Produktion | `fix/qa-06-secure-defaults` | S | A, S, D | – | #447 merged |
| QA-07 | 1 | Logging: Debug abrufbar, Pegel, Test-IDs | `fix/qa-07-logging` | M | A, S, D | – | #448 merged |
| QA-08 | 1 | Unbekannte API-Pfade: 404 als JSON | `fix/qa-08-api-404` | S | A, S | – | #449 merged |
| QA-09 | 1 | Docker-Check mit Ablauf, kein Hauptthread-Fallback | `fix/qa-09-compile-resilience` | S | A, S | – | #450 merged |
| QA-10 | 1 | Produktionsimage ohne root-Gruppe | `fix/qa-10-docker-root-group` | S | A, K | – | #487 merged |
| QA-11 | 1 | CI: Rechte trennen, gh-pages ohne Historie | `ci/qa-11-ci-hygiene` | S | A, K | – | #451 merged |
| QA-12 | 1 | Kleine Client-Härtungen | `fix/qa-12-client-hardening` | M | A, C | – | #452 merged |
| QA-13 | 2 | Verwaiste Dateien und Konfig-Leichen | `chore/qa-13-orphans` | S | A, D | – | #453 merged |
| QA-14 | 2 | Curriculum-Fixture zu den Tests | `chore/qa-14-curriculum-fixture` | S | A, D | – | #454 merged |
| QA-15 | 2 | Sonar, Bundle-Budget, npm-Skripte, Vitest-Listen | `chore/qa-15-tooling-config` | M | A, C, D | nach QA-05 | #467 merged |
| QA-16 | 2 | Code-Kleinkram und UI-Sprache | `refactor/qa-16-code-tidy` | M | A, C, S | – | #455 merged |
| QA-17 | 2 | Historisches aus dem Arbeitsbaum | `docs/qa-17-history-permalinks` | M | A, D | – | #456 merged |
| QA-18 | 2 | Normative Doku vom Plan lösen | `docs/qa-18-plan-independence` | M | D | – | #457 merged |
| QA-19 | 2 | Doku-Feinschliff | `docs/qa-19-docs-tidy` | S | D | nach QA-13, QA-17 | #471 merged |
| QA-20 | 2 | Dateinamen vereinheitlichen | `refactor/qa-20-file-names` | M | A, C | wartet auf D-3 | offen (wartet auf D-3) |
| QA-21 | 3 | Board per Tastatur bedienbar, axe-Check | `fix/qa-21-board-keyboard` | L | A, C, E | nach QA-05, QA-12 | #474 merged |
| QA-22 | 3 | Testtypen 1: mechanische Fehler | `test/qa-22-test-types-mechanical` | S | A | – | #458 merged |
| QA-23 | 3 | Testtypen 2: Server- und übrige Tests | `test/qa-23-test-types-server` | M | A | nach QA-22 | #475 merged |
| QA-24 | 3 | Testtypen 3: Client-Tests und Gate | `test/qa-24-test-types-client-gate` | M | A | nach QA-23 | #476 merged |
| QA-25 | 3 | Fehlergrenzen je Panel | `fix/qa-25-error-boundaries` | M | A, C | – | #459 merged |
| QA-26 | 3 | Compile: Abbruch, Watchdog, Speichergrenze | `fix/qa-26-compile-abort` | L | A, S, K | nach QA-09 | #477 merged |
| QA-27 | 3 | Datenschutz für Betreiber, Meldeweg | `docs/qa-27-privacy-security-policy` | M | D | – | #460 merged |
| QA-28 | 3 | CSP verschärfen | `fix/qa-28-csp` | M | A, S, E | – | #461 merged |
| QA-29 | 3 | WebSocket-Verbindungen begrenzen | `fix/qa-29-ws-limits` | M | A, S, D | nach QA-07 | #472 merged |
| QA-30 | 3 | Konfigurationsreferenz mit Prüftest | `docs/qa-30-config-reference` | M | A, D | nach QA-06, QA-07, QA-29 | #473 merged |
| QA-31 | 3 | Pin-Polling nur bei Änderung | `perf/qa-31-pin-polling` | M | A, C | nach QA-21 | #478 merged |
| QA-32 | 3 | Serial-Pfad inkrementell | `perf/qa-32-serial-path` | M | A, C | nach QA-01 | #479 merged |
| QA-33 | 3 | Schichtregeln und Zyklen | `refactor/qa-33-layers` | L | A, C, S | nach QA-16 | #481 merged |
| QA-34 | 3 | Einstellungen als typisierter Store | `refactor/qa-34-settings-store` | L | A, C | nach QA-12, QA-16, QA-21 | #482 merged |
| QA-35 | 3 | Kompatibilitätspfade entfernen | `refactor/qa-35-compat-removal` | M | A, S, C | – | #464 merged |
| QA-36 | 3 | Ein Fehlerformat für die API | `refactor/qa-36-error-envelope` | L | A, S, C | nach QA-08 | #483 merged |
| QA-37 | 3 | E2E-Smoke in Firefox und WebKit | `test/qa-37-cross-browser` | S | C, K | nach QA-11 | #469 merged |
| QA-38 | 3 | Client-Logging, Testhaken, Monaco-Suppressor | `refactor/qa-38-client-logging` | M | A, C, E | – | #465 merged |
| QA-39 | 3 | Build-Skript ohne Duplikate | `build/qa-39-bundle-script` | S | A, S, K | nach QA-15 | #468 merged |
| QA-40 | 3 | Sandbox- und Host-Mock-Kleinbefunde | `fix/qa-40-sandbox-minor` | M | A, S, K | – | #466 merged (Teilumfang: ohne Temp-Sweep und Docker-Flag-Liste je Unterbefehl) |
| QA-41 | 3 | Tutor: Modellliste cachen, Gesamtfrist | `fix/qa-41-tutor-provider` | S | A, S | – | #463 merged (Teilumfang: ohne Schritt 3, explizites Modell ohne `listModels`) |
| QA-42 | 3 | WebSocket-Puffer | `fix/qa-42-ws-buffers` | M | A, S, C | nach QA-29 | #484 merged |
| QA-43 | 3 | Ablage: Offline-Tooling, UML-Beispiele | `refactor/qa-43-layout` | S | A, S, K | nach QA-17 | #470 merged |
| QA-44 | 3 | Kapazitätsdoku auf den Stand bringen | `docs/qa-44-capacity-docs` | M | D | nach QA-17 | #485 merged |
| QA-45 | 3 | CONTRIBUTING und Vorlagen | `docs/qa-45-contributing` | S | D | – | #462 merged |
| QA-46 | – | Abschluss: Status, CHANGELOG, OPEN_POINTS | `docs/qa-46-close` | S | D | als letzte | dieser PR |

### Stufe 1 – Tief hängende Früchte

Kleine Änderungen mit spürbarer Wirkung und geringem Risiko.

#### QA-01 · Serial-Anzeige im Takt der Baudrate

- **Befund ✓:** `client/src/utils/serial-character-renderer.ts:122-140`. Bei
  `msPerChar >= 1` (9600 Baud und darunter) gibt `tick()` genau ein Zeichen
  pro Frame aus.
  - Folge: etwa 60 statt 960 Zeichen pro Sekunde.
  - Die Queue fasst höchstens 50.000 Zeichen; der Überschuss wird vorne still
    verworfen.
  - Die E2E-Tests umgehen die Taktung (`__PLAYWRIGHT_TEST__` in
    `client/src/hooks/use-serial-io.ts`), der Unit-Test ersetzt rAF durch
    `setTimeout(cb, 0)`.
  - Der USER_GUIDE empfiehlt für den ATtiny85 ausdrücklich 9600 Baud.
- **Schritte:**
  1. In `tick()` beide Zweige zusammenführen:
     - `msPerChar === 0`: alles ausgeben.
     - Sonst `n = Math.min(Math.floor(elapsed / msPerChar), queue.length)`.
       Bei `n > 0` diese `n` Zeichen als ein Block an `onChar` geben und
       `lastCharTime += n * msPerChar` setzen, nicht `= now`, damit der Rest
       erhalten bleibt.
  2. `start()` und `resume()` setzen `lastCharTime` weiterhin neu, sodass nach
     einer Pause kein Nachholschub entsteht.
  3. Den deutschen Kommentarkopf der Datei englisch neu schreiben und auf das
     Verhalten anpassen.
- **Tests:** Neue `describe`-Gruppe in
  `tests/client/utils/serial-character-renderer.test.ts` mit echten Frames. Den
  bestehenden rAF-Mock dort nicht verwenden, sondern
  `vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] })`.
  Erwartungen:
  - 9600 Baud, 2.000 Zeichen eingereiht, `vi.advanceTimersByTime(1000)`:
    960 ± 20 Zeichen ausgegeben.
  - 300 Baud, 1 s: 30 ± 2 Zeichen.
  - 115200 Baud, 5.000 Zeichen, 1 s: alle 5.000.
  - Pause 1 s, dann Resume, dann 100 ms: 96 ± 10 Zeichen (kein Nachholschub).

  Bestehende Tests, die das Ein-Zeichen-Verhalten festschreiben, fallen unter
  Fall (b).
- **E2E:** `e2e/smoke-and-flow.spec.ts`, `e2e/browser-emulation.spec.ts`.
- **Changelog:** Fixed – the Serial Monitor shows output at the configured baud
  rate; at 9600 baud and below it showed one character per frame and fell
  behind.

#### QA-02 · Nachrichten-Queue der Seite abschalten

- **Befund ✓:**
  - `client/src/hooks/use-arduino-simulator-page.tsx:231-238` ruft
    `useWebSocket()` mit dem Standard `receiveMessages = true` auf, nutzt aber
    nur Verbindungsstatus und Senden (`lastMessage: _lastMessage`).
  - Die Queue dieser Instanz leert niemand. Jede Nachricht wird angehängt und
    das ganze Array kopiert (`client/src/hooks/use-websocket.tsx:70-84`);
    danach rendert die Seitenwurzel neu.
  - Auch Browser-Läufe speisen über `injectMessage` in denselben Strom
    (`client/src/lib/runtime/runtime-hub.ts:112`).
  - Derselbe Fehler wurde für `use-backend-health.ts` mit `850b57950` behoben.
- **Schritte:** `useWebSocket({ receiveMessages: false })` und
  `lastMessage: _lastMessage` entfernen.
- **Tests:** In `tests/client/hooks/use-arduino-simulator-page.test.tsx` den
  vorhandenen Mock von `useWebSocket` als `vi.fn` mit derselben Rückgabe
  erfassen. Prüfen, dass der Seiten-Hook `{ receiveMessages: false }` übergibt
  und höchstens eine Instanz Nachrichten empfängt (die aus
  `useWebSocketHandler`).
- **E2E:** `e2e/browser-emulation.spec.ts` (enthält den Flood-Test von
  `850b57950`).
- **Changelog:** Fixed – memory no longer grows with every message while a tab
  stays open.

#### QA-03 · Compile-Lock heilt sich selbst

- **Befund ✓:**
  - `server/services/workers/compile-worker.ts:126-146` und `:202-207`,
    `server/services/workers/compile-worker-utils.ts:82-105`.
  - Das Lock liegt im persistenten `storage/core-cache/locks`. Es wird mit
    `open(…, "wx")` ohne Alters- oder PID-Prüfung angelegt und nur von seinem
    Halter im `finally` gelöscht.
  - Bricht der erste Compile einer Kombination aus Board, Toolchain und
    Bibliotheken hart ab (Neustart, OOM), wartet jeder spätere Compile dieser
    Kombination 120 s und kompiliert dann ohne Lock.
  - Den Marker schreibt nur der Lock-Halter; der Zustand heilt also nie.
  - Die `ephemeral-core-cache`-Verzeichnisse werden nie gelöscht.
  - `buildCachePath` erreicht arduino-cli gar nicht
    (`server/services/compiler/cli-runner.ts:39-59`). Das bleibt hier
    unverändert und gehört zu `BUILD-IDENTITY-SERVICE` in
    [OPEN_POINTS.md](OPEN_POINTS.md).
- **Schritte:**
  1. `acquireCoreCacheLock(lockPath, timeoutMs, pollIntervalMs, staleAfterMs = 5 * 60_000)`:
     Bei `EEXIST` die Datei per `stat` prüfen. Ist `mtimeMs` älter als
     `staleAfterMs`: löschen (`ENOENT` ignorieren), `logger.warn` mit Pfad und
     Alter, sofort neu versuchen.
  2. In `compile-worker.ts` den Ready-Marker nach jedem erfolgreichen Compile
     schreiben, nicht nur mit Lock.
  3. Einen benutzten `ephemeral-core-cache`-Pfad im `finally` löschen
     (`rm(path, { recursive: true, force: true })`).
- **Tests:** in `tests/server/workers/compile-worker-utils.test.ts`:
  - Lock-Datei per `utimes` 10 min alt: `acquired: true`, `waitedMs < 1000`.
  - Frisches Lock mit `timeoutMs: 200`: `acquired: false` (wie bisher).
  - Lock 1 min alt bei `staleAfterMs` 5 min: wird nicht gelöscht.
- **Changelog:** Fixed – a compile interrupted by a restart no longer delays
  every later compile of the same board and library set by two minutes.

#### QA-04 · Seitentitel, Zoom, Favicon, Tutor-Sprache

- **Befund ✓:**
  - [client/index.html](../client/index.html) hat kein `<title>`, und die App
    setzt kein `document.title`. Tabs und Lesezeichen zeigen nur die URL
    (WCAG 2.4.2, Stufe A).
  - `maximum-scale=1` (Zeile 7) sperrt das Zoomen auf Tablets.
  - `client/public/favicon.ico` und `public/favicon.ico` haben 0 Byte.
  - Kein Element in `client/src` setzt `lang`, deutscher Tutor-Text steht in
    einer `lang="en"`-Seite (WCAG 3.1.2).
- **Schritte:**
  1. `<title>UnoSim</title>` in den `<head>`.
  2. Viewport `width=device-width, initial-scale=1.0`.
  3. `client/public/favicon.svg` anlegen: das Lucide-Icon `Cpu` aus dem Header
     (`client/src/components/features/app-header.tsx:831`) als eigenständiges
     SVG, weiß auf abgerundetem Quadrat in der Board-Farbe aus
     `client/public/ArduinoUno.svg`. Dazu
     `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />`. Beide
     leeren `favicon.ico` löschen.
  4. Am Wurzelelement des Tutor-Panels (`data-testid="tutor-panel"` in
     `client/src/components/simulator/experimental-workspace.tsx:315`, dazu die
     mobile Tutor-Ansicht, falls getrennt) `lang={language}` aus
     `useTutorLanguage()` (`client/src/lib/tutor-language.ts`) setzen.
- **Tests:**
  - Neuer Test `tests/client/index-html.test.ts`: liest `client/index.html` und
    prüft einen nicht leeren `<title>`, kein `maximum-scale` und dass die
    Icon-Datei existiert und größer als 0 Byte ist.
  - Komponententest: Das Tutor-Panel trägt `lang="de"` bzw. `lang="en"` je nach
    Tutor-Sprache.
- **E2E:** `e2e/responsive-layout.spec.ts`, `e2e/tutor-learning.spec.ts`.
- **Changelog:** Fixed – the page has a title, can be zoomed on tablets and
  shows an icon; Tutor text declares its language for screen readers.

#### QA-05 · Abhängigkeiten aufräumen

- **Befund ✓:**
  - `npm audit` meldet für Dev-Abhängigkeiten 7 Befunde.
  - Der Override `postcss-selector-parser: 6.1.3` (`package.json:18`) hält eine
    verwundbare Version (< 6.1.5) fest, wie früher beim `qs`.
  - `@rollup/rollup-darwin-arm64` in `optionalDependencies` hat keinen Nutzer
    mehr (Vite 8 nutzt rolldown; `npm ls rollup` ist leer).
  - `@types/node` ^22 passt nicht zu Node 24.20.0.
- **Schritte:**
  1. `npm audit fix` (ohne `--force`); das hebt die vitest-Familie auf 4.1.12.
  2. Den Override auf die neueste 6.x-Version ab 6.1.5 setzen
     (`npm view postcss-selector-parser versions --json`), dann `npm install`.
  3. `@rollup/rollup-darwin-arm64` aus `optionalDependencies` entfernen, dann
     `npm install`.
  4. `npm install -D @types/node@^24`; neue Typfehler im Produktivcode beheben.
  5. Zur Kontrolle `npm ci`.
- **Fertig, wenn:**
  - `npm audit --omit=dev` meldet 0 Befunde.
  - `npm audit` meldet nur noch esbuild GHSA-g7r4-m6w7-qqqr. Das betrifft nur
    den Dev-Server unter Windows; der Fix kommt mit esbuild 0.28 (D-6).
  - Die Profile sind grün.
- **Changelog:** Internal.

#### QA-06 · Sichere Defaults für Produktion

- **Befund ✓:**
  - `DISABLE_RATE_LIMIT` (`server/config.ts:504`) schaltet die API-Limits in
    jedem `NODE_ENV` ab. Alle Nutzer laufen mit `NODE_ENV=test`: das Skript
    `dev:e2e`, die Kapazitätsskripte und zwei Integrationstests.
  - Ohne `SIMULATOR_ALLOWED_PARENT_ORIGINS` erlaubt `frame-ancestors` auch in
    Produktion `http://localhost:3000` und `:5173` (`server/config.ts:488-496`).
  - Der Altname `ALLOW_EMBED_ORIGINS` wird noch gelesen (`server/config.ts:490`,
    [vite.config.ts](../vite.config.ts) Zeile 9).
  - Die Betreiberdoku nennt `SIMULATOR_ALLOWED_PARENT_ORIGINS` nicht, nur
    [EXTERNAL_API.md](EXTERNAL_API.md) tut es.
- **Schritte:**
  1. `disableRateLimit` nur mit `NODE_ENV=test`. Ist die Variable in einem
     anderen Modus gesetzt, schlägt der Start fehl mit
     `DISABLE_RATE_LIMIT is only supported with NODE_ENV=test` (Muster wie
     `rejectRemovedRuntimeVariables` in `server/config.ts:55`).
  2. Der Default für `allowedFrameAncestors` ist in Produktion `["'self'"]`,
     sonst wie bisher.
  3. `ALLOW_EMBED_ORIGINS` in `removedRuntimeVariables` aufnehmen; die
     Fallbacks in `server/config.ts` und `vite.config.ts` entfernen. Alle
     Instanzen werden gemeinsam aktualisiert, ein Übergang ist nicht nötig.
  4. [INSTALL_SERVER.md](INSTALL_SERVER.md): `SIMULATOR_ALLOWED_PARENT_ORIGINS`
     in die Variablentabelle aufnehmen (Zweck, Default `'self'`, Beispiel
     `'self',https://moodle.example`). [EXTERNAL_API.md](EXTERNAL_API.md) um den
     Produktions-Default ergänzen.
- **Tests:** Muster wie in `tests/server/dev-entrypoint.test.ts` (Umgebung
  setzen, Modul neu laden):
  - Produktion ohne Variable: `["'self'"]`; Development: enthält
    `http://localhost:5173`.
  - `DISABLE_RATE_LIMIT=true` mit Produktion: wirft; mit Test: `true`.
  - `ALLOW_EMBED_ORIGINS` gesetzt: wirft.
- **Changelog:** Security – production allows embedding only from its own
  origin unless `SIMULATOR_ALLOWED_PARENT_ORIGINS` is set; `DISABLE_RATE_LIMIT`
  only works with `NODE_ENV=test`; `ALLOW_EMBED_ORIGINS` was removed (upgrade
  note).

#### QA-07 · Logging: Debug abrufbar, Pegel, Test-IDs

- **Befund:**
  - ✓ DEBUG-Einträge landen nur in einem Ringpuffer, den ausschließlich Tests
    ausgeben (`shared/logger.ts:197`, Ausgabe über
    `initializeGlobalErrorHandlers`/`markTestAsFailed`, beide nur in
    `tests/setup*.ts`). `LOG_LEVEL=DEBUG` zeigt in Produktion nichts.
  - ✓ Jede WebSocket-Verbindung wird als WARN geloggt
    (`server/routes/simulation.ws.ts:864`), ebenso jede Trennung (um Zeile 927).
  - (R) Fehler stehen auf debug, z. B. `runner.stop() failed`
    (`server/routes/simulation/ws-session-manager.ts:176-178`).
  - (R) `testRunId` aus der URL wird ungeprüft geloggt und im Handshake
    zurückgegeben (`server/routes/simulation.ws.ts:859`, `:897-903`), obwohl
    `TEST_RUN_ID_PATTERN` existiert (`shared/input-limits.ts:56`).
  - (R) `x-test-run-id` wird auch in Produktion angenommen und legt
    Verzeichnisse an (`server/routes/compiler.routes.ts:255-261`,
    `server/services/compiler/temp-fs.ts:98-104`).
  - ✓ `sanitize()` (`shared/logger.ts:113-132`) maskiert kein CR/LF.
- **Schritte:**
  1. Logger: Ist DEBUG aktiv und `NODE_ENV` nicht `test`, DEBUG sofort über
     `console.log` ausgeben; im Test bleibt der Puffer.
  2. `sanitize()`: `\r` und `\n` als `\\r` und `\\n` maskieren, damit jeder
     Eintrag eine Zeile bleibt.
  3. WebSocket-Verbindung und -Trennung auf `debug`, die Meldung alle zehn
     Verbindungen auf `info`.
  4. Fehlerpfade in `ws-session-manager.ts` (u. a. `runner.stop() failed`) auf
     `warn`.
  5. `testRunId` und `x-test-run-id` nur mit `config.isTest` annehmen und gegen
     `TEST_RUN_ID_PATTERN` prüfen; sonst ignorieren.
  6. `LOG_LEVEL` in [INSTALL_SERVER.md](INSTALL_SERVER.md) dokumentieren (NONE,
     ERROR, WARN, INFO, DEBUG; Default INFO, im Test WARN).
- **Tests:**
  - `tests/shared/logger.test.ts`: Mit `LOG_LEVEL=DEBUG` und
    `NODE_ENV=production` wird DEBUG ausgegeben (Spy auf `console.log`);
    CR/LF wird maskiert.
  - WebSocket: In Produktion kommt eine ungültige `testRunId` nicht im
    Handshake zurück. Vorlage sind die Tests in `tests/server/routes/`, z. B.
    `simulation-connection-lifecycle.test.ts`.
- **Changelog:** Changed – `LOG_LEVEL=DEBUG` prints debug lines; connection
  events log at debug level. Security – test run IDs are accepted only in test
  mode.

#### QA-08 · Unbekannte API-Pfade: 404 als JSON

- **Befund ✓:**
  - Es gibt keinen 404-Handler für `/api`. Unbekannte Pfade fallen in den
    SPA-Fallback `app.use("*", …)` (`server/vite.ts:31-32`) und liefern
    `index.html` mit Status 200.
  - Der Fehler-Handler (`server/index.ts:156-173`) prüft `res.headersSent`
    nicht.
- **Schritte:**
  1. Nach dem Registrieren der Routen und vor `serveStatic`/`setupVite`:
     `app.use("/api", (_req, res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "Unknown API endpoint" } }))`.
  2. Im Fehler-Handler zuerst `if (res.headersSent) return next(error);`.
- **Tests:** HTTP-Test, eingetragen in `serializedHttpUnitTests`:
  - `GET /api/does-not-exist` liefert 404 mit JSON.
  - Eine Nicht-API-Seite liefert weiterhin HTML.

  Vorlage: `tests/server/routes/runtime-readiness.test.ts`.
- **Changelog:** Fixed – unknown API paths answer 404 with JSON instead of the
  app page.

#### QA-09 · Docker-Check mit Ablauf, kein Hauptthread-Fallback

- **Befund ✓:**
  - `server/services/sandbox-runner.ts:195-212` setzt `dockerChecked = true`
    auch bei einem Fehler, ohne Ablaufzeit. Ein einziger `docker info`-Timeout
    (2 s) macht den Runner unbrauchbar, bis er neu erzeugt wird.
  - `server/services/compiler-with-fallback.ts:70-83`: Jeder Pool-Fehler außer
    `CompileCapacityError` führt zu einem Compile im Hauptthread, auch wenn der
    Pool betriebsfähig ist. Das umgeht die Worker-Isolation und verschärft
    `PARSER-COST`.
- **Schritte:**
  1. Ein negatives Ergebnis gilt nur 30 s (Zeitstempel, Konstante); danach
     erneut prüfen. Ein positives Ergebnis bleibt gültig.
  2. Nur zurückfallen, wenn `!this.pool.isOperational()`
     (`server/services/compilation-worker-pool.ts:251`); sonst den Fehler
     weiterwerfen.
- **Tests:**
  - Sandbox-Runner: Der Check schlägt fehl, der Runner ist nicht verfügbar;
    31 s später (Fake-Timer) gelingt der Check, der Runner ist verfügbar.
  - Compiler mit Fallback:
    - Pool betriebsfähig und Worker-Fehler: Die Promise wird abgelehnt, der
      Direkt-Compiler wird nicht aufgerufen.
    - Pool nicht betriebsfähig: Der Direkt-Compiler wird aufgerufen.
- **Changelog:** Fixed – a single slow Docker check no longer disables a
  sandbox runner permanently; a failing compile worker is not retried on the
  main thread.

#### QA-10 · Produktionsimage ohne root-Gruppe

- **Befund ✓:** [Dockerfile](../Dockerfile) Zeile 61: `usermod -aG root node`.
  Seit `group_add: DOCKER_GID` in
  [docker-compose.yml](../docker-compose.yml) ist das vermutlich überflüssig.
- **Schritte:** `&& usermod -aG root node` entfernen.
- **Prüfung:**
  - Mit Docker: `docker build -t unosim-server:qa-10 .` und
    `docker run --rm --entrypoint id unosim-server:qa-10`; die Gruppen enthalten
    kein `0(root)`. Dazu `npm run test:deployment`.
  - Ohne Docker: Der CI-Job „Production Gateway Deployment“ muss auf dem PR
    grün sein.

  Scheitert die Prüfung an Berechtigungen, den genauen Fehler im PR nennen und
  die Aufgabe überspringen.
- **Changelog:** Security – the production container user is no longer in the
  root group.

#### QA-11 · CI: Rechte trennen, gh-pages ohne Historie

- **Befund ✓:**
  - Der Job `build-and-test` hat `contents: write` und `pages: write`
    ([ci.yml](../.github/workflows/ci.yml) Zeile 112), und zwar für alle
    Schritte, auch in PR-Läufen mit `npm ci`.
  - `gh-pages` wächst mit jedem Deploy (555 Commits, 148 MB).
  - Die Trigger nennen den gelöschten Branch `feature/browser-emulation`.
  - Der Schritt „Copy Coverage Summary“ enthält ein Debug-`find` und den
    Altpfad `server/coverage`.
  - Drittanbieter-Actions sind nur per Major-Tag gepinnt.
  - `scripts/test-install-ubuntu-vbox.sh` läuft nirgends.
- **Schritte:**
  1. `build-and-test` ohne Job-`permissions` (erbt `contents: read`). Den
     Coverage-Bericht bei einem Push auf `main` als Artefakt `coverage-report`
     hochladen (`coverage/lcov-report`).
  2. Neuer Job `deploy-coverage`:
     - `needs: build-and-test`
     - `if: github.event_name == 'push' && github.ref == 'refs/heads/main'`
     - `permissions: contents: write`
     - Schritte: Artefakt laden, dann `peaceiris/actions-gh-pages` mit
       `force_orphan: true`.
  3. „Copy Coverage Summary“ kopiert nur `coverage/coverage-summary.json`; das
     Debug-`find` und den `server/coverage`-Zweig entfernen.
  4. `feature/browser-emulation` aus den Triggern und Kommentaren entfernen;
     deutsche Kommentare auf Englisch.
  5. `peaceiris/actions-gh-pages` und die `docker/*`-Actions auf den Commit-SHA
     pinnen, Version als Kommentar
     (`gh api repos/<owner>/<repo>/commits/<tag> --jq .sha`).
  6. Ein npm-Skript `test:installer-args` mit
     `bash scripts/test-install-ubuntu-vbox.sh` anlegen und im Job
     `clean-room-checks` aufrufen.
- **Prüfung:**
  - YAML parsebar:
    `node -e "require('yaml').parse(require('fs').readFileSync('.github/workflows/ci.yml','utf8'))"`.
  - Den Installer-Test lokal ausführen.
  - Die PR-Checks sind grün.

  Der Deploy-Job läuft erst nach dem Merge (H-1).
- **Changelog:** Internal.

#### QA-12 · Kleine Client-Härtungen

- **Befund:**
  - ✓ `client/src/hooks/use-external-api.ts:41` setzt `_allowedOriginRef`
    zunächst auf `"*"`, bis ein Effekt läuft. (R) Die Eingangsprüfung
    überspringt bei `"*"` den Origin-Check (um Zeile 230).
  - (R) Die Boardfarbe aus dem localStorage kommt ungeprüft per `replaceAll`
    in Markup, das per `dangerouslySetInnerHTML` gerendert wird
    (`client/src/components/features/arduino-board.tsx:256-276`, `:538-549`).
  - (R) Der Fetch des Board-SVGs prüft `r.ok` nicht und hat ein leeres
    `catch`. Bei 404 oder offline bleibt „Loading Arduino Board...“ stehen
    (`arduino-board.tsx:401-411`).
- **Schritte:**
  1. `_allowedOriginRef` synchron mit `detectParentOrigin()`
     (`client/src/lib/parent-origin.ts:15`) initialisieren.
  2. Die Farbe mit einer reinen Funktion `sanitizeBoardColor` gegen
     `/^#[0-9a-f]{6}$/i` prüfen; sonst die Standardfarbe verwenden.
  3. `r.ok` prüfen. Bei einem Fehler die Meldung „Board image could not be
     loaded“ mit Button „Retry“ zeigen.
- **Tests:**
  - `sanitizeBoardColor`: gültig, ungültig und der Injection-Versuch
    `#fff" onload="x`.
  - External API: Eine Nachricht fremder Origin wird schon vor dem ersten
    Effekt verworfen.
  - Board: Fetch mit 404 zeigt Meldung und Retry.
- **E2E:** `e2e/external-api-iframe.spec.ts`, `e2e/arduino-board-header.spec.ts`.
- **Changelog:** Fixed – the board shows an error with retry when its image
  cannot load. Security – stricter checks for stored board color and parent
  origin.

### Stufe 2 – Sauberkeit

Aufräumen und Ordnung ohne fachliche Wirkung.

#### QA-13 · Verwaiste Dateien und Konfig-Leichen

- **Befund ✓ und Schritte:**
  1. **Löschen:**
     - `TH_Koeln_Logo.svg` im Wurzelverzeichnis: byte-gleich mit
       `client/public/TH_Koeln_Logo.svg`, ausgeliefert wird nur diese.
     - `tests/e2e/` (2 Dateien): in keinem Vitest-Projekt, lief nie; der Helfer
       wird nur dort benutzt.
     - `tests/core/basic.test.ts`: prüft `1 + 1 = 2`.
     - `.github/instructions/sonarqube_mcp.instructions.md`: generische
       Copilot-Datei, nirgends referenziert.
  2. [playwright.config.ts](../playwright.config.ts): den `testIgnore`-Eintrag
     für die nicht existierende `queued-simulation-drain.spec.ts` entfernen.
  3. [.gitignore](../.gitignore):
     - Entfernen: das zweite `server/arduino-cache/`, `.scannerwork/*` (doppelt
       zu `.scannerwork/`), `/vendor/`, `.venv/`, `/venv/`, `/target/`,
       `.next/`, `.vercel` und die auskommentierte Zeile `# /screenshots/`.
     - Kontrolle: `git status --porcelain --ignored` vorher und nachher
       vergleichen; es dürfen keine Dateien neu sichtbar werden.
  4. [eslint.config.js](../eslint.config.js): die Ignores
     `full_test_output.log`, `.next/**` und `out/**` entfernen.
- **Prüfung:** Profile A, D. Dazu
  `npx vitest list --filesOnly --project=unit-node` vorher und nachher: Es
  fehlt nur `tests/core/basic.test.ts`.
- **Changelog:** Internal.

#### QA-14 · Curriculum-Fixture zu den Tests

- **Befund ✓:** `curriculum/topics/memory-and-data-types.yaml` ist die einzige
  Datei in `curriculum/`. Nur Tests lesen sie; zur Laufzeit gilt Course
  Content (ADR 0006).
- **Schritte:**
  1. `git mv curriculum/topics/memory-and-data-types.yaml tests/fixtures/curriculum/topics/memory-and-data-types.yaml`.
  2. Alle Fundstellen von `git grep -n "curriculum/topics"` anpassen: Tests,
     ADR 0004, SSOT CourseContent.
  3. Den leeren Ordner `curriculum/` entfernen.
- **Changelog:** Internal.

#### QA-15 · Sonar, Bundle-Budget, npm-Skripte, Vitest-Listen

- **Befund ✓:**
  - [sonar-project.properties](../sonar-project.properties) enthält
    `sonar.projectVersion=1.0` (Paket: 2.0.0-beta.3) und einen auskommentierten
    Altblock.
  - Das npm-Skript `sonar` wiederholt Properties als `-D`-Flags.
  - Der Kommentar in [check-bundle-budget.mjs](../scripts/check-bundle-budget.mjs)
    begründet das Limit noch mit dem klassischen Zod 4. Das Limit liegt bei
    745.000 Byte, gemessen sind 693.517.
  - Die Skripte `test:fast`, `test:ci` und `lint:colors` sind reine Aliase.
  - In [vitest.config.ts](../vitest.config.ts) spiegelt die Exclude-Liste von
    `unit-node` die Include-Listen von `integration-toolchain`,
    `integration-docker` und `load` von Hand.
- **Schritte:**
  1. **Sonar:**
     - `sonar.projectVersion` aus der Datei entfernen und im Skript `sonar`
       `-Dsonar.projectVersion=$npm_package_version` ergänzen.
     - Die `-D`-Flags streichen, die schon in der Datei stehen (`projectKey`,
       `sources`, `tests`, `host.url`, `scm.exclusions.disabled`); `token` und
       `qualitygate.wait` bleiben.
     - Den Block „Diese Konfigs funktionieren nicht“ löschen.
  2. **Bundle-Budget:** den Kommentar auf zod/mini (#400) bringen und
     `initial` auf `715_000` senken (Ratsche, ~3 % Puffer).
  3. **Aliase:** entfernen und die Fundstellen
     (`git grep -n "test:fast\|test:ci\|lint:colors"`, auch im README) auf
     `test:unit` bzw. `check:raw-hex` umstellen.
  4. **Vitest-Listen:** Konstanten `integrationToolchainTests`,
     `integrationDockerTests` und `loadTests` wie `serializedHttpUnitTests`
     definieren. Jede Liste sowohl im `include` ihres Projekts als auch in der
     Exclude-Liste von `unit-node` verwenden.
- **Prüfung:**
  - Vor und nach Schritt 4 für alle sieben Projekte (`unit-client`,
    `unit-node`, `unit-node-http`, `unit-emulator`, `integration-toolchain`,
    `integration-docker`, `load`) `npx vitest list --filesOnly --project=<name> | sort`
    speichern; die Listen müssen identisch sein.
  - Nach dem Push zeigt
    `curl -s -u "$SONAR_TOKEN:" "http://localhost:9000/api/project_analyses/search?project=unosim&ps=1"`
    `projectVersion` `2.0.0-beta.3`.
- **Changelog:** Internal.

#### QA-16 · Code-Kleinkram und UI-Sprache

- **Befund ✓ und Schritte:**
  1. Drei `@ts-ignore` in `server/services/process-controller.ts:277-297`
     entfernen; die Typen kennen `destroy()`.
  2. Das doppelte `safeStorage()` (`client/src/lib/runtime/board-selection.ts:16`,
     `client/src/lib/runtime/runtime-selection.ts:70`) in ein Modul
     `client/src/lib/safe-storage.ts` ziehen.
  3. `shared/worker-protocol.ts:13` importiert `CompilationResult` aus
     `server/`. Den Typ nach `shared/` verschieben (z. B.
     `shared/compilation-result.ts`) und alle Importe umstellen.
  4. Deutsche Texte der englischen UI übersetzen:
     - Toast-Titel „Nur Quelltext heruntergeladen“
       (`client/src/hooks/use-arduino-simulator-page.tsx:478`): „Source files
       only“.
     - Aktionsnamen an `ensureBackendConnected(…)`
       (`client/src/hooks/use-simulation-controller.ts:322-338`,
       `client/src/hooks/use-compile-and-run.ts:386`,
       `client/src/hooks/use-simulator-serial-panel.ts:34`): „Start simulation“,
       „Stop simulation“, „Pause simulation“, „Resume simulation“, „Send
       serial input“. Heute entsteht daraus „Simulation starten failed
       because …“.
     - „Strg“ in `client/src/components/features/settings-dialog.tsx:365`:
       über `isMac` aus `client/src/lib/platform.ts` „⌘“ bzw. „Ctrl“.
  5. Tutor-Diagramme: „Ende“ (`client/src/lib/tutor-mermaid.ts:96`) und
     `aria-label="Mermaid diagram"` (`:21`) aus den Tutor-Strings in der
     Tutor-Sprache holen.
- **Tests:**
  - Vier Testdateien prüfen die deutschen Aktionsnamen
    (`git grep -ln "Simulation starten" tests`). Anpassen nach Fall (d).
  - Mermaid: Endknoten „End“ in Englisch und „Ende“ in Deutsch.
- **E2E:** `e2e/smoke-and-flow.spec.ts`, `e2e/tutor-classic-uml.spec.ts`.
- **Changelog:** Fixed – remaining German messages in the English interface are
  translated; Tutor diagrams follow the Tutor language.

#### QA-17 · Historisches aus dem Arbeitsbaum

- **Befund ✓:**
  - [docs/README.md](README.md) sagt „Erledigte Implementierungspläne werden
    gelöscht, nicht archiviert“; [.gitignore](../.gitignore) sagt „Historical
    material lives in Git history“.
  - Trotzdem liegen im Arbeitsbaum:
    - `docs/archive/`: 20 Dateien, 472 KB, alle vom 2026-10-11, darunter
      abgeschlossene Pläne.
    - Die abgeschlossenen Spikes `spikes/p0-2`, `p0-4`, `p0-5`, `p0-6` und
      `p7-2`, mit eigenen Lockfiles.
    - Logs und Codekopien als `.txt` unter
      `docs/proposals/results/tutor-examples-review/codex/`.
    - `docs/CAPACITY_HISTORICAL_PHASE_3_4.md`, laut eigener Kopfzeile
      historisch.
- **Schritte:**
  1. `SHA=$(git rev-parse origin/main)`. Permalinks:
     `https://github.com/MoDevIO/UnoSim/tree/$SHA/<ordner>` bzw.
     `…/blob/$SHA/<datei>`.
  2. Löschen: `docs/archive/`, `spikes/p0-2`, `spikes/p0-4`, `spikes/p0-5`,
     `spikes/p0-6`, `spikes/p7-2`,
     `docs/proposals/results/tutor-examples-review/codex/*.txt` und
     `docs/CAPACITY_HISTORICAL_PHASE_3_4.md`.

     **`spikes/p0-3` bleibt:** Teil 1 von
     [proposals/human-tests.md](proposals/human-tests.md) braucht es, ebenso
     das Skript `spike:p03`.
  3. Verweise auf Permalinks umstellen. Fundstellen:
     `git grep -n "docs/archive\|archive/\|spikes/p0-[2456]\|spikes/p7-2\|codex/\|CAPACITY_HISTORICAL"`.
     Bekannt sind:
     - [docs/README.md](README.md): Abschnitte „Archiv“ und „Kapazität“.
     - [OPEN_POINTS.md](OPEN_POINTS.md) Zeile 7.
     - SSOT TutorQualityEvaluation, Zeilen 6, 794-795 und 1067: Code-Spans
       werden zu Links.
     - Kommentar in
       `tests/server/services/tutor/evaluation/quality-verdict.test.ts:12`.
     - `docs/proposals/spike-p0-*.md` und
       [proposals/report-p7-2-v1-rollback.md](proposals/report-p7-2-v1-rollback.md).
     - Das README (Abschnitt „Architecture Overview“) und ADR 0003.
  4. [scripts/docs-references.mjs](../scripts/docs-references.mjs) nicht
     ändern; die Regel für `docs/archive/` bleibt für künftige Fälle.
- **Fertig, wenn:** Die Profile sind grün, und der `git grep` aus Schritt 3
  findet nur noch Permalinks.
- **Changelog:** Internal.

#### QA-18 · Normative Doku vom Plan lösen

- **Befund ✓:** Der Plan `docs/proposals/browser-emulation-plan.md` soll nach
  Abschluss gelöscht werden, trägt aber normative Inhalte:
  - [RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md) Zeile 342 verweist für Rollout und
    Rückfall auf Plan-Abschnitt 9.
  - ADR 0009 und 0010 verweisen für die Entscheidungen E1–E16 auf
    Plan-Abschnitt 3.
  - Die SSOTs Boards und SimulationRuntime sowie
    `packages/avr-emulator/README.md` verlinken den Plan.
  - [INSTALL_LOCAL.md](INSTALL_LOCAL.md) und
    [INSTALL_SERVER.md](INSTALL_SERVER.md) verlinken den Bericht
    `proposals/report-tutor-classic-uml.md`.
- **Schritte:**
  1. Plan-Abschnitt 9 „Rollout und Rückfall“ (Plan-Zeilen 1486-1573) als
     eigenen Abschnitt in RELEASE_RUNBOOK.md übernehmen. Dabei auf den
     Ist-Stand bringen (Pilot-Defaults, `UNOSIM_DEFAULT_RUNTIME`) und den Link
     in Zeile 342 ersetzen.
  2. Die Entscheidungen, die ADR 0009 nennt (E1–E5, E7–E14, E16), und die von
     ADR 0010 aus Plan-Abschnitt 3 (Plan-Zeilen 137-162) sinngleich als
     Abschnitt „Decisions in detail“ in die ADRs übernehmen, auf Englisch wie
     die ADRs.
  3. Die Plan-Links der SSOTs Boards und SimulationRuntime und des
     Paket-READMEs auf ADR 0009/0010, ARCHITECTURE.md oder den normativen
     SSOT-Abschnitt umlenken. Fehlt der Inhalt dort, ihn übernehmen.
  4. INSTALL_LOCAL und INSTALL_SERVER: den verlinkten Inhalt des UML-Berichts
     (Bereitstellung der UML-Laufzeit) in die Anleitung übernehmen.
- **Fertig, wenn:**
  `git grep -ln "proposals/" -- '*.md' ':!docs/proposals' ':!docs/README.md' ':!docs/OPEN_POINTS.md' ':!docs/QUALITY_AUDIT.md' ':!CHANGELOG.md'`
  findet nichts mehr, und `npm run check:docs` ist grün.
- **Changelog:** Internal.

#### QA-19 · Doku-Feinschliff

- **Schritte:**
  1. [TESTING_STANDARDS.md](TESTING_STANDARDS.md):
     - Die Tabelle „Coverage-Hotspots“ (Zeilen 330-344) löschen. Sie weist
       veraltete Werte als „aktuell“ aus (execution-manager ~45 %, laut Sonar
       70,3 %). Stattdessen ein Satz: Aktuelle Werte je Datei stehen in
       SonarQube bzw. in `coverage/` nach `npm run test:coverage`.
     - Den Satz zum gelöschten „Phase-2.1-Plan“ entfernen.
  2. `ssot/ssot_agent_policy.md` §2.1: den Absatz zur V2-Integration auf den
     Ist-Stand bringen. `feature/browser-emulation` existiert nicht mehr, die
     Base ist `main`. Den Satz „Mergen darf nur ein Mensch.“ unverändert
     behalten.
  3. ADRs:
     - ADR 0001: Metadaten um „Partially superseded by ADR 0008 (user
       authentication)“ ergänzen.
     - ADR 0002: Metadaten wie die anderen ADRs (Status; Date aus
       `git log --diff-filter=A --format=%cs -- docs/adr/0002-unified-scroll-area.md`;
       Owners).
  4. README:
     - Die Bilder aus `screenshots/` (Mai 2026, UI vor der Browser-Emulation)
       durch die gepflegten Visual-Baselines ersetzen, z. B.
       `e2e/visual-full-context.spec.ts-snapshots/01-serial-hello-world-context-linux.png`,
       `05-io-registry-mapping-context-linux.png` und
       `06-debug-active-full-context-linux.png`. Dafür die Bilder ansehen und
       zwei bis drei aussagekräftige wählen.
     - Alt-Texte anpassen und `screenshots/` löschen.
     - Im Tech-Stack Playwright ergänzen.
  5. [docs/README.md](README.md): Einträge zu Dateien, die nach QA-17 und QA-18
     verschoben oder gelöscht sind, prüfen.
- **Changelog:** Internal.

#### QA-20 · Dateinamen vereinheitlichen (wartet auf D-3)

- **Befund ✓:**
  - [TESTING_STANDARDS.md](TESTING_STANDARDS.md) Zeilen 348-356 verlangt
    camelCase für Hooks und nennt `use-arduino-simulator-page` falsch.
  - Tatsächlich sind 39 von 51 Hook-Dateien kebab-case. Acht Komponenten in
    `client/src/components/simulator/` sind PascalCase.
  - Es gibt keine Lint-Regel.
- **Schritte** (bei der Entscheidung „Dateien kebab-case“):
  1. Die 12 camelCase-Hook-Dateien und die PascalCase-Dateien per `git mv`
     umbenennen und Importe anpassen (`npm run check` findet alle).
     Testdateien mitziehen.
  2. `unicorn/filename-case` mit `{ case: "kebabCase" }` für `client/src/**`
     aktivieren.
  3. Den Abschnitt in TESTING_STANDARDS präzisieren: Bezeichner camelCase,
     Dateien kebab-case.
- **Changelog:** Internal.

### Stufe 3 – Nach Wichtigkeit

#### QA-21 · Board per Tastatur bedienbar, axe-Check

- **Befund:**
  - ✓ Das Board-Overlay ist ein einziger `<button>`
    (`client/src/components/features/arduino-board.tsx:636-649`). Bei Enter
    oder Leertaste ist `e.target` der Button selbst. Deshalb finden
    `closest('[id^="pin-"][id$="-click"]')` (`:492`) und
    `closest("#reset-click")` (`:506`) nichts.
  - Folge: Pins und Reset lassen sich per Tastatur nicht auslösen (WCAG 2.1.1
    und 4.1.2, Stufe A; im Schulkontext BITV-relevant).
  - (R) Der Analog-Dialog (`:733-839`) hat kein `role="dialog"`, keine
    Fokusführung, kein Escape und keine Labels.
- **Schritte:**
  1. Den umschließenden `<button>` durch einen Container ersetzen
     (`role="group"`, `aria-label="Arduino board"`).
  2. Nach dem Einfügen des Overlay-SVG (Effekt auf das SVG-Markup) bekommt
     jedes Element `[id^="pin-"][id$="-click"]` und `#reset-click`:
     - `tabindex="0"` und `role="button"`;
     - ein `aria-label` mit Pinname (`boardPinLabel` aus
       `shared/board-pins.ts`) und Zustand;
     - bei gesperrter Steuerung `aria-disabled="true"`.
  3. Klick und Tastatur laufen über dieselbe Funktion `activate(element)`.
     `onKeyDown` am Container reagiert auf Enter und Leertaste; Ziel ist das
     fokussierte Element.
  4. Ein sichtbarer Fokus (`:focus-visible`) für diese Elemente.
  5. Analog-Dialog:
     - `role="dialog"`, `aria-modal="true"`, `aria-labelledby`;
     - beim Öffnen Fokus aufs Eingabefeld; Escape schließt; danach Fokus
       zurück zum Pin;
     - `<label>` für Regler und Zahlenfeld.
  6. axe-Check:
     - `npm install -D @axe-core/playwright` (diese Abhängigkeit ist
       freigegeben).
     - Neue Spec `e2e/accessibility.spec.ts` für die Startseite und den
       geöffneten Analog-Dialog.
     - Sie schlägt fehl bei Verstößen gegen `button-name`, `label`,
       `document-title`, `html-has-lang`, `meta-viewport`,
       `aria-required-attr`, `aria-valid-attr-value` und
       `nested-interactive`. Alle übrigen Verstöße per `testInfo.attach`
       anhängen, ohne den Test scheitern zu lassen.
- **Tests:**
  - Komponententest:
    - Tab auf einen Pin, Enter: `onPinToggle` mit diesem Pin.
    - Enter auf Reset: `onReset`.
    - Escape schließt den Analog-Dialog.
  - E2E: einen Pin per Tastatur umschalten, in `e2e/pin-infos.spec.ts` oder
    einer neuen Spec.
- **E2E:** `e2e/pin-infos.spec.ts`, `e2e/board-display-scale.spec.ts`,
  `e2e/nano.spec.ts`, `e2e/mega.spec.ts`, `e2e/attiny85.spec.ts`, die neuen
  Specs; vor dem PR Profil E.
- **Changelog:** Fixed – board pins, analog inputs and reset can be used with
  the keyboard and screen readers.

#### QA-22 · Testtypen 1: mechanische Fehler

- **Befund ✓:**
  - `npx tsc -p tests/tsconfig.json --noEmit` meldet 501 Fehler in 86 Dateien:
    Client 251, Server 225, übrige 6.
  - `npm run check` prüft nur `tests/tsconfig.tutor.json`.
  - Mechanisch zu beheben sind 51× `jest.MockedFunction` (TS2694, eine
    Jest-Altlast), 22× die alte Signatur `vi.fn<A, R>()` (TS2558) und 16×
    Zugriff auf private Member (TS2341).
- **Schritte:**
  - `jest.MockedFunction<T>` ersetzen durch `MockedFunction<T>` mit
    `import type { MockedFunction } from "vitest"`.
  - `vi.fn<[A], R>()` ersetzen durch `vi.fn<(a: A) => R>()`.
  - Private Zugriffe als Klammerzugriff `instance["member"]` schreiben;
    TypeScript erlaubt das. Kein `as any`.
- **Fertig, wenn:**
  - `npx tsc -p tests/tsconfig.json --noEmit 2>&1 | grep -cE "TS(2694|2558|2341)"`
    liefert 0.
  - Die Gesamtzahl ist um etwa 89 gesunken.
  - Es gibt kein neues `any` und kein neues `@ts-*`.
- **Changelog:** Internal.

#### QA-23 · Testtypen 2: Server- und übrige Tests

- **Schritte:** Die Fehler in `tests/server`, `tests/shared`, `tests/utils`,
  `tests/integration` und `tests/core` beheben. Regeln:
  - An die aktuellen Schnittstellen angleichen, ohne die geprüfte Aussage zu
    ändern.
  - Teil-Mocks mit `satisfies Partial<T>` und einem gezielten `as T` mit
    Kommentar schreiben.
  - Unbekannte Properties (TS2353) entfernen, wenn der Code sie nicht mehr
    kennt. Prüft der Test dann nichts mehr, nach Fall (a) oder (b) begründen
    oder überspringen.
  - Für `scripts/test-budget-reporter.mjs` (TS7016) eine Typdeklaration neben
    das Skript legen.
- **Fertig, wenn:**
  `npx tsc -p tests/tsconfig.json --noEmit 2>&1 | grep -cE "^tests/(server|shared|utils|integration|core)/"`
  liefert 0.
- **Changelog:** Internal.

#### QA-24 · Testtypen 3: Client-Tests und Gate

- **Schritte:**
  1. Die Fehler in `tests/client` beheben, mit denselben Regeln wie QA-23.
  2. Im Skript `check` den Teil `tsc -p tests/tsconfig.tutor.json --noEmit`
     ersetzen durch
     `tsc -p tests/tsconfig.json --noEmit && tsc -p e2e/tsconfig.json --noEmit`.
  3. `tests/tsconfig.tutor.json` löschen; es ist jetzt vollständig abgedeckt.
     Verweise anpassen (`git grep -n tsconfig.tutor`).
- **Fertig, wenn:** `npm run check` ist grün und prüft `tests/` und `e2e/`.
- **Changelog:** Internal – tests and E2E specs are type-checked in
  `npm run check`.

#### QA-25 · Fehlergrenzen je Panel

- **Befund:**
  - ✓ Die einzige Fehlergrenze sitzt in `client/src/app.tsx:58`.
  - (R) Ohne eigene Grenze lazy geladen werden SettingsDialog,
    LibrariesDialog, CodeEditor, ArduinoBoard, DebugOutput, TutorStateHost und
    SerialPlotter.
  - (R) Es gibt keinen Handler für `vite:preloadError`.
  - Die Grenze bietet nur „Reload page“ und verwirft damit den Code der
    Lernenden.
- **Schritte:**
  1. `PanelErrorBoundary` mit dem Fallback „This panel stopped working.“ und
     „Retry“ (setzt den Zustand zurück); den Fehler über den Logger melden.
  2. Um die genannten Panels legen. Der Editor-Inhalt liegt außerhalb und
     bleibt erhalten.
  3. `vite:preloadError`: `event.preventDefault()` und ein Toast „A new version
     of UnoSim is available. Download your files, then reload the page.“ mit
     der Aktion „Reload“. Kein automatischer Reload.
- **Tests:**
  - Ein werfendes Kind zeigt den Fallback, die Geschwister bleiben; „Retry“
    rendert neu.
  - `window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }))`
    zeigt den Toast und ruft kein `location.reload` auf.
- **E2E:** `e2e/smoke-and-flow.spec.ts`, `e2e/tutor-mocked-lifecycle.spec.ts`.
  Das Sichern des Entwurfs im Browser ist eine Produktentscheidung (D-2).
- **Changelog:** Fixed – an error in one panel no longer replaces the whole
  app; a new deployment no longer forces a reload that discards code.

#### QA-26 · Compile: Abbruch, Watchdog, Speichergrenze

- **Befund (R):** Der Fallback-Teil ist in QA-09 behoben. Offen ist:
  - `server/routes/compiler.routes.ts:228-294` hat kein AbortSignal und kein
    `req.on("close")`.
  - Der Worker-Pool (`server/services/compilation-worker-pool.ts:178-188`,
    `:258-288`) hat keinen Laufzeit-Watchdog und kein `resourceLimits`.
  - Folge: Abgebrochene Anfragen belegen Worker, Sandbox und Slot bis etwa
    75 s. Ein hängender Worker blockiert seinen Slot unbegrenzt.
- **Schritte:**
  1. Bricht der Client ab (`req.on("close")` ohne beendete Antwort), die
     wartende Aufgabe aus der Warteschlange nehmen.
  2. Watchdog je laufender Aufgabe mit der Frist CLI-Timeout + Grace + 15 s.
     Danach `worker.terminate()`, einen neuen Worker starten und die Aufgabe
     mit einem Timeout-Fehler beenden.
  3. `new Worker(…, { resourceLimits: { maxOldGenerationSizeMb: 512 } })`.
  4. Nur wenn klein: eine laufende Aufgabe beim Client-Abbruch per Signal bis
     `docker rm -f` abbrechen.
- **Tests:** Pool-Tests mit Fake-Worker:
  - Ein hängender Worker wird nach der Frist beendet und die Aufgabe
    abgelehnt; ein neuer Worker bedient die nächste Aufgabe.
  - Eine abgebrochene wartende Aufgabe startet nie.
- **Changelog:** Fixed – a cancelled or hung compile frees its worker; compile
  workers have a memory limit.

#### QA-27 · Datenschutz für Betreiber, Meldeweg

- **Befund ✓:**
  - INSTALL_SERVER, SECURITY, USER_GUIDE und README erwähnen Datenschutz
    nicht.
  - Die UI sagt korrekt, dass der Sketch an KI:connect.nrw geht
    (`client/src/lib/tutor-strings.ts:147`).
  - Die SSOT verlangt das und überlässt die Freigabe dem Betreiber
    ([LearningQuestions §14](../ssot/ssot_function_definition_LearningQuestions.md)).
  - [SECURITY.md](SECURITY.md) ist ein Isolationsvertrag ohne Meldeweg.
- **Schritte:**
  1. [INSTALL_SERVER.md](INSTALL_SERVER.md), neuer Abschnitt „Datenschutz und
     Datenflüsse“. Darin:
     - welche Daten wohin gehen: Sketch und Tutor-Dialog über den Server an
       KI:connect.nrw; der Key nur pro Anfrage, nicht gespeichert;
     - keine Speicherung von Sketches oder Antworten;
     - was die Logs enthalten;
     - dass der Server externe Beispiele von GitHub lädt;
     - welche localStorage-Schlüssel der Browser hält;
     - Cookies.

     **Jede Aussage am Code belegen** und die Belege (`datei:zeile`) im
     PR-Text auflisten. Was sich nicht belegen lässt, nicht behaupten. Die
     Freigabe durch die Einrichtung bleibt Betreiberentscheidung.
  2. [USER_GUIDE.md](USER_GUIDE.md), Abschnitt „API-Key eintragen“: ein Satz,
     dass für Fragen, Rückmeldungen und Hilfen der aktuelle Sketch an
     KI:connect.nrw übertragen wird.
  3. SECURITY.md: ein Abschnitt „Reporting a vulnerability“ am Anfang. Gemeldet
     wird über GitHub Private Vulnerability Reporting
     (`https://github.com/MoDevIO/UnoSim/security/advisories/new`), nicht in
     öffentlichen Issues. Die Maintainer aktivieren die Funktion (H-2).
- **Changelog:** Added – operators find data flows and privacy notes in the
  server guide; security reports have a private channel.

#### QA-28 · CSP verschärfen

- **Befund ✓:**
  - `server/index.ts:63-66`: `script-src` enthält `'unsafe-inline'` und
    `'unsafe-eval'`, `connect-src` erlaubt `ws:` und `wss:` für jeden Host.
  - Das ist seit dem ersten Commit unverändert.
  - `client/index.html` enthält kein Inline-Script.
- **Schritte:**
  1. Außer im Development-Modus (Vite-HMR braucht Inline-Scripts)
     `script-src 'self' blob:`.
  2. `connect-src`: `'self'` plus `ws://<host>` und `wss://<host>` aus dem
     bereits geprüften Host-Header der Anfrage; Helmet erlaubt Funktionen als
     Direktivenwert.
  3. In `e2e/smoke-and-flow.spec.ts` per `page.addInitScript`
     `securitypolicyviolation`-Ereignisse sammeln und am Ende eine leere Liste
     erwarten.
  4. Braucht ein Feature (z. B. ein Monaco-Worker) eine Quelle doch: genau
     diese wieder zulassen, im Code kommentieren, welches Feature sie braucht,
     und es im PR begründen.
- **Prüfung:** Profil E (komplette E2E-Suite).
- **Changelog:** Security – a stricter Content Security Policy in production.

#### QA-29 · WebSocket-Verbindungen begrenzen

- **Befund (R):**
  - `verifyClient` (`server/routes/simulation.ws.ts:269-282`) prüft Identität
    und Origin, aber nicht die Anzahl der Verbindungen.
  - Der API-Limiter hängt nur an `/api/` (`server/index.ts:90`); der Upgrade
    läuft daran vorbei.
- **Schritte:**
  1. In `verifyClient` begrenzen: Verbindungen je Subjekt (Default 8), global
     (Default 1000) und die Verbindungsrate je Subjekt (Default 30 pro Minute).
     Abgelehnt wird mit HTTP 429 (`callback(false, 429, …)`).
  2. Neue Variablen `WS_MAX_CONNECTIONS_PER_SUBJECT`, `WS_MAX_CONNECTIONS` und
     `WS_CONNECT_RATE_PER_MINUTE` in `server/config.ts`, mit Bereichsprüfung;
     Doku in INSTALL_SERVER.md.
- **Tests:** WebSocket-Test in `serializedHttpUnitTests`:
  - Die Verbindung N+1 desselben Subjekts bekommt 429.
  - Ein anderes Subjekt kommt durch.
  - Nach dem Schließen ist der Platz wieder frei.
- **Changelog:** Security – the number and rate of WebSocket connections per
  user is limited (new variables).

#### QA-30 · Konfigurationsreferenz mit Prüftest

- **Befund ✓:** `server/config.ts` liest rund 89 Namen. Etwa 30 echte
  Stellschrauben fehlen in der Betreiberdoku, u. a.:
  - alle `COMPILE_RATE_LIMIT_*` und `SIMULATION_START_RATE_LIMIT_*`, dazu
    `TUTOR_RATE_LIMIT_BLOCK_DURATION_MS`;
  - `BUILD_CACHE_DIR`, `BUILD_CACHE_MAX_BYTES`, `SANDBOX_POOL_IDLE_TIMEOUT_MS`;
  - `TUTOR_SESSION_MAX_SESSIONS`, `TUTOR_SESSION_MAX_PINNED_CONTENT_BYTES`;
  - 14 Grenzwerte `UNOSIM_EXAMPLES_*`.
- **Schritte:**
  1. Ein Test `tests/scripts/config-docs.test.mjs` (`node:test`):
     - liest `server/config.ts` und `server/runtime-settings.ts`;
     - sammelt die Namen aus `env…("NAME"` und `process.env.NAME`;
     - zieht `removedRuntimeVariables`, `obsoleteTutorCurriculumVariables` und
       eine kommentierte Liste reiner Testschalter ab;
     - prüft, dass jeder übrige Name in INSTALL_SERVER.md steht.

     Den Test in das Skript `test:docs` aufnehmen.
  2. Die fehlenden Variablen in INSTALL_SERVER.md dokumentieren, gruppiert, mit
     Default und Bereich aus `server/config.ts`.
- **Fertig, wenn:** Der Test schlägt vor Schritt 2 fehl und danach nicht mehr.
  Profil D ist grün.
- **Changelog:** Added – the server guide lists every configuration variable;
  a test keeps it complete.

#### QA-31 · Pin-Polling nur bei Änderung

- **Befund (R):**
  - `client/src/hooks/use-pin-polling-engine.ts:453-458` läuft mit
    `setInterval(pollOnce, 10)`, auch im Leerlauf.
  - Es gibt keinen Dirty-Check (`:438-449`).
  - Je Pin wird mehrfach `pinStates.find` aufgerufen, dazu `querySelector` in
    jedem Tick.
  - `getBBox`/`getComputedStyle` wechseln sich mit `setAttribute` ab
    (Layout-Thrashing).
  - `arduino-board.tsx:370-393` pollt alle 200 ms einen Wert und verwirft ihn.
- **Schritte:**
  1. Das Polling an den rAF-Flush des Pin-Stores koppeln: nur bei Änderungen
     und nur während eines Laufs.
  2. Nur geänderte Pins schreiben. `Map` statt `find`. DOM-Elemente je Pin
     cachen und bei einem neuen SVG verwerfen.
  3. Maße und Design-Tokens cachen und nur bei `uiFontScaleChange` neu lesen.
  4. Den 200-ms-Poll löschen.
- **Tests:**
  - Ohne Zustandsänderung gibt es über 100 Frames kein `setAttribute`.
  - Eine Änderung schreibt genau die Attribute dieses Pins.
- **E2E:** `e2e/pin-infos.spec.ts`, `e2e/visual-full-context.spec.ts`, die
  Board-Specs.
- **Changelog:** Changed – lower CPU load while a sketch runs.

#### QA-32 · Serial-Pfad inkrementell

- **Befund (R):**
  - `client/src/hooks/use-serial-io.ts:31-39` teilt bei jeder Änderung den
    ganzen Text.
  - `client/src/components/features/serial-monitor.tsx:261-277` und `:305-331`
    verarbeiten alle Zeilen.
  - Der Plotter parst bis zu 5.000 Zeilen für 200 Punkte.
  - `client/src/hooks/use-websocket-handler.ts:221-247` kopiert je Nachricht bis
    zu 5.000 Zeilen.
  - Die Bedingung `typeof process` in `serial-monitor.tsx:38` ist im Bundle
    immer falsch.
- **Schritte:**
  1. Ein Zeilenmodell, das nur anhängt: neue Zeichen an die letzte Zeile, neue
     Zeilen ans Ende, Kappung vorne.
  2. Glocken- und ANSI-Verarbeitung nur für neue Teile; der Plotter liest nur
     neue Zeilen.
  3. Das Flag über `import.meta.env.MODE`.
- **Tests:**
  - Die bestehenden Serial-Tests bleiben grün.
  - Neu: 40.000 Zeichen Puffer plus 1 Zeichen ergibt dasselbe Ergebnis wie
    vorher, ohne den ganzen Puffer zu teilen (Spy oder Zähler).
- **E2E:** `e2e/smoke-and-flow.spec.ts`, `e2e/browser-emulation.spec.ts`.
- **Changelog:** Changed – long serial output no longer slows the page down.

#### QA-33 · Schichtregeln und Zyklen

- **Befund ✓:** Mit Probe-Regeln meldet dependency-cruiser:
  - 23 Zyklen über 15 Module, u. a. `execution-manager` ↔ Phasen,
    `arduino-board`, `use-tutor` und die Tutor-Evaluation;
  - 1× `shared` → `server` (in QA-16 behoben);
  - 4× `lib` → `hooks`/`components`;
  - 12× `hooks` → `components`.
- **Schritte:** Diese Regeln in
  [.dependency-cruiser.cjs](../.dependency-cruiser.cjs) unter `forbidden`
  ergänzen:

  ```js
  { name: "no-circular", severity: "error",
    from: { path: "^(client/src|server|shared|packages/avr-emulator/src)/" }, to: { circular: true } },
  { name: "shared-not-to-app", severity: "error", from: { path: "^shared/" }, to: { path: "^(server|client)/" } },
  { name: "client-lib-down", severity: "error",
    from: { path: "^client/src/lib/" }, to: { path: "^client/src/(hooks|components)/" } },
  { name: "client-hooks-down", severity: "error",
    from: { path: "^client/src/hooks/" }, to: { path: "^client/src/components/" } },
  ```

  Die Verstöße beheben, indem Typen und Konstanten verschoben werden (z. B.
  nach `client/src/types/`, `shared/` oder in eigene `*-types.ts`-Dateien),
  nicht durch Ausnahmen.
- **Fertig, wenn:** `npm run check:reachability` meldet mit den neuen Regeln 0
  Verstöße.
- **Changelog:** Internal.

#### QA-34 · Einstellungen als typisierter Store

- **Befund:**
  - ✓ `settings-dialog.tsx` und `use-simulator-keyboard-shortcuts.ts` erzeugen
    `CustomEvent("debugModeChange")`. Fünf Stellen hören auf `document`, der
    Store `client/src/hooks/use-debug-mode-store.ts:53` dagegen auf
    `globalThis`.
  - (R) Der Debug-Modus wird viermal als Zustand gehalten.
  - ✓ Etwa 40 einzelne localStorage-try/catch stehen in 14 Dateien.
- **Schritte:**
  1. Modul `client/src/lib/settings-store.ts` nach dem Muster von
     `client/src/lib/tutor-language.ts`: `useSyncExternalStore`,
     `storage`-Ereignis, Speicher-Fallback.
  2. Typisierte Schlüssel: Debug-Modus, Pin-Monitor, Layout,
     Schriftskalierung, Boardfarbe, Zeilenende und weitere.
  3. Alle Leser und Schreiber umstellen. Die `CustomEvent`s für Einstellungen
     und die doppelten Zustände entfernen.
- **Fertig, wenn:**
  - `git grep -n "localStorage\." -- client/src` trifft nur noch
    `settings-store.ts`, `safe-storage.ts` und `tutor-language.ts`.
  - Kein `new CustomEvent(` mehr für Einstellungen.
  - Store-Tests decken Default, Schreiben, Sync über `storage` und den
    Fallback bei werfendem Storage ab.
- **E2E:** `e2e/menubar-interaction.spec.ts`, die Board- und
  Einstellungs-Specs.
- **Changelog:** Fixed – settings changed in one place reach every part of the
  page.

#### QA-35 · Kompatibilitätspfade entfernen

- **Befund (R):**
  - `LastCompiledCodeStore` (`server/routes.ts:107-113`,
    `server/routes/simulation.ws.ts:636-644`) hält bis zu 1.000 Einträge à
    128 KiB. Es gibt ihn, weil der Client den Code teils weglässt
    (`client/src/lib/runtime/host-mock-runtime.ts:57-61`).
  - Legacy-Felder in `server/routes/status.routes.ts:87-103` und `:156-169`.
  - `compileTimedOut` wird nie gesetzt
    (`server/services/sandbox/execution-manager.ts:493`, `:635`).
  - Alle Instanzen werden gemeinsam aktualisiert; Altversionen gibt es nicht.
- **Schritte:**
  1. Der Client sendet den Code immer mit; den Store entfernen.
  2. Die Legacy-Felder entfernen, nachdem `git grep` zeigt, dass Client und
     Tests sie nicht lesen.
  3. `compileTimedOut` setzen oder entfernen.
- **Prüfung:** E2E mit Host-Mock (`npx playwright test --project=server-runs`).
- **Changelog:** Internal (bis zu 128 MB weniger Heap).

#### QA-36 · Ein Fehlerformat für die API

- **Befund (R):** Die API kennt vier Formate:
  - `{error:"…"}`
  - `{error:{code,message,retryAfter}}`
  - `{schemaVersion:1,error:{…retryAfterSeconds}}`
  - `{message}`

  `shared/operation-errors.ts` kennt fünf Codes.
- **Schritte:**
  1. `shared/api-error.ts` mit dem Schema
     `{ error: { code, message, retryAfterSeconds? } }` und einem Code-Register.
  2. Alle Routen und der Fehler-Handler nutzen eine Hilfsfunktion. Der Client
     parst über eine Funktion. `Retry-After` geht auch als Header.
- **Tests:** Route-Tests auf das neue Format umstellen (Fall b); ein Test für
  den Client-Parser.
- **Changelog:** Changed – all API errors use one format.

#### QA-37 · E2E-Smoke in Firefox und WebKit

- **Schritte:**
  1. [playwright.config.ts](../playwright.config.ts): Projekte `firefox-smoke`
     und `webkit-smoke` nur für `e2e/smoke-and-flow.spec.ts`.
  2. CI-Job E2E: `npx playwright install chromium firefox webkit` und für
     WebKit `npx playwright install-deps webkit`.
- **Fertig, wenn:** Beide Projekte sind lokal (macOS) und in der CI grün.
- **Changelog:** Internal.

#### QA-38 · Client-Logging, Testhaken, Monaco-Suppressor

- **Befund:**
  - ✓ Etwa 30 `console.*` im Client neben dem Logger.
  - (R) Test- und Debug-Globals sind auch in Produktion vorhanden:
    `__SIM_DEBUG__`, `__wsManager`, `setEditorContent`, `__MONACO_EDITOR__`,
    `__TEST_RUN_ID__`.
  - ✓ Der Monaco-Error-Suppressor (`client/src/lib/monaco-error-suppressor.ts:156-183`)
    serialisiert jede DOM-Einfügung und entfernt jedes Element, dessen Text
    „offsetNode“ enthält.
  - (R) Tote Pfade: `client/src/hooks/use-websocket-handler.ts:450-458` und
    `:532-543`; `handleCompileAndStart: () => {}` in
    `use-arduino-simulator-page.tsx:390`; die Prop `batchStats` in
    `sim-cockpit.tsx`.
- **Schritte:**
  1. `console.*` durch den Logger ersetzen.
  2. Globals: per `git grep` in `e2e/` prüfen, welche die E2E-Suite gegen den
     Produktions-Build nutzt. Diese bleiben hinter einem Test-Schalter (E2E
     setzt `__PLAYWRIGHT_TEST__` vor dem Laden). Alle anderen kommen hinter
     `import.meta.env.DEV`.
  3. Im Suppressor den MutationObserver und den console-Patch löschen, den
     `onUnexpectedError`-Filter behalten.
  4. Den toten Code löschen.
- **Prüfung:** Profil E.
- **Changelog:** Internal.

#### QA-39 · Build-Skript ohne Duplikate

- **Befund ✓:** `build:server`, `build:worker` und `build:tutor-uml-runtime`
  wiederholen esbuild-Flags und Aliase. Ein fehlender Alias ließ schon PR #282
  im Produktionscontainer scheitern.
- **Schritte:**
  1. `scripts/build-bundles.mjs` über die esbuild-API anlegen: gemeinsame
     Optionen, das Ziel `server|worker|tutor-uml-runtime` als Argument.
  2. Die npm-Skripte rufen das Skript auf.
  3. Den Entry in [knip.json](../knip.json) ergänzen.
- **Fertig, wenn:**
  - `dist/index.js`, `dist/workers/compile-worker.js` und
    `dist/tutor-uml-runtime-check.js` sind vorher und nachher byte-gleich
    (`shasum`); sonst erklärt der PR die Unterschiede.
  - Der Smoke-Start (Profil S) klappt.
  - Der CI-Job Deployment ist grün.
- **Changelog:** Internal.

#### QA-40 · Sandbox- und Host-Mock-Kleinbefunde

Je Punkt ein Commit. Befunde (R):

1. **Baudrate:** `server/services/sandbox/execution-manager.ts:371` liest sie
   per Regex aus dem Rohcode. Das trifft auch Kommentare, und
   `Serial.begin(BAUD)` oder `115200UL` fallen still auf 9600 zurück. Den Wert
   stattdessen aus `shared/parsers/serial-configuration-parser.ts` nehmen.
2. **Temp-Sweep:** Er räumt nur nach Suffix auf
   (`server/services/temp-artifact-sweep.ts:32-41`), mit synchronen
   FS-Aufrufen (`server/services/sandbox/filesystem-helper.ts:75-76`). Auf
   Alter umstellen und asynchron machen.
3. **Prozess-Allowlist:**
   - Die Prüfung auf Metazeichen (`server/services/process-executor.ts:147-161`)
     ist bei `shell:false` wirkungslos; `echo` ist frei erlaubt (`:94-96`).
   - Stattdessen eine feste Flag-Liste je Docker-Unterbefehl.
   - Die toten Flags `noNetwork`, `readOnlyFs`, `dropCapabilities` und
     `maxCpuPercent` (`execution-manager.ts:48-54`) löschen.
4. **Kommentar:** Der Kommentar zu `maxExecutionTimeSec`
   (`server/config.ts:616`) beschreibt das Verhalten falsch. Der Wert ist ein
   Start-Timeout (`server/services/sandbox/docker-manager.ts:147`).

- **Changelog:** Fixed – the host mock reads the baud rate like the compiler
  does.

#### QA-41 · Tutor: Modellliste cachen, Gesamtfrist

- **Befund (R):** `server/services/tutor/tutor-service.ts:1551-1558` ruft
  `listModels` auch für explizit gewählte Modelle auf. Bei „Automatisch“ kommt
  ein zweiter Aufruf in `server/services/tutor/kiconnect-provider.ts:334-340`
  dazu. Jede Rundreise hat einen eigenen Timeout.
- **Schritte:**
  1. Die Modellliste je Credential-Hash cachen (SHA-256 des Keys, nie der Key
     selbst), mit einer TTL von 60 s im Speicher.
  2. Eine Frist für die ganze Anfrage:
     `AbortSignal.timeout(config.tutor.timeoutMs)`.
  3. Ein explizit gewähltes Modell ohne `listModels`, solange der Provider es
     nicht ablehnt.
- **Tests:** Ein Fake-Provider zählt die Aufrufe:
  - Zwei Fragen in 60 s rufen `listModels` einmal auf.
  - Ein explizites Modell ruft es nie auf.
  - Die Gesamtfrist greift.

  Dazu `npm run test:tutor-quality`.
- **Changelog:** Changed – Tutor answers need fewer provider round trips.

#### QA-42 · WebSocket-Puffer

- **Befund (R):**
  - **Server:** `server/routes/simulation/ws-output-buffer.ts:9-16` prüft
    `bufferedAmount` nie.
  - **Client:** `client/src/lib/websocket-manager.ts:228-250` meldet `true`
    und verwirft beim Flush ohne offene Verbindung still (`:281-285`,
    `:464-470`).
- **Schritte:**
  1. Server: Ab einem Schwellwert (z. B. 1 MiB) Pin-Batches zusammenfassen und
     Serial-Ausgabe mit einem Marker verwerfen.
  2. Client: `false` liefern; die Aufrufer (Stop, Serial) zeigen einen Fehler
     oder wiederholen.
- **E2E:** `e2e/connection-loss.spec.ts`.
- **Changelog:** Fixed – commands sent just before a connection loss are no
  longer reported as sent.

#### QA-43 · Ablage: Offline-Tooling, UML-Beispiele

- **Befund ✓:**
  - `server/services/tutor/evaluation/` (13 Dateien, 4.441 Zeilen) ist
    Offline-Tooling im Laufzeitbaum (`OFFLINE_TOOLING` in
    [.dependency-cruiser.cjs](../.dependency-cruiser.cjs)).
  - Das Produktivimage kopiert `docs/examples/tutor-uml/*.puml` für den
    UML-Laufzeitcheck.
- **Schritte:**
  1. `git mv server/services/tutor/evaluation tools/tutor-evaluation`. Dazu
     anpassen: Importe in `scripts/` und `tests/`, `OFFLINE_TOOLING`,
     [knip.json](../knip.json), tsconfig-Includes, `sonar.sources` und die
     Coverage-Includes in vitest.config.ts.
  2. Die `.puml`-Dateien nach `server/assets/tutor-uml/` verschieben.
     Anpassen: [Dockerfile](../Dockerfile),
     `scripts/check-tutor-uml-runtime.ts` und die Tests.
- **Changelog:** Internal.

#### QA-44 · Kapazitätsdoku auf den Stand bringen

- **Befund ✓:**
  - [CAPACITY_MODEL.md](CAPACITY_MODEL.md) (23.10.) und die übrigen
    Kapazitätsdokumente (24.10.) stammen von vor M3.
  - CAPACITY_MODEL nennt „host-mock/sandbox“ 61×, „browser“ 7×.
  - Im Pilot ist die Browser-Emulation Standard; der Server trägt dann vor
    allem Compile-Last.
- **Schritte:**
  1. Aussagen, die für den Browser-Standard nicht mehr gelten, mit Beleg aus
     Code oder Compose korrigieren.
  2. Einen kurzen Abschnitt „Kapazität mit Browser-Emulation“ an den Anfang:
     Compile-Last, Worker, Sandbox-Starts.
  3. `docs/CAPACITY_TEST_RESULTS.md` in CAPACITY_MODEL einbetten, wenn danach
     weniger als 50 Zeilen übrig bleiben.
- **Changelog:** Internal.

#### QA-45 · CONTRIBUTING und Vorlagen

- **Schritte:**
  1. `CONTRIBUTING.md` auf Englisch, wie das README. Inhalt:
     - Setup (Verweis aufs README);
     - Regeln für Branches und Commits;
     - Hooks und Gates, ohne Bypass;
     - Tests je Art der Änderung (sinngemäß wie 5.4);
     - die Sprache der UI.
  2. `.github/pull_request_template.md` mit Zusammenfassung, Tests und
     Changelog-Vorschlag.
  3. `.github/ISSUE_TEMPLATE/bug_report.md` und `feature_request.md`.
- **Changelog:** Internal.

#### QA-46 · Abschluss: Status, CHANGELOG, OPEN_POINTS

- **Schritte:**
  1. Den Status jeder Aufgabe aus GitHub in die Tabelle 6.0 eintragen:
     `gh pr list --state all --search "QA- in:title" --limit 100 --json number,title,state,url`.
     Eintragen: die PR-Nummer, `merged`, `offen`, `übersprungen` (mit Grund)
     oder `nicht nötig`.
  2. CHANGELOG: oben `## Unreleased` anlegen, falls er fehlt. Die
     Changelog-Vorschläge aller **gemergten** QA-PRs nach Kategorien
     eintragen, im Stil der vorhandenen Einträge.
  3. [OPEN_POINTS.md](OPEN_POINTS.md): die Zeile `QA-2026-12` auf den
     verbleibenden Rest kürzen oder entfernen, wenn alles erledigt ist.
- **Changelog:** keiner.

---

## 7. Entscheidungen (nicht autonom)

Der Maintainer trägt die Entscheidung unter „Entschieden:“ ein. Erst dann
setzt eine Session die zugehörige Aufgabe um.

**D-1 · Sprachregel für die Dokumentation.**
- **Lage:** Keine Regel. Die ADRs sind 9× Englisch, ADR 0005 ist gemischt; die
  SSOTs 14× Deutsch und 3× Englisch; die Kapazitätsdoku 4× Englisch und 1×
  Deutsch; TESTING_STANDARDS wechselt abschnittsweise.
- **Empfehlung:** Jede Datei einsprachig. Deutsch für alles unter `docs/` und
  `ssot/` außer den ADRs. Englisch für README, CHANGELOG, CONTRIBUTING, ADRs,
  Paket-README, Code und Commits. Gemischte Dateien sofort angleichen (ADR
  0005, TESTING_STANDARDS), den Rest bei der nächsten inhaltlichen Änderung.
- **Entschieden:** (2026-12-12) Die SSOTs in `ssot/` sind Deutsch, alles andere
  ist Englisch (Abweichung von der Empfehlung: auch `docs/` ist Englisch).
  Ausgenommen sind `docs/proposals/`, `evals/`, `docs/PROJEKTBERICHT*.md`
  (wird später gelöscht) und dieses Arbeitsdokument. Umsetzung: die gelesenen
  Dokumente in `docs/` (Installation, Benutzerhandbuch, Architektur,
  Release-Runbook, OPEN_POINTS, README, Tutor-Format und -Matrix, ADR 0005)
  ins Englische, die drei englischen SSOTs (CourseContent,
  TutorQualityEvaluation, TutorQualityGates) ins Deutsche; alle übrigen
  Dateien folgen der Regel bei der nächsten inhaltlichen Änderung.

**D-2 · Entwurf des Sketches im Browser sichern.**
- **Lage:** Nach einem Absturz oder einer neuen Version ist der Code weg
  (QA-25 mildert das). Ein Autosave im localStorage schützt, aber auf
  geteilten Schulrechnern sähe die nächste Person den Code.
- **Optionen:**
  - kein Autosave (wie heute);
  - `sessionStorage` (überlebt den Reload, nicht das Schließen des Tabs);
  - `localStorage` mit sichtbarem „Verwerfen“.
- **Empfehlung:** `sessionStorage`.
- **Entschieden:** (2026-12-12) `sessionStorage`, wie empfohlen. Umsetzung ist
  noch nicht beauftragt: Entwurf des Sketches (Dateien, Board) beim Ändern
  sichern, beim Start wiederherstellen mit Hinweis und „Verwerfen“; den
  Datenfluss in der Datenschutz-Doku (INSTALL_SERVER) nennen.

**D-3 · Dateinamen-Konvention im Client.**
- **Lage:** Die Doku verlangt camelCase für Hooks, die Mehrheit ist
  kebab-case.
- **Empfehlung:** Dateien kebab-case (160 von 181 Dateien), Bezeichner
  camelCase. Daraus wird QA-20.
- **Entschieden:** (2026-12-12) Dateien kebab-case, Bezeichner camelCase bzw.
  PascalCase, wie empfohlen. QA-20 ist damit freigegeben.

**D-4 · Produktname in der UI.**
- **Lage:** Der Header zeigt „Arduino UNO Simulator“
  (`client/src/components/features/app-header.tsx:836`), obwohl Nano, Mega und
  ATtiny85 unterstützt werden und das Produkt UnoSim heißt. „Arduino“ ist eine
  Marke; die Nutzung im Produktnamen markenrechtlich prüfen.
- **Empfehlung:** „UnoSim“ im Header und im Seitentitel.
- **Entschieden:** (2026-12-12) „UnoSim“ im Header und im Seitentitel, wie
  empfohlen. Umsetzung noch nicht beauftragt (zwei Strings, dazu Tests und
  E2E-Specs, die den Header-Text prüfen). Die markenrechtliche Prüfung von
  „Arduino“ als Plattformbezeichnung in Doku und Meldungen bleibt offen.

**D-5 · Last- und Skalierungstests regelmäßig ausführen.**
- **Lage:** Das Projekt `load` (5 Dateien) und `playwright.scalability.config.ts`
  laufen in keinem automatischen Gate.
- **Optionen:** ein geplanter CI-Lauf (`schedule`), oder nur vor Releases laut
  [RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md) (wie heute).
- **Empfehlung:** wöchentlich geplant.
- **Entschieden:** (2026-12-12) Zunächst wöchentlich; die Frequenz muss
  einstellbar sein, später ist vielleicht monatlich besser. Umsetzung (noch
  nicht beauftragt): ein Workflow mit `schedule` (wöchentlich) und
  `workflow_dispatch`. Der Cron-Ausdruck kann keine Variable lesen; deshalb
  bestimmt eine Repository-Variable (z. B. `LOAD_TESTS_EVERY_N_WEEKS`, Standard
  1), in jeder wievielten Kalenderwoche der Lauf wirklich startet. Keine
  harten Messwert-Schwellen (die Runner-Hardware schwankt); der Lauf wird rot,
  wenn ein Test nicht mehr läuft.

**D-6 · Major-Updates.**
- **Kandidaten:** React 19, Express 5, Vitest 5, TypeScript 7, recharts 3,
  lucide-react 1.x, react-resizable-panels 4, jsdom 31,
  eslint-plugin-unicorn 80, esbuild 0.28, @types/react 19.
- **Empfehlung:** nach dem Pilot (`P7.3-PILOT`), je Update ein Branch, in der
  Reihenfolge Vitest → TypeScript → Express → React.
- **Entschieden:** (2026-12-12) Alle Kandidaten, je Update ein Branch und PR mit
  vollem Gate-Lauf, und zwar jetzt statt nach dem Pilot: Es laufen keine
  produktiven Instanzen, nur Testinstanzen. Reihenfolge: Vitest → TypeScript →
  Express → React (mit `@types/react`), dann recharts, lucide-react,
  react-resizable-panels, jsdom, eslint-plugin-unicorn, esbuild. Umsetzung noch
  nicht beauftragt.

**D-7 · Tag `v2.0.0-beta.1`.**
- **Lage:** Der CHANGELOG führt die Version (2026-10-24), ein Tag fehlt.
- **Optionen:** den Tag auf den Release-Commit nachtragen, oder im CHANGELOG
  vermerken, dass beta.1 nur auf dem Integrationsbranch existierte.
- **Entschieden:** (2026-12-12) Im CHANGELOG vermerkt (Eintrag `v2.0.0-beta.1`),
  kein Tag: beta.1 wurde nie veröffentlicht.

## 8. Aufgaben für Menschen

- **H-1 · PRs prüfen und mergen**, möglichst in der Reihenfolge der Tabelle.
  Nach dem Merge von QA-11:
  - prüfen, dass der Job `deploy-coverage` läuft;
  - prüfen, dass `gh-pages` nur noch einen Commit hat
    (`git fetch origin gh-pages && git rev-list --count origin/gh-pages`
    liefert 1).

  Ab dann ist jeder neue Klon etwa 150 MB kleiner.
- **H-2 · GitHub Private Vulnerability Reporting aktivieren** (Settings → Code
  security; braucht MoDevIO).
- **H-3 · Repository-Metadaten** (MoDevIO):
  - Die Beschreibung („A browser-based simulator for Arduino Uno“) um die
    weiteren Boards ergänzen.
  - Topics und Homepage setzen.
  - Das Wiki abschalten, falls es ungenutzt ist.
- **H-4 · Lokale Altlasten auf dem Entwicklungsrechner** (ignoriert, nicht im
  Repository, zusammen ~40 MB):
  - `tutor_reviews/` enthält Antworten von Lernenden; aus Datenschutzgründen
    löschen, sobald es nicht mehr gebraucht wird.
  - Außerdem `local-temp/`, `temp/`, `graph*.svg`, `run-tests_output.log` und
    `.superpowers/`.
- **H-5:** Die HUMAN-Punkte in [OPEN_POINTS.md](OPEN_POINTS.md)
  (`P7.3-PILOT`, `HW-RECORD`) bleiben dort.

## 9. Bewusst keine Aufgabe

- **Seiten-Hook `useArduinoSimulatorPage` (926 Zeilen, ~100 Felder) und
  `tutor-service.ts` (1.689 Zeilen, 12 Positionsparameter):** Umbau nur
  zusammen mit fachlicher Arbeit (wie `REFACTOR-BIG`). QA-31, QA-32 und QA-34
  entschärfen vorher die heißen Pfade.
- **Tutor-Prompts je Sprache aus dem Service lösen:** gehört zu
  `TUTOR-PLUGIN`/`TUTOR-PROVIDER`.
- **SSOT LearningQuestions (2.459 Zeilen) aufteilen:** bei der nächsten
  inhaltlichen Änderung.
- **Wurzelordner `public/` umbenennen:** viel Churn (Dockerfile, Build,
  Provider, Doku), wenig Nutzen.
- **`HOSTMOCK-REMOVAL`:** bleibt in OPEN_POINTS. Der Abbau würde QA-35, QA-40
  und Teile von QA-42 miterledigen; ein Argument, ihn nach dem Pilot früher
  anzugehen.
- **Doppelte Unit-Läufe in der CI** (Shards und Coverage): bewusst so
  (Clean-Room-Nachweis gegenüber Coverage). Zusammenlegen spart Minuten,
  kostet aber Klarheit.
