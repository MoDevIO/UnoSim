/*
 * VectorStern
 *
 * Lernziel:
 * Mit Vektoren rechnen (addieren, subtrahieren, Länge, Drehung) und eine
 * ASCII-Animation an derselben Stelle neu zeichnen.
 *
 * Beobachtung:
 * Im Seriellen Monitor dreht sich ein gelber Stern, ein Mond umkreist ihn auf
 * einer blauen Bahn. Das Bild bleibt stehen, weil ESC[H den Cursor vor jedem
 * Bild nach oben links setzt; Farbcodes wie ESC[93m färben die Zeichen.
 * Mit USE_ANSI = false scrollen die Bilder stattdessen einfarbig untereinander weg.
 *
 * Benötigt keine zusätzliche Hardware. Auch ein echtes Terminal (PuTTY,
 * screen, minicom ...) mit 115200 Baud zeigt die Animation.
 */

#include <math.h>

// ------------------------------------------------------------
//  Vektoren
// ------------------------------------------------------------
typedef struct vector
{
  float x;
  float y;
} Vector;

Vector sub(Vector v, Vector s)
{
  v.x -= s.x;
  v.y -= s.y;
  return v;
}

Vector add(Vector v, Vector s)
{
  v.x += s.x;
  v.y += s.y;
  return v;
}

Vector mul(Vector v, float f)
{
  v.x *= f;
  v.y *= f;
  return v;
}

float len(Vector v)
{
  return sqrt(pow(v.x, 2) + pow(v.y, 2));
}

// Dreht v um r Grad gegen den Uhrzeigersinn
Vector rot(Vector v, float r)
{
  float rad = 2.0 * PI * r / 360;
  float ss = sin(rad);
  float cc = cos(rad);
  float xx = v.x * cc - v.y * ss;
  float yy = v.x * ss + v.y * cc;
  v.x = xx;
  v.y = yy;
  return v;
}

// ------------------------------------------------------------
//  Einstellungen
// ------------------------------------------------------------
const bool USE_ANSI = true;       // false: ohne Farben, Bilder scrollen statt stehen zu bleiben
const int  W = 50;                // Breite der Zeichenfläche in Zeichen
const int  H = 25;                // Höhe der Zeichenfläche in Zeilen
const float CX = W / 2.0;         // Bildmitte (Spalte)
const float CY = H / 2.0;         // Bildmitte (Zeile)

const int   ZACKEN      = 5;      // Anzahl der Sternzacken
const float R_AUSSEN    = 9.0;    // Radius der Sternspitzen
const float R_INNEN     = 3.8;    // Radius der Sterntäler
const float R_UMLAUF    = 11.0;   // Radius der Mondbahn
const float R_MOND      = 1.4;    // Größe des Mondes

char canvas[H][W + 1];
float winkel = 0;                 // aktueller Drehwinkel in Grad

// ------------------------------------------------------------
//  Zeichenhilfen
// ------------------------------------------------------------
void leeren()
{
  for (int y = 0; y < H; y++)
  {
    memset(canvas[y], ' ', W);
    canvas[y][W] = '\0';
  }
}

// Weltkoordinaten -> Zeichen. Ein Zeichen ist etwa doppelt so hoch
// wie breit, deshalb wird x mit 2 gestreckt, damit Kreise rund bleiben.
void punkt(Vector p, char c)
{
  int col = (int)round(CX + p.x * 2.0);
  int row = (int)round(CY - p.y);
  if (col >= 0 && col < W && row >= 0 && row < H)
    canvas[row][col] = c;
}

// Umkehrung: Zeichenposition -> Weltkoordinaten
Vector welt(int col, int row)
{
  Vector p = { (col - CX) / 2.0f, CY - row };
  return p;
}

// Linie von a nach b: Richtungsvektor d = b - a, dann in kleinen
// Schritten a + d * t für t = 0 ... 1 abtasten.
void linie(Vector a, Vector b, char c)
{
  Vector d = sub(b, a);
  int schritte = max(1, (int)(len(d) * 3));
  for (int i = 0; i <= schritte; i++)
    punkt(add(a, mul(d, (float)i / schritte)), c);
}

// ------------------------------------------------------------
//  Szene
// ------------------------------------------------------------
void zeichneSzene()
{
  leeren();

  Vector mitte = { 0, 0 };
  Vector mond  = rot((Vector){ R_UMLAUF, 0 }, -2.0 * winkel);

  // 1) Umlaufbahn und Mond: jede Zelle über ihren Abstand testen
  for (int row = 0; row < H; row++)
  {
    for (int col = 0; col < W; col++)
    {
      Vector p = welt(col, row);

      if (len(sub(p, mond)) < R_MOND)
        canvas[row][col] = 'O';
      else if (fabs(len(sub(p, mitte)) - R_UMLAUF) < 0.35)
        canvas[row][col] = '.';
    }
  }

  // 2) Stern: Eckpunkte abwechselnd außen/innen, alle per rot() gedreht
  const int N = ZACKEN * 2;
  Vector ecken[N];
  for (int i = 0; i < N; i++)
  {
    float r = (i % 2 == 0) ? R_AUSSEN : R_INNEN;
    ecken[i] = add(mitte, rot((Vector){ 0, r }, winkel + i * 360.0 / N));
  }
  for (int i = 0; i < N; i++)
    linie(ecken[i], ecken[(i + 1) % N], '*');

  // 3) Strahlen von der Mitte zu den Spitzen, Mittelpunkt markieren
  for (int i = 0; i < N; i += 2)
    linie(mitte, ecken[i], ':');
  punkt(mitte, '+');
}

// Farbnummer (ANSI) für ein Zeichen der Zeichenfläche; 0: Leerzeichen, keine Farbe nötig
byte farbe(char c)
{
  switch (c)
  {
    case '*': return 93;                    // Sternlinien: hellgelb
    case ':': return 33;                    // Strahlen: gelb
    case '+': return 97;                    // Mitte: weiß
    case 'O': return 96;                    // Mond: hellcyan
    case '.': return 34;                    // Umlaufbahn: blau
    default:  return 0;
  }
}

// ESC[<n>m setzt die Farbe n, ESC[0m stellt die normale Farbe wieder her.
// F("...") legt einen Text in den Flash-Speicher statt in das knappe RAM.
void setzeFarbe(byte n)
{
  Serial.print(F("\033["));
  Serial.print(n);
  Serial.print('m');
}

// Eine Zeile ausgeben. Ein Farbcode wird nur gesendet, wenn sich die Farbe
// ändert: jedes Byte kostet bei 115200 Baud fast 0,1 ms.
void zeileAusgeben(const char* zeile)
{
  byte aktuell = 0;
  for (int x = 0; x < W; x++)
  {
    byte f = USE_ANSI ? farbe(zeile[x]) : 0;
    if (f != 0 && f != aktuell)
    {
      setzeFarbe(f);
      aktuell = f;
    }
    Serial.print(zeile[x]);
  }
  if (aktuell != 0)
    setzeFarbe(0);
  Serial.println();
}

void ausgeben()
{
  if (USE_ANSI)
    Serial.print(F("\033[H"));              // Cursor nach oben links
  else
    for (int i = 0; i < 8; i++) Serial.println();

  for (int y = 0; y < H; y++)
    zeileAusgeben(canvas[y]);

  // Ein bisschen Statistik mit len(): Abstand Mond <-> erste Sternspitze
  Vector spitze = rot((Vector){ 0, R_AUSSEN }, winkel);
  Vector mond   = rot((Vector){ R_UMLAUF, 0 }, -2.0 * winkel);
  Serial.print(F("Winkel: "));
  if (USE_ANSI) setzeFarbe(92);             // Zahlen hellgrün
  Serial.print(winkel, 1);
  if (USE_ANSI) setzeFarbe(0);
  Serial.print(F(" Grad   Abstand Mond-Spitze: "));
  if (USE_ANSI) setzeFarbe(92);
  Serial.print(len(sub(mond, spitze)), 2);
  if (USE_ANSI)
  {
    setzeFarbe(0);
    Serial.print(F("\033[K"));             // Rest einer längeren alten Zeile löschen
  }
  Serial.println();
}

// ------------------------------------------------------------
void setup()
{
  Serial.begin(115200);
  while (!Serial) {}                        // für Boards mit nativem USB
  if (USE_ANSI) Serial.print(F("\033[2J")); // Bildschirm einmal leeren
}

void loop()
{
  zeichneSzene();
  ausgeben();

  winkel += 6;                              // Drehgeschwindigkeit
  if (winkel >= 360) winkel -= 360;

  delay(120);
}
