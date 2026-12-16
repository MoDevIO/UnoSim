/*
 * 01 Blink
 *
 * Shows:   Start, Pause and Stop, and the LED on the board
 * Try it:  1. Press Start: the LED at pin 13 blinks twice a second.
 *          2. Press Pause: the LED stops, and so does the clock (millis()).
 *          3. Press Resume, then Stop.
 * Did you know?
 *   This is no animation. UnoSim compiles the sketch with the real Arduino
 *   compiler and runs the machine code on an emulated ATmega328P in your
 *   browser, clock cycle by clock cycle at 16 MHz.
 *
 * Next: 02 Button
 */

const byte PIN_LED = LED_BUILTIN;   // pin 13 on the Uno

void setup() {
  pinMode(PIN_LED, OUTPUT);
}

void loop() {
  digitalWrite(PIN_LED, HIGH);
  delay(250);
  digitalWrite(PIN_LED, LOW);
  delay(250);
}
