/*
 * 05 Plotter waves
 *
 * Shows:   the Serial Plotter with several named curves
 * Try it:  1. Press Start.
 *          2. Switch the view button above the Serial Monitor to
 *             "Split view": three curves appear, each with its own color
 *             and name.
 *          3. Move the A0 slider: it sets the height of sine and cosine.
 * Did you know?
 *   The plotter reads lines like "sine:12.3,cosine:-40.0,saw:25.0" and
 *   draws up to eight curves. The same lines work in the plotter of the
 *   Arduino IDE.
 *
 * Next: 06 Terminal dashboard
 */

float angle = 0;

void setup() {
  Serial.begin(115200);
}

void loop() {
  float amplitude = 20 + analogRead(A0) * 80.0 / 1023;
  float saw = angle / TWO_PI * 200 - 100;

  Serial.print("sine:");
  Serial.print(amplitude * sin(angle));
  Serial.print(",cosine:");
  Serial.print(amplitude * cos(angle));
  Serial.print(",saw:");
  Serial.println(saw);

  angle += 0.1;
  if (angle >= TWO_PI) angle -= TWO_PI;
  delay(20);
}
