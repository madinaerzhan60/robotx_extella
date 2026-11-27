/*
  Study Buddy — ESP32 firmware (Bluetooth LE + L298N, 2 DC motors)
  ----------------------------------------------------------------
  Board:   ESP32-WROOM-32 ("ESP32 Dev Module" in Arduino IDE, esp32 core 2.x or 3.x)
  Driver:  L298N, motors JGA25-370, battery 7.4 V
  Phone:   Chrome on Android -> /robot page -> "Подключить робота"

  Protocol (text, one command per BLE write) — see docs/esp32-protocol.md
    F,30,750   forward  (speed 0-60, duration 0-3000 ms)
    B / L / R / SL / SR  backward / turn left / turn right / spin left / spin right
    X          emergency stop (latched: press the BOOT button on the ESP32 to release)
    H          heartbeat from the phone every 500 ms
  ESP32 -> phone: "S:idle" or "S:forward" every 500 ms

  SAFETY: motors stop on boot, on disconnect, when a command's time is up,
  and 2 s after the last heartbeat. Always keep a physical power switch too.

  WIRING (change the pin numbers below if your team wires differently)
    L298N ENA -> GPIO 14   (remove the ENA jumper!)   left motor speed
    L298N IN1 -> GPIO 27
    L298N IN2 -> GPIO 26
    L298N IN3 -> GPIO 25
    L298N IN4 -> GPIO 33
    L298N ENB -> GPIO 32   (remove the ENB jumper!)   right motor speed
    L298N GND -> ESP32 GND  (common ground is REQUIRED)
    Battery + -> L298N 12V input; ESP32 powered from L298N 5V out or a separate 5 V regulator
*/

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// ---------- Pins ----------
const int ENA = 14, IN1 = 27, IN2 = 26;  // left motor
const int IN3 = 25, IN4 = 33, ENB = 32;  // right motor
const int BOOT_BUTTON = 0;               // releases the emergency-stop latch

// Optional anti-fall IR sensors (TCRT5000-style, digital out). Set to 1 when installed.
#define USE_CLIFF 0
const int CLIFF_LEFT = 34, CLIFF_RIGHT = 35;
const int CLIFF_NO_TABLE = HIGH;  // value the module outputs when it sees no table

// If a motor spins the wrong way, flip its flag instead of rewiring.
const bool INVERT_LEFT = false;
const bool INVERT_RIGHT = false;

// ---------- Limits ----------
const int MAX_SPEED = 60;          // app speed units (0-60)
const unsigned long MAX_MS = 3000; // longest single move
const int MIN_PWM = 120;           // below this the gear motors usually do not start
const unsigned long HEARTBEAT_TIMEOUT = 2000;

// ---------- BLE (Nordic UART service) ----------
#define SERVICE_UUID "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define RX_UUID      "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
#define TX_UUID      "6e400003-b5a3-f393-e0a9-e50e24dcca9e"

BLEServer* server = nullptr;
BLECharacteristic* txChar = nullptr;
volatile bool connected = false;

// Commands arrive in the BLE task; they are handled in loop().
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
char pending[24];
volatile bool hasPending = false;

unsigned long lastHeartbeat = 0;
unsigned long moveUntil = 0;
bool moving = false;
bool latched = false;
String state = "idle";

// ---------- Motors ----------
void setMotor(int en, int a, int b, int pwm, bool invert) {
  if (invert) pwm = -pwm;
  digitalWrite(a, pwm > 0 ? HIGH : LOW);
  digitalWrite(b, pwm < 0 ? HIGH : LOW);
  analogWrite(en, abs(pwm));
}

void drive(int left, int right) {
  setMotor(ENA, IN1, IN2, left, INVERT_LEFT);
  setMotor(ENB, IN3, IN4, right, INVERT_RIGHT);
}

void stopMotors() {
  drive(0, 0);
  moving = false;
  state = latched ? "stopped" : "idle";
}

int toPwm(int speed) {
  speed = constrain(speed, 0, MAX_SPEED);
  if (speed == 0) return 0;
  return map(speed, 1, MAX_SPEED, MIN_PWM, 255);
}

bool cliffDetected() {
#if USE_CLIFF
  return digitalRead(CLIFF_LEFT) == CLIFF_NO_TABLE ||
         digitalRead(CLIFF_RIGHT) == CLIFF_NO_TABLE;
#else
  return false;
#endif
}

// ---------- Commands ----------
void handle(String msg) {
  msg.trim();
  if (msg.length() == 0) return;
  lastHeartbeat = millis();  // any message proves the phone is alive

  if (msg == "H") return;
  if (msg == "X") {
    latched = true;
    stopMotors();
    Serial.println("EMERGENCY STOP (press BOOT to release)");
    return;
  }

  // Movement: CODE,speed,duration
  int c1 = msg.indexOf(',');
  int c2 = msg.indexOf(',', c1 + 1);
  if (c1 < 1 || c2 < 0) { stopMotors(); return; }  // malformed -> stop
  String code = msg.substring(0, c1);
  int speed = msg.substring(c1 + 1, c2).toInt();
  long ms = msg.substring(c2 + 1).toInt();
  if (latched) { Serial.println("ignored: latched"); return; }
  if (speed < 0 || speed > MAX_SPEED || ms < 0 || ms > (long)MAX_MS) { stopMotors(); return; }

  int p = toPwm(speed);
  int slow = p / 3;
  if (code == "F") {
    if (cliffDetected()) { stopMotors(); return; }
    drive(p, p);  state = "forward";
  } else if (code == "B") { drive(-p, -p); state = "backward";
  } else if (code == "L")  { drive(slow, p); state = "left";
  } else if (code == "R")  { drive(p, slow); state = "right";
  } else if (code == "SL") { drive(-p, p);  state = "spin_left";
  } else if (code == "SR") { drive(p, -p);  state = "spin_right";
  } else { stopMotors(); return; }

  moving = true;
  moveUntil = millis() + (unsigned long)ms;  // every move has its own deadline
  Serial.printf("%s speed=%d ms=%ld\n", code.c_str(), speed, ms);
}

// ---------- BLE callbacks ----------
class ServerEvents : public BLEServerCallbacks {
  void onConnect(BLEServer*) override {
    connected = true;
    lastHeartbeat = millis();
    Serial.println("Phone connected");
  }
  void onDisconnect(BLEServer*) override {
    connected = false;
    Serial.println("Phone disconnected");
    // Motors are stopped in loop(); start advertising again so the phone can reconnect.
    BLEDevice::startAdvertising();
  }
};

class RxEvents : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) override {
    String value = String(c->getValue().c_str());  // works on core 2.x and 3.x
    portENTER_CRITICAL(&mux);
    value.toCharArray(pending, sizeof(pending));
    hasPending = true;
    portEXIT_CRITICAL(&mux);
  }
};

void setup() {
  Serial.begin(115200);
  pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  pinMode(ENA, OUTPUT); pinMode(ENB, OUTPUT);
  pinMode(BOOT_BUTTON, INPUT_PULLUP);
#if USE_CLIFF
  pinMode(CLIFF_LEFT, INPUT); pinMode(CLIFF_RIGHT, INPUT);
#endif
  stopMotors();  // motors OFF on boot

  BLEDevice::init("StudyBuddy");
  server = BLEDevice::createServer();
  server->setCallbacks(new ServerEvents());
  BLEService* service = server->createService(SERVICE_UUID);

  BLECharacteristic* rx = service->createCharacteristic(
      RX_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rx->setCallbacks(new RxEvents());

  txChar = service->createCharacteristic(TX_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  txChar->addDescriptor(new BLE2902());

  service->start();
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("Study Buddy ready — waiting for the phone (Bluetooth name: StudyBuddy)");
}

void loop() {
  // 1) New command from the phone
  if (hasPending) {
    char buf[24];
    portENTER_CRITICAL(&mux);
    memcpy(buf, pending, sizeof(buf));
    hasPending = false;
    portEXIT_CRITICAL(&mux);
    handle(String(buf));
  }

  unsigned long now = millis();

  // 2) Safety stops
  if (moving && (long)(now - moveUntil) >= 0) stopMotors();                 // time is up
  if (moving && !connected) stopMotors();                                    // phone gone
  if (moving && now - lastHeartbeat > HEARTBEAT_TIMEOUT) stopMotors();       // phone frozen
  if (moving && state == "forward" && cliffDetected()) stopMotors();         // table edge

  // 3) BOOT button releases the emergency-stop latch
  if (latched && digitalRead(BOOT_BUTTON) == LOW) {
    latched = false;
    stopMotors();
    Serial.println("Latch released");
  }

  // 4) Status to the phone every 500 ms
  static unsigned long lastStatus = 0;
  if (connected && now - lastStatus > 500) {
    lastStatus = now;
    String s = "S:" + state;
    txChar->setValue(s.c_str());
    txChar->notify();
  }
  delay(5);
}
