/*
 * 10 Timer blink
 *
 * Shows:   hardware timers and interrupt service routines
 * Try it:  Press Start. The LED at pin 13 blinks once a second, yet loop()
 *          is empty.
 * Did you know?
 *   Timer1 counts clock cycles in hardware. In CTC mode it compares its
 *   count with OCR1A and raises an interrupt on every match, here twice a
 *   second. UnoSim emulates the timer registers of the ATmega328P, so code
 *   written from the data sheet runs as on the board.
 *
 * Next: 11 EEPROM boot counter
 */

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);

  noInterrupts();
  TCCR1A = 0;
  TCCR1B = _BV(WGM12) | _BV(CS12);  // CTC mode, 16 MHz / 256 = 62500 counts a second
  TCNT1 = 0;
  OCR1A = 31249;                    // 31250 counts = half a second
  TIMSK1 = _BV(OCIE1A);             // interrupt on a match with OCR1A
  interrupts();

  Serial.println(F("Timer1 blinks the LED. loop() is empty."));
}

ISR(TIMER1_COMPA_vect) {
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
}

void loop() {
  // Nothing to do here: Timer1 does the work.
}
