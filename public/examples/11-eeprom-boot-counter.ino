/*
 * 11 EEPROM boot counter
 *
 * Shows:   the EEPROM, memory that keeps its content without power
 * Try it:  1. Press Start: the sketch counts its starts.
 *          2. Press Stop and Start again, a few times: the number grows.
 *          3. Reload the page and start again: the count begins at 1.
 * Did you know?
 *   UnoSim keeps the EEPROM of each board for as long as the browser tab is
 *   open, even across other sketches. A new EEPROM is filled with 255.
 *   EEPROM.update() writes only when the value changes, because a real
 *   EEPROM cell wears out after about 100000 writes.
 *
 * Next: 12 Stack overflow
 */

#include <EEPROM.h>

const int ADDRESS = 0;

void setup() {
  Serial.begin(115200);

  byte starts = EEPROM.read(ADDRESS);
  if (starts == 255) starts = 0;    // 255: never written
  starts++;
  EEPROM.update(ADDRESS, starts);

  Serial.print(F("This sketch has been started "));
  Serial.print(starts);
  Serial.println(starts == 1 ? F(" time.") : F(" times."));
  Serial.println(F("Press Stop and Start again."));
}

void loop() {
}
