````markdown
# Funktionsbeschreibung: Pause/Resume der Simulation

Status: current  
Zielrolle: feature-contract  
Ziel-SSOT für Pause/Resume-Verhalten. Externe `postMessage`-API-Verträge liegen in `docs/EXTERNAL_API.md`.

## 1. Ziel der Funktion

Die **Pause/Resume-Funktionalität** ermöglicht es dem Benutzer, die laufende Arduino-Simulation zu pausieren und später fortzusetzen, ohne den aktuellen Zustand zu verlieren. Der Sketch bleibt angehalten (gefrozen), alle bisherigen Ausgaben und Pin-Zustände bleiben erhalten, und der Benutzer kann Eingaben vornehmen, um die Simulation zu testen.

---

## 2. Geltungsbereich

- **Backend-Komponenten**: `server/routes/simulation.ws.ts`, `server/services/sandbox-runner.ts`
- **Frontend-Komponenten**: `client/src/components/features/app-header.tsx`, `client/src/components/simulator/SimulationControls.tsx` und `client/src/components/simulator/ArduinoSimulatorPageLayout.tsx`
- **Shared-Schema**: `shared/schema.ts` (WebSocket-Messages)
- **UI-Element**: Simulate-Toggle Button (wird zum Pause/Resume-Button)
- **Trigger**: Benutzerklick auf Pause/Resume Button
- **Nicht-Ziel**: UI-Redesign oder Breaking Changes an bestehenden Features

### 2.1 Governance-Grenzen

- Dieses Dokument beschreibt das fachliche Pause/Resume-Verhalten innerhalb der Simulation.
- Der normative externe `postMessage`-Vertrag für `PAUSE_SIMULATION` und `RESUME_SIMULATION` liegt ausschließlich in `docs/EXTERNAL_API.md`.
- Interne WebSocket- und Implementierungsbeispiele in diesem Dokument sind erläuternd; bei Vertragsabweichungen gilt `docs/EXTERNAL_API.md` für iframe-Integrationen.
- Testanforderungen in diesem Dokument ergänzen `docs/TESTING_STANDARDS.md`, ersetzen es aber nicht.

---

## 3. Simulation-Zustandsübergänge

### 3.1 Zustandsdiagramm

```
┌─────────┐
│ STOPPED │
└────┬────┘
     │ [Compile & Start]
     ▼
┌─────────┐
│ RUNNING │ ◄──────────────┐
└────┬────┘               │
     │ [Pause]       [Resume]
     ▼                     │
┌─────────┐               │
│ PAUSED  │───────────────┘
└────┬────┘
     │ [Stop]
     ▼
┌─────────┐
│ STOPPED │
└─────────┘
```

**Gültige Übergänge:**
- `RUNNING` → `PAUSED` (nur via Pause-Button möglich)
- `PAUSED` → `RUNNING` (nur via Resume-Button möglich)
- `PAUSED` → `STOPPED` (via Stop-Button oder serverseitig nach Ablauf des Pausenbudgets, siehe 7.2)
- `RUNNING` → `STOPPED` (Code-Änderung oder Stop-Button)

---

## 4. Verhalten beim Pausieren

### 4.1 Was passiert beim Pausieren

**Bedingung:**  
 `simulationStatus === "running"`

**Verhalten:**

1. **Prozess einfrieren:** Der Runner sendet `[[PAUSE_TIME:n]]`; die Laufzeit friert ihre Uhr ein und bestätigt mit `[[TIME_FROZEN:n:ms]]`. Erst dann hält der Runner den Prozess an (`docker pause`, ohne Container `SIGSTOP`, nie `SIGKILL`). Bleibt die Bestätigung 5 s aus, endet der Lauf wie bei einem fehlgeschlagenen `docker pause`.
2. **Serial Output:** Keine neuen Ausgaben mehr (Buffer wird nicht geleert)
3. **Pin-Zustände:** Bleiben unverändert sichtbar auf dem Arduino Board
4. **Timeout-Timer:** Wird pausiert (kein Fortschritt)
5. **Button-Label:** Wechselt von "⏸ Pause" zu "▶ Resume"
6. **UI-Feedback:** Status-Text zeigt "Paused for X seconds"
7. **Frontend-Status:** `simulationStatus = "paused"`

**Beispiel-Nachricht an Client:**
```json
{
  "type": "simulation_status",
  "status": "paused"
}
```

---

### 4.2 Was NICHT passiert beim Pausieren

❌ **Serielle Eingabe wird blockiert** (Nutzer kann nichts senden)  
❌ **Serial Output wird geleert** (bisheriger Inhalt bleibt sichtbar)  
❌ **Pin-Zustände werden zurückgesetzt** (visueller Zustand bleibt erhalten)  
❌ **Kompilations-Status wird geändert** (bleibt "success")  
❌ **Prozess wird terminiert** (nur suspendiert)

### 4.3 Zeit in der Pause

> **Browser-Emulation (Standard lokal ab M1):** Die Pause hält die **simulierte Zeit** an, also auch `millis()` und `micros()`. Es laufen keine Rechenscheiben mehr; beim Fortsetzen wird der Bezug zur Wanduhr neu gesetzt. Pins dürfen in der Pause gesetzt werden und wirken beim Fortsetzen, serielle Eingabe ist in der Pause gesperrt. Ein Pausenbudget gibt es nicht; der Timeout zählt Wanduhrzeit ohne Pausen. Der Abschnitt unten beschreibt nur die Host-Mock-Simulation („Legacy“).

**Host-Mock:** Auch hier hält die Pause `millis()` und `micros()` an. Die Laufzeit führt eine eigene Uhr: Wanduhrzeit seit Programmstart minus aller Pausen. Beide Funktionen lesen dieselbe Uhr in Mikrosekunden, `millis()` ist ihr Tausendstel.

- `[[PAUSE_TIME:n]]` friert die Uhr ein, **bevor** der Prozess angehalten wird (siehe 4.1). Ein angehaltener Prozess kann nichts lesen; früher las er den Befehl erst nach dem Fortsetzen und fror einen Wert ein, der die Pausendauer schon enthielt.
- `[[RESUME_TIME:n]]` nach `docker unpause` bzw. `SIGCONT` taut die Uhr auf (Bestätigung `[[TIME_RESUMED:n:ms]]`). Die Laufzeit misst die Pausendauer selbst, vom Einfrieren bis zum Auftauen; die Uhr geht ohne Sprung beim eingefrorenen Wert weiter.
- `n` ist die laufende Nummer der Pause; eine verspätete Bestätigung einer früheren Pause zählt nicht.
- Zwischen Einfrieren und Anhalten sowie zwischen Fortsetzen und Auftauen läuft der Sketch einige Millisekunden mit stehender Uhr weiter.
- `delay()` und `delayMicroseconds()` warten auf diese Uhr, nicht auf die Wanduhr. Ein Warten, das eine Pause unterbricht, läuft nach dem Fortsetzen mit seiner Restzeit weiter; `delay(1000)` dauert also auch über eine Pause hinweg 1000 ms in `millis()`.
- Die Zähler laufen wie `unsigned long` über; auf dem Server sind das 64 Bit (siehe USER_GUIDE, Legacy).

---

## 5. Verhalten beim Fortsetzen (Resume)

### 5.1 Was passiert beim Fortsetzen

**Bedingung:**  
 `simulationStatus === "paused"`

**Verhalten:**

1. **Prozess aufwecken:** `docker unpause` bzw. `SIGCONT`, danach `[[RESUME_TIME:n]]`; die Uhr geht beim eingefrorenen Wert weiter (siehe 4.3)
2. **Serial Output:** Wird sofort wieder aktualisiert (falls Sketch schreibt)
3. **Pin-Zustände:** Aktualisieren sich wieder (falls Sketch ändert)
4. **Timeout-Timer:** Wird fortgesetzt (Restzeit läuft)
5. **Button-Label:** Wechselt von "▶ Resume" zu "⏸ Pause"
6. **UI-Feedback:** Status-Text zeigt wieder "Running"
7. **Frontend-Status:** `simulationStatus = "running"`

**Beispiel-Nachricht an Client:**
```json
{
  "type": "simulation_status",
  "status": "running"
}
```

---

## 6. Pin-Verhalten in Pause (Besonderheit)

### 6.1 Pin-Wertänderungen möglich

**Bedingung:**  
 `simulationStatus === "paused"` UND Benutzer bewegt Slider/Toggle auf Arduino Board

**Verhalten:**

1. **Frontend sendet:** `setPinValue()` Befehl an Backend
2. **Backend empfängt:** `[[SET_PIN:pin:value]]` via stdin
3. **C++-Prozess:** Kann Befehle verarbeiten, auch wenn pausiert
4. **Pin-Zustand:** Wird aktualisiert
5. **Sketch-Logik:** Wird beim nächsten `digitalRead()` / `analogRead()` die neue Eingabe sehen (nach Resume)

**Beispiel-Szenario:**
```
Pause gedrückt → Sketch stoppt
Benutzer: Schiebe Slider von 0 auf 512
Backend: Sendet [[SET_PIN:A0:512]] an C++-Prozess
Sketch: Erhält neuen Wert (wird beim Resume berücksichtigt)
```

---

## 7. Timeout-Timer-Verhalten

### 7.1 Timer pausieren und fortsetzen

**Timeout-Semantik bei Pause/Resume:**

Beim Start der Simulation wird ein Execution-Timeout geplant. Beim Pausieren wird die verbleibende Restzeit bis zum Timeout berechnet und gespeichert; der aktive Timeout-Timer wird gelöscht. Während der Pause läuft der Execution-Timeout daher nicht weiter.

Beim Fortsetzen wird ein neuer Timeout-Timer mit der gespeicherten Restzeit gestartet. Die reale Dauer der Pause zählt nicht gegen das Simulations-Timeout. Für Benutzer bedeutet das: Eine Simulation, die z. B. nach 50 von 60 Sekunden pausiert wird, hat nach Resume weiterhin etwa 10 Sekunden Restlaufzeit.

### 7.2 Pausenbudget

Ein pausierter Lauf belegt weiterhin Simulationskapazität (Runner, Admission und den eingefrorenen Sandbox-Container). Die Pausenzeit aller Pausen eines Laufs ist deshalb insgesamt auf `SIMULATION_MAX_PAUSED_SECONDS` begrenzt (Standard 600 s). Ist das Budget während einer Pause aufgebraucht, beendet der Server den Lauf wie bei einem Timeout:

1. Ausgabe `--- Simulation stopped: paused longer than <N> s ---`
2. Prozess bzw. Container wird beendet und entfernt; Runner und Admission werden freigegeben
3. Nachricht an den Client: `{ "type": "simulation_status", "status": "stopped" }`

Das Budget gehört zum Lauf, nicht zur einzelnen Pause; ein neuer Start beginnt mit vollem Budget.

---

## 8. Backend-Implementierung

> Gilt für den Host-Mock. Die Browser-Emulation hat keinen Server-Runner: Pause und Fortsetzen sind Befehle an den Worker (`BrowserRuntime`, SSOT SimulationRuntime Abschnitt 3a); die Systemzeilen „--- Simulation paused ---“ und „--- Simulation resumed ---“ erzeugt die Laufzeit selbst, die Bestätigung des Workers setzt den Zustand.

### 8.1 SandboxRunner Klasse

**Neue Properties:**
```typescript
private isPaused: boolean = false;
private pausedTimestamp: number | null = null;
private pausedTimeoutRemainingMs: number | null = null;
```

**Neue Methoden:**
```typescript
pause(): boolean {
  // [[PAUSE_TIME:n]] senden, auf [[TIME_FROZEN:n:ms]] warten,
  // dann docker pause bzw. SIGSTOP, isPaused = true
  // Timeout-Restzeit speichern
}

resume(): boolean {
  // SIGCONT senden, isPaused = false
  // Neuen Timeout mit Restzeit starten
}

isPausedState(): boolean {
  // Abfrage des aktuellen Pause-Status
}
```

### 8.2 `simulation.ws.ts` WebSocket-Handler

**Neue Message-Types:**
```typescript
case "pause_simulation":
  // clientState.runner.pause()
  // sendMessageToClient(ws, { type: "simulation_status", status: "paused" })
  break;

case "resume_simulation":
  // clientState.runner.resume()
  // sendMessageToClient(ws, { type: "simulation_status", status: "running" })
  break;
```

---

## 9. Frontend-Implementierung

### 9.1 Frontend-Controller-State

Der aktuelle Status wird über die Simulation-Controller/Hooks an die UI
weitergereicht. Die möglichen Werte sind `idle`, `compiling`, `queued`,
`running` und `paused`; Compile-/Queue-Zustände sind dabei keine zusätzlichen
Pause/Resume-Zustände.

**Statusmodell (fachlich):**
```typescript
type SimulationStatus = "idle" | "compiling" | "queued" | "running" | "paused";
```

### 9.2 Button-Logic

**Button-Label und Zustand:**
| Status | Button-Text | Aktion | Nächster Status |
|--------|------------|--------|-----------------|
| `stopped` | "▶ Start" | Start Compile & Sim | `running` |
| `running` | "⏸ Pause" | Pause Sim | `paused` |
| `paused` | "▶ Resume" | Resume Sim | `running` |
| Alle | "⏹ Stop" | Stop Sim | `stopped` |

**Code-Struktur:**
```typescript
const handlePause = () => {
  if (simulationStatus !== "running") return;
  sendMessage({ type: "pause_simulation" });
  // Kein setSimulationStatus: "paused" gilt erst mit der Bestätigung
  // (SSOT SimulationRuntime Abschnitt 3b).
};

const handleResume = () => {
  if (simulationStatus !== "paused") return;
  sendMessage({ type: "resume_simulation" });
};
```

Die Anzeige wechselt bei beiden Laufzeiten erst mit `simulation_status`; bleibt
die Bestätigung beim Host-Mock 5 s aus, erscheint ein Hinweis und der zuletzt
bestätigte Zustand bleibt stehen (SSOT SimulationRuntime Abschnitt 3b).

### 9.3 WebSocket-Message-Handler

**Im `onMessage`-Handler:**
```typescript
case "simulation_status":
  setSimulationStatus(message.status); // "paused" | "running" | "stopped"
  if (message.status === "paused") {
    // Optional: Visuelles Feedback
    toast({ title: "Simulation paused", variant: "default" });
  }
  break;
```

---

## 10. Serielle Eingabe in Pause (Blockierung)

### 10.1 Regel: Keine Eingabe möglich

**Bedingung:**  
 `simulationStatus === "paused"` UND Benutzer versucht, Text einzugeben

**Verhalten:**

1. **Frontend:** Send-Button im Serial Monitor wird **disabled**
2. **Backend:** Würde auch ignorieren (Prüfung in `sendSerialInput()`)
3. **Feedback:** Optional Toast: "Cannot send input while paused"
4. **Nach Resume:** Send-Button wird wieder aktiviert

**Code-Beispiel:**
```typescript
const sendButtonDisabled = simulationStatus !== "running";

<Button 
  disabled={sendButtonDisabled}
  onClick={handleSendSerialInput}
>
  Send
</Button>
```

---

## 11. Code-Änderungen während Pause

### 11.1 Was passiert, wenn der Benutzer Code ändert?

**Bedingung:**  
 `simulationStatus === "paused"` UND Code wird im Editor geändert

**Verhalten:**
1. **Simulation wird gestoppt** (wie bisher)
2. `simulationStatus` → `"stopped"`
3. Buffer wird geleert, Pin-Zustände werden zurückgesetzt
4. Benutzer muss erneut Compile & Start drücken

---

## 12. Platform-Kompatibilität

### 12.1 SIGSTOP/SIGCONT Unterstützung

| Platform | SIGSTOP | SIGCONT | Status |
|----------|---------|---------|--------|
| **macOS** | ✅ | ✅ | Funktioniert |
| **Linux** | ✅ | ✅ | Funktioniert |
| **Docker** | ✅ | ✅ | Funktioniert (Linux Kernel) |
| **Windows** | ❌ | ❌ | Nicht unterstützt (Node.js limitiert) |

**Konsequenz für Windows:**  
Pause/Resume kann auf Windows nicht implementiert werden. Falls später notwendig, müsste ein Fallback (komplettes Neustarten) implementiert werden.

---

## 13. State- und Effect-Regeln

### 13.1 WebSocket-Message Handler

**Abhängige States:**
```typescript
useEffect(() => {
  if (!ws) return;
  
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    
    if (message.type === "simulation_status") {
      setSimulationStatus(message.status); // "paused" | "running" | "stopped"
    }
  };
}, [ws]);
```

### 13.2 Serial Input Disable

**Abhängige States:**
```typescript
const serialInputDisabled = simulationStatus !== "running";

useEffect(() => {
  // Disable/Enable Serial Input UI
}, [simulationStatus]);
```

---

## 14. Nicht-funktionale Anforderungen

- ✅ Keine Breaking Changes an bestehenden Features
- ✅ Pause/Resume MUSS auf macOS und Linux funktionieren
- ✅ Timeout-Timer wird korrekt pausiert und fortgesetzt
- ✅ Serial Monitor zeigt Button-Status an (Send disabled/enabled)
- ✅ Pin-Änderungen sind möglich, Serial-Input ist nicht möglich
- ✅ Code-Änderungen stoppen die Simulation (auch aus Pause)
- ✅ Alle WebSocket-Messages sind konsistent und dokumentiert
- ✅ Error-Handling: Wenn Pause/Resume fehlschlägt, User bekommt Toast

---

## 15. Testanforderungen

**Unit-Tests:**
- Zustandsübergänge (RUNNING → PAUSED → RUNNING)
- Timeout-Berechnung bei Pause/Resume
- Pin-Wertänderungen während Pause
- Serial Input wird blockiert während Pause

**Integration-Tests (E2E):**
- Sketch läuft, Pause drücken, Output stoppt
- Pause aktiv, Pin-Schieber bewegen, neuer Wert wird verarbeitet
- Resume drücken, Sketch läuft weiter
- Stop während Pause, Simulation stoppt sauber
- Code ändern während Pause, Simulation stoppt

**Docker-Tests (Host-Mock):**
- `millis()` und `micros()` steigen über mehrere Pausen und schnelle Pause/Resume-Zyklen ohne Rückwärtssprung und ohne Sprung um die Pausendauer (`tests/server/pause-resume-timing.test.ts`)

**Stress-Tests:**
- Schnelle Pause/Resume-Zyklen
- Pause länger als Original-Timeout
- Pause länger als das Pausenbudget (Lauf endet, Kapazität wird frei; auch mit echtem pausiertem Docker-Container)
- Serielle Eingaben versuchen während Pause (werden abgelehnt)

---

## 16. Akzeptanzkriterium

Die Funktion gilt als abgeschlossen, wenn:

1. ✅ Pause-Button ist sichtbar und funktional (nur im Running-Status)
2. ✅ Pause stoppt den Sketch (SIGSTOP), Output stoppt
3. ✅ Resume-Button ist sichtbar und funktional (nur im Paused-Status)
4. ✅ Resume lädt Sketch weiter (SIGCONT), Output wird aktualisiert
5. ✅ Pin-Slider können während Pause bewegt werden
6. ✅ Serial Input ist während Pause blockiert
7. ✅ Timeout pausiert während Pause und läuft nach Resume mit gespeicherter Restzeit weiter
8. ✅ Code-Änderung während Pause stoppt Simulation komplett
9. ✅ Alle WebSocket-Messages sind konsistent
10. ✅ Keine Breaking Changes an bestehenden Features
11. ✅ Alle Tests bestehen (Unit + E2E)
12. ✅ Fehlerbehandlung ist robust (z.B. Pause-Fehler zeigt Toast)

````
