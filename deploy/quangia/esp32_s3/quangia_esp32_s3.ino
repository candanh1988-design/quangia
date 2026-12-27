/*
 * Quản Gia Nhà — Firmware ESP32-S3 (Relay GPIO + IR + RF 433MHz)
 * Không xung đột chân PSRAM (33-37), USB (19-20), UART (43-44), Strapping (0, 3, 45, 46).
 *
 * Chân dành riêng cho mạch trợ lý giọng nói (dùng chung được với firmware Xiaozhi):
 *   - Mic I2S INMP441:     WS=13, SCK=14, SD=12 (L/R nối GND)
 *   - Loa I2S MAX98357A:   DIN=9, BCLK=10, LRC=11
 *
 * Thư viện Arduino cần cài:
 *   - ArduinoJson (>= 7.x)
 *   - IRremoteESP8266 (hoặc IRremote)
 *   - rc-switch (thu/phát RF 433MHz)
 *
 * KHÔNG lưu mật khẩu WiFi hoặc API key thật lên GitHub!
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <IRremoteESP8266.h>
#include <IRrecv.h>
#include <IRsend.h>
#include <IRutils.h>
#include <RCSwitch.h>

// ======== CẤU HÌNH CỦA BẠN (thay bằng giá trị thật khi nạp) ========
const char* WIFI_SSID     = "TEN_WIFI_CUA_BAN";
const char* WIFI_PASSWORD = "MAT_KHAU_WIFI_CUA_BAN";
const char* VPS_BASE_URL  = "http://IP_VPS/home";   // hoặc https://ten-mien-cua-ban/home
const char* API_KEY       = "DAN_API_KEY_TU_CREDENTIALS_TXT";
const char* NODE_ID       = "esp32_s3_phong_ngu";

// ======== SƠ ĐỒ CHÂN AN TOÀN TRÊN ESP32-S3 (N8R2 / N16R8) ========
constexpr int PIN_IR_RX = 15; // Đầu thu hồng ngoại VS1838B (3.3V)
constexpr int PIN_IR_TX = 16; // Kích transistor S8050/2N2222 điều khiển LED phát IR
constexpr int PIN_RF_RX = 17; // Thu RF 433MHz (nếu module 5V PHẢI qua cầu phân áp 3.3V)
constexpr int PIN_RF_TX = 18; // Phát RF 433MHz

// Chân I2S dành sẵn cho Mic & Loa (không dùng trùng với Relay/IR/RF)
constexpr int PIN_I2S_MIC_SD  = 12;
constexpr int PIN_I2S_MIC_WS  = 13;
constexpr int PIN_I2S_MIC_SCK = 14;
constexpr int PIN_I2S_SPK_DIN = 9;
constexpr int PIN_I2S_SPK_BCK = 10;
constexpr int PIN_I2S_SPK_LRC = 11;

// Module relay thường là Active LOW (LOW = đóng relay, HIGH = ngắt)
constexpr bool RELAY_ACTIVE_LOW = true;

struct RelayMap {
  const char* deviceId;
  int gpio;
};

// Ánh xạ ID thiết bị nội bộ (source != "tuya") trên web Quản Gia Nhà -> chân GPIO
RelayMap RELAYS[] = {
  {"den_demo",       4},
  {"quat_demo",      5},
  {"den_ngu",        6},
  {"den_san_vuon",   7},
};
constexpr size_t RELAY_COUNT = sizeof(RELAYS) / sizeof(RELAYS[0]);

IRrecv irrecv(PIN_IR_RX);
IRsend irsend(PIN_IR_TX);
decode_results irResults;
RCSwitch rfSwitch = RCSwitch();

unsigned long lastPollMs = 0;
constexpr unsigned long POLL_INTERVAL_MS = 1500;
unsigned long lastSignalMs = 0;
constexpr unsigned long SIGNAL_DEBOUNCE_MS = 800;

void writeRelay(int gpio, bool on) {
  int level = RELAY_ACTIVE_LOW ? (on ? LOW : HIGH) : (on ? HIGH : LOW);
  digitalWrite(gpio, level);
}

void reportSignal(const char* protocol, const String& codeHex, int bits) {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  String url = String(VPS_BASE_URL) + "/api/hardware/report";
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Api-Key", API_KEY);

  JsonDocument doc;
  doc["node_id"] = NODE_ID;
  doc["protocol"] = protocol;
  doc["code"] = codeHex;
  doc["bits"] = bits;

  String body;
  serializeJson(doc, body);
  int status = http.POST(body);
  Serial.printf("[REPORT] %s %s (%d bit) -> HTTP %d\n", protocol, codeHex.c_str(), bits, status);
  http.end();
}

void executeCommand(const char* protocol, const char* codeStr, int bits) {
  if (!protocol || !codeStr) return;
  uint64_t value = strtoull(codeStr, nullptr, 0);
  if (strcmp(protocol, "ir") == 0) {
    irrecv.disableIRIn();
    irsend.sendNEC(value, bits > 0 ? bits : 32);
    delay(40);
    irrecv.enableIRIn();
    Serial.printf("[IR TX] %s (%d bit)\n", codeStr, bits);
  } else if (strcmp(protocol, "rf") == 0) {
    rfSwitch.send(static_cast<unsigned long>(value), bits > 0 ? bits : 24);
    Serial.printf("[RF TX] %s (%d bit)\n", codeStr, bits);
  }
}

void pollServer() {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  String url = String(VPS_BASE_URL) + "/api/hardware/state?node=" + NODE_ID;
  http.begin(url);
  http.setTimeout(4000);
  http.addHeader("X-Api-Key", API_KEY);

  int status = http.GET();
  if (status == 200) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, http.getString());
    if (!err) {
      JsonArray devices = doc["devices"].as<JsonArray>();
      for (JsonObject d : devices) {
        const char* id = d["id"] | "";
        const char* st = d["state"] | "off";
        bool on = strcmp(st, "on") == 0;
        for (size_t i = 0; i < RELAY_COUNT; i++) {
          if (strcmp(RELAYS[i].deviceId, id) == 0) {
            writeRelay(RELAYS[i].gpio, on);
          }
        }
      }
      JsonArray cmds = doc["commands"].as<JsonArray>();
      for (JsonObject cmd : cmds) {
        executeCommand(cmd["protocol"] | "", cmd["code"] | "", cmd["bits"] | 32);
      }
    }
  } else {
    Serial.printf("[POLL] HTTP %d\n", status);
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    pinMode(RELAYS[i].gpio, OUTPUT);
    writeRelay(RELAYS[i].gpio, false);
  }

  irrecv.enableIRIn();
  irsend.begin();
  rfSwitch.enableReceive(digitalPinToInterrupt(PIN_RF_RX));
  rfSwitch.enableTransmit(PIN_RF_TX);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Dang ket noi WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.printf("\nDa ket noi WiFi: %s\n", WiFi.localIP().toString().c_str());
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    WiFi.reconnect();
    delay(1000);
    return;
  }

  unsigned long now = millis();

  // Thu mã hồng ngoại IR (học remote TV / quạt / điều hòa)
  if (irrecv.decode(&irResults)) {
    if (now - lastSignalMs > SIGNAL_DEBOUNCE_MS && irResults.value != UINT64_MAX) {
      lastSignalMs = now;
      String hexCode = "0x" + uint64ToString(irResults.value, 16);
      reportSignal("ir", hexCode, irResults.bits);
    }
    irrecv.resume();
  }

  // Thu mã RF 433MHz (học remote cổng / công tắc RF)
  if (rfSwitch.available()) {
    unsigned long rfVal = rfSwitch.getReceivedValue();
    unsigned int rfBits = rfSwitch.getReceivedBitlength();
    if (rfVal != 0 && now - lastSignalMs > SIGNAL_DEBOUNCE_MS) {
      lastSignalMs = now;
      String codeStr = String(rfVal);
      reportSignal("rf", codeStr, static_cast<int>(rfBits));
    }
    rfSwitch.resetAvailable();
  }

  // Đồng bộ trạng thái GPIO & nhận lệnh IR/RF từ VPS
  if (now - lastPollMs >= POLL_INTERVAL_MS) {
    lastPollMs = now;
    pollServer();
  }
}
