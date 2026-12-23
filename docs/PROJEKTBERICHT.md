# UnoSim – Kurzbericht

**Stand:** 3. Dezember 2026 · **Repository-Stand:** `ebc1cc337`  
**Aktuelle Version laut `package.json`:** `2.0.0-beta.3`; Zahlen und Angaben gelten für den genannten Repository-Stand.

## Kurzfassung

UnoSim ist ein browserbasierter Arduino-Simulator für Lern- und
Unterrichtssituationen. Der Server kompiliert Sketches; in der Standardlaufzeit
führt ein AVR-Emulator im Browser den kompilierten Maschinencode aus. Damit
braucht ein laufender Browser-Lauf keine dauernde Serververbindung. Für den
Uno gibt es zusätzlich einen serverseitigen Host-Mock. Das Projekt hat sich
im betrachteten Jahr von der Grundanwendung zu einem umfangreichen,
mehrboardfähigen Lern- und Betriebsprodukt mit ausgeprägter Test- und
Sicherheitsinfrastruktur entwickelt.

## Entwicklung im Zeitverlauf

Die folgende Übersicht beruht auf der lokalen Git-Historie. Commit-Zahlen und
aktive Kalendertage zeigen aufgezeichnete Repository-Aktivität, nicht Aufwand
oder Produktfortschritt.

| Zeitraum | Schwerpunkt | Commits / aktive Tage |
|---|---|---:|
| Dez. 2025 | Projektstart und Grundaufbau | 90 / 19 |
| Jan. 2026 | CI- und Testinfrastruktur | 128 / 23 |
| Feb. 2026 | Laufzeit-, WebSocket-, Rate-Limit- und Docker-Grundlagen | 242 / 26 |
| Mär.–Mai 2026 | Zuverlässigkeit, Compiler-Cache und Runtime-Verträge | 271 / 38 |
| Jun.–Aug. 2026 | Keine Commits in der ausgewerteten lokalen Historie | 0 / 0 |
| Sep. 2026 | Gateway-Sicherheit und Testgrenzen | 542 / 28 |
| Okt. 2026 | Browser-Emulation wird Standard im lokalen Profil (M1, 19.10.); außerdem Tutor-Qualität und Evaluation | 701 / 24 |
| Nov.–2. Dez. 2026 | Produktverfeinerung, Refactoring und Teststabilität | 207 / 23 |

**Insgesamt:** 2.181 Commits an 181 Kalendertagen mit mindestens einem Commit,
vom ersten Commit am 3. Dezember 2025 bis zum ausgewerteten Stand am
2. Dezember 2026. Die größte aufgezeichnete Aktivität liegt im September und
Oktober 2026. Die Monate ohne Commits belegen nur eine Lücke in dieser
Historie, nicht zwingend eine Unterbrechung der Projektarbeit.
Die Browser-Emulation wurde am 19. Oktober 2026 als Standardlaufzeit des
lokalen Profils eingeführt (`a468714ad`); M1 wurde am selben Tag
end-to-end abgenommen (`b9889ec6b`).

## Aufwand und Ressourcen

- **Personenstunden:** Aus den vorhandenen Projektquellen nicht verlässlich
  bestimmbar; eine Zeiterfassung oder belastbare Stundenaufstellung liegt in
  der ausgewerteten Historie nicht vor.
- **Einordnung:** 2.181 Commits an 181 aktiven Kalendertagen lassen sich nicht
  seriös in Menschenarbeitszeit umrechnen. Ein pauschaler Stundenfaktor pro
  Commit oder aktivem Tag wäre spekulativ und könnte Beiträge, Reviews,
  Planung, Unterricht und nicht eingecheckte Arbeit falsch abbilden.
- **Beitragende:** Git enthält acht unterschiedliche Autor-Namensformen. Das
  ist keine belastbare Personenzahl und erlaubt keine Aufwandzuordnung.
- **Sachkosten und Infrastruktur:** Die Dokumentation beschreibt Docker,
  Compiler-/Simulations-Sandboxen, CI und optionale externe Dienste. Eine
  vollständige Kosten- oder Ressourcenabrechnung ist aus den ausgewerteten
  Quellen nicht ableitbar.

Für eine belastbare spätere Stundenangabe wären Zeiterfassung oder eine
retrospektive, nach Arbeitsbereichen aufgeschlüsselte Schätzung erforderlich.

## Produkt und technischer Aufbau

```mermaid
flowchart LR
    A[Lernende: Sketch im Browser] --> B[UnoSim-Server: Arduino-Kompilierung]
    B -->|Flash-Artefakt| C[Browser: AVR-Emulator im Web Worker]
    C --> D[Board-Ansicht und Serial Monitor]
    A -. optionaler Legacy-Lauf .-> E[Serverseitiger Host-Mock in Docker-Sandbox]
```

- **Nutzung:** Code-Editor, Kompilierung, Simulation, serielle Ein-/Ausgabe,
  Pinsteuerung, Pause/Fortsetzen und I/O-Registry; Sketches müssen lokal
  gespeichert werden.
- **Boards:** Arduino Uno ist verfügbar. Nano, Mega 2560 und ATtiny85 laufen
  im Browser-Emulator im Vorschau-Status; ein Vergleich mit echter Hardware
  ist für diese Boards laut Benutzerhandbuch noch nicht abgeschlossen.
- **Lerninhalte:** Beispiele können aus externen GitHub-Sammlungen geladen
  werden. Der Tutor ist experimentell; die README nennt derzeit
  KI:connect.nrw als unterstützten Provider.
- **Betrieb:** Lokale Entwicklung ist möglich. Für den dokumentierten
  Produktivbetrieb sind Docker-Sandboxen und ein vertrauenswürdiges Gateway
  erforderlich; individuelle Anmeldung davor ist optional.
- **Grenzen:** Die Emulation bildet die AVR-Ausführung ab, ersetzt aber keine
  beliebige physische Peripherie. Beispielsweise werden I²C/SPI/USI derzeit
  nicht simuliert.

## Kennzahlen und Qualität

| Befund | Messwert | Einordnung |
|---|---|---|
| Qualitätsaudit, 30. Nov. 2026 | 5.677 bestandene Unit-Tests in 526 Testdateien; 1 Kapazitätstest übersprungen; 86,4 % Coverage insgesamt | Stichtagsbericht; Integrations-, Docker- und E2E-Tests wurden in diesem Audit nicht neu ausgeführt. |
| SonarQube im selben Audit | Quality Gate bestanden; 0 gemeldete Bugs, Vulnerabilities, Code Smells und offene Security Hotspots | Momentaufnahme des Audits, keine Garantie für Fehler- oder Risikofreiheit. |
| Compile-Kalibrierung, 23. Okt. 2026 | 30 neue Sketches im Burst: p95 6,261 s, Maximum 6,479 s, 278 Compiles/min; unveränderter Sketch aus Cache: p95 8 ms | Sekundärer Mac M2 Pro mit Docker Desktop; kein allgemeiner oder Referenzhost-Wert. |

**Coverage im Qualitätsaudit** (30. Nov. 2026):

```mermaid
xychart-beta
    title "Testabdeckung"
    x-axis ["Gesamt", "New Code"]
    y-axis "Coverage (%)" 0 --> 100
    bar [86.4, 87.2]
```

**Compile-Latenz** für 30 neue Sketches im Burst, sekundärer Mac M2 Pro,
23. Okt. 2026:

```mermaid
xychart-beta
    title "Compile-Latenz (Millisekunden)"
    x-axis ["p50", "p95", "Maximum"]
    y-axis "Millisekunden" 0 --> 7000
    bar [4195, 6261, 6479]
```

Der Cache-Lauf mit einem unveränderten Sketch ist ein anderer Fall: p95 8 ms,
ohne Compile-Container. Er ist deshalb nicht in der Latenz-Grafik enthalten.

Diese Kennzahlen beschreiben konkrete Prüf- und Messstände. Das Release-Runbook
definiert weitere Pflichtgates; deren Existenz ist nicht gleichbedeutend mit
einem aktuellen erfolgreichen Lauf aller Gates.

### Entwicklung von Code, Tests und Funktionsumfang

Der betrachtete Zeitraum läuft vom ersten Commit (03.12.2025) bis zum
Merge-Commit `78e851dff` (23.12.2026). Tabelle und Grafik wurden am 13.12. und am
23.12.2026 über den Repository-Stand dieses Berichts (`ebc1cc337`, 02.12.2026)
hinaus fortgeschrieben; die übrigen Abschnitte beschreiben weiter jenen Stand.
Die 52 Stichtagswerte wurden neu aus den jeweiligen
Git-Snapshots ermittelt, nicht aus dem Arbeitsverzeichnis. Als Snapshot gilt
der letzte Commit (Commit-Datum) bis 23:59 UTC des Stichtags. Tabelle und
Grafik erzeugt:

```bash
node scripts/project-history.mjs --end 78e851dff --svg docs/PROJEKTBERICHT_ENTWICKLUNG.svg --table
```

Alle Größen sind bewusst als **Proxys** definiert:

- **LOC:** ncloc-ähnliche Codezeilen der von SonarQube erfassten Quellbereiche
  (`client/src`, `shared`, `server`, `tools`, `scripts`,
  `packages/avr-emulator/src`) für `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`,
  `.cjs` und `.css`. Sonar-Ausschlüsse, Leerzeilen und Kommentare
  werden nicht gezählt. Die Quellenauswahl entspricht damit dem Sonar-Bereich;
  die Zählung ist ein pragmatischer `ncloc`-Proxy, kein Ersatz für Sonars
  sprachspezifische Analyzer. Sonar-Historie ist erst ab 07.04.2026 verfügbar;
  die volle Projektlaufzeit bleibt deshalb eine reproduzierbare Git-Snapshot-
  Messung. Zum Vergleich: Die SonarQube-Analyse des Commits `eebdae65c` vom
  23.12.2026 meldet `ncloc=74.476`; der Git-Snapshot-Proxy desselben Commits
  beträgt 80.790. Der Proxy bildet den Quellbereich ab, ist wegen der
  vereinfachten Zählung aber nicht zahlenidentisch mit Sonars Messwert.
  *Definitionsänderung:* Das Paket `packages/avr-emulator/src` existiert erst
  ab dem 18.10.2026; davor zählt der Pfad 0 Zeilen. *Verschiebung:* Das
  Offline-Tooling der Tutor-Evaluation (`server/services/tutor/evaluation`,
  4.441 Zeilen) wurde mit QA-43 am 10.12.2026 nach `tools/` verschoben. Da
  beide Pfade zum Sonar-Quellbereich gehören, erzeugt die Verschiebung keinen
  künstlichen LOC-Rückgang mehr.
- **Testdefinitionen:** statische `it(`-/`test(`-Aufrufe (auch `.only`,
  `.skip`, `.each`; ein `.each` zählt einmal) in `*.test.*`- und
  `*.spec.*`-Dateien (Vitest und Playwright), auch in `packages/*/tests`. Das
  ist nicht die Zahl der beim Testlauf ausgeführten Fälle.
- **Commits kumuliert:** alle Vorfahren von `78e851dff` mit Commit-Datum bis zum
  Stichtag, Merge-Commits eingeschlossen. Ein Commit, der erst später gemergt
  wurde, zählt an seinem Commit-Datum; deshalb liegt der 12.12. jetzt um einen
  Commit und drei Tests höher als in der Fassung vom 13.12. (`89d45da92`).
- **Komplexität:** TS/TSX-Funktionen und -Methoden mit zyklomatischer
  Komplexität über 15 **je 1.000 TS/TSX-Funktionen** im Sonar-Quellbereich.
  Die absolute Zahl wächst mit der Codegröße; erst die Normierung zeigt, ob
  der Code anteilig komplexer wird. Gemessen mit der ESLint-Regel `complexity`
  (Schwelle 0, `@typescript-eslint/parser`) je Stichtag aus dem Git-Snapshot.
  Das ist **nicht** die Cognitive Complexity, die SonarQube
  prüft (S3776); Refactorings, die nur Verschachtelung abbauen, sind darin
  kaum sichtbar.

Den **Funktionsumfang** zeigen die datierten Feature-Ereignisse oberhalb der
Grafik, nicht eine eigene Zeitreihe. Geprüft und verworfen wurden die Zahl der
README-Featurepunkte (konstant 6–8 Punkte von Januar bis September trotz
mehrerer belegter Funktionen) und die kumulierte Zahl der `feat`-Commits (läuft
nahezu parallel zu den Commits und unterzählt Dezember 2025 und Januar 2026,
weil der Präfix dort oft fehlt).

Die Stichtage sind dicht um die Wachstumsschübe und Refactorings gelegt
(Dezember bis Februar im Abstand von Tagen bis Wochen, 22.–25.03. täglich) sowie
um die Pause (letzter Commit 26.05., Zwischenstände 30.06. und 01.08., 01.09.,
Wiederaufnahme 02.09.). Die Fortschreibung misst den 05. und 07.12. (Beta 2 und
3) sowie den 10. bis 12.12. (Qualitätsaudit und seine Umsetzung) einzeln, danach
den 14.12. (Abhängigkeits-Updates), 16.12. (Aktivitätsdiagramm), 20.12.
(UI-Refactoring) sowie den 22. und 23.12. (vor und nach dem Abbau der Komplexität).

| Stichtag | Sonar-Bereich (Codezeilen-Proxy) | Testdefinitionen | Commits kumuliert | Funktionen > 15 | Funktionen gesamt | je 1.000 Funktionen |
|---|---:|---:|---:|---:|---:|---:|
| 03.12.2025 | 6.921 | 42 | 4 | 4 | 407 | 9,8 |
| 10.12.2025 | 7.886 | 52 | 19 | 4 | 474 | 8,4 |
| 18.12.2025 | 10.105 | 74 | 62 | 5 | 598 | 8,4 |
| 31.12.2025 | 11.755 | 84 | 90 | 11 | 712 | 15,4 |
| 05.01.2026 | 11.887 | 84 | 117 | 11 | 720 | 15,3 |
| 15.01.2026 | 14.168 | 171 | 140 | 15 | 856 | 17,5 |
| 22.01.2026 | 15.561 | 296 | 166 | 17 | 825 | 20,6 |
| 29.01.2026 | 16.536 | 309 | 198 | 20 | 902 | 22,2 |
| 06.02.2026 | 17.709 | 783 | 289 | 18 | 1.051 | 17,1 |
| 13.02.2026 | 18.319 | 886 | 349 | 19 | 1.119 | 17,0 |
| 15.02.2026 | 18.309 | 913 | 355 | 19 | 1.123 | 16,9 |
| 22.02.2026 | 18.839 | 909 | 433 | 18 | 1.204 | 15,0 |
| 28.02.2026 | 19.938 | 888 | 460 | 20 | 1.287 | 15,5 |
| 07.03.2026 | 22.708 | 964 | 504 | 24 | 1.533 | 15,7 |
| 22.03.2026 | 22.708 | 964 | 504 | 24 | 1.533 | 15,7 |
| 23.03.2026 | 26.595 | 1.034 | 510 | 9 | 1.737 | 5,2 |
| 24.03.2026 | 26.554 | 1.045 | 525 | 8 | 1.739 | 4,6 |
| 25.03.2026 | 25.252 | 1.316 | 543 | 7 | 1.683 | 4,2 |
| 31.03.2026 | 25.676 | 1.399 | 581 | 8 | 1.732 | 4,6 |
| 15.04.2026 | 26.908 | 1.518 | 670 | 12 | 1.828 | 6,6 |
| 30.04.2026 | 27.202 | 1.526 | 685 | 12 | 1.848 | 6,5 |
| 12.05.2026 | 27.254 | 1.545 | 692 | 12 | 1.853 | 6,5 |
| 26.05.2026 | 27.790 | 1.548 | 731 | 12 | 1.874 | 6,4 |
| 30.06.2026 | 27.790 | 1.548 | 731 | 12 | 1.874 | 6,4 |
| 01.08.2026 | 27.790 | 1.548 | 731 | 12 | 1.874 | 6,4 |
| 01.09.2026 | 27.790 | 1.548 | 731 | 12 | 1.874 | 6,4 |
| 02.09.2026 | 28.141 | 1.532 | 746 | 12 | 1.888 | 6,4 |
| 06.09.2026 | 30.538 | 1.714 | 936 | 12 | 2.013 | 6,0 |
| 13.09.2026 | 38.900 | 2.114 | 1.066 | 20 | 2.776 | 7,2 |
| 20.09.2026 | 38.876 | 2.165 | 1.120 | 21 | 2.837 | 7,4 |
| 30.09.2026 | 47.347 | 2.489 | 1.271 | 42 | 3.545 | 11,8 |
| 09.10.2026 | 51.399 | 2.908 | 1.571 | 42 | 3.942 | 10,7 |
| 18.10.2026 | 54.349 | 3.113 | 1.693 | 42 | 4.318 | 9,7 |
| 19.10.2026 | 56.944 | 3.420 | 1.796 | 47 | 4.683 | 10,0 |
| 23.10.2026 | 58.163 | 3.570 | 1.878 | 48 | 4.789 | 10,0 |
| 31.10.2026 | 61.432 | 3.903 | 1.974 | 48 | 5.132 | 9,4 |
| 07.11.2026 | 64.757 | 4.063 | 2.026 | 54 | 5.461 | 9,9 |
| 14.11.2026 | 72.655 | 4.585 | 2.088 | 69 | 6.195 | 11,1 |
| 21.11.2026 | 74.174 | 4.661 | 2.119 | 69 | 6.472 | 10,7 |
| 30.11.2026 | 75.157 | 4.698 | 2.162 | 66 | 6.631 | 10,0 |
| 01.12.2026 | 75.426 | 4.761 | 2.175 | 68 | 6.688 | 10,2 |
| 02.12.2026 | 75.448 | 4.765 | 2.181 | 68 | 6.695 | 10,2 |
| 05.12.2026 | 76.113 | 4.782 | 2.218 | 68 | 6.695 | 10,2 |
| 07.12.2026 | 75.966 | 4.762 | 2.246 | 68 | 6.683 | 10,2 |
| 10.12.2026 | 76.293 | 4.830 | 2.332 | 70 | 6.724 | 10,4 |
| 11.12.2026 | 76.397 | 4.861 | 2.362 | 69 | 6.733 | 10,2 |
| 12.12.2026 | 76.617 | 4.882 | 2.397 | 69 | 6.755 | 10,2 |
| 14.12.2026 | 77.056 | 4.940 | 2.544 | 69 | 6.839 | 10,1 |
| 16.12.2026 | 78.545 | 5.173 | 2.603 | 71 | 7.021 | 10,1 |
| 20.12.2026 | 79.205 | 5.235 | 2.645 | 71 | 7.050 | 10,1 |
| 22.12.2026 | 80.465 | 5.350 | 2.691 | 74 | 7.200 | 10,3 |
| 23.12.2026 | 80.853 | 5.368 | 2.707 | 49 | 7.309 | 6,7 |

Alle vier Reihen stehen in derselben Grafik mit **vier farblich zugeordneten,
unabhängig skalierten Y-Achsen links** (Skalen: 0–100.000 Zeilen, 0–6.000
Testdefinitionen, 0–3.000 Commits, 0–25 komplexe Funktionen je 1.000). Linien
verbinden nur die Messpunkte; dazwischen sind keine Werte gemessen.

![Liniendiagramm von LOC, Testdefinitionen, kumulierten Commits und dem Anteil komplexer Funktionen über die Projektlaufzeit](PROJEKTBERICHT_ENTWICKLUNG.svg)

Oberhalb des Plots stehen Feature-Ereignisse (Dreiecke), Refactoring-
Ereignisse (Rauten) und Qualitäts-Tooling (Quadrate). Sie sind anhand der Commit-Historie datiert:

- Sandbox-Runner 16.12.2025 (`ef75ca252`), Serial Plotter 05.01.2026
  (`e4d35de4d`), I/O Registry 15.01. (`706d665e2`), Output-Tabs 19.01.
  (`7bc520251`), Debug-Konsole 29.01. (`7d0ca5a1a`), postMessage-API 02.04.
  (`cd0bcec08`; Merge des API-Branches am 07.05., `91c53222d`).
- Externe Repo-Beispiele 07.09. (`d8a26ff19`; Browser-Einstellungen 11.09.,
  `b20e259f3`), Tutor-Integration 09.09. (`e9f82bcad`), Browser-Emulation als
  Standard 19.10. (`a468714ad`), ATtiny85-Preview 23.10. (`833ac5a79`),
  Aktivitätsdiagramm des Codes 16.12. (`a819b956e`, Merge `3380a92fe`).
- Qualitäts-Tooling: Am 23.03.2026 kommen mit dem Merge `006acbf82`
  (Refactoring Learnings #65) `sonar-project.properties`, `knip.json`,
  `eslint.config.js` und `check-leaks.sh` ins Repository, am selben Tag folgt
  die SonarQube-Prüfung im Pre-push (`7e7e56492`). Knip wird am 12.05. in den
  Ablauf integriert (`b5de6d648`) und am 29.09. als Gate ab Nullbasis geführt
  (`d401580f8`). Die Marker 23.03. und Refactoring 23.–24.03. fallen
  zusammen und teilen sich ein Label. Am 10.12. kommt das Qualitätsaudit
  (Prüfstand `dec4dce64`, Arbeitsplan #441); seine 46 Aufgaben sind bis zum
  12.12. umgesetzt, darunter Testcode im Typcheck (QA-22–24) und Schichtregeln
  (QA-33). Audit und Refactoring 11.–12.12. teilen sich ein Label. Am 23.12.
  begrenzt ESLint die zyklomatische Komplexität des Produktionscodes auf 20
  (`9c2701584`); das Label umfasst auch das zugehörige Refactoring. Weitere, nicht
  eingezeichnete Einführungen: `run-tests.sh` 03.02. (`cc551164f`), Husky/commitlint 04.02.
  (`6b9f4c5b3`, `32e885e70`), Release-Gates 07.09. (`58cad3322`),
  dependency-cruiser 16.11. (`c41c84ae5`).
- Refactoring: 16.–22.02. (30 Commits mit `refactor`-Präfix in Kalenderwoche 8,
  Autorendatum), 23.–24.03. (nummerierte Serie, `006acbf82` bis `b6bec5003`),
  02.–06.09. (37 `refactor`-Commits in Kalenderwoche 36), 01.12.
  (Client-State-/Runtime-Refactoring, `2dba84682`, `4b0e2ab6a`, `b01111f6d`),
  11.–12.12. (Schichten, Einstellungs-Store, Fehlerformat: QA-33, QA-34,
  QA-36; #481–#483), 20.12. (UI-Komponenten nach ADR 0011, `6eadc71c7` bis
  `4eafe6103`) und 23.12. (Aufteilung der 21 Funktionen über 20: `6ce253bb0`,
  `ee2feaf89`, `120d75282`; vier weitere: `54abe86d2`, `d6fdb38fb`).
  Die Historie belegt keine zusammenhängende mehrmonatige Refactoring-Phase;
  eine solche wird nicht eingezeichnet.

Bei Bereichen wie Mega-2560- und Nano-Preview (19.–21.10.) wurde auf ein
eigenes Label verzichtet, um den Platz oberhalb des Plots nicht zu überfüllen.

Zwischen dem 22. und 23.03. steigt die gezählte LOC-Menge von 22.708 auf 26.595
und fällt bis zum 25.03. auf 25.252. Das liegt zeitlich in der nummerierten
Refactoring-Serie; die Gleichzeitigkeit belegt nicht, dass jede Zeilenänderung
ausschließlich durch sie verursacht wurde.

**Komplexität:** Je 1.000 Funktionen steigt die Zahl der Funktionen mit
zyklomatischer Komplexität über 15 bis zum 29.01.2026 auf 22,2 und liegt am
07.03. bei 15,7 (24 Funktionen, Maximum 64). Mit dem Merge `006acbf82` am 23.03.
fällt sie auf 5,2 (9 Funktionen, Maximum 23); bis `b6bec5003` ändert sich das
nicht mehr. Die Arbeit davor ist in der Historie nicht einzeln sichtbar: Zwischen
dem 07. und 23.03. gibt es keinen Commit. Die Sonar-Fix-Commits vom 24.03. bis
Mitte April (z. B. „S3776“) betreffen die Cognitive Complexity und verändern
diese Messgröße kaum; bis zum 06.09. bleibt der Wert zwischen 4,2 und 6,6.

Nach der Pause steigt er bis zum 30.09. auf 11,8 und sinkt in der zweiten
Aufräumwelle (KW 40–43) bis zum 18.10. auf 9,7. Danach liegt er bis zum 22.12.
zwischen 9,4 und 11,1. Absolut wächst die Zahl von 12 (26.05.) auf 74 (22.12.;
74 von 7.200 Funktionen, Maximum 32). Am 23.12. fällt der Wert durch die
Aufteilung aller Funktionen über 20 und vier weiterer von 10,3 auf 6,7 (49 von
7.309, Maximum 20).
Anteilig liegt der Code damit deutlich unter dem Stand vor dem 23.03., aber noch
über den 4,2 bis 6,6 des Frühjahrs.

**Pause:** Zwischen dem letzten Commit am 26.05.2026 und dem nächsten am
02.09.2026 liegen 99 Tage ohne Commit (27.05.–01.09.; geprüft nach Autoren-
und Commit-Datum). Das ist die einzige Pause dieser Länge; die nächstkürzeren
Lücken betragen 16 Tage (07.–23.03.) und 13 Tage (23.04.–06.05.) und sind
nicht markiert. Die Pause schließt keine nicht eingecheckte Arbeit aus. In
diesem Intervall bleiben alle vier Reihen konstant. Zuwachs an Zeilen oder
Testdefinitionen belegt für sich allein keine höhere Qualität.

## Bewertung und nächste sinnvolle Schritte

**Stärken:** Die Ausführung kompilierten AVR-Maschinencodes im Browser entkoppelt
den Simulationslauf vom Server. Das Produkt verbindet Editor, Lernmaterial,
Hardwareansicht und Tests in einer Anwendung; für den Produktivbetrieb sind
Isolation und Gateway-Vertrag dokumentiert.

**Zu beachten:** Der Personaleinsatz und die tatsächliche Nutzung sind mit den
vorliegenden Quellen nicht quantifizierbar. Mehrere Boards sind Vorschau, und
Leistungswerte gelten nur für die dokumentierte Testumgebung.

**Sinnvolle Ergänzungen für eine spätere Berichtsversion:**

1. Personenstunden und Infrastrukturkosten nur mit Zeit-/Kostenbelegen oder
   explizit abgestimmter Schätzmethode ergänzen.
2. Nutzung und Unterrichtswirkung nur anhand datenschutzkonformer, valider
   Nutzungs- oder Evaluationsdaten bewerten.
3. Vorschau-Boards anhand dokumentierter Hardwaretests weiter einordnen.

## Quellen

- [README und Tech-Stack](../README.md)
- [Benutzerhandbuch und Board-Status](USER_GUIDE.md)
- [Architekturübersicht](ARCHITECTURE.md)
- [Sicherheits- und Betriebsmodell](SECURITY.md)
- [Qualitätsaudit (fortgeschrieben, aktuell vom 13.12.2026)](QUALITY_AUDIT.md)
- [Kapazitätsmodell und Compile-Kalibrierung](CAPACITY_MODEL.md)
- [Release-Gates](RELEASE_RUNBOOK.md)
- Git-Historie des lokalen Repositories; ausgewerteter HEAD: `ebc1cc337`
  (Entwicklungsgrafik und -tabelle: `78e851dff`)
