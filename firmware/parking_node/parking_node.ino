/*
  SMART PARKING SYSTEM - ESP32 DevKit V1, 30 pins (RFID RC522 + MQTT)
  ------------------------------------------------------------------
  Pin map (as in the project documents):
    IR1 entry gate -> GPIO32      Servo 1 entry gate -> GPIO25
    IR2 exit gate  -> GPIO33      Servo 2 exit gate  -> GPIO26
    IR3 slot 1     -> GPIO34      LCD SDA            -> GPIO21
    IR4 slot 2     -> GPIO35      LCD SCL            -> GPIO22
    IR5 slot 3     -> GPIO27
    RC522: SDA/SS -> GPIO5, SCK -> GPIO18, MOSI -> GPIO23, MISO -> GPIO19,
           RST -> GPIO4, 3.3V -> 3V3 (NOT 5V), GND -> GND, IRQ not connected

  Required libraries (Arduino IDE > Library Manager):
    - "ESP32Servo"         (Kevin Harrington / madhephaestus)
    - "LiquidCrystal I2C"  (Frank de Brabander)
    - "MFRC522"            (GithubCommunity / miguelbalboa) - NOT "MFRC522v2"
    - "PubSubClient"       (Nick O'Leary)
    - Wire, SPI, WiFi, Preferences: included in the ESP32 core.
  Board: ESP32 Dev Module. Serial Monitor: 115200 baud.

  Network config: copy config.example.h to config.h and fill in WiFi + broker.
  Set WIFI_SSID = "" to run without a network (LCD + barriers only).

  ASSUMPTIONS: one car per card scan (no tailgating);
               a car that has passed the gate IR does not back out (one IR cannot tell direction);
               the gate IR sits right under / just before the barrier arm;
               the entry and exit gates are close together;
               nobody blocks the sensors on purpose; only the operator uses Serial commands.

  HOW IT WORKS
    - One RFID reader is shared by both gates.
    - The ESP32 keeps a card table: UID -> INSIDE / OUTSIDE the lot (saved in NVS, survives power loss).
    - A scanned card stays valid for CARD_VALID_MS. The gate is chosen by the IRs:
        only IR1 sees a car -> entry | only IR2 -> exit
        both                -> by card state (outside = entry, inside = exit)
        neither             -> wait for a car while the card is still valid
    - Entry: valid card + currently outside + lot not full -> open.
             Card already inside -> deny. Lot full -> deny.
    - Exit : valid card -> open. If the card is marked "outside", still open (do not trap the car)
             but report a "state_mismatch" warning.
    - Unknown card (not in the list) -> denied at both gates.
    - The web sends the list of valid cards over MQTT; it is saved in NVS. ALLOWED_UIDS is only used
      until the first list arrives. A card removed while its car is inside can still exit.
    - A card's state ONLY changes when the car ACTUALLY passes the gate (the gate IR stops seeing it).
    - The lot is FULL when cars inside >= TOTAL_SLOTS.
      Cars inside = cards marked "inside" + cars that entered without a card (manual open / no-RFID mode).
    - Slot IRs are for DISPLAY only (LCD line 2, MQTT); they never affect the gates.
    - A barrier NEVER closes while its gate sensor still sees a car; if a car appears
      while the arm is lowering, the arm is raised again at once.
      The gate IR must be CLOSE to the arm (see ASSUMPTIONS).
    - The two servos never start moving at the same time (less voltage drop on USB power).
    - Losing the network does not affect the barriers: networking runs on its own task (core 0).

  SERIAL MONITOR COMMANDS (line ending "Newline"):
    s = print status | v = open entry gate manually | r = open exit gate manually
    a = the next card scanned (within 15 s) is added to the list (temporary, lost at power off)
    l = list cards and their state | x = set all cards to "outside", cars inside = 0
    h = help

  MQTT CONTRACT (prefix MQTT_TOPIC_PREFIX, default "parking"):
    <prefix>/device/<DEVICE_ID>/status  "online" / "offline" (LWT)        retained
    <prefix>/lot/summary                {capacity, inside, free, full}    retained
    <prefix>/slot/<n>/state             {slot, state: occupied|free}      retained
    <prefix>/access/event               {uid, gate: in|out|unknown,
                                         result: granted|denied,
                                         reason: ok|full|already_inside|
                                                 unknown_card|state_mismatch}
    <prefix>/access/passed              {uid ("" if no card), gate: in|out}
    <prefix>/device/<DEVICE_ID>/barrier/...  remote open/close, see docs/mqtt-topics.md 6.1
    <prefix>/device/<DEVICE_ID>/cards   {cards: [uid, ...]}  (received)   retained
    Every JSON message also carries "device" and "uptime" (seconds since boot). The server records real time.
    While disconnected, events are dropped; retained state is resent after reconnecting.
*/

#include <Arduino.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>
#include <SPI.h>
#include <MFRC522.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <Preferences.h>
#include "config.h"

// ===================== CONFIG (tune after hardware testing) =====================

// Pin level when the IR sensor DETECTS an object. Most LM393 modules: LOW.
const int IR_DETECTED_LEVEL = LOW;

// Servo angles. If a barrier turns the wrong way, swap its CLOSED/OPEN values.
const int SERVO_IN_CLOSED  = 180;
const int SERVO_IN_OPEN    = 90;
const int SERVO_OUT_CLOSED = 180;
const int SERVO_OUT_OPEN   = 90;

// Timing (ms)
const unsigned long GATE_DEBOUNCE_MS       = 80;     // gate IR must be stable this long to count
const unsigned long SLOT_DEBOUNCE_MS       = 2000;   // slot IR: ignore passing cars / hands (display only)
const unsigned long CLOSE_DELAY_MS         = 1500;   // wait this long after the car passed, then close
const unsigned long SERVO_MOVE_MS          = 600;    // time for the servo to finish moving
const unsigned long NO_CAR_CLOSE_MS        = 10000;  // opened but no car passed -> close by itself
const unsigned long FULL_MSG_MS            = 2000;   // how long a temporary LCD message stays

const uint8_t TOTAL_SLOTS = 3;

// ----- RFID -----
const bool USE_RFID = true;                 // false = RFID off, gates open by IR only
const bool RFID_OPTIONAL_IF_MISSING = true; // RC522 not found at boot -> run without cards
const unsigned long CARD_VALID_MS = 10000;  // a scanned card stays valid for 10 s

// ALLOWED CARDS: used only until the web sends its card list (then the list saved in NVS is used).
// Duplicate lines are skipped automatically.
const char *ALLOWED_UIDS[] = {
  "3A AB 26 35",
  "FA 12 ED 9E",
  "A7 3E ED 9E",
};
const uint8_t ALLOWED_COUNT = sizeof(ALLOWED_UIDS) / sizeof(ALLOWED_UIDS[0]);

// ----- MQTT -----
const unsigned long HEARTBEAT_MS   = 30000;  // resend lot/summary periodically
const unsigned long WIFI_RETRY_MS  = 10000;
const unsigned long MQTT_RETRY_MS  = 3000;
const uint8_t       MQTT_QUEUE_LEN = 16;

// ===================== GPIO PINS =====================
const uint8_t PIN_IR_IN    = 32;
const uint8_t PIN_IR_OUT   = 33;
const uint8_t PIN_IR_SLOT1 = 34;
const uint8_t PIN_IR_SLOT2 = 35;
const uint8_t PIN_IR_SLOT3 = 27;
const uint8_t PIN_SERVO_IN  = 25;
const uint8_t PIN_SERVO_OUT = 26;
const int PIN_SDA = 21;
const int PIN_SCL = 22;
const uint8_t PIN_RC522_SS   = 5;
const uint8_t PIN_RC522_SCK  = 18;
const uint8_t PIN_RC522_MOSI = 23;
const uint8_t PIN_RC522_MISO = 19;
const uint8_t PIN_RC522_RST  = 4;

// ===================== DATA TYPES =====================
// (declared before all functions so the Arduino IDE generates correct prototypes)

struct DebouncedInput {
  uint8_t pin;
  unsigned long debounceMs;
  bool stable;          // true = object detected
  bool lastRaw;
  unsigned long lastChange;
};

enum GateState { GATE_CLOSED, GATE_OPENING, GATE_OPEN, GATE_WAIT_CLOSE, GATE_CLOSING };

struct Gate {
  const char *name;
  const char *code;     // "in" / "out" (used in MQTT)
  Servo *servo;
  uint8_t pin;
  int closedAngle;
  int openAngle;
  GateState state;
  unsigned long stateTime;
  bool wantOpen;        // open request waiting for the other servo to finish moving
  bool carPassed;       // a car was seen while the gate was open
  bool counted;         // "car passed" already handled for this opening
  int reqCard;          // card of the pending open request (-1 = no card)
  int openCard;         // card of the current opening     (-1 = no card)
};

const uint8_t MAX_CARDS   = 20;
const uint8_t UID_STR_LEN = 32;

struct CardEntry {
  char uid[UID_STR_LEN];
  bool inside;          // true = inside the lot
  bool extra;           // true = temporary card added with 'a' (not saved to NVS)
  bool allowed;         // false = removed or locked on the web
};

struct SavedCard {
  char uid[UID_STR_LEN];
  uint8_t inside;
  uint8_t allowed;
};

struct CardList {       // card list received from the web
  uint8_t count;
  char uid[MAX_CARDS][UID_STR_LEN];
};

struct OutMsg {
  char topic[96];
  char payload[256];
  bool retained;
};

struct BarrierCommand {
  char id[37];
  char gate[4];
  char action[6];
};

// ===================== DEBOUNCED SENSORS =====================
DebouncedInput irIn    = {PIN_IR_IN,    GATE_DEBOUNCE_MS, false, false, 0};
DebouncedInput irOut   = {PIN_IR_OUT,   GATE_DEBOUNCE_MS, false, false, 0};
DebouncedInput irSlot[TOTAL_SLOTS] = {
  {PIN_IR_SLOT1, SLOT_DEBOUNCE_MS, false, false, 0},
  {PIN_IR_SLOT2, SLOT_DEBOUNCE_MS, false, false, 0},
  {PIN_IR_SLOT3, SLOT_DEBOUNCE_MS, false, false, 0},
};

bool readRaw(uint8_t pin) {
  return digitalRead(pin) == IR_DETECTED_LEVEL;
}

void initInput(DebouncedInput &in) {
  pinMode(in.pin, INPUT);  // GPIO34/35 have no internal pull-up; the IR module has its own
  in.lastRaw = readRaw(in.pin);
  in.stable = in.lastRaw;
  in.lastChange = millis();
}

// Returns true if the stable state just changed
bool updateInput(DebouncedInput &in) {
  bool raw = readRaw(in.pin);
  unsigned long now = millis();
  if (raw != in.lastRaw) {
    in.lastRaw = raw;
    in.lastChange = now;
  }
  if (raw != in.stable && (now - in.lastChange) >= in.debounceMs) {
    in.stable = raw;
    return true;
  }
  return false;
}

// ===================== SERVOS / GATES =====================
Servo servoIn;
Servo servoOut;
Gate gateIn  = {"CONG VAO", "in",  &servoIn,  PIN_SERVO_IN,  SERVO_IN_CLOSED,  SERVO_IN_OPEN,
                GATE_CLOSED, 0, false, false, false, -1, -1};
Gate gateOut = {"CONG RA",  "out", &servoOut, PIN_SERVO_OUT, SERVO_OUT_CLOSED, SERVO_OUT_OPEN,
                GATE_CLOSED, 0, false, false, false, -1, -1};

unsigned long servoBusyUntil = 0;   // never start both servos at the same time

bool servoFree() {
  return (long)(millis() - servoBusyUntil) >= 0;
}

void moveServo(Gate &g, int angle) {
  g.servo->write(angle);
  servoBusyUntil = millis() + SERVO_MOVE_MS;
}

void publishBarrierState(Gate &g);
void setGateState(Gate &g, GateState s) {
  if (g.state == s) return;
  g.state = s;
  g.stateTime = millis();
  publishBarrierState(g);
}

// cardIdx: index of the granted card (-1 = manual open / no card)
void requestOpen(Gate &g, int cardIdx) {
  if (g.state == GATE_OPEN || g.state == GATE_OPENING) return;
  g.wantOpen = true;
  g.reqCard = cardIdx;
}

// Gate is closed, idle, and a car is waiting at it
bool carWaitingAt(const Gate &g, const DebouncedInput &sensor) {
  return sensor.stable && g.state == GATE_CLOSED && !g.wantOpen;
}

// ===================== LCD =====================
LiquidCrystal_I2C *lcd = nullptr;
uint8_t lcdAddr = 0;
String lcdLine[2] = {"", ""};
String tempMsg = "";
unsigned long tempMsgUntil = 0;
bool lcdDirty = true;

bool i2cProbe(uint8_t addr) {
  Wire.beginTransmission(addr);
  return Wire.endTransmission() == 0;
}

uint8_t findLcd() {
  if (i2cProbe(0x27)) return 0x27;
  if (i2cProbe(0x3F)) return 0x3F;
  for (uint8_t a = 0x20; a <= 0x3F; a++) {
    if (i2cProbe(a)) return a;
  }
  return 0;
}

// Write one line, only when its text changes (avoids flicker, no lcd.clear())
void lcdWriteLine(uint8_t row, String text) {
  while (text.length() < 16) text += ' ';
  if (text.length() > 16) text = text.substring(0, 16);
  if (text == lcdLine[row]) return;
  lcdLine[row] = text;
  if (lcd != nullptr) {
    lcd->setCursor(0, row);
    lcd->print(text);
  }
}

void showTempMessage(const String &msg) {
  tempMsg = msg;
  tempMsgUntil = millis() + FULL_MSG_MS;
  lcdDirty = true;
}

bool tempMsgExpired() {
  return (long)(millis() - tempMsgUntil) >= 0;
}

// ===================== CARD TABLE AND CARS INSIDE =====================
CardEntry cards[MAX_CARDS];
uint8_t cardCount = 0;
bool cardsSynced = false; // true = the list from the web replaces ALLOWED_UIDS
uint8_t anonInside = 0;   // cars that entered without a card (manual 'v' / no-RFID mode)

int findCard(const String &uid) {
  for (uint8_t i = 0; i < cardCount; i++) {
    if (uid.equalsIgnoreCase(cards[i].uid)) return i;
  }
  return -1;
}

// Add a card to the table. Returns its index (existing card -> its old index), -1 if the table is full.
int addCard(const char *uidText, bool extra) {
  String u(uidText);
  u.trim();
  u.toUpperCase();
  if (u.length() == 0) return -1;
  int idx = findCard(u);
  if (idx >= 0) return idx;
  if (cardCount >= MAX_CARDS) return -1;
  CardEntry &c = cards[cardCount];
  strncpy(c.uid, u.c_str(), UID_STR_LEN - 1);
  c.uid[UID_STR_LEN - 1] = '\0';
  c.inside = false;
  c.extra = extra;
  c.allowed = true;
  return cardCount++;
}

// A removed card stays usable until its car has left, so the car is not trapped.
bool cardUsable(int idx) {
  return idx >= 0 && (cards[idx].allowed || cards[idx].inside);
}

uint8_t cardsInsideCount() {
  uint8_t n = 0;
  for (uint8_t i = 0; i < cardCount; i++) {
    if (cards[i].inside) n++;
  }
  return n;
}

// Cars currently inside (used to decide "full")
uint8_t insideCount() {
  return cardsInsideCount() + anonInside;
}

// How many more cars can enter
int freeForEntry() {
  int f = (int)TOTAL_SLOTS - (int)insideCount();
  return f < 0 ? 0 : f;
}

// The ONLY rule for "the lot is full"
bool isLotFull() {
  return insideCount() >= TOTAL_SLOTS;
}

// ===================== SAVED STATE (NVS) =====================
Preferences prefs;
const char *NVS_NAMESPACE = "parking";

// Saves the card list with its state (not temporary cards) and the no-card count.
void saveState() {
  SavedCard buf[MAX_CARDS];
  uint8_t n = 0;
  for (uint8_t i = 0; i < cardCount; i++) {
    if (cards[i].extra || !cardUsable(i)) continue;
    memset(&buf[n], 0, sizeof(SavedCard));
    strncpy(buf[n].uid, cards[i].uid, UID_STR_LEN - 1);
    buf[n].inside = cards[i].inside ? 1 : 0;
    buf[n].allowed = cards[i].allowed ? 1 : 0;
    n++;
  }
  if (!prefs.begin(NVS_NAMESPACE, false)) {
    Serial.println("NVS: khong mo duoc, trang thai khong duoc luu");
    return;
  }
  prefs.putUChar("n", n);
  if (n > 0) prefs.putBytes("cards", buf, n * sizeof(SavedCard));
  prefs.putUChar("anon", anonInside);
  prefs.putBool("synced", cardsSynced);
  prefs.end();
}

void loadState() {
  if (!prefs.begin(NVS_NAMESPACE, true)) {
    Serial.println("NVS: chua co du lieu cu (lan chay dau)");
    return;
  }
  uint8_t n = prefs.getUChar("n", 0);
  if (n > MAX_CARDS) n = MAX_CARDS;
  SavedCard buf[MAX_CARDS];
  size_t want = n * sizeof(SavedCard);
  size_t got = (n > 0) ? prefs.getBytes("cards", buf, want) : 0;
  if (got == want) {
    cardsSynced = prefs.getBool("synced", false);
    if (cardsSynced) {
      for (uint8_t i = 0; i < cardCount; i++) cards[i].allowed = false;   // ignore ALLOWED_UIDS
    }
    for (uint8_t i = 0; i < n; i++) {
      buf[i].uid[UID_STR_LEN - 1] = '\0';
      int idx = cardsSynced ? addCard(buf[i].uid, false) : findCard(String(buf[i].uid));
      if (idx < 0) continue;
      cards[idx].inside = buf[i].inside != 0;
      if (cardsSynced) cards[idx].allowed = buf[i].allowed != 0;
    }
  }
  anonInside = prefs.getUChar("anon", 0);
  prefs.end();
  Serial.print("NVS: da nap trang thai, xe trong bai = ");
  Serial.println(insideCount());
}

// ===================== CARD LIST FROM THE WEB =====================
bool inCardList(const CardList &list, const char *uid) {
  for (uint8_t i = 0; i < list.count; i++) {
    if (strcasecmp(list.uid[i], uid) == 0) return true;
  }
  return false;
}

// Cards are never deleted from the table here (gates keep indexes into it), only marked not allowed.
void applyCardList(const CardList &list) {
  bool changed = !cardsSynced;
  cardsSynced = true;
  for (uint8_t i = 0; i < cardCount; i++) {
    bool listed = inCardList(list, cards[i].uid);
    if (cards[i].extra && !listed) continue;   // keep temporary cards added with 'a'
    if (cards[i].allowed != listed || cards[i].extra) changed = true;
    cards[i].allowed = listed;
    cards[i].extra = false;
  }
  for (uint8_t i = 0; i < list.count; i++) {
    if (findCard(String(list.uid[i])) >= 0) continue;
    if (addCard(list.uid[i], false) >= 0) changed = true;
    else Serial.println("[THE] bang the day, bo bot the");
  }
  if (changed) saveState();                    // write flash only when something changed
  Serial.print("[THE] nhan danh sach tu web, so the hop le: ");
  Serial.println(list.count);
}

// ===================== MQTT (sent through a queue, network task on core 0) =====================
bool netEnabled = false;
volatile bool netMqttOk = false;
volatile bool netNeedFullState = false;
QueueHandle_t mqttQueue = nullptr;
QueueHandle_t barrierCommandQueue = nullptr;
QueueHandle_t cardListQueue = nullptr;   // length 1: only the newest list matters
WiFiClient netClient;
PubSubClient mqtt(netClient);
char topicStatus[96];

// The main loop only puts messages in the queue; only the network task calls mqtt (PubSubClient is not thread-safe).
void enqueue(const char *suffix, const char *payload, bool retained) {
  if (!netEnabled || !netMqttOk || mqttQueue == nullptr) return;
  OutMsg m;
  snprintf(m.topic, sizeof(m.topic), "%s/%s", MQTT_TOPIC_PREFIX, suffix);
  strncpy(m.payload, payload, sizeof(m.payload) - 1);
  m.payload[sizeof(m.payload) - 1] = '\0';
  m.retained = retained;
  if (xQueueSend(mqttQueue, &m, 0) != pdTRUE) {
    Serial.println("[MQTT] hang doi day, bo 1 tin");
  }
}

const char *barrierStateName(GateState state) {
  switch (state) {
    case GATE_CLOSED: return "closed";
    case GATE_OPENING: return "opening";
    case GATE_OPEN: return "open";
    case GATE_WAIT_CLOSE: return "wait_close";
    case GATE_CLOSING: return "closing";
  }
  return "closed";
}

void publishBarrierState(Gate &g) {
  char suffix[64], payload[180];
  snprintf(suffix, sizeof(suffix), "device/%s/barrier/%s/state", DEVICE_ID, g.code);
  snprintf(payload, sizeof(payload),
           "{\"gate\":\"%s\",\"state\":\"%s\",\"device\":\"%s\",\"uptime\":%lu}",
           g.code, barrierStateName(g.state), DEVICE_ID, millis() / 1000);
  enqueue(suffix, payload, true);
}

void publishBarrierAck(const BarrierCommand &cmd, bool accepted, const char *reason) {
  char suffix[64], payload[240];
  snprintf(suffix, sizeof(suffix), "device/%s/barrier/ack", DEVICE_ID);
  snprintf(payload, sizeof(payload),
           "{\"id\":\"%s\",\"gate\":\"%s\",\"action\":\"%s\",\"status\":\"%s\",\"reason\":\"%s\",\"device\":\"%s\",\"uptime\":%lu}",
           cmd.id, cmd.gate, cmd.action, accepted ? "accepted" : "rejected", reason, DEVICE_ID, millis() / 1000);
  enqueue(suffix, payload, false);
}

// The MQTT callback runs on core 0: pass commands to the gate loop on core 1.
bool extractCommandField(const String &json, const char *key, char *out, size_t capacity) {
  String marker = String("\"") + key + "\"";
  int start = json.indexOf(marker);
  if (start < 0) return false;
  start = json.indexOf(':', start + marker.length());
  if (start < 0) return false;
  start = json.indexOf('\"', start + 1);
  if (start < 0) return false;
  int end = json.indexOf('\"', start + 1);
  if (end < 0 || end - start - 1 >= (int)capacity) return false;
  json.substring(start + 1, end).toCharArray(out, capacity);
  return true;
}

// Payload: {"cards":["3A AB 26 35", ...]}. Returns false if malformed (the old list is kept).
bool parseCardList(const String &json, CardList &list) {
  list.count = 0;
  int pos = json.indexOf('[');
  int end = json.indexOf(']', pos + 1);
  if (!json.startsWith("{\"cards\":") || pos < 0 || end < 0) return false;
  while (list.count < MAX_CARDS) {
    int from = json.indexOf('"', pos + 1);
    if (from < 0 || from > end) break;
    int to = json.indexOf('"', from + 1);
    if (to < 0 || to > end || to - from - 1 >= UID_STR_LEN) return false;
    json.substring(from + 1, to).toCharArray(list.uid[list.count++], UID_STR_LEN);
    pos = to;
  }
  return true;
}

void onMqttMessage(char *topic, byte *payload, unsigned int length) {
  char expected[96];
  snprintf(expected, sizeof(expected), "%s/device/%s/cards", MQTT_TOPIC_PREFIX, DEVICE_ID);
  if (strcmp(topic, expected) == 0) {
    static CardList list;   // static: too big for the task stack
    if (cardListQueue != nullptr && parseCardList(String((const char *)payload, length), list)) {
      xQueueOverwrite(cardListQueue, &list);
    } else {
      Serial.println("[THE] danh sach tu web sai dinh dang, bo qua");
    }
    return;
  }
  snprintf(expected, sizeof(expected), "%s/device/%s/barrier/command", MQTT_TOPIC_PREFIX, DEVICE_ID);
  if (strcmp(topic, expected) != 0 || length > 180 || barrierCommandQueue == nullptr) return;
  String json;
  json.reserve(length + 1);
  for (unsigned int i = 0; i < length; i++) json += (char)payload[i];
  BarrierCommand cmd = {};
  if (!extractCommandField(json, "id", cmd.id, sizeof(cmd.id)) || strlen(cmd.id) != 36 ||
      !extractCommandField(json, "gate", cmd.gate, sizeof(cmd.gate)) ||
      !extractCommandField(json, "action", cmd.action, sizeof(cmd.action))) return;
  if ((strcmp(cmd.gate, "in") != 0 && strcmp(cmd.gate, "out") != 0) ||
      (strcmp(cmd.action, "open") != 0 && strcmp(cmd.action, "close") != 0)) return;
  if (xQueueSend(barrierCommandQueue, &cmd, 0) != pdTRUE) {
    Serial.println("[MQTT] hang doi lenh barie day");
  }
}

void processBarrierCommands() {
  if (barrierCommandQueue == nullptr) return;
  BarrierCommand cmd;
  while (xQueueReceive(barrierCommandQueue, &cmd, 0) == pdTRUE) {
    Gate &gate = strcmp(cmd.gate, "in") == 0 ? gateIn : gateOut;
    DebouncedInput &sensor = strcmp(cmd.gate, "in") == 0 ? irIn : irOut;
    bool opening = strcmp(cmd.action, "open") == 0;
    if (opening) {
      if (gate.state != GATE_CLOSED || gate.wantOpen) publishBarrierAck(cmd, false, "busy");
      else if (&gate == &gateIn && isLotFull()) publishBarrierAck(cmd, false, "full");
      else { requestOpen(gate, -1); publishBarrierAck(cmd, true, "queued"); }
    } else {
      if (sensor.stable || readRaw(sensor.pin)) publishBarrierAck(cmd, false, "obstacle");
      else if (gate.state != GATE_OPEN && gate.state != GATE_WAIT_CLOSE) publishBarrierAck(cmd, false, "busy");
      else { gate.carPassed = false; setGateState(gate, GATE_WAIT_CLOSE); gate.stateTime = millis() - CLOSE_DELAY_MS; publishBarrierAck(cmd, true, "queued"); }
    }
  }
}

void publishSummary() {
  char p[200];
  snprintf(p, sizeof(p),
           "{\"capacity\":%u,\"inside\":%u,\"free\":%d,\"full\":%s,\"device\":\"%s\",\"uptime\":%lu}",
           (unsigned)TOTAL_SLOTS, (unsigned)insideCount(), freeForEntry(),
           isLotFull() ? "true" : "false", DEVICE_ID, millis() / 1000);
  enqueue("lot/summary", p, true);
}

void publishSlot(uint8_t i) {
  char t[32], p[160];
  snprintf(t, sizeof(t), "slot/%u/state", (unsigned)(i + 1));
  snprintf(p, sizeof(p),
           "{\"slot\":%u,\"state\":\"%s\",\"device\":\"%s\",\"uptime\":%lu}",
           (unsigned)(i + 1), irSlot[i].stable ? "occupied" : "free", DEVICE_ID, millis() / 1000);
  enqueue(t, p, true);
}

void publishAccess(const char *uid, const char *gate, bool granted, const char *reason) {
  char p[220];
  snprintf(p, sizeof(p),
           "{\"uid\":\"%s\",\"gate\":\"%s\",\"result\":\"%s\",\"reason\":\"%s\",\"device\":\"%s\",\"uptime\":%lu}",
           uid, gate, granted ? "granted" : "denied", reason, DEVICE_ID, millis() / 1000);
  enqueue("access/event", p, false);
}

void publishPassed(const char *uid, const char *gate) {
  char p[180];
  snprintf(p, sizeof(p),
           "{\"uid\":\"%s\",\"gate\":\"%s\",\"device\":\"%s\",\"uptime\":%lu}",
           uid, gate, DEVICE_ID, millis() / 1000);
  enqueue("access/passed", p, false);
}

// Resend all retained state (after every reconnect)
void publishFullState() {
  publishSummary();
  for (uint8_t i = 0; i < TOTAL_SLOTS; i++) publishSlot(i);
  publishBarrierState(gateIn);
  publishBarrierState(gateOut);
}

void drainQueue() {
  OutMsg m;
  while (xQueueReceive(mqttQueue, &m, 0) == pdTRUE) { }
}

void networkTask(void *param) {
  unsigned long lastWifiTry = millis();
  unsigned long lastMqttTry = 0;
  bool wifiWasOk = false;
  OutMsg m;

  for (;;) {
    unsigned long now = millis();

    if (WiFi.status() != WL_CONNECTED) {
      netMqttOk = false;
      if (wifiWasOk) {
        Serial.println("[WiFi] mat ket noi");
        wifiWasOk = false;
      }
      drainQueue();   // events while offline are dropped; state is resent after reconnecting
      if (now - lastWifiTry >= WIFI_RETRY_MS) {
        lastWifiTry = now;
        Serial.println("[WiFi] dang thu ket noi lai...");
        WiFi.disconnect();
        WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
      }
      vTaskDelay(pdMS_TO_TICKS(200));
      continue;
    }
    if (!wifiWasOk) {
      wifiWasOk = true;
      Serial.print("[WiFi] OK, IP = ");
      Serial.println(WiFi.localIP());
    }

    if (!mqtt.connected()) {
      netMqttOk = false;
      drainQueue();
      if (now - lastMqttTry >= MQTT_RETRY_MS) {
        lastMqttTry = now;
        Serial.print("[MQTT] ket noi ");
        Serial.print(MQTT_BROKER);
        Serial.print(" ... ");
        // LWT: power or network lost -> the broker publishes "offline" (retained)
        bool ok;
        if (strlen(MQTT_USER) > 0) {
          ok = mqtt.connect(DEVICE_ID, MQTT_USER, MQTT_PASSWORD, topicStatus, 1, true, "offline");
        } else {
          ok = mqtt.connect(DEVICE_ID, topicStatus, 1, true, "offline");
        }
        if (ok) {
          Serial.println("OK");
          mqtt.publish(topicStatus, "online", true);
          char commandTopic[96];
          snprintf(commandTopic, sizeof(commandTopic), "%s/device/%s/barrier/command", MQTT_TOPIC_PREFIX, DEVICE_ID);
          mqtt.subscribe(commandTopic, 1);
          snprintf(commandTopic, sizeof(commandTopic), "%s/device/%s/cards", MQTT_TOPIC_PREFIX, DEVICE_ID);
          mqtt.subscribe(commandTopic, 1);
          netMqttOk = true;
          netNeedFullState = true;   // the main loop will resend the full state
        } else {
          Serial.print("THAT BAI, rc=");
          Serial.println(mqtt.state());
        }
      }
      vTaskDelay(pdMS_TO_TICKS(100));
      continue;
    }

    mqtt.loop();
    while (xQueueReceive(mqttQueue, &m, 0) == pdTRUE) {
      mqtt.publish(m.topic, m.payload, m.retained);
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

void initNetwork() {
  netEnabled = strlen(WIFI_SSID) > 0;
  if (!netEnabled) {
    Serial.println("MQTT: TAT (WIFI_SSID rong) - chay cuc bo");
    return;
  }
  snprintf(topicStatus, sizeof(topicStatus), "%s/device/%s/status", MQTT_TOPIC_PREFIX, DEVICE_ID);
  mqttQueue = xQueueCreate(MQTT_QUEUE_LEN, sizeof(OutMsg));
  barrierCommandQueue = xQueueCreate(8, sizeof(BarrierCommand));
  cardListQueue = xQueueCreate(1, sizeof(CardList));
  if (mqttQueue == nullptr) {
    Serial.println("MQTT: khong tao duoc hang doi -> tat mang");
    netEnabled = false;
    return;
  }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setKeepAlive(15);
  // Must stay below the 5 s task watchdog: connect() busy-waits this long if the broker accepts but never answers.
  mqtt.setSocketTimeout(2);
  mqtt.setBufferSize(1024);   // room for a list of 20 cards
  xTaskCreatePinnedToCore(networkTask, "net", 8192, nullptr, 1, nullptr, 0);
  Serial.print("MQTT: bat, topic goc = ");
  Serial.println(MQTT_TOPIC_PREFIX);
}

// ===================== LCD CONTENT =====================
void refreshLcd() {
  if (!lcdDirty && tempMsgExpired() && tempMsg.length() == 0) return;

  String line0;
  if (tempMsg.length() > 0 && !tempMsgExpired()) {
    line0 = tempMsg;
  } else {
    tempMsg = "";
    if (isLotFull()) {
      line0 = "BAI XE DA DAY!";
    } else {
      line0 = "CHO TRONG: " + String(freeForEntry()) + "/" + String(TOTAL_SLOTS);
    }
  }

  // Line 2: each slot's state from its IR (display only)
  String line1 = "";
  for (uint8_t i = 0; i < TOTAL_SLOTS; i++) {
    line1 += "S" + String(i + 1) + ":" + (irSlot[i].stable ? "X" : "O");
    if (i < TOTAL_SLOTS - 1) line1 += " ";
  }

  lcdWriteLine(0, line0);
  lcdWriteLine(1, line1);
  lcdDirty = false;
}

// ===================== CAR PASSED A GATE =====================
// Called EXACTLY once per opening, when the car has passed (the IR saw it, then stopped seeing it).
void onCarPassed(Gate &g, bool isEntry) {
  int idx = g.openCard;
  const char *uid = (idx >= 0) ? cards[idx].uid : "";

  if (isEntry) {
    if (idx >= 0) cards[idx].inside = true;
    else if (anonInside < 255) anonInside++;
  } else {
    // Card marked "inside" -> mark it "outside". If the card was marked "outside" (state mismatch),
    // this car was counted as a "no card" car -> subtract it from that count.
    if (idx >= 0 && cards[idx].inside) cards[idx].inside = false;
    else if (anonInside > 0) anonInside--;
  }

  Serial.print(g.name);
  Serial.print(": XE DA DI QUA (");
  Serial.print(idx >= 0 ? uid : "khong the");
  Serial.print(") -> xe trong bai: ");
  Serial.print(insideCount());
  Serial.print("/");
  Serial.println(TOTAL_SLOTS);

  saveState();
  publishPassed(uid, g.code);
  publishSummary();
  lcdDirty = true;
}

// ===================== GATE STATE MACHINE =====================
void runGate(Gate &g, DebouncedInput &sensor, bool isEntry) {
  unsigned long now = millis();

  switch (g.state) {
    case GATE_CLOSED:
      if (g.wantOpen && servoFree()) {
        g.wantOpen = false;
        // The car is usually already in front of the IR when the gate opens.
        g.carPassed = sensor.stable;
        g.counted = false;
        g.openCard = g.reqCard;
        g.reqCard = -1;
        moveServo(g, g.openAngle);
        setGateState(g, GATE_OPENING);
        Serial.print(g.name);
        Serial.println(": MO");
        if (isEntry) showTempMessage("MOI XE VAO");
        else showTempMessage("TAM BIET!");
      }
      break;

    case GATE_OPENING:
      // A car that leaves the IR while the arm is still rising must be counted too.
      if (sensor.stable) g.carPassed = true;
      if (now - g.stateTime >= SERVO_MOVE_MS) setGateState(g, GATE_OPEN);
      break;

    case GATE_OPEN:
      if (sensor.stable) g.carPassed = true;
      // Car has passed (the sensor saw it, then stopped seeing it) -> update state, wait to close
      if (g.carPassed && !sensor.stable) {
        if (!g.counted) {
          g.counted = true;
          onCarPassed(g, isEntry);
        }
        setGateState(g, GATE_WAIT_CLOSE);
      }
      // Opened but no car passed -> close by itself, card state unchanged
      if (!g.carPassed && !sensor.stable && now - g.stateTime >= NO_CAR_CLOSE_MS) {
        setGateState(g, GATE_WAIT_CLOSE);
      }
      break;

    case GATE_WAIT_CLOSE:
      if (sensor.stable) {
        // A car came back / another car -> keep the gate open (not counted again, see ASSUMPTIONS)
        setGateState(g, GATE_OPEN);
        g.carPassed = true;
      } else if (now - g.stateTime >= CLOSE_DELAY_MS && servoFree()) {
        moveServo(g, g.closedAngle);
        setGateState(g, GATE_CLOSING);
        Serial.print(g.name);
        Serial.println(": DONG");
      }
      break;

    case GATE_CLOSING:
      if (sensor.stable) {
        // A car appeared while the arm is lowering -> raise it again at once for safety (not counted again).
        // Ignores servoFree(): safety matters more than keeping the two servos from moving together.
        moveServo(g, g.openAngle);
        setGateState(g, GATE_OPENING);
        Serial.print(g.name);
        Serial.println(": CO XE KHI DANG DONG -> MO LAI");
      } else if (now - g.stateTime >= SERVO_MOVE_MS) {
        setGateState(g, GATE_CLOSED);
      }
      break;
  }
}

// ===================== RFID =====================
MFRC522 rfid(PIN_RC522_SS, PIN_RC522_RST);
bool rfidOk = false;
uint8_t rfidVersion = 0;
unsigned long lastRfidPoll = 0;
bool addNextCard = false;
unsigned long addNextCardUntil = 0;
const unsigned long ADD_CARD_TIMEOUT_MS = 15000;   // the 'a' command cancels itself if no card is scanned

int pendingCard = -1;              // valid card just scanned, waiting for a car at a gate (-1 = none)
unsigned long pendingUntil = 0;

String uidToString(const MFRC522::Uid &uid) {
  String out = "";
  for (byte i = 0; i < uid.size; i++) {
    if (uid.uidByte[i] < 0x10) out += "0";
    out += String(uid.uidByte[i], HEX);
    if (i < uid.size - 1) out += " ";
  }
  out.toUpperCase();
  return out;
}

bool cardsRequired() {
  if (!USE_RFID) return false;
  if (!rfidOk && RFID_OPTIONAL_IF_MISSING) return false;
  return true;
}

void initRfid() {
  if (!USE_RFID) {
    Serial.println("RFID: DA TAT (USE_RFID = false)");
    return;
  }
  SPI.begin(PIN_RC522_SCK, PIN_RC522_MISO, PIN_RC522_MOSI, PIN_RC522_SS);
  rfid.PCD_Init();
  delay(50);
  rfidVersion = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  rfidOk = (rfidVersion != 0x00 && rfidVersion != 0xFF);
  Serial.print("RFID RC522 version: 0x");
  Serial.println(rfidVersion, HEX);
  if (rfidOk) {
    Serial.println("RFID: OK (0x91/0x92 la RC522 that, 0x88/0x12 la ban clone - van dung duoc)");
  } else {
    Serial.println("RFID: KHONG TIM THAY RC522! Kiem tra 3.3V, GND, SS=5, SCK=18, MOSI=23, MISO=19, RST=4.");
    if (RFID_OPTIONAL_IF_MISSING) Serial.println("-> Hai cong se mo chi bang IR (khong can the).");
    else Serial.println("-> Cong se KHONG mo tu dong cho den khi co RC522.");
  }
}

void pollRfid() {
  if (!USE_RFID || !rfidOk) return;
  if (addNextCard && (long)(millis() - addNextCardUntil) >= 0) {
    addNextCard = false;
    Serial.println("Het thoi gian them the, quay lai che do binh thuong.");
  }
  if (millis() - lastRfidPoll < 100) return;
  lastRfidPoll = millis();

  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial()) return;

  String uid = uidToString(rfid.uid);
  Serial.print("UID THE: ");
  Serial.println(uid);

  if (addNextCard) {
    addNextCard = false;
    if (findCard(uid) >= 0) {
      Serial.println("The nay da co trong danh sach.");
    } else if (addCard(uid.c_str(), true) >= 0) {
      Serial.println("Da THEM the vao danh sach (tam thoi, mat khi tat nguon).");
      Serial.print("De luu vinh vien, them dong nay vao ALLOWED_UIDS: \"");
      Serial.print(uid);
      Serial.println("\",");
      showTempMessage("DA THEM THE");
    } else {
      Serial.println("Danh sach the da day.");
    }
  } else {
    int idx = findCard(uid);
    if (!cardUsable(idx)) {
      // Unknown or locked card: deny. Guess the gate from the IRs to report it to the backend.
      const char *gate = "unknown";
      if (irIn.stable && !irOut.stable) gate = "in";
      else if (irOut.stable && !irIn.stable) gate = "out";
      Serial.println("-> THE KHONG HOP LE");
      showTempMessage("THE KO HOP LE!");
      publishAccess(uid.c_str(), gate, false, "unknown_card");
      // Keep the valid card that is already pending (if any)
    } else {
      pendingCard = idx;
      pendingUntil = millis() + CARD_VALID_MS;
      Serial.print("-> THE HOP LE (");
      Serial.print(cards[idx].inside ? "dang TRONG bai" : "dang NGOAI bai");
      Serial.println("), cho xe o cong...");
      showTempMessage("DA NHAN THE");
    }
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}

// Decides the gate for the pending card. Called on every loop.
void processPendingCard(bool inWaiting, bool outWaiting) {
  if (pendingCard < 0) return;
  if ((long)(millis() - pendingUntil) >= 0) {
    Serial.println("The het hieu luc (khong co xe o cong nao)");
    pendingCard = -1;
    return;
  }
  if (!inWaiting && !outWaiting) return;   // no car yet -> keep waiting

  int idx = pendingCard;
  pendingCard = -1;                        // each scan is used only once
  CardEntry &c = cards[idx];

  // Pick the gate: only one has a car -> that one; both -> by card state
  bool entry = (inWaiting && outWaiting) ? !c.inside : inWaiting;

  if (entry) {
    if (c.inside) {
      Serial.println("Tu choi: the nay dang o TRONG bai");
      showTempMessage("THE DA O TRONG!");
      publishAccess(c.uid, "in", false, "already_inside");
      return;
    }
    if (isLotFull()) {
      Serial.println("Tu choi: bai xe da day");
      showTempMessage("HET CHO! XIN LOI");
      publishAccess(c.uid, "in", false, "full");
      return;
    }
    requestOpen(gateIn, idx);
    publishAccess(c.uid, "in", true, "ok");
  } else {
    const char *reason = "ok";
    if (!c.inside) {
      // A car at the exit gate must be inside: the stored state was wrong earlier.
      // Open anyway so the car is not trapped; the state is corrected when it passes.
      Serial.println("CANH BAO: the dang ghi 'ngoai bai' nhung xe o cong ra -> van mo");
      reason = "state_mismatch";
    }
    requestOpen(gateOut, idx);
    publishAccess(c.uid, "out", true, reason);
  }
}

// ===================== SERIAL =====================
const char *gateStateName(GateState s) {
  switch (s) {
    case GATE_CLOSED: return "DONG";
    case GATE_OPENING: return "DANG MO";
    case GATE_OPEN: return "MO";
    case GATE_WAIT_CLOSE: return "CHO DONG";
    case GATE_CLOSING: return "DANG DONG";
  }
  return "?";
}

void printCards() {
  Serial.println("Danh sach the:");
  for (uint8_t i = 0; i < cardCount; i++) {
    Serial.print("  ");
    Serial.print(cards[i].uid);
    Serial.print(cards[i].inside ? "  TRONG bai" : "  ngoai bai");
    if (!cards[i].allowed) Serial.print("  (khong con hop le)");
    Serial.println(cards[i].extra ? "  (tam)" : "");
  }
  Serial.print("Xe trong bai khong qua the: ");
  Serial.println(anonInside);
}

void printStatus() {
  Serial.println("------ TRANG THAI ------");
  Serial.print("IR cong vao (GPIO32): "); Serial.println(irIn.stable ? "CO XE" : "TRONG");
  Serial.print("IR cong ra  (GPIO33): "); Serial.println(irOut.stable ? "CO XE" : "TRONG");
  for (uint8_t i = 0; i < TOTAL_SLOTS; i++) {
    Serial.print("O "); Serial.print(i + 1);
    Serial.print(" (GPIO"); Serial.print(irSlot[i].pin); Serial.print("): ");
    Serial.println(irSlot[i].stable ? "CO XE" : "TRONG");
  }
  Serial.print("Xe trong bai: "); Serial.print(insideCount());
  Serial.print("/"); Serial.print(TOTAL_SLOTS);
  Serial.print("  (theo the: "); Serial.print(cardsInsideCount());
  Serial.print(", khong the: "); Serial.print(anonInside); Serial.println(")");
  Serial.print("Bai day: "); Serial.println(isLotFull() ? "CO" : "KHONG");
  Serial.print("Cong vao: "); Serial.println(gateStateName(gateIn.state));
  Serial.print("Cong ra : "); Serial.println(gateStateName(gateOut.state));
  Serial.print("LCD: ");
  if (lcdAddr) { Serial.print("0x"); Serial.println(lcdAddr, HEX); }
  else Serial.println("KHONG TIM THAY");
  Serial.print("RFID: ");
  if (!USE_RFID) Serial.println("TAT");
  else if (rfidOk) Serial.println("OK");
  else Serial.println("KHONG TIM THAY RC522");
  Serial.print("Cong can the: "); Serial.println(cardsRequired() ? "CO" : "KHONG");
  Serial.print("The dang cho xe: ");
  if (pendingCard >= 0) Serial.println(cards[pendingCard].uid);
  else Serial.println("KHONG");
  Serial.print("WiFi: ");
  if (!netEnabled) Serial.println("TAT");
  else Serial.println(WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : String("MAT"));
  Serial.print("MQTT: ");
  if (!netEnabled) Serial.println("TAT");
  else Serial.println(netMqttOk ? "OK" : "MAT");
  Serial.println("------------------------");
}

void printHelp() {
  Serial.println("Lenh: s = trang thai | v = mo cong vao | r = mo cong ra");
  Serial.println("      a = them the quet tiep theo | l = liet ke the");
  Serial.println("      x = dat tat ca the ve 'ngoai bai' | h = huong dan");
}

void resetCardStates() {
  for (uint8_t i = 0; i < cardCount; i++) cards[i].inside = false;
  anonInside = 0;
  pendingCard = -1;
  saveState();
  publishSummary();
  showTempMessage("DA RESET THE");
  Serial.println("Da dat tat ca the ve 'ngoai bai', xe trong bai = 0");
}

void handleSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    switch (c) {
      case 's': case 'S': printStatus(); break;
      case 'v': case 'V':
        Serial.println("Mo cong vao bang tay (xe qua se tinh la 'khong the')");
        requestOpen(gateIn, -1);
        break;
      case 'r': case 'R':
        Serial.println("Mo cong ra bang tay (xe qua se tinh la 'khong the')");
        requestOpen(gateOut, -1);
        break;
      case 'a': case 'A':
        if (!USE_RFID || !rfidOk) {
          Serial.println("RFID khong hoat dong, khong the them the.");
        } else {
          addNextCard = true;
          addNextCardUntil = millis() + ADD_CARD_TIMEOUT_MS;
          Serial.println("Hay quet the can them (trong 15 s)...");
        }
        break;
      case 'l': case 'L': printCards(); break;
      case 'x': case 'X': resetCardStates(); break;
      case 'h': case 'H': case '?': printHelp(); break;
      default: break;
    }
  }
}

// ===================== SETUP / LOOP =====================
unsigned long lastHeartbeat = 0;

void setup() {
  Serial.begin(115200);
  delay(800);
  Serial.println();
  Serial.println("=== SMART PARKING ESP32 ===");

  // LCD
  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.setClock(100000);
  lcdAddr = findLcd();
  if (lcdAddr != 0) {
    lcd = new LiquidCrystal_I2C(lcdAddr, 16, 2);
    lcd->init();
    lcd->backlight();
    lcd->clear();
    Serial.print("LCD tai 0x"); Serial.println(lcdAddr, HEX);
  } else {
    Serial.println("CANH BAO: khong tim thay LCD. He thong van chay, chi khong hien thi.");
  }
  lcdWriteLine(0, "SMART PARKING");
  lcdWriteLine(1, "Dang khoi dong..");

  // Card table + saved state
  for (uint8_t i = 0; i < ALLOWED_COUNT; i++) {
    if (addCard(ALLOWED_UIDS[i], false) < 0) Serial.println("CANH BAO: bang the day, bo bot the");
  }
  if (cardCount < ALLOWED_COUNT) {
    Serial.println("Ghi chu: ALLOWED_UIDS co dong trung lap, da bo qua.");
  }
  loadState();

  // RFID
  initRfid();

  // Sensors
  initInput(irIn);
  initInput(irOut);
  for (uint8_t i = 0; i < TOTAL_SLOTS; i++) initInput(irSlot[i]);

  // Servos: move each one to closed, one at a time to avoid a voltage drop
  ESP32PWM::allocateTimer(0);
  ESP32PWM::allocateTimer(1);
  gateIn.servo->setPeriodHertz(50);
  gateIn.servo->attach(gateIn.pin, 500, 2400);
  gateIn.servo->write(gateIn.closedAngle);
  delay(SERVO_MOVE_MS);
  gateOut.servo->setPeriodHertz(50);
  gateOut.servo->attach(gateOut.pin, 500, 2400);
  gateOut.servo->write(gateOut.closedAngle);
  delay(SERVO_MOVE_MS);

  // Network (runs in the background, never blocks the barriers)
  initNetwork();

  delay(1000);
  lcdDirty = true;
  refreshLcd();
  printHelp();
  printStatus();
}

void loop() {
  handleSerial();
  pollRfid();

  // 1. Read sensors
  if (updateInput(irIn)) {
    Serial.println(irIn.stable ? "IR cong vao: PHAT HIEN XE" : "IR cong vao: HET XE");
  }
  if (updateInput(irOut)) {
    Serial.println(irOut.stable ? "IR cong ra: PHAT HIEN XE" : "IR cong ra: HET XE");
  }
  for (uint8_t i = 0; i < TOTAL_SLOTS; i++) {
    if (updateInput(irSlot[i])) {
      Serial.print("O "); Serial.print(i + 1);
      Serial.println(irSlot[i].stable ? ": CO XE" : ": TRONG");
      publishSlot(i);
      lcdDirty = true;
    }
  }

  processBarrierCommands();
  static CardList newList;
  if (cardListQueue != nullptr && xQueueReceive(cardListQueue, &newList, 0) == pdTRUE) applyCardList(newList);

  // 2. Decide whether to open a gate
  bool inWaiting  = carWaitingAt(gateIn, irIn);
  bool outWaiting = carWaitingAt(gateOut, irOut);

  if (!cardsRequired()) {
    // No-RFID mode: open by IR, cars that pass count as "no card"
    if (inWaiting) {
      if (isLotFull()) {
        if (tempMsgExpired()) {
          Serial.println("Bai xe da day -> khong mo cong vao");
          showTempMessage("HET CHO! XIN LOI");
        }
      } else {
        requestOpen(gateIn, -1);
      }
    }
    if (outWaiting) requestOpen(gateOut, -1);
  } else {
    processPendingCard(inWaiting, outWaiting);
    inWaiting  = carWaitingAt(gateIn, irIn);
    outWaiting = carWaitingAt(gateOut, irOut);
    // Ask for a card when a car is waiting and no card is pending
    if ((inWaiting || outWaiting) && pendingCard < 0 && tempMsgExpired()) {
      if (inWaiting && !outWaiting && isLotFull()) {
        Serial.println("Bai xe da day -> moi xe cho");
        showTempMessage("HET CHO! XIN LOI");
      } else {
        showTempMessage("MOI QUET THE");
      }
    }
  }

  // 3. Run both gate state machines
  runGate(gateIn, irIn, true);
  runGate(gateOut, irOut, false);

  // 4. MQTT: resend state after connecting, plus heartbeat
  if (netNeedFullState) {
    netNeedFullState = false;
    publishFullState();
  }
  if (netEnabled && millis() - lastHeartbeat >= HEARTBEAT_MS) {
    lastHeartbeat = millis();
    publishSummary();
  }

  // 5. LCD
  refreshLcd();

  delay(5);
}