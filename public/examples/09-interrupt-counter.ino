/*
 * 09 Interrupt counter
 *
 * Shows:   external interrupts with attachInterrupt()
 * Try it:  1. Press Start.
 *          2. Click pin 2 on the board a few times, as fast as you can.
 *          3. Every two seconds the sketch reports how many clicks it has
 *             counted, although loop() spends nearly all its time in
 *             delay(2000).
 * Did you know?
 *   Every change at pin 2 interrupts the running code within microseconds
 *   and calls countClick(); then the code goes on where it was. That is
 *   why no click gets lost. Variables shared with an interrupt must be
 *   "volatile", and loop() reads them with interrupts switched off for a
 *   moment, because an int takes two steps to read on the 8-bit chip.
 *
 * Next: 10 Timer blink
 */

const byte PIN_BUTTON = 2;         // pin 2 is interrupt INT0 on the Uno

volatile unsigned int clicks = 0;

void countClick() {
  clicks++;
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_BUTTON), countClick, CHANGE);
  Serial.println(F("Click pin 2 while I sleep..."));
}

void loop() {
  delay(2000);

  noInterrupts();
  unsigned int count = clicks;
  interrupts();

  Serial.print(F("Clicks so far: "));
  Serial.println(count);
}
