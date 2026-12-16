/*
 * 04 Serial chat
 *
 * Shows:   sending text to the sketch through the Serial Monitor
 * Try it:  1. Press Start. Type a number into "Send to Arduino..." and
 *             press Enter.
 *          2. The sketch answers with the number in decimal, binary and
 *             hexadecimal, and with its square.
 *          3. Send 200: its square, 40000, does not fit into an int
 *             (at most 32767 on the Uno), and the answer is nonsense.
 *             A real Uno prints the very same nonsense, because UnoSim
 *             runs the same machine code. 07 Data types shows more.
 * Did you know?
 *   The Uno receives into a buffer of 64 bytes, and so does UnoSim. Text
 *   sent before Serial.begin() is lost, as on the board; UnoSim says so in
 *   the monitor.
 *
 * Next: 05 Plotter waves
 */

void setup() {
  Serial.begin(115200);
  Serial.println("Send me a number!");
}

void loop() {
  if (Serial.available() > 0) {
    int number = Serial.parseInt();
    // Drop what is left of the line, such as the line ending.
    while (Serial.available() > 0) Serial.read();

    int square = number * number;

    Serial.print(number);
    Serial.print(" = 0b");
    Serial.print(number, BIN);
    Serial.print(" = 0x");
    Serial.println(number, HEX);
    Serial.print(number);
    Serial.print(" * ");
    Serial.print(number);
    Serial.print(" = ");
    Serial.println(square);
    Serial.println();
  }
}
