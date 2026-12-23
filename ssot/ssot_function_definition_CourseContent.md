# Course-Content-Repository — SSOT

Status: current
Zielrolle: feature-contract
Geltungsbereich: einheitliche, repository-gesteuerte Examples und optionale Tutor-Inhalte

> Erweiterung (2026-11-06): Abschnitt 6.4 beschreibt Musterantworten für den
> Lernunterstützungsvertrag in LearningQuestions 3.10. Sie sind als
> Annotation `schemaVersion: 3` und Topic `schemaVersion: 3` umgesetzt; die
> Versionen 1 und 2 bleiben geschlossen. Die Abnahme mit Live-Samples ist noch
> offen (LearningQuestions Abschnitt 21, TUT-08).

Dieses Dokument ist der normative Vertrag für die einzige Course-Content-Quelle.
Es ergänzt den detaillierten Examples-Vertrag in
ssot_function_definition_ExternalExamples.md und den Tutor-Verhaltensvertrag
in ssot_function_definition_LearningQuestions.md.

## 1. Zweck

UnoSim MUSS einer Lehrperson ermöglichen, Examples und optionale
Tutor-Lehrinhalte zu ändern, indem ein öffentliches GitHub-Repository und
dessen konfigurierter Ref aktualisiert wird. Eine normale Inhaltsaktualisierung
DARF NICHT einen Neubau oder ein erneutes Deployment von UnoSim erfordern.

Für jeden aktivierten Course-Content-Kontext MÜSSEN Examples und Tutor-Inhalte
aus demselben kanonischen Repository und derselben unveränderlichen vollständigen
Commit-Revision ausgewählt werden.

Das Repository KANN strukturierte Bildungsdaten und begrenzte Lehrvorgaben
steuern. Es DARF NICHT den System-Prompt, die Sicherheitsregeln, die
Provider-Grenze oder das Editorverhalten von UnoSim steuern.

## 2. Ziele und Nicht-Ziele

Das Feature MUSS unterstützen:

- bestehende Repositories nur mit Examples ohne Änderungen;
- optionale Tutor-Inhalte mit mehreren Topics im selben Repository;
- optionale Lehrstrategien im Repository;
- browserbezogene Überschreibungen von Repository/Ref für Course Content;
- unveränderliche Revisions-Snapshots, quellenbezogene Aktualisierung und
  revisionsbezogene Wiederverwendung;
- einen vollständigen eingebauten Tutor-Fallback, wenn kein Repository und
  kein gültiges Tutor-Bundle verfügbar ist;
- deterministische Topic- und Strategieauswahl, bevor das LLM aufgerufen wird.

Das Feature DARF NICHT hinzufügen:

- einen zweiten Tutor-Repository- oder Ref-Selektor;
- Zugangsdaten für private Repositories oder Schreibzugriff auf GitHub;
- eine Sperre für Lehrpersonen oder ein Rollen-/Governance-Feature;
- uneingeschränkte Repository-Prompts, Skripte, Templates, reguläre
  Ausdrücke, URLs oder ausführbare Regeln;
- persistente Tutor-Verläufe, Lernendenprofile oder automatische
  Editoränderungen.

## 3. Begriffe

**Course-Content-Auswahl** ist das wirksame Paar aus Repository und Ref, das
durch die Serverkonfiguration oder eine gültige Browser-Überschreibung
ausgewählt wird.

**Course-Revision** ist der vollständige 40-stellige Commit-SHA, der
serverseitig aus einer Course-Content-Auswahl aufgelöst wird.

**Course-Snapshot** sind die vollständig geladenen und validierten Inhalte, die
zu einem Repository und einer Revision gehören. Er enthält die
Examples-Fähigkeit und KANN eine Tutor-Fähigkeit enthalten.

**Tutor-Fähigkeit** ist die optionale, atomar validierte Menge aus dem
Tutor-Manifest, den von ihm referenzierten Topics, den von ihm referenzierten
Strategien und allen validierten eingebetteten Tutor-Annotationen, die aus den
Hauptdateien der Examples extrahiert werden. Tutor-Bindungen je Example auf
Manifest-Ebene sind kein veröffentlichter Autorenmechanismus.

**EffectiveTutorStrategy** ist die normalisierte Strategie, die jede
Tutor-Anfrage verwendet. Sie ist immer vorhanden, auch im eingebauten bzw.
freien Tutor-Modus.

Die Zeichenketten source, revision, strategyId und topicId in Diagnosen sind
Metadaten. Sie sind niemals Berechtigungsnachweise.

## 4. Eine Quellenhierarchie

Die wirksame Course-Content-Auswahl MUSS in dieser Reihenfolge bestimmt werden:

1. das validierte Standard-Repository und der Standard-Ref des Servers bzw.
   Betreibers;
2. eine gültige Browser-Überschreibung für Course Content in diesem Browser;
3. der vom Server aufgelöste vollständige Commit-SHA für diese Auswahl.

Die bestehende Auswahl, Validierung, Ref-Auflösung, die SSRF-Schutzmaßnahmen,
Caches und die Browser-Präferenz der External Examples bleiben maßgeblich. Der
Tutor MUSS genau diese Auswahl verwenden. Es gibt keine eigenständige
Tutor-Quelle.

Eine Browser-Überschreibung ändert daher beide Fähigkeiten für diesen Browser:

~~~text
ein Course-Content-Repository + Ref
              |
       Server löst Ref auf
              |
       unveränderliche Course-Revision
          /              \
     Examples            Tutor
~~~

Die Überschreibung ist eine persönliche, nicht sensible Browser-Präferenz. Sie
DARF NICHT den Betreiber-Standard, die Auswahl eines anderen Browsers oder
serverweiten Zustand ändern. Die bestehende Persistenz von
unoExternalExamplesSelection bleibt unterstützt. Die für Nutzende sichtbare
Bezeichnung in den Einstellungen KANN zu Course Content werden, es bleibt
jedoch genau ein Repository-/Ref-Selektor.

## 5. Revisionshoheit und nicht vertrauenswürdige Browser-Metadaten

Vom Browser empfangene Werte für Repository, Ref, Revision, Example-ID und
Tutor-Kontext sind nicht vertrauenswürdige Anfragemetadaten. Ein vom Browser
gelieferter SHA DARF NICHT für sich allein Tutor-Inhalte autorisieren oder
auswählen.

Der Server MUSS den unveränderlichen Kontext validieren oder ableiten, bevor er
ihn verwendet:

- ein Paar aus Repository und Ref wird mit den bestehenden
  Auswahlregeln für Course/Examples validiert, und sein Ref wird vom Server zu
  einem vollständigen SHA aufgelöst;
- eine Example-Revision wird erst akzeptiert, nachdem der Server geprüft hat,
  dass die Revision zur wirksamen Course-Auswahl gehört und dass das
  angeforderte Example in diesem unveränderlichen Snapshot existiert;
- eine neue Tutor-Sitzung für einen Sketch, der kein Example ist, löst die
  wirksame Course-Auswahl beim Sitzungsstart auf und fixiert die daraus
  serverseitig abgeleitete Revision;
- eine exakte Revision DARF nur dann aus dem Revisions-Cache wiederverwendet
  werden, wenn ihr kanonisches Repository und ihr vollständiger SHA zum
  validierten Course-Kontext passen.

Stage B KANN diese Validierung mit einem vom Server ausgegebenen Kontext-Handle,
mit serverseitiger erneuter Auflösung plus Prüfung der exakten Revision oder mit
einem gleichwertigen Mechanismus umsetzen. Sie DARF NICHT beliebige vom Client
gelieferte Revisionsmetadaten als Inhaltsautorität behandeln.

## 6. Repository-Struktur und Manifest-Versionen

Die Wurzel des Repositorys enthält manifest.json.

### 6.1 Root-Manifest Schema v1

Schema v1 ist das bestehende Format nur für Examples. Es bleibt unverändert
gültig. Seine examples-Einträge und die optionalen veralteten
Repository-/Ref-Metadaten behalten ihre bisherige Bedeutung. Ein v1-Repository
hat keine aktive Repository-Tutor-Fähigkeit und verwendet die eingebaute
Tutor-Strategie.

### 6.2 Root-Manifest Schema v2

Schema v2 behält die Examples-Struktur bei und fügt einen optionalen
Tutor-Descriptor hinzu:

~~~json
{
  "schemaVersion": 2,
  "examples": [
    {
      "id": "arrays-example",
      "title": "Arrays",
      "category": "Data",
      "main": "main.ino",
      "files": [
        { "name": "main.ino", "path": "examples/arrays/main.ino" }
      ]
    }
  ],
  "tutor": {
    "manifest": "tutor/manifest.yaml"
  }
}
~~~

Jeder examples-Eintrag KANN ein optionales board tragen (eine Board-ID wie
nano), das das Board benennt, für das das Example geschrieben ist; ein Example
ohne dieses Feld passt zu jedem Board, und eine ID, die diese Version nicht
kennt, gilt als nicht vorhanden (Plan P4.6, siehe den External-Examples-SSOT,
Abschnitt 7.1).

Die [Libraries-Erweiterung](ssot_function_definition_Libraries.md), Abschnitt 8.3,
fügt den v2-Example-Einträgen optionale, streng validierte `libraries`-Anforderungen
hinzu. Diese Anforderungen gehören zur Kern-Examples-Fähigkeit, unabhängig vom
optionalen Tutor-Descriptor. Examples mit Bibliotheken MÜSSEN Root v2
verwenden; strikte v2-Leser von Servern vor der Erweiterung weisen dieses Feld
ab, statt es zu verwerfen. Bestehende v1-/v2-Examples ohne
Bibliotheksanforderungen bleiben gültig. Dies sichert keine Unterstützung in
bereits ausgelieferten v1-Lesern zu, die unbekannte Eintragsfelder stillschweigend
entfernen können.

tutor an der Wurzel ist optional. Example-spezifische Tutor-Metadaten sind kein
Feld des Root-Manifests. Falls vorhanden, werden sie ausschließlich in der
abschließenden strukturierten Annotation der deklarierten `.ino`-Hauptdatei des
Examples verfasst. Die exakten bestehenden Examples-Felder bleiben für Examples
maßgeblich.

Die Wurzel wird in fähigkeitsbezogenen Phasen validiert, nicht als ein
monolithisches Objekt:

1. das Root-/Kernschema und die Examples-Referenzen werden geparst und
   validiert;
2. wenn die Kernvalidierung erfolgreich ist, werden der optionale
   Tutor-Descriptor und die abschließenden Annotationen der Hauptdateien
   unabhängig davon geprüft;
3. die Examples-Fähigkeit wird genau dann aktiviert, wenn die Kernvalidierung
   erfolgreich ist;
4. die Tutor-Fähigkeit wird nur aktiviert, wenn jeder Tutor-Descriptor, jede
   referenzierte Tutor-Datei, jeder Hash, jedes Schema, jeder Graph und jede
   Annotationsreferenz erfolgreich ist.

Ein ungültiger oder fehlender optionaler Tutor-Descriptor DARF NICHT ansonsten
gültige Examples ungültig machen. Ein Fehler nur im Tutor ergibt Examples =
gültig und Tutor-Fähigkeit = ungültig, gefolgt vom vollständigen eingebauten
Tutor-Fallback. Unbekannte Felder im Kernteil der Examples bleiben
Kern-Validierungsfehler. Unbekannte Felder in Tutor-Descriptoren oder
Tutor-Dateien sind ausschließlich Tutor-Validierungsfehler.

Es DÜRFEN nur ausdrücklich referenzierte Dateien abgerufen werden. Das
Durchsuchen von Verzeichnissen ist verboten. Pfade MÜSSEN begrenzt und relativ
sein, unterhalb des erwarteten tutor/- bzw. Examples-Pfads liegen und frei von
Traversal-, URL-, Host- und Query-Syntax sein.

### 6.3 Eingebettete Tutor-Annotation des Beispiels

Example-spezifische Tutor-Metadaten MÜSSEN am Ende der deklarierten
`.ino`-Hauptdatei des Examples gespeichert werden. Sie sind optional und kein
Teil des normalen Example-Quelltexts. Der kanonische Block lautet:

~~~cpp
/* @unosim-tutor
schemaVersion: 1
topics:
  - functions
primaryTopic: functions
strategy: exploration-policy
learningObjectives:
  - Funktionen und ihren Zweck verstehen.
  - Übergabeparameter verstehen.
@end-unosim-tutor */
~~~

Es MUSS null oder einen solchen Block je Example geben. Nur die deklarierte
`.ino`-Hauptdatei darf ihn enthalten; sekundäre Dateien und `.h`-Dateien dürfen
keinen definieren. Die öffnende Markierung lautet genau `/* @unosim-tutor`, die
schließende Markierung genau `@end-unosim-tutor */`. Der Block MUSS nach dem
letzten C++-Token des Sketches stehen, und nach seiner schließenden Markierung
darf nur Leerraum folgen. Ein doppelter Block, eine Markierung mitten im
ausführbaren Quelltext oder ein nicht abgeschlossener Block ist ungültig. Eine
Annotation ist optional.

Die Annotationsnutzlast sind strikte YAML-Kerndaten mit Schema-Version 1 oder 2
und ohne zusätzliche Felder. Der vollständige UTF-8-Annotationsblock ist vor dem
YAML-Parsing auf 16 KiB begrenzt:

~~~yaml
schemaVersion: 1
topics: [functions]
primaryTopic: functions
strategy: exploration-policy
learningObjectives:
  - Funktionen und ihren Zweck verstehen.
~~~

`topics` ist eine optionale Liste sicherer Tutor-IDs. `primaryTopic` ist
optional, setzt aber `topics` voraus und MUSS einer von dessen Werten sein.
`strategy` ist eine optionale sichere Tutor-Strategie-ID. `learningObjectives`
ist eine optionale Liste von höchstens 10 von der Lehrperson verfassten
Lernzielen; jedes Lernziel ist getrimmt, nicht leer, höchstens 500
Unicode-Zeichen lang und frei von NUL-/Steuerzeichen. Lernziele sind schlichte
begrenzte Daten: Markdown, HTML, ausführbare bzw. Template-Semantik und
verschachtelte Strukturen werden nicht interpretiert. Doppelte YAML-Schlüssel,
benutzerdefinierte Tags, unbekannte Felder, nicht unterstützte
Schema-Versionen, ungültige IDs und ungültige Grenzen machen die Annotation
ungültig.

Schema-Version 2 erlaubt zusätzlich einen Inline-Fokus der Lehrperson
(Version 1 DARF diese Felder NICHT enthalten):

~~~yaml
schemaVersion: 2
focus:
  - id: indizierung
    title: Indizierung
    objective: Elemente über den Index ansprechen.
    questions:
      - kind: concept
        text: Welcher Index gehört zum dritten Element von `werte`?
afterFocus: free
~~~

Schema-Version 3 behält jedes Feld der Version 2 bei und erlaubt zusätzlich eine
optionale geprüfte `reference` an einer Fokusfrage (Abschnitt 6.4); die
Versionen 1 und 2 DÜRFEN sie NICHT enthalten.

`focus` ist eine geordnete Liste von 1 bis 8 Fokusbereichen mit eindeutigen
sicheren IDs. Jeder hat einen begrenzten `title` (160) und `objective` (500)
sowie 1 bis 6 `questions`, jede mit einem `kind` (`recall`, `concept`,
`application`, `prediction`, `transfer`) und einem begrenzten `text` (500; keine
URLs, keine Steuerzeichen). Der Server baut daraus ein Topic
`inline-<exampleId>`: ein Concept je Fokusbereich, Mastery durch eine
erfolgreiche Probe (Bewertung mindestens 3) je Frage dieses Bereichs, die
Standard-Bewertungsprogression und keine Fakten-Anforderungen. Dieses Topic wird
vor jedem Repository-Topic ausgewählt und braucht keine Aktivierung durch
Sketch-Fakten. `afterFocus` setzt `focus` voraus und hat den Standardwert
`free`: Sobald jeder Fokusbereich gemeistert ist oder der Fokus keine Frage mehr
hat, setzt der Tutor als freier Tutor fort, und für dieses Example wird kein
Repository-Topic verwendet. Mit `afterFocus: topics` setzt er stattdessen mit
den durch Fakten zugeordneten Repository-Topics fort.

Eine Annotation der Schema-Version 2 oder 3 KANN `aspects` auflisten: bis zu
elf verschiedene Aspekt-IDs (Abschnitt 7.1). Wenn der Aspektfluss plant, werden
diese Aspekte zuerst in der aufgelisteten Reihenfolge abgefragt, vor den
übrigen Aspekten des Sketches; ein Aspekt, den die lernende Person vertiefen
wollte, kommt dennoch vor ihnen. Ein Aspekt, den der Sketch nicht hat oder für
den das Repository keine Datei hat, wird ignoriert.

Der aktuelle Sketch bleibt auch für den Fokus die faktische Autorität
(Abschnitt 14). Code-Begriffe in Fragetexten MÜSSEN in Backticks stehen, und
jede Frage MUSS mindestens einen nennen; der Qualitätsvalidator für Course
Content weist eine Frage ohne Begriff, einen Begriff in Backticks, der im
Sketch außerhalb von Kommentaren nicht vorkommt, mehr als eine Frage in einem
Text sowie Lösungscode ab. Zur Laufzeit gilt eine Frage nur, solange alle ihre
Begriffe im aktuellen Sketch außerhalb von Kommentaren vorkommen, und die
Mastery eines Bereichs zählt nur seine anwendbaren Fragen. Bleiben weniger als
die Hälfte der Begriffe des gesamten Fokus übrig, gilt der Sketch als anderes
Programm, und keine Frage ist anwendbar. Ohne anwendbare Frage ist der Fokus
pausiert: Der freie Tutor antwortet, kein Repository-Topic übernimmt, und der
Fokus wird fortgesetzt, wenn der Code zurückkehrt.

Im Lernunterstützungszyklus (LearningQuestions 3.10, jede Anfrage des Browsers)
hält eine schwache Antwort (Bewertung 1 oder 2) die Fokusfrage mit ihrer
Identität offen; die Rückmeldung des Providers trägt den Hinweis. Eine Klärung
behält die Frage ebenfalls; zwei von der lernenden Person angeforderte Klärungen
erlauben das Überspringen, und drei Antwortversuche erlauben die freiwillige
Anforderung der Musterantwort. Eine Anfrage ohne die Support-Bindung behält die
MVP-Regel: Dieselbe Fokusfrage wird nach einer schwachen Antwort noch einmal
gestellt, und eine zweite schwache Antwort geht weiter. Ein Fokus, dem die
Fragen ausgegangen sind, wird nicht als verstanden gemeldet: Der
`focusProgress` der Antwort unterscheidet `active`, `completed`, `open` und
`paused`, benennt die offenen Bereiche, und der freie Tutor erhält deren
Lernziele. Der Fokustext ist fest, daher beeinflusst die adaptive Schwierigkeit
die Rückmeldung und den freien Tutor, nicht die Frage. Eine von der lernenden
Person angeforderte Klärung erklärt diese Frage mit anderen Worten, während sie
ihre Identität und ihr Lernziel behält.

Course Content und der Tutor verwenden die C++-Begriffe ([basic.def],
[basic.start.static]): Jede Variablendefinition ist auch eine Deklaration;
`int a;` ist eine Definition ohne expliziten Initialisierer, nicht eine ohne
Initialisierung; `int a = 0;` ist eine Definition mit explizitem
Initialisierer, und sein `=` ist keine Zuweisung; `a = 3;` in einer Funktion ist
eine Zuweisung; ein globales `int` oder ein lokales `static int` ohne
expliziten Initialisierer beginnt bei null, ein lokales automatisches `int`
(ohne `static`) hat keinen festgelegten Wert; `extern int a;` ist eine reine
Deklaration. Der Qualitätsvalidator weist die vollständigen älteren
Behauptungen in Example-Quelltext und Annotationen ab, etwa „Definition =
Deklaration + Initialisierung“ oder die Bezeichnung von `int a;` als bloße
Deklaration (`inline-focus-non-cpp-terms`). Er lässt verneinte Behauptungen und
Sätze durch, die diese Begriffe lediglich nennen, und beurteilt keine Behauptung
ohne Aussage in derselben Zeile; er ist daher eine Sperre gegen die alte
Formulierung, kein Terminologienachweis. Der System-Prompt des Tutors enthält
diese Regeln.

Der Server extrahiert und validiert den Block an der Ladegrenze für Course
Content. Die Annotation wird getrennt im unveränderlichen Server-Snapshot
transportiert. Die Example-API, Browser/Editor, Compiler und Simulator erhalten
nur den bereinigten Sketch-Quelltext, wobei ein normaler abschließender
Zeilenumbruch erhalten bleibt. Das Entfernen des Blocks verändert die
Zeilennummern des tatsächlich vorangehenden C++-Programms nicht.

Hat ein strukturell erkannter Block ungültige YAML- oder Schemadaten, MUSS der
Server den Block entfernen bzw. verbergen, das bereinigte Example nutzbar halten
und die gesamte Repository-Tutor-Fähigkeit als ungültig markieren. Kein
teilweises Repository-Tutor-Bundle DARF aktiviert werden. Eine nicht
abgeschlossene oder anderweitig fehlerhafte Markierung hat dasselbe sichere
deterministische Ergebnis: Es werden keine Lehrenden-Metadaten offengelegt oder
ausgeführt, und die Tutor-Fähigkeit fällt vollständig zurück, wenn die
Validierung keine gültige Annotationsgrenze feststellen kann.

### 6.4 Inhalt von Musterantworten (Schema-Version 3)

Die Regeln und Schwellenwerte der Lernunterstützung gehören
[LearningQuestions 3.10](ssot_function_definition_LearningQuestions.md#310-antwortversuche-klärung-musterantwort-und-überspringen).
Das Umsetzungs-Backlog ist dessen Abschnitt 21 (TUT-01 bis TUT-08).
Examples, Topics und eingebaute Fragen SOLLEN geprüfte Musterantworten mit einer
Erklärung unterstützen, die ausdrücklich an die Frage und deren anwendbare
Sketch-, Board- und Annahmenbedingungen gebunden sind. Referenzen sind begrenzte
schlichte Bildungsdaten, niemals Repository-Prompts, ausführbare Ausdrücke,
Templates oder Ersatz-Sketches. Gleichwertige richtige Antworten bleiben
akzeptabel; eine einzelne wörtliche Antwort ist kein universelles
Bewertungsraster.

Eine Referenz wird an eine Frage mit festem Text angehängt: eine Fokusfrage in
der Annotation `schemaVersion: 3` oder eine Topic-Frage (mit `text`, nicht
`template`) im Topic `schemaVersion: 3`:

~~~yaml
reference:
  answer: "1"
  explanation: "Im ersten Durchlauf ist i = 7, also 1 << 7 = 128. 200 & 128 = 128, und 128 && 1 ist wahr: Serial.print gibt 1 aus."
  accept: ["1", "200 = 1"]          # optional, kurze Antworten, die sicher richtig sind
  assumptions: ["a = 200"]          # optional, Werte, die die Frage selbst setzt
  requiresCode:                     # erforderlich, die Codezeilen, von denen die Antwort abhängt, in Reihenfolge
    - "for (int i = 7; i >= 0; i--) {"
    - "Serial.print(a & (1 << i) && 1);"
  # reviewedCode: "..."             # nur Topic-Fragen (dort erforderlich): das vollständige geprüfte Programm
  # reviewedBoard: uno              # nur Topic-Fragen, optional: das Board, für das geprüft wurde
~~~

`answer` (300), `explanation` (1 500), bis zu 8 `accept`-Einträge (120), bis zu
6 `assumptions` (160) und 1 bis 8 `requiresCode`-Zeilen (160) sind begrenzt,
URL-frei und frei von Steuerzeichen; ein Codeblock oder ein Ersatz-Sketch macht
die Referenz ungültig. Eine Referenz ist an das exakte Programm und das Board
gebunden, für das sie geprüft wurde: eine Fokus-Referenz an ihr Example und das
Board des Examples (sie darf weder `reviewedCode` noch `reviewedBoard` tragen),
eine Topic-Referenz an ihr erforderliches `reviewedCode` (höchstens 8 000
Zeichen, Zeilenumbrüche und Tabulatoren als einzige Steuerzeichen), das jeden
`requiresCode`-Eintrag als ganze Zeile enthalten MUSS, und an ihr optionales
`reviewedBoard` (Standard `uno`). Der Server schlägt die Referenz anhand des
exakten Textes der gestellten Frage nach. `accept` ist kein universelles
Bewertungsraster: Eine dort aufgeführte Antwort erhält 5 mit bestätigender
Rückmeldung, und eine einzelne Zahl, die einer numerischen `answer`
widerspricht, erhält höchstens 2 mit einem neutralen Hinweis; wenn die Referenz
entscheidet, ersetzt ihre Rückmeldung die Formulierung des Modells. Jede andere
Antwort bleibt der Beurteilung durch den Tutor überlassen.
Bestehende v1-/v2-Nutzlasten DÜRFEN neue Felder NICHT stillschweigend
akzeptieren. Alte Inhalte ohne Referenzen bleiben gültig; eine fehlende
Referenz ist kein Validierungsfehler des Tutor-Bundles. Fehlerhafte neu
deklarierte Referenzdaten folgen der bestehenden atomaren Tutor-Validierungsgrenze
und machen ansonsten gültige Examples niemals ungültig.

Die Anwendbarkeit einer Referenz wird gegen den aktuellen Editor-/Projektcode,
das Board und die ausdrücklichen Annahmen der Frage geprüft, nicht bloß gegen
die unveränderliche Example-Revision oder das Vorhandensein eines
Variablennamens: Jede Projektdatei MUSS der geprüften Datei Zeichen für Zeichen
gleichen (nur Leerraum am Dateiende wird ignoriert), mit demselben Board. Es
wird keine Normalisierung von Kommentaren, Abständen oder Zeilenumbrüchen
vorgenommen, weil jede davon die Bedeutung in C++ ändern kann (eine
Kommentarmarkierung in einem String-Literal, der Zeilenumbruch, der ein
`#define` beendet). Die einzige erlaubte Abweichung ist der Anfangswert einer
Variablen, die die Frage selbst setzt (`assumptions`, z. B. `byte a = 37;`
geändert zu `byte a = 200;` für `a = 200`), und zwar nur an ihrer einzigen
Deklaration `<type> name = <plain literal>;` in der Präambel auf Dateiebene vor
dem ersten `{`. Der Typ MUSS ausdrücklich mit arithmetischen Typwörtern benannt
sein (`byte`, `int`, `unsigned long`, `uint8_t`, …, optional `const`, `static`,
`volatile`); `auto`, `decltype` oder jeder andere Name liefert keine Stelle. Das
neue Literal behält die Art (dezimal, hexadezimal, binär, Zeichen) und das
Suffix des geprüften Literals, sodass sich der Typ der Variablen nicht ändern
kann (`37` → `200`, niemals `37u`). Die Präambel wird wie C++ gelesen:
geschlossene Block- und Zeilenkommentare (etwa der Kopfkommentar eines
Examples) sind erlaubt; ein String- oder Zeichenliteral, eine
Zeilenfortsetzung oder jede Präprozessor-Direktive (`#`, auch nach einem
Kommentar, oder das Digraph `%:`) beendet die sichere Präambel, da ein Makro wie
`#define byte auto` ändern kann, was ein Typname bedeutet. Ein Programm mit
weiteren Projektdateien erlaubt überhaupt keine Wertänderung, da eine andere
Datei ein solches Makro definieren kann. Eine spätere Zuweisung an dieselbe
Variable wird niemals zu variable. Wo keine einzelne sichere
Deklaration existiert, DARF kein Wert geändert werden. Jede andere Änderung,
etwa ein negierter Ausdruck, ein eingefügtes `i = 0;`, eine verschobene Zeile
oder eine umformatierte Zeile, macht die Referenz unanwendbar. Das Ändern von
`a = 37` zu `a = 200` DARF NICHT eine Referenz für den alten Wert aktiv
lassen. Eine Vorhersagefrage, die ausdrücklich `a = 200` annimmt, MUSS diese
Annahme auch dann verwenden, wenn der Standardwert des Examples 37 ist. Veraltete
Referenzen DÜRFEN korrekte Antworten der Lernenden NICHT ablehnen und NICHT als
verifizierte Lösungen angezeigt werden. Wo keine anwendbare, unterstützte
Referenz existiert, weist der Tutor auf diese Einschränkung hin, statt eine
autoritative Antwort zu erfinden.

Repository-Strategien können die von der Anwendung verantworteten
Schwellenwerte für Klärung oder Antwortversuche nicht senken, keine frühe
Lösung anfordern, Unterstützung nicht als Mastery zählen und die regulären
Regeln gegen das Offenlegen von Antworten nicht abschalten. Referenzfelder sind
kein Fragetext: Validatoren und Wächter MÜSSEN eine legitime, autorisierte
Musterantwort von einer Frage unterscheiden, die ihre eigene Antwort offenlegt.

## 7. Tutor-Manifest und Atomarität des Tutor-Bundles

Das optionale tutor/manifest.yaml verwendet Schema-Version 1:

~~~yaml
schemaVersion: 1
defaultStrategy: socratic
topics:
  - id: arrays
    path: tutor/topics/arrays.yaml
    sha256: <64 hexadezimale Kleinbuchstaben>
strategies:
  - id: socratic
    path: tutor/strategies/socratic.yaml
    sha256: <64 hexadezimale Kleinbuchstaben>
~~~

defaultStrategy ist optional. topics und strategies können jeweils leer sein;
dies unterstützt ausdrücklich ein Repository nur mit Strategien und ein
Repository nur mit Topics. Tutor-Manifest `schemaVersion: 1` bleibt genau dieser
Vertrag: Es hat die oben genannten bestehenden Felder und kein Feld
`phaseStrategies`. Tutor-Manifest `schemaVersion: 2` behält jedes v1-Feld bei und
KANN die festen optionalen Einträge `phaseStrategies.deepen` und
`phaseStrategies.expand` hinzufügen; jeder Eintrag darf nur eine Strategie
referenzieren, die im selben validierten Bundle aufgeführt ist. Eine künftige
Implementierung MUSS beide Versionen unterstützen. Ein v1-Manifest funktioniert
daher unverändert weiter, während ein unbekanntes Feld in einem strikten
v1-Manifest ungültig bleibt, statt als v2-Feld umgedeutet zu werden.
IDs sind eindeutig und sichere IDs in Kleinbuchstaben. Dateianzahl,
Einzeldateigrößen, Tutor-Gesamtbytes und die Gesamtzahl referenzierter Dateien
werden durch die Serverkonfiguration begrenzt.

Die Validierung der Tutor-Fähigkeit ist alles oder nichts:

- ein fehlerhaftes Tutor-Manifest macht die gesamte Tutor-Fähigkeit ungültig;
- ein fehlendes Topic bzw. eine fehlende Strategie oder ein Hash-Abgleichsfehler
  macht die gesamte Tutor-Fähigkeit ungültig;
- ein unbekanntes Feld, eine nicht unterstützte Schema-Version, eine doppelte
  ID, ein ungültiger Pfad, eine ungültige Abhängigkeit, eine zyklische
  Abhängigkeit oder eine fehlerhafte Referenz auf Frage, Scaffold oder Mastery
  macht die gesamte Tutor-Fähigkeit ungültig;
- eine ungültige Phasenstrategie-Referenz, ein fehlerhaftes begrenztes
  Vertiefungskriterium, ein unbekanntes Erweiterungsziel oder ungültige
  Erweiterungsdaten machen die gesamte Tutor-Fähigkeit ungültig;
- eine Annotation, die auf ein unbekanntes Topic oder eine unbekannte Strategie
  verweist, macht die gesamte Tutor-Fähigkeit ungültig;
- eine ungültige eingebettete Annotation macht die gesamte Tutor-Fähigkeit
  ungültig, aber nicht ansonsten gültige Examples;
- keine beliebige Teilmenge gültiger Tutor-Dateien DARF aktiviert werden.

Die Examples-Fähigkeit bleibt aktiv, solange ihr eigener Kern-Snapshot gültig
ist. Tutor-Diagnosen MÜSSEN den Grund des Fähigkeits-Fallbacks offenlegen, ohne
Geheimnisse oder rohe nicht vertrauenswürdige Dateiinhalte offenzulegen.

### 7.1 Aspektdateien

Ein Tutor-Manifest beider Schema-Versionen KANN Aspektdateien auflisten:

~~~yaml
aspects:
  - id: branching
    path: tutor/aspects/branching.yaml
    sha256: <64 hexadezimale Kleinbuchstaben>
~~~

Eine Aspektdatei beschreibt einen Aspekt eines Sketches, den die Anwendung
selbst erkennt (die feste Menge des Aspektdetektors, zum Beispiel `branching`,
`loops`, `variables`), und die Fragezuordnungen, die ihn prüfen:

~~~yaml
schemaVersion: 1
id: branching
title: Verzweigungen
objective: <was die lernende Person können soll>
assignments:
  - id: branching-predict-value
    level: 3            # 1 erkennen, 2 erklären, 3 vorhersagen, 4 ändern
    task: <was die Frage die lernende Person tun lassen muss, an das Modell gerichtet>
    needs: [condition, variable]   # was die gewählte Stelle bieten muss
    fallback: "Betrachte die Bedingung {code} in {function}: ...?"
    graphic: activity   # optional; `activity-error` zeigt das Diagramm mit einem absichtlichen Fehler, der zu finden ist
~~~

Eine Zuordnung enthält keine fertige Frage. `task` sagt dem Modell, wonach es an
einer von der Anwendung gewählten Stelle fragen soll; `fallback` ist die Frage,
die die lernende Person erhält, wenn die Formulierung des Modells diese Stelle
nicht benennt. Ein Fallback verwendet nur die Platzhalter `{code}`, `{function}`
und `{name}`, enthält `{code}` oder `{name}`, ist genau eine Frage und besteht
die Formulierungsregel der Invariante 10 von
[TutorQualityGates](ssot_function_definition_TutorQualityGates.md). Jede
Aspektdatei liefert auf jeder der vier Stufen mindestens zwei Zuordnungen. `id`
ist im Manifest eindeutig und gleich der `id` der Datei. In der Aspektdatei
`diagrams` trägt jede Zuordnung ein `graphic`: Dieser Aspekt fragt nach dem
Aktivitätsdiagramm, das die Anwendung zeichnet.

Aspektdateien sind Teil des Tutor-Bundles: Eine fehlende, hash-abweichende oder
ungültige Aspektdatei macht die gesamte Tutor-Fähigkeit ungültig, wie ein Topic.
Ein Manifest ohne `aspects` ist gültig und belässt den Topic-Katalog in der
Zuständigkeit. Eine Anwendung, die das Feld `aspects` nicht kennt, weist das
Manifest als unbekanntes Feld ab; ein Repository fügt daher Aspektdateien erst
hinzu, nachdem jede verwendende Anwendung sie unterstützt.

Die Aspektdateien werden verwendet, sofern die lernende Person die Planung nach
Aspekten in den Tutor-Einstellungen nicht abgeschaltet hat; der Ablauf ist in
[TutorQualityGates Abschnitt 9](ssot_function_definition_TutorQualityGates.md#9-aspektfluss)
spezifiziert.

### 7.2 Modellliste des Tutors

Ein Tutor-Manifest beider Schema-Versionen KANN genau eine Modellliste nennen
(ADR 0012):

~~~yaml
models:
  path: tutor/models.yaml
  sha256: <64 hexadezimale Kleinbuchstaben>
~~~

Der Pfad ist fest `tutor/models.yaml`. Die Datei legt fest, welche Modelle
`Automatisch` verwenden darf
([LearningQuestions 7.3](ssot_function_definition_LearningQuestions.md#73-modellwahl-und-modellverfügbarkeit)):

~~~yaml
schemaVersion: 1
models:
  - model: openai-gpt-5.6-luna
    tier: approved          # approved | fallback | excluded
    temperature: 1          # optional, 0 bis 2
    check:                  # Pflicht bei approved
      date: 2026-12-20
      reference: TUT-07 live comparison
  - model: openai-gpt-5.6-*
    tier: fallback
~~~

Schema-Version 1 gilt nur für KI:connect. Version 2 ordnet die Einträge den
Providern zu (ADR 0014):

~~~yaml
schemaVersion: 2
providers:
  kiconnect:
    - model: openai-gpt-5.6-luna
      tier: approved
      temperature: 1
      check: { date: 2026-12-20, reference: TUT-07 live comparison }
  openrouter:
    - model: vendor/model-a
      tier: approved
      check: { date: 2027-01-10, reference: TUT-07 live comparison }
      recommend:            # optional, nur in Version 2
        name: Model A       # 1 bis 60 Zeichen, keine Steuerzeichen
        hint: fast          # optional: fast | thorough
~~~

Zulässig sind nur Provider-IDs, die UnoSim kennt; eine Adresse nennt die Datei
nie. Ein Nachweis unter `check` gilt nur für den Provider, bei dem der Vergleich
lief. Fehlt `kiconnect`, hat KI:connect eine leere Liste. `recommend` empfiehlt
ein Modell in den Tutor-Einstellungen: nur bei exakter Modell-ID, nur mit Stufe
`approved` oder `fallback`, höchstens viermal je Provider. Eine Anwendung, die
Version 2 nicht kennt, weist die Datei ab; ein Repository stellt daher erst um,
nachdem jede verwendende Anwendung sie unterstützt.

Höchstens 64 Einträge je Provider; jedes `model` kommt dort nur einmal vor. Ein Eintrag mit `*`
ist ein Muster, das auf die ganze Modell-ID passt. Ein exakter Eintrag darf
kein offensichtliches Nicht-Chat-Modell nennen. Unbekannte Felder sind
ungültig.

Anders als Topics, Strategien und Aspekte ist die Modellliste **nicht** Teil
der Atomarität des Tutor-Bundles: Eine fehlende, hash-abweichende oder
ungültige Modellliste lässt die Tutor-Fähigkeit gültig, und ein ungültiges
Tutor-Bundle macht eine gültige Modellliste nicht ungültig. Der Server liest
die Modellliste nur aus der konfigurierten Standardquelle, nie aus einer
Browser-Übersteuerung, und behält bei einer ungültigen Fassung die zuletzt
gültige. Die Bytes der Datei zählen zu den Tutor-Gesamtbytes.
Weil der Server eine ungültige Modellliste nur protokolliert, meldet das
Qualitäts-Gate `npm run validate:tutor-course-content` sie als Fehler
`invalid-tutor-model-list`; so wird sie im Kursinhalte-Repository nicht
gemergt.

## 8. Topic-Modell

Topics beschreiben, was gelernt werden soll. Ein generisches Topic besitzt:

- ID, Titel, Locale und begrenzten Zieltext;
- geschlossene faktenbasierte Aktivierungsanforderungen;
- Concepts und deren begrenzte Voraussetzungen;
- Fehlvorstellungen und Indikatoren;
- Mastery-Anforderungen;
- Fragetext/-daten, Fragenart, Anwendbarkeitsanforderungen und
  Schwierigkeitsbereiche;
- inhaltsspezifische Scaffolds und deren Verweise auf Folgefragen;
- Einstiegs-Concepts und bevorzugte Concept-Reihenfolge;
- optionale begrenzte Vertiefungskriterien und Topic-Erweiterungsziele gemäß
  Abschnitt 9.2.

Die unterstützten Fragenarten bleiben genau:
recall, concept, application, prediction und transfer.

Die bisherige Pilotannahme eines einzigen Topics memory-and-data-types wird aus
dem generischen Schema entfernt. Die bestehenden Pilotfelder werden wie folgt
normalisiert:

- Daten zu Concept, Frage, Scaffold, Mastery, Fact-Matcher und Abhängigkeiten
  bleiben erhalten, soweit sie gültig sind;
- die Concept-Reihenfolge bleibt Topic-Inhalt;
- Felder der Antwortpolitik wie Zuordnungen von Bewertung zu Aktion gehören der
  EffectiveTutorStrategy, nicht einem Topic;
- jedes veraltete Pilotfeld der Antwortpolitik wird nur über einen
  ausdrücklichen Kompatibilitäts-Normalisierer akzeptiert und kann die wirksame
  Strategie nicht überschreiben.

Repository-Text besteht aus nicht vertrauenswürdigen Bildungsdaten. Er ist begrenzt, auf
Steuerzeichen geprüft, URL-frei und wird ausschließlich als strukturierter
didaktischer Kontext weitergereicht.

Curriculum-Topic `schemaVersion: 1` bleibt genau dieser Vertrag und hat keine
Felder `deepening` oder `extensions`. Curriculum-Topic `schemaVersion: 2` behält
jede v1-Semantik bei und KANN die optionalen begrenzten Felder `deepening` und
`extensions` gemäß Abschnitt 9.2 hinzufügen. Curriculum-Topic `schemaVersion: 3`
behält jede v2-Semantik bei und KANN einer Frage mit festem Text eine geprüfte
`reference` hinzufügen (Abschnitt 6.4). Eine künftige Implementierung MUSS
beide Versionen unterstützen. Ein v1-Topic funktioniert daher unverändert
weiter und verwendet den normativen Anwendungsstandard für die Vertiefung; die
strikte v1-Validierung deutet Felder, die nur v2 kennt, nicht um.

## 9. Strategiemodell

Strategien beschreiben, wie der Tutor lehrt. Eine Strategiedatei verwendet ein
striktes, versioniertes, geschlossenes Schema:

~~~yaml
schemaVersion: 1
id: socratic
questionKindWeights:
  recall: 10
  concept: 25
  application: 35
  prediction: 15
  transfer: 15
sketchSpecificity: prefer
repetition: strict
remediation: scaffold-first
clarification: same-indicator
progression: mastery-then-advance
scaffolding: prefer-content
feedbackVerbosity: short
hintFirst: true
adaptiveDifficulty: current-contract
~~~

Das Schema MUSS erzwingen:

- alle fünf Gewichte der Fragenarten sind vorhanden, ganze Zahlen in 0..100 und
  ergeben in der Summe 100;
- geschlossene Enums für Sketch-Spezifität, Wiederholung, Remediation, Klärung,
  Progression, Scaffolding, Ausführlichkeit der Rückmeldung und adaptive
  Schwierigkeit;
- begrenzte IDs und keine zusätzlichen Felder;
- kein Feld für Prompt, Rolle, systemPrompt, assistantPrompt, rawPrompt, URL,
  ausführbaren Ausdruck, JavaScript, beliebige reguläre Ausdrücke oder externe
  Ressourcen.

Strategiewerte beeinflussen den verhaltenserzeugenden Pfad jeder Tutor-Anfrage.
Sie können eine nicht anwendbare Frage nicht zulässig machen, Sketch-Fakten
nicht überschreiben, die Ein-Frage-Invariante nicht entfernen, die
Antwortvalidierung nicht abschalten und von der Anwendung verantwortete
Sicherheitsregeln nicht ersetzen. Derselbe normalisierte Strategievertrag wird
von der deterministischen Curriculum-Planung und vom Prompt-/Dialogpfad des
freien Tutors verwendet; nach der Erzeugung angehängte Strategiemetadaten sind
keine Anwendung der Strategie.

Die eingebaute Strategie ist normative UnoSim-Politik, keine Aussage über die
Gewichte des aktuellen Planers. Ihre exakten Werte sind:

| Feld | Eingebauter Wert |
|---|---|
| ID | built-in-default |
| Fragengewichte | recall 10, concept 25, application 35, prediction 15, transfer 15 |
| Sketch-Spezifität | prefer |
| Wiederholung | strikte Vermeidung von Beinahe-Duplikaten |
| schwache Antwort | Remediation mit Scaffold zuerst |
| Teilantwort | Klärung desselben Indikators |
| starke Antwort | mastery-then-advance |
| Scaffolding | prefer-content |
| Rückmeldung | short |
| Hinweis zuerst | true |
| adaptive Schwierigkeit | current-contract |

current-contract bewahrt die bestehende Semantik von LearningQuestions: Die
Bewertungsdeltas sind 1: -6, 2: -3, 3: 0, 4: +2 und 5: +4, innerhalb der
bestehenden Begrenzung auf 1..100, des begrenzten Fensters der letzten
Bewertungen und der Grenzen je Schritt. Diese Werte werden vom bestehenden
Vertrag LearningQuestions übernommen; die oben genannten Fragengewichte sind
neue normative Politik der eingebauten Strategie und werden nicht als bereits
bestehende Gewichtung des Planers beschrieben.

### 9.1 Normatives Strategieverhalten

Jede normale Tutor-Anfrage MUSS genau eine EffectiveTutorStrategy verwenden,
bevor der verhaltenserzeugende Pfad läuft. Dies umfasst:

1. ein Repository-Topic mit eingebetteter Example-Annotation;
2. ein Repository-Topic ohne eingebettete Example-Annotation;
3. eine Repository-Strategie ohne Topics;
4. ein Repository mit Topics, wenn kein Topic zum aktuellen Sketch passt;
5. einen beliebigen, selbst geschriebenen oder lokalen Sketch;
6. ein Repository nur mit Examples;
7. kein Course-Repository; und
8. den Fallback bei ungültiger Tutor-Fähigkeit.

Topic-Planung und Strategieauswahl sind unabhängige Belange. Ein Topic
beantwortet, was gelernt werden soll. Eine EffectiveTutorStrategy beantwortet,
wie der Tutor lehrt. Das Erreichen des Pfads des freien Tutors, weil kein Topic
anwendbar ist, DARF NICHT eine vom Repository gewählte Strategie auf
built-in-default zurücksetzen. Nur eine ungültige Tutor-Fähigkeit deaktiviert
Repository-Topics und Repository-Strategien gemeinsam.

Der Vorrang der Strategie ist:

1. eine eingebettete Example-Strategie, aber nur, wenn ein gültiger aktiver
   Example-Kontext diese Strategie definiert;
2. die validierte defaultStrategy des Tutor-Manifests; dann
3. built-in-default.

Beliebige oder lokale Sketches haben keine Strategie je Example und verwenden
daher die defaultStrategy des Repositorys, sofern vorhanden, andernfalls
built-in-default.

Der Vorrang der Topics bleibt:

1. anwendbares eingebettetes primaryTopic;
2. andere anwendbare eingebettete Topics;
3. durch Fakten zugeordnete Repository-Topics; dann
4. kein Topic, wobei der Pfad des freien Tutors mit der bereits gewählten
   EffectiveTutorStrategy verwendet wird.

Die operative Bedeutung der Strategiefelder ist:

- `questionKindWeights` sind deterministische Präferenzen unter ansonsten
  anwendbaren Kandidatenfragen, nach den Einschränkungen durch faktische
  Anwendbarkeit und Schwierigkeit. Im Pfad des freien Tutors werden sie zu einer
  von der Anwendung verantworteten Orientierung über bevorzugte Fragenarten.
  Sie sind keine Garantien statistischer Häufigkeit. Ein Gewicht von null
  bedeutet am wenigsten bevorzugt und wird vermieden, wenn eine Alternative
  existiert; es ist kein absolutes Verbot, wenn nur diese Art didaktisch und
  faktisch möglich ist.
- `sketchSpecificity: prefer` hält jede Frage mit dem aktuellen Sketch
  verbunden und erlaubt zugleich einen konzeptionellen oder Transfer-Schritt
  über den wörtlichen Code hinaus; `strict` verankert die Frage direkt in
  konkreten Konstrukten oder Fakten des Sketches. Keiner der Modi erlaubt
  erfundene Sketch-Fakten.
- `repetition: strict` vermeidet semantische Beinahe-Duplikate und repariert
  oder regeneriert eine wiederholte Frage, wo möglich; `relaxed` erlaubt eine
  sinnvolle erneute Betrachtung aus anderem Blickwinkel und vermeidet dennoch
  wörtliche oder nahezu identische Wiederholung. Die Kern-Schleifensicherung
  gilt für beide.
- `remediation: scaffold-first` liefert nach einer schwachen Antwort einen
  begrenzten Hinweis oder ein Scaffold vor der nächsten fokussierten Frage;
  `question-first` bevorzugt eine kleinere Diagnosefrage ohne sofortigen
  inhaltlichen Hinweis, erlaubt aber weiterhin eine kurze Rückmeldung, die die
  Lücke benennt.
- `clarification: same-indicator` bleibt beim selben unmittelbaren
  konzeptionellen oder Code-Aspekt mit einer anderen Probe; `new-indicator`
  bevorzugt einen benachbarten Aspekt desselben Lernkontexts, bevor zum
  vorherigen zurückgekehrt wird. Der freie Modus erfindet keine formalen
  Indikator-IDs.
- `progression: mastery-then-advance` KANN nach einer starken Antwort eine
  Festigungs- oder Mastery-Probe verwenden, bevor es weitergeht;
  `advance-immediately` geht, wo möglich, direkt zu einem anderen relevanten
  Concept oder Aspekt über, nachdem die bestehende Semantik von answerRating
  eine ausreichend starke Antwort erkannt hat.
- `scaffolding: prefer-content` bevorzugt ein gültiges Topic-Inhalts-Scaffold
  und weicht auf erzeugtes, von der Anwendung verantwortetes Scaffolding aus,
  wenn keines existiert oder kein Topic-Plan existiert; `prefer-generated`
  bevorzugt erzeugtes Scaffolding auch dann, wenn Inhalts-Scaffolds existieren,
  außer eine inhaltsspezifische Voraussetzung ist für die faktische
  Korrektheit nötig.
- `feedbackVerbosity: short` verlangt begrenzte knappe Klassifikation oder
  Hinweis-Rückmeldung; `detailed` verlangt eine etwas ausführlichere Erklärung
  der Lücke oder Begründung. Beide bleiben innerhalb der bestehenden
  Antwort-/Eingabegrenzen und autorisieren niemals eine vollständige Lösung.
- `hintFirst: true` stellt einen begrenzten Hinweis vor die nächste Frage, wenn
  Unterstützung bzw. Remediation angemessen ist; `false` bevorzugt zuerst die
  nächste Diagnosefrage. Es ist didaktische Reihenfolge, keine Einstellung des
  UI-Layouts und ändert die Regel der einen primären Frage nicht.
- `adaptiveDifficulty: current-contract` verwendet den bestehenden Algorithmus
  für adaptive Schwierigkeit und dessen Grenzen aus LearningQuestions.
  Strategie-Schema-Version 1 kann die Schwierigkeitsdeltas nicht neu definieren.
  Künftige Profile erfordern eine ausdrückliche Schema- und SSOT-Erweiterung.

Vom LLM wird nicht verlangt, eine Verteilung der Fragenarten zu erzeugen, die
den konfigurierten Gewichten entspricht. Der gesamte Orientierungstext gehört
UnoSim und wird aus den normalisierten geschlossenen Werten erzeugt;
Repository-Dateien liefern niemals rohe Anweisungen.

### 9.2 Mastery-gesteuerte didaktische Progression

Topic, EffectiveTutorStrategy und didaktische Phase sind getrennte Belange:

- ein Topic definiert, **WAS** gelernt wird;
- die EffectiveTutorStrategy definiert, **WIE** der Tutor lehrt;
- die didaktische Phase definiert, **WO** die lernende Person in der
  begrenzten Progression steht.

Die einzigen normativen Phasen sind `LEARN`, `DEEPEN` und `EXPAND`.
Repository-Inhalt kann keine zusätzlichen Phasennamen definieren. Eine Phase ist
keine Strategie-ID und DARF NICHT allein durch Änderung von Strategiemetadaten
dargestellt werden.

Formale Phasenprogression gibt es nur, solange ein validiertes Repository-Topic
das aktive primäre Topic ist. Ein freier Tutor ohne aktives Topic bleibt normales
Verhalten des freien Tutors und erhebt keinen Anspruch auf formale
Topic-Mastery. Diese Einschränkung gilt auch für beliebige Sketches ohne
passendes Topic.

Topic-Aktivierung und Topic-Mastery verwenden zwei ausdrückliche Domänen. Der
Aktivierungstreffer des `TopicMatcher` ist nur ein Kandidat. Für das aktive
Topic gilt:

- eine Frage ist faktenanwendbar, wenn sie schemagültig ist und jeder
  `requires`-Eintrag der Frage zu den aktuellen Sketch-Fakten passt;
- ein Concept gehört zur aktuellen Topic-Mastery-Domäne, wenn mindestens eine
  seiner Fragen faktenanwendbar ist;
- ein Topic ist ein prüfbarer Erwerbskandidat, wenn es eine nicht leere
  Mastery-Domäne hat und der normale Planer unter den aktiven Regeln für
  Strategie, Schwierigkeit, Wiederholung und Schleifensicherung mindestens eine
  faktenanwendbare Frage erzeugen kann;
- ein Topic-Aktivierungstreffer mit nicht leerer Mastery-Domäne, nicht erfüllten
  Mastery-Kriterien und ohne prüfbare Frage ist ein nicht gemeistertes
  ungelöstes Diagnoseergebnis; die Anwendung DARF es nicht stillschweigend als
  gemeistert behandeln oder damit DEEPEN betreten;
- ein Topic-Aktivierungstreffer mit leerer Mastery-Domäne ist nicht gemeistert
  und weder ein Erwerbskandidat noch ein Progressionshindernis; er kann weder
  eine Topic-Frage noch eine Mastery-Behauptung rechtfertigen;
- ein Concept der Mastery-Domäne, dessen anwendbare Fragen erschöpft sind oder
  das anderweitig derzeit keine frische Probe erzeugen kann, bleibt ein
  ungelöstes Hindernis, wenn seine Mastery-Kriterien falsch sind. Es wird nicht
  stillschweigend aus der Domäne entfernt. Vorhandene Evidenz kann es dennoch
  erfüllen, wenn seine Kriterien bereits wahr sind.

In den folgenden Übergangsregeln bedeutet „aktuell anwendbares Topic“ einen
normalen Treffer des TopicMatcher, der zugleich ein prüfbarer Erwerbskandidat
ist. Ein bloßer Aktivierungstreffer ohne gültige Probe gilt nicht als nicht
gemeistertes Erwerbs-Topic.

Das aktuelle Topic-Schema drückt faktische Anwendbarkeit an Fragen aus, nicht an
Concepts oder einzelnen Mastery-Indikatoren. Es kann daher nicht statisch
garantieren, dass jeder erforderliche Indikator für jeden Sketch eine
faktenanwendbare Probe hat. Dieser Vertrag erfindet keine Anforderungen auf
Concept-Ebene: Ist eine solche Probe nicht verfügbar, bleibt das Concept
ungelöst und blockiert die Topic-Mastery. Das ist eine ausdrückliche
Einschränkung bei Autorenschaft und Laufzeit für das aktuelle Schema.

Topic-Mastery ist anwendungsgesteuert und deterministisch. Sie verlangt, dass
jedes Concept in der nicht leeren aktuellen Mastery-Domäne seine bestehenden
Mastery-Kriterien auf Concept-Ebene erfüllt. Ein Concept ohne faktenanwendbare
Frage liegt außerhalb dieser Auswertung und erzeugt keine falsche Anforderung.
Ein Topic ohne Concept in der Mastery-Domäne ist nicht gemeistert. Die
Anwendung wertet die bestehenden Felder wie folgt aus:

- `minimumSuccessfulProbes` zählt bewertete, gültige Proben für dieses Concept,
  deren `answerRating` das `successRatingAtLeast` dieses Concepts erreicht;
- `successRatingAtLeast` ist die minimale `answerRating`, die eine Probe
  erfolgreich macht;
- `requiredIndicators` verlangt mindestens eine solche erfolgreiche Probe für
  jeden aufgeführten Indikator;
- `minimumDistinctQuestionKinds` verlangt, dass die erfolgreichen Proben die
  konfigurierte Anzahl verschiedener Fragenarten enthalten;
- `recentWeakAnswersAllowed` verwendet die bestehende Semantik schwacher
  Antworten am Ende: Eine schwache Antwort ist eine `answerRating` von `1` oder
  `2`, und das relevante Suffix nach der letzten nicht schwachen Beobachtung
  darf die konfigurierte Toleranz nicht überschreiten. Es ist kein freies
  Zeitfenster;
- ein bewerteter Tutor-Zug ist eine Beobachtung, die an eine validierte Frage,
  ein Concept, einen Indikator und eine Art gebunden ist. Er kann gleichzeitig
  als eine erfolgreiche Probe, eine Indikatorbeobachtung und eine Fragenart
  zählen, kann aber nicht allein mehrere Indikator-IDs erfüllen.

Nach jedem gültigen bewerteten Tutor-Zug bewertet die Anwendung die Mastery des
aktiven Topics erneut anhand aller gesammelten Evidenz. Mastery-Evidenz und
`effectiveDifficulty` sind getrennte Werte: Der bestehende Algorithmus für
adaptive Schwierigkeit KANN die Fragenauswahl beeinflussen, die Schwierigkeit
erklärt aber weder Mastery noch ersetzt sie ein Mastery-Kriterium.

Eine starke Antwort ist nur Evidenz. Das LLM kann Topic-Mastery nicht erklären,
und eine `5` umgeht kein konfiguriertes Mastery-Kriterium. Sobald alle
Kriterien wahr werden, rastet die Anwendung dieses Topic für die aktuelle
Sitzung und Revision als gemeistert ein. Spätere schwache Antworten löschen
diese Einrastung nicht, solange Sitzung und Course-Revision gültig bleiben.

Die Anwendbarkeit eines Topics steuert, ob ein Topic gerade verwendet werden
darf; sie löscht keine sitzungslokale Mastery-Evidenz. Macht eine Änderung der
lernenden Person ein gemeistertes Topic faktenunanwendbar, setzt UnoSim es als
aktives Topic aus, behält aber seinen Zustand als gemeistert, seine Evidenz und
die beibehaltene Phase nach der Mastery für die aktuelle Sitzung bei. Keine
faktenabhängige Frage, keine Topic-Behauptung und keine Phasenaktion DARF dieses
Topic verwenden, solange es unanwendbar ist. Wird dasselbe Topic in derselben
Sitzung wieder faktenanwendbar, bleibt es gemeistert und setzt seine
beibehaltene Phase `DEEPEN` oder `EXPAND` fort, statt `LEARN` neu zu beginnen.
Ein neuer Tutor-Dialog bzw. eine neue Sitzung oder ein Zurücksetzen von Course-
Quelle, Ref, Revision oder Example-Kontext löscht diesen beibehaltenen Zustand
gemäß dem bestehenden Reset-Vertrag.

Jedes relevante Topic wird genau einer Klasse zugeordnet: gemeistert; nicht
gemeistert und prüfbar; oder nicht gemeistert und ungelöst. Ein ungelöstes Topic
hat eine nicht leere aktuelle Mastery-Domäne mit nicht erfüllten
Mastery-Anforderungen an Concepts, aber der normale Planer kann derzeit keine
gültige frische Probe erzeugen. Es ist weder gleichbedeutend mit Mastery noch
mit einem unanwendbaren Topic.

Nachdem das aktive Topic Mastery erreicht hat, berechnet UnoSim die aktuell
anwendbaren Topics neu und wendet den bestehenden Vorrang an: anwendbares
eingebettetes primäres Topic, andere anwendbare eingebettete Topics, dann durch
Fakten zugeordnete Repository-Topics. Gemeisterte Topics werden bei der
Auswahl für den Erwerb in der aktuellen Sitzung übersprungen. Bleibt ein
anwendbares nicht gemeistertes und prüfbares Topic übrig, wird das Topic mit
dem höchsten Vorrang unter ihnen aktiv, und die Phase bleibt `LEARN`. Somit
wählt ein gemeistertes Topic A plus ein anwendbares prüfbares nicht
gemeistertes Topic B das Topic B in `LEARN`, niemals `DEEPEN` auf A.

Bleibt kein prüfbares nicht gemeistertes Topic übrig, aber ein anwendbares
ungelöstes nicht gemeistertes Topic, ist die Progression blockiert. Die
konzeptionelle Phase bleibt `LEARN`, die Anwendung gibt die sichere Diagnose
`progressionBlockedReason: content-exhausted` aus und markiert das Topic nie als
gemeistert und betritt nie `DEEPEN`. Der bestehende Fallback des freien Tutors
bei `plan == null` KANN eine begrenzte, von der lernenden Person ausgelöste,
am Sketch verankerte Remediationsfrage unter dem normalen Sicherheitsvertrag
liefern, ohne Topic-Mastery-Behauptungen oder neue Topic-Evidenz. Es wird keine
autonome Anfrage erzeugt. Kann keine sichere freie Antwort erzeugt werden,
schlägt die Anfrage als kontrollierter Zustand erschöpfter Inhalte fehl, ohne
Mastery- oder Phasenzustand zu verändern.

`DEEPEN` wird nur zugelassen, wenn jedes aktuell relevante Erwerbs-Topic
entweder gemeistert oder nicht mehr faktenanwendbar ist und kein ungelöstes
nicht gemeistertes Topic als Hindernis übrig bleibt. Ein
Topic-Aktivierungstreffer mit leerer Mastery-Domäne ist kein relevantes
Erwerbs-Topic und wird nie als gemeistert behandelt.

Der Übergang nach `DEEPEN` ist daher deterministisch und erfordert weder ein
besonderes Bedienelement noch eine weitere LLM-Beurteilung. DEEPEN bleibt erst
nach dieser Erwerbsprüfung auf das gemeisterte Topic zentriert und bevorzugt
Anwendung, Vorhersage, Transfer, geänderte Beispiele, Konsequenzen und kleine
konzeptionelle Variationen. Es DARF NICHT ein unzusammenhängendes Topic
aktivieren.

Topic `schemaVersion: 2` KANN optional begrenzte Vertiefungskriterien
definieren:

~~~yaml
deepening:
  minimumSuccessfulProbes: 2
  successRatingAtLeast: 4
  requiredQuestionKinds:
    - transfer
  recentWeakAnswersAllowed: 0
~~~

Die Felder sind wie folgt begrenzt: Proben `1..10`, Erfolgsschwelle `3..5`, eine
bis drei eindeutige erforderliche Arten aus `application`, `prediction` und
`transfer` sowie eine Toleranz für schwache Antworten am Ende von `0..3`. Der
normative Standard, wenn `deepening` fehlt, sind zwei erfolgreiche Proben nach
der Mastery, jede mit einer Bewertung von mindestens `4`, mit mindestens einer
`transfer`-Probe und ohne schwache Probe am Ende. Die Vertiefungs-Evidenz beginnt
beim Übergang von LEARN nach DEEPEN; Antworten vor der Mastery zählen nicht
dazu. Sind die Kriterien erfüllt, erfolgt `DEEPEN -> EXPAND` deterministisch.
Topics der Schema v1 DÜRFEN dieses Feld NICHT enthalten.

`learningObjectives` bleiben in allen drei Phasen anwendbare didaktische
Schwerpunkte: Sie KÖNNEN die Richtung von Frage, Vertiefung und Erweiterung
leiten, definieren aber niemals Mastery, aktivieren kein Topic und wählen keine
Strategie aus. EXPAND KANN eine begrenzte Erweiterungsrichtung oder
Transferaufgabe vorstellen. Es DARF NICHT den Sketch bearbeiten, keine normale
vollständige Lösung liefern, kein Topic erzwingen und nicht behaupten, ein neues
Topic sei aktiv. Ändert die lernende Person den Sketch nicht, KANN der Tutor mit
begrenztem Transfer fortfahren, eine weitere endliche Erweiterungsrichtung
anbieten oder eine gezeigte Lücke erneut aufgreifen, vorbehaltlich der
bestehenden Schleifensicherungen. Er DARF NICHT dieselbe Erweiterung unbegrenzt
wiederholen oder ein neues Topic erfinden.

Eine optionale Erweiterungsliste von Topic v2 sind begrenzte strukturierte
Daten:

~~~yaml
extensions:
  - topic: functions
    objective: Wiederholtes Verhalten kann in eine Funktion ausgelagert werden.
~~~

Jedes Topic mit schemaVersion 2 darf höchstens acht Erweiterungen enthalten.
Jeder Eintrag hat nur eine sichere Ziel-Topic-ID und ein getrimmtes begrenztes
Ziel/eine Begründung (höchstens 500 Unicode-Zeichen, keine Steuerzeichen, URLs,
Prompts, Rollen, Templates, Skripte oder Ausdrücke). Das Ziel MUSS im selben
validierten Tutor-Bundle existieren. Eine Erweiterung ist Bildungsorientierung,
niemals Aktivierungsautorität. Das Ziel wird nur aktiv, wenn der normale
Fact-Matcher seine Anwendbarkeit auf den aktuellen geänderten Sketch belegt.

Nach einer Änderung des Sketches extrahiert UnoSim die Fakten erneut und führt
den normalen Topic-Vorrang erneut aus. Wird während `DEEPEN` oder `EXPAND` ein
neues nicht gemeistertes und prüfbares Topic anwendbar, wird das Topic mit dem
höchsten Vorrang unter ihnen aktiv und beginnt in `LEARN`. Wird ein neues
ungelöstes nicht gemeistertes Topic anwendbar, verlässt die Progression
`DEEPEN`/`EXPAND` in den oben beschriebenen blockierten Zustand `LEARN`; dies
kann nicht durch das Fehlen einer Frage umgangen werden. Wird das aktuelle Topic
unanwendbar, wird dieselbe Auswahl erneut ausgeführt: Ein prüfbares nicht
gemeistertes Topic beginnt in `LEARN`, ein ungelöstes Topic blockiert in
`LEARN`, ein anwendbares gemeistertes Topic setzt seine beibehaltene Phase
`DEEPEN` oder `EXPAND` fort, und wenn kein anwendbares Topic ausgewählt werden
kann, fällt der Tutor in den freien Modus zurück. Mehrere anwendbare Topics
bleiben Kandidaten, es existiert aber jeweils nur ein primäres Topic und eine
primäre Frage.

Der minimale Entwurf für die Strategie nach der Mastery ist eine feste Zuordnung
von Phasenstrategien in Tutor-Manifest `schemaVersion: 2`:

~~~yaml
phaseStrategies:
  deepen: exploration-policy
  expand: exploration-policy
~~~

Es sind nur die festen Schlüssel `deepen` und `expand` erlaubt. LEARN verwendet
weiterhin den bestehenden Strategievorrang. Für DEEPEN und EXPAND hat eine
gültige eingebettete Example-Strategie weiterhin höchste Priorität, danach die
konfigurierte Phasenstrategie, dann die `defaultStrategy` des Repositorys, dann
`built-in-default`. Ein fehlender Phaseneintrag fällt auf die bereits wirksame
LEARN-Strategie zurück. Eine unbekannte oder ungültige Phasenstrategie-Referenz
macht die gesamte Tutor-Fähigkeit ungültig; kein teilweiser Phasengraph wird
aktiviert. Direkte Phasenreferenzen verketten sich nicht mit anderen
Phasenreferenzen, sodass zirkuläre Übergangsmehrdeutigkeit unmöglich ist. Dieser
Entwurf unterstützt vom Repository gesteuerte Strategiewechsel nach der Mastery
ohne allgemeine Skript- oder Workflow-Sprache.

Der didaktische Phasenzustand ist sitzungslokal und an dieselbe unveränderliche
Course-Revision wie der Tutor-Inhalt gebunden. Konzeptionell umfasst er die
Revision, das aktive Topic, dessen Phase, den Mastery-Zustand bzw. die Evidenz
je Topic, die beibehaltene Phasen-Evidenz je Topic und gegebenenfalls den Grund
der blockierten Progression. Er ist kein persistentes Lernendenmodell, keine
Note und kein sitzungsübergreifendes Profil.
Änderungen von Course-Auswahl, Revision oder Quellenkontext setzen ihn mit dem
bestehenden Tutor-Dialog zurück. Eine neue Lernfrage oder ein neuer Dialog
beginnt eine frische didaktische Sitzung im aktuellen validierten Course-Kontext:
Dialogverlauf, aktives Topic, Phase, Mastery-Evidenz, Vertiefungs-Evidenz,
Sitzungsbewertung und effektive Schwierigkeit werden zurückgesetzt; die
konfigurierte Startschwierigkeit, die Wahl von Provider/Modell und das
Verhalten der flüchtigen Zugangsdaten behalten ihre bestehenden Verträge.

Der vollständige Vertrag der Phasenübergänge ist in
ssot_function_definition_LearningQuestions.md und ADR 0007 definiert. Das
Repository kann die Grenzen der einen Frage, der faktischen Autorität, des
Datenschutzes, der Sicherheit, der Antwort oder des automatischen Editors nicht
ändern.

Eine beobachtete Antwort ist nur dann konform, wenn `strategySource` und
`strategyId` die EffectiveTutorStrategy bezeichnen, die den anwendbaren
Planer, Prompt oder das Dialogverhalten tatsächlich beeinflusst hat. Das
Hinzufügen dieser Felder, nachdem ein Verhalten bereits erzeugt wurde, sind
reine Metadaten und ein Konformitätsfehler.

## 10. Vorrang von Strategie und Topic

Für ein aktives Course-Example gilt für die Strategie folgender Vorrang:

1. eine gültige eingebettete tutor.strategy, wenn es einen gültigen aktiven
   Example-Kontext gibt, der sie definiert;
2. die gültige defaultStrategy des Tutor-Manifests;
3. built-in-default.

Für einen beliebigen oder selbst geschriebenen Sketch ohne gültige
Course-Example-Annotation gelten die defaultStrategy des Tutor-Manifests und
danach die eingebaute Strategie. Eine defaultStrategy des Repositorys wirkt
daher auch auf beliebige Programme.

Die Topic-Auswahl ist:

1. anwendbares eingebettetes primaryTopic;
2. andere anwendbare eingebettete Topics;
3. anwendbare Topics, die aus extrahierten Sketch-Fakten zugeordnet werden;
4. kein Repository-Topic, sodass der Pfad des freien Tutors verwendet wird,
   ohne die bereits gewählte EffectiveTutorStrategy zu ändern.

Eingebettete Topics und primaryTopic sind Präferenzen, keine faktische
Autorität. Macht eine Änderung ein eingebettetes Topic unanwendbar, wird es
übersprungen. Der Matcher KANN ein anderes anwendbares Topic auswählen; er DARF
NICHT eine nicht unterstützte Frage erzwingen. Das Überspringen eines
unanwendbaren Topics betrifft nur die aktuelle Auswahl und löscht dessen
beibehaltenen sitzungslokalen Mastery-Zustand nicht.

### 10.1 Lernziele des Beispiels

`learningObjectives` beantworten, **was diese lernende Person in Bezug auf dieses
Example verstehen soll**. Sie sind von der Lehrperson verfasste didaktische Daten
und definieren nicht, wie sich der Tutor verhält. Die Lehrmethode bleibt die
ausgewählte EffectiveTutorStrategy. Ein Topic ist wiederverwendbares
strukturiertes Curriculum-Wissen; Lernziele sind Example-spezifische
Schwerpunkte der Lehrperson; die System-/Anwendungsregeln des UnoSim-Tutors
bleiben nicht konfigurierbar.

Hat eine gültige Example-Annotation Lernziele und passt ein Topic, enthält der
geplante Tutor-Kontext den Topic-Plan, die anwendbaren Lernziele, die aktuellen
Sketch-Fakten und die EffectiveTutorStrategy. Existieren Lernziele, aber kein
Topic passt, erhält der freie Tutor die Lernziele dennoch zusammen mit derselben
ausgewählten EffectiveTutorStrategy. Das Erreichen des freien Pfads DARF
Lernziele NICHT verwerfen.

Lernziele bleiben dem aktuellen Sketch als faktischer Autorität, den
Sicherheitsregeln des Tutors, der Regel der fehlenden vollständigen Lösung, dem
Antwortschema und dem Vertrag der einen Frage untergeordnet. Ein Lernziel, das
vom aktuellen Sketch nicht gestützt wird, KANN eine begrenzte Reflexion leiten,
DARF aber NICHT dazu führen, dass der Tutor Fakten erfindet. UnoSim besitzt
den gesamten Anweisungstext, mit dem Lernziele dem Provider präsentiert werden;
Lernzieltext des Repositorys ist niemals ein roher Prompt- oder
Anweisungskanal.

## 11. Wirksame Strategie und Tutor-Fallback-Matrix

Jede Tutor-Anfrage verwendet genau eine normalisierte EffectiveTutorStrategy.
Es gibt eine eingebaute Implementierung dieser Strategie im Anwendungscode.
Repository-Strategien werden in denselben Typ und denselben Planerpfad
normalisiert.

| Fall | Examples | Tutor-Topics | Wirksame Strategie | Tutor-Verhalten |
|---|---|---|---|---|
| A. kein Course-Repository | eingebaut | keine | built-in-default | freier Sketch-basierter Tutor |
| B. gültiges Repository nur mit Examples | Repository | keine | built-in-default | freier Sketch-basierter Tutor |
| C. gültige Topics, keine Strategie | Repository | Repository-Topics | built-in-default | Repository-Topics mit eingebauter Politik |
| D. gültige Strategie, keine Topics | Repository | keine | Repository-Strategie | freier Tutor mit Lehrpolitik des Repositorys |
| E. gültige Topics und Strategie | Repository | Repository-Topics | Repository-Strategie | vom Repository gesteuerte deterministische Planung |
| F. ungültiger Tutor-Descriptor/-Manifest/-Datei/-Referenz | Repository, wenn Kern gültig | keine aktiv | built-in-default | freier Tutor; kein teilweises Tutor-Bundle |
| G. aktuelle Revision nicht verfügbar | Repository, wenn Kern gültig | keine, außer die exakte Revision ist im Cache | built-in-default | eingebauter Fallback; niemals eine andere Revision |

Fehlender Tutor-Inhalt ist für Examples kein Fehler. Ein Topic-Mismatch ist kein
Grund, eine gültige Repository-Strategie zu deaktivieren; der freie Tutor
verwendet die ausgewählte Strategie, wenn kein Topic-Plan existiert. Ein
ungültiges Tutor-Bundle ist etwas anderes: Alle Repository-Tutor-Topics und
-Strategien werden gemeinsam deaktiviert.

Diagnosen MÜSSEN, soweit zutreffend, mindestens no-repository,
no-tutor-manifest, invalid-tutor-bundle, snapshot-unavailable und
no-matching-topic unterscheiden. Diagnosen sind sichere Metadaten, kein
Prompt-Kanal.

## 12. Quell- und Sitzungsmetadaten

Tutor-Antworten KÖNNEN folgende begrenzte Metadaten offenlegen:

- Inhaltsquelle: eingebaut oder Repository;
- kanonisches Repository, ausgewählter Ref und serverseitig abgeleitete
  Revision;
- Strategiequelle: eingebaut oder Repository;
- wirksame strategyId;
- topicId, conceptId, questionId, Indikator und Fragenart, soweit zutreffend;
- einen begrenzten Fallback-Grund, soweit zutreffend.

strategyId bezeichnet eine Lehrstrategie. Die Scaffold-Identität ist getrennt.
Es werden keine Zugangsdaten, keine privaten URLs und keine rohen
Repository-Nutzlasten offengelegt.

Für einen Tutor-Dialog gilt:

- ein externes Course-Example, das aus Revision A geladen wurde, verwendet
  Tutor-Daten aus A;
- eine Ref-Aktualisierung auf B betrifft nur einen neuen Course-Kontext oder
  einen neuen Dialog;
- ein aktiver Dialog bleibt an A gebunden;
- das Ändern von Course-Auswahl, Revision oder Example-Kontext setzt den Dialog
  zurück;
- kein Dialogverlauf DARF Züge aus verschiedenen Tutor-Revisionen enthalten;
- kann die exakte Revision B nicht geladen werden, wird niemals Inhalt aus A
  stattdessen verwendet.

## 13. Fähigkeitsstatus und Einstellungen

Die bestehende Katalog-/Quellantwort der Examples bleibt die einzige Quelle für
den Course-Content-Status. Sie KANN melden:

- Repository, Ref, Revision, Stale-/Cache-Status;
- Status/Anzahl der Examples-Fähigkeit;
- Status der Tutor-Fähigkeit, Anzahl der Topics, Anzahl der Strategien,
  ausgewählte Strategie;
- den sicheren Grund des Tutor-Fallbacks.

Die Einstellungen MÜSSEN eine einzige Auswahl von Repository/Ref für Course
Content darstellen und die wirksame Revision und den Tutor-Status verständlich
machen. Sie DÜRFEN keinen Tutor-spezifischen Selektor bereitstellen. Apply
bleibt transaktional, und Reset kehrt zum Server-Standard zurück.

## 14. Sicherheitsinvarianten

Das Folgende liegt in der Verantwortung der Anwendung und kann nicht durch
Repository-Daten geändert werden:

- serverseitiger System-/Sicherheits-Prompt;
- keine beliebigen System-/User-/Assistant-Prompt-Rollen;
- genau eine primäre Lernfrage;
- kein uneingeschränkter allgemeiner Chat;
- keine automatische vollständige Lösung und keine automatische Änderung am
  Editor;
- aktueller Sketch als faktische Autorität;
- Datenschutz des Tutors und Regeln für flüchtige Zugangsdaten;
- Mermaid-Einschränkungen;
- serverseitige Provider-Isolation;
- Validierung des Antwortschemas;
- Grenzen für HTTPS, Allowlist, SSRF, Redirects, Pfade, Größe, Anzahl, Timeout
  und Cache;
- Laden unveränderlicher SHAs und Konsistenz derselben Revision.

Strategiewerte sind begrenzte Lehrdaten, keine Anweisungen. Sie können den
System- oder Sicherheits-Prompt, die Invariante der einen primären Frage, den
aktuellen Sketch als faktische Autorität, die Regeln gegen vollständige
Lösungen/Ersatz-Sketches, die Provider-Isolation, die Regeln für
Zugangsdaten/Datenschutz, die Mermaid-Sicherheit, die Antwortschemas, die
Semantik von answerRating, die Regeln für persistenten Speicher, die maximalen
Längen oder das Validierungsverhalten nicht überschreiben.

Kein Tutor-YAML DARF systemPrompt, prompt, role, rawPrompt, promptTemplate,
JavaScript, ausführbare Ausdrücke, beliebige reguläre Ausdrücke, URLs oder
externe Ressourcen enthalten. Text ist ausschließlich Daten und gelangt nur über
strukturierte User-Kontext-/DidacticBrief-Pfade.

## 15. Migration und Kompatibilität

Die alte, unabhängig konfigurierte Tutor-Quelle ist entfernt. Diese
Umgebungsvariablen sind Start-Tombstones und MÜSSEN, wenn sie vorhanden sind,
ausdrücklich fehlschlagen:

- UNOSIM_TUTOR_CURRICULUM_SOURCE;
- UNOSIM_TUTOR_CURRICULUM_COMMIT;
- UNOSIM_TUTOR_CURRICULUM_ALLOWED_HOSTS;
- UNOSIM_TUTOR_CURRICULUM_REFRESH_MS;
- UNOSIM_TUTOR_CURRICULUM_TIMEOUT_MS;
- UNOSIM_TUTOR_CURRICULUM_MAX_MANIFEST_BYTES;
- UNOSIM_TUTOR_CURRICULUM_MAX_TOPIC_BYTES;
- UNOSIM_TUTOR_CURRICULUM_MAX_TOTAL_BYTES.

Sie DÜRFEN NICHT stillschweigend ignoriert oder mit Course Content kombiniert
werden. Betreibende MÜSSEN Tutor-Dateien in das konfigurierte
Course-Content-Repository migrieren und die Einstellungen für Course-Repository
und -Ref verwenden. UNOSIM_EXAMPLES_SOURCE und UNOSIM_EXAMPLES_REF bleiben die
zugrunde liegenden technischen Namen für die eine Auswahl.

Die Dateien in tests/fixtures/curriculum/ sind ausschließlich Autoren- bzw.
Test-Fixtures. Sie sind keine Produktionsquelle und schaffen keinen zweiten
Laufzeit-Inhaltspfad.

## 16. Erforderliche Konformitätstests

Stage B MUSS mindestens testen:

- kein Repository, Examples-only v1, nur Topics, nur Strategien und vollständiges
  v2;
- ungültiger Tutor-Descriptor, während Examples gültig bleiben;
- ungültiges Tutor-Manifest, ungültiges Topic bzw. ungültige Strategie, fehlende
  Referenz, unbekanntes Feld, falscher Hash, Abhängigkeitszyklus und fehlerhafte
  Bindung ohne teilweise Aktivierung;
- Strategieeinfluss auf Fragenart, Remediation, Klärung, Progression,
  Scaffolding, Wiederholung und begrenztes Schwierigkeitsverhalten;
- Werte der eingebauten Strategie über dieselbe Normalisierungsschnittstelle;
- Example-Bindung und Vorrang des primären Topics, Fallback bei Codeänderung und
  Fakten-Matching;
- Konsistenz der Revisionen A/B, Wiederverwendung des Caches für die exakte
  Revision, Dialog-Reset und keine veraltete Ersetzung über Revisionen hinweg;
- Browser-Überschreibung, die beide Fähigkeiten beeinflusst, ohne den
  Server-Standard zu ändern;
- Fehlschlagen der alten Tutor-Quellvariablen beim Start;
- kein vom Repository gesteuerter System-Prompt, keine Rollen, URLs oder
  ausführbaren Inhalte und kein direkter Zugriff vom Browser auf GitHub.

Dieser SSOT ist nur vollständig, wenn Implementierung und Tests die oben
genannte Fähigkeitstrennung und das Fallback-Verhalten bewahren.
