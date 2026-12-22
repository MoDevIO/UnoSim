/*
 * 15 Meteor dodge
 *
 * Shows:   everything at once: a game in the Serial Monitor
 * Try it:  1. Press Start and watch: the autopilot steers the ship "A" and
 *             dodges the falling meteors. Every meteor that passes scores
 *             a point, and the game gets faster.
 *          2. Click pin 3 to take over and steer with the A0 slider. Click
 *             it again to hand the ship back to the autopilot.
 *          3. Make the autopilot more human with the A1 slider: at 0 it never
 *             loses, further up it sees less far, misses chances to fire
 *             and dozes off ("Zzz").
 *          4. Get past 25 meteors without a hit and the ship grows wider and taller,
 *             up to three times. Bigger is harder to steer, but each size is
 *             a shield: a hit only shrinks the ship.
 *          5. Click pin 4 to fire, also while the autopilot steers. A meteor
 *             shot down scores 2 points. The magazine holds 3 rounds and
 *             slowly refills. With 2 or 3 shields each round is a triple shot.
 *          6. A hit lights the LED at pin 13. When it strikes the small "A",
 *             the game is over. Click pin 2 on the board for a new game.
 *          7. Your best score stays in the EEPROM: Stop and Start keep it.
 *             Only games you steer from start to end count for it.
 * Did you know?
 *   A 16 MHz chip with 2 KB of RAM runs this game, and your browser runs
 *   the chip. Without randomSeed() a real Uno and UnoSim drop exactly the
 *   same meteors, because UnoSim computes random() like the board. This
 *   sketch seeds it with micros() at your click, so every game differs.
 *
 * Next: 16 Mega four ports
 */

#include <EEPROM.h>

const byte PIN_RESTART = 2;
const byte PIN_MANUAL = 3;         // HIGH (open): autopilot, LOW: you steer
const byte PIN_FIRE = 4;           // every change fires, like pin 2 restarts
const byte PIN_LED = LED_BUILTIN;

const int W = 21;                  // width of the field
const int H = 14;                  // height of the field
const int MAX_METEORS = 12;

const byte MAX_SHIELDS = 3;        // ship: 1 + 2 * shields wide, 1 + shields high
const byte GROW_EVERY = 25;        // meteors to get past in a row for a shield
const byte MAX_SHOTS = 12;         // in the air at the same time
const byte MAX_AMMO = 3;
const byte RELOAD_STEPS = 15;      // steps until the magazine gains a round
const byte HURT_STEPS = 6;         // how long a lost shield shows

const int ADDRESS_MARK = 10;       // EEPROM: marker byte, then the best score
const int ADDRESS_BEST = 11;
const byte MARK = 0x5A;

struct Meteor {
  int x;
  int y;
  bool active;
};

struct Shot {
  int x;
  int y;
  bool active;
  bool burst;                      // just hit a meteor: show an explosion
};

Meteor meteors[MAX_METEORS];
Shot shots[MAX_SHOTS];
byte ammo = MAX_AMMO;
byte reload = 0;
bool trigger = false;              // you asked for a shot
byte lastFire = HIGH;
char field[H][W];
int shipX = W / 2;                 // middle of the ship
byte shields = 0;
byte dodged = 0;                   // meteors since the last shield or hit
byte hurtSteps = 0;                // > 0: a shield was just lost
unsigned int score = 0;
unsigned int best = 0;
bool running = false;
bool hit = false;
bool autopilot = true;
byte humanity = 0;                 // A1 slider, 0 to 100 percent
unsigned long danger[H];           // autopilot: deadly columns, one bit each
byte dozeSteps = 0;                // steps the autopilot still sleeps
bool assisted = false;             // the autopilot has steered in this game
byte lastButton = HIGH;
unsigned long lastTick = 0;
unsigned int tickMs = 200;

void setup() {
  Serial.begin(115200);
  pinMode(PIN_RESTART, INPUT_PULLUP);
  pinMode(PIN_MANUAL, INPUT_PULLUP);
  pinMode(PIN_FIRE, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  if (EEPROM.read(ADDRESS_MARK) == MARK) EEPROM.get(ADDRESS_BEST, best);
  newGame();
}

void loop() {
  autopilot = digitalRead(PIN_MANUAL) == HIGH;
  if (autopilot) {
    humanity = map(analogRead(A1), 0, 1023, 0, 100);
  } else {
    shipX = map(analogRead(A0), 0, 1023, shields, W - 1 - shields);
    dozeSteps = 0;
  }

  byte button = digitalRead(PIN_RESTART);
  if (button != lastButton) {
    lastButton = button;
    newGame();
  }

  byte fireButton = digitalRead(PIN_FIRE);
  if (fireButton != lastFire) {
    lastFire = fireButton;
    trigger = true;
  }

  if (running && millis() - lastTick >= tickMs) {
    lastTick = millis();
    if (trigger) fire();
    trigger = false;
    if (autopilot) {
      assisted = true;
      steer();
    }
    step();
    draw();
  }
}

void newGame() {
  randomSeed(micros());
  for (int i = 0; i < MAX_METEORS; i++) meteors[i].active = false;
  for (int i = 0; i < MAX_SHOTS; i++) shots[i].active = shots[i].burst = false;
  ammo = MAX_AMMO;
  reload = 0;
  trigger = false;
  score = 0;
  tickMs = 200;
  running = true;
  hit = false;
  assisted = false;
  dozeSteps = 0;
  shields = 0;
  dodged = 0;
  hurtSteps = 0;
  digitalWrite(PIN_LED, LOW);
  Serial.print(F("\033[2J"));      // clear the monitor
}

// The autopilot moves at most one column per step. It rates its own column and
// both neighbors and takes the best one. On a tie it stays, or else moves
// toward the middle. Only one meteor appears per step, so the small ship always
// has a way out. A big ship can get trapped, but then it only loses a shield.
void steer() {
  if (dozesOff()) return;          // asleep: the ship just stays where it is
  if (random(100) >= humanity && targetAhead()) fire();  // humans miss chances
  lookAhead();
  int inward = shipX < W / 2 ? 1 : -1;
  int here = rate(shipX);
  int in = rate(shipX + inward);
  int out = rate(shipX - inward);
  if (in > here && in >= out) shipX += inward;
  else if (out > here) shipX -= inward;
}

// How good is column x? What counts most is how long the ship can survive from
// there, then how long it could simply stay.
int rate(int x) {
  if (x < shields || x >= W - shields) return -1;
  return escapeSteps(x) * 16 + freeSteps(x);
}

// Being human: now and then the autopilot dozes off for 3 to 8 steps. The
// chance per step is 0.6 % for each percent on the slider. A human also sees
// less far, see sight(), and misses chances to fire, see steer().
bool dozesOff() {
  if (humanity == 0) {
    dozeSteps = 0;
  } else if (dozeSteps > 0) {
    dozeSteps--;
  } else if (random(1000) < humanity * 6) {
    dozeSteps = random(3, 9);
  }
  return dozeSteps > 0;
}

// Is a visible meteor above one of the guns, with no shot on its way yet?
bool targetAhead() {
  bool found = false;
  for (int i = 0; i < MAX_METEORS && !found; i++) {
    found = meteors[i].active && !doomed(i) && inSights(i);
  }
  return found;
}

bool inSights(int i) {
  int side = abs(meteors[i].x - shipX);
  bool aimed = side == 0 || (shields >= 2 && side == shields);
  int distance = H - 1 - shields - meteors[i].y;
  return aimed && distance > 0 && distance <= sight();
}

// Will a shot already in the air destroy meteor i? Each shot below it takes out
// one meteor, so there must be more shots than meteors in the way.
bool doomed(int i) {
  int spare = 0;
  for (int k = 0; k < MAX_SHOTS; k++) {
    if (shots[k].active && shots[k].x == meteors[i].x && shots[k].y > meteors[i].y) spare++;
  }
  if (spare == 0) return false;
  for (int k = 0; k < MAX_METEORS; k++) {
    if (meteors[k].active && meteors[k].x == meteors[i].x && meteors[k].y > meteors[i].y) spare--;
  }
  return spare > 0;
}

// How many steps ahead the autopilot sees: the whole field at 0 % human, two
// thirds of it from 1 % on, and only 2 steps at 100 %.
int sight() {
  if (humanity == 0) return H - 1;
  return map(humanity, 1, 100, 9, 2);
}

// Fills danger[n] with the columns where the ship would be hit n steps from
// now. A tall ship meets the same meteor in several rows, first at the top
// where it is narrow, then further down where it is wide. The walls are always
// in there, because the whole ship must fit.
void lookAhead() {
  unsigned long walls = ~(((1UL << (W - 2 * shields)) - 1) << shields);
  for (int steps = 0; steps < H; steps++) danger[steps] = walls;
  for (int i = 0; i < MAX_METEORS; i++) {
    if (meteors[i].active && !doomed(i)) markDanger(i);
  }
}

void markDanger(int i) {
  for (int row = 0; row <= shields; row++) {         // 0: bottom row
    int steps = H - 1 - meteors[i].y - row;
    int reach = shields - row;
    for (int x = meteors[i].x - reach; x <= meteors[i].x + reach; x++) {
      if (steps > 0 && x >= 0 && x < W) danger[steps] |= 1UL << x;
    }
  }
}

// Steps until a ship that stays at column x is hit; H if nothing is in sight.
int freeSteps(int x) {
  int far = sight();
  unsigned long ship = 1UL << x;
  int steps = 1;
  while (steps <= far && !(danger[steps] & ship)) steps++;
  return steps <= far ? steps : H;
}

// Steps until a ship that goes to column x and then dodges as well as it can
// is hit; H if it gets through. Each bit of "reach" is a column the ship can
// be in: every step the bits spread by one, and the meteors knock some out.
int escapeSteps(int x) {
  int far = sight();
  int steps = 1;
  unsigned long reach = (1UL << x) & ~danger[steps];
  while (steps < far && reach != 0) {
    steps++;
    reach |= (reach << 1) | (reach >> 1);
    reach &= ~danger[steps];
  }
  return reach == 0 ? steps : H;
}

// One step of the game: meteors fall, new ones appear, the ship may be hit.
void step() {
  if (hurtSteps > 0) {
    hurtSteps--;
    if (hurtSteps == 0) digitalWrite(PIN_LED, LOW);
  }
  moveShots();
  bool struck = false;
  for (int i = 0; i < MAX_METEORS; i++) {
    if (meteors[i].active) {
      meteors[i].y++;
      if (meteors[i].y >= H) {
        meteors[i].active = false;
        passed(1);
      } else if (touches(i, meteors[i].y, shields)) {
        meteors[i].active = false;
        struck = true;
      }
    }
  }
  checkShots();
  if (struck) takeHit();           // several at once still cost one shield
  else if (dodged >= GROW_EVERY) grow();
  if (random(100) < 30 + min(score, 50u)) spawnMeteor();
  tickMs = max(70, 200 - (int)min(score, 50u) * 3);  // min() prevents an int overflow
}

// Does meteor i, if it were in row y, touch a ship with this many shields? The
// ship is a triangle: widest at the bottom, one column wide at the top.
bool touches(int i, int y, int size) {
  int row = H - 1 - y;             // 0: bottom row
  return row >= 0 && row <= size && abs(meteors[i].x - shipX) <= size - row;
}

// Makes the ship bigger, but waits until no meteor is in the way.
void grow() {
  if (shields == MAX_SHIELDS) return;
  int size = shields + 1;
  int oldX = shipX;
  shipX = constrain(shipX, size, W - 1 - size);      // stay inside the field
  bool blocked = false;
  for (int i = 0; i < MAX_METEORS && !blocked; i++) {
    blocked = meteors[i].active && (touches(i, meteors[i].y, size)
                                    || touches(i, meteors[i].y + 1, size));
  }
  if (blocked) {
    shipX = oldX;
  } else {
    shields = size;
    dodged = 0;
  }
}

// A shield absorbs the hit and is gone; without one the game is over.
void takeHit() {
  dodged = 0;
  if (shields == 0) {
    gameOver();
    return;
  }
  shields--;
  hurtSteps = HURT_STEPS;
  digitalWrite(PIN_LED, HIGH);
}

// A meteor is out of the way: points, and one step closer to a bigger ship.
void passed(byte points) {
  if (score <= 65535u - points) score += points;
  if (dodged < GROW_EVERY) dodged++;
}

// Fires one round: from the tip, and with 2 or 3 shields from both wings too.
void fire() {
  if (ammo == 0) return;
  ammo--;
  launch(shipX, H - 1 - shields);
  if (shields >= 2) {
    launch(shipX - shields, H - 1);
    launch(shipX + shields, H - 1);
  }
}

void launch(int x, int y) {
  bool placed = false;
  for (int k = 0; k < MAX_SHOTS && !placed; k++) {
    if (!shots[k].active) {
      shots[k].x = x;
      shots[k].y = y;
      shots[k].active = true;
      shots[k].burst = false;
      placed = true;
    }
  }
}

// Shots fly two rows per step. They move one row at a time, so that none can
// jump over a meteor.
void moveShots() {
  if (ammo < MAX_AMMO && ++reload >= RELOAD_STEPS) {
    reload = 0;
    ammo++;
  }
  for (int k = 0; k < MAX_SHOTS; k++) shots[k].burst = false;
  for (int row = 0; row < 2; row++) {
    for (int k = 0; k < MAX_SHOTS; k++) {
      if (shots[k].active && --shots[k].y < 0) shots[k].active = false;
    }
    checkShots();
  }
}

// A shot and a meteor in the same place destroy each other.
void checkShots() {
  for (int k = 0; k < MAX_SHOTS; k++) {
    for (int i = 0; i < MAX_METEORS && shots[k].active; i++) {
      if (meteors[i].active && meteors[i].x == shots[k].x && meteors[i].y == shots[k].y) {
        meteors[i].active = false;
        shots[k].active = false;
        shots[k].burst = true;
        passed(2);
      }
    }
  }
}

// Uses the first free slot; when all are falling, no new meteor appears.
void spawnMeteor() {
  bool placed = false;
  for (int i = 0; i < MAX_METEORS && !placed; i++) {
    if (!meteors[i].active) {
      meteors[i].x = random(W);
      meteors[i].y = 0;
      meteors[i].active = true;
      placed = true;
    }
  }
}

void gameOver() {
  running = false;
  hit = true;
  digitalWrite(PIN_LED, HIGH);
  if (!assisted && score > best) {
    best = score;
    EEPROM.put(ADDRESS_BEST, best);
    EEPROM.update(ADDRESS_MARK, MARK);
  }
}

// ------------------------------------------------------------
//  Drawing
// ------------------------------------------------------------
void color(byte code) {
  Serial.print(F("\033["));
  Serial.print(code);
  Serial.print('m');
}

byte colorOf(char c) {
  if (c == ' ') return 0;
  if (c == '*') return 93;         // meteor: bright yellow
  if (c == '|') return 92;         // shot: bright green
  if (c == '#') return 91;         // explosion: bright red
  if (hit || hurtSteps > 0) return 95;  // ship after a hit: bright magenta
  return 96;                       // ship: bright cyan
}

// The biggest ship:    A
//                     /o\       (each smaller one lacks the bottom row)
//                    /=o=\      .
//                   /==o==\     .
void drawShip() {
  for (int line = 0; line <= shields; line++) {      // 0: tip of the ship
    char *middle = &field[H - 1 - shields + line][shipX];
    for (int d = 1; d < line; d++) middle[-d] = middle[d] = '=';
    middle[-line] = '/';
    middle[line] = '\\';
    middle[0] = line == 0 ? 'A' : 'o';
  }
  if (hit) field[H - 1][shipX] = 'X';
}

void border() {
  color(90);
  Serial.print('+');
  for (int x = 0; x < W; x++) Serial.print('-');
  Serial.print('+');
  color(0);
  Serial.println();
}

void draw() {
  fillField();
  Serial.print(F("\033[H"));       // cursor to the top left
  border();
  color(90);
  for (int y = 0; y < H; y++) drawRow(y);
  border();
  drawNumbers();
  drawHint();
}

void fillField() {
  memset(field, ' ', sizeof(field));
  for (int i = 0; i < MAX_METEORS; i++) {
    if (meteors[i].active) field[meteors[i].y][meteors[i].x] = '*';
  }
  for (int k = 0; k < MAX_SHOTS; k++) {
    if (shots[k].active) field[shots[k].y][shots[k].x] = '|';
    if (shots[k].burst) field[shots[k].y][shots[k].x] = '#';
  }
  drawShip();
}

void drawRow(int y) {
  Serial.print('|');
  byte current = 90;
  for (int x = 0; x < W; x++) {
    byte c = colorOf(field[y][x]);
    if (c != 0 && c != current) {
      color(c);
      current = c;
    }
    Serial.print(field[y][x]);
  }
  if (current != 90) color(90);    // only when needed: keeps the game fast
  Serial.println('|');
}

void drawNumbers() {
  Serial.print(F("Score: "));
  number(score);
  Serial.print(F("   Best: "));
  number(best);
  Serial.print(F("   Shields: "));
  number(shields);
  Serial.print(F("   Ammo: "));
  number(ammo);
  Serial.println(F("\033[K"));
}

void number(unsigned int value) {
  color(92);
  Serial.print(value);
  color(0);
}

void drawHint() {
  if (hit) {
    Serial.println(F("Hit! Click pin 2 for a new game.\033[K"));
  } else if (autopilot) {
    Serial.print(F("Autopilot, "));
    Serial.print(humanity);
    if (dozeSteps > 0) Serial.println(F("% human. Zzz...\033[K"));
    else Serial.println(F("% human. Click pin 3 to steer.\033[K"));
  } else {
    Serial.println(F("Steer with the A0 slider.\033[K"));
  }
}
