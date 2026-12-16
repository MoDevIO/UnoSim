/*
 * 06 Terminal dashboard
 *
 * Shows:   colors and cursor control in the Serial Monitor
 * Try it:  1. Press Start: a dashboard appears and updates in place.
 *          2. Move the A0 slider and click pin 2 on the board.
 * Did you know?
 *   The Serial Monitor of UnoSim is a terminal. "\033[H" moves the cursor
 *   to the top left, so the next frame overwrites the last one, and
 *   "\033[32m" turns the text green. The monitor of the Arduino IDE prints
 *   these codes as garbage; PuTTY or screen show the same as UnoSim.
 *   The LED blinks with millis() instead of delay(), so loop() never waits
 *   and the dashboard can count how often loop() runs.
 *
 * Next: 07 Data types
 */

const byte PIN_BUTTON = 2;
const byte PIN_LED = LED_BUILTIN;
const int BAR_WIDTH = 20;

unsigned long lastFrame = 0;
unsigned long lastBlink = 0;
unsigned long lastCount = 0;
unsigned long loops = 0;
unsigned long loopsPerSecond = 0;
bool ledOn = false;

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  Serial.print(F("\033[2J"));   // clear the monitor once
}

void loop() {
  unsigned long now = millis();
  loops++;
  if (now - lastBlink >= 500) {
    lastBlink = now;
    ledOn = !ledOn;
    digitalWrite(PIN_LED, ledOn ? HIGH : LOW);
  }
  if (now - lastCount >= 1000) {
    lastCount = now;
    loopsPerSecond = loops;
    loops = 0;
  }
  if (now - lastFrame >= 200) {
    lastFrame = now;
    drawDashboard(now / 1000);
  }
}

// "\033[" starts a terminal code; color 0 switches back to normal.
void color(byte code) {
  Serial.print(F("\033["));
  Serial.print(code);
  Serial.print('m');
}

void printTwoDigits(unsigned long value) {
  if (value < 10) Serial.print('0');
  Serial.print(value);
}

void drawBar(int raw) {
  int filled = map(raw, 0, 1023, 0, BAR_WIDTH);
  byte code = 32;                 // green
  if (raw > 600) code = 33;       // yellow
  if (raw > 900) code = 35;       // magenta
  Serial.print('[');
  color(code);
  for (int i = 0; i < filled; i++) Serial.print('#');
  color(0);
  for (int i = filled; i < BAR_WIDTH; i++) Serial.print(' ');
  Serial.print(']');
}

void drawDashboard(unsigned long seconds) {
  int raw = analogRead(A0);
  bool pressed = digitalRead(PIN_BUTTON) == LOW;

  Serial.print(F("\033[H"));    // cursor to the top left
  color(1);
  Serial.print(F("UnoSim dashboard"));
  color(0);
  Serial.print(F("          uptime "));
  printTwoDigits(seconds / 60);
  Serial.print(':');
  printTwoDigits(seconds % 60);
  Serial.println();
  Serial.println(F("------------------------------------------"));

  Serial.print(F("A0      "));
  drawBar(raw);
  Serial.print(' ');
  Serial.print(raw * 5.0 / 1023, 2);
  Serial.println(F(" V"));

  Serial.print(F("pin 2   "));
  color(pressed ? 93 : 90);
  Serial.print(pressed ? F("pressed ") : F("released"));
  color(0);
  Serial.println();

  Serial.print(F("LED 13  "));
  color(ledOn ? 93 : 90);
  Serial.print(ledOn ? F("on ") : F("off"));
  color(0);
  Serial.println();

  Serial.print(F("loop()  "));
  color(96);
  Serial.print(loopsPerSecond);
  color(0);
  Serial.println(F(" runs per second\033[K"));
}
