/*
 * 15 Meteor dodge
 *
 * Shows:   everything at once: a game in the Serial Monitor
 * Try it:  1. Press Start. Steer the ship "A" with the A0 slider and dodge
 *             the falling meteors. Every meteor that passes scores a point,
 *             and the game gets faster.
 *          2. When a meteor hits, the LED at pin 13 lights up. Click pin 2
 *             on the board for a new game.
 *          3. Your best score stays in the EEPROM: Stop and Start keep it.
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
const byte PIN_LED = LED_BUILTIN;

const int W = 21;                  // width of the field
const int H = 14;                  // height of the field
const int MAX_METEORS = 12;

const int ADDRESS_MARK = 10;       // EEPROM: marker byte, then the best score
const int ADDRESS_BEST = 11;
const byte MARK = 0x5A;

struct Meteor {
  int x;
  int y;
  bool active;
};

Meteor meteors[MAX_METEORS];
char field[H][W];
int shipX = W / 2;
unsigned int score = 0;
unsigned int best = 0;
bool running = false;
bool hit = false;
byte lastButton = HIGH;
unsigned long lastTick = 0;
unsigned int tickMs = 200;

void setup() {
  Serial.begin(115200);
  pinMode(PIN_RESTART, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  if (EEPROM.read(ADDRESS_MARK) == MARK) EEPROM.get(ADDRESS_BEST, best);
  newGame();
}

void loop() {
  shipX = map(analogRead(A0), 0, 1023, 0, W - 1);

  byte button = digitalRead(PIN_RESTART);
  if (button != lastButton) {
    lastButton = button;
    newGame();
  }

  if (running && millis() - lastTick >= tickMs) {
    lastTick = millis();
    step();
    draw();
  }
}

void newGame() {
  randomSeed(micros());
  for (int i = 0; i < MAX_METEORS; i++) meteors[i].active = false;
  score = 0;
  tickMs = 200;
  running = true;
  hit = false;
  digitalWrite(PIN_LED, LOW);
  Serial.print(F("\033[2J"));      // clear the monitor
}

// One step of the game: meteors fall, new ones appear, the ship may be hit.
void step() {
  for (int i = 0; i < MAX_METEORS; i++) {
    if (meteors[i].active) {
      meteors[i].y++;
      if (meteors[i].y >= H) {
        meteors[i].active = false;
        score++;
      } else if (meteors[i].y == H - 1 && meteors[i].x == shipX) {
        gameOver();
      }
    }
  }
  if (random(100) < 30 + min(score, 50u)) spawnMeteor();
  tickMs = max(70, 200 - (int)score * 3);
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
  if (score > best) {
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
  if (c == '*') return 93;         // meteor: bright yellow
  if (c == 'A') return 96;         // ship: bright cyan
  if (c == 'X') return 95;         // hit: bright magenta
  return 0;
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
  memset(field, ' ', sizeof(field));
  for (int i = 0; i < MAX_METEORS; i++) {
    if (meteors[i].active) field[meteors[i].y][meteors[i].x] = '*';
  }
  field[H - 1][shipX] = hit ? 'X' : 'A';

  Serial.print(F("\033[H"));       // cursor to the top left
  border();
  for (int y = 0; y < H; y++) {
    color(90);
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
    color(90);
    Serial.println('|');
    color(0);
  }
  border();

  Serial.print(F("Score: "));
  color(92);
  Serial.print(score);
  color(0);
  Serial.print(F("   Best: "));
  color(92);
  Serial.print(best);
  color(0);
  Serial.println(F("\033[K"));
  if (hit) Serial.println(F("Hit! Click pin 2 for a new game.\033[K"));
  else Serial.println(F("Steer with the A0 slider.\033[K"));
}
