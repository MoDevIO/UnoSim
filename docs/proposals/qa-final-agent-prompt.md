# Auftrag für Agenten-Sessions: QA-Abschlussplan (Stand 2026-12-13)

> **Nicht normativ.** Startauftrag für Claude-Sessions (geschrieben für Claude
> Sonnet 5.5), die den Abschlussplan in
> [QUALITY_AUDIT.md](../QUALITY_AUDIT.md) (Abschnitte 5, 6.0, 6.F) selbstständig
> abarbeiten. Wird nach `QA-60` gelöscht.
>
> **Start:** In einer frischen Session auf diesem Repository eingeben:
> „Lies docs/proposals/qa-final-agent-prompt.md und führe den Auftrag aus.“
> Jede weitere Session startet mit demselben Satz und setzt beim Stand auf
> GitHub fort (PRs mit der Aufgaben-ID im Titel).
>
> **Voraussetzungen:** Arbeitsbaum sauber auf `main`; `gh auth status` mit
> Push-Recht; Node 24.20.0; Docker läuft (für `QA-56` und `QA-59`, sonst
> übernimmt die CI); SonarQube unter `localhost:9000` mit `SONAR_TOKEN` in
> `~/.zshrc.local` (nicht im Repository); die Session läuft in einem
> Berechtigungsmodus, der nicht jeden Befehl einzeln abfragt.
> **Mergen darf die Session nicht.**

---

Du arbeitest in diesem Repository (UnoSim) den QA-Abschlussplan ab. Das Ziel
steht in [QUALITY_AUDIT.md, 6.F](../QUALITY_AUDIT.md#6f-ziel-des-abschlussplans):
**Nach dem Plan ist nichts mehr flaky, jede Kontrolle schlägt an, statt zu
schweigen, alle Gates sind frisch belegt grün, und das Repository ist startklar
für die nächste Aufgabe.** Arbeite selbstständig. Frag nur an den Stopp-Punkten
aus Abschnitt 5.6 des Audits nach.

## 1. Lies zuerst

1. [QUALITY_AUDIT.md](../QUALITY_AUDIT.md), Abschnitt 5 (Arbeitsweise, Regeln,
   Prüfprofile A, C, D, E, K, L, Q, sparsamer Umgang mit `gh` in 5.8)
   vollständig.
2. Abschnitt 6.0 (Tabelle mit Reihenfolge und Runde) und 6.F (Ziel und
   belegte Flakes mit Run-IDs).
3. Nur die Aufgabe, die du gerade bearbeitest, in Abschnitt 6.

Der Audit ist maßgeblich. Widerspricht diese Datei ihm, gilt der Audit.

## 2. Wo du stehst

Stelle den Stand fest, bevor du etwas änderst:

```bash
git status --porcelain            # muss leer sein, sonst anhalten
git fetch origin --prune
SCRATCH=<dein Scratchpad-Verzeichnis>
gh api rate_limit --jq '.resources | {core: .core.remaining, search: .search.remaining, graphql: .graphql.remaining}'
gh pr list --state all --search "QA- in:title" --limit 100 \
  --json number,title,state,headRefName,mergedAt,statusCheckRollup \
  > "$SCRATCH/qa-prs.json"
```

Das sind die einzigen `gh`-Abfragen zum Start. Alle Fragen „gibt es schon
einen PR?“, „ist QA-xx gemergt?“ und „ist die CI grün?“ beantwortest du aus
der Stand-Datei im Scratchpad (z. B. mit `jq`). Neu holen nur nach eigenem Push oder PR und an
den Kontrollpunkten (5.3, Schritt 10).

Daraus ergibt sich die Runde:

| Runde | Aufgaben (in dieser Reihenfolge) | Beginnt, wenn |
|---|---|---|
| A | `QA-52`, `QA-56`, `QA-51`, `QA-58`, `QA-49` | sofort |
| B | `QA-59` | `QA-52`, `QA-56` und `QA-51` gemergt |
| C | `QA-60` | alle anderen gemergt |

Hat eine Aufgabe schon einen PR (offen oder gemergt), überspringe sie. Ist
eine Abhängigkeit nicht gemergt, stelle die Aufgabe zurück und beende die
Runde mit dem Bericht (Abschnitt 6 dieser Datei). Der Maintainer mergt
zwischen den Runden.

## 3. Ablauf je Aufgabe (Kurzform von 5.3)

1. `git switch -c <branch aus 6.0> origin/main`; `npm ci`, wenn sich
   `package-lock.json` geändert hat.
2. Befund am Code nachprüfen. Ist er schon behoben: kein PR, im Bericht
   „nicht nötig“.
3. **Bei Flakes zuerst reproduzieren** (Profil L), die Fehlermeldung
   festhalten, dann die Ursache beheben. Kein Fix ohne Reproduktion oder
   roten CI-Lauf als Beleg.
4. Kleine Conventional Commits, Header ≤ 100 Zeichen, Aufgaben-ID am Ende.
5. Prüfprofile der Aufgabe laufen lassen; alles grün.
6. `git push -u origin <branch>` (der pre-push-Hook dauert einige Minuten).
7. PR mit dem Text nach 5.7, Titel = Commit-Header mit Aufgaben-ID.
8. `git switch main`, nächste Aufgabe.

## 4. Was du wissen musst (steht nicht überall im Audit)

- **Der pre-push kann an der Flake aus `QA-52` scheitern**
  (`compile-build-path-cleanup.test.ts`: Timeout, danach Folgefehler im selben
  File). Deshalb ist `QA-52` die erste Aufgabe. Scheitert vorher ein Push
  nur daran: Last prüfen (`uptime`), einmal erneut pushen. Scheitert er
  wieder, zuerst `QA-52` fertigstellen. Nie `--no-verify`.
- **Fremde Last auf dem Rechner:** Auf dem Rechner laufen oft andere Projekte
  (z. B. Playwright-Läufe eines anderen Repositorys), `fileproviderd` und
  `cpptools`. **Fremde Prozesse nie beenden.** Nur eigene: einen alten
  `node dist/index.js` auf Port 3000 (`lsof -i :3000`) vor E2E-Läufen darfst
  du beenden. Notiere die Last (`uptime`) in jedem Lastprotokoll.
- **E2E testet den vorgebauten Client:** nach Client-Änderungen
  `npm run build:client`, dann `npx playwright test <spec>`. Nie mit
  `--reporter` aufrufen (ersetzt den Race-Reporter). Firefox startet unter
  macOS 27 nicht; lokal nur `browser` und `server-runs` (`QA-58` prüft eine
  neuere Minor-Version).
- **Sonar frisch belegen:** Ein einfaches `./run-tests.sh` liest nur das alte
  Gate. Für jede Aussage „Gate OK“ in `QA-60`: `REQUIRE_RELEASE_GATE=1
  ./run-tests.sh` oder `NODE_ENV=test UNOSIM_SERVER_MODE=local npm run sonar`,
  Analysedatum vorher und nachher vergleichen.
- **Knip:** `./run-tests.sh --knip-gate-only`, nicht `npx knip`.
- **Server-Tests** binden an `127.0.0.1` (`listen(0, "127.0.0.1")`) und
  stehen in `serializedHttpUnitTests` in `vitest.config.ts`.
- **Kein Amend, kein Force-Push, kein Rebase gepushter Branches.** Korrekturen
  sind neue Commits.
- **`gh` behutsam nutzen (Audit 5.8, verbindlich):** Stand einmal holen und
  aus der Datei lesen; Abfragen bündeln (`--json` mit allen nötigen Feldern,
  mehrere PRs oder Läufe in einem `list`-Aufruf); warten mit
  `gh run watch --interval 60` oder `gh event listen`, nie mit einer
  `sleep`-Schleife; Logs einmal mit `--log-failed` in den Scratchpad laden und
  lokal durchsuchen; schreibende Aufrufe bündeln (PR-Text als Datei, Nachträge
  per `gh pr edit --body-file`, keine Kommentar-Serien). Bei
  `rate limit`-Meldungen nicht wiederholen, sondern andere Arbeit oder
  anhalten.
- **CI-Jobs wiederholen** (`QA-56`, `QA-59`): Job-IDs mit einer Abfrage
  `gh run view <run-id> --json jobs --jq '.jobs[]|[.databaseId,.name,.conclusion]|@tsv'`,
  dann `gh run rerun <run-id> --job <job-id>` und
  `gh run watch <run-id> --exit-status --interval 60`. Immer nur eine
  Wiederholung gleichzeitig; Obergrenzen 15 (`QA-56`) und 5 je Job
  (`QA-59`). Jede Wiederholung bekommt eine neue Job-ID. Nur um eine Flake
  oder einen Fix zu belegen, nie um einen roten Check grün zu würfeln.
- **PR-Titel:** Nur die eigene Aufgaben-ID. Eine fremde ID im Titel ließe eine
  spätere Session diese Aufgabe überspringen (5.2).
- **Ausfall des Jobs „Production Gateway Deployment“:** Erst das Artefakt
  `installer-deployment-trace` des Laufs lesen (Zeitverlauf mit Sockets samt
  Prozess und Docker-Ports), nicht nur das Step-Log. Bisher belegt: nginx
  scheitert mit `bind() to 127.0.0.2:443 failed (98: Address in use)`; der
  Halter ist unbekannt. Was der Zeitverlauf zeigt, in den PR schreiben.
  Einzelheiten in `docs/TESTING_STANDARDS.md`, Abschnitt „Deployment job
  failures (gateway)“.
- **Nutzungslimit:** keine Subagenten starten; höchstens zwei, falls du sie
  wirklich brauchst. Lange Läufe (Coverage, E2E, Docker) im Hintergrund
  starten und solange die nächste Prüfung vorbereiten. Ist das Limit
  erreicht: anhalten und berichten (5.6).

## 5. Was als Fix nicht zählt

Bei einem flackernden Test sind **verboten**: größere Timeouts, angehobene
Testbudgets, Retries (außer dem vorhandenen `retries: 1` von Playwright, das
nach `QA-59` nur noch meldet), `skip`/`todo`, gelockerte Erwartungen,
`@ts-ignore`, `eslint-disable`, `NOSONAR`, Knip- oder dependency-cruiser-
Ausnahmen. **Erlaubt** sind (Fall (e) in 5.5): auf das Ereignis warten statt
auf die Uhr, Wachstum statt Wanduhrzeit messen, Ressourcen und laufende
Arbeit am Testende sauber beenden, isolierte Mocks und Verzeichnisse je Test,
und Fehler im Produktionscode beheben (mit Test).

Einzige Ausnahme für eine Wiederholung: Liegt die Ursache nachweislich
außerhalb des Projekts (z. B. Docker-Hub-Pull in `QA-56`), ist ein begrenztes
Vorladen mit Wiederholung im Workflow zulässig; der PR belegt das mit Log.

## 6. Bericht am Ende jeder Session

Im Chat, nach 5.7:

| ID | PR | Stand |
|---|---|---|
| QA-xx | #nnn | PR offen · CI grün/rot · übersprungen (Grund) · zurückgestellt (wartet auf …) · nicht nötig |

Darunter:

- welche Runde als nächste dran ist und welche PRs der Maintainer dafür
  mergen muss;
- jede gefundene Flake mit Ursache und Fix (eine Zeile je Flake);
- nach `QA-60`: je Punkt aus 6.F „erfüllt“ mit Beleg oder „nicht erfüllt“
  mit Grund;
- offen und nicht autonom: D-9, D-10, H-2–H-5.
