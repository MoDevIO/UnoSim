/*
 * 07 Data types
 *
 * Shows:   that UnoSim computes with the data types of the real Uno
 * Try it:  1. Press Start and read the Serial Monitor.
 *          2. Open File > Settings, choose "Legacy" as the simulation engine
 *             and start again. Legacy runs the sketch as a program on the
 *             server, and the numbers change. Switch back to "Emulation".
 * Did you know?
 *   On the Uno an int has 16 bits, so 32767 + 1 wraps around to -32768.
 *   A double is no more precise than a float there: both have 32 bits and
 *   about 7 correct digits. UnoSim runs the machine code of the Uno, so it
 *   shows the same results as the board.
 *
 * Next: 08 Speed test
 */

void setup() {
  Serial.begin(115200);

  Serial.print(F("sizeof(int)    = "));
  Serial.println(sizeof(int));
  Serial.print(F("sizeof(long)   = "));
  Serial.println(sizeof(long));
  Serial.print(F("sizeof(double) = "));
  Serial.println(sizeof(double));
  Serial.println();

  // volatile: the chip computes these at run time, not the compiler.
  volatile int i = 32767;
  i = i + 1;
  Serial.print(F("int  32767 + 1 = "));
  Serial.println(i);

  volatile byte b = 255;
  b = b + 1;
  Serial.print(F("byte   255 + 1 = "));
  Serial.println(b);

  volatile unsigned long ms = 4294967295UL;   // millis() after 49.7 days
  ms = ms + 1;
  Serial.print(F("unsigned long max + 1 = "));
  Serial.println(ms);

  volatile double third = 1.0;
  third = third / 3;
  Serial.print(F("1.0 / 3 = "));
  Serial.println(third, 10);
}

void loop() {
}
