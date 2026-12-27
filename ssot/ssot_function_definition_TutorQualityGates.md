# Tutor-Qualität – Stufe 1: Deterministische Qualitätsgrundlage

Status: normativ für die deterministischen Tutor-Qualitäts-Gates.

> Erweiterung (2026-11-06): Abschnitt 8 spezifiziert die zusätzlichen Gates für
> LearningQuestions 3.10; sie sind als deterministische Tests umgesetzt (aufgeführt
> in Abschnitt 8). Die zentrale TODO-Liste ist LearningQuestions Abschnitt 21.

## 1. Geltungsbereich und Qualitätsmodell

Das primäre Qualitätsziel des Tutors ist Lernunterstützung: Jeder Turn SOLL den
Lernenden helfen, ein Verständnis des aktuellen Sketches aufzubauen, zu prüfen
oder zu übertragen. Stufe 1 erhebt nicht den Anspruch, dieses Ergebnis direkt zu
messen. Sie stellt die deterministischen Voraussetzungen her, ohne die ein Turn
nicht verlässlich lernunterstützend sein kann.

Der Stufe-1-Stellvertreter ist **deterministische didaktische Integrität**:

- das gewählte Topic wird durch vertrauenswürdige Fakten aus dem aktuellen
  Sketch aktiviert;
- Topic, Concept, Indicator, Question, Strategy, Phase, Revision und
  Sitzungszustand bilden einen konsistenten, anwendungseigenen Plan;
- der Plan kann Mastery und das konfigurierte DEEPEN-Kriterium erreichen, ohne
  dass ein offensichtlicher Weg in die Inhaltserschöpfung besteht;
- eine erfolgreiche Antwort der Lernenden führt zu einer anderen Frage oder
  Phase;
- die Ausgabe des Providers kann anwendungseigene Planungsmetadaten nicht
  ersetzen;
- ungültige, wiederholte, mehrere Fragen enthaltende oder eine vollständige
  Lösung enthaltende Ausgaben werden abgelehnt oder repariert, bevor Zustand
  committet wird.

Das Bestehen dieser Gates bedeutet „strukturell in der Lage, Lernen zu
unterstützen“, nicht „empirisch nachgewiesen lernförderlich“.

## 2. Vertrauensgrenzen

Die bestehenden Vertrauensgrenzen bleiben maßgeblich:

- die Course-Content-Schemas und der Loader validieren repository-eigene Daten;
- der Fact-Extractor und der Topic-Matcher entscheiden über die faktenbasierte
  Anwendbarkeit;
- der Planner besitzt die Metadaten zu Topic, Concept, Indicator, Question,
  Phase, Strategy und Progression;
- der Provider besitzt ausschließlich das natürlichsprachliche Feedback und
  eine vorgeschlagene Frage;
- `TutorService` validiert/repariert Provider-Inhalte, wendet den Plan an und
  committet den Progressionszustand erst, nachdem die gesamte Anfrage
  erfolgreich war.

Beim Aspektfluss (Abschnitt 9) besitzt der Planner Aspekt, Stufe, Aufgabe und
Stelle, und der Provider besitzt die Formulierung der Frage für diese Aufgabe.

Vom Provider gelieferte Planungsmetadaten sind nicht vertrauenswürdig und
DÜRFEN NICHT bestehen bleiben, wenn sie der anwendungseigenen Planung oder der
Strategy-Auflösung widersprechen. Ein echter `TutorPlan` DARF die Fragetexte des
Providers gezielt ersetzen. Transition- und Blocked-Ergebnisse MÜSSEN eine
bereits reparierte Provider-Frage beibehalten, weil sie Metadaten, aber keine
Ersatzfrage mitführen.

## 3. Deterministische Laufzeit-Invarianten

Das Stufe-1-Hard-Gate deckt mindestens diese Invarianten ab:

1. Topic, Strategy, Phase, aktives Topic und Content-Revision sind untereinander
   konsistent und anwendungseigen.
2. Der Progressionszustand wird erst committet, nachdem die Provider-Ausgabe und
   das gesamte Planungsergebnis erfolgreich waren.
3. Ein Wechsel der Content-Revision beginnt mit revisionsgebundenem
   Progressionszustand; Sitzungszustand leckt nie zwischen
   Course-Content-Sitzungen.
4. Strikte Wiederholung verwendet nie eine bereits verwendete Question-ID erneut.
   Eine Question-ID gilt als verwendet, sobald die Lernenden sie in der
   aktuellen Tutor-Sitzung beantwortet haben. Die Anwendung leitet dies aus den
   Progressionsbelegen der Sitzung zusammen mit dem begrenzten Dialogverlauf ab,
   sodass eine Frage, die das Dialogfenster verlassen hat, verwendet bleibt, und
   der Planner bewertet die Concept-Mastery anhand aller Sitzungsbelege.
   Gelockerte Wiederholung darf eine verwendete Frage weiterhin erneut
   aufgreifen, wenn keine unverwendete anwendbare Frage mehr übrig ist.
5. Exakte und heuristisch nahe Fragewiederholung wird repariert, sofern die
   bestehende begrenzte Ähnlichkeitsheuristik sie erkennt.
6. Transition- und Blocked-Metadaten überschreiben die reparierte Frage nicht.
7. Ein echter `TutorPlan` überschreibt Fragetext und Metadaten des Providers.
8. Fragen und Feedback, die eine vollständige Lösung enthalten, werden durch den
   bestehenden begrenzten Lösungs-Guard abgelehnt.
9. Die Provider-Ausgabe stellt genau ein primäres Fragefeld bereit.
   Deterministisch eindeutige Ausgaben mit mehreren Fragen (mehr als ein
   Fragezeichen) sind ungültig. Dies ist eine Syntax-Invariante, keine
   semantische Beurteilung der Fragequalität.
10. Eine Frage, die die Anwendung anstelle der Frage des Providers einsetzt
    (eine Topic-Frage, ein Hinweis oder ein Fallback), DARF NICHT auf ein
    Sketch-Element verweisen, das sie nicht benennt („der betrachteten
    Variable“, „dieser Wert“, „der Variable“). Der Verweis gilt als benannt,
    wenn die Frage einen Namen enthält, den der Sketch deklariert, Code
    zitiert oder die Lernenden auffordert, zuerst das Element zu wählen. Ein
    Ersatz, der dies nicht erfüllt, wird verworfen: Die Lernenden erhalten die
    Frage des Providers, und für die verworfene Frage wird kein
    Progressionszustand committet. Die eigene Frage des Providers wird durch
    diese Regel nicht abgelehnt, weil an diesem Punkt keine bessere Frage zur
    Verfügung steht. Dies ist eine begrenzte Formulierungsregel
    (`question-concreteness.ts`), keine Beurteilung der Bedeutung.

## 4. Qualität der Course-Content-Erstellung

Schema-Gültigkeit ist notwendig, aber nicht hinreichend. Ein Tutor-fähiges
Repository MUSS ein kleines Authoring-Manifest `tutor/quality-cases.yaml`
bereitstellen. Jedes Topic MUSS mindestens einen positiven und einen negativen
Aktivierungsfall besitzen, der auf einen Haupt-Sketch aus dem
Repository-Manifest verweist.

Der deterministische Validator MUSS die Produktionsschemas, den Loader, den
Fact-Extractor, den Matcher, die Regeln zur Anwendbarkeit von Fragen und das
standardmäßige DEEPEN-Kriterium verwenden. Er schlägt fehl bei:

- einem positiven Fall, der nicht jedes deklarierte erwartete Topic aktiviert;
- einem negativen Fall, der ein deklariertes verbotenes Topic aktiviert;
- einem Topic ohne positive und negative Abdeckung;
- einem Concept ohne anwendbare Frage in einem positiven Fall;
- einem erforderlichen Indicator ohne anwendbare Frage;
- zu wenigen verschiedenen anwendbaren Fragen oder Fragearten, um Mastery zu
  erfüllen;
- Voraussetzungen, die in der Progressionsreihenfolge nicht erreichbar sind;
- zu wenigen verbleibenden Nicht-Recall-Fragen oder fehlenden erforderlichen
  Fragearten, um DEEPEN nach einem minimalen Mastery-Nachweis zu erfüllen;
- einer Topic-Frage, die auf ein Sketch-Element verweist, das sie nicht benennt
  (`question-silent-reference`, die Formulierungsregel von Invariante 10 ohne
  Sketch: nur zitierter Code oder eine Auswahl der Lernenden benennt das
  Element);
- einer Topic-Frage, die als `template` angegeben ist: Nichts füllt ihre Slots
  vor der Auslieferung (`question-template-unfilled`);
- Loader-Fehlern, ungültigen Referenzen, inkonsistenten Hashes oder einem
  ungültigen Course-Content-Bundle.

Unabhängig von den Qualitätsfällen prüft der Validator außerdem den gesamten
Example-Katalog: Für jedes Example im Manifest und jedes Topic, das der
Produktions-Fact-Extractor und -Matcher auf dessen Haupt-Sketch aktiviert, MUSS
eine lernende Person, die jede geplante Frage erfolgreich beantwortet
(Produktions-Planner, effektive LEARN-Strategy des Examples), Topic-Mastery
erreichen. Dies schlägt bei Topics fehl, die ab dem ersten Turn unauflösbar sind,
zum Beispiel durch ein Voraussetzungs-Concept, das der Sketch nicht prüfen kann.
Es deckt keine Erschöpfung ab, die von schwachen Antworten abhängt, und keine
Kapazität nach der Mastery (DEEPEN) außerhalb der Qualitätsfälle. Die Prüfung
hält das Gate an jedem realen Example ausgerichtet, nicht nur an den Fällen, die
ein Autor gewählt hat.

Die semantische Kohärenz von Question, Indicator und Objective liegt außerhalb
dieses Gates. Abgesehen von der obigen Formulierungsregel bleiben Autoren und
spätere Bewertungsstufen für Bedeutung, Klarheit, Schwierigkeit,
Feedbackqualität und tatsächliche Lernwirkung verantwortlich.

## 5. Vertrag der Szenario-Regression

Ein Tutor-Quality-Szenario ist ein kleines TypeScript-Objekt, das enthält:

- stabile Fall-ID;
- Aktion (`initial` oder `dialog`);
- Sketch;
- optionalen Course-Content-Snapshot und Progressionszustand;
- begrenzten Verlauf, aktuelle Frage und Antwort der Lernenden;
- genau ein Fake-Provider-Ergebnis (Inhalt oder Fehler);
- erwartetes Ergebnis/erwarteten Fehler, Metadaten, Anzahl der Provider-Aufrufe
  und Wirkung auf das Committen von Zustand.

Der Runner MUSS `TutorService` und, sofern Course Content geliefert wird,
`CurriculumTutorAdapter` verwenden. Er MUSS ausschließlich den externen Provider
fälschen. Assertions bleiben in den Tests, damit Fehlschläge die verletzte
Invariante direkt zeigen.

`TQ-REG-001` deckt dauerhaft die beobachtete PWM-Fehlerfamilie ab: Der
PWM-Sketch DARF `variables-and-serial` nicht aktivieren; nach einer starken
Antwort MUSS eine exakt oder heuristisch nahe wiederholte Frage ersetzt werden;
und Ergebnis-/Zustandsmetadaten MÜSSEN über Transition- oder
Blocked-Planungsergebnisse hinweg kohärent bleiben.

`TQ-REG-003` deckt dauerhaft die beobachtete unklare Topic-Frage ab: Bei einem
Temperaturregler-Sketch, der `variables-and-serial` allein durch die serielle
Ausgabe aktiviert, DARF die Topic-Frage „Welche Rolle spielt der Datentyp der
betrachteten Variable im aktuellen Sketch?“ die Lernenden nicht erreichen, und
kein Turn des Dialogs liefert eine Frage mit einem unbenannten Verweis.

## 6. CI-Vertrag

UnoSim-Pull-Requests führen ein benanntes, schnelles Hard-Gate
`test:tutor-quality` ohne Netzwerk- oder Realprovider-Abhängigkeit aus. Die
normalen Unit-/Typ-/Doku-Gates bleiben in Kraft. Damit das Gate schnell bleibt,
laufen die Testdateien, die den echten UML-Renderer (Java) starten, nicht darin,
sondern in den Unit-Gates, die für jeden Pull Request ebenfalls grün sein MÜSSEN.

UnoSim-Examples-Pull-Requests validieren das Repository anhand eines
festgelegten, kompatiblen UnoSim-Commits. Die Festlegung (Pin) ist explizit und
prüfbar; ein schwebendes `main` ist verboten. Das Gate lädt das vollständige
Bundle, verifiziert Hashes und führt die Authoring-Qualitätsfälle aus. Es ist
kein Provider-Credential vorhanden.

## 7. Zurückgestellte Qualitätsschichten

> Aktualisierung (2026-10-02): Ausführungsläufe mit echtem Provider (Real-LLM-Sampling) und der minimale LLM-Judge sind nicht mehr zurückgestellt; sie sind normativ in `ssot_function_definition_TutorQualityEvaluation.md` spezifiziert. Die übrigen Punkte unten (semantische Bewertung der Lernunterstützung über den minimalen Judge hinaus, menschliche Review-Studien, empirische Messung des Lernfortschritts, adaptive Strategy-Auswahl, breite Erweiterung des Fact-Extractors) bleiben außerhalb des Umfangs.

Stufe 1 schließt bewusst semantische Bewertung der Lernunterstützung,
Real-LLM-Sampling, LLM-as-Judge, menschliche Review-Studien, empirische Messung
des Lernfortschritts, adaptive Strategy-Auswahl und eine breite Erweiterung des
Fact-Extractors aus. Diese gehören zu späteren Schichten und KÖNNEN
Stufe-1-Szenario-Traces und stabile Fall-IDs verwenden, ohne den
deterministischen Vertrag zu ändern.

## 8. Gates für Lernunterstützung

Der maßgebliche didaktische Vertrag ist
[LearningQuestions 3.10](ssot_function_definition_LearningQuestions.md#310-antwortversuche-klärung-musterantwort-und-überspringen),
mit der zentralen TODO-Liste in Abschnitt 21. Diese Anforderungen erweitern das
bestehende Hard-Gate, wenn die Funktion umgesetzt ist; sie sind keine Aussagen
über die Abdeckung des aktuellen Gates.

Die deterministischen Tests MÜSSEN abdecken:

- getrennte Zähler für Antwortversuche und Klärungen, gebunden an eine
  serverseitig vergebene Frage/Sitzung/Kontext; vollständige numerische Antworten
  wie `1` zählen;
- kein Überspringen vor zwei erfolgreichen, von den Lernenden angeforderten
  Klärungen, Überspringen verfügbar nach der zweiten, auch bei null
  Antwortversuchen;
- kein Zugriff auf die Musterantwort vor drei Antwortversuchen, freiwilliger
  Zugriff nach dem dritten, weitere Versuche erlaubt, keine erzwungenen
  zusätzlichen Versuche nach einer richtigen Antwort und keine durch Überspringen
  offengelegte Lösung;
- keine Bewertung, keine Difficulty-Änderung und kein positiver
  Mastery-/Vertiefungsnachweis aus Klärung, Hinweisen, Ansehen der Musterantwort
  oder Überspringen;
- erhaltene Identität und Zähler über Umformulierung und das gleitende
  Verlaufsfenster hinweg; korrektes Zurücksetzen/Invalidieren bei neuem Dialog
  oder Wechsel des Materialkontexts;
- keine zusätzliche Zählung bei doppelten Anfragen, technischem Retry, Fehler,
  Abbruch oder widersprüchlichen gleichzeitigen Aktionen; kein
  sitzungsübergreifender Zustand und keine gefälschten Freischaltungen;
- Beibehaltung der Frage bis zu einem ausdrücklich erlaubten Übergang,
  sinnvoller offener Abschluss, falls keine nächste Frage existiert, und kein
  automatisches Weiterschalten allein deshalb, weil eine zweite Antwort schwach
  war;
- aktionsspezifische Ausgabevalidierung: beabsichtigte Klärung/Wiederholung wird
  nicht als versehentlich wiederholte Frage abgelehnt; eine autorisierte
  Musterantwort wird nicht als Lösungsleck abgelehnt; normale Fragen und
  Hinweise können weiterhin nicht die gesuchte Antwort offenlegen oder einen
  Ersatz-Sketch liefern;
- Anwendbarkeit der Referenz auf tatsächlichen Code, tatsächliches Board und
  Annahmen der Frage; alte Schemas und Inhalte ohne Referenzen bleiben nutzbar.

Umgesetzt in `tests/server/routes/tutor-learning-support.routes.test.ts`
(HTTP), `tests/server/services/tutor/learning-support.test.ts`,
`learning-support-planning.test.ts`, den IT06.4-Fällen in
`answered-question-context.test.ts` und `question-quality-regressions.test.ts`,
`tests/client/tutor-learning-support.test.tsx` und `e2e/tutor-learning.spec.ts`.

Diese Fälle verwenden die echte Produktions-Zustandsmaschine, die echten Schemas
und den echten Planner, wobei nur der Provider gefälscht ist. Route-Tests
üben zusätzlich die echte HTTP-Grenze aus. UI-Tests belegen, dass für die
Lernenden sichtbare Aktionen, Erklärungen nicht verfügbarer Aktionen, Fokus und
Hilfestatus dem Serverzustand entsprechen.

Die bestehenden Invarianten 4/5 und 8/9 gelten für neu gewählte Fragen und für
reguläre Frage-/Feedback-Ausgaben. Ihre geplanten, ausdrücklichen Ausnahmen sind
fragebewahrender Retry/Klärung und eine autorisierte Musterantwort-Aktion nach
LearningQuestions R-SUP-7. Diese Ausnahmen DÜRFEN die Guards nicht global
abschalten. Fake-Provider-Tests belegen das Protokoll, nicht die korrekte
Bewertung durch ein echtes Modell; die ergänzenden Live-/HTTP-Anforderungen
stehen in
[TutorQualityEvaluation Abschnitt 15](ssot_function_definition_TutorQualityEvaluation.md#15-lernunterstützung-und-bewertung-des-http-dialogs).

## 9. Aspektfluss

Status: umgesetzt, standardmäßig aktiv. Die Lernenden können ihn in den
Tutor-Einstellungen abschalten („Nach Aspekten des Sketches fragen“, im Browser
als `unoTutorAspectPlanning` gespeichert); jede Anfrage trägt dann
`aspectPlanning: false`, und der Schalter wirkt ab der nächsten Frage. Solange er
aus ist, oder bei Course Content ohne Aspektdateien
([CourseContent 7.1](ssot_function_definition_CourseContent.md#71-aspektdateien)),
plant der Topic-Katalog wie bisher.

Bei eingeschaltetem Schalter und vorhandenen Aspektdateien:

1. **Erkennung.** Die Anwendung erkennt die Aspekte des aktuellen Sketches aus
   dessen Syntaxbaum, ohne Makroexpansion: variables, expressions, branching,
   loops, functions, arrays, scope, serial, pins, timing, program flow und
   diagrams (die `if`-, `while`- und `for`-Anweisungen, für die ein
   Aktivitätsdiagramm gezeichnet werden kann). Jeder Aspekt hat Stellen („Sites“:
   Funktion, Zeilen, ein zitierbarer Codetext, die Bezeichner, die ihn benennen,
   die Features, die er bietet, seine Komplexität) und ein Gewicht. Eine
   Site-ID enthält keine Zeilennummern. Die Komplexität einer Site ist die
   zyklomatische Komplexität ihrer Anweisung: 1 plus eins je `if`, Schleife,
   `case` (nicht `default`), `?:`, `&&` und `||` darin.
2. **Planung.** Der Planner ist deterministisch: Derselbe Sketch, dieselben
   Antworten und dieselben Bewertungen ergeben dieselbe Abfolge von Aspekt,
   Stufe, Aufgabe und Site.
   - Die erste Frage einer Sitzung prüft den gewichtigsten Aspekt mit Aufgaben
     auf der Stufe, die die Difficulty der Lernenden verlangt
     (LearningQuestions 3.7): Stufe 1 (erkennen) bis 30, Stufe 2 (erklären) bis
     50, Stufe 3 (vorhersagen) darüber. Stufe 4 (ändern) ist keine
     Einstiegsstufe; sie bleibt die Vertiefung, nachdem ein Aspekt gezeigt
     wurde. Eine Anfrage ohne Difficulty beginnt auf Stufe 2.
   - Die Stufe wählt auch die Site: Stufe 1 fragt nach der einfachsten Site des
     Aspekts, Stufe 2 nach einer mittlerer Komplexität, die Stufen 3 und 4 nach
     der komplexesten. Die Sites werden nach ihren verschiedenen
     Komplexitätswerten geordnet; Sites, die dem Rang der Stufe gleich nahe
     liegen, behalten die Reihenfolge des Codes. Eine Site einer anderen Art als
     die bereits abgefragten kommt trotzdem zuerst, und eine Site MUSS die
     Features bieten, die die Aufgabe braucht. Die Difficulty entscheidet die
     Site also über die Einstiegsstufe, und danach entscheiden die Bewertungen.
   - Eine Bewertung von 4 oder 5 hebt die Stufe um eins; auf Stufe 3 oder 4 gilt
     der Aspekt als gezeigt. Eine Bewertung von 3 behält die Stufe bei und
     nimmt eine andere Site, oder eine andere Aufgabe, wenn keine andere Site
     passt. Eine Bewertung von 1 oder 2 hält die Frage offen; nach der zweiten
     schwachen Antwort sinkt die Stufe um eins, sobald die Frage geschlossen
     ist.
   - Ein Aspekt wird verlassen, wenn er gezeigt ist, andernfalls nach drei
     Fragen; bei Lernpotenzial (die letzte Bewertung ist besser als die davor,
     oder die Stufe ist soeben gestiegen und der Aspekt ist nicht gezeigt) bis
     zu fünf. Nachdem ein Aspekt gezeigt ist, DARF innerhalb dieser Obergrenze
     genau eine Stufe-4-Frage folgen.
   - Der nächste Aspekt wird in dieser Reihenfolge gewählt: der Aspekt, den die
     Lernenden vertiefen wollten, der Aspekt in Bearbeitung, die Aspekte, die die
     Lehrperson für das Example aufgelistet hat (`aspects` der Annotation, in
     deren Reihenfolge), dann der gewichtigste offene. Die Wahl der Lernenden
     reist mit jeder Anfrage (`aspectFocus`: eine Aspekt-ID, `null` zum
     Löschen), wird in der Sitzung gehalten und gilt ab der nächsten Frage, die
     geplant wird; die Wahl eines Aspekts, der in diesem Sketch abgeschlossen
     wurde, öffnet ihn erneut. Der Tutor bietet die Aspekte als Liste über der
     Frage an, mit „Automatik“ als Vorgabe. Die Wahl eines Aspekts fragt sofort
     danach: Der Client sendet die Support-Aktion `skip` mit `refocus: true` und
     dem gewählten `aspectFocus`, was die offene Frage ohne die zwei Klärungen
     verlässt, die ein einfaches Überspringen braucht (Abschnitt 8); die
     verlassene Frage fügt keine Bewertung hinzu und zählt für die Obergrenze.
     Solange die nächste Frage bis „Weiter“ zurückgehalten wird, und bei
     „Automatik“, wird keine Anfrage gesendet. Jeder ausgelieferte Turn trägt die
     Aspekte, aus denen die Lernenden wählen können (`aspectChoices`), und den
     gewählten, auch ein Turn, den der Fokus der Lehrperson oder der freie Tutor
     geplant hat; eine leere Liste bedeutet, dass der Sketch keinen Aspekt hat,
     eine fehlende, dass der Fluss nicht zuständig ist. Solange der Schalter an
     ist, wird die Liste immer angezeigt, auch bei einem einzigen Aspekt. Wenn
     nichts zu wählen ist, ist sie deaktiviert und nennt den Grund: keine
     Aspekte im Course Content, keine im Sketch, oder die Fokusfrage der
     Lehrperson läuft zuerst.
   - Der Diagramm-Aspekt existiert nur, wenn die Anfrage ein Diagramm anzeigen
     kann, und behält die Anweisungen, die die Anwendung zeichnen kann. Er fragt
     nach Anweisungen, nach denen auch andere Aspekte fragen, daher wird er nur
     geplant, wenn die Lernenden ihn gewählt haben, die Lehrperson ihn aufgelistet
     hat oder eine seiner Fragen in Bearbeitung ist; er wird immer in der Liste
     angeboten. Jede seiner Aufgaben zeigt ein Diagramm.
   - Ein neuer Aspekt beginnt auf Stufe 3, wenn der Mittelwert der letzten drei
     Bewertungen mindestens 4 beträgt, auf Stufe 1, wenn er höchstens 2 beträgt,
     sonst auf Stufe 2. Sobald Bewertungen vorliegen, entscheiden sie, und die
     Difficulty nicht mehr: Der Client passt die Difficulty aus denselben
     Bewertungen an, sodass die Verwendung beider eine Bewertung doppelt zählen
     würde.
   - Klärung, Hinweise, Musterantworten und Überspringen fügen keine Bewertung
     hinzu; eine übersprungene Frage zählt für die Obergrenze.
   - Der Topic-Katalog plant nicht. Ein Fokus der Lehrperson läuft zuerst; der
     Aspektfluss folgt, sofern das Example nicht `afterFocus: free` setzt.
   - Wenn jeder Aspekt mit Aufgaben abgehandelt ist, meldet der Plan
     `content-exhausted`, und der freie Tutor setzt fort.
3. **Kompetenz.** Die Kompetenz je Aspekt (höchste bestandene Stufe, gezeigt oder
   nicht, jüngste Bewertungen) wird im Progressionszustand der Sitzung gehalten,
   getrennt von den Zählern des aktuellen Sketches. Ein anderer Sketch (weniger
   als die Hälfte der früheren Sites bleibt) beginnt die Zähler neu und behält
   die Kompetenz; ein zuvor gezeigter Aspekt beginnt auf Stufe 3 mit einer
   bestätigenden Frage. Nach einer Bearbeitung wird eine Frage der Stufe 1 oder
   2, deren Site entfallen ist, ohne Zählung verworfen; eine Frage der Stufe 3
   oder 4 bleibt.
4. **Formulierung.** Der Prompt benennt Aspekt, Stufe, Aufgabe und Site der
   Aufgabe. Für einen Dialog-Turn plant die Anwendung die Folgefrage auf einer
   Kopie des Sitzungszustands für jede Bewertung von 3 bis 5, und der Prompt
   trägt die Aufgabe je Bewertung, sodass ein Provider-Aufruf die Bewertung und
   die endgültige Folgefrage liefert. Die Frage des Providers wird ausgeliefert,
   wenn sie einen Bezeichner der Site oder den Code der Site enthält und, bei
   einer Aufgabe mit `graphic: activity-error`, den eingebauten Fehler nicht
   verrät: Sie zeigt auf kein Element des Diagramms per Position („die erste
   Entscheidung“, „die obere Raute“), benennt keine Fehlerart („vertauscht“,
   „Operator“) und zitiert keinen Vergleich (`wert > 700`). Andernfalls wird die
   Fallback-Frage der Aufgabe, mit der Site gefüllt, ausgeliefert. Invariante 10
   gilt für beide. Der Sitzungszustand wird wie in Invariante 2 committet.
   Eine Aufgabe der Stufe 4, die zwei Teile verlangt (eine Änderung und ihre
   Beobachtung), lässt die Frage beide benennen, mit „erstens“ und „zweitens“.
5. **Diagramm.** Für eine Frage, deren Aufgabe `graphic: activity` trägt, und
   wenn der Client das klassische UML-Profil ausgehandelt hat, baut die Anwendung
   das Aktivitätsdiagramm selbst: die Kontrollanweisung der Site (`if` mit
   `else if` und `else`, `while`, `for`; Zweige mit oder ohne geschweifte
   Klammern; ein `return` beendet seinen Pfad), mit Folgen einfacher Anweisungen
   als je eine Aktion. Das Diagramm folgt der UML-Notation: Ein Entscheidungsknoten
   ist eine leere Raute, jede ausgehende Kante trägt ihre Bedingung als Guard in
   eckigen Klammern, und die sonst genommene Kante ist `[sonst]`; eine Schleife
   wird auf dieselbe Weise gezeichnet. Der Vorschlag des Providers wird nicht
   verwendet, und es erfolgt kein weiterer Provider-Aufruf. Das Diagramm durchläuft
   dieselbe Validierung und Darstellung wie ein Provider-Vorschlag; der Validator
   akzeptiert diese Variante (`excerpt: "statement"`) nur, wenn sie dem
   entspricht, was die Anwendung für den Scope baut. Eine Anweisung, die
   `break`, `continue`, `switch`, `do`, Code nach einem `return` oder einen leeren
   Schleifenrumpf enthält, erhält kein von der Anwendung gebautes Diagramm; der
   Vorschlag des Providers wird dann wie bisher behandelt.
   Bei `graphic: activity-error` ändert die Anwendung genau eine Stelle dieses
   Diagramms, stets dieselbe für dieselbe Anweisung: Der erste geordnete
   Vergleich wird umgekehrt; ohne einen solchen tauschen die Zweige der ersten
   Entscheidung die Plätze. Der Titel des Diagramms sagt, dass es einen Fehler
   enthält, der Prompt teilt dem Provider mit, was geändert wurde (nur für die
   Bewertung), und die Frage verlangt, ihn zu finden. Eine solche Aufgabe wird
   nur geplant, wenn die Anfrage das Diagramm anzeigen kann (ausgehandeltes
   Profil, Renderer verfügbar) und die Anweisung gezeichnet werden kann;
   andernfalls plant der Fluss, als gäbe es die Aufgabe nicht.

Die deterministischen Tests sind `aspect-detector.test.ts`, `aspect-planner.test.ts`,
`aspect-flow.test.ts` und `uml/excerpt.test.ts` unter `tests/server/services/tutor/`: jeder
Aspekt mit einem positiven und einem negativen Sketch, jede Regel des Planners als
Fall und der Fluss durch `TutorService`, wobei nur der Provider gefälscht ist.

Vom Fluss noch nicht abgedeckt: Fragen, die zwei Aspekte verbinden, und der
Überblick am Ende, sowie die Frageidentität über eine Bearbeitung hinweg im
Learning-Support-Store.
