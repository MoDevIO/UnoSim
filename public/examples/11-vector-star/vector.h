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
