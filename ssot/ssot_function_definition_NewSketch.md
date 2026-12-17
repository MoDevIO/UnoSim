# Funktionsbeschreibung: New Sketch

Status: current  
Zielrolle: feature-contract  
Ziel-SSOT für den Befehl **New Sketch**. Das Ersetzen der Dateien, der Bibliotheksauswahl und des
Tutor-Dialogs folgt denselben Regeln wie **Load Files** mit Ersetzen
(`ssot_function_definition_Libraries.md` §8, `ssot_function_definition_ExternalExamples.md`).

## 1. Ziel

**New Sketch** beginnt ein neues Projekt so, wie die Arduino IDE 2 es mit *File → New Sketch* öffnet:
eine einzige Datei mit leerem `setup()` und `loop()`. Lernende sollen sich nach dem Klick wie beim
Start der Arduino IDE fühlen.

## 2. Einstiegspunkte

Alle drei Wege führen zu derselben Rückfrage und demselben Ergebnis.

| Weg | Ort | Anzeige |
|---|---|---|
| Hauptmenü | **File → New Sketch**, erster Eintrag vor *New File* | Shortcut-Hinweis `⌥⌘N` (Mac) bzw. `Ctrl+Alt+N` |
| ⋮-Menü | Options-Menü über dem Editor, erster Eintrag vor *New File* | Icon `FilePlus2` |
| Tastatur | `Meta/Ctrl + Alt + N`, ohne Shift | Ausgewertet wird `KeyboardEvent.code === "KeyN"`, weil Option+N auf dem Mac eine Dead-Key-Tilde liefert |

`Ctrl+Alt+Shift+N` bleibt **New File**. `Ctrl+N` wird nicht belegt, weil der Browser es als
„neues Fenster“ abfängt.

## 3. Ergebnis

1. Das Projekt besteht danach aus genau einer Datei.
2. Dateiname: `sketch_<mon><tag><buchstabe>.ino` in lokaler Zeit, Monat als englische
   Kleinbuchstaben-Abkürzung, Tag ohne führende Null, z. B. `sketch_dec17a.ino`, `sketch_jan5a.ino`.
   Ist der Name unter den offenen Dateien bereits vergeben, wird der nächste Buchstabe genommen
   (`a` → `b` …); sind alle 26 vergeben, bleibt es bei `z`.
3. Inhalt, zeichengenau wie die Arduino IDE 2 (Quelle: `client/src/lib/new-sketch.ts`):

   ```cpp
   void setup() {
     // put your setup code here, to run once:

   }

   void loop() {
     // put your main code here, to run repeatedly:

   }
   ```

4. Wie bei **Load Files** mit Ersetzen: laufende Simulation endet, Ausgaben und Build werden
   verworfen, die Bibliotheksauswahl wird geleert, der wiederhergestellte Entwurf ist überholt, und
   der Tutor beginnt eine neue Lernsituation.
5. Das gewählte **Board bleibt** erhalten (wie in der Arduino IDE).
6. Toast: Titel `New sketch created`, Beschreibung = neuer Dateiname.

Die **Start-Skizze** beim Öffnen von UnoSim (`server/storage.ts`, `sketch.ino`) bleibt unverändert;
nur dieser Befehl verwendet die IDE-Vorlage.

## 4. Rückfrage

- Ist nur die unveränderte Start-Skizze offen und keine Bibliothek ausgewählt, wird ohne
  Rückfrage ersetzt. Ausgewählte Bibliotheken gingen beim Ersetzen verloren und lösen die
  Rückfrage deshalb auch über der Start-Skizze aus.
- Sonst erscheint der Dialog *Replace current sketch?* mit dem Text
  `<neuer Name> replaces all open files of the current sketch.` und den Aktionen *Cancel* und
  *Replace sketch*. *Add headers only* wird nicht angeboten.
- *Cancel*, Escape oder Schließen ändern nichts: keine Datei, keine Bibliothek, kein Toast.

## 5. Nachweis (nicht normativ)

- `tests/client/lib/new-sketch.test.ts`: Vorlage, Name, Buchstabenfolge.
- `tests/client/new-sketch-workflow.test.tsx`: Menüreihenfolge, Rückfrage, Cancel, Ersetzen ohne Rückfrage.
- `tests/client/hooks/use-simulator-keyboard-shortcuts-new-sketch.test.tsx`: Shortcut, Abgrenzung zu New File.
- `e2e/new-sketch.spec.ts`: Ablauf im Browser mit Editor-Inhalt, Tab-Name und Board, Rückfrage bei
  ausgewählter Bibliothek.
