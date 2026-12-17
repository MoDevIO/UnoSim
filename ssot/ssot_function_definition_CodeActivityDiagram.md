# Funktionsbeschreibung: Aktivitätsdiagramm des Editor-Codes

Status: current\
Zielrolle: feature-contract\
Ziel-SSOT für den Button **Activity diagram** in der Tab-Leiste des Editors. Das Notationsprofil regelt die
[TutorUmlProfile-SSOT](ssot_function_definition_TutorUmlProfile.md); diese Datei regelt, was der Editor davon zeigt.

## 1. Ziel

Lernende sehen den Code ihres Projekts als UML-Aktivitätsdiagramm im klassischen Profil `uml1-classic-v1`, genau so
gezeichnet wie die Tutor-Grafiken: derselbe deterministische Builder (`bodySteps` in `excerpt.ts`), dieselbe
PlantUML-Exportvorlage (`exportTutorUml`), derselbe gepinnte Renderer und dieselbe SVG-Prüfung (Server und Browser).
Es gibt keinen KI-Aufruf und kein Modell. Der Editor setzt drei Exportoptionen, die der Tutor nie setzt: einen eigenen
Titel, die Sprache der Beschriftung und das Ende eines Pfads bei einem frühen `return` in Funktionen. Ohne Optionen
ist der Export byte-gleich zur Tutor-Ausgabe (Test `export-options.test.ts`, Goldenfile `export-golden.json`).

## 2. Button und Dialog

- Der Button (`Workflow`-Icon, Name „Activity diagram“) steht in der Tab-Leiste des Editors links neben „Options“.
  Er ist deaktiviert, wenn der Server nicht erreichbar ist (`capabilities.canCompile` falsch).
- Der Dialog (englisch, `CodeActivityDiagramDialog`) zeichnet beim Öffnen das setup/loop-Diagramm. Er bietet die
  Zielauswahl („Show“), das Bild in natürlicher Größe (scrollbar, fokussierbar), **Redraw** (zeichnet den aktuellen
  Editorinhalt), **Save SVG** und **Close**. Meldungen zu nicht darstellbarem Code nennen Zeile und Konstrukt.
- Der Dialog speichert nichts; der Server speichert nichts und loggt keinen Code.

## 3. Festlegungen

| # | Festlegung |
|---|---|
| E1 | Hauptdiagramm = Arduino-Variante (`runtime: "arduino-setup-loop"`): Start, Rahmen `setup()` mit Körper, Merge, Rahmen `loop()` mit Körper, Rückkante `[immer]`, kein Ende; ein leeres `setup()` ist nur der Pfeil, ein leeres `loop()` ein leerer Rahmen (siehe [TutorUmlProfile-SSOT](ssot_function_definition_TutorUmlProfile.md), 1.1). Titel „Ablauf: setup() und loop()“ (en: „Flow: setup() and loop()“); Funktionen „Ablauf: NAME()“ (en: „Flow: NAME()“). |
| E2 | Wählbar ist jede freie Top-Level-Funktion außer `setup`/`loop` (Hauptdatei, dann Header in Request-Reihenfolge) als Funktionsvariante mit Endknoten. |
| E3 | Schritte baut ausschließlich `buildActivityBody` (Tutor-Gruppierung: bis 6 Anweisungen / 320 Zeichen je Aktion). |
| E4 | Der Editorpfad läuft nicht durch `validateTutorUmlProposal`. Er übernimmt die Laufzeitregeln der setup/loop-Sicht: genau ein `void setup()` und `void loop()` in der Hauptdatei, keine Überschreibung von `main`/`init`/`initVariant`/`setupUSB`/`yield`/`serialEvent*`, keine Verwendung von `setup`/`loop` als Wert, Board UNO, Nano oder Mega 2560. |
| E5 | Höchstens 40 Knoten und 80 Kanten (Tutor-Zählung `diagramCounts`), sonst `too-large`. Die Renderer-Grenzen bleiben unverändert. |
| E6 | Frühe `return`s: in Funktionen in Zweigen erlaubt, nicht im Körper einer Schleife (`nested-return`/`in-loop`). In `setup()`/`loop()` nur als letzte Anweisung (sonst `nested-return`/`in-callback`). Code hinter einer Entscheidung, deren Zweige alle zurückkehren, ergibt `unsupported-statement`/`unreachable`. Dargestellt wie in den Tutor-Ausschnitten (Option `returnsEndPaths`). |
| E7 | Nicht darstellbarer Code ist ein reguläres Ergebnis (`status: "unsupported"`, HTTP 200) mit Grund, Datei und Zeile. |
| E8 | `POST /api/uml/activity`, hinter `requireUser`, eigener Rate-Limiter (20 Anfragen je Minute, 30 s Sperre), kein Credential. Nicht Teil der externen API. |
| E9 | Der Renderer-Singleton des Tutors wird mitbenutzt (eine Obergrenze für Java-Prozesse). |
| E10 | Die Antwort enthält nur Bild und Zielliste, nicht den Vorschlag. Keine Speicherung. |
| E13 | Nur im Editor sind zusätzlich harmlos: `#define NAME WERT` mit genau einem Zahl-, Zeichen- oder Stringliteral (optional `-`) oder einem Bezeichner als WERT, wobei weder NAME noch ein Bezeichner-WERT ein Schlüsselwort/Grundtyp, `setup`/`loop` oder ein Laufzeit-Override-Name ist, und `#include <…>`. Alles andere (Makros mit Parametern, `#define` ohne Wert oder mit Ausdruck, `#if`/`#ifdef`/`#undef`, `#include "…"` ohne mitgesendete Datei) bleibt abgelehnt. Der Tutor behält seine strenge Regel. |
| E14 | Die Beschriftung folgt der Tutor-Spracheinstellung (`unoTutorLanguage`): `de` → `[sonst]`, `[immer]`; `en` → `[else]`, `[always]`. Die Tutor-Grafiken selbst folgen ihr nicht. |

## 4. Unterstützt und abgelehnt

Unterstützt: Aktionen (Ausdrucks- und Deklarationsanweisungen, `return`), `if`/`else`/`else if` (auch ohne
Klammern), `while`, `for` (als Initialisierung, Schleife, Update). Abgelehnt, jeweils mit Zeile und Kurzwort:
`switch`, `do … while`, `break`, `continue`, `goto`, `try`, Labels, `return` vor weiterem Code, leere Schleifen
(`for (;;)`, `while (x);`), Anweisungen über 320 Zeichen, Makros außer E13.

## 5. Exportoptionen (nur Editor)

`exportTutorUml(proposal, { title?, language?, returnsEndPaths? })`. Der Standard ohne Optionen ist die bisherige
Tutor-Ausgabe. `title` ersetzt den Titel der Variante (bei Funktionen steht er direkt nach `start`) und läuft durch
`literal()`. `language` wählt die Labeltabelle (de/en). `returnsEndPaths` wirkt nur in der Funktionsvariante: ein
zurückkehrender Pfad endet in einem eigenen Endknoten, kehren alle Zweige der letzten Entscheidung zurück, laufen sie
über Merge-Rauten in einen Endknoten.

## 6. HTTP-Vertrag `POST /api/uml/activity`

Request (`codeActivityRequestSchema`): `code`, optional `entryFile`, `headers`, `board`, `target`
(`{ kind: "sketch" }` oder `{ kind: "function", file, line }`), `language` (`de`/`en`, nur wenn nicht Deutsch).

| Fall | Status | Body |
|---|---|---|
| Diagramm gerendert | 200 | `{ status: "diagram", target, targets, image }` |
| Code nicht darstellbar (auch SVG zu groß) | 200 | `{ status: "unsupported", target, targets, problem }` |
| Body ungültig | 400 | `INVALID_REQUEST` |
| Rate-Limit | 429 | `RATE_LIMITED` mit `Retry-After` |
| Renderer nicht installiert | 503 | `RUNTIME_UNAVAILABLE` |
| Queue voll oder Timeout | 503 | `SYSTEM_BUSY`, `Retry-After: 5` |
| Renderer-Fehler | 500 | `INTERNAL` |

`problem.reason` ist einer von `syntax`, `preprocessor`, `missing-callbacks`, `runtime-override`,
`callback-reference`, `unsupported-board`, `unsupported-statement`, `nested-return`, `too-large`, `target-missing`.
`targets` beginnt mit dem Sketch, danach die freien Funktionen (höchstens 64). Sind die Quellen unlesbar, steht nur der
Sketch darin.

## 7. Beziehung zum Tutor-Profil

Das Notationsprofil, die Renderer-Grenzen (SVG ≤ 2400 × 4000 px, ≤ 512 KiB, Schrift ≥ 14 px) und die Prüfung des
Bildes gelten unverändert. Prüfungen: `tests/server/services/tutor/uml/code-activity*.test.ts` (Builder, Gleichheit
mit dem Tutor, echter Renderer), `tests/server/routes/uml.routes.test.ts`, `e2e/code-activity-diagram.spec.ts`.
