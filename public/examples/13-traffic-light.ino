/*
 * 13 Traffic light
 *
 * Shows:   the Activity diagram and the I/O Registry with source lines
 * Try it:  1. Press Start. Cars have green (pin 10), pedestrians red (pin 7).
 *          2. Click pin 2 on the board, the pedestrian button: after a
 *             moment the cars stop and the pedestrians get green (pin 6).
 *             Click pin 2 again to release the button.
 *          3. Press "Activity diagram" in the editor's tab bar. UnoSim draws
 *             the flow of setup() and loop(); "Show" picks a function such
 *             as nextPhase(). No AI involved: the server reads your code.
 *          4. Open the I/O Registry and press the eye button: every pin
 *             shows the lines that use it. A click jumps there.
 * Did you know?
 *   The sketch never waits: loop() compares millis() with the start of the
 *   current phase. That keeps the button working at any time. With the
 *   Tutor switched on, you can ask it questions about this sketch.
 *
 * Next: 14 Vector star
 */

const byte PIN_BUTTON = 2;
const byte CAR_RED = 12;
const byte CAR_YELLOW = 11;
const byte CAR_GREEN = 10;
const byte WALK_RED = 7;
const byte WALK_GREEN = 6;

// The phases of the crossing
const byte CARS_GO = 0;
const byte CARS_STOPPING = 1;
const byte PEOPLE_WALK = 2;
const byte CARS_STARTING = 3;

byte phase = CARS_GO;
unsigned long phaseStart = 0;
bool requested = false;

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(CAR_RED, OUTPUT);
  pinMode(CAR_YELLOW, OUTPUT);
  pinMode(CAR_GREEN, OUTPUT);
  pinMode(WALK_RED, OUTPUT);
  pinMode(WALK_GREEN, OUTPUT);
  showPhase();
}

void loop() {
  if (digitalRead(PIN_BUTTON) == LOW && !requested) {
    requested = true;
    Serial.println(F("Button pressed: a pedestrian is waiting"));
  }

  unsigned long elapsed = millis() - phaseStart;
  if (phase == CARS_GO && requested && elapsed >= 2000) {
    nextPhase(CARS_STOPPING);
  } else if (phase == CARS_STOPPING && elapsed >= 1500) {
    nextPhase(PEOPLE_WALK);
  } else if (phase == PEOPLE_WALK && elapsed >= 4000) {
    nextPhase(CARS_STARTING);
  } else if (phase == CARS_STARTING && elapsed >= 1000) {
    nextPhase(CARS_GO);
  }
}

void nextPhase(byte next) {
  phase = next;
  phaseStart = millis();
  if (next == PEOPLE_WALK) requested = false;
  showPhase();
}

void showPhase() {
  digitalWrite(CAR_RED, phase == PEOPLE_WALK || phase == CARS_STARTING);
  digitalWrite(CAR_YELLOW, phase == CARS_STOPPING || phase == CARS_STARTING);
  digitalWrite(CAR_GREEN, phase == CARS_GO);
  digitalWrite(WALK_RED, phase != PEOPLE_WALK);
  digitalWrite(WALK_GREEN, phase == PEOPLE_WALK);
  Serial.print(F("Phase: "));
  Serial.println(phaseName());
}

const char *phaseName() {
  if (phase == CARS_GO) return "cars go";
  if (phase == CARS_STOPPING) return "cars stop";
  if (phase == PEOPLE_WALK) return "pedestrians walk";
  return "cars get ready";
}
