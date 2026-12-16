/*
 * 02 Button
 *
 * Shows:   clicking a pin on the board, and the I/O Registry
 * Try it:  1. Press Start. The Serial Monitor says "released".
 *          2. Click pin 2 on the board: it goes LOW, the LED at pin 13
 *             lights up and the monitor says "pressed". Click it again.
 *          3. Press Pause, click pin 2, press Resume: the sketch notices
 *             the change only now, because a paused chip runs no code.
 *          4. Open the I/O Registry below the editor: it lists pin 2 and
 *             pin 13 and what the sketch does with them.
 * Did you know?
 *   With INPUT_PULLUP the chip connects the pin to 5 V through a resistor
 *   inside, so it reads HIGH until a button pulls it to GND. That is why
 *   "pressed" is LOW.
 *
 * Next: 03 Dimmer
 */

const byte PIN_BUTTON = 2;
const byte PIN_LED = LED_BUILTIN;

bool wasPressed = false;

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  Serial.println("released");
}

void loop() {
  bool pressed = digitalRead(PIN_BUTTON) == LOW;
  digitalWrite(PIN_LED, pressed ? HIGH : LOW);

  // Report only changes, so the monitor stays readable.
  if (pressed != wasPressed) {
    Serial.println(pressed ? "pressed" : "released");
    wasPressed = pressed;
  }
}
