/*
 * 03 Dimmer
 *
 * Shows:   the analog slider at A0 and PWM output on the board
 * Try it:  1. Press Start and move the A0 slider on the board.
 *          2. Pin 9 shows the PWM value from 0 to 255; the monitor shows
 *             both numbers.
 *          3. Change PIN_PWM to 8 and start again. Pin 8 has no PWM: it is
 *             only off or on and switches at 128, just like on a real Uno.
 * Did you know?
 *   I/O Registry > Pin Infos lists what every pin of the board can do, for
 *   example which pins have PWM (3, 5, 6, 9, 10 and 11 on the Uno).
 *   analogRead() has 10 bits (0 to 1023), analogWrite() 8 bits (0 to 255);
 *   map() converts between the two.
 *
 * Next: 04 Serial chat
 */

const byte PIN_PWM = 9;

int lastValue = -1;

void setup() {
  Serial.begin(115200);
  pinMode(PIN_PWM, OUTPUT);
}

void loop() {
  int raw = analogRead(A0);
  int value = map(raw, 0, 1023, 0, 255);
  analogWrite(PIN_PWM, value);

  if (value != lastValue) {
    Serial.print("A0 = ");
    Serial.print(raw);
    Serial.print("  ->  PWM = ");
    Serial.println(value);
    lastValue = value;
  }
  delay(20);
}
