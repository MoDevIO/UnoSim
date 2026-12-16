/*
 * 14 Vector star
 *
 * Shows:   a sketch of two files, floating-point math and an animation in
 *          the Serial Monitor
 * Try it:  1. Press Start: a yellow star turns, a moon circles it on a blue
 *             orbit.
 *          2. Open the tab vector.h: the vector math lives there.
 *          3. Set USE_ANSI to false: without terminal codes the frames
 *             scroll away in one color.
 * Did you know?
 *   "\033[H" puts the cursor back to the top left before every frame, so
 *   the picture stays in place. A real terminal such as PuTTY, screen or
 *   minicom at 115200 baud shows the same animation from a real Uno.
 *
 * Next: 15 Meteor dodge
 */

#include "vector.h"

// ------------------------------------------------------------
//  Settings
// ------------------------------------------------------------
const bool USE_ANSI = true;       // false: no colors, frames scroll instead of standing still
const int  W = 50;                // width of the canvas in characters
const int  H = 25;                // height of the canvas in lines
const float CX = W / 2.0;         // center of the picture (column)
const float CY = H / 2.0;         // center of the picture (line)

const int   SPIKES      = 5;      // number of points of the star
const float R_OUTER     = 9.0;    // radius of the points
const float R_INNER     = 3.8;    // radius of the notches
const float R_ORBIT     = 11.0;   // radius of the moon's orbit
const float R_MOON      = 1.4;    // size of the moon

char canvas[H][W + 1];
float angle = 0;                  // current angle in degrees

// ------------------------------------------------------------
//  Drawing helpers
// ------------------------------------------------------------
void clearCanvas()
{
  for (int y = 0; y < H; y++)
  {
    memset(canvas[y], ' ', W);
    canvas[y][W] = '\0';
  }
}

// World coordinates -> character. A character is about twice as high as
// it is wide, so x is stretched by 2 to keep circles round.
void plot(Vector p, char c)
{
  int col = (int)round(CX + p.x * 2.0);
  int row = (int)round(CY - p.y);
  if (col >= 0 && col < W && row >= 0 && row < H)
    canvas[row][col] = c;
}

// The other way round: character position -> world coordinates
Vector world(int col, int row)
{
  Vector p = { (col - CX) / 2.0f, CY - row };
  return p;
}

// Line from a to b: direction d = b - a, then sample a + d * t in small
// steps for t = 0 ... 1.
void line(Vector a, Vector b, char c)
{
  Vector d = sub(b, a);
  int steps = max(1, (int)(len(d) * 3));
  for (int i = 0; i <= steps; i++)
    plot(add(a, mul(d, (float)i / steps)), c);
}

// ------------------------------------------------------------
//  Scene
// ------------------------------------------------------------
void drawScene()
{
  clearCanvas();

  Vector center = { 0, 0 };
  Vector moon   = rot((Vector){ R_ORBIT, 0 }, -2.0 * angle);

  // 1) Orbit and moon: test every cell by its distance
  for (int row = 0; row < H; row++)
  {
    for (int col = 0; col < W; col++)
    {
      Vector p = world(col, row);

      if (len(sub(p, moon)) < R_MOON)
        canvas[row][col] = 'O';
      else if (fabs(len(sub(p, center)) - R_ORBIT) < 0.35)
        canvas[row][col] = '.';
    }
  }

  // 2) Star: corners alternate between outer and inner, all turned by rot()
  const int N = SPIKES * 2;
  Vector corners[N];
  for (int i = 0; i < N; i++)
  {
    float r = (i % 2 == 0) ? R_OUTER : R_INNER;
    corners[i] = add(center, rot((Vector){ 0, r }, angle + i * 360.0 / N));
  }
  for (int i = 0; i < N; i++)
    line(corners[i], corners[(i + 1) % N], '*');

  // 3) Rays from the center to the points, mark the center
  for (int i = 0; i < N; i += 2)
    line(center, corners[i], ':');
  plot(center, '+');
}

// ANSI color number for a character of the canvas; 0: space, no color needed
byte colorOf(char c)
{
  if (c == '*') return 93;                  // star lines: bright yellow
  if (c == ':') return 33;                  // rays: yellow
  if (c == '+') return 97;                  // center: white
  if (c == 'O') return 96;                  // moon: bright cyan
  if (c == '.') return 34;                  // orbit: blue
  return 0;
}

// ESC[<n>m sets color n, ESC[0m restores the normal color.
// F("...") keeps a text in flash memory instead of the scarce RAM.
void setColor(byte n)
{
  Serial.print(F("\033["));
  Serial.print(n);
  Serial.print('m');
}

// Print one line. A color code is sent only when the color changes:
// every byte costs almost 0.1 ms at 115200 baud.
void printLine(const char* text)
{
  byte current = 0;
  for (int x = 0; x < W; x++)
  {
    byte c = USE_ANSI ? colorOf(text[x]) : 0;
    if (c != 0 && c != current)
    {
      setColor(c);
      current = c;
    }
    Serial.print(text[x]);
  }
  if (current != 0)
    setColor(0);
  Serial.println();
}

void printFrame()
{
  if (USE_ANSI)
    Serial.print(F("\033[H"));              // cursor to the top left
  else
    for (int i = 0; i < 8; i++) Serial.println();

  for (int y = 0; y < H; y++)
    printLine(canvas[y]);

  // A little statistics with len(): distance from the moon to the first point
  Vector tip  = rot((Vector){ 0, R_OUTER }, angle);
  Vector moon = rot((Vector){ R_ORBIT, 0 }, -2.0 * angle);
  Serial.print(F("Angle: "));
  if (USE_ANSI) setColor(92);               // numbers bright green
  Serial.print(angle, 1);
  if (USE_ANSI) setColor(0);
  Serial.print(F(" deg   moon to tip: "));
  if (USE_ANSI) setColor(92);
  Serial.print(len(sub(moon, tip)), 2);
  if (USE_ANSI)
  {
    setColor(0);
    Serial.print(F("\033[K"));             // clear the rest of a longer old line
  }
  Serial.println();
}

// ------------------------------------------------------------
void setup()
{
  Serial.begin(115200);
  if (USE_ANSI) Serial.print(F("\033[2J")); // clear the screen once
}

void loop()
{
  drawScene();
  printFrame();

  angle += 6;                               // speed of rotation
  if (angle >= 360) angle -= 360;

  delay(120);
}
