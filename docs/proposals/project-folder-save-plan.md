# Auftrag: Projekt als Sketch-Ordner speichern (ein Dialog) und ZIP laden

> **Nicht normativ.** Startauftrag für eine Claude-Session (Sonnet 5.5), die
> diese Änderung selbstständig umsetzt, testet, als PR einreicht und nach
> grünem CI mergt.
>
> **Start:** In einer frischen Session auf diesem Repository eingeben:
> „Lies docs/proposals/project-folder-save-plan.md und führe den Auftrag aus.“
>
> Diese Datei ist **nicht** eingecheckt und wird **nicht** committet. Arbeite im
> Haupt-Checkout (kein Worktree, sonst fehlt die Datei). Lösche sie erst nach
> dem Merge (Abschnitt 9).
>
> Hinweis für den Schreiber: Neue Dateien sind hier ohne Backticks genannt,
> weil `npm run test:docs` Backtick-Pfade in allen `.md`-Dateien (auch
> unversionierten) auf Existenz prüft.

---

## 0. Arbeitsregeln (verbindlich)

1. Neuer Branch von aktuellem `main`: `git switch main && git pull && git switch -c feat/save-sketch-folder`.
2. Conventional Commits (commitlint). Jeder Commit endet mit der
   Co-Authored-By-Zeile aus dem System-Reminder der Session.
3. **Nie** `git commit --amend`, **nie** `--no-verify`, nie force-push.
   Korrekturen sind neue Commits.
4. Die gesamte UI ist **Englisch** (Menüs, Toasts, Dialoge). Dieser Plan ist
   deutsch, die UI-Texte unten sind wörtlich zu übernehmen.
5. Toter Code, der durch die Änderung entsteht oder nachweislich ungenutzt ist,
   wird entfernt (eigener `refactor:`-Commit), nicht unterdrückt.
6. Nach Client-Änderungen vor jedem E2E-Lauf: `npm run build:client`
   (E2E bedient sich an `dist/public`). Vorher `lsof -i :3000` prüfen; einen
   liegengebliebenen `node dist/index.js` aus dieser Session beenden.
7. Mergen ist erlaubt, wenn CI grün und `mergeStateStatus` sauber ist:
   `gh pr merge <n> --merge --delete-branch`. Ist der Branch hinter `main`:
   `main` hineinmergen (neuer Commit), CI abwarten.

## 1. Ziel

**Heute:** „Save All Files“ speichert in Chrome/Edge den Sketch über
`showSaveFilePicker` und lädt jede `.h` einzeln als Download; in
Firefox/Safari wird jede Datei einzeln heruntergeladen. Bei „Downloads immer
nachfragen“ gibt es einen Dialog pro Datei.

**Neu:** Ein Klick, **ein** Dialog, Struktur wie die Arduino IDE:

```
<Ordner, den der Lernende wählt>/
  Blink/            ← Name des Hauptsketches ohne .ino
    Blink.ino
    pins.h
    utils.h
```

| Umgebung | Verhalten |
|---|---|
| `showDirectoryPicker` verfügbar (Chrome, Edge, Opera) | Ein Ordner-Dialog. Die App legt darin den Sketch-Ordner an und schreibt alle Tabs hinein. |
| Kein Picker, oder Picker wirft etwas anderes als `AbortError` (Firefox, Safari, Cross-Origin-iframe der External API → `SecurityError`) | **Ein** Download `Blink.zip`, darin `Blink/Blink.ino`, `Blink/pins.h`, … |
| Dialog abgebrochen (`AbortError`) | Nichts passiert, kein Toast. |

**Laden:** „Load Files“ akzeptiert zusätzlich **eine** `.zip`-Datei
(Rundweg für Firefox/Safari). In Chrome wählt man wie bisher die Dateien im
Sketch-Ordner (Mehrfachauswahl); Ordner-Laden ist **nicht** Teil dieses
Auftrags.

### 1.1 Entscheidungen (vom Nutzer getroffen bzw. hier festgelegt)

- **Name kommt vom Haupt-Tab** (`tabs[0]`). Es gibt keinen Namenseingabe-Dialog.
  Wer anders speichern will, benennt vorher per File → Rename um. Das bisherige
  „Tab übernimmt den im Save-Dialog gewählten Namen“ (Commit ae70fb4f,
  `onMainFileSaved`) entfällt in dieser Form.
- **Keine Verschachtelung:** Heißt der gewählte Ordner bereits genau wie der
  Sketch (`dir.name === sketchName`), wird direkt hinein geschrieben, sonst in
  einen Unterordner `sketchName` (mit `create: true`).
- **Arduino-gültiger Name:** Sketch-Name = Stamm des Haupt-Tabs ohne `.ino`,
  bereinigt nach Arduino-Regel: nur `A–Z a–z 0–9 _ - .`, beginnt mit Buchstabe
  oder Ziffer, höchstens 63 Zeichen. Ungültige Zeichen → `_`; beginnt der Name
  nicht mit Buchstabe/Ziffer → Präfix `sketch_`; leer → `sketch`; dann auf 63
  kürzen. Weicht der bereinigte Name ab, wird die `.ino` unter dem bereinigten
  Namen gespeichert **und der Haupt-Tab umbenannt** (Callback, siehe 3.3), damit
  Tab und Datei übereinstimmen. Gilt für Ordner- und ZIP-Pfad gleichermaßen.
- **Header** werden flach unter `tab.name` gespeichert (wie bisher). `tab.path`
  wird beim Speichern ignoriert.
- **Überschreiben:** Enthält der Zielordner schon Dateien mit Namen, die
  geschrieben würden, fragt ein In-App-Dialog **einmal** nach (Texte in 3.4).
  Keine Rückfrage, wenn dieses Ziel in dieser Seitensitzung bereits für
  denselben Sketch-Namen gespeichert wurde (gemerkter Handle, `isSameEntry`).
  Andere Dateien im Ordner (z. B. ein gelöschter Header) bleiben unangetastet.
- **fflate** (MIT, schon transitiv in `node_modules` über `@vitest/ui`) wird als
  direkte `dependency` eingetragen (`npm install fflate@0.8.4 --save-exact`
  bzw. passend zum Stil in `package.json`). Import **nur dynamisch**
  (`await import("fflate")`), damit der initiale Ladepfad nicht wächst.
- Menübeschriftung bleibt „Save All Files“ / „Load Files“.

### 1.2 Fallstricke, die du kennen musst

- **User Activation:** `showDirectoryPicker` muss aufgerufen werden, bevor
  irgendein `await` im Klickpfad liegt. Also: kein `await import("fflate")`,
  kein `await` auf Bestätigungen o. ä. **vor** dem Picker-Aufruf. Der heutige
  Aufrufpfad (Menü → `downloadAllFilesWithNotice` → `downloadTabs(...)`) ist
  bis zum Picker synchron; das muss so bleiben.
- `showDirectoryPicker` steht nicht in `lib.dom`. Lokale, minimale Typen
  definieren (wie heute `SaveFilePicker` in `use-file-manager.ts`), kein `any`
  (ESLint verbietet es).
- Optionen: `{ id: "unosim-sketchbook", mode: "readwrite", startIn: "documents" }`.
  `id` lässt Chrome den zuletzt gewählten Ordner merken.
- Der Haupt-Tab enthält im Editor ggf. ungespeicherte Änderungen; das
  bestehende `syncActiveTabContent(tabs)` in
  `client/src/hooks/use-simulator-file-system.ts` bleibt der Einstieg.
- Sonar: kognitive Komplexität ≤ 15 je Funktion (S3776). Logik in kleine reine
  Funktionen zerlegen; `handleFileUpload` in `sketch-tabs.tsx` ist schon groß
  und darf nicht wachsen (Logik auslagern, siehe 3.5).

## 2. Ist-Zustand (lies diese Dateien zuerst)

- `client/src/hooks/use-file-manager.ts` – Speichern (`downloadAllFiles`,
  `saveSketchWithPicker`, `downloadFile`) sowie ein alter Ladepfad
  (`handleHiddenFileInput`, `fileInputRef`, `onLoadFiles`, `lastLoadedFiles`).
- `client/src/hooks/use-simulator-file-system.ts` – bindet `useFileManager`
  ein, `handleMainFileSaved` → `handleTabRename`, `downloadAllFiles` mit
  `syncActiveTabContent`.
- `client/src/hooks/use-file-system.ts` – ruft ebenfalls `useFileManager({ tabs })` auf.
- `client/src/components/simulator/use-arduino-simulator-page.tsx` –
  `downloadAllFilesWithNotice` (Bibliothekshinweis), Verdrahtung zu Header und Tabs.
- `client/src/components/features/sketch-tabs.tsx` – **der tatsächlich
  genutzte Ladepfad**: verstecktes `<input accept=".ino,.h">`,
  `handleFileUpload`, Ersetzen-Dialog, `loadFilesTriggerRef`.
- `client/src/components/features/app-header.tsx` – Menüeinträge.
- `client/src/lib/library-download-notice.ts` – Hinweis bei Bibliotheken.
- `client/src/lib/opened-file-names.ts` – entfernt Kopie-Nummern beim Öffnen.
- `client/src/components/features/example-board-prompt.tsx` – Muster für einen
  AlertDialog (Vorlage für den Überschreiben-Dialog).
- Tests: `tests/client/hooks/use-file-manager.test.ts`,
  `tests/client/hooks/use-simulator-file-system.behavior.test.tsx`,
  `tests/client/hooks/use-arduino-simulator-page.test.tsx`.
- E2E-Konfiguration: `playwright.config.ts` (Projekte `firefox-smoke` und
  `webkit-smoke` laufen nur `smoke-and-flow.spec.ts`).

Prüfe vor dem Umbau mit `grep`, ob `handleHiddenFileInput`, `fileInputRef`,
`onLoadFiles` und `lastLoadedFiles` aus `useFileManager` irgendwo in der UI
wirklich benutzt werden (Erwartung: nein, das Laden läuft über
`sketch-tabs.tsx`). Ebenso, ob die `useFileManager`-Nutzung in
`use-file-system.ts` gebraucht wird. Ungenutztes entfernen (Schritt 1).

## 3. Design

### 3.1 Reine Logik: neue Datei client/src/lib/sketch-project.ts

Keine React-, keine DOM-Abhängigkeiten außer Typen. Exporte (nur, was
Produktionscode nutzt – Knip-Produktionsprofil schlägt bei test-only Exporten an):

```ts
export type ProjectFile = { name: string; content: string };

/** Arduino-gültiger Sketch-Name aus dem Namen des Haupt-Tabs (Regeln aus 1.1). */
export function sketchNameOf(mainTabName: string): string;

/** Die zu speichernden Dateien: Haupt-Tab als `<sketchName>.ino`, danach die übrigen Tabs unverändert. */
export function projectFiles(tabs: readonly ProjectFile[]): { sketchName: string; files: ProjectFile[]; renamed: boolean };
```

`projectFiles` wirft nicht; bei leerer Tab-Liste behandelt der Aufrufer den Fall
vorher (bestehender Toast „Nothing to download“ → Text siehe 3.4).
Doppelte Dateinamen (ein Header heißt wie die neue `.ino`) → Header behält
seinen Namen, die `.ino` gewinnt nicht stillschweigend: in diesem seltenen Fall
`renamed`-Logik nicht anwenden, sondern Fehler-Toast „Save failed“ mit
`A file named <name> already exists in the project.` (Rückgabe als
Diskriminator `{ error: string }` statt Exception, damit Sonar zufrieden ist).

### 3.2 Ordner-Speichern: neue Datei client/src/lib/save-sketch-folder.ts

Minimale Schnittstellen statt DOM-Typen, damit Unit-Tests ein In-Memory-Fake
verwenden können:

```ts
export interface DirectoryLike {
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileLike>;
  isSameEntry?(other: DirectoryLike): Promise<boolean>;
}
export interface FileLike {
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

/** Zielordner: der gewählte selbst, wenn er wie der Sketch heißt, sonst dessen Unterordner (angelegt). */
export async function sketchFolder(chosen: DirectoryLike, sketchName: string): Promise<DirectoryLike>;

/** Namen der Dateien, die im Ordner schon existieren (getFileHandle ohne create; NotFoundError/TypeMismatchError = existiert nicht). */
export async function existingNames(folder: DirectoryLike, names: readonly string[]): Promise<string[]>;

/** Schreibt alle Dateien (je createWritable → write → close). */
export async function writeFiles(folder: DirectoryLike, files: readonly ProjectFile[]): Promise<void>;
```

### 3.3 ZIP: neue Datei client/src/lib/sketch-zip.ts

```ts
/** `<sketchName>.zip` mit `<sketchName>/<datei>` je Datei, UTF-8. fflate dynamisch laden. */
export async function sketchZip(sketchName: string, files: readonly ProjectFile[]): Promise<Blob>;

export type ZipReadResult =
  | { status: "ok"; files: ProjectFile[]; skipped: number }
  | { status: "error"; title: string; description: string };

/** Liest eine Sketch-ZIP für „Load Files“. */
export async function readSketchZip(data: Uint8Array): Promise<ZipReadResult>;
```

Regeln für `readSketchZip`:

- `unzipSync(data, { filter })` aus fflate; im `filter` Einträge verwerfen:
  Verzeichnisse, alles unter `__MACOSX/`, Basisnamen mit führendem `.`,
  Endungen außer `.ino`/`.h` (diese zählen in `skipped`).
- Grenzen gegen ZIP-Bomben: höchstens 50 übernommene Einträge, Summe
  `originalSize` höchstens 1 MiB. Überschritten → `error` mit Titel
  `ZIP too large`, Beschreibung
  `The ZIP file has too many or too large files for a sketch.`
  Zusätzlich vor dem Lesen: `File.size` > 5 MiB → derselbe Fehler (Prüfung im Aufrufer).
- Dateiname = Basisname (alles nach dem letzten `/`). Gleiche Basisnamen
  doppelt → `error` `Invalid ZIP` / `The ZIP file contains <name> more than once.`
- Kaputte ZIP (fflate wirft) → `error` `Invalid ZIP` / `The file could not be read as a ZIP archive.`
- Keine `.ino`/`.h` gefunden → `error` `No sketch files` / `The ZIP file contains no .ino or .h files.`
- Inhalt mit `strFromU8` dekodieren.

Das Speichern als Download: Blob → `URL.createObjectURL` → `<a download>` →
`click()` → `remove()` → `URL.revokeObjectURL` (nach `setTimeout(…, 0)`).
Die alte `data:`-URL-Funktion `downloadFile` entfällt.

### 3.4 Hook: client/src/hooks/use-file-manager.ts umbauen

`downloadAllFiles(providedTabs?)` wird zum Projekt-Speichern. Ablauf:

1. Leere Liste → Toast `Nothing to save` / `There are no open files to save.` → Ende.
2. `projectFiles(...)` berechnen (synchron). Fehler → Toast `Save failed` (destructive).
3. **Synchron** prüfen, ob `globalThis.showDirectoryPicker` eine Funktion ist,
   und ihn sofort aufrufen (erstes `await` im Ablauf).
   - `AbortError` → Ende, nichts weiter.
   - andere Exception oder kein Picker → ZIP-Pfad (Schritt 6).
4. Ordner-Pfad: `sketchFolder` → falls nicht dasselbe Ziel wie beim letzten
   erfolgreichen Speichern dieses Sketch-Namens (Ref `{ folder, sketchName }`,
   Vergleich über `isSameEntry`, fehlt die Methode → als „anders“ werten):
   `existingNames`; ist die Liste nicht leer → Bestätigung (3.6) abwarten;
   Nein → Ende ohne Toast.
5. `writeFiles`; Ref aktualisieren; Toast `Project saved` /
   `Saved <n> file(s) to the folder "<sketchName>".`
   Fehler beim Schreiben → Toast `Save failed` (destructive) mit Fehlermeldung.
6. ZIP-Pfad: `sketchZip` → Download `<sketchName>.zip`; Toast
   `Project downloaded` / `<sketchName>.zip contains the folder "<sketchName>" with <n> file(s).`
7. War `renamed` true und wurde tatsächlich gespeichert: Callback
   `onSketchRenamed(newMainName)` aufrufen (ersetzt `onMainFileSaved`; die
   Verdrahtung `handleMainFileSaved → handleTabRename` in
   `use-simulator-file-system.ts` bleibt, nur umbenannt) und an die
   Erfolgsbeschreibung ` The sketch was renamed to <sketchName>.ino so the Arduino IDE can open it.` anhängen.

`saveSketchWithPicker`, `SaveFilePicker`, `PickerSave` und die
Einzeldownloads mit `setTimeout`-Staffelung werden entfernt.

Der Rückgabewert von `downloadAllFiles` bleibt `Promise<void>`;
`downloadAllFilesWithNotice` in `use-arduino-simulator-page.tsx` zeigt den
Bibliothekshinweis weiterhin danach. Damit er nicht nach einem Abbruch
erscheint, gibt `downloadAllFiles` künftig `Promise<boolean>` zurück
(`true` = gespeichert) und der Hinweis kommt nur bei `true`.
Im Hinweistext in `library-download-notice.ts` „The download contains only
source files.“ → „The saved project contains only source files.“ (Tests
anpassen, die den Text prüfen: `grep -rn "contains only source files" tests client`).

### 3.5 Laden: ZIP in sketch-tabs.tsx

- `accept=".ino,.h,.zip"`.
- Die Dateiauswertung aus `handleFileUpload` in eine reine async-Funktion
  auslagern, neue Datei client/src/lib/selected-sketch-files.ts:
  `readSelectedFiles(files: readonly File[]): Promise<{ status: "ok"; files; skipped } | { status: "error"; title; description }>`.
  Sie enthält die bestehenden Regeln (nur `.ino`/`.h`, höchstens eine `.ino`,
  bestehende Toast-Texte unverändert) und neu:
  - Ist eine `.zip` dabei und noch weitere Dateien → `error`
    `Load a ZIP file on its own` / `Select either one ZIP file or .ino and .h files.`
  - Genau eine `.zip` → Größenprüfung, `readSketchZip(new Uint8Array(await file.arrayBuffer()))`,
    danach dieselbe „höchstens eine `.ino`“-Regel.
  - `skipped > 0` → `handleFileUpload` zeigt nach dem Laden zusätzlich Toast
    `Some files were skipped` / `<n> file(s) in the ZIP are not .ino or .h files and were not loaded.`
- `handleFileUpload` ruft nur noch `readSelectedFiles` auf und verzweigt in
  den bestehenden Fluss (`openSketch` / `addHeaders`, Ersetzen-Dialog). Pfad
  der geladenen Dateien = Dateiname.
- `withOriginalFileNames` greift weiterhin wie bisher (läuft im Hook, nicht hier).

### 3.6 Überschreiben-Dialog

- Neue Komponente client/src/components/features/replace-folder-dialog.tsx nach
  dem Muster von `example-board-prompt.tsx`:
  - Titel: `Replace files in "<folder>"?`
  - Beschreibung: `The folder already contains <names, kommagetrennt>. Saving replaces them. Other files in the folder are kept.`
  - Buttons: `Cancel` (AlertDialogCancel), `Replace` (AlertDialogAction).
  - Schließen über Esc/Overlay = Cancel.
- Zustand im Hook `useFileManager`: `replacePrompt: { folder: string; names: string[] } | undefined`
  und `answerReplace(replace: boolean)`; intern eine Promise, deren `resolve`
  in einer Ref liegt. Beim Unmount offene Promise mit `false` auflösen.
- `replacePrompt`/`answerReplace` werden auf demselben Weg nach oben gereicht
  wie `downloadAllFiles` (`use-simulator-file-system.ts` →
  `use-arduino-simulator-page.tsx` → Layout) und der Dialog einmal im Layout
  gerendert (`client/src/components/simulator/arduino-simulator-page-layout.tsx`).
  Dem bestehenden Props-Stil folgen.

## 4. Umsetzungsschritte (je ein Commit, in dieser Reihenfolge)

1. `refactor(files): drop the unused loader of the file manager` – nur, falls
   die Prüfung aus Abschnitt 2 Ungenutztes ergibt. `npm run test:unit` grün.
2. `build(deps): add fflate for sketch ZIP files` – Abhängigkeit eintragen,
   `package-lock.json` mit committen.
3. `feat(files): name and pack a sketch project` – sketch-project.ts,
   sketch-zip.ts + Unit-Tests (5.1, 5.2).
4. `feat(files): save the project into a sketch folder with one dialog` –
   save-sketch-folder.ts, Hook-Umbau, Dialog, Verdrahtung, angepasste
   bestehende Tests (5.3–5.5).
5. `feat(files): load a sketch from a ZIP file` – selected-sketch-files.ts,
   `sketch-tabs.tsx` + Tests (5.6).
6. `test(e2e): save and load a sketch project` – E2E (5.7).
7. `docs(files): describe saving a sketch folder` – Doku (Abschnitt 6).

Nach jedem Schritt: `npx tsc --noEmit -p tsconfig.json` (bzw. das
Typecheck-Skript aus `package.json`, falls vorhanden), `npm run lint` (falls
vorhanden), `npm run test:related -- <geänderte Dateien>`.

## 5. Tests

Unit-Tests liegen unter `tests/client/...` und laufen mit Vitest (Projekt
`unit-client`, jsdom). Schreibe ein wiederverwendbares In-Memory-Fake für
`DirectoryLike` als neue Datei tests/client/helpers/fake-directory.ts
(Map-Baum; `getFileHandle` ohne `create` wirft `new DOMException("", "NotFoundError")`;
`createWritable` schreibt beim `close()`; `isSameEntry` vergleicht Knoten;
Hilfsfunktion `snapshot()` → `Record<pfad, inhalt>`).

### 5.1 sketch-project (neue Datei tests/client/lib/sketch-project.test.ts)

- `sketch.ino` → `sketch`; `Blink.ino` → `Blink`; `my-sketch_2.ino` unverändert.
- `Mein Sketch.ino` → `Mein_Sketch`, `renamed: true`; `Lüfter.ino` → `L_fter`.
- `_foo.ino` → `sketch__foo`; `.ino` → `sketch`; 80 Zeichen → 63.
- Haupt-Tab ohne `.ino`-Endung (Defensive) → Name aus Stamm, Datei `<name>.ino`.
- Reihenfolge bleibt: Haupt-Datei zuerst, Header in Tab-Reihenfolge.
- Namenskollision Header = neue `.ino` → `{ error }`.

### 5.2 sketch-zip (neue Datei tests/client/lib/sketch-zip.test.ts)

- Rundweg: `sketchZip` → `Blob.arrayBuffer()` → `readSketchZip` liefert
  dieselben Dateien und Inhalte (inkl. Umlaute/UTF-8, leere Datei).
- Einträge im ZIP heißen `Blink/Blink.ino`, `Blink/pins.h` (mit fflate
  `unzipSync` im Test geprüft).
- `readSketchZip` mit ZIP aus `__MACOSX/…`, `.DS_Store`, `README.md`,
  `Blink/Blink.ino` → nur die `.ino`, `skipped` = 1 (README; macOS-Müll zählt nicht).
- Flache ZIP ohne Ordner wird ebenfalls gelesen.
- Doppelter Basisname in zwei Unterordnern → `Invalid ZIP`.
- 51 Header → `ZIP too large`; ein Eintrag mit > 1 MiB → `ZIP too large`.
- Zufallsbytes → `Invalid ZIP`. ZIP nur mit `.txt` → `No sketch files`.

### 5.3 save-sketch-folder (neue Datei tests/client/lib/save-sketch-folder.test.ts)

- Gewählter Ordner `Sketchbook` → schreibt `Sketchbook/Blink/Blink.ino` und `…/pins.h`.
- Gewählter Ordner heißt `Blink` → schreibt `Blink/Blink.ino` (keine Verschachtelung).
- `existingNames` meldet nur vorhandene Dateien; ein gleichnamiger
  **Ordner** zählt nicht als Datei (TypeMismatchError).
- `writeFiles` überschreibt Inhalt; fremde Dateien im Ordner bleiben.

### 5.4 use-file-manager (bestehende Datei tests/client/hooks/use-file-manager.test.ts umschreiben)

Alte Save-Picker-Tests ersetzen. Picker über
`globalThis.showDirectoryPicker = vi.fn(async () => fake.root)` setzen,
in `afterEach` löschen.

- Picker vorhanden, leerer Ordner → Dateien im Fake, Toast `Project saved`,
  kein `<a>`-Element erzeugt, Rückgabe `true`.
- Picker-Optionen: `id: "unosim-sketchbook"`, `mode: "readwrite"`.
- **Picker wird synchron aufgerufen:** `downloadAllFiles(files)` ohne `await`
  aufrufen und direkt danach `expect(picker).toHaveBeenCalled()`.
- `AbortError` → nichts geschrieben, kein Toast, kein Download, Rückgabe `false`.
- `SecurityError` → ZIP-Download (Spy auf `URL.createObjectURL`, `<a download="Blink.zip">`
  geklickt), Toast `Project downloaded`.
- Kein Picker → ZIP-Download.
- Vorhandene Dateien → `replacePrompt` gesetzt mit Ordner und Namen;
  `answerReplace(false)` → nichts geschrieben, Rückgabe `false`;
  `answerReplace(true)` → geschrieben.
- Zweites Speichern in denselben Ordner (gleicher Sketch-Name) → **kein** `replacePrompt`.
- Anderer Sketch-Name im selben Elternordner mit vorhandenen Dateien → `replacePrompt`.
- Schreibfehler (Fake wirft beim `write`) → Toast `Save failed` destructive.
- Ungültiger Name `Mein Sketch.ino` → gespeichert als `Mein_Sketch/Mein_Sketch.ino`,
  `onSketchRenamed("Mein_Sketch.ino")` aufgerufen; bei Abbruch nicht aufgerufen.
- Leere Tabs → Toast `Nothing to save`.

### 5.5 Angrenzende Hook-Tests anpassen

- `tests/client/hooks/use-simulator-file-system.behavior.test.tsx`: Mock auf
  `onSketchRenamed` umstellen; der bestehende Test „Tab übernimmt Namen“ prüft
  jetzt die Umbenennung über diesen Callback.
- `tests/client/hooks/use-arduino-simulator-page.test.tsx`: Bibliothekshinweis
  nur, wenn `downloadAllFiles` `true` liefert (je ein Test für `true`/`false`).
- Test für replace-folder-dialog.tsx (neue Datei
  tests/client/components/replace-folder-dialog.test.tsx; vorhandene
  Komponententests als Stilvorlage suchen): Titel/Namen sichtbar, `Replace`
  → `onAnswer(true)`, `Cancel` und Esc → `onAnswer(false)`.

### 5.6 Laden (neue Datei tests/client/lib/selected-sketch-files.test.ts)

- `.ino` + `.h` → ok (bisheriges Verhalten).
- `.txt` → bestehender Fehler „Unsupported File Type“.
- zwei `.ino` → bestehender Fehler „Too many .ino files“.
- eine `.zip` (mit `sketchZip` erzeugt, als `File`) → ok, Dateien wie im ZIP.
- `.zip` + `.h` → `Load a ZIP file on its own`.
- ZIP > 5 MiB (`File`-Größe per `Object.defineProperty`) → `ZIP too large`.
- ZIP mit zwei `.ino` → „Too many .ino files“.
- Hinweis zu jsdom: `File.prototype.arrayBuffer`/`text` fehlen evtl.; dann
  wie in den bestehenden Tests Objekte mit eigenen `text()`/`arrayBuffer()` bauen.

### 5.7 E2E (neue Datei e2e/project-save-load.spec.ts)

Vorbild für Seitenaufbau, Selektoren und Ladewarten: `e2e/smoke-and-flow.spec.ts`
und `e2e/sketch-draft.spec.ts` lesen. Menü über File → Save All Files / Load Files.

1. **Ordner-Speichern (nur Chromium):** Per `page.addInitScript` ein
   In-Memory-`showDirectoryPicker` installieren (eigenständiger Code im
   Init-Script; Baum in `window.__savedTree`, gewählter Ordner `Sketchbook`).
   Header-Tab `pins.h` anlegen, Code im Editor ändern, speichern →
   `page.evaluate` liest den Baum: `Sketchbook/sketch/sketch.ino` enthält die
   Änderung, `Sketchbook/sketch/pins.h` existiert. Toast `Project saved` sichtbar.
   Nochmals speichern → kein Dialog `Replace files`.
   Seite neu laden (Init-Script legt leeren Baum an), Baum vorbelegen mit
   `Sketchbook/sketch/sketch.ino`, speichern → Dialog sichtbar; `Cancel` →
   Inhalt unverändert; erneut, `Replace` → überschrieben.
2. **ZIP-Fallback:** Init-Script löscht `window.showDirectoryPicker`
   (in Firefox/WebKit ohnehin nicht vorhanden). Speichern →
   `page.waitForEvent("download")`, `suggestedFilename()` = `sketch.zip`,
   Datei speichern, in Node mit `fflate.unzipSync` prüfen: Einträge
   `sketch/sketch.ino`, `sketch/pins.h`.
3. **ZIP-Rundweg:** Die ZIP aus 2. über das versteckte Datei-Input laden
   (`page.setInputFiles` auf `input[type=file][accept*=".zip"]`), den
   Ersetzen-Dialog bestätigen → Tabs `sketch.ino` und `pins.h` mit den
   gespeicherten Inhalten.
4. **Abbruch:** Picker-Stub wirft `new DOMException("", "AbortError")` →
   kein Download (`page.waitForEvent("download", { timeout: 1000 })` muss
   scheitern), kein Toast.

Tests 2–3 sind browserunabhängig: in `playwright.config.ts` bei
`firefox-smoke` und `webkit-smoke` `testMatch` auf
`/(smoke-and-flow|project-save-load)\.spec\.ts/` erweitern. Test 1 und 4 mit
`test.skip(browserName !== "chromium", "directory picker only in Chromium")`.

Ausführen:

```bash
npm run build:client
npx playwright test e2e/project-save-load.spec.ts --project=browser
npx playwright test e2e/project-save-load.spec.ts --project=firefox-smoke --project=webkit-smoke
```

## 6. Dokumentation

- `docs/USER_GUIDE.md`, Abschnitt „Saving Your Work“: neues Verhalten
  (Ordner-Dialog in Chrome/Edge, ZIP in Firefox/Safari, ZIP laden, Name vom
  Haupt-Tab, Umbenennen vorher, Rückfrage beim Überschreiben). Englisch.
- `ssot/ssot_function_definition_Libraries.md` (um Zeile 369 und 381): Satz
  zu „Download all files … als einzelne Dateien“ aktualisieren (Sketch-Ordner
  bzw. ZIP; Loader akzeptiert `.ino`, `.h` und eine `.zip`). Die
  Hinweis-Pflicht bei Bibliotheken bleibt inhaltlich gleich.
- `CHANGELOG.md` unter „Unreleased“ in den passenden Abschnitt (Added/Changed):
  ein bis zwei Sätze.
- `npm run test:docs` muss grün sein.

## 7. Abschluss-Gates (alle selbst ausführen, Ergebnisse im PR nennen)

```bash
npm run test:unit
./run-tests.sh --knip-gate-only          # nicht nur npx knip
npm run build:client && npm run check:bundle   # initialer Ladepfad darf nicht wachsen; fflate muss eigener Chunk sein
npx playwright test e2e/project-save-load.spec.ts --project=browser --project=firefox-smoke --project=webkit-smoke
npx playwright test e2e/smoke-and-flow.spec.ts e2e/menubar-interaction.spec.ts e2e/accessibility.spec.ts --project=browser
NODE_ENV=test UNOSIM_SERVER_MODE=local npm run sonar   # im Hintergrund, ~5 min
```

Sonar: Danach die neuen Issues abfragen und auf 0 bringen:

```bash
curl -s -u "$SONAR_TOKEN:" "http://localhost:9000/api/issues/search?componentKeys=unosim&resolved=false&inNewCodePeriod=true"
```

Prüfe am Datum in `api/project_analyses/search?project=unosim`, dass die
Analyse wirklich neu ist. `SONAR_TOKEN` steht in `~/.zshrc.local`.

Erst wenn alles grün ist: `git push -u origin feat/save-sketch-folder`
(der Pre-Push-Hook läuft Unit-Tests + Sonar; schlägt er fehl, Ursache
beheben, neuer Commit, erneut pushen).

## 8. Pull Request

`gh pr create` gegen `main`, Titel
`feat(files): save the project as a sketch folder with one dialog`. Inhalt:
Verhalten (Tabelle aus Abschnitt 1), Entscheidungen 1.1, Testübersicht,
Gate-Ergebnisse, **manuelle Prüfliste** (Abschnitt 10) als offene Checkboxen.
Die PR-Beschreibung endet mit der Generated-with-Zeile aus dem
System-Reminder. CI beobachten (`gh pr checks <n> --watch`); bei
Fehlschlag Logs lesen (`gh run view <id> --log-failed`), beheben, neuer
Commit. Bei grünem CI mergen (Regel 0.7).

## 9. Nach dem Merge

`git switch main && git pull`, diese Datei löschen
(`rm docs/proposals/project-folder-save-plan.md`; sie ist unversioniert),
dem Nutzer kurz berichten: PR-Link, was getestet wurde, offene manuelle Punkte.

## 10. Manuelle Prüfung (für den Menschen, nicht automatisierbar)

- [ ] Chrome/Edge macOS & Windows: echter Ordner-Dialog, Berechtigungsabfrage
      „Änderungen zulassen“, Ordner `Blink/` mit allen Dateien entsteht.
- [ ] Gespeicherten Ordner in der **Arduino IDE 2** öffnen: Sketch und Header-Tabs erscheinen, Kompilieren klappt.
- [ ] Firefox und Safari: genau ein Download `Blink.zip`; nach dem Entpacken in der Arduino IDE öffnen.
- [ ] Firefox: dieselbe ZIP über Load Files wieder laden.
- [ ] Eingebettet über die External API (iframe): Speichern fällt auf ZIP zurück.
- [ ] Chrome: Speichern in einen Ordner, der schon `Blink/` aus einer anderen Sitzung enthält → Rückfrage erscheint.

## 11. Wann du anhältst und fragst

Nur in diesen Fällen den Nutzer fragen, sonst selbst entscheiden und im PR begründen:

- Eine Entscheidung aus 1.1 erweist sich als technisch unmöglich.
- Ein bestehender, nicht von dir geänderter Test bricht und der Grund ist unklar.
- Das Bundle-Budget lässt sich auch mit dynamischem Import nicht halten.
- CI schlägt zweimal hintereinander aus einem Grund fehl, der nicht im eigenen Code liegt.
