# Hybrid-I/O-Registry – Single Source of Truth

Status: current  
Zielrolle: feature-contract  
Ziel-SSOT für das fachliche Verhalten der Hybrid-I/O-Registry. Parser-Implementierung, Tests und historische Phase-2.10-Reports sind unterstützende oder historische Quellen.

Die Storyline ist so:

Im ino-File werden Pins verwendet. Die Verwendung der Pins soll in einer Tabelle dargestellt werden. Es geht um die Verwendung der Pins 0-13 und 14-19 (alias A0-A5) mit:
* pinMode (INPUT, OUTPUT, INPUT_PULLUP)
* digitalRead / digitalWrite
* analogRead / analogWrite

Die IO-Registry ist eine Tabelle aller verwendeter Pins. Als Spalten existieren dann die Funktionen (siehe Bild).

## Ansichten der Registry (2026-10-27)

Unter I/O Registry stehen die englisch beschrifteten Untertabs
**Programmed Pins (n)** (Standard), **All Pins** und **Pin Infos**.
Die ersten beiden ersetzen den bisherigen Sichtbarkeits-Schalter und nutzen
weiterhin dieselben Registry-Zeilen, Konfliktmarker und Herkunftsangaben.
Der Auge-Button gilt für beide Nutzungsansichten; sein Zustand überlebt den
Besuch von Pin Infos. Er zeigt weiterhin Datei und Zeile mit Navigation zum
vollständigen SourceLocation-Target; `L<n>` bleibt der Fallback für alte
zeilenbasierte Einträge. Es gibt keine Reduktion auf reine Zeilennummern.

Pin Infos ist eine vom Sketch und Lauf unabhängige Referenz des aktiven Boards.
Neun Spalten, genau eine Kopfzeile:
**Pin | Digital In | Digital Out | Analog In | PWM Out | Bus Connections | Ext. IRQ | Pin Change | Timer**.
Die Pin-Spalte und die Kopfzeile bleiben beim Scrollen stehen; eine Suche
filtert nach sichtbaren Namen/Funktionen, bei einem Boardwechsel wird sie
zurückgesetzt. Die bestehende Boardansicht bleibt an ihrem bisherigen Ort.
Es gibt keine Spalten für Sketch/Alias, Port, ADC-Kanal, Chipbein oder
Besonderheiten. Nur abweichende Codeschreibweisen stehen direkt beim Pin.

Quelle ist `packages/avr-emulator/src/boards/pin-reference.ts`: Signalpins,
ADC/PWM und Serial werden aus `BoardHardware` abgeleitet. Zusätzliche Rollen
folgen `arduino:avr` 1.8.8 (`variants/standard`, `eightanaloginputs`, `mega`)
und ATTinyCore 1.5.2 (`variants/tinyX5`); PCINT folgt den MCU-Portzuordnungen.
Der externe Interruptindex bezeichnet `digitalPinToInterrupt`, keinen
Vektorindex. Mega PE0/PJ0/PJ1 haben PCINT per Register, aber keine Unterstützung
der gepinnten Arduino-Core-Helfer. ATtiny PB5 bleibt reservierter RESET,
Nano A6/A7 bleiben analog-only. Die USI/SPI-Rollen sind Master-Rollen.

PWM heißt 8 Bit / 0–255, Analog In 10 Bit / 0–1023. Versorgung, GND, AREF und
separate Steuerkontakte werden ohne Arduino-Pinnummer als Referenzeinträge
aufgeführt; mehrfach vorhandene gleichnamige Kontakte teilen einen Eintrag.
Hardwarefähigkeit ist von Emulationsunterstützung getrennt: Die Referenz
kennzeichnet I²C/SPI/USI als nicht modelliert und Serial als im Browser-Modus
modelliert, ohne beliebige angeschlossene Geräte zu versprechen.
Alle neuen Controls verwenden die gemeinsamen Tab-, Toolbar-, Input- und
Scroll-Komponenten sowie semantische Style-Tokens.

# Aktualisierung der Tabelle:
Die Verwendung der Pins wird durch `analyzeStaticIO(code)` während der Eingabe
ermittelt und dargestellt. Das kanonische Ergebnis enthält auflösbare Pins,
aufgelöste Symbole und ungelöste I/O-Aufrufe. Eindeutige konstante Arrays und
einfache Indexschleifen werden unterstützt, auch mit mehrzeiliger
Array-Initialisierung. Kommentare sowie String-, Zeichen- und Raw-String-Literale
(`R"x( … )x"`) gelten nicht als Quelltext: Darin stehende Deklarationen und
Aufrufe zählen nicht. Jeder Eintrag nennt die Zeile des Aufrufs, auch innerhalb
einer Schleife (Testfall 3); Einzeldatei- und Projektanalyse stimmen darin
überein. Komplexe oder dynamische Ausdrücke werden nicht erfunden aufgelöst. Die Runtime-Erkennung ergänzt diese Fälle und
ist für tatsächlich ausgeführte Zugriffe maßgeblich.

## Pins je Board (P4.2)
`analyzeStaticIO`, `analyzeStaticIOProject` und `parseStaticIORegistryProject` nehmen `{ board }` (Standard `uno`); `CodeParser` reicht sein Board weiter. Pinbereich, `A0…An`, `LED_BUILTIN` und die Schreibweise der Pins in den Registry-Zeilen kommen aus dem Pin-Modell des Boards (`shared/board-pins.ts`, `shared/parsers/pin-context.ts`). Für den Uno bleiben alle Ergebnisse gleich; am Nano lösen `A6` und `A7` zu den Pins 20 und 21 auf, und `analogRead(6)`/`analogRead(7)` meinen diese Eingänge. Die Hardware-Regeln nennen das Board (PWM-Pins) und warnen, wenn ein reiner Analogeingang (A6, A7) digital genutzt wird. Der Mega 2560 nutzt seit P5.2 sein Pin-Modell (Pins 0–69, `A0`–`A15` = 54–69); ein Board ohne Hardwareprofil (ATtiny85 bis P6.4) wird wie der Uno geparst; Der Serial-Parser (`serial-configuration-parser.ts`) kennt das Board: `Serial1`–`Serial3` auf einem Board ohne diese Schnittstelle (Uno, Nano) ergeben die Warnung „Serial<n> does not exist on <Board>…“, auf dem Mega die Warnung „Serial<n>.begin(9600) is missing in setup()“ (bzw. „…is commented out!“), wenn eine Schnittstelle benutzt, aber nie gestartet wird; ein Objekt gleichen Namens im Sketch (`SoftwareSerial Serial1(10, 11);`) und Text in Strings und Kommentaren zählen nicht. Die 115200-Baud-Warnung betrifft nur `Serial`. „Kein Hardware-Serial“ folgt mit P6.4.

## Zusammenführung von Statik und Laufzeit (beide Backends)
Während eines Laufs (laufend oder pausiert) ersetzt der Laufzeit-Snapshot die
statische Analyse nicht mehr, sondern wird mit ihr zusammengeführt
(`mergeIoRegistry`, `getEffectiveIoRegistry`):

* Alle statischen Einträge und ihre Zeilen bleiben sichtbar, auch bei leerem
  Laufzeit-Snapshot.
* Laufzeitfunde ergänzen je Pin und Funktion. Derselbe Pin heißt über die Pinbelegung des gewählten Boards gleich, ob als Name oder Nummer (`A0` und `14` beim Uno, `A0` und `54` beim Mega 2560, `A1` und `2` beim ATtiny85); der Digitalpin 14 des Mega ist ein anderer Pin als `A0`. Jede Funktion trägt ihre Herkunft
  `origin`: `static`, `runtime` oder `both`. Ein Fund ohne statische Zeile
  erscheint wie bisher als „runtime“ (Browser-Emulation: immer ohne Zeile,
  Host-Mock: mit der Zeile der Instrumentierung).
* Ein Fund, den beide Quellen haben, bleibt mit seinen statischen Zeilen stehen
  und trägt die Marke „+ runtime“ (kompakt: ▶ hinter dem Haken).
* Ein Pin, den nur der Lauf gesehen hat, wird als Laufzeiteintrag angehängt.
* Widerspricht der beobachtete pinMode den statischen Modi (statisch `INPUT`,
  zur Laufzeit `INPUT_PULLUP`), markiert die Konfliktlogik den Pin; die Meldung
  nennt beide Quellen.
* Vor dem ersten Snapshot und nach dem Lauf gilt allein die aktuelle statische
  Analyse.
* `A0` und `14` bezeichnen denselben Pin.
* Dasselbe gilt für die analogen Pins des Boards (`mergeAnalogPins`): Ein Pin, den
  der Sketch per `analogRead` liest, ist ab dem Start bedienbar und öffnet den
  Analogdialog, auch bevor der Lauf den Zugriff meldet; Laufzeitfunde kommen hinzu.


# Übermittlung via Telemetry-Messages.
Die Übermittlung der Daten für die Tabelle (Backend->Frontend) soll soweit wie möglich gebündelt werden. Der Nutzer möchte in Echtzeit Einträge aus seiner programmierung sehen. Aber wenn ein Programm geladen wird, dann sollen die Telegramme mehrere Pinverwendungen gleichzeitig übermitteln.


# Der Auge-Button
Der Button toggelt eine kompakte und erweiterte Ansicht. Kompakt: grüne Haken (`--color-status-success`) bei Verwendung/ graue "-" (`--muted-foreground`) bei Nicht-Verwendung; Symbol und Farbe tragen die Bedeutung gemeinsam. Erweitert: Bei Verwendung werden die Zeilennummern in der Tabelle eingetragen (für alle pinMode, digitalRead, digitalWrite). 


# Spezifikation: Hybrid IO-Registry
1. Kernkonzept & Mapping

Die IO-Registry erfasst die Verwendung der Hardware-Ressourcen eines Arduino Uno.

    Pin-Range: Digital 0–13 und Analog A0–A5 (intern als 14–19 gemappt).

    Identifikation: Pins werden im Frontend mit ihren Alias-Namen (RX, TX, ~, A0 etc.) dargestellt, im Backend jedoch über ihre numerische ID (0–19) eindeutig identifiziert.

2. Spaltenstruktur der Tabelle

Die Tabelle bildet die Interaktion zwischen Code und Hardware ab. Gemäß Screenshot existieren folgende Spalten:

    Pin: Anzeige des Namens/Labels (z.B. "A0").

    pinMode: Aktueller Modus (INPUT, OUTPUT, INPUT_PULLUP).

    digitalRead: Erfasst Lesezugriffe.

    digitalWrite: Erfasst Schreibzugriffe.

    analogRead: Erfasst analoge Eingänge (primär A0–A5).

    analogWrite: Erfasst PWM-Ausgaben (Pins mit ~-Markierung).

3. Hybrid-Parsing (Statisch & Dynamisch)

Das System nutzt zwei Quellen, um die Tabelle zu befüllen:

    Statisches Parsing (`analyzeStaticIO`): Scannt den Quellcode sofort bei Eingabe. Es erkennt explizite Aufrufe (z.B. pinMode(13, OUTPUT) oder digitalWrite(LED_BUILTIN, HIGH)) und löst eindeutig bestimmbare Konstanten, Aliase, Arrays und einfache Schleifen auf.

    Run-Time Ergänzung: Während der Simulation werden Aufrufe erfasst, die statisch nicht eindeutig waren (z.B. dynamische Pin-Zuweisungen in Schleifen oder über berechnete Variablen).

    Konflikt-Management: Wenn statisches und dynamisches Parsing unterschiedliche Informationen liefern (siehe Screenshot bei A0: INPUT vs INPUT_PULLUP), muss die Registry dies als Konflikt markieren (Rahmen in der Fehlerfarbe `--color-status-error` und Konflikthinweis als Text; Farbvertrag in `client/src/STYLE_GUIDE.md`).

4. Telemetrie-Strategie (Effizienz)

Die Kommunikation zwischen Backend (Simulator) und Frontend (Tabelle) folgt dem Prinzip: "So viel wie nötig, so wenig wie möglich."

    Initialer Batch: Beim Laden eines Programms werden alle durch das statische Parsing ermittelten Daten in einer einzigen Nachricht gebündelt übertragen.

    Echtzeit-Updates: Während der Simulation sendet das Backend nur dann ein Telegramm, wenn ein Pin zum ersten Mal in einer neuen Funktion (z.B. das erste Mal digitalWrite) verwendet wird oder sich der pinMode ändert.

    Kein Spam: Wiederholte Aufrufe (z.B. in der loop()) triggern keine neuen Nachrichten, wenn sich die Tabelleneinträge dadurch nicht ändern.

5. UI-Interaktion: Der "Auge-Button"

Ein Toggle-Button in der UI (oben rechts im Screenshot) steuert die Detailtiefe:

    Kompakt-Ansicht (Default):

        Zustand: Binäre Anzeige (Aktiv/Inaktiv).

        Visualisierung: Grüne Haken für Nutzung, graue Striche (—) für Nicht-Nutzung.

    Erweiterte Ansicht:

        Zustand: Debug-Informationen.

        Visualisierung: Anstelle der Haken werden die Zeilennummern aus dem Code angezeigt, an denen die jeweilige Funktion aufgerufen wurde (z.B. "L12, L45").

# Testfälle

Nr,Code-Szenario,3. Ergebnis: Kompakt-Modus (Auge aus),4. Ergebnis: Erweitert-Modus (Auge an)
1,"pinMode(13, OUTPUT);","Pin 13, Spalte pinMode: Grüner Haken [✔]","Pin 13, Spalte pinMode: Zeigt L5"
2,digitalRead(A0);,"Pin A0 (14), Spalte digitalRead: Grüner Haken [✔]","Pin A0, Spalte digitalRead: Zeigt L10"
3,"const int pins[] = {2, 3}; for (int i=0; i<2; i++) { digitalWrite(pins[i], HIGH); }","Pin 2 & 3, Spalte digitalWrite: Grüner Haken [✔]","Pin 2 & 3, Spalte digitalWrite: Zeigt die Aufrufzeile"
4,"const int led = 12;digitalWrite(led, HIGH);","Pin 12, Spalte digitalWrite: Grüner Haken [✔]","Pin 12, Spalte digitalWrite: Zeigt L12"
5,"#define BTN A3; pinMode(BTN, INPUT);","Pin A3 (17), Spalte pinMode: Grüner Haken [✔]","Pin A3, Spalte pinMode: Zeigt die Aufrufzeile"
6,"void loop() {digitalWrite(9, HIGH); }",Pin 9: Einmaliger Haken [✔] (Kein Telemetrie-Spam/Flackern),Pin 9: Zeigt dauerhaft L2
7,"digitalRead(5); (L10)digitalWrite(5, LOW); (L20)",Pin 5: Haken [✔] in Spalte Read UND Write,Spalte Read: L10Spalte Write: L20
8,"Runtime-Erkennung:int p = random(0,5);digitalRead(p);","Pin erscheint live mit Haken [✔], sobald die Zeile ausgeführt wird.",Zeigt den Text Runtime oder Live (da keine statische Zeile existiert).
9,"Widerspruch (Read/Write):pinMode(A0, INPUT);digitalWrite(A0, HIGH);",Pin A0: Warnung durch Icon [!] (Modus passt nicht zur Aktion),"Warnung: Zeigt beide Zeilen L1, L2 zur Fehleranalyse."
10,"int pins[] = {7, 8};digitalRead(pins[1]);","Pin 8, Spalte digitalRead: Grüner Haken [✔]","Pin 8, Spalte digitalRead: Zeigt L2"
11,"Wechsel (pinMode):pinMode(13, OUTPUT); (L5)pinMode(13, INPUT); (L25)",Pin 13: Warnung durch Icon [!] (Mehrfache Definition),"Warnung: Zeigt beide Zeilen L5, L25 in der Spalte pinMode."
