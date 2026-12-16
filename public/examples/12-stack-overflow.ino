/*
 * 12 Stack overflow
 *
 * Shows:   that the Uno has only 2 KB of RAM, and that UnoSim notices when
 *          the stack runs into the global variables
 * Try it:  Press Start. Every call of dive() puts 39 more bytes on the
 *          stack and prints how much RAM is still free. After 46 calls the
 *          stack reaches the global variables. The Serial Monitor shows
 *          "Warning: the stack has grown into the global variables", and
 *          right after that the sketch crashes: garbage appears, and UnoSim
 *          warns that the program counter left the program.
 * Did you know?
 *   Global variables sit at the bottom of the RAM, the stack grows down
 *   from the top. A real Uno gives no warning when they meet: it overwrites
 *   its own variables, prints garbage or restarts. UnoSim crashes the same
 *   way, but tells you why.
 *
 * Next: 13 Traffic light
 */

extern char __bss_end;             // the end of the global variables

int freeRam() {
  char top;                        // a local variable lives on the stack
  return &top - &__bss_end;
}

void dive(int depth) {
  volatile byte ballast[24];       // 24 bytes of the 39 each call needs
  ballast[0] = depth;

  Serial.print(F("depth "));
  Serial.print(depth);
  Serial.print(F(": "));
  Serial.print(freeRam());
  Serial.println(F(" bytes free"));
  delay(100);

  dive(depth + 1);
  Serial.println(ballast[0]);      // never reached; keeps the stack frame
}

void setup() {
  Serial.begin(115200);
  Serial.println(F("Diving into the stack..."));
  dive(1);
}

void loop() {
}
