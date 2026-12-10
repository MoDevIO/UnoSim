# Release-Runbook

Status: current  
Version: 1.1.0  
Datum: 2026-10-24  
Grundlage: aktuelle Repository-Gates, `TESTING_STANDARDS.md` und `INSTALL_SERVER.md`.

---

## Zweck

Dieses Runbook definiert das verbindliche Release-Gate für UnoSim. Es stellt sicher, dass jedes Release reproduzierbar, sicher und qualitätsgesichert ausgeliefert wird.

---

## Geltungsbereich

- **Pflichtgates:** Müssen vor jedem Release erfolgreich durchlaufen werden.
- **Opt-in-Gates:** Heavy-/Load-/Skalierungstests, die bei Bedarf oder vor Major-Releases ausgeführt werden.
- **Security-Audit:** Verbindlicher Bestandteil jedes Release-Prozesses.

---

## Voraussetzungen

### Umgebungsvariablen

| Variable | Zweck | Beispiel |
| --- | --- | --- |
| `SONAR_TOKEN` | SonarQube-Analyse | `sqp_...` |
| `DOCKER_HOST` | Docker-Host (optional) | `unix:///Users/to/.docker/run/docker.sock` |
| `DOCKER_SANDBOX_IMAGE` | Sandbox-Image (Host-Mock) | `unosim-sandbox:latest` |
| `COMPILE_SANDBOX_IMAGE` | Compile-Sandbox-Image | `unosim-compile-sandbox:latest` |
| `RUN_HEAVY_TESTS` | Heavy-Tests aktivieren | `1` oder `true` |
| `REQUIRE_RELEASE_GATE` | Release-Gates einschließlich Docker/E2E/Sonar erzwingen | `1` |

### Systemvoraussetzungen

- Node.js: `24.20.0` (oder gemäß `.nvmrc`)
- Docker: für einen vollständigen Release-Gate-Lauf erforderlich; beide
  Sandbox-Images aus dem Release-Stand (`npm run build:sandbox` baut sie)
- SonarQube: lokal (`http://localhost:9000`) oder remote

---

## Pflichtgates (vor jedem Release)

### 1. Typecheck

```bash
npm run check
```

**Erwartung:** Keine TypeScript-Fehler.  
**Abbruch bei:** Typecheck-Fehlern.

---

### 2. Unit-Tests

```bash
npm run test:unit
```

**Erwartung:** Alle Tests bestanden, keine Flakiness.  
**Abbruch bei:** Fehlgeschlagenen Tests oder Timeout-Überschreitungen.

---

### 3. Integrationstests

```bash
npm run test:integration
```

**Erwartung:** Toolchain-Integration funktioniert.  
**Abbruch bei:** Fehlgeschlagenen Integrationstests.

---

### 4. Docker-Tests

```bash
npm run test:docker
```

**Erwartung:** Sandbox-Isolation, Cleanup, Security-Contract, Vertrag der
Compile-Sandbox (`tests/integration/compile-sandbox-contract.test.ts`: kein
Netz, keine fremden Dateien, explizite Umgebung, Zeitlimit, REST-Compile des
Docker-Profils mit Artefakt). Im normalen
Entwicklerlauf kann dieser Gate bei fehlendem Docker übersprungen werden; im
Release-Gate ist Docker zwingend.
**Abbruch bei:** Fehlern oder Cleanup-Problemen im ausgeführten Gate.

---

### 4a. Deployment-Tests

```bash
npm run test:deployment            # Produktions-Image hinter Nginx, Pilot-Konfiguration der Browser-Emulation
npm run test:deployment:installer  # Compose und .env des Ubuntu/VBox-Installers (Linux)
```

**Erwartung:** Beide Läufe bauen Server-, Sandbox- und Compile-Sandbox-Image
aus dem Release-Stand (oder nutzen die Images der CI über
`DEPLOYMENT_PREBUILT_*_IMAGE`). Der Gateway-Lauf prüft unter anderem:
`/api/config` mit `browser` als Standard, einen Nano-Compile mit Artefakt aus
der Compile-Sandbox, Simulationen im Host-Mock, keinen zurückgelassenen
Sandbox- oder Compile-Container.
**Abbruch bei:** Fehlern; der Installer-Lauf braucht das Host-Netzwerk eines
Linux-Docker-Hosts (unter Docker Desktop erreicht das Nginx im Host-Netz den
Port nicht), er läuft in der CI.

---

### 5. E2E-Tests

```bash
npm run test:e2e
```

**Erwartung:** Smoke-Tests und relevante Flows bestanden.  
**Abbruch bei:** Kritischen E2E-Fehlern.

---

### 6. Produktionsbuild

```bash
npm run build
```

**Erwartung:** Build erfolgreich, Bundle-Budgets eingehalten.  
**Abbruch bei:** Build-Fehlern oder Budget-Überschreitungen.

---

### 7. SonarQube-Analyse

```bash
npm run sonar
```

**Erwartung:** Quality Gate für Projekt `unosim` ist grün. Mit
`REQUIRE_RELEASE_GATE=1` ist SonarQube einschließlich Quality-Gate-Abfrage
verbindlich; ohne diese Variable ist der lokale Sonar-Schritt abhängig von der
verfügbaren Sonar-Umgebung und nicht das vollständige Release-Gate.
**Abbruch bei:** Rotem Quality Gate oder nicht akzeptierten kritischen Issues
im Release-Gate.

---

### 8. Security-Audit

```bash
npm audit --omit=dev
```

**Erwartung:** Keine kritischen, nicht akzeptierten Security-Befunde.  
**Abbruch bei:** Kritischen Vulnerabilities ohne Akzeptanz/Workaround.

**Manuelle Prüfung:**

- Abhängigkeiten auf bekannte Sicherheitslücken prüfen (`npm audit`)
- Dockerfile.sandbox auf Security-Best-Practices prüfen
- Gateway-Konfiguration auf korrekte Secrets prüfen

---

### 9. Dokumentations-Check (falls Dokumentation geändert)

```bash
npm run check:docs
```

**Erwartung:** Alle Markdown-Links, `npm run`-Skripte, in Code-Spans genannten
Dateien (Pfad in Backticks), Überschriften-Anker und Zeilenlinks (`#L12-L20`)
existieren. Historische Dokumente (Archiv, Berichte, Pläne) und Namen erzeugter
Ausgaben sind in `scripts/docs-references.mjs` mit Begründung ausgenommen; eine
neue Ausnahme braucht dort eine Zeile mit Grund. Die Regeln selbst prüft
`npm run test:docs`.  
**Abbruch bei:** Dokumentationsfehlern.

---

## Opt-in-Gates (Heavy-/Load-/Skalierungstests)

### Load-Tests (3.4)

```bash
npm run test:load:50
npm run test:load:100
npm run test:load:200
```

**Zweck:** Kapazitätsaussagen validieren.  
**Empfohlen:** Vor Major-Releases oder bei Skalierungsänderungen.

---

### Heavy-Tests

```bash
RUN_HEAVY_TESTS=1 ./run-tests.sh
```

**Zweck:** Produktionsszenarien mit realer Docker-Last.  
**Empfohlen:** Vor Major-Releases oder bei Sandbox-Änderungen.

---

### Skalierungstests

```bash
CLIENT_COUNT=40 npx playwright test --config=playwright.scalability.config.ts
```

**Zweck:** Viele gleichzeitige Clients simulieren.  
**Empfohlen:** Bei WebSocket-/Frontend-Änderungen.

---

## Vollständige Pipeline

### Standard-Pipeline (Pflichtgates)

```bash
REQUIRE_RELEASE_GATE=1 ./run-tests.sh
```

**Enthält:**

1. Pre-Flight-Checks (Node, Docker, Cleanup)
2. Static Analysis (`npm run check`)
3. Dead-Code Check (knip, nicht-blockierend)
4. Unit-Tests (`npm run test:unit`)
5. Integrationstests (`npm run test:integration`)
6. Docker-Tests (`npm run test:docker`)
7. E2E-Tests (`npm run test:e2e`)
8. Build (`npm run build`)
9. Bundle-Budget-Check
10. Security-Audit und SonarQube-Quality-Gate
11. Zusammenfassung

---

### Vollständige Pipeline mit Heavy-Tests

```bash
RUN_HEAVY_TESTS=1 ./run-tests.sh
```

**Enthält zusätzlich:**

- Heavy-Tests (Sandbox-Isolation, reale Docker-Last)
- Ausführliche Cleanup-Prüfung

---

## Abbruchkriterien

Ein Release wird **nicht** freigegeben, wenn:

1. **Ein Pflichtgate fehlschlägt:**
   - Typecheck rot
   - Unit-/Integration-/Docker-/E2E-Tests fehlschlagen
   - Build fehlschlägt oder Budgets überschreitet
   - SonarQube Quality Gate rot
   - Security-Audit kritische, nicht akzeptierte Befunde meldet

2. **Reproduzierbarkeit nicht gegeben:**
   - Gates sind nicht lokal oder in CI reproduzierbar
   - Erforderliche Secrets sind undokumentiert
   - Docker-Sandbox-Image fehlt bei Docker-Gates

3. **Sicherheit kompromittiert:**
   - Sandbox-Isolation nicht nachweisbar
   - Gateway-Konfiguration unsicher (fehlende Secrets, öffentliche Bindings)
   - Penetrationstest-Befunde nicht akzeptiert

4. **Cleanup-Probleme:**
   - Container/Prozesse bleiben nach Tests zurück
   - Ressourcen-Leaks in `./check-leaks.sh`

5. **Dokumentation inkonsistent:**
   - Geänderte Dokumentation besteht `npm run check:docs` nicht
   - API-Dokumentation stimmt nicht mit Implementierung überein

---

## Artefakte

Folgende Artefakte müssen pro Release vorhanden sein:

| Artefakt | Ort | Zweck |
| --- | --- | --- |
| Testergebnisse | `test-results/` | Reproduzierbarkeit |
| Coverage-Bericht | `coverage/` | Testabdeckung |
| SonarQube-Report | SonarQube-Projekt `unosim` | Quality Gate |
| Build-Artefakte | `dist/` | Auslieferbares Paket |
| Images | `unosim-server`, `unosim-sandbox`, `unosim-compile-sandbox` aus demselben Commit | Auslieferung im Docker-Profil |
| Security-Audit | `npm audit`-Output | Sicherheitsstatus |
| Release-Notes | `CHANGELOG.md` (falls vorhanden) | Änderungen dokumentieren |

---

## Verantwortlichkeiten

| Rolle | Verantwortung |
| --- | --- |
| **Release Manager** | Gate-Durchführung, Artefaktsammlung, Freigabeentscheidung |
| **DevOps** | Infrastruktur (Docker, SonarQube, CI), Pipeline-Wartung |
| **Security** | Security-Audit, Penetrationstests, Sandbox-Vertrag |
| **Entwicklung** | Behebung von Gate-Fehlern, Testabdeckung |

---

## Release-Freigabe

Ein Release gilt erst als freigegeben, wenn:

1. Alle Pflichtgates grün sind
2. Alle Artefakte vorliegen
3. Security-Audit abgeschlossen und akzeptiert
4. Release-Notes dokumentiert sind
5. Release Manager die Freigabe explizit erteilt hat

**Freigabe-Command (Beispiel):**

```bash
# Nach erfolgreicher Pipeline:
echo "Release vX.Y.Z freigegeben am $(date)" >> RELEASE_LOG.md
git tag -a "vX.Y.Z" -m "Release vX.Y.Z"
git push origin vX.Y.Z
```

---

## Vorabversionen und v2.0.0 (Browser-Emulation)

V2 entstand im Integrationsbranch `feature/browser-emulation`, der in `main` gemergt
und gelöscht ist. Rollout und Rückfall sind in diesem Abschnitt und in
[Rückfall der Laufzeit im Betrieb](#rückfall-der-laufzeit-im-betrieb) festgelegt.
Bis zum Abschluss gilt:

| Version | Branch | Voraussetzung | Einsatz |
| --- | --- | --- | --- |
| `v1.0.1` | Tag | – | letzter V1-Stand, nur noch für die Rückkehr im Notfall |
| `v2.0.0-beta.N` | `main` | M1, Compile-Sandbox (P2.4), Deployment (P7.2), Pflichtgates | Alle Instanzen, Browser-Emulation Standard (`UNOSIM_DEFAULT_RUNTIME=browser`), „Legacy“ wählbar |
| `v2.0.0-rc.N` | `main` | alle Abnahmekriterien unten, Funktionsstopp für neue Funktionen | letzte Erprobung im Unterricht, nur Fehlerbehebungen |
| `v2.0.0` | Tag auf `main` | ein Release-Kandidat ohne neue Befunde über mindestens zwei Wochen Unterricht | Standardbetrieb |

**Ablauf einer Vorabversion** (Release Manager):

1. Auf `main` per PR `package.json`/`package-lock.json`
   (`npm version <version> --no-git-tag-version`) und `CHANGELOG.md` auf die
   Version setzen; der CHANGELOG nennt Verhaltensänderungen ausdrücklich.
2. Pflichtgates auf dem Merge-Commit grün (CI und `./run-tests.sh`).
3. Annotierten Tag auf diesen Commit setzen und pushen:
   `git tag -a v2.0.0-beta.3 -m "UnoSim v2.0.0-beta.3" && git push origin v2.0.0-beta.3`.
4. Images aus demselben Commit bauen (`unosim-server`, `unosim-sandbox`,
   `unosim-compile-sandbox`) und alle Instanzen nach
   [INSTALL_SERVER.md](INSTALL_SERVER.md) darauf aktualisieren, mit
   `UNOSIM_DEFAULT_RUNTIME=browser`.
5. Befunde aus dem Unterricht als Issues; Behebungen als PRs gegen `main`.

**Abnahmekriterien für `v2.0.0`:**

- Korpus: alle 51 Beispiele mit Referenzen der Klasse `hardware`, Ausnahmen
  ausgewiesen; Proben aller freigegebenen Boards grün.
- Browserbedienung: E2E grün; alle Funktionen im Pilot bestätigt; Rückfall auf
  „Legacy“ funktioniert.
- Compile-Sandbox: Vertragstest (Docker-Gate) grün, Artefakt nur mit Sandbox,
  Build-Identität getestet.
- Leistung: Echtzeitfaktor auf den Referenzgeräten (P0.3), Compile-Latenz und
  Kapazität auf dem Referenz-Host (P7.1) im Rahmen.
- Release-Gates: alle Pflichtgates und die Opt-in-Gates vor Major-Releases.
- ADR 0009 und 0010 sind angenommen; die Standardwerte des Docker-Profils
  stehen auf `browser`.

Eine V1-Pflege gibt es nicht: Alle Instanzen laufen auf V2.

---

## Notfallplan

### Bei Gate-Fehlschlag

1. **Fehler analysieren:** Logs in `run-tests_output.log` prüfen
2. **Lokal reproduzieren:** Fehler auf Entwicklermaschine nachstellen
3. **Beheben:** Fix implementieren und testen
4. **Retest:** Nur betroffene Gates wiederholen
5. **Dokumentieren:** Incident im Release-Log festhalten

### Rückfall der Laufzeit im Betrieb

Ohne neues Image, mit Neustart des Backends:

1. `UNOSIM_DEFAULT_RUNTIME=host-mock` in `.env`: neue Läufe starten im
   Host-Mock („Legacy“), die Emulation bleibt wählbar.
2. `UNOSIM_RUNTIME_BACKENDS=host-mock` in `.env`: nur noch Host-Mock und Uno.
3. Ganze Rückkehr auf das V1-Image (v1.0.1): ohne Änderung an `.env` und
   `storage/` (siehe [INSTALL_SERVER.md, Update und Rollback](INSTALL_SERVER.md#update-und-rollback)).

Rolle und Grenzen des Host-Mocks: [ARCHITECTURE.md, Host-Mock als
Rückfallebene](ARCHITECTURE.md#host-mock-als-rückfallebene).

Der Rückfall braucht keine Datenmigration: Der Server speichert keine Sketches;
neu sind nur die localStorage-Schlüssel für Board und Laufzeit sowie neue
Variablen und neue Cache-Schlüssel. Deshalb genügt das V1-Image ohne Änderung
an `.env` und `storage/`; die Rückkehr wurde einmal ausdrücklich geprüft.

#### Kriterien für den Abbau des Host-Mocks

Der Host-Mock wird nur mit einer eigenen ADR abgebaut, und erst wenn ein
Semester ohne Rückfall vergangen und der Korpus stabil grün ist. Der Abbau
umfasst: Arduino-Mock, SketchFileBuilder und Prototyp-Platzierung, Runner-Pool,
ExecutionManager mit Phasen, `Dockerfile.sandbox`, den Simulationsteil des
WebSockets, die Timing- und Pause-Tests des Mocks und den Simulationsteil des
Kapazitätsmodells.

### Bei Security-Vulnerability

1. **Severity prüfen:** `npm audit --audit-level=critical`
2. **Workaround identifizieren:** Falls Patch nicht sofort verfügbar
3. **Akzeptanz entscheiden:** Risiko vs. Betriebsnotwendigkeit
4. **Patch planen:** Fix in nächstem Patch-Release
5. **Dokumentieren:** Security-Incident reporten

---

## Historie

| Version | Datum | Änderungen |
| --- | --- | --- |
| 1.0.0 | 2026-09-06 | Initiale normative Runbook-Version; der aktuelle Implementierungsstand ist in den verlinkten Architektur-, Security- und Skalierungsdokumenten beschrieben. |
| 1.1.0 | 2026-10-24 | Vorabversionen aus dem Integrationsbranch, Abnahmekriterien für v2.0.0, V1-Pflege über `release/v1.x` (Plan Browser-Emulation, P7.3). |
| 1.2.0 | 2026-12-05 | Der Integrationsbranch ist in `main` aufgegangen; Vorabversionen und `v2.0.0` werden auf `main` getaggt. |
| 1.3.0 | 2026-12-07 | Alle Instanzen werden auf den V2-Stand aktualisiert; keine parallele V1-Instanz und keine V1-Pflege. |

---

## Referenzen

- `docs/TESTING_STANDARDS.md` – Teststandards
- `SECURITY.md` – Sicherheitskontrollen
- `INSTALL_SERVER.md` – Serverinstallation und Administration
- `package.json` – Scripts und Gates
- `run-tests.sh` – Vollständige Pipeline
