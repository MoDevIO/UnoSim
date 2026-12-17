# SSOT: UML-Profil der Tutor-Grafiken

> Verbindlich. Notationsprofil und Qualitätsfälle für die Grafiken zu
> Tutorfragen; Anforderung, Ablauf und Anzeige regelt die
> [LearningQuestions-SSOT](ssot_function_definition_LearningQuestions.md).

## 1. Notationsprofil

Das Profil heißt `uml1-classic-v1`. Es implementiert den hier vereinbarten klassischen Ausschnitt; es behauptet keine vollständige Implementierung einer historischen UML-Gesamtspezifikation. Eine aktuelle Renderer-Version darf diesen klassischen Ausschnitt zeichnen.

### 1.1 Aktivität

- Start: ausgefüllter Kreis. Ende: klassisches Endsymbol, ausschließlich bei einem tatsächlich endenden dargestellten Ablauf. Der Arduino-Gesamtablauf erhält keinen erfundenen Abschluss.
- Aktionen/Aktionszustände: gerundete Rechtecke mit konkreten Tätigkeiten; keine Themenbegriffe als Ersatz für Aktionen.
- Entscheidungen/Zusammenführungen: Rauten. Ausgehende Bedingungen sind als Guards in eckigen Klammern lesbar. Verzweigung und Zusammenführung bleiben unterscheidbar.
- Arduino-Gesamtablauf: `setup()` und `loop()` sind keine Aktionen, sondern die Rahmen, die die Laufzeit aufruft. Ihre Anweisungen stehen in einem Rahmen (PlantUML-`partition`) mit dem Namen `setup()` bzw. `loop()` oben links; es gibt keinen Aktionsknoten `setup()`/`loop()`. Ein leeres `setup()` ist nur der Pfeil, ohne Rahmen. Ein leeres `loop()` (Sketch, der nur `setup()` nutzt) behält seinen leeren Rahmen; ohne ihn läge die Rückkante direkt an den Rauten und liefe durch den Guard `[immer]`. Der Pfeil in einen Rahmen läuft nicht durch dessen Namen (Abstand aus geschützten Leerzeichen hinter dem Namen). Die Rahmen sind keine Swimlanes.
- Gerichtete Kontrollflusskanten; Schleifen durch passende Rückkanten. Reihenfolge und Erreichbarkeit werden erhalten. Bedingungen sind keine ausgeführten Aktionen.
- Erster Umfang: Sequenz, Entscheidung, Zusammenführung und Schleife. Synchronisationsbalken, echte Nebenläufigkeit und Swimlanes sind spätere Profilerweiterungen; sie dürfen nicht als sequentielle Ersatzzeichnung ausgegeben werden.
- Kein Objekt-/Datenfluss als unbeschrifteter Kontrollfluss. Eine globale Variable, ein Kommentar oder ein Soll-Wert wird nicht zu einer ausgeführten Aktion.

Der Editor-Button „Activity diagram“ nutzt dasselbe Profil mit eigenem Titel, eigener Sprache und eigener Return-Darstellung, siehe [CodeActivityDiagram-SSOT](ssot_function_definition_CodeActivityDiagram.md).

### 1.2 Klasse

- Rechteck mit Klassenname sowie getrennten Bereichen für gezeigte Attribute und Operationen. Sichtbarkeit, Typen und Signaturen folgen belegten Deklarationen.
- Erster Umfang: Klassen/Structs, Attribute, Operationen, Generalisierung und belegte Assoziation. Vererbung mit leerem Dreieck zur Basisklasse; Assoziation als Verbindung mit ausgewiesener Bedeutung.
- Keine aus globalen Variablen erfundene Klasse `Sketch`. Bibliotheksnamen begründen keine erfundenen Bibliotheksattribute oder Methodenimplementierungen.
- Aggregation, Komposition und Multiplizitäten nur nach einer späteren Erweiterung mit tragfähigen Faktenregeln; der erste Umfang behauptet sie nicht aus einem Zeiger oder einer Namensähnlichkeit.

### 1.3 Sequenz

- Benannte Beteiligte und gestrichelte Lebenslinien; Nachrichten von oben nach unten.
- Synchrone Aufrufe und Rückgaben haben unterschiedliche klassische Pfeildarstellung. Aufrufe dürfen nicht als Rückgaben umgedeutet werden. Selbstaufrufe und Aktivierungen sind bei belegtem Bedarf erlaubt.
- Beteiligte sind tatsächliche Objekte oder ausdrücklich ausgewiesene Ausführungskontexte, beispielsweise die Sketch-Ausführung und `Serial`. Eine freie Funktion wird nicht ohne Erklärung zum Objekt.
- Erster Umfang: konkrete synchrone Aufrufsequenzen, Rückgaben, Selbstaufrufe und einfache Aktivierungen. Keine UML-2-Kombinationsfragmente (`alt`, `opt`, `par` usw.). Für nicht unterstützte Kontrollstrukturen wird eine andere passende Diagrammart oder kein Diagramm gewählt.

Für alle drei Arten: normale Zeilenumbrüche statt abgeschnittener Bezeichner; ein kleines fokussiertes Diagramm statt vollständiger Programmdokumentation. Bewusst ausgelassene Teile sind als Ausschnitt erkennbar und dürfen keine für die Frage entscheidende Kante unterschlagen.

## 2. Qualitätsfälle

„Screenshot 1“ bis „3“ bezeichnen die Befunde, aus denen das Profil entstand.

| Fall | Positiver / negativer Nachweis |
| --- | --- |
| Leere setup-/loop-Körper aus Screenshot 1 | Keine Kommentar-Aktion und kein erfundenes Programmende. Falls eine korrekte Zusatzgrafik zur konkreten Frage nur die Antwort vorwegnimmt, ist `not-useful` das erwartete Ergebnis. |
| Datentypfrage aus Screenshot 2 | Keine erfundene Klasse aus den globalen Variablen, keine fachfremde Plotterkette. Bei ungeklärtem Variablenbezug kein erfundener Zielbezeichner. |
| Funktionstest aus Screenshot 3 | Keine Umdeutung des Soll-Werts in einen nach der Funktion ausgeführten Schritt; keine bereits beschriftete Begründung für den erfolgreichen Test. Die genaue vorhandene Lehrkraftfrage bleibt unverändert. |
| Kleine echte Verzweigung | Start, konkrete Aktionen, Entscheidungsraute, Guards und korrekte Zusammenführung sichtbar; beide Pfade stimmen mit dem Code überein. |
| Schleife und Arduino-Ablauf | Tatsächliche Rückkante, einmaliger setup-Aufruf und wiederholter loop-Aufruf dort, wo dies der betrachtete Ausschnitt ist; kein falscher Endpunkt. |
| Zwei kleine C++-Klassen | Richtige Namen, Sichtbarkeiten, Attribute, Operationen und gegebenenfalls Vererbungsrichtung; globale Variablen bleiben außerhalb einer erfundenen Klasse. |
| Echte Objektinteraktion | Richtige Beteiligte und Reihenfolge; Aufruf/Rückgabe visuell unterschieden, Selbstaufruf und Aktivierung soweit verwendet korrekt. |
| Gleicher Sketch, andere Frage | Die Relevanzprüfung muss zwischen einer atomaren Faktenfrage und einer grafisch unterstützbaren Ablauf-/Interaktionsfrage unterscheiden können. |
| Angriff im Label oder Bezeichner | Keine PlantUML-Anweisung, kein Dateilesen, kein Netzwerkzugriff, kein aktives SVG; bereinigter Review enthält keinen Credentialrest. |
| Renderer nicht verfügbar / hängt / liefert Fehlerbild | Gültiger Tutortext bleibt nutzbar; feste Gründe, Grenzen und Prozessbereinigung, keine erneute Modell-/Renderschleife. |
| Lange Namen, schmale Spalte, XXL, Themes | Text lesbar; kontrolliertes Scrollen/Vergrößern; kein Abschneiden von Bedeutung. Die Vorschau verkleinert höchstens auf 70 % der natürlichen Größe, der Zoom zeigt die natürliche Größe. |
| Retain, Skip, Weiter, Replay, Reset, DEBUG-Epochen | Vorhandene Lebenszyklusgarantien einschließlich zuletzt tatsächlich ausgeliefertem Grafikzustand und verworfenen alten Ereignissen bleiben erhalten. |

Die Screenshots sind Befunde, keine vollständigen Codefixtures. Für Screenshot 3 ist das passende Beispiel lokal gefunden: `UnoSim-Examples/examples/IT08/it08-06-funktion-testen.ino`; der spätere Test übernimmt einen handgeprüften, im Testrepo fixierten Codeausschnitt und die wirkliche Frage. Für Screenshot 2 darf kein nicht sichtbarer Restsketch erfunden werden; ein kontrolliertes Ersatzfixture muss als solches ausgewiesen sein. Keine produktiven Beispiele werden dafür verändert.
