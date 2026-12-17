# Konzept: Die eingebauten Beispiele als Rundgang durch UnoSim

Stand: 2026-12-17. Umgesetzt mit PR #549 (Rundgang) und PR #551 (Mega-Beispiel); das Dokument hält die
Entscheidungen fest und ist nicht normativ.

> **Umsetzung:** PR #549 (`feat/builtin-examples-tour`), alle 15 Beispiele. Entschieden: Englisch durchgehend; Beispiel 12 bleibt, weil die
> Erkennung zuverlässig greift. Mega-Beispiel (§4, Kapitel 6) mit PR #551 nachgereicht. Abweichungen vom Entwurf: keine
> Kapitelordner, weil das Menü eingebaute Beispiele flach nach Dateinamen zeigt (§3.1); die
> Kopfkommentare sind länger als zwölf Zeilen, weil „Try it“ konkrete Klicks braucht.

---

## 1. Bestandsaufnahme

Heute liegen unter `public/examples/` elf allgemeine Beispiele und fünf Bibliotheksbeispiele.
Das Menü zeigt die allgemeinen alle in einem Ordner „Built-in“, der Titel kommt aus dem Dateinamen
(`01 blink`, `10 unosim showcase`).

| Heute | Was es tut | Problem |
|---|---|---|
| 01-blink | LED 13 im 500-ms-Takt | gut als Einstieg |
| 02-digital-input | Pin 2 lesen, „pressed/released“ alle 500 ms | fast dasselbe wie 03 |
| 03-digital-io | Pin 2 steuert LED 13 | fast dasselbe wie 02 |
| 04-analog-input | A0 ausgeben | in 08 und 10 enthalten |
| 05-pwm-output | Pin 9 auf- und abdimmen | in 08 und 10 enthalten |
| 06-serial-monitor | `millis()` jede Sekunde ausgeben | zeigt vom Serial Monitor nur die Ausgabe, nicht die Eingabe |
| 07-serial-plotter | eine Dreieckskurve | eine Kurve, obwohl der Plotter acht benannte Kurven kann |
| 08-multiple-io | A0 → PWM 9, Pin 2 kehrt um | Teilmenge von 10 |
| 09-nonblocking-timing | `millis()`-Takt, „tick/tock“ | Programmierkonzept, keine Simulatorfunktion |
| 10-unosim-showcase | 08 + LED 13 + Bericht alle 500 ms | heißt „Showcase“, zeigt aber nichts Neues |
| 11-vector-star | farbige ANSI-Animation, zwei Dateien | das einzige Beispiel mit Wow-Effekt; Bezeichner deutsch, Dateiname englisch |

Uneinheitlich sind vor allem drei Dinge:

- **Benennung:** Mal heißt ein Beispiel nach dem, was passiert (`blink`), mal nach der API (`digital-input`),
  mal nach dem UI-Teil (`serial-monitor`), mal nach sich selbst (`unosim-showcase`).
- **Sprache:** Kommentare deutsch, Ausgaben englisch (`pressed`, `tick`), Bezeichner gemischt
  (`PIN_TASTER` neben `PIN_LED`, in 11 `leeren()`, `winkel`).
- **Inhalt:** Fünf Beispiele drehen sich um dieselbe Schaltung (Taster an 2, Poti an A0, LED an 9/13).
  Was UnoSim besonders macht, kommt fast nicht vor.

Nicht gezeigt werden heute: Eingabe über „Send to Arduino“, Pause mit Pin-Änderung, mehrere Kurven im
Plotter, das Activity diagram, die I/O Registry mit Quellstellen, die Treue der Emulation (16-Bit-`int`,
Timing, Register, Interrupts, Timer), EEPROM, `random()` mit der Uno-Folge, mehrere Dateien (nur 11).

## 2. Leitidee

**Eingebaute Beispiele sind eine Produkttour, die externe Sammlung ist der Kurs.**
Die externe Sammlung (UnoSim-Examples, IT01 ff.) bringt Programmierkonzepte bei. Die eingebauten Beispiele
müssen das nicht doppeln. Sie zeigen, was der Simulator kann, und zwar so, dass man staunt.

Daraus folgen drei Regeln:

1. **Ein Beispiel stellt eine Simulatorfunktion in den Mittelpunkt.** Die Schaltung darf sich wiederholen,
   die Funktion nicht.
2. **Jedes Beispiel hat einen Wow-Moment.** Ein Satz, der zeigt, warum UnoSim mehr ist als eine
   Blink-Animation: „Das ist echter Maschinencode“, „`loop()` ist leer und trotzdem blinkt es“,
   „Schalte auf Legacy um und vergleiche“.
3. **Die Reihe steigert sich.** Erst „es blinkt“, dann „es ist ein echter ATmega328P“, zum Schluss
   ein kleines Spiel, das alles zusammen zeigt.

## 3. Einheitliches Format

### 3.1 Dateiname und Ordner

- ~~Ein Ordner pro Kapitel~~: verworfen. Das Menü zeigt eingebaute Beispiele als flache Liste nach
  Dateinamen; Kategorien gruppiert es nur bei der externen Sammlung. Die Kapitel stehen deshalb nur in
  der Nummerierung und im Handbuch. Eine Gruppierung im Menü wäre eine eigene Client-Änderung.
- Dateiname `NN-was-passiert.ino`: zweistellig durchnummeriert über alle Kapitel, englisch, kebab-case,
  benannt nach dem, was man sieht (`plotter-waves`), nicht nach der API (`analog-input`).
- Ein Beispiel mit mehreren Dateien bekommt einen eigenen Unterordner wie heute 11.

### 3.2 Kopfkommentar

Jedes Beispiel beginnt mit demselben Block, höchstens zwölf Zeilen:

```cpp
/*
 * 05 Plotter waves
 *
 * Shows:      the Serial Plotter with several named curves
 * Try it:     1. Start   2. open the Plotter tab   3. move the A0 slider
 * Did you know?
 *   The plotter takes "name:value" pairs separated by commas and draws
 *   up to eight curves, each in its own color.
 */
```

- **Shows** nennt die Simulatorfunktion, nicht das Lernziel im Programmiersinn.
- **Try it** sind konkrete Klicks mit den Namen aus der Oberfläche (die Oberfläche ist englisch).
- **Did you know?** ist der Wow-Moment.
- Am Ende des Kommentars ein Verweis auf das nächste Beispiel („Next: 06 Terminal dashboard“),
  damit die Tour einen roten Faden hat.

### 3.3 Code

- Eine Sprache pro Beispiel durchgehend: Kommentare, Bezeichner und Ausgaben (Entscheidung in §7).
- Konstanten `const byte PIN_…`, 115200 Baud, Ausgaben ohne Rauschen (nur bei Änderung oder im festen
  Takt).
- Alles bis Kapitel 4 muss im Activity diagram darstellbar sein: kein `switch`, kein `break`,
  kein `do … while`, kein `return` in Schleifen ([USER_GUIDE.md](../USER_GUIDE.md#activity-diagram-of-your-code)).
- Länge: Kapitel 1–4 höchstens etwa 60 Zeilen, das Finale darf länger sein.

## 4. Die neue Reihe

Fünfzehn Beispiele in fünf Kapiteln. „aus“ nennt das heutige Beispiel, das aufgeht.

### Kapitel 1 – First steps: Editor, Board, Start

| Nr. | Name | Shows | Wow-Moment | aus |
|---|---|---|---|---|
| 01 | blink | Start, Pause, Stop; die LED auf dem Board | Hier läuft der echte Maschinencode eines ATmega328P im Browser. Pause hält auch `millis()` an. | 01 |
| 02 | button | Pins auf dem Board anklicken; `INPUT_PULLUP`; Ausgabe nur bei Flanke | Pause, Pin 2 umschalten, Resume: das Programm sieht die Änderung erst jetzt. | 02, 03 |
| 03 | dimmer | A0-Schieberegler → `map()` → PWM an 9; Tastgrad auf dem Board; I/O Registry › Pin Infos | „Ändere Pin 9 auf 8“: Pin 8 kann kein PWM, und UnoSim schaltet bei 128 hart um, genau wie der echte Uno. | 04, 05, 08 |

### Kapitel 2 – Serial tools: Monitor, Plotter, Terminal

| Nr. | Name | Shows | Wow-Moment | aus |
|---|---|---|---|---|
| 04 | serial-chat | Eingabe über „Send to Arduino“: Zahl einlesen, als Dezimal, Binär, Hex und Quadrat zurückgeben | Der Empfangspuffer hat 64 Byte wie auf dem Uno; Text vor `Serial.begin()` geht verloren, und UnoSim sagt das. | 06 |
| 05 | plotter-waves | Plotter mit drei benannten Kurven (Sinus, Kosinus, Sägezahn); A0 regelt die Amplitude | Acht Farben, Namen aus `name:value`, live per Schieberegler. | 07 |
| 06 | terminal-dashboard | Ein Statuspanel, das an Ort und Stelle stehen bleibt (`ESC[H`): Laufzeit, A0 als farbiger Balken, Pin 2, Durchläufe von `loop()` pro Sekunde | Der Serial Monitor ist ein Terminal: Farben, Cursor, Löschen. Das kann der Monitor der Arduino IDE nicht; PuTTY zeigt dasselbe. | 09, 10 |

### Kapitel 3 – A real Uno in your browser: Treue der Emulation

Das ist das stärkste Argument für UnoSim und heute gar nicht zu sehen.

| Nr. | Name | Shows | Wow-Moment | aus |
|---|---|---|---|---|
| 07 | data-types | `sizeof(int)` = 2, `32767 + 1` = −32768, `byte` 255 + 1 = 0, `double` = `float` | „Stelle unter File → Settings auf Legacy um und starte noch einmal“: dieselbe Datei, andere Ergebnisse. So sieht man, was Emulation heißt. | neu |
| 08 | speed-test | `micros()` misst 1000 × `digitalWrite()` gegen 1000 × direktes `PORTB` | Zeiten wie auf dem Board, auf den Takt genau (etwa 3–4 µs gegen 0,125 µs je Aufruf). Der Echtzeitfaktor im Header zeigt, ob der Rechner mithält. | neu |
| 09 | interrupt-counter | `attachInterrupt()` an Pin 2 zählt Klicks, während `loop()` in `delay(2000)` steckt | Kein Klick geht verloren, obwohl das Programm „schläft“. | neu |
| 10 | timer-blink | Timer1 im CTC-Modus, `ISR(TIMER1_COMPA_vect)` schaltet die LED | `loop()` ist leer, und trotzdem blinkt es: Die Register des Chips sind mit emuliert. | neu |
| 11 | eeprom-boot-counter | `EEPROM` zählt die Starts | Stop, Start: die Zahl steigt. Neuer Tab: wieder bei null (dokumentiertes Verhalten). | neu |
| (12) | stack-overflow | Rekursion, die freien Speicher je Tiefe ausgibt, bis der Stack die globalen Variablen erreicht | 2 KB SRAM sind wirklich 2 KB, und UnoSim meldet den Zusammenstoß. **Nur aufnehmen, wenn die Erkennung zuverlässig greift** (USER_GUIDE: „when the check catches it“). | neu |

### Kapitel 4 – Understand your code: Diagramm, Registry, Tutor

| Nr. | Name | Shows | Wow-Moment | aus |
|---|---|---|---|---|
| 13 | traffic-light | Fußgängerampel: drei LEDs, Taster an 2, Zustände über `millis()` mit `if`/`else`, eine Funktion pro Phase | „Activity diagram“ zeichnet den Ablauf ohne KI aus dem Code; die I/O Registry zeigt mit dem Auge-Knopf, in welcher Zeile welcher Pin benutzt wird; der Tutor kann Fragen dazu stellen. | 09 (Zeitsteuerung) |

Die Ampel ist bewusst ohne `switch` geschrieben, damit das Diagramm sie zeichnen kann.

### Kapitel 5 – Showcase: alles zusammen

| Nr. | Name | Shows | Wow-Moment | aus |
|---|---|---|---|---|
| 14 | vector-star | Mehrere Dateien (`vector.h`), Gleitkomma-Mathematik, farbige Animation | Bleibt wie heute, nur einheitlich benannt und kommentiert. | 11 |
| 15 | meteor-dodge | Ein kleines Spiel im Serial Monitor: Der A0-Schieberegler steuert ein Schiff, Meteore fallen, Punktestand, Bestwert im EEPROM, LED 13 blitzt bei Treffer, Pin 2 startet neu | Ein Spiel auf einem 16-MHz-Chip mit 2 KB RAM, gespielt mit dem Schieberegler im Browser. Nutzt `random()` (Uno-Folge), ANSI, EEPROM, Analog- und Digitaleingang. | 10 |

### Optional: Kapitel 6 – Boards

`16-mega-four-ports` für den Mega 2560: `Serial1` bis `Serial3` senden je eigene Texte, oben im
Serial Monitor umschaltbar. Dafür muss ein eingebautes Beispiel ein anderes Board als `uno` angeben
können; heute setzt der Provider `board: "uno"` für alle
([built-in-provider.ts:68](../../server/services/examples/built-in-provider.ts#L68)).

### Bibliotheksbeispiele

Bleiben unter `libraries/`. Sie folgen schon einem Muster (`<Lib>Minimal`). Sie bekommen nur denselben
Kopfkommentar (§3.2).

## 5. Abbildung alt → neu

| Heute | Wird zu |
|---|---|
| 01-blink | 01 blink |
| 02-digital-input, 03-digital-io | 02 button |
| 04-analog-input, 05-pwm-output, 08-multiple-io | 03 dimmer |
| 06-serial-monitor | 04 serial-chat |
| 07-serial-plotter | 05 plotter-waves |
| 09-nonblocking-timing | 06 terminal-dashboard und 13 traffic-light |
| 10-unosim-showcase | entfällt; ersetzt durch 06 und 15 |
| 11-vector-star | 14 vector-star |

## 6. Technische Änderungen

1. ~~Kategorie aus dem Ordner~~: entfällt, siehe §3.1.
2. ~~Titel~~: entfällt; das Menü zeigt bei eingebauten Beispielen den Dateinamen.
3. **Tests und Verweise anpassen**, die heutige Namen nennen:
   `tests/integration/builtin-examples.test.ts`, `tests/server/examples/built-in-provider.test.ts`,
   `tests/server/services/libraries/library-service.test.ts`,
   `tests/server/services/tutor/uml/code-activity.test.ts`, `tests/client/examples-menu.*.test.tsx`,
   `tests/client/parser-output-pinmode.test.tsx`,
   `tests/client/hooks/use-simulator-file-system.behavior.test.tsx`,
   `e2e/examples-availability.spec.ts`, `e2e/tutor-learning.spec.ts`,
   `e2e/tutor-mocked-lifecycle.spec.ts`, und in [USER_GUIDE.md](../USER_GUIDE.md) „11 vector star“.
4. **Neue Garantie per Test:** Jedes Beispiel aus Kapitel 1–4 lässt sich als Activity diagram zeichnen.
   So bricht niemand später das Versprechen aus Kapitel 4 mit einem `switch`.
5. **Laufzeitprüfung der Wow-Momente:** Für 07–11 einen Emulator-Test, der die zugesagte Ausgabe prüft
   (`-32768`, Zählerstand nach Neustart, Blinken bei leerem `loop()`). Sonst stimmt der Kommentar nach
   einer Änderung an der Emulation irgendwann nicht mehr.

Umsetzung als ein PR. Reihenfolge: Provider und Tests (1–2), dann Kapitel 1–2 (Umbau der
bestehenden), dann Kapitel 3–5 (neue Beispiele), zuletzt Doku.

## 7. Offene Entscheidungen

1. **Sprache der Beispiele.** Heute gemischt. Vorschlag: eingebaute Beispiele komplett englisch
   (Kommentare, Bezeichner, Ausgaben), weil sie zum Produkt gehören und die Oberfläche englisch ist;
   der deutschsprachige Kurs liegt in der externen Sammlung. Alternative: komplett deutsch, passend zur
   Zielgruppe in NRW.
2. **Kapitel 3, Beispiel 12 (stack-overflow):** nur, wenn die Erkennung zuverlässig auslöst.
3. **Kapitel 6 (Mega):** jetzt mit Provider-Erweiterung oder später.
4. **Umfang:** 15 Beispiele statt 11. Wenn das zu viele sind, fallen zuerst 11 (EEPROM, steckt in 15)
   und 08 (Speed-Test) weg.
