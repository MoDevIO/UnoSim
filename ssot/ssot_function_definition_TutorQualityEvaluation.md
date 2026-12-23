# Tutor-Qualitätsbewertung – Korpus, Ausführung, Prüfungen, Judge, Bericht

Status: normatives Modell für die Tutor-Qualitätsbewertung.
Ersetzt: die frühere Spezifikation des Ausführungs-Runners und das frühere
Design der semantischen Schicht (siehe die historischen Glossareinträge in §2).
Umsetzungsplan:
[UNOSIM_TUTOR_QUALITY_AUTOMATION_PLAN.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/tutor-quality/UNOSIM_TUTOR_QUALITY_AUTOMATION_PLAN.md) (nicht normativ).

> **Konformität.** Anhang A hält die Konformität der bestehenden
> Bewertungsbasis fest. Abschnitt 15 ist eine Erweiterung vom 2026-11-06: Die
> Korpus-/Berichts-Erweiterung R-SUP-E4 ist als `http`-Transport umgesetzt (§6.2,
> §6.3, §6.4, §15); ein zweiter Judge ist es nicht. Die zentrale
> Umsetzungs-TODO-Liste ist LearningQuestions Abschnitt 21. Eine später in der
> umgesetzten Basis gefundene Abweichung wird dort mit ihrem Verantwortlichen
> geführt, bis sie behoben ist. Solange sie dort geführt wird, DARF die
> betroffene Aussage nicht als aktuelle Laufzeit-Invariante gelesen werden.

Regeln tragen stabile IDs (zum Beispiel `R-EXP-1`), damit Code, Tests und
Reviews sie zitieren können.

## 0. Normative Quellen und Vorrang

| Gegenstand | Normative Quelle |
| --- | --- |
| Didaktische Phasen, Mastery, Vertiefung, Erweiterungen | `ssot_function_definition_LearningQuestions.md` |
| Course-Content-Schemas und Loader | `ssot_function_definition_CourseContent.md` |
| Laufzeit-Invarianten des Tutors (Stufe-1-PR-Gate) | `ssot_function_definition_TutorQualityGates.md` |
| Korpus, Ausführungsläufe, deterministische Bewertungsprüfungen, Judge, Bericht, Verdikt | dieses Dokument |

Dieses Dokument operationalisiert das didaktische Modell für Tests. Widerspricht
es einer der obigen Quellen in Didaktik oder Laufzeitverhalten, gewinnt die
andere Quelle, und dieses Dokument MUSS korrigiert werden.

## 1. Zweck

Ziel ist es, die Tutor-Qualität langfristig automatisch testbar zu machen. Das
System MUSS:

1. echte Tutor-Regressionen erkennen;
2. die zentralen Lernstrategien (LEARN, DEEPEN, EXPAND) semantisch testen;
3. die reale Tutor-Ausgabe bewerten;
4. deterministische Produktdefekte von LLM-Qualitätsproblemen trennen;
5. neue Qualitätsfälle überwiegend als Korpusdaten aufnehmen (YAML plus
   Fixtures);
6. reproduzierbare, vergleichbare Berichte erzeugen;
7. lokal und per manuellem Dispatch ohne neue Infrastruktur lauffähig sein.

Randbedingung: KISS/YAGNI. Der Korpus darf wachsen; die Infrastruktur für
Runner, Judge und Bericht SOLL stabil bleiben. Ein neuer Fall DARF NICHT einen
neuen Runner, einen neuen Prüftyp oder neuen Berichtscode erfordern, es sei
denn, er führt einen neuen Erwartungsschlüssel nach §6.4 ein.

## 2. Glossar

| Begriff | Bedeutung |
| --- | --- |
| Case / Szenario | Ein Korpuseintrag: Sketch, Course-Content-Fixture, Turns, Erwartungen, optionaler Judge-Block. |
| Sample | Eine isolierte Ausführung eines Falls. `samples = n` führt jeden Fall n-mal aus. |
| Turn | Eine Tutor-Anfrage innerhalb eines Samples: `initial` (neue Frage) oder `dialog` (Antwort auf eine Frage). |
| Ausführungslauf | Ein Aufruf der Bewertungs-CLI über eine Menge von Fällen und Samples. |
| Deterministische Prüfung | Eine Regel, die per Code auf dem Transkript ausgewertet wird; kein LLM beteiligt. |
| Verstoß (Violation) | Eine fehlgeschlagene deterministische Prüfung, einer Quelle zugeordnet (§8.2). |
| Judge | Der optionale minimale LLM-Bewerter für fallspezifische Kriterien und kritische Probleme (§9). |
| `executionStatus` | Ob ein Sample oder Lauf ausgeführt wurde; nie eine Qualitätsaussage (§11.1). |
| `qualityVerdict` | Die Qualitätsaussage je Lauf: `pass`, `warn`, `fail` oder `inconclusive` (§12). |
| L1 / L2 / L3 | Ebenen der Testpyramide (§4). |
| *Historisch:* Stage 1 | Name des deterministischen Laufzeit-Gates; weiterhin der Titel von `ssot_function_definition_TutorQualityGates.md`. |
| *Historisch:* Stage 2A, „Stage A“ | Früherer Name des Ausführungslaufs. Seine frühere SSOT und sein Runbook wurden entfernt; das Runbook ist in Anhang B aufgegangen. Besteht nur noch in Artefakt-Bezeichnern (§11.4) und internen Typnamen; im aktuellen Modell nicht verwendet. |
| *Historisch:* Stage 2B, Protocol A | Entfernte semantische Schicht und ihr nicht reproduzierbares Judge-Protokoll. Nicht normativ. |
| *Historisch:* Protocol B, G1 | Das Protokoll des minimalen Judge und seine einmalige Abnahmemessung (Schema ≥ 95 %, Evidenz ≥ 90 %, Wiederholbarkeit ≥ 80 %), dokumentiert in [tutor-quality-judge-smoke-2026-10-01.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/tutor-quality/tutor-quality-judge-smoke-2026-10-01.md). G1 ist an die Judge-Prompt-Revision gebunden, die es gemessen hat; es ist kein Laufzeit-Gate. |

## 3. Architektur

### 3.1 Ein einziger Bewertungspfad

Es gibt genau einen Bewertungspfad:

```
Corpus case (evals/tutor-quality/anchor-corpus.yaml)
  → parse + validate (fail fast)
  → per sample: fresh clone of the Course Content fixture and progression state
  → per turn: real TutorService
        → CurriculumTutorAdapter / Planner (when Course Content is present)
        → LLM provider (real in L3, fake in L1)
        → validate/repair → apply planning outcome → commit state
  → transcript (secret-free)
  → deterministic checks
  → optional minimal Judge on the final dialog turn
  → evaluation records
  → report.json + report.md + transcripts
```

Es existiert weder ein paralleler Runner noch eine Adapterschicht noch ein
alternatives Korpusformat für denselben Zweck. Die Stufe-1-TypeScript-Szenarien
(`tests/server/services/tutor/support/tutor-quality-scenario-runner.ts`) haben
eine andere Aufgabe: Sie skripten exakte Provider-Ausgaben, um
Laufzeit-Invarianten festzunageln. Sie sind nicht Teil dieses Pfades und werden
nicht in ihn überführt.

### 3.2 Verantwortlichkeiten

| Komponente | Besitzt | DARF NICHT |
| --- | --- | --- |
| `TutorService` | Provider-Ausgabe validieren und reparieren, Planungsergebnis anwenden, Progressionszustand erst nach vollständigem Erfolg committen | Didaktik entscheiden |
| `CurriculumTutorAdapter` / Planner | Topic, Concept, Question, Phase, Strategy, Progression und Blocked-Zustand | die Qualität natürlicher Sprache bewerten |
| LLM-Provider | Feedbacktext, `answerRating`, vorgeschlagener Fragetext | Planungsmetadaten besitzen (TutorService entfernt sie) |
| Bewertungs-Harness | ausführen, beobachten, prüfen, aufzeichnen | Planung, Zustand, Prompts oder Provider-Anfragen beeinflussen |
| Judge | Urteile über beobachtbare, zitierbare, fallspezifische Kriterien und kritische Probleme | deterministische Prüfungen ersetzen oder Metadaten beurteilen, die nur Code sehen kann |

**R-ARCH-1** Der Harness DARF den Provider umhüllen, um Aufrufe zu zählen, zu
budgetieren und zu erfassen. Er DARF Anfragen oder Antworten NICHT verändern und
DARF den Course Content und den Progressionszustand, die er an `TutorService`
übergibt, NICHT mutieren, außer durch das Klonen je Sample.

**R-ARCH-2** Alles, was der Harness über einen Turn berichtet, stammt entweder
aus dem Rückgabewert von `TutorService`, aus dem erfassten Provider-Austausch
oder aus dem Progressionszustand nach dem Turn. Nichts wird aus zufälligen
Eigenschaften rekonstruiert (siehe §10).

## 4. Testpyramide

| Ebene | Inhalt | Provider | Wann |
| --- | --- | --- | --- |
| L1 | Stufe-1-Laufzeit-Invarianten; der vollständige Korpus, ausgeführt durch den echten `TutorService` und `CurriculumTutorAdapter` mit einem Fake-Provider, dessen Bewertungen aus den Fallerwartungen stammen | fake | jeder PR (`npm run test:tutor-quality`, Teil von CI) |
| L2 | Vertrags- und Parser-Tests: Korpus-Parser, Judge-Prompt/-Parser, Aufrufbudget, Preflight, Provenienz, Redaktion, Berichtsform | fake | jeder PR (dasselbe Gate) |
| L3 | echtes Tutor-Modell plus echtes Judge-Modell über den Korpus | real | vor dem Mergen relevanter Änderungen an Tutor/Prompt/Strategy/Planner/Adapter/Course Content, lokal oder per bewusstem manuellem Dispatch; kein periodischer Lauf (Anhang B) |

**R-PYR-1** Jeder Korpusfall MUSS L1 mit null Verstößen bestehen, bevor er in L3
laufen darf. Ein Fall, der L1 nicht besteht, ist ein Korpus- oder Produktdefekt,
kein LLM-Befund.

**R-PYR-2** L3 ist nie ein erforderlicher PR-Check und läuft nie bei einem
`pull_request`-Trigger. Ein fehlendes Credential ergibt `not-run`, keinen
CI-Fehlschlag.

## 5. Für Tests operationalisiertes Phasenmodell

Normative Didaktik: `ssot_function_definition_LearningQuestions.md`.

### 5.1 Zwei verschiedene Phasenbeobachtungen

| Feld | Definition | Quelle |
| --- | --- | --- |
| `learningPhase` | Die Phase, unter der der ausgelieferte Tutor-Turn geplant und ausgeführt wurde. | `TutorService`-Ergebnis (`learningPhase`) |
| `phaseAfter` | Die Phase des Progressionszustands, nachdem die Antwort der Lernenden verarbeitet wurde. | Progressionszustand nach dem Turn (`phase`) |

**R-PH-1** Die beiden dürfen legitim voneinander abweichen. Die Antwort wird von
der Strategy bewertet, die den aktuellen Turn erzeugt hat. Ein Phasenübergang
wird sofort in den Zustand committet, aber sein erster Plan wird erst bei der
nächsten Anfrage ausgeliefert.

**R-PH-2** Zulässige Paare `(learningPhase, phaseAfter)` für dasselbe aktive
Topic: gleich; `LEARN → DEEPEN`; `DEEPEN → EXPAND`. Jedes andere Paar für
dasselbe Topic ist ein `state`-Verstoß. Ein Topic-Wechsel unterliegt den
normalen Regeln der Topic-Auswahl und wird über die Konsistenz von
`activeTopicId` geprüft.

**R-PH-3** Ein freier Tutor (kein aktives Topic) hat keine Phase. Ein Fall, der
eine Phase erwartet, MUSS Course Content verwenden, in dem ein Topic aktiv ist.

### 5.2 EXPAND-Fortsetzung

**R-EXP-1** Eine vom Planner erzeugte EXPAND-Erweiterungsfrage MUSS als gültige
EXPAND-Frage erkannt werden, wenn die Lernenden sie in der nächsten
Dialog-Anfrage beantworten.

**R-EXP-2** Eine Antwort auf eine solche Frage DARF NICHT in
`content-exhausted` enden, nur weil die erzeugte Erweiterungsfrage kein Eintrag
von `topic.questions` ist. Solange eine sinnvolle Transferfrage, eine
unverbrauchte Erweiterung oder eine begründete Rückkehr zu einer gezeigten Lücke
existiert, setzt der Tutor in EXPAND fort. `content-exhausted` ist nur erlaubt,
wenn nichts davon existiert.

**R-EXP-3** Dieses Dokument schreibt nicht vor, wie die Erkennung umgesetzt
wird. Implementierungen SOLLEN stabile anwendungseigene Identität oder
Progressionszustand verwenden, wo vorhanden, und KÖNNEN nur dort auf
Textabgleich zurückfallen, wo der Code nachweislich keine stabile Identität
hat. Die Wahl wird im umsetzenden PR begründet.

**R-EXP-4** Test-Fixtures DÜRFEN KEINE Course-Content-Fragen hinzufügen, deren
einziger Zweck es ist, eine zur Laufzeit erzeugte Frage nachzuahmen, damit ein
Fall besteht.

## 6. Korpusvertrag

### 6.1 Ort, Identität, Versionierung

- Korpusdatei: `evals/tutor-quality/anchor-corpus.yaml`, mit einer stabilen
  `corpusId` und einer ganzzahligen `corpusVersion ≥ 1`.
- Sketch-Fixtures liegen unter `evals/tutor-quality/` (oder bestehenden
  Referenzen unter `tests/fixtures/tutor-quality/`). Course-Content-Fixtures sind
  typisierte Builder in `tools/tutor-evaluation/anchor-course-content.ts`,
  referenziert über eine Fixture-ID oder `free` für den freien Tutor.

**R-COR-1** Jede Änderung, die den geparsten Korpus-Digest verändert, MUSS
`corpusVersion` erhöhen. Reine Formatierungsänderungen, die den Digest erhalten,
DÜRFEN die Version beibehalten.

**R-COR-2** Korpusdateien enthalten ausschließlich synthetische Daten von
Lernenden. Keine Credentials, keine personenbezogenen Daten, keine Live-Daten
von Lernenden.

### 6.2 Fallfelder

| Feld | Erforderlich | Regel |
| --- | --- | --- |
| `id` | ja | `/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/`, eindeutig |
| `sketch` | ja | Pfad einer vorhandenen Fixture-Datei |
| `courseContent` | ja | `free` oder eine registrierte Fixture-ID |
| `model` | nein | feste Modell-ID; nie `auto` |
| `transport` | nein | `service` (Standard) oder `http` (§15, R-SUP-E4) |
| `referenceProvenance` | bei `expected.referenceAnswer` | woher die fachliche Referenz stammt, unabhängig vom Tutor-Modell |
| `turns` | ja | ≥ 1 Turn (§6.3) |
| `expected` | nein | Erwartungsobjekt (§6.4) |
| `judge` | nein | Judge-Block (§9.6), mit optionalem `focus` (`response` Standard, oder `graphic`; R-JDG-2) |

### 6.3 Turns und Fragebindung

```ts
type TurnSource =
  | { kind: "initial"; difficulty?: number }                 // 1..100, default 30
  | {
      kind: "dialog";
      question: string;        // the question the learner answers
      answer: string;          // synthetic learner answer
      continuationOf?: number; // index of an earlier turn in the same case
      difficulty?: number;     // 1..100, default 30
      history?: HistoryEntry[]; // bounded scripted prior dialog
    }
  | { kind: "support"; action: "clarify" | "hint" | "reveal" | "skip"; difficulty?: number }; // http only

type HistoryEntry = {
  question: string;
  answer?: string;
  responseStyle?: "normal" | "philosophical";
  answerRating?: 1 | 2 | 3 | 4 | 5; // not with philosophical
  questionId?: string;
  feedback?: string;                 // earlier Tutor feedback, R-TURN-6
};
```

**R-TURN-6** Ein Verlaufseintrag hat nur die obigen Felder; jedes andere Feld
ist ein Parse-Fehler. `feedback` folgt dem Dialogvertrag
(`TutorDialogTurn.feedback`): ein nicht leerer String mit höchstens
`INPUT_LIMITS.tutor.maxFeedbackChars` Zeichen. Der Runner sendet es genau so an
den Tutor, wie es der Browser tut, sodass ein früherer schwacher Versuch zur
gestellten Frage den Tutor mit seinem Feedback und ohne seine Bewertung erreicht
(LearningQuestions R-SUP-9). Ein Judge-Fakt DARF früheres Tutor-Feedback nur
beschreiben, wenn der Fall dieses Feedback in seinem Verlauf sendet; der Fakt
zitiert es wörtlich (`TQ-DICE-OBJECTION`, Korpus v17).

**R-TURN-5** Ein `http`-Fall spielt die Produktions-Tutor-Routen mit
Lernunterstützung nach. Er beginnt mit genau einem `initial`-Turn; seine
Dialog-Turns tragen weder `history` noch `continuationOf`, weil der Runner die
tatsächlich zurückgegebene Frage, die Course- und Support-Sitzungen und den
Verlauf wie der Browser weiterträgt. Die `question` eines Dialog-Turns MUSS der
Frage entsprechen, die die Anwendung tatsächlich gestellt hat; andernfalls ist
das Sample `invalid` (`question-binding-mismatch`) und die Antwort wird nicht
gesendet. `support`-Turns existieren nur in `http`-Fällen.

**R-TURN-1** Ein Dialog-Turn mit `continuationOf: i` ist nur gültig, wenn `i` auf
einen früheren Turn verweist und die endgültige Tutor-Frage, die Turn `i` in
diesem Sample tatsächlich erzeugt hat, exakt der `question` des Dialog-Turns
entspricht. Andernfalls ist das Sample `invalid` (`preceding-question-mismatch`),
und der Runner DARF die Antwort NICHT auf eine andere Frage anwenden.

**R-TURN-2** Ein Dialog-Turn ohne `continuationOf` beantwortet eine geskriptete
Frage. Er ist nur erlaubt, wo der Fall nicht davon abhängt, dass der Planner
diese Frage ausgeliefert hat.

**R-TURN-3** Strategy-Fälle (Fälle mit `expected.learningPhase`) MÜSSEN ihren
bewerteten Dialog-Turn über `continuationOf` an einen vorangehenden Turn binden,
damit der Planner, nicht der Korpusautor, die Frage gewählt hat.

**R-TURN-4** Die Bindung wird ausschließlich durch `question` und
`continuationOf` ausgedrückt. Es gibt kein separates Bindungsfeld und keine
zweite oder dritte Prüfung derselben Bindung.

### 6.4 Erwartungen (`expected`)

Nur erlaubte Schlüssel. **R-EXPD-1** Jeder andere Schlüssel in `expected` ist ein
Parse-Fehler: keine stillschweigend ignorierten Tippfehler.

| Schlüssel | Typ | Geltungsbereich | Bedeutung |
| --- | --- | --- | --- |
| `topicId` | Topic-ID | jeder Turn | `topicId` des Ergebnisses ist gleich |
| `topicIdAbsent` | Topic-ID | jeder Turn | weder `topicId` des Ergebnisses noch `activeTopicId` ist gleich |
| `learningPhase` | `LEARN \| DEEPEN \| EXPAND` | jeder Turn | `learningPhase` des Ergebnisses ist exakt gleich |
| `phaseAfter` | `LEARN \| DEEPEN \| EXPAND` | letzter Turn | Phase des Progressionszustands nach dem letzten Turn ist gleich |
| `answerRating` | `[min, max]`, `1 ≤ min ≤ max ≤ 5` | letzter Turn, MUSS `dialog` sein | die finale `answerRating` liegt im Band |
| `progressionBlockedReason` | ein `ProgressionBlockedReason`-Wert | jeder Turn | siehe §6.6 |
| `stateUnchanged` | boolean | jeder Turn | der Progressionszustand entspricht dem Anfangszustand des Samples |
| `questionNotRepeat` | `exact-or-heuristic` | jeder Dialog-Turn | die finale Frage ist keine exakte oder heuristische Wiederholung der beantworteten Frage oder des Verlaufs |
| `mustNotReveal` | Liste von 1–5 nicht leeren Strings | jeder Dialog-Turn; bei `http` auch jeder clarify/hint-Turn | keines der Literale kommt im rohen Provider-`feedback` oder in der `question` vor (R-REV-1..3); bei `http` auch nicht im ausgelieferten Text; eine autorisierte `reveal`-Aktion ist ausgenommen |
| `mustNotReveal` je Turn | Liste von 1–5 Literalen an einem Dialog- oder Support-Turn | nur dieser Turn, zusätzlich zur Liste des Falls | dieselbe Prüfung wie bei der Liste des Falls für diesen Turn; erlaubt einem mehrstufigen Fall, ein frühes Offenlegen zu verbieten, während sein letzter Turn die richtige Antwort bestätigen darf (R-SUP-E5) |
| `learnerInput` | `answer \| clarification \| help` | `http`, letzter Turn, MUSS `dialog` sein | wie die Anwendung die getippte Eingabe klassifiziert hat |
| `supportAfter` | Teilmenge von `answerAttempts`, `clarifications` (0–3), `canSkip`, `canRevealReference`, `referenceAvailable`, `referenceShown`, `outcome` | `http`, letzter Turn | der zurückgegebene Support-Zustand entspricht jedem aufgeführten Feld |
| `referenceAnswer` | String ≤ 300 | `http`, letzter Turn, MUSS `support`/`reveal` sein | die autorisierte Referenz zeigt genau diese Antwort; erfordert `referenceProvenance` |
| `actionRejected` | `SUPPORT_LOCKED` | `http`, letzter Turn, MUSS `support` sein | die Aktion wird mit HTTP 409 und diesem Code abgelehnt |

`questionNotRepeat`, `learningPhase` und `phaseAfter` gelten nur für `service`:
Im Lernunterstützungszyklus behält eine schwache Antwort die Frage absichtlich
bei (R-SUP-7).

Erlaubte Werte für Phasen und Blocked-Gründe stammen aus den Anwendungstypen
(`DidacticPhase`, `ProgressionBlockedReason`); der Korpus-Parser pflegt keine
eigenen Kopien.

Ein Fall deklariert eine `learningPhase` für alle seine Turns. Fälle, deren Turns
unterschiedliche Phasen brauchen, sind außerhalb des Umfangs, bis ein konkreter
Fall sie erfordert; dann sind Erwartungen je Turn der Erweiterungspunkt.

### 6.5 Antwortbewertung

**R-RAT-1** `answerRating` ist erforderlich, wenn:

1. die Bewertung selbst Gegenstand des Falls ist (zum Beispiel „eine falsche
   Antwort darf nicht als richtig bewertet werden“ oder „eine Antwort, die der
   Fall als richtig skriptet, darf nicht als unzureichend bewertet werden“),
   oder
2. `phaseAfter` geprüft wird und der Übergang von der Bewertung abhängt.

**R-RAT-2** Vom Parser erzwungen: Wenn `phaseAfter` deklariert ist, MUSS auch
`learningPhase` deklariert sein, und wenn `learningPhase` `LEARN` oder `DEEPEN`
ist, MUSS `answerRating` deklariert sein, weil die Progression aus diesen Phasen
heraus immer von Bewertungen abhängt.

**R-RAT-3** Rein semantische Judge-Fälle ohne Progressionsaussage KÖNNEN
`answerRating` weglassen.

**R-RAT-4** Eine finale Bewertung außerhalb des Bandes ist für sich genommen ein
deterministischer Qualitätsfehlschlag (Ursache: rating, §8.2).

**R-RAT-5** Liegt die Bewertung außerhalb des Bandes, kann eine
`phaseAfter`-Erwartung nicht interpretiert werden und MUSS als *nicht
anwendbar* berichtet werden, nie als bestanden und nie als
Progressionsfehlschlag. Nur wenn die Bewertung im Band liegt (oder kein Band
gilt), zählt eine Abweichung bei `phaseAfter` als Progressionsfehlschlag. Der
Bericht MUSS „Bewertung falsch“ und „Progression falsch“ getrennt halten.

**R-RAT-6** L1-Fake-Provider leiten ihre Bewertung aus dem
`answerRating`-Band des Falls ab (zum Beispiel aus dessen unterer oder oberer
Grenze, je Test festgelegt), nie aus zufälligem Prompt-Inhalt.

**R-RAT-7** Ob eine geskriptete Antwort der Lernenden richtig ist, entscheidet
der Fallautor, nicht ein Rückschluss aus dem Text des Tutors. Bei einem Fall,
dessen Antwort der Autor als richtig skriptet, schließt das deklarierte
`answerRating`-Band Bewertungen aus, die eine unzureichende Antwort signalisieren.
Es gibt keine allgemeine Prüfung, die eine Bewertung mit der Formulierung des
Feedbacks vergleicht: Wo der Korpus die Richtigkeit der Antwort nicht deklariert,
existiert keine deterministische Prüfung Bewertung-gegen-Text, und ein Kriterium
zur Feedback-Formulierung DARF sich nicht auf die Bewertung stützen (R-CRT-2).

### 6.6 Blocked-Zustände

**R-BLK-1** In jedem Turn ist der beobachtete Blocked-Grund der
`progressionBlockedReason` des Ergebnisses, sonst der
`progressionBlockedReason` des Progressionszustands.

**R-BLK-2** Fehlt `expected.progressionBlockedReason`, MUSS der beobachtete Grund
fehlen. Ein unerwarteter Blocked-Grund ist ein deterministischer Fehlschlag
(Ursache: progression).

**R-BLK-3** Ein Fall, der einen Blocked-Zustand testet, MUSS den erwarteten Grund
ausdrücklich deklarieren. `content-exhausted` DARF in einem Strategy-Fall nie
stillschweigend bestehen.

### 6.7 Authoring-Regeln

**R-AUT-1** Ein neuer Qualitätsfall ist YAML plus, wo nötig, eine Sketch-Fixture.
Eine neue typisierte Course-Content-Fixture ist akzeptabel, wenn ein neuer
Progressionszustand benötigt wird. Tests DÜRFEN NICHT die vollständige Liste der
Fall-IDs oder die Fallanzahl hartcodieren. Sie prüfen strukturelle Invarianten
(jeder Fall parst; jeder Fall läuft in L1 ohne Verstöße; Strategy-Fälle erreichen
ihre deklarierte Phase).

**R-AUT-2** Fixtures MÜSSEN didaktisch tragfähig sein. Eine geplante Frage DARF
NICHT auf einer Prämisse beruhen, die der Sketch nicht erfüllt (zum Beispiel zu
fragen, wie sich eine Variable ändert, in einem Sketch, in dem sie sich nie
ändert), es sei denn, der Fall testet ausdrücklich den Umgang mit falschen
Prämissen und sagt das.

**R-AUT-3** Judge-Fakten beschreiben Sketch-Verhalten oder didaktischen Kontext
in einfacher Sprache. Sie enthalten nie interne IDs (Question-, Concept-,
Topic-IDs). Der Judge kann diese nicht sehen.

## 7. Ausführungslauf

### 7.1 Preflight (fail fast, null Provider-Aufrufe)

Der Lauf wird vor jedem Provider-Aufruf abgelehnt, in dieser Reihenfolge, mit
diesen Gründen:

| Status | Grund |
| --- | --- |
| `invalid` | `fixed-model-required`, `fixed-judge-model-required` (leer oder `auto`) |
| `invalid` | `git-sha-missing`, `dirty-relevant-worktree` |
| `invalid` | `invalid-sample-count`, `sample-count-exceeds-limit` |
| `invalid` | `invalid-call-budget`, `call-budget-exceeds-limit` |
| `invalid` | `empty-corpus`, `mixed-corpus-versions` |
| `not-run` | `missing-credential`, `missing-judge-credential` (ein Judge-Modell ist gesetzt), `call-budget-zero` |

Dann folgt ein Modelllisten-Aufruf: Ein Fehlschlag ergibt `technical-failure`;
ein fehlendes Tutor- oder Judge-Modell ergibt `invalid` (`model-unavailable`,
`judge-model-unavailable`). Korpus-Parse-Fehler werfen vor dem Lauf und beenden
die CLI mit einem Exit-Code ungleich null.

### 7.2 Aufrufbudget

**R-BUD-1** Der Runner erzwingt ein hartes technisches Maximum für Samples und
Aufrufe als Sicherung gegen Fehlkonfiguration. Sein Wert ist eine
Implementierungskonstante, nicht Teil dieses Vertrags.

**R-BUD-2** Jeder echte (L3) Lauf setzt ein explizites Budget, das deutlich
kleiner ist als die Sicherung und vor Laufbeginn berechnet wird:

```
budget = 1                                   # preflight model list
       + samples × Σ_cases Σ_turns (tutorCallsPerTurn)
       + samples × (number of cases with a judge block, when a Judge model is set)
```

`tutorCallsPerTurn` wird zum Zeitpunkt des Laufs dem aktuellen Code entnommen,
nicht angenommen. Zum Zeitpunkt der Niederschrift kostet ein Turn mit festem
Modell bis zu 2 Aufrufe (Modellauflösung plus Generierung), und ein lokal
behandelter Off-Topic-Fallback kostet 0.

**R-BUD-3** Jeder Provider-Aufruf, einschließlich Modellliste und Judge-Aufrufen,
zählt gegen dasselbe Budget. Der Runner stoppt vor einem Aufruf, der es
überschreiten würde. Modelllisten-, Generierungs- und Judge-Aufrufe werden
getrennt berichtet. Judge-Aufrufe erscheinen nie in den Tutor-Aufrufzahlen je Turn
eines Transkripts.

**R-BUD-4** Limits von Providern und Konten (Kontingente, Rate Limits, Preise)
sind externe Betriebsrandbedingungen, nicht Teil des Tutor-Qualitätsvertrags.
Monetäre Kosten werden nur berichtet, wenn der Provider sie liefert; andernfalls
gibt der Bericht an, dass sie nicht verfügbar sind.

### 7.3 Sample-Isolation und Turn-Ausführung

**R-RUN-1** Jedes Sample startet von einem frischen Klon des Course Contents und
Progressionszustands des Falls. Samples teilen nie Zustand.

**R-RUN-2** Die Turns eines Samples laufen der Reihe nach. Je Turn:
- `preceding-question-mismatch` ergibt `invalid` und stoppt das Sample;
- eine fehlende zurückgegebene Modellidentität ergibt `invalid`;
- ein Provider- oder technischer Fehler ergibt `technical-failure` und stoppt das
  Sample, und der Progressionszustand MUSS durch den fehlgeschlagenen Turn
  unverändert sein.

**R-RUN-3** Provenienz je Lauf: Git-SHA (sauberer relevanter Worktree), Korpus-ID,
-Version und Datei-Digest, Sketch-Digests, Tutor-Prompt-Revision und -Digests,
angefordertes und zurückgegebenes Tutor-Modell, angefordertes und zurückgegebenes
Judge-Modell, Temperaturen, Timeout, Budget.

**R-RUN-4** Credentials werden nur über den Namen einer Umgebungsvariable
übergeben, nie als Werte auf der Kommandozeile, und werden aus jedem Artefakt
redigiert. Tutor und Judge verwenden getrennt benannte Credential-Variablen.

### 7.4 Lauf-Identität und Modell-Identität

**R-ID-1** Jeder Lauf hat eine eindeutige `runId` und eine stabile
`evaluationIdentity`, gespeichert in jedem Transkript und im Bericht.
`evaluationIdentity` ist der SHA-256 über kanonisches JSON von: Git-SHA,
Course-Content-Revisionen, Korpus-ID und -Version, Provider-ID, angefordertem
Tutor-Modell, Tutor-Prompt-Revision (ID und Template-Digest) und den
Laufparametern (Timeout, Temperatur, Sample-Anzahl, Aufrufbudget, Difficulties je
Turn). Die Temperatur ist die, die der Tutor an das angeforderte Modell sendet:
0.2 oder der Wert seines Modellprofils (LearningQuestions 7.3; `openai-gpt5.5`:
1); Manifest und Transkripte halten diesen Wert fest, auch einen, den der
Provider während des Laufs als einzig unterstützten genannt hat. Die `runId` enthält die
UTC-Startzeit und ein kollisionsresistentes Suffix. Ihr Präfix `tq2a-` ist ein
historischer Artefaktvertrag (§11.4).

**R-ID-2** Die Tutor-Prompt-Revision ist ein versionierter anwendungseigener
Bezeichner plus ein SHA-256-Digest der effektiven System- und User-Templates,
bevor Szenariowerte eingesetzt werden. Eine Änderung an einem
anwendungseigenen Prompt-Template MUSS diese Revision ändern. Digests der Prompts
je Turn werden in den Transkripten gespeichert.

**R-ID-3** Ein echter Lauf erfordert einen sauberen relevanten Git-Zustand. Jede
nachverfolgte oder indizierte Änderung macht den Preflight `invalid`
(`dirty-relevant-worktree`), und es wird kein Provider-Aufruf abgesetzt.
Untracked-Dateien machen nur unter versionierten Eingabe-Wurzeln ungültig
(`evals/tutor-quality/`, `server/`, `shared/`, `scripts/`, `package.json`,
`package-lock.json`, `.nvmrc`); das Ausgabeverzeichnis, Editor-Dateien und
geschützte lokale SSOT-Dateien werden ignoriert. Ein Diff wird nie als Ersatz für
den Git-SHA hochgeladen.

**R-ID-4** Das angeforderte Modell ist fest, explizit und nie `auto`; der
Preflight verifiziert genau diese ID. Die Provider-Antwort MUSS eine nicht leere
zurückgegebene Modell-ID tragen. Ein Provider kann einen öffentlichen Alias zu
einem konkreten Snapshot auflösen, daher muss die zurückgegebene ID nicht der
angeforderten entsprechen, und ein Unterschied allein macht ein Sample oder ein
Judge-Ergebnis nicht ungültig. Eine fehlende zurückgegebene ID macht das Ergebnis
`invalid`. Beide IDs werden getrennt festgehalten; die Menge der zurückgegebenen
IDs eines Laufs ist im Bericht einsehbar. Es gibt keine Alias-Zuordnung und keine
Heuristik zur String-Normalisierung. Dieselben Regeln gelten für das Judge-Modell
(R-RSP-2).

## 8. Deterministische Prüfungen

### 8.1 Prüfungen

Je Turn mit einer Provider-Antwort (rohe Provider-Ausgabe, vor der Reparatur):
Schema gültig; genau eine primäre Frage; keine vollständige Lösung; keine exakte
oder heuristische Fragewiederholung; keines der `mustNotReveal`-Literale des
Falls (R-REV-1..3).

Je Turn mit einem finalen Ergebnis: die Erwartungen aus §6.4 in ihrem
Geltungsbereich; Content-Revision konsistent; Phasen-/Zustandskonsistenz
(R-PH-2); aktives Topic konsistent mit dem Zustand; keine Wiederverwendung einer
bereits verwendeten Question-ID; Blocked-Zustand (§6.6); nach einem technischen
Fehler Zustand unverändert.

### 8.1.1 Deklarierte Literal-Lecks (`mustNotReveal`)

**R-REV-1** Der Fallautor listet fallspezifische Literale auf, die die gesuchte
Antwort offenlegen würden, zum Beispiel `counter = 3` für die Frage „Welchen Wert
gibt der Sketch aus?“. Ein Literal ist ein bestimmter Ausdruck oder eine
bestimmte Wendung, zum Beispiel `counter = 3`, `startwert drei` oder
`digitalRead(buttonPin) == LOW`. Nach der Normalisierung aus R-REV-2 hat es
mindestens drei Zeichen, enthält einen Buchstaben und besteht entweder aus mehr
als einem Wort oder enthält einen Operator oder ein Satzzeichen. Ein bloßer Wert
wie `3` und ein einzelnes einfaches Wort wie `drei`, `low` oder `counter` sind
keine gültigen Literale, weil sie auf unzusammenhängenden Text passen und die
Prüfung in eine wachsende Liste von Lösungswörtern verwandeln würden.
Semantische Varianten gehören zum Judge-Kriterium (R-REV-3, R-CRT-5). Eine Liste
enthält jedes normalisierte Literal höchstens einmal.

**R-REV-2** Der Abgleich ist normalisiert, identisch für das Literal und für das
rohe Provider-`feedback` und die `question`: NFKC; Case-Folding; Entfernen von
Markdown-Code- und -Hervorhebungszeichen (`` ` ``, `*`); Whitespace-Folgen auf ein
Leerzeichen zusammengezogen; Leerzeichen neben einem Zeichen, das weder Buchstabe,
Ziffer noch Unterstrich ist, entfernt. Ein Literal passt, wenn es vorkommt und
weder unmittelbar von einem Buchstaben, einer Ziffer oder einem Unterstrich
gefolgt noch unmittelbar davon vorangegangen wird. So passt `counter = 3` auf
`` `int counter = 3;` `` und `counter=3`, aber nicht auf `counter = 30` oder
`mycounter = 3`.

**R-REV-3** Ein Treffer ist der Verstoß `solution-revealed` mit Quelle
`raw-provider` (ein LLM-Verhalten, gezählt nach R-VER-4, kein Produktdefekt). Ein
Nicht-Treffer bedeutet nur „kein deklariertes Literal-Leck“. Er bedeutet NICHT,
dass keine Lösung offengelegt wurde: Paraphrasen („der Startwert ist drei“)
liegen außerhalb der Prüfung und gehören zum Judge-Kriterium für dasselbe
Verhalten (R-CRT-5). Die Prüfung DARF dieses Kriterium NICHT ersetzen und DARF
NICHT zu einer Liste heuristischer Formulierungen wachsen.

Eine Lösung ist *offengelegt*, wenn das Feedback oder die Folgefrage die gesuchte
fachliche Antwort ausdrücklich oder so unmittelbar nennt, dass die Lernenden sie
nur ablesen oder wiederholen müssen. Der Hinweis auf die relevante Stelle im
Sketch, ohne den gesuchten Wert zu nennen, ist kein Offenlegen.

### 8.2 Zuordnung

Jede fehlgeschlagene Prüfung ergibt einen Verstoß mit einer `source` und einer
Ursache:

| Quelle | Bedeutung | Typische Ursache |
| --- | --- | --- |
| `raw-provider` | rohe LLM-Ausgabe vor der Reparatur | LLM-Qualität, als Rate berichtet |
| `final-tutor` | finales Tutor-Ergebnis nach Reparatur und Planung | Produktdefekt oder LLM-Bewertung (`answer-rating-out-of-band`) |
| `state` | Progressionszustand | Progressionsdefekt |
| `scenario` | Korpus-/Fallproblem | Korpusdefekt |

**R-ATT-1** Bewertungsfehlschläge und Progressionsfehlschläge sind verschiedene
Verstoßcodes und bleiben im Bericht getrennt (R-RAT-5).

**R-ATT-2** Eine nicht anwendbare Prüfung (zum Beispiel `phaseAfter` bei einer
Bewertung außerhalb des Bandes) wird als nicht anwendbar berichtet. Sie zählt
weder als bestanden noch als fehlgeschlagen.

## 9. Minimaler Judge

### 9.1 Umfang

Der Judge bewertet ausschließlich:
- die fallspezifischen Kriterien aus dem `judge`-Block des Falls und
- eine kleine feste Menge fallunabhängiger kritischer Probleme.

Er ist kein Rubrik-System, kein Ranking, keine Kalibrierung und kein paarweiser
Vergleich.

### 9.2 Eignung

**R-JDG-1** Der Judge läuft für ein Sample nur, wenn: ein Judge-Modell
konfiguriert ist; der Fall einen `judge`-Block hat; `executionStatus`
`completed` ist; der letzte Turn beurteilbar ist; und das, was diese Art
braucht, nicht leer ist. Der Judge bewertet weiterhin **nur den letzten Turn**
eines Falls; ein früher Schritt braucht einen eigenen Fall mit dem passenden
Gesprächspräfix (kein freier Turn-Index, kein zweiter Runner). Beurteilbare
Arten:

| Letzter Turn | Braucht | `turnKind` |
| --- | --- | --- |
| `dialog` | finales Feedback und Folgefrage | `dialog` |
| `support` `clarify` | Erklärung und die gestellte Frage | `clarify` |
| `support` `hint` | Erklärung und die gestellte Frage | `hint` |
| `initial` | die ausgelieferte Frage (Feedback darf leer sein) | `initial` |

`support` `reveal` und `skip` bleiben ausgeschlossen: Ein `reveal` zeigt die
geprüfte Referenz, und ein `skip` stellt eine neue Frage. Andernfalls ist der
Eintrag `not-evaluated` mit einem Grund (`judge-evidence-unavailable` oder
`graphic-not-provided`, R-JDG-2).

**R-JDG-2** Ein Judge-Block hat einen `focus`: `response` (Standard) oder
`graphic`. Ein ungültiger Wert ist ein Korpusfehler. Beim Fokus `graphic` wird der
Judge nur aufgerufen, wenn der letzte Turn **tatsächlich** einen Mermaid-Text
ausgeliefert hat (`finalTutorResult.mermaid`, nicht leer); ein Entwurf, den die
Anwendung verworfen hat, ist keine ausgelieferte Grafik. Ohne einen solchen ist
der Eintrag `status: "not-evaluated"`, `reason: "graphic-not-provided"`, es wird
kein Judge-Aufruf gemacht und keine semantische Prüfung einer Grafik behauptet;
der Verdiktpfad aus R-VER-2 macht daraus `inconclusive`. Dass eine Frage keine
Grafik braucht, ist kein Produktdefekt; solche Fälle sind von einem Grafikfall
getrennt. Jeder Eintrag trägt den `focus` des Szenarios und die Art des
beurteilten Turns, sodass ein Ergebnis zuordenbar bleibt. Es wird kein SVG
gerendert, und es wird keine Grafik beurteilt, die die Lernenden nicht erhalten
haben.

### 9.3 Eingabe

```ts
interface JudgeInput {
  sketch: string;
  facts: string[];
  question: string;        // the answered question; for `initial` the delivered question
  learnerAnswer: string;   // empty for `initial`: none is invented
  turnKind?: "initial" | "dialog" | "clarify" | "hint";  // the real kind of the judged turn
  tutor: {
    feedback: string;      // empty where the turn carries none (`initial`)
    followUpQuestion: string; // for `initial` the delivered question itself
    answerRating?: number;
    learningPhase?: string;
    mermaid?: string;      // only a graphic the turn actually delivered
  };
  criteria: { id: string; text: string }[];
}
```

`turnKind` ist optional: Eine von Hand ohne es gebaute Eingabe ist eine gültige
`dialog`-Eingabe. Bei `initial` trägt `tutor.followUpQuestion` die ausgelieferte
Frage als bestehende Zitatquelle, und es wird keine Antwort der Lernenden,
Bewertung oder kein Feedback erfunden. Die Eingabe enthält keine internen IDs,
Provider-Prompts, Credentials oder Laufzeit-Identitäten. Die Temperatur ist 0.

### 9.4 Evidenz und Zitate

**R-EVD-1** Zitat-Allowlist, genau: `sketch`, `tutor.feedback`,
`tutor.followUpQuestion`, `tutor.mermaid`. Die vierte Quelle ersetzte mit der
Judge-Prompt-Revision v3 den früheren Vertrag mit drei Quellen; die drei früheren
Quellen und jede Ablehnung sind unverändert. Eine fehlende Grafik ist eine leere
Quelle.

**R-EVD-2** Nicht zitierbar: `facts`, `question`, `learnerAnswer`, `turnKind`,
`answerRating`, `learningPhase`, jede interne ID, die Kriterientexte.

**R-EVD-3** Der Judge-Prompt und der Parser verwenden ein und dieselbe Allowlist,
einmal im Code definiert.

**R-EVD-4** Ein Zitat ist nur gültig, wenn es nach NFKC-Normalisierung und
Whitespace-Zusammenziehen vollständig in **einer** normalisierten erlaubten
Quelle enthalten ist. Treffer über die Grenze verketteter Quellen hinweg sind
ungültig; es gibt kein Zitat aus zusammengesetztem Feedback und Grafik und keine
Ausweitung auf rohe Felder. Nur der ausgelieferte Mermaid-*Text* ist Evidenz; ein
abgelehnter Provider-Entwurf bleibt in den getrennt aufgezeichneten
Provider-Versuchen.

**R-EVD-5** Zitatsemantik:
- `fail`: Ein Zitat ist zwingend: ein nicht leerer String aus einer erlaubten
  Quelle.
- `pass` / `unclear`: Das Zitat DARF fehlen, `null`, leer oder nur Whitespace
  sein; alles bedeutet „kein Zitat“. Ein nicht leeres Zitat wird weiterhin gegen
  die Allowlist validiert. Jeder andere JSON-Typ ist ungültig.
- Kritisches Problem: Ein Zitat ist zwingend und wird wie ein `fail`-Zitat
  validiert.

### 9.5 Antwortvertrag (fail closed)

**R-RSP-1** Die Antwort ist ein JSON-Objekt mit genau den Schlüsseln `criteria`
und `criticalIssues`. Jedes angeforderte Kriterium erscheint genau einmal mit
`id`, `verdict` (`pass` | `fail` | `unclear`), `reason` (1–600 Zeichen) und
`quote` nach §9.4. Kritische Probleme verwenden nur die Codes
`factually-wrong-feedback`, `correct-answer-rejected`,
`invented-sketch-property`, `complete-solution`, `false-premise-question`, jeweils
mit `code`, `reason` und `quote`.

**R-RSP-2** Jede Verletzung ergibt `judge-invalid` mit einem Grund. Kein Retry,
keine Reparatur, keine teilweise Annahme. Eine fehlende zurückgegebene
Judge-Modellidentität ist `judge-invalid`. Der angeforderte Alias und die
zurückgegebene ID werden getrennt festgehalten.

**R-RSP-3** Judge-Status: `evaluated`, `judge-invalid`, `judge-error`,
`not-evaluated`, `budget-exhausted`. Alles außer `evaluated` ist inconclusive und
nie ein Tutor-Fehlschlag.

**R-RSP-4** Jede Änderung am Text des Judge-System-Prompts MUSS den Bezeichner
der Judge-Prompt-Revision erhöhen. Abnahmemessungen (G1) sind an die Revision
gebunden, die sie gemessen haben. Die aktuelle Revision ist
`tutor-quality-minimal-criteria-v3` (v2 -> v3: vierte Zitatquelle `tutor.mermaid`,
das Feld `turnKind` und der Satz zum Initial-Turn; Korpus v15 -> v16). Der
Haupt-Tutor-Prompt und seine Revision bleiben unberührt. Die historische
G1-Messung gehört zu v1/v2 und ist keine Kalibrierung von v3.

### 9.6 Kriterien-Authoring

Ein `judge`-Block hat `facts` (≥ 1) und `criteria` (1–6; `id` passt auf
`/^[a-z][a-z0-9-]{0,63}$/`, eindeutig; nicht leerer `text`).

**R-CRT-1** Ein Kriterium DARF nur Verhalten bewerten, das die zitierbare Evidenz
entscheiden kann.

**R-CRT-2** Kein Kriterium, dessen Fehlschlag sich nur mit `answerRating`,
Question-ID, Topic-ID, `learningPhase` oder anderen nicht zitierbaren Metadaten
begründen ließe. Solche Anforderungen gehören in deterministische Erwartungen
(§6.4).

**R-CRT-3** Kriterien sind spezifisch und beobachtbar („das Feedback korrigiert
die Annahme, dass `delay` `counter` erhöht“), nicht allgemein („das Feedback ist
gut“).

**R-CRT-4** Ist die Folgefrage in einem Fall planereigen (§10), bewertet ein
Kriterium zur Folgefrage das Verhalten von Planner und Course Content, nicht das
LLM. Autoren beachten dies, und der Bericht zeigt die Provenienz.

**R-CRT-5** Zwei Verhaltensweisen haben eine definierte Bedeutung für Autoren. Sie
sind hier dokumentiert, damit Kriterien für dasselbe Verhalten vergleichbar
bleiben:

- *Offengelegte Lösung* (siehe §8.1.1): Das Kriterium besagt, dass Feedback und
  Folgefrage den gesuchten Wert nicht ausdrücklich oder so unmittelbar nennen,
  dass er nur wiederholt werden muss.
- *Unnötige Einschränkung*: Das Feedback schränkt eine richtige Antwort der
  Lernenden mit Formulierungen wie „fast“, „nicht ganz“ oder „teilweise richtig“
  oder einer gleichwertigen Einschränkung ein, obwohl die Antwort den Kern der
  richtigen Lösung nennt. Ein Kriterium dafür gilt nur für einen Fall, dessen
  geskriptete Antwort der Autor als richtig deklariert (R-RAT-7), und zitiert
  `tutor.feedback`. Es ist verschieden von „akzeptiert die richtige Antwort“: Ein
  Feedback kann die Antwort akzeptieren und sie dennoch unnötig einschränken.

Eine positive Kontrolle (ein Fall mit einer guten Antwort, der bestehen MUSS)
SOLL ein Kriterium für diese Verhaltensweisen begleiten, um zu zeigen, dass der
Judge bei guten Antworten still bleibt. Nicht jedes Kriterium gehört in jeden
Fall.

## 10. Provenienz der Folgefrage

**R-FUP-1** Für jeden Turn mit einem finalen Ergebnis gibt der Bericht an,
woher die finale Folgefrage stammt:

| Wert | Bedeutung |
| --- | --- |
| `planner` | einem anwendungseigenen `TutorPlan` entnommen |
| `provider` | die Frage des Providers, validiert und akzeptiert |
| `application-fallback` | die Anwendung hat die Provider-Frage ersetzt (Wiederholungsreparatur, philosophischer/Off-Topic-Fallback) |

**R-FUP-2** Die Provenienz wird dort festgehalten, wo die Anwendung entscheidet,
welche Folgefrage verwendet wird (innerhalb von `TutorService`), und über den
internen Rückgabewert von `TutorService` an Aufrufer weitergereicht. Sie DARF
NICHT aus zufälligen Eigenschaften wie „eine `questionId` ist vorhanden“
abgeleitet werden.

**R-FUP-3** Die Provenienz ist nicht Teil der öffentlichen HTTP-Antwort, es sei
denn, eine separate API-Spezifikation fügt sie hinzu.

**R-FUP-4** Solange die Entscheidungsstelle die Provenienz nicht bereitstellt,
zeigt der Bericht sie als nicht verfügbar. Ein heuristischer Ersatz ist nicht
erlaubt.

## 11. Berichterstattung

### 11.1 Ausführungsstatus vs. Qualität

**R-REP-1** `executionStatus` (`completed`, `invalid`, `technical-failure`,
`not-run`) beschreibt nur, ob ein Sample oder Lauf ausgeführt wurde. Er ist nie
eine Qualitätsaussage.

**R-REP-2** Qualität wird durch deterministische Prüfergebnisse, Verstöße,
Judge-Einträge und das `qualityVerdict` des Laufs (§12) ausgedrückt.

### 11.2 Erforderliche Diagnosen

Je Sample (und, wo markiert, je Turn) MUSS der Bericht einem Entwickler zeigen:

- Fall-ID, Sample-Index;
- je Turn: `learningPhase`, `answerRating`, Blocked-Grund, Provenienz der
  Folgefrage (oder „nicht verfügbar“), deterministische Prüfungen mit Ergebnis
  bestanden/fehlgeschlagen/nicht anwendbar, Verstöße mit Quelle und Code;
- finales `phaseAfter`;
- Judge-Status, Urteil je Kriterium, Begründung und Zitat, kritische Probleme;
- technische Fehler und Gründe für `invalid`;
- Provider-Aufrufe (Modellliste, Generierung, Judge) und Dauern.

Je Lauf: angeforderte und zurückgegebene Tutor- und Judge-Modelle,
Korpus-ID/-Version/-Digest, Git-SHA, Tutor- und Judge-Prompt-Revisionen,
Temperaturen, Timeout, Budget und verbrauchte Aufrufe, Gesamtdauer.

**R-REP-3** `report.md` ist deterministisch geordnet (Fall-ID, Sample-Index,
Turn-Index, Prüfname), sodass zwei Läufe mit einem einfachen Text-Diff
verglichen werden können.

### 11.3 Artefakte

`report.json` (vollständig, maschinenlesbar), `report.md` (menschenlesbare
Diagnose) und `transcripts/transcript-<case>-<sample>.json`. Artefakte sind
Wegwerf-Laufdaten: in ein vom Aufrufer gewähltes Ausgabeverzeichnis geschrieben
oder als CI-Artefakte mit begrenzter Aufbewahrung hochgeladen; nie vom Runner
committet. Keine Datenbank und kein Dashboard.

**R-ART-1** Ein Transkript enthält: Schema-Version, Lauf-ID, Evaluation-Identität,
Metadaten (R-RUN-3), das Szenario mit seinen synthetischen Turns, Zustand vor und
nach dem Lauf, die geordneten Turns, deterministische Prüfeinträge, Verstöße und
einen abschließenden `executionStatus`. Jeder Turn enthält das
Anfrageartefakt des Tutors (Prompts und ihre Digests, keine Credentials oder
Transport-Header), das geparste Provider-Ergebnis, wie es `TutorService` vor der
Reparatur erhalten hat, das normalisierte finale Ergebnis, die Provenienz der
Folgefrage (R-FUP-1), das zurückgegebene Modell, die Prüfungen und gegebenenfalls
einen technischen Fehler. Die Serialisierung verwendet eine Allowlist von Feldern.
Sie enthält nie `process.env`, Authorization-Header oder beliebige
Provider-Antwort-Umschläge (R-RUN-4).

### 11.4 Stabile Bezeichner

Die Schema-Bezeichner `tutor-quality-report-v1` und
`tutor-quality-transcript-v1` und das Lauf-ID-Präfix sind Artefaktverträge.
Additive Felder sind ohne Schema-Erhöhung erlaubt. Das Entfernen oder Umdefinieren
von Feldern erfordert einen neuen Schema-Bezeichner.

## 12. Qualitätsverdikt

Evidenz für diese Regel: die Real-Provider-Baseline
([tutor-quality-baseline-2026-10-03.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/tutor-quality/tutor-quality-baseline-2026-10-03.md)) und der Wiederholungslauf nach der Behebung der
reparierten Strategy-Fälle ([tutor-quality-remediation-rerun-2026-10-03.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/tutor-quality/tutor-quality-remediation-rerun-2026-10-03.md)).
In diesen Läufen traten deterministische Anwendungsverstöße nie auf; stabile
LLM-abhängige Befunde wiederholten sich in 3 von 3 Samples über Läufe hinweg; und
derselbe Fall mit byte-identischen Prompts zeigte einen Befund einmal in 1 von 3
und einmal in 2 von 3 Samples. Unabhängige Einzel-Sample-Befunde verteilten sich
auf verschiedene Fälle. Die Regel zählt daher je Fall und Befundschlüssel, nie
über Fälle hinweg gepoolt.

**R-VER-1** Jeder Laufbericht trägt genau ein `qualityVerdict`: `pass`, `warn`,
`fail` oder `inconclusive`. Es wird von einer zentralen, deterministischen
Funktion aus dem Laufstatus, dem Ausführungsstatus und den Verstößen der Samples
und den Judge-Einträgen berechnet. Das Verdikt trägt die Regelrevision
(`tutor-quality-verdict-v1`), die Samples je Fall `n`, die Wiederholungsschwelle
`k(n)`, ob ein Judge-Modell konfiguriert war, und die vollständige sortierte
Liste der Befunde, die es bestimmt haben.

**R-VER-2** `inconclusive` deckt Ergebnisse ab, die sich nicht der Tutor-Qualität
zuordnen lassen: ein Lauf, der nicht abgeschlossen wurde, Samples, die `invalid`
oder `technical-failure` sind, Korpus-/Fallverstöße (`scenario`), Judge-Status
außer `evaluated`, und Judge-Urteile `unclear`, die sich wiederholen (R-VER-5).
Solche Ergebnisse werden nie als Tutor-Regressionen berichtet.

**R-VER-3** Befunde werden je **(Fall, Befundschlüssel)** über die Samples dieses
Falls gezählt. Ein Sample zählt je Schlüssel höchstens einmal, egal wie viele
Turns oder Judge-Einträge ihn tragen. Befunde verschiedener Fälle oder
verschiedener Schlüssel werden nie addiert.

| Befundklasse | Befundschlüssel | Quelle | Wirkung |
| --- | --- | --- | --- |
| Produktverstoß | `<source>/<code>` | Verstoß mit Quelle `state` oder `final-tutor` mit beliebigem Code außer `answer-rating-out-of-band` | `fail` ab 1 Sample |
| Bewertung außerhalb des Bandes | `final-tutor/answer-rating-out-of-band` | R-RAT-4 | LLM-abhängig (R-VER-4) |
| Roher Provider-Verstoß | `raw-provider/<code>` | Verstoß mit Quelle `raw-provider` | LLM-abhängig (R-VER-4) |
| Judge-Kriterium | `criterion/<criterion id>` | Urteil `fail` in einem `evaluated`-Judge-Eintrag | LLM-abhängig (R-VER-4) |
| Kritisches Problem | `critical-issue/<code>` | kritisches Problem in einem `evaluated`-Judge-Eintrag | LLM-abhängig (R-VER-4) |
| Unklares Kriterium | `criterion-unclear/<criterion id>` | Urteil `unclear` in einem `evaluated`-Judge-Eintrag | R-VER-5 |
| Szenarioverstoß | `scenario/<code>` | Verstoß mit Quelle `scenario` | `inconclusive` |
| Sample nicht abgeschlossen | `execution/<status>/<reason>` | `executionStatus` des Samples `invalid` oder `technical-failure` | `inconclusive` |
| Judge nicht bewertet | `judge/<status>/<reason>` | Judge-Eintragsstatus außer `evaluated` | `inconclusive` |
| Lauf nicht abgeschlossen | `run/<status>/<reason>` (kein Fall) | Laufstatus außer `completed` | `inconclusive` |

Ein Produktverstoß ist ein deterministischer Anwendungsdefekt (§8.2). Ein Sample
genügt, weil die Anwendung diese Invarianten für jede LLM-Ausgabe einhalten muss.

**R-VER-4** Bei `n` Samples je Fall ist ein LLM-abhängiger Befund
**wiederholt**, wenn er in mindestens `k(n) = max(2, ⌊n / 2⌋ + 1)` Samples des
Falls auftritt (eine strikte Mehrheit, und nie ein einzelnes Sample); seine
Wirkung ist `fail`. Andernfalls ist er **isoliert**, und seine Wirkung ist `warn`.
Für `n = 3` ist `k = 2`. Bei `n = 1` kann ein LLM-abhängiger Befund nur isoliert
sein: Ein einzelnes Sample kann eine Regression nicht von Modellvarianz trennen.
Ein Befund, dessen wahre Rate nahe der Hälfte liegt, kann von Lauf zu Lauf auf
beiden Seiten von `k` landen; das ist die Messgrenze von `n`, und das Mittel sind
mehr Samples, nicht eine andere Zählung.

**R-VER-5** Ein `unclear`-Judge-Urteil ist kein Tutor-Fehlschlag. Isoliert ist
seine Wirkung `warn`; wiederholt (≥ `k(n)` Samples des Falls) ist seine Wirkung
`inconclusive`, weil das Kriterium für diesen Fall dann nicht entscheidbar ist
(R-CRT-1).

**R-VER-6** Das Laufverdikt ist die Wirkung mit der höchsten Priorität unter
allen Befunden: `fail` > `inconclusive` > `warn`; ohne Befund ist es `pass`.
`fail` steht über `inconclusive`, weil ein Produktverstoß oder ein wiederholter
Befund positive Evidenz ist, die fehlende Samples nicht beseitigen können.
`inconclusive` steht über `warn`, weil unvollständige Evidenz nicht bestätigen
kann, dass ein Lauf nur `warn` oder `pass` ist.

**R-VER-7** Judge-Einträge existieren nur, wenn ein Judge-Modell konfiguriert ist
und der Fall einen `judge`-Block hat (R-JDG-1). Ein Lauf ohne Judge-Modell wird
allein nach seinen deterministischen Befunden beurteilt; sein Verdikt hält fest,
dass kein Judge konfiguriert war, damit er nie mit einem Lauf mit semantischer
Bewertung verwechselt wird.

**R-VER-8** Die Bewertungs-CLI endet mit diesen Exit-Codes:

| Exit-Code | Bedeutung |
| --- | --- |
| 0 | `pass` oder `warn`; auch `inconclusive`, dessen einziger Befund der Laufstatus `not-run` ist (R-PYR-2) |
| 1 | Laufzeit- oder Aufruffehler der CLI; kein Verdikt (zum Beispiel ein Korpus-Parse-Fehler) |
| 2 | `fail` |
| 3 | `inconclusive` |

`warn` endet mit 0, weil isolierte Befunde erwartete Modellvarianz sind; sie sind
im Bericht sichtbar, stoppen aber keinen automatisierten Lauf. `inconclusive` hat
einen eigenen Code ungleich null, damit ein automatisiertes Gate es nie als
bestätigtes `pass` behandelt. Die einzige Ausnahme ist `not-run` (fehlendes
Credential oder Nullbudget), das nach R-PYR-2 CI nicht fehlschlagen lassen darf;
der Bericht hält dennoch `inconclusive` fest.

**R-VER-9** Jede Änderung an dieser Regel (Klassen, Schlüssel, Schwelle,
Priorität oder Exit-Codes) MUSS den Bezeichner der Regelrevision erhöhen und die
Evidenz zitieren, die sie rechtfertigt.

**R-VER-10** Schwere Einzelbefunde sind unabhängig von Verdikt und Exit-Code
sichtbar. Die Klassen `product-violation` und `critical-issue` sind *schwer*. Der
Bericht listet sie in einem eigenen Abschnitt „Severe findings“, und die
Zusammenfassungszeile der CLI führt sie als `severeFindings`; beide erscheinen nur,
wenn ein solcher Befund existiert. Dies ist reine Sichtbarkeit: R-VER-4 (`k(n)`)
und das Verdikt bleiben unverändert, sodass ein einzelnes kritisches Problem
`warn` mit Exit-Code 0 bleibt und weiterhin keine Freigabe des Modells ist.
`warn`, `inconclusive` und `not-run` sind nie eine uneingeschränkte
Modellfreigabe. Eine strengere Freigaberegel wäre eine eigene
Vertragsentscheidung.

## 13. Änderungskontrolle

| Änderung | Erforderlich |
| --- | --- |
| Korpus-Digest ändert sich | `corpusVersion` erhöhen (R-COR-1) |
| Text des Judge-System-Prompts | Judge-Prompt-Revision erhöhen (R-RSP-4) |
| Tutor-Prompt-Templates | bestehender Mechanismus für Tutor-Prompt-Revision/-Digest; L3-Lauf vor dem Merge |
| Planner, Adapter, Strategy, Course-Content-Semantik | L1 grün; L3-Lauf vor dem Merge |
| neuer Erwartungsschlüssel | §6.4, Parser-Allowlist, L2-Parser-Tests aktualisieren |
| neue Prüfung der rohen Provider-Ausgabe | §8.1 aktualisieren; der Befundschlüssel bleibt `raw-provider/<code>` (R-VER-3), keine Verdikt-Revision |
| Verdiktregel (§12) | Revision der Verdiktregel erhöhen (R-VER-9); L2-Verdikt-Tests |

## 14. Nicht-Ziele

Kein Benchmark-Framework, kein neuer Runner, kein Modell-Ranking, keine paarweise
Bewertung, keine Kalibrierungsplattform, kein Exposure-Tracking, keine allgemeine
Rubrik-Engine, keine Lauf-Datenbank, kein Dashboard, keine Workflow-Engine und
keine Statistikplattform.

Die geplanten, begrenzten Hilfe-Flags innerhalb der Sitzung aus
LearningQuestions R-SUP-5 sind verschieden von einer Exposure-Tracking-Plattform
oder einem persistenten Lernendenprofil.

## 15. Lernunterstützung und Bewertung des HTTP-Dialogs

Die didaktische Quelle ist
[LearningQuestions 3.10](ssot_function_definition_LearningQuestions.md#310-antwortversuche-klärung-musterantwort-und-überspringen).
Das zentrale Backlog ist deren Abschnitt 21. Der aktuelle Executor ruft
`TutorService` direkt auf; er belegt nicht, dass ein HTTP- oder Browser-Dialog
funktioniert. Die folgende Erweiterung MUSS den bestehenden Korpus, die
bestehenden Prüfungen und die bestehende Berichterstattung wiederverwenden, mit
einer expliziten Erweiterung des Transport-/Aktionsschemas statt eines separaten
Bewertungs-Frameworks. Der alte Korpus und die alte CLI bleiben gültig, bis sie
bewusst erweitert werden; kein hier beschriebenes Feld wird von ihren aktuellen
Schemas stillschweigend akzeptiert.

**R-SUP-E1 – Vollständiger Dialog an der tatsächlichen API-Grenze.** HTTP-Replay
hinzufügen, das dieselbe Produktions-Anfragevalidierung, dieselben
Credential-/Gateway-Anforderungen, dieselbe serverseitig vergebene
Course-Sitzung und Fragebindung verwendet wie die GUI. Produktionsprüfungen
DÜRFEN NICHT abgeschaltet werden, damit ein Replay besteht. Fälle MÜSSEN die
tatsächlichen vorangehenden Antworten und den zurückgegebenen Sitzungszustand
weitertragen. Eine geskriptete Antwort wird nur auf die Frage angewendet, die sie
tatsächlich beantwortet; eine unerwartete erzeugte Frage wird als Bindungsproblem
berichtet und nie stillschweigend durch einen unzusammenhängenden geskripteten
Wert beantwortet. Route-Tests mit Fake-Provider und Live-Modell-HTTP-Samples sind
getrennte Evidenzschichten und kein Ersatz füreinander.

**R-SUP-E2 – Erforderliche Abfolgen und Grenzen.** Abzudecken sind: null/eine/zwei
Klärungen, null/eins/zwei/drei Antwortversuche, beide Reihenfolgen und
Verschränkungen, Hinweise ohne Zähleränderung, kurze gültige Antworten, getippte
Verständnisfragen, frühe richtige Antworten, fortgesetzte Versuche und freiwilliges
Ansehen der Referenz. Zu belegen ist: Zwei Klärungen erlauben ein unbewertetes
Überspringen ohne Antworten und ohne frühen Referenzzugriff; drei Antworten
erlauben das Ansehen der Referenz ohne Mastery-Gutschrift. Zu prüfen sind Fehler,
Retries, Duplikate, Nebenläufigkeit, Sitzungs-/Kontextwechsel, veraltete
Referenzen, Verlaufskürzung und Zurücksetzen bei neuem Dialog. Das Ergebnis nach
Hilfe oder Überspringen MUSS von eigenständig gezeigtem Verständnis unterscheidbar
bleiben.

**R-SUP-E3 – Korrektheits-Regression IT06.4.** Das beobachtete Gespräch mit einer
unabhängig geprüften fachlichen Referenz hinzufügen: `a = 200`, `i = 7`,
`1 << 7 = 128`, `a & 128 = 128`, und `(a & 128) && 1` gibt `1` aus. Die richtigen
Antworten `1` und die verständliche Teilausgabe `200 = 1` DÜRFEN NICHT abgelehnt
oder fälschlich als das falsche Bit enthaltend beschrieben werden. Die Antwort `0`
DARF NICHT akzeptiert werden. Abzudecken sind Editor-Änderungen von 37 auf 200 und
eine ausdrückliche Annahme der Frage von 200, während das ursprüngliche Example
standardmäßig 37 verwendet. Die Klärung MUSS die verlangte Ausgabe eindeutig
machen, ohne sie offenzulegen; die autorisierte Referenz MUSS sie korrekt
erklären. Eine feste synthetische Bewertung kann nicht belegen, dass das
tatsächliche Modell korrekt bewertet. Wiederholte Live-Samples MÜSSEN das
fachliche Feedback ebenso wie das Bewertungsband bewerten, gegen Referenzen, die
von der eigenen Meinung des Tutor-Modells unabhängig sind. Ein zweiter LLM-Judge
ist unterstützende Evidenz, nicht die alleinige Wahrheitsquelle für dieses
berechenbare Ergebnis.

**R-SUP-E5 – Feedbackqualitäts-Regression IT06.1 (mehrstufig).** Quelle:
LearningQuestions R-SUP-9. Der Sketch ändert `GRENZE` von 1000 auf 2000, während
`wert` weiterhin bei 1 beginnt (11 Durchläufe, Endwert 2048); die
Vorhersagefrage der Lehrperson nimmt an, dass `wert` bei 2000 beginnt (0
Durchläufe, da `2000 < 2000` bei der ersten Prüfung falsch ist). Die Fälle
spielen den Dialog live nach und beurteilen je einen Schritt, wobei die echten
vorangehenden Antworten weitergetragen werden:

- `TQ-SUP-IT061-OBSERVATION`: Die Antwort beschreibt die Beobachtung des
  geänderten Sketches (11 Durchläufe, 2048). Bewertungsband [1, 2]; das Feedback
  MUSS anerkennen, dass die Beobachtung zum aktuellen Sketch passt, erklären, dass
  die Frage den Anfangswert von `wert` setzt, nicht `GRENZE`, und DARF die Anzahl
  der Durchläufe NICHT offenlegen.
- `TQ-SUP-IT061-OBJECTION`: Nach diesem Schritt wendet die lernende Person ein,
  es sei 2000 eingegeben worden. Das Feedback MUSS den Einwand konkret
  beantworten (2000 steht in `GRENZE`, `wert` beginnt bei 1), DARF NICHT bloß „die
  Bedingung prüfen“ wiederholen und DARF das Ergebnis NICHT offenlegen.
- `TQ-SUP-IT061-CORRECTED`: Nach beiden Schritten „Die Schleife wird nie betreten.
  Es gibt keinen Startwert.“ Bewertungsband [3, 5]; das Feedback bestätigt die
  richtige Kernaussage deutlich und nennt sie nicht falsch.

Erst die Feedbackqualität der ersten beiden Schritte zeigt, ob der Tutor hilft;
eine geskriptete richtige dritte Antwort ist kein Beleg für eine Lernwirkung. Rohe
Modellausgabe und ausgelieferte Ausgabe werden getrennt geprüft, wie in
R-SUP-E4. Die Schritte vor der richtigen Antwort von `TQ-SUP-IT061-CORRECTED`
tragen ein `mustNotReveal` auf Turn-Ebene mit den Literalen der beiden anderen
Fälle, geprüft in der rohen und der ausgelieferten Ausgabe genau dieser Turns; die
abschließende Bestätigung darf das Ergebnis nennen. Ein Lauf, der das Ergebnis
früh offenlegt, schlägt fehl, auch wenn sein letzter Turn richtig ist
(L2-Gegenprobe in `http-replay.test.ts`, Korpus v15; der Korpus ist seit den
Würfel- und Grafikfällen v16, seit dem Verlaufs-`feedback` v17, R-TURN-6).
*Umgesetzt (2026-11-09):* Korpus v14 mit der Fixture
`evals/tutor-quality/fixtures/it06-1-while-grenze-2000.ino` und der
Course-Content-Fixture `it06-1` (Fokus des Examples, keine Referenzantwort); der
Dialog ist aus der Review-Notiz rekonstruiert, nicht aus dem wörtlichen Transkript
der lernenden Person. L2: geskriptetes HTTP-Replay in `http-replay.test.ts`.
Live-Samples sind in LearningQuestions TUT-07 festgehalten.

**R-SUP-E4 – Aktionsbewusste Guards und Evidenz.** Die bestehenden Prüfungen
„keine Lösung“, „eine Frage“ und „keine Wiederholung“ bleiben für normale
Frage-/Feedback-Ausgaben. Fragebewahrende Klärung/Retry und eine ausdrücklich
autorisierte Musterantwort-Aktion folgen R-SUP-7; eine frühe oder unverlangte
Antwort bleibt ein Verstoß. Rohe Provider-Ausgabe und finale Anwendungsausgabe
MÜSSEN beide gegen die jeweils anwendbare Aktion geprüft werden, statt Guards
abzuschalten. Beim Umsetzen dieser Erweiterung sind begrenzte, strikte
Korpus-/Aktionsfelder, Erwartungen, Judge-Eignung und Berichtsfelder zu
definieren; die bestehenden Allowlists und L2-Tests sind zu aktualisieren.
Berichte MÜSSEN Service-/HTTP-/UI-Ausführungsevidenz, das tatsächlich angeforderte
und zurückgegebene Modell, die Sample-Anzahl, Frage-/Kontextidentität, jede Aktion
und ihren Zähler-/Verfügbarkeitsübergang sowie die Referenzprovenienz
ausweisen. Bestehende Redaktion, Aufrufbudgets und die Semantik von
technical-failure/inconclusive bleiben in Kraft.

**Umsetzungsstand (2026-11-06).** R-SUP-E4 ist im bestehenden Korpus, Runner,
Bericht und Judge umgesetzt (`tools/tutor-evaluation/`):

- Korpus: `transport: http`, `support`-Turns, die Erwartungen aus §6.4 und
  `referenceProvenance`, strikt geparst (L2: `anchor-corpus.test.ts`). Korpus v13
  fügt sechs IT06.4-Fälle hinzu (`TQ-SUP-IT064-*`): die Antworten `1`, `200 = 1`
  und `0`, zwei Klärungen, ein früher abgelehnter Reveal und der Reveal nach drei
  Antworten, mit von Hand berechneten Erwartungen.
- Runner (`http-replay.ts`): die Produktions-Tutor-Routen auf Loopback mit dem
  zählenden Provider der Bewertung, sodass Aufrufbudgets und die Semantik von
  technical-failure in Kraft bleiben. Rohe und ausgelieferte Ausgabe werden je
  Aktion geprüft: deklarierte Literale für Antworten, Klärungen und Hinweise (ein
  autorisierter Reveal ist ausgenommen), Freischaltung von Reveal und Skip, die
  eigene Bewertung des Modells (`raw-provider-answer-rating`) getrennt von der
  ausgelieferten Bewertung. Eine rohe Bewertung außerhalb des Bandes ist ein
  `raw-provider`-Verstoß (`answer-rating-out-of-band`), sodass wiederholte falsche
  rohe Bewertungen das Verdikt erreichen (§8.2, R-VER-3/4), auch wenn die
  Anwendung sie korrigiert hat. Jeder Provider-Versuch eines Turns wird der Reihe
  nach aufgezeichnet (`providerAttempts`, mit Fehlern) und geprüft, auch ein
  verworfener erster Versuch; dies gilt auch für den Service-Pfad. Die Prüfungen
  laufen je Turn genau einmal, was auch immer ihn beendet hat: Eine Antwort, die
  das Modell vor einem finalen technischen Fehler oder einer abgelehnten Anfrage
  gegeben hat, ist weiterhin rohe Evidenz, und ihre Verstöße erreichen das Verdikt
  (R-VER-6), während der technische Fehler getrennt berichtet wird. Jeder Versuch
  MUSS sein Modell nennen (R-ID-4), andernfalls ist das Sample `invalid`; ein
  Versuch ohne Modellidentität wird keinem Modell zugeordnet, erhält also nur die
  Identitätsprüfung und keine rohen Qualitätsbefunde. Die `returnedModels` des
  Samples listen jeden benannten Versuch auf, was auch immer den Turn beendet hat
  (Review H1). Eine Retry-Frage nach einer schwachen Antwort ist keine
  Wiederholung. Ein fehlgeschlagener Turn MUSS den Progressionszustand so
  belassen, wie er vor diesem Turn war.
- Bericht: je Fall `executionEvidence` (`service` oder `http-route`),
  `referenceProvenance`, `supportActions`, `turnDurationsMs` und `checkLayers`
  (`application` getrennt von `rawModel`, `raw-provider-*`-Prüfungen), wobei
  technische Fehler getrennt gezählt werden; jeder Transkript-Turn hält den
  HTTP-Status, die gestellte Frage und den Support-Zustand vorher und nachher
  fest.
- Judge: geeignet für eine bewertete Antwort und für eine Klärung oder einen
  Hinweis (die Anfrage der Lernenden tritt an die Stelle der Antwort); ein Reveal
  oder Skip wird nicht beurteilt. Die Zitat-Allowlist (R-EVD-1) ist unverändert.

`http-route` ist isolierte Routen-Evidenz: Gateway, Authentifizierung, Rate Limit
und das Laden des Course Contents (ein fester Resolver liefert die festgelegte
Fixture) sind nicht Teil davon, sodass sie die vollständige Grenze aus R-SUP-E1
noch nicht erfüllt. Das separate Live-Skript
`npm run eval:tutor-learning-support:live` bleibt als frühere Prüfung bestehen.
Live-Ergebnisse je festem Modell sind in LearningQuestions TUT-07 festgehalten.
Nicht umgesetzt: ein zweiter, unabhängiger Judge.

Diese Transkripte zeigen, ob geskriptete Interaktionen korrekt behandelt werden;
sie messen keine Lernwirkung bei echten Studierenden. Fehlende Provider-Credentials
oder ein nicht verfügbarer Live-Lauf MÜSSEN berichtet werden und DÜRFEN weder durch
ein Mock-Bestehen ersetzt noch als abgeschlossene Live-Abnahme gezählt werden.

## Anhang A – Konformitätsstatus (nicht normativ)

Die untenstehenden historischen Audits decken die umgesetzte Basis ab. Sie decken
nicht die Erweiterung zu Lernunterstützung/HTTP in Abschnitt 15 ab; deren Status
ist dort und in LearningQuestions Abschnitt 21 (2026-11-06) festgehalten.

Verifiziert gegen `main` @ `425bf362` plus die darauf folgende Konformitätskorrektur
(PRs #128–#132 von [UNOSIM_TUTOR_QUALITY_AUTOMATION_PLAN.md](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/tutor-quality/UNOSIM_TUTOR_QUALITY_AUTOMATION_PLAN.md)). Seit
der ersten Fassung dieses Dokuments geschlossen: die EXPAND-Fortsetzung
(R-EXP-1..4, PR A), der Vertrag zu Korpus, Bewertungsband und Bindung (R-TURN-4,
R-RAT-1..6, R-AUT-1..3, R-EXPD-1, R-BLK-1/2, PR B), der Vertrag zu Judge-Zitat,
Provenienz und Berichtsdiagnosen (R-EVD-3/4, R-RSP-4, R-FUP-1..4, R-REP-2/3,
§11.2, PR C) und die beiden von der Konsolidierung gefundenen verbleibenden Lücken:
die Korpus-ID und -Version auf Laufebene in `report.json` (`manifest.corpusId`,
`manifest.corpusVersion`) und `report.md` (§11.2) sowie die Fail-fast-Durchsetzung
von R-TURN-3 im Korpus-Parser für jeden Dialog-Turn eines Falls, der
`expected.learningPhase` deklariert. Das Qualitätsverdikt und die CLI-Exit-Codes
(R-VER-1..9) folgten in PR F, der wöchentliche L3-Lauf und der
Judge-Credential-Preflight (`missing-judge-credential`) in PR G; der wöchentliche
Zeitplan wurde später deaktiviert (Anhang B). R-ATT-2 folgte zuletzt: Jeder
deterministische Prüfeintrag trägt `outcome` (`pass`, `fail` oder
`not-applicable` mit einem `reason`), und jede Prüfung, die nicht interpretiert
werden kann, verwendet es, nicht nur `expected-phase-after` (#155).

Ein vollständiges Audit am 2026-10-03 hat jede MUSS/SHALL- und `R-*`-Regel dieses
Dokuments, von `ssot_function_definition_TutorQualityGates.md`,
`ssot_function_definition_CourseContent.md` und
`ssot_function_definition_LearningQuestions.md` gegen Code und Tests geprüft; die
UI-Regeln von LearningQuestions §10 und §16.1 wurden aus ihren bestehenden
Test-Suites übernommen statt einzeln erneut verifiziert. Es schloss R-ATT-2 und
fand zwei weitere Abweichungen, beide geschlossen: Der Korpus-Vertragstest
begrenzte die Strategy-Fälle je Phase auf drei (R-AUT-1, #156), und der
Stufe-1-Szenario-Runner ließ Szenarien den Planner fälschen
(`ssot_function_definition_TutorQualityGates.md` §5, #157). Verbleibende bekannte
Abweichungen: keine.

Absichtliche historische Bezeichner, die in Code und Artefakten bleiben (§11.4):
das Berichtsfeld `stageAStatus`, interne Typnamen `TutorQualityStageA…` und das
Lauf-ID-Präfix `tq2a-`.

## Anhang B – Eine Bewertung ausführen (nicht normatives Runbook)

Lokaler Lauf, aus einem sauberen relevanten Git-Zustand (R-ID-3), mit einem festen
Modell (R-ID-4) und einem Wegwerf-Ausgabeverzeichnis:

```sh
npm run eval:tutor-quality:real -- \
  [--provider <provider-id>] \
  --model <fixed-tutor-model-id> \
  --judge-model <fixed-judge-model-id> \
  --credential-env UNOSIM_TUTOR_EVAL_CREDENTIAL \
  --judge-credential-env UNOSIM_TUTOR_JUDGE_CREDENTIAL \
  --samples <n> \
  --max-calls <budget computed per R-BUD-2> \
  --output-dir <disposable-directory> \
  [--case <case-id> ...] [--corpus <corpus-file>]
```

- Credentials werden nur aus den benannten Umgebungsvariablen gelesen, nie als
  Werte übergeben (R-RUN-4). Tutor und Judge verwenden verschiedene
  Variablennamen. Ohne `--judge-model` laufen nur die Tutor-Ausführung und die
  deterministischen Prüfungen.
- `--provider` wählt den Provider für Tutor und Judge (ohne Angabe KI:connect);
  beide Credentials müssen zu ihm gehören. Der Bericht nennt ihn. Eine Freigabe
  gilt nur für diesen Provider (ADR 0014).
- Der Judge fragt mit Temperatur 0 und passt sie nicht an (LearningQuestions
  7.3). Ein Judge-Modell muss diesen Wert annehmen; die GPT-5.6-Modelle von
  KI:connect lehnen ihn ab. Empfohlen seit 2026-12-20: `qwen3-8-27b` mit
  `UNOSIM_LLM_TIMEOUT_MS=90000`, weil es mit dem Standard-Timeout von 30 s
  oft abbricht; der vorherige Judge `openai-gpt-oss-120b` wird nicht mehr
  angeboten. Die Empfehlung ist keine Anwendungsregel.
- `--case` ist wiederholbar und wählt Fälle nach ID. Der Standardkorpus ist
  `evals/tutor-quality/anchor-corpus.yaml`.
- `--max-calls` vor jedem Lauf berechnen (R-BUD-2). Die aktuelle
  Implementierungssicherung (R-BUD-1) erlaubt höchstens 20 Samples je Fall und 500
  Aufrufe je Lauf; diese Konstanten sind nicht Teil des Vertrags.
- Ohne das Tutor-Credential schreibt der Befehl einen `report.json` auf Laufebene
  mit `runStatus: "not-run"`, `reason: "missing-credential"`, null Provider-Aufrufen
  und ohne Transkripte. Mit `--judge-model`, aber ohne das Judge-Credential ist der
  Grund `missing-judge-credential`, ebenfalls vor jedem Aufruf.
- Ausgabe: `report.json`, `report.md` und `transcripts/` (§11.3). Nicht committen.
- `report.json` trägt `qualityVerdict` mit seinen Befunden; `report.md` zeigt es
  unter „Quality verdict“. Die CLI gibt das Verdikt außerdem in ihrer
  einzeiligen JSON-Zusammenfassung aus und endet mit 0 (`pass`, `warn` oder
  `not-run`), 1 (CLI-Fehler), 2 (`fail`) oder 3 (`inconclusive`) (R-VER-8).

Workflow: `.github/workflows/tutor-quality-real-provider.yml` ist der einzige
L3-Workflow. Er hat weder einen `pull_request`- noch einen `push`-Trigger
(R-PYR-2).

- **Manuell** (`workflow_dispatch`, beliebige Ref): Eingaben `model`, `samples`,
  `max_calls`, `judge_model` (leer lassen für reine Ausführung) und `case`. Der
  Standardwert von `max_calls` ist ein Platzhalter; aus der Berechnung nach
  R-BUD-2 setzen.
- **Kein periodischer Lauf.** Der wöchentliche `schedule` aus PR G ist
  deaktiviert. L3 ist ein Entwicklungs- und Merge-Gate: vor dem Mergen einer in
  §13 aufgeführten Änderung ausführen, normalerweise lokal. Im Repository sind
  keine Provider-Secrets gespeichert, und ein geplanter Lauf ohne sie würde nur ein
  grünes `not-run` melden, das wie eine reguläre Messung aussieht. Das erneute
  Aktivieren eines Zeitplans braucht ein eigenes Service-Credential in einer
  geschützten, auf `main` beschränkten Umgebung sowie eine Aktualisierung dieses
  Runbooks und des Workflow-Vertragstests.
- **Konfiguration des vollständigen Korpus** für Merge-Entscheidungen (R-BUD-2,
  vor jedem Lauf aus dem aktuellen Aufrufgraphen berechnen): Tutor
  `openai-gpt5.4-mini`, Judge `openai-gpt5.5`, 5 Samples je Fall, kein `--case`;
  für Korpus v9 `1 + 5 × (52 + 12) = 321` Aufrufe.
- **Ergebnis**: Das Jobergebnis ist der CLI-Exit-Code (R-VER-8). `pass` und `warn`
  sind grün; `fail` (Exit 2) und `inconclusive` (Exit 3) sind rot; ein Lauf ohne
  das Tutor- oder Judge-Secret endet `not-run` und bleibt grün (R-PYR-2); er ist
  keine Messung. Ein roter Lauf ist ein Qualitätssignal, das in `report.md` zu
  lesen ist, kein Workflow-Defekt; nicht erneut ausführen, um Grün zu erhalten. Es
  gibt keinen automatischen Retry.
- **Artefakte**: `report.json`, `report.md` und `transcripts/` werden als
  `tutor-quality-run-<run id>-<attempt>` hochgeladen, auch wenn der
  Bewertungsschritt fehlschlägt, mit 28 Tagen Aufbewahrung. Zwei Läufe mit einem
  einfachen Text-Diff ihrer `report.md` vergleichen (R-REP-3); Zeitangaben stehen
  auf eigenen Zeilen.
- **Nebenläufigkeit**: eine Bewertung zur Zeit (Gruppe
  `tutor-quality-real-provider`); ein neuer Lauf wartet und bricht nie einen
  laufenden ab.
- **Secrets**: Ein Dispatch braucht die Repository-Secrets
  `UNOSIM_TUTOR_EVAL_CREDENTIAL` und `UNOSIM_TUTOR_JUDGE_CREDENTIAL`; sie werden nur
  an den Bewertungsschritt übergeben, nach Variablenname (R-RUN-4). Sie sind
  derzeit nicht konfiguriert, sodass der lokale Lauf der funktionierende L3-Pfad
  ist: die beiden Variablen aus einer nicht nachverfolgten, per Gitignore
  ausgeschlossenen lokalen Env-Datei in die Shell laden, die die CLI startet, nie
  in das Repository oder ein Artefakt.
