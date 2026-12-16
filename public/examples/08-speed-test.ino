/*
 * 08 Speed test
 *
 * Shows:   that time in UnoSim is the time of the chip
 * Try it:  Press Start. The sketch switches pin 8 on and off 1000 times
 *          with digitalWrite() and 1000 times by setting bit 0 of the port
 *          register PORTB directly, and measures both with micros().
 * Did you know?
 *   digitalWrite() takes about 3.4 microseconds because it looks the pin up
 *   in tables first. A direct port write needs two clock cycles of 62.5
 *   nanoseconds; with the loop around it the sketch measures about 0.22
 *   microseconds. UnoSim counts every cycle, so the numbers match a real
 *   Uno. If your computer cannot keep up, the header shows a real-time
 *   factor below 1: the simulation then runs slower than the clock on the
 *   wall, but the measured times stay the same.
 *
 * Next: 09 Interrupt counter
 */

const byte PIN_TEST = 8;           // pin 8 is bit 0 of port B on the Uno
const unsigned int COUNT = 1000;

void setup() {
  Serial.begin(115200);
  pinMode(PIN_TEST, OUTPUT);
}

void loop() {
  unsigned long start = micros();
  for (unsigned int i = 0; i < COUNT; i++) {
    digitalWrite(PIN_TEST, HIGH);
    digitalWrite(PIN_TEST, LOW);
  }
  unsigned long slow = micros() - start;

  start = micros();
  for (unsigned int i = 0; i < COUNT; i++) {
    bitSet(PORTB, 0);              // compiles to one machine instruction
    bitClear(PORTB, 0);
  }
  unsigned long fast = micros() - start;

  printResult(F("digitalWrite()"), slow);
  printResult(F("PORTB         "), fast);
  Serial.print(F("PORTB is "));
  Serial.print((float)slow / fast, 1);
  Serial.println(F(" times faster"));
  Serial.println();
  delay(2000);
}

void printResult(const __FlashStringHelper *name, unsigned long duration) {
  Serial.print(name);
  Serial.print(F(": "));
  Serial.print(2 * COUNT);
  Serial.print(F(" switches in "));
  Serial.print(duration);
  Serial.print(F(" us = "));
  Serial.print((float)duration / (2 * COUNT), 3);
  Serial.println(F(" us each"));
}
