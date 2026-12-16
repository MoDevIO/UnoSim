/*
 * 16 Mega four ports
 *
 * Board:   Arduino Mega 2560
 * Shows:   the four hardware serial ports of the Mega 2560
 * Try it:  1. Load this example and press "Switch to Arduino Mega 2560"
 *             when UnoSim asks.
 *          2. Press Start. The monitor shows Serial, the port of the USB
 *             cable. Click Serial1, Serial2 and Serial3 at the top of the
 *             monitor: each port sends its own text.
 *          3. Select Serial2 and send a word. Serial2 answers it in
 *             capitals, and Serial reports what arrived.
 * Did you know?
 *   The Mega's ATmega2560 has four hardware serial ports, the Uno's
 *   ATmega328P only one. On a real Mega only Serial reaches the USB
 *   cable; Serial1 to Serial3 sit on pins 18/19, 16/17 and 14/15, and
 *   each would need its own USB adapter. UnoSim shows all four.
 */

unsigned long lastSecond = 0;
unsigned int seconds = 0;

void setup() {
  Serial.begin(115200);
  Serial1.begin(115200);
  Serial2.begin(115200);
  Serial3.begin(115200);
  // Return from readStringUntil() soon, also when a line comes without an ending.
  Serial2.setTimeout(50);

  Serial.println("Serial: the USB port. Click Serial1 to Serial3 above.");
  Serial1.println("Serial1: TX on pin 18, RX on pin 19");
  Serial2.println("Serial2: send me a word, I answer in capitals");
  Serial3.println("Serial3: I count the seconds");
}

void loop() {
  if (Serial2.available() > 0) {
    String word = Serial2.readStringUntil('\n');
    word.trim();
    word.toUpperCase();
    Serial2.println(word);
    Serial.print("Serial2 received: ");
    Serial.println(word);
  }

  if (millis() - lastSecond >= 1000) {
    lastSecond += 1000;
    seconds++;
    Serial3.print("seconds: ");
    Serial3.println(seconds);
  }
}
