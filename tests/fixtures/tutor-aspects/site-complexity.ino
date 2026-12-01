// Branches of different complexity: a simple one, a complex one with a nested branch, and one in the
// middle. The complex and the middle one follow the simple one, so the code's order does not pick them.
const int SENSOR_PIN = A0;
const int TASTER_PIN = 2;
const int LED_ROT = 9;
const int LED_GELB = 10;
const int LED_GRUEN = 11;
bool alarmAktiv = false;

void meldeBereitschaft(int wert) {
  if (wert > 100) {
    Serial.println("bereit");
  } else {
    Serial.println("warte");
  }
}

void bewerteMesswert(int wert) {
  if (wert > 800 && !alarmAktiv) {
    if (digitalRead(TASTER_PIN) == LOW) {
      alarmAktiv = true;
    }
    digitalWrite(LED_ROT, HIGH);
  } else if (wert > 300 || alarmAktiv) {
    digitalWrite(LED_GELB, HIGH);
  } else {
    digitalWrite(LED_GRUEN, HIGH);
  }
}

void pruefeQuittung(int wert) {
  if (wert < 50 && digitalRead(TASTER_PIN) == LOW) {
    alarmAktiv = false;
  }
}

void setup() {
  Serial.begin(9600);
  pinMode(TASTER_PIN, INPUT_PULLUP);
  pinMode(LED_ROT, OUTPUT);
  pinMode(LED_GELB, OUTPUT);
  pinMode(LED_GRUEN, OUTPUT);
}

void loop() {
  int wert = analogRead(SENSOR_PIN);
  bewerteMesswert(wert);
  meldeBereitschaft(wert);
  pruefeQuittung(wert);
  delay(500);
}
