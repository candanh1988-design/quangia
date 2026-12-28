/*
 * MÁY TÍNH MŨI NÉ SMART — Firmware dành riêng cho ESP32-C3 Super Mini
 * (Chạy song song WiFi + Bluetooth BLE + Firebase Cloud Firestore, không cần VPS)
 *
 * Đặc điểm tối ưu cho ESP32-C3 Super Mini:
 *   1. Dùng các chân GPIO AN TOÀN, không đụng chân Strapping (GPIO 2, 8, 9), UART0 (20, 21) hay Flash (11-17):
 *        - Relay 1 (quat_phong_ngu): GPIO 4
 *        - Relay 2 (den_phong_ngu):  GPIO 5
 *        - Relay 3 (den_ngu):        GPIO 6
 *        - Relay 4 (den_san_vuon):   GPIO 7
 *        - Thu IR (VS1838B, 3.3V):   GPIO 0
 *        - Phát IR (qua S8050):      GPIO 1
 *        - Thu RF 433MHz (phân áp):  GPIO 3
 *        - Phát RF 433MHz:           GPIO 10
 *        - Đèn LED xanh trên bo:     GPIO 8 (Active LOW — báo trạng thái WiFi/Firebase)
 *        - Nút BOOT trên bo:         GPIO 9 (Bấm nhanh: bật/tắt Relay 1; giữ 5 giây: xóa cấu hình)
 *   2. Giảm nhẹ công suất phát WiFi (`WIFI_POWER_11dBm`) giúp khắc phục lỗi kén WiFi / sụt áp
 *      thường gặp trên các mạch ESP32-C3 Super Mini dùng anten gốm nhỏ.
 *   3. Cài đặt nhanh qua Cổng USB-C (Serial Monitor) HOẶC qua Bluetooth BLE (`MTMN-SMART`)
 *      mà không cần sửa code hay nạp lại.
 *
 * Thiết lập bắt buộc trong Arduino IDE (menu Tools):
 *   - Board:            ESP32C3 Dev Module
 *   - USB CDC On Boot:  Enabled          (Bắt buộc để xem Serial & gõ lệnh qua USB-C)
 *   - Partition Scheme: Huge APP (3MB No OTA/1MB SPIFFS)  (Bắt buộc để đủ chỗ chứa WiFi + BLE + HTTPS)
 *   - Flash Mode:       DIO
 *   - Upload Speed:     921600 (hoặc 460800)
 *
 * Thư viện Arduino cần cài:
 *   - ArduinoJson (>= 7.x)
 *   - IRremoteESP8266   (nếu ENABLE_IR_RF == 1)
 *   - rc-switch         (nếu ENABLE_IR_RF == 1)
 *
 * KHÔNG lưu mật khẩu WiFi, Firebase Refresh Token hoặc API key thật lên GitHub!
 */

// Đặt thành 0 nếu chỉ điều khiển Relay (không dùng thu/phát hồng ngoại IR & RF 433MHz -> nhẹ bộ nhớ hơn)
#define ENABLE_IR_RF 1

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

#if ENABLE_IR_RF
#include <IRremoteESP8266.h>
#include <IRrecv.h>
#include <IRsend.h>
#include <IRutils.h>
#include <RCSwitch.h>
#endif

// ======== CẤU HÌNH MẶC ĐỊNH (có thể đổi qua USB Serial hoặc Bluetooth BLE) ========
const char* DEFAULT_WIFI_SSID       = "TEN_WIFI_CUA_BAN";
const char* DEFAULT_WIFI_PASSWORD   = "MAT_KHAU_WIFI_CUA_BAN";
const char* DEFAULT_MODE            = "firebase"; // "firebase" (Cloud Firestore) hoặc "vps"
const char* DEFAULT_FB_PROJECT      = "glowing-frame-ntpdm";
const char* DEFAULT_FB_DATABASE     = "ai-studio-qungianh-f359b8fa-8fda-4f6e-bce5-04e21b7394d5";
const char* DEFAULT_FB_APIKEY       = "AIzaSyAECUaxPILmlsvYEYRmMb9rEY_UDD0mVjs";
const char* DEFAULT_FB_UID          = ""; // Chép từ Web -> Cấu hình -> Firebase & AI
const char* DEFAULT_FB_TOKEN        = ""; // Token kết nối chép từ Web -> Cấu hình -> Firebase & AI
constexpr unsigned long DEFAULT_POLL_MS = 5000; // Hỏi Firestore mỗi 5 giây (đổi qua lệnh POLL <ms>)

const char* DEFAULT_VPS_URL         = "http://IP_VPS/home";
const char* DEFAULT_API_KEY         = "";
const char* NODE_ID                 = "esp32_c3_super_mini";
const char* BLE_DEVICE_NAME         = "MTMN-SMART";
const char* SETUP_AP_SSID           = "MTMN-SMART-SETUP";

// ======== UUID BLUETOOTH BLE ========
#define BLE_SERVICE_UUID "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define BLE_RX_CHAR_UUID "beb5483e-36e1-4688-b7f5-ea07361b26a8" // Điện thoại gửi lệnh vào ESP32-C3 (Write)
#define BLE_TX_CHAR_UUID "1c95d5e3-d8f7-4e3a-a7c5-9b2a1c4f0101" // ESP32-C3 gửi trạng thái ra điện thoại (Read + Notify)

// ======== SƠ ĐỒ CHÂN AN TOÀN CHO ESP32-C3 SUPER MINI ========
constexpr int PIN_RELAY_1   = 4;
constexpr int PIN_RELAY_2   = 5;
constexpr int PIN_RELAY_3   = 6;
constexpr int PIN_RELAY_4   = 7;
constexpr int PIN_STATUS_LED = 8; // LED xanh dương gắn sẵn trên bo Super Mini (LOW = sáng)
constexpr int PIN_BOOT_BTN   = 9; // Nút BOOT gắn sẵn trên bo Super Mini (LOW = nhấn)

// 2 nút cảm ứng TTP223 (cấp 3.3V, dùng GPIO 20/21 — an toàn khi bật USB CDC On Boot)
#define ENABLE_TOUCH_BUTTONS 1
constexpr int PIN_TOUCH_1    = 20; // Chạm để bật/tắt Thiết bị 1 (quat_phong_ngu)
constexpr int PIN_TOUCH_2    = 21; // Chạm để bật/tắt Thiết bị 2 (den_phong_ngu)
constexpr bool TOUCH_ACTIVE_HIGH = true; // Mặc định TTP223 xuất HIGH (3.3V) khi chạm

#if ENABLE_IR_RF
constexpr int PIN_IR_RX     = 0;  // Thu IR VS1838B (3.3V)
constexpr int PIN_IR_TX     = 1;  // Phát IR qua transistor S8050/2N2222
constexpr int PIN_RF_RX     = 3;  // Thu RF 433MHz (nếu module 5V PHẢI qua cầu phân áp 3.3V)
constexpr int PIN_RF_TX     = 10; // Phát RF 433MHz
#endif

// Module relay opto đa số là Active LOW (LOW = đóng relay, HIGH = ngắt)
constexpr bool RELAY_ACTIVE_LOW = true;
constexpr bool LED_ACTIVE_LOW   = true;

struct RelayMap {
  const char* deviceId;
  int gpio;
  bool state;
};

// Ánh xạ ID document Firestore với 4 chân Relay GPIO 4, 5, 6, 7
RelayMap RELAYS[] = {
  {"quat_phong_ngu", PIN_RELAY_1, false},
  {"den_phong_ngu",  PIN_RELAY_2, false},
  {"den_ngu",        PIN_RELAY_3, false},
  {"den_san_vuon",   PIN_RELAY_4, false},
};
constexpr size_t RELAY_COUNT = sizeof(RELAYS) / sizeof(RELAYS[0]);

Preferences prefs;

#if ENABLE_IR_RF
IRrecv irrecv(PIN_IR_RX);
IRsend irsend(PIN_IR_TX);
decode_results irResults;
RCSwitch rfSwitch = RCSwitch();
#endif

// Cấu hình lưu trong Flash NVS
String cfgWifiSsid;
String cfgWifiPass;
String cfgMode;
String cfgFbProject;
String cfgFbDatabase;
String cfgFbApiKey;
String cfgFbUid;
String cfgFbRefreshToken;
String cfgVpsUrl;
String cfgApiKey;
unsigned long cfgPollMs = DEFAULT_POLL_MS;

// Bộ nhớ đệm Firebase ID Token (tự gia hạn mỗi ~45 phút)
String fbIdToken;
unsigned long fbTokenExpiresMs = 0;

// Trạng thái WiFi, nút nhấn & LED
bool wifiConnecting = false;
unsigned long lastWifiAttemptMs = 0;
unsigned long lastPollMs = 0;
unsigned long lastSignalMs = 0;
unsigned long lastLedMs = 0;
bool ledPhase = false;
constexpr unsigned long WIFI_RETRY_MS = 15000;
constexpr unsigned long SIGNAL_DEBOUNCE_MS = 800;

// Nút BOOT vật lý (GPIO 9)
bool btnPrevLow = false;
unsigned long btnDownMs = 0;
bool btnApHandled = false;
bool btnResetHandled = false;

// 2 nút cảm ứng TTP223 (chống dội & chống nhiễu lúc vừa cấp nguồn)
struct TouchButtonState {
  int gpio;
  size_t relayIndex;
  bool lastRaw;
  bool stableActive;
  unsigned long lastChangeMs;
  unsigned long lastToggleMs;
};

#if ENABLE_TOUCH_BUTTONS
TouchButtonState TOUCH_BTNS[] = {
  {PIN_TOUCH_1, 0, false, false, 0, 0},
  {PIN_TOUCH_2, 1, false, false, 0, 0},
};
constexpr size_t TOUCH_BTN_COUNT = sizeof(TOUCH_BTNS) / sizeof(TOUCH_BTNS[0]);
#endif

// Bộ đệm nhận lệnh từ USB Serial Monitor
String serialLineBuf;

// SoftAP Captive Portal (`MTMN-SMART-SETUP` tại 192.168.4.1)
WebServer setupServer(80);
DNSServer setupDns;
bool setupApActive = false;
unsigned long setupApStartedMs = 0;
unsigned long setupApStopAtMs = 0;

// Đối tượng Bluetooth BLE + Bộ đệm ghép gói an toàn theo MTU nhỏ
BLEServer* bleServer = nullptr;
BLECharacteristic* bleTxChar = nullptr;
bool bleClientConnected = false;
bool bleShouldRestartAdv = false;
String bleIsrRxQueue;
String bleStreamBuf;
unsigned long bleLastRxMs = 0;
portMUX_TYPE bleMux = portMUX_INITIALIZER_UNLOCKED;

void writeRelayPin(int gpio, bool on) {
  int level = RELAY_ACTIVE_LOW ? (on ? LOW : HIGH) : (on ? HIGH : LOW);
  digitalWrite(gpio, level);
}

void setStatusLed(bool on) {
  int level = LED_ACTIVE_LOW ? (on ? LOW : HIGH) : (on ? HIGH : LOW);
  digitalWrite(PIN_STATUS_LED, level);
}

void updateStatusLed(unsigned long now) {
  if (WiFi.status() == WL_CONNECTED) {
    bool fbReady = (cfgMode != "firebase") || (!fbIdToken.isEmpty() && !cfgFbUid.isEmpty());
    if (fbReady) {
      setStatusLed(true); // Sáng liên tục khi WiFi + Firebase đã thông
      return;
    }
    if (now - lastLedMs >= 500) {
      lastLedMs = now;
      ledPhase = !ledPhase;
      setStatusLed(ledPhase); // Nháy chậm 0.5s khi có WiFi nhưng chờ UID/Token Firebase
    }
  } else {
    if (now - lastLedMs >= 160) {
      lastLedMs = now;
      ledPhase = !ledPhase;
      setStatusLed(ledPhase); // Nháy nhanh khi đang chờ kết nối WiFi (BLE vẫn chạy)
    }
  }
}

void loadConfigAndRelays() {
  prefs.begin("mtmn_c3", false);
  cfgWifiSsid       = prefs.getString("ssid", DEFAULT_WIFI_SSID);
  cfgWifiPass       = prefs.getString("pass", DEFAULT_WIFI_PASSWORD);
  cfgMode           = prefs.getString("mode", DEFAULT_MODE);
  cfgFbProject      = prefs.getString("fbproj", DEFAULT_FB_PROJECT);
  cfgFbDatabase     = prefs.getString("fbdb", DEFAULT_FB_DATABASE);
  cfgFbApiKey       = prefs.getString("fbkey", DEFAULT_FB_APIKEY);
  cfgFbUid          = prefs.getString("fbuid", DEFAULT_FB_UID);
  cfgFbRefreshToken = prefs.getString("fbtok", DEFAULT_FB_TOKEN);
  cfgVpsUrl         = prefs.getString("vps", DEFAULT_VPS_URL);
  cfgApiKey         = prefs.getString("apikey", DEFAULT_API_KEY);
  cfgPollMs         = prefs.getULong("pollms", DEFAULT_POLL_MS);

  if (cfgPollMs < 2000UL) cfgPollMs = 2000UL;
  if (cfgPollMs > 300000UL) cfgPollMs = 300000UL;

  cfgVpsUrl.trim();
  while (cfgVpsUrl.endsWith("/")) cfgVpsUrl.remove(cfgVpsUrl.length() - 1);
  cfgFbUid.trim();
  cfgFbRefreshToken.trim();

  for (size_t i = 0; i < RELAY_COUNT; i++) {
    char key[12];
    snprintf(key, sizeof(key), "rel_%u", static_cast<unsigned>(i));
    bool saved = prefs.getBool(key, false);
    RELAYS[i].state = saved;
    pinMode(RELAYS[i].gpio, OUTPUT);
    writeRelayPin(RELAYS[i].gpio, saved);
  }
}

bool setRelayById(const char* id, bool on, bool persist = true) {
  if (!id) return false;
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (strcmp(RELAYS[i].deviceId, id) == 0) {
      if (RELAYS[i].state != on) {
        RELAYS[i].state = on;
        writeRelayPin(RELAYS[i].gpio, on);
        if (persist) {
          char key[12];
          snprintf(key, sizeof(key), "rel_%u", static_cast<unsigned>(i));
          prefs.putBool(key, on);
        }
        Serial.printf("[RELAY] %s -> %s\n", id, on ? "ON" : "OFF");
      }
      return true;
    }
  }
  return false;
}

bool toggleRelayById(const char* id) {
  if (!id) return false;
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (strcmp(RELAYS[i].deviceId, id) == 0) {
      return setRelayById(id, !RELAYS[i].state, true);
    }
  }
  return false;
}

String buildStatusJson() {
  JsonDocument doc;
  doc["node"]    = NODE_ID;
  doc["board"]   = "ESP32-C3 Super Mini";
  doc["mode"]    = cfgMode;
  doc["wifi"]    = (WiFi.status() == WL_CONNECTED);
  doc["ssid"]    = (WiFi.status() == WL_CONNECTED) ? WiFi.SSID() : "";
  doc["ip"]      = (WiFi.status() == WL_CONNECTED) ? WiFi.localIP().toString() : "";
  doc["ble"]     = bleClientConnected;
  doc["fb"]      = (!fbIdToken.isEmpty() && !cfgFbUid.isEmpty());
  doc["setupap"] = setupApActive;
  doc["pollms"]  = cfgPollMs;

  JsonObject devs = doc["devices"].to<JsonObject>();
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    devs[RELAYS[i].deviceId] = RELAYS[i].state ? "on" : "off";
  }

  String out;
  serializeJson(doc, out);
  return out;
}

void notifyBleStatus() {
  if (!bleTxChar) return;
  String json = buildStatusJson();
  bleTxChar->setValue(json.c_str());
  if (bleClientConnected) {
    bleTxChar->notify();
  }
}

void executeIrRfCommand(const char* protocol, const char* codeStr, int bits) {
#if ENABLE_IR_RF
  if (!protocol || !codeStr || strlen(codeStr) == 0) return;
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
#else
  (void)protocol;
  (void)codeStr;
  (void)bits;
#endif
}

int httpRequest(
  const String& method,
  const String& url,
  const String& payload,
  String& responseOut,
  const String& contentType = "application/json",
  const String& bearerToken = "",
  bool includeApiKey = false
) {
  if (WiFi.status() != WL_CONNECTED || url.isEmpty()) return -1;

  HTTPClient http;
  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  bool isHttps = url.startsWith("https://");

  bool begun = false;
  if (isHttps) {
    secureClient.setInsecure();
    begun = http.begin(secureClient, url);
  } else {
    begun = http.begin(plainClient, url);
  }
  if (!begun) return -2;

  http.setTimeout(6000);
  if (includeApiKey && !cfgApiKey.isEmpty()) {
    http.addHeader("X-Api-Key", cfgApiKey);
  }
  if (!bearerToken.isEmpty()) {
    http.addHeader("Authorization", "Bearer " + bearerToken);
  }
  if (payload.length() > 0 && !contentType.isEmpty()) {
    http.addHeader("Content-Type", contentType);
  }

  int code = -1;
  if (method == "GET") {
    code = http.GET();
  } else if (method == "POST") {
    code = http.POST(payload);
  } else if (method == "PUT") {
    code = http.PUT(payload);
  } else if (method == "PATCH") {
    code = http.PATCH(payload);
  }

  if (code > 0) {
    responseOut = http.getString();
  }
  http.end();
  return code;
}

String urlEncodeComponent(const String& s) {
  String encoded;
  const char* hex = "0123456789ABCDEF";
  for (size_t i = 0; i < s.length(); i++) {
    unsigned char c = static_cast<unsigned char>(s[i]);
    if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') {
      encoded += static_cast<char>(c);
    } else {
      encoded += '%';
      encoded += hex[(c >> 4) & 0x0F];
      encoded += hex[c & 0x0F];
    }
  }
  return encoded;
}

bool ensureFirebaseToken() {
  if (WiFi.status() != WL_CONNECTED) return false;
  if (cfgFbRefreshToken.isEmpty() || cfgFbApiKey.isEmpty()) return false;

  unsigned long now = millis();
  if (!fbIdToken.isEmpty() && static_cast<long>(fbTokenExpiresMs - now) > 120000L) {
    return true;
  }

  String url = "https://securetoken.googleapis.com/v1/token?key=" + cfgFbApiKey;
  String body = "grant_type=refresh_token&refresh_token=" + urlEncodeComponent(cfgFbRefreshToken);
  String resp;
  int code = httpRequest("POST", url, body, resp, "application/x-www-form-urlencoded");
  if (code == 200) {
    JsonDocument doc;
    if (!deserializeJson(doc, resp)) {
      String nextToken = doc["id_token"] | "";
      String uid = doc["user_id"] | "";
      long expiresIn = doc["expires_in"] | 3600L;
      if (!nextToken.isEmpty()) {
        fbIdToken = nextToken;
        unsigned long ttlMs = (expiresIn > 300 ? static_cast<unsigned long>(expiresIn - 120) : 1800UL) * 1000UL;
        fbTokenExpiresMs = millis() + ttlMs;
        if (cfgFbUid.isEmpty() && !uid.isEmpty()) {
          cfgFbUid = uid;
          prefs.putString("fbuid", cfgFbUid);
        }
        Serial.println("[FB AUTH] Da lam moi ID Token thanh cong");
        return true;
      }
    }
  } else {
    Serial.printf("[FB AUTH] Loi HTTP %d\n", code);
  }
  fbIdToken = "";
  fbTokenExpiresMs = 0;
  return false;
}

String firestoreBaseDocsUrl() {
  return "https://firestore.googleapis.com/v1/projects/" + cfgFbProject +
         "/databases/" + cfgFbDatabase + "/documents";
}

String firestoreDbPath() {
  return "projects/" + cfgFbProject + "/databases/" + cfgFbDatabase + "/documents";
}

void reportSignal(const char* protocol, const String& codeHex, int bits) {
  if (bleClientConnected && bleTxChar) {
    JsonDocument bleDoc;
    bleDoc["event"] = "signal";
    bleDoc["protocol"] = protocol;
    bleDoc["code"] = codeHex;
    bleDoc["bits"] = bits;
    String s;
    serializeJson(bleDoc, s);
    bleTxChar->setValue(s.c_str());
    bleTxChar->notify();
  }

  if (WiFi.status() == WL_CONNECTED && cfgMode == "vps" &&
      !cfgVpsUrl.isEmpty() && cfgVpsUrl != "http://IP_VPS/home") {
    JsonDocument doc;
    doc["node_id"] = NODE_ID;
    doc["protocol"] = protocol;
    doc["code"] = codeHex;
    doc["bits"] = bits;
    String body;
    serializeJson(doc, body);
    String resp;
    int status = httpRequest("POST", cfgVpsUrl + "/api/hardware/report", body, resp, "application/json", "", true);
    Serial.printf("[VPS REPORT] %s %s (%d bit) -> HTTP %d\n", protocol, codeHex.c_str(), bits, status);
  } else {
    Serial.printf("[SIGNAL] %s %s (%d bit)\n", protocol, codeHex.c_str(), bits);
  }
}

void pushRelayStateToNetwork(const char* id, bool on) {
  if (WiFi.status() != WL_CONNECTED) return;
  String resp;

  if (cfgMode == "firebase") {
    if (!ensureFirebaseToken() || cfgFbUid.isEmpty()) return;

    JsonDocument doc;
    JsonArray writes = doc["writes"].to<JsonArray>();
    JsonObject w = writes.add<JsonObject>();
    JsonObject upd = w["update"].to<JsonObject>();
    upd["name"] = firestoreDbPath() + "/users/" + cfgFbUid + "/devices/" + String(id);
    upd["fields"]["state"]["stringValue"] = on ? "on" : "off";

    JsonArray maskPaths = w["updateMask"]["fieldPaths"].to<JsonArray>();
    maskPaths.add("state");

    JsonArray transforms = w["updateTransforms"].to<JsonArray>();
    JsonObject tf = transforms.add<JsonObject>();
    tf["fieldPath"] = "updatedAt";
    tf["setToServerValue"] = "REQUEST_TIME";

    w["currentDocument"]["exists"] = true;

    String body;
    serializeJson(doc, body);
    int code = httpRequest("POST", firestoreBaseDocsUrl() + ":commit", body, resp, "application/json", fbIdToken);
    if (code == 401) {
      fbIdToken = "";
    }
    Serial.printf("[FB PUSH] %s -> %s (HTTP %d)\n", id, on ? "ON" : "OFF", code);
  } else if (!cfgVpsUrl.isEmpty() && cfgVpsUrl != "http://IP_VPS/home") {
    String url = cfgVpsUrl + "/api/hardware/report";
    JsonDocument doc;
    doc["node_id"] = NODE_ID;
    doc["device_id"] = id;
    doc["state"] = on ? "on" : "off";
    String body;
    serializeJson(doc, body);
    httpRequest("POST", url, body, resp, "application/json", "", true);
  }
}

bool hasValidWifiConfig() {
  return !cfgWifiSsid.isEmpty() && cfgWifiSsid != "TEN_WIFI_CUA_BAN";
}

bool needsProvisioning() {
  if (!hasValidWifiConfig()) return true;
  if (cfgMode == "firebase" && cfgFbRefreshToken.isEmpty()) return true;
  return false;
}

bool parsePairBundle(String code, String& outUid, String& outToken) {
  code.trim();
  if (code.startsWith("MTMN1.")) {
    String rest = code.substring(6);
    int dot = rest.indexOf('.');
    if (dot <= 0) return false;
    outUid = rest.substring(0, dot);
    outToken = rest.substring(dot + 1);
    outUid.trim();
    outToken.trim();
    return !outUid.isEmpty() && !outToken.isEmpty();
  }
  int pipeIdx = code.indexOf('|');
  if (pipeIdx > 0) {
    outUid = code.substring(0, pipeIdx);
    outToken = code.substring(pipeIdx + 1);
    outUid.trim();
    outToken.trim();
    return !outUid.isEmpty() && !outToken.isEmpty();
  }
  return false;
}

String htmlEscape(const String& s) {
  String out;
  out.reserve(s.length() + 8);
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '&') out += "&amp;";
    else if (c == '<') out += "&lt;";
    else if (c == '>') out += "&gt;";
    else if (c == '"') out += "&quot;";
    else if (c == '\'') out += "&#39;";
    else out += c;
  }
  return out;
}

void startWiFiConnection() {
  if (!hasValidWifiConfig()) {
    return;
  }
  WiFi.mode(setupApActive ? WIFI_AP_STA : WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(cfgWifiSsid.c_str(), cfgWifiPass.c_str());
  // Giảm nhẹ công suất phát giúp ESP32-C3 Super Mini bắt WiFi ổn định, tránh sụt áp
  WiFi.setTxPower(WIFI_POWER_11dBm);
  wifiConnecting = true;
  lastWifiAttemptMs = millis();
  Serial.printf("[WiFi] Dang ket noi toi '%s'...\n", cfgWifiSsid.c_str());
}

void stopSetupAp() {
  if (!setupApActive) return;
  setupDns.stop();
  setupServer.stop();
  WiFi.softAPdisconnect(true);
  setupApActive = false;
  setupApStopAtMs = 0;
  if (hasValidWifiConfig()) {
    WiFi.mode(WIFI_STA);
    WiFi.setTxPower(WIFI_POWER_11dBm);
  }
  Serial.println("[SETUP AP] Da tat WiFi cai dat MTMN-SMART-SETUP");
  notifyBleStatus();
}

void sendPortalPage() {
  String currentSsid = hasValidWifiConfig() ? htmlEscape(cfgWifiSsid) : "";
  String currentUid = htmlEscape(cfgFbUid);
  String html = F(
    "<!doctype html><html lang='vi'><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>Cài đặt MÁY TÍNH MŨI NÉ SMART</title>"
    "<style>"
    "*{box-sizing:border-box}body{margin:0;background:#070a0f;color:#eef2f6;font-family:system-ui,-apple-system,sans-serif;padding:16px}"
    ".card{max-width:440px;margin:0 auto;background:#10161e;border:1px solid #232f3e;border-radius:18px;padding:18px}"
    "h1{font-size:17px;margin:0 0 4px;color:#fff}p{font-size:12.5px;color:#8b9bb0;margin:0 0 14px;line-height:1.45}"
    "label{display:block;font-size:12px;font-weight:600;color:#cbd5e1;margin:12px 0 5px}"
    "input,select,textarea{width:100%;background:#090d12;color:#fff;border:1px solid #232f3e;border-radius:10px;padding:11px 12px;font-size:14px}"
    "textarea{min-height:74px;font-family:monospace;font-size:12px}"
    ".row{display:flex;gap:8px;align-items:center}.btn{width:100%;margin-top:16px;background:#f59e0b;color:#090d12;border:0;border-radius:11px;padding:13px;font-size:14px;font-weight:800;cursor:pointer}"
    ".scan{background:#151d28;color:#e2e8f0;border:1px solid #2c3a4e;border-radius:10px;padding:10px 12px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}"
    ".hint{font-size:11px;color:#8b9bb0;margin-top:4px}"
    "</style></head><body><div class='card'>"
    "<h1>MÁY TÍNH MŨI NÉ SMART</h1>"
    "<p>Kết nối ESP32-C3 Super Mini vào WiFi nhà bạn và tài khoản Firebase.</p>"
    "<form method='POST' action='/save'>"
    "<label>1. Chọn WiFi nhà bạn (băng tần 2.4GHz)</label>"
    "<div class='row'><select id='netSelect' onchange='pickSsid(this.value)'><option value=''>Đang quét WiFi...</option></select>"
    "<button type='button' class='scan' onclick='scanWifi()'>Quét lại</button></div>"
    "<label>Tên WiFi (SSID)</label>"
    "<input id='ssid' name='ssid' required value='");
  html += currentSsid;
  html += F("' placeholder='Nhập hoặc chọn tên WiFi'>");
  html += F(
    "<label>Mật khẩu WiFi</label>"
    "<input name='pass' type='password' placeholder='Nhập mật khẩu WiFi (để trống nếu không đổi)'>"
    "<label>2. Mã ghép đôi từ Web/App (MTMN1....)</label>"
    "<textarea name='paircode' placeholder='Mở Web hoặc App → Ghép đôi ESP32 → bấm Chép Mã ghép đôi nhanh rồi dán vào đây'></textarea>"
    "<div class='hint'>Hoặc nếu giữ tài khoản cũ");
  if (!currentUid.isEmpty()) {
    html += " (" + currentUid.substring(0, currentUid.length() > 8 ? 8 : currentUid.length()) + "...)";
  }
  html += F(
    ", có thể để trống ô Mã ghép đôi.</div>"
    "<button class='btn' type='submit'>Lưu &amp; Kết nối ngay</button>"
    "</form></div>"
    "<script>"
    "function pickSsid(v){if(v)document.getElementById('ssid').value=v;}"
    "async function scanWifi(){const sel=document.getElementById('netSelect');sel.innerHTML='<option value=\"\">Đang quét...</option>';"
    "try{const r=await fetch('/scan');const list=await r.json();"
    "sel.innerHTML='<option value=\"\">-- Chọn mạng WiFi --</option>';"
    "list.forEach(n=>{const o=document.createElement('option');o.value=n.ssid;o.textContent=n.ssid+' ('+n.rssi+' dBm)';sel.appendChild(o);});"
    "}catch(e){sel.innerHTML='<option value=\"\">Không quét được, tự gõ SSID bên dưới</option>';}}"
    "scanWifi();"
    "</script></body></html>");
  setupServer.send(200, "text/html; charset=utf-8", html);
}

void handlePortalScan() {
  int count = WiFi.scanNetworks();
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();
  for (int i = 0; i < count && i < 20; i++) {
    String s = WiFi.SSID(i);
    if (s.isEmpty()) continue;
    bool dup = false;
    for (JsonObject existing : arr) {
      if (s.equals((const char*)(existing["ssid"] | ""))) {
        dup = true;
        break;
      }
    }
    if (dup) continue;
    JsonObject obj = arr.add<JsonObject>();
    obj["ssid"] = s;
    obj["rssi"] = WiFi.RSSI(i);
    obj["enc"] = (WiFi.encryptionType(i) != WIFI_AUTH_OPEN);
  }
  WiFi.scanDelete();
  String out;
  serializeJson(doc, out);
  setupServer.send(200, "application/json", out);
}

void handlePortalSave() {
  String ssid = setupServer.arg("ssid");
  String pass = setupServer.arg("pass");
  String pair = setupServer.arg("paircode");
  ssid.trim();
  pair.trim();

  if (ssid.isEmpty()) {
    setupServer.send(400, "text/html; charset=utf-8",
      "<html><body style='background:#070a0f;color:#fecaca;font-family:sans-serif;padding:24px'>"
      "<h2>Thiếu tên WiFi</h2><p>Vui lòng quay lại và nhập tên WiFi.</p>"
      "<a href='/' style='color:#f59e0b'>Quay lại</a></body></html>");
    return;
  }

  cfgWifiSsid = ssid;
  prefs.putString("ssid", cfgWifiSsid);
  if (!pass.isEmpty()) {
    cfgWifiPass = pass;
    prefs.putString("pass", cfgWifiPass);
  }

  if (!pair.isEmpty()) {
    String pUid, pTok;
    if (parsePairBundle(pair, pUid, pTok)) {
      cfgFbUid = pUid;
      cfgFbRefreshToken = pTok;
      cfgMode = "firebase";
      prefs.putString("mode", cfgMode);
      prefs.putString("fbuid", cfgFbUid);
      prefs.putString("fbtok", cfgFbRefreshToken);
      fbIdToken = "";
      fbTokenExpiresMs = 0;
    } else {
      cfgFbRefreshToken = pair;
      cfgMode = "firebase";
      prefs.putString("mode", cfgMode);
      prefs.putString("fbtok", cfgFbRefreshToken);
      fbIdToken = "";
      fbTokenExpiresMs = 0;
    }
  }

  String safeSsid = htmlEscape(cfgWifiSsid);
  String okHtml =
    "<!doctype html><html lang='vi'><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>Đã lưu cấu hình</title></head>"
    "<body style='margin:0;background:#070a0f;color:#eef2f6;font-family:system-ui,sans-serif;padding:24px'>"
    "<div style='max-width:420px;margin:20px auto;background:#10161e;border:1px solid #1d6e52;border-radius:16px;padding:20px'>"
    "<h2 style='color:#34d399;margin-top:0'>Đã lưu cấu hình!</h2>"
    "<p style='line-height:1.5;color:#cbd5e1'>ESP32-C3 Super Mini đang kết nối vào WiFi <b>" + safeSsid + "</b> và đồng bộ Firebase.</p>"
    "<p style='line-height:1.5;color:#9fb0c3;font-size:13px'>Khi đèn LED xanh trên mạch <b>sáng đứng liên tục</b> (khoảng 5–10 giây), hãy đóng trang này và điều khiển trên Web hoặc App điện thoại.</p>"
    "</div></body></html>";
  setupServer.send(200, "text/html; charset=utf-8", okHtml);

  Serial.printf("[SETUP AP] Da luu WiFi '%s' tu Captive Portal\n", cfgWifiSsid.c_str());
  WiFi.disconnect(false, false);
  startWiFiConnection();
  setupApStopAtMs = millis() + 45000UL;
  notifyBleStatus();
}

void startSetupAp() {
  if (setupApActive) return;
  WiFi.mode(WIFI_AP_STA);
  IPAddress apIp(192, 168, 4, 1);
  WiFi.softAPConfig(apIp, apIp, IPAddress(255, 255, 255, 0));
  WiFi.softAP(SETUP_AP_SSID);
  WiFi.setTxPower(WIFI_POWER_11dBm);

  setupDns.start(53, "*", apIp);
  setupServer.on("/", HTTP_GET, sendPortalPage);
  setupServer.on("/scan", HTTP_GET, handlePortalScan);
  setupServer.on("/save", HTTP_POST, handlePortalSave);
  setupServer.onNotFound(sendPortalPage);
  setupServer.begin();

  setupApActive = true;
  setupApStartedMs = millis();
  setupApStopAtMs = 0;
  Serial.printf("[SETUP AP] Dang phat WiFi cai dat '%s' -> mo http://192.168.4.1\n", SETUP_AP_SSID);
  notifyBleStatus();
}

void pollNetwork() {
  if (WiFi.status() != WL_CONNECTED) return;

  String resp;
  if (cfgMode == "firebase") {
    if (!ensureFirebaseToken() || cfgFbUid.isEmpty()) return;

    String url = firestoreBaseDocsUrl() + "/users/" + cfgFbUid + "/devices?pageSize=50";
    int status = httpRequest("GET", url, "", resp, "", fbIdToken);
    if (status == 401) {
      fbIdToken = "";
      return;
    }
    if (status == 200) {
      JsonDocument filter;
      filter["documents"][0]["name"] = true;
      filter["documents"][0]["fields"]["state"]["stringValue"] = true;

      JsonDocument doc;
      if (!deserializeJson(doc, resp, DeserializationOption::Filter(filter))) {
        bool changed = false;
        JsonArray documents = doc["documents"].as<JsonArray>();
        for (JsonObject d : documents) {
          String fullName = d["name"] | "";
          int slashIdx = fullName.lastIndexOf('/');
          String id = slashIdx >= 0 ? fullName.substring(slashIdx + 1) : fullName;
          const char* st = d["fields"]["state"]["stringValue"] | "off";
          bool nextOn = strcmp(st, "on") == 0;
          for (size_t i = 0; i < RELAY_COUNT; i++) {
            if (id.equals(RELAYS[i].deviceId) && RELAYS[i].state != nextOn) {
              setRelayById(RELAYS[i].deviceId, nextOn, true);
              changed = true;
            }
          }
        }
        if (changed) notifyBleStatus();
      }
    } else if (status > 0) {
      Serial.printf("[FB POLL] HTTP %d\n", status);
    }
    return;
  }

  // Chế độ VPS cũ (server.py)
  if (cfgVpsUrl.isEmpty() || cfgVpsUrl == "http://IP_VPS/home") return;
  String url = cfgVpsUrl + "/api/hardware/state?node=" + NODE_ID;
  int status = httpRequest("GET", url, "", resp, "", "", true);
  if (status == 200) {
    JsonDocument doc;
    if (!deserializeJson(doc, resp)) {
      bool changed = false;
      JsonArray devices = doc["devices"].as<JsonArray>();
      for (JsonObject d : devices) {
        const char* id = d["id"] | "";
        const char* st = d["state"] | "off";
        bool nextOn = strcmp(st, "on") == 0;
        for (size_t i = 0; i < RELAY_COUNT; i++) {
          if (strcmp(RELAYS[i].deviceId, id) == 0 && RELAYS[i].state != nextOn) {
            setRelayById(id, nextOn, true);
            changed = true;
          }
        }
      }
      if (changed) notifyBleStatus();

      JsonArray cmds = doc["commands"].as<JsonArray>();
      for (JsonObject cmd : cmds) {
        executeIrRfCommand(cmd["protocol"] | "", cmd["code"] | "", cmd["bits"] | 32);
      }
    }
  } else if (status > 0) {
    Serial.printf("[VPS POLL] HTTP %d\n", status);
  }
}

// ======== XỬ LÝ LỆNH CHUNG TỪ USB SERIAL MONITOR HOẶC BLUETOOTH BLE ========
// Lệnh chữ ngắn gọn:
//   STATUS
//   WIFI TenWiFi|MatKhau
//   FBUID <uid>
//   FBTOKEN <token_ket_noi>
//   POLL <mili_giay>        (vd: POLL 5000 hoặc POLL 10000)
//   ON quat_phong_ngu | OFF quat_phong_ngu | TOGGLE den_phong_ngu
//   REBOOT | RESET
// Hoặc JSON:
//   {"cmd":"set","id":"quat_phong_ngu","on":true}
//   {"cmd":"toggle","id":"den_phong_ngu"}
//   {"cmd":"wifi","ssid":"TenWiFi","pass":"MatKhau"}
//   {"cmd":"config","mode":"firebase","fbuid":"...","fbtok":"...","pollms":5000}
void handleCommand(String raw, const char* origin) {
  raw.trim();
  if (raw.isEmpty()) return;
  Serial.printf("[%s RX] len=%u\n", origin, static_cast<unsigned>(raw.length()));

  if (raw.startsWith("{")) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, raw);
    if (err) {
      Serial.println("[CMD] JSON khong hop le");
      return;
    }
    const char* cmd = doc["cmd"] | "";

    if (strcmp(cmd, "set") == 0) {
      const char* id = doc["id"] | "";
      bool on = doc["on"] | false;
      if (setRelayById(id, on, true)) {
        pushRelayStateToNetwork(id, on);
        notifyBleStatus();
      }
    } else if (strcmp(cmd, "toggle") == 0) {
      const char* id = doc["id"] | "";
      if (toggleRelayById(id)) {
        for (size_t i = 0; i < RELAY_COUNT; i++) {
          if (strcmp(RELAYS[i].deviceId, id) == 0) {
            pushRelayStateToNetwork(id, RELAYS[i].state);
            break;
          }
        }
        notifyBleStatus();
      }
    } else if (strcmp(cmd, "status") == 0) {
      Serial.println(buildStatusJson());
      notifyBleStatus();
    } else if (strcmp(cmd, "wifi") == 0) {
      String ssid = doc["ssid"] | "";
      String pass = doc["pass"] | "";
      if (!ssid.isEmpty()) {
        cfgWifiSsid = ssid;
        cfgWifiPass = pass;
        prefs.putString("ssid", cfgWifiSsid);
        prefs.putString("pass", cfgWifiPass);
        WiFi.disconnect(false, false);
        startWiFiConnection();
        if (setupApActive) setupApStopAtMs = millis() + 45000UL;
        lastPollMs = 0;
        notifyBleStatus();
      }
    } else if (strcmp(cmd, "config") == 0) {
      if (!doc["mode"].isNull()) {
        cfgMode = String((const char*)(doc["mode"] | "firebase"));
        prefs.putString("mode", cfgMode);
      }
      if (!doc["fbproj"].isNull()) {
        cfgFbProject = String((const char*)(doc["fbproj"] | DEFAULT_FB_PROJECT));
        prefs.putString("fbproj", cfgFbProject);
      }
      if (!doc["fbdb"].isNull()) {
        cfgFbDatabase = String((const char*)(doc["fbdb"] | DEFAULT_FB_DATABASE));
        prefs.putString("fbdb", cfgFbDatabase);
      }
      if (!doc["fbkey"].isNull()) {
        cfgFbApiKey = String((const char*)(doc["fbkey"] | DEFAULT_FB_APIKEY));
        prefs.putString("fbkey", cfgFbApiKey);
      }
      if (!doc["fbuid"].isNull()) {
        cfgFbUid = String((const char*)(doc["fbuid"] | ""));
        cfgFbUid.trim();
        prefs.putString("fbuid", cfgFbUid);
      }
      if (!doc["fbtok"].isNull()) {
        cfgFbRefreshToken = String((const char*)(doc["fbtok"] | ""));
        cfgFbRefreshToken.trim();
        prefs.putString("fbtok", cfgFbRefreshToken);
        fbIdToken = "";
        fbTokenExpiresMs = 0;
      }
      if (!doc["pollms"].isNull()) {
        unsigned long nextPoll = doc["pollms"] | DEFAULT_POLL_MS;
        if (nextPoll < 2000UL) nextPoll = 2000UL;
        if (nextPoll > 300000UL) nextPoll = 300000UL;
        cfgPollMs = nextPoll;
        prefs.putULong("pollms", cfgPollMs);
      }
      if (!doc["vps"].isNull()) {
        cfgVpsUrl = String((const char*)(doc["vps"] | ""));
        cfgVpsUrl.trim();
        while (cfgVpsUrl.endsWith("/")) cfgVpsUrl.remove(cfgVpsUrl.length() - 1);
        prefs.putString("vps", cfgVpsUrl);
      }
      if (!doc["apikey"].isNull()) {
        cfgApiKey = String((const char*)(doc["apikey"] | ""));
        prefs.putString("apikey", cfgApiKey);
      }
      Serial.println("[CONFIG] Da luu cau hinh moi");
      notifyBleStatus();
    } else if (strcmp(cmd, "ir") == 0 || strcmp(cmd, "rf") == 0) {
      executeIrRfCommand(cmd, doc["code"] | "", doc["bits"] | 32);
    } else if (strcmp(cmd, "reboot") == 0) {
      delay(150);
      ESP.restart();
    }
    return;
  }

  // Lệnh văn bản đơn giản
  if (raw.equalsIgnoreCase("STATUS")) {
    Serial.println(buildStatusJson());
    notifyBleStatus();
  } else if (raw.equalsIgnoreCase("REBOOT")) {
    delay(150);
    ESP.restart();
  } else if (raw.equalsIgnoreCase("RESET")) {
    prefs.clear();
    Serial.println("[RESET] Da xoa cau hinh Flash, dang khoi dong lai...");
    delay(200);
    ESP.restart();
  } else if (raw.equalsIgnoreCase("SETUPAP")) {
    startSetupAp();
  } else if (raw.startsWith("PAIR ") || raw.startsWith("pair ")) {
    String bundle = raw.substring(5);
    String pUid, pTok;
    if (parsePairBundle(bundle, pUid, pTok)) {
      cfgFbUid = pUid;
      cfgFbRefreshToken = pTok;
      cfgMode = "firebase";
      prefs.putString("mode", cfgMode);
      prefs.putString("fbuid", cfgFbUid);
      prefs.putString("fbtok", cfgFbRefreshToken);
      fbIdToken = "";
      fbTokenExpiresMs = 0;
      Serial.println("[CONFIG] Da ghep doi nhanh UID + Token Firebase");
      lastPollMs = 0;
      notifyBleStatus();
    }
  } else if (raw.startsWith("ON ") || raw.startsWith("on ")) {
    String id = raw.substring(3);
    id.trim();
    if (setRelayById(id.c_str(), true, true)) {
      pushRelayStateToNetwork(id.c_str(), true);
      notifyBleStatus();
    }
  } else if (raw.startsWith("OFF ") || raw.startsWith("off ")) {
    String id = raw.substring(4);
    id.trim();
    if (setRelayById(id.c_str(), false, true)) {
      pushRelayStateToNetwork(id.c_str(), false);
      notifyBleStatus();
    }
  } else if (raw.startsWith("TOGGLE ") || raw.startsWith("toggle ")) {
    String id = raw.substring(7);
    id.trim();
    if (toggleRelayById(id.c_str())) {
      for (size_t i = 0; i < RELAY_COUNT; i++) {
        if (strcmp(RELAYS[i].deviceId, id.c_str()) == 0) {
          pushRelayStateToNetwork(id.c_str(), RELAYS[i].state);
          break;
        }
      }
      notifyBleStatus();
    }
  } else if (raw.startsWith("WIFI ") || raw.startsWith("wifi ")) {
    String body = raw.substring(5);
    int sep = body.indexOf('|');
    if (sep > 0) {
      cfgWifiSsid = body.substring(0, sep);
      cfgWifiSsid.trim();
      cfgWifiPass = body.substring(sep + 1);
      cfgWifiPass.trim();
      prefs.putString("ssid", cfgWifiSsid);
      prefs.putString("pass", cfgWifiPass);
      WiFi.disconnect(false, false);
      startWiFiConnection();
      if (setupApActive) setupApStopAtMs = millis() + 45000UL;
      notifyBleStatus();
    }
  } else if (raw.startsWith("FBUID ") || raw.startsWith("fbuid ")) {
    cfgFbUid = raw.substring(6);
    cfgFbUid.trim();
    cfgMode = "firebase";
    prefs.putString("mode", cfgMode);
    prefs.putString("fbuid", cfgFbUid);
    Serial.println("[CONFIG] Da luu User UID");
    notifyBleStatus();
  } else if (raw.startsWith("FBTOKEN ") || raw.startsWith("fbtoken ")) {
    cfgFbRefreshToken = raw.substring(8);
    cfgFbRefreshToken.trim();
    cfgMode = "firebase";
    prefs.putString("mode", cfgMode);
    prefs.putString("fbtok", cfgFbRefreshToken);
    fbIdToken = "";
    fbTokenExpiresMs = 0;
    Serial.println("[CONFIG] Da luu Token ket noi Firebase");
    notifyBleStatus();
  } else if (raw.startsWith("POLL ") || raw.startsWith("poll ")) {
    unsigned long ms = static_cast<unsigned long>(raw.substring(5).toInt());
    if (ms < 2000UL) ms = 2000UL;
    if (ms > 300000UL) ms = 300000UL;
    cfgPollMs = ms;
    prefs.putULong("pollms", cfgPollMs);
    Serial.printf("[CONFIG] Chu ky hoi Firestore: %lu ms\n", cfgPollMs);
    notifyBleStatus();
  }
}

class MtmnBleServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    bleClientConnected = true;
    Serial.println("[BLE] Dien thoai da ket noi");
  }
  void onDisconnect(BLEServer* server) override {
    bleClientConnected = false;
    bleShouldRestartAdv = true;
    Serial.println("[BLE] Dien thoai ngat ket noi -> mo lai quang ba");
  }
};

class MtmnBleRxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) override {
    String chunk = pCharacteristic->getValue();
    if (!chunk.isEmpty()) {
      portENTER_CRITICAL(&bleMux);
      if (bleIsrRxQueue.length() + chunk.length() < 2048) {
        bleIsrRxQueue += chunk;
      }
      portEXIT_CRITICAL(&bleMux);
    }
  }
};

void setupBle() {
  BLEDevice::init(BLE_DEVICE_NAME);
  BLEDevice::setMTU(517);
  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new MtmnBleServerCallbacks());

  BLEService* service = bleServer->createService(BLE_SERVICE_UUID);

  BLECharacteristic* rxChar = service->createCharacteristic(
    BLE_RX_CHAR_UUID,
    BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  rxChar->setCallbacks(new MtmnBleRxCallbacks());

  bleTxChar = service->createCharacteristic(
    BLE_TX_CHAR_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  bleTxChar->addDescriptor(new BLE2902());
  bleTxChar->setValue(buildStatusJson().c_str());

  service->start();

  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(BLE_SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->setMinPreferred(0x06);
  advertising->setMinPreferred(0x12);
  BLEDevice::startAdvertising();
  Serial.printf("[BLE] Dang phat Bluetooth: %s\n", BLE_DEVICE_NAME);
}

void handleBootButton(unsigned long now) {
  if (now < 2000) return; // Tránh nhiễu ngay lúc khởi động
  bool isLow = (digitalRead(PIN_BOOT_BTN) == LOW);
  if (isLow && !btnPrevLow) {
    btnDownMs = now;
    btnApHandled = false;
    btnResetHandled = false;
  } else if (isLow && !btnApHandled && (now - btnDownMs >= 2500)) {
    btnApHandled = true;
    Serial.println("[BTN] Giu nut BOOT 2.5s -> Bat WiFi cai dat MTMN-SMART-SETUP");
    startSetupAp();
  } else if (isLow && !btnResetHandled && (now - btnDownMs >= 6500)) {
    btnResetHandled = true;
    Serial.println("[BTN] Giu nut BOOT 6.5s -> Xoa cau hinh & khoi dong lai");
    prefs.clear();
    delay(200);
    ESP.restart();
  } else if (!isLow && btnPrevLow && !btnApHandled && !btnResetHandled && (now - btnDownMs >= 50)) {
    // Bấm nhanh nút BOOT -> đảo trạng thái Relay 1
    const char* firstId = RELAYS[0].deviceId;
    if (toggleRelayById(firstId)) {
      pushRelayStateToNetwork(firstId, RELAYS[0].state);
      notifyBleStatus();
    }
  }
  btnPrevLow = isLow;
}

void handleSerialInput() {
  while (Serial.available() > 0) {
    char c = static_cast<char>(Serial.read());
    if (c == '\r') continue;
    if (c == '\n') {
      String line = serialLineBuf;
      serialLineBuf = "";
      handleCommand(line, "USB");
    } else if (serialLineBuf.length() < 1500) {
      serialLineBuf += c;
    }
  }
}

void processBleStream(unsigned long now) {
  String incoming;
  portENTER_CRITICAL(&bleMux);
  if (!bleIsrRxQueue.isEmpty()) {
    incoming = bleIsrRxQueue;
    bleIsrRxQueue = "";
  }
  portEXIT_CRITICAL(&bleMux);

  if (!incoming.isEmpty()) {
    bleStreamBuf += incoming;
    bleLastRxMs = now;
  }

  int nlIdx = bleStreamBuf.indexOf('\n');
  while (nlIdx >= 0) {
    String line = bleStreamBuf.substring(0, nlIdx);
    bleStreamBuf.remove(0, nlIdx + 1);
    line.replace("\r", "");
    handleCommand(line, "BLE");
    nlIdx = bleStreamBuf.indexOf('\n');
  }

  // Tương thích ngược với app như nRF Connect gửi lệnh đơn không kèm '\n'
  if (!bleStreamBuf.isEmpty() && (now - bleLastRxMs >= 180)) {
    String line = bleStreamBuf;
    bleStreamBuf = "";
    line.replace("\r", "");
    handleCommand(line, "BLE");
  }
}

void setupTouchButtons() {
#if ENABLE_TOUCH_BUTTONS
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    pinMode(TOUCH_BTNS[i].gpio, TOUCH_ACTIVE_HIGH ? INPUT_PULLDOWN : INPUT_PULLUP);
    TOUCH_BTNS[i].lastRaw = false;
    TOUCH_BTNS[i].stableActive = false;
    TOUCH_BTNS[i].lastChangeMs = 0;
    TOUCH_BTNS[i].lastToggleMs = 0;
  }
#endif
}

void handleTouchButtons(unsigned long now) {
#if ENABLE_TOUCH_BUTTONS
  if (now < 1500) return; // Chờ TTP223 tự cân bằng điện dung 0.5-1.5s lúc mới cấp nguồn
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    TouchButtonState& tb = TOUCH_BTNS[i];
    if (tb.relayIndex >= RELAY_COUNT) continue;
    int rawLevel = digitalRead(tb.gpio);
    bool active = TOUCH_ACTIVE_HIGH ? (rawLevel == HIGH) : (rawLevel == LOW);
    if (active != tb.lastRaw) {
      tb.lastRaw = active;
      tb.lastChangeMs = now;
    }
    if ((now - tb.lastChangeMs >= 45) && (active != tb.stableActive)) {
      tb.stableActive = active;
      if (active && (now - tb.lastToggleMs >= 250)) {
        tb.lastToggleMs = now;
        const char* devId = RELAYS[tb.relayIndex].deviceId;
        if (toggleRelayById(devId)) {
          Serial.printf("[TOUCH] Nut %u -> %s: %s\n",
                        static_cast<unsigned>(i + 1),
                        devId,
                        RELAYS[tb.relayIndex].state ? "ON" : "OFF");
          pushRelayStateToNetwork(devId, RELAYS[tb.relayIndex].state);
          notifyBleStatus();
        }
      }
    }
  }
#else
  (void)now;
#endif
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_STATUS_LED, OUTPUT);
  setStatusLed(false);
  pinMode(PIN_BOOT_BTN, INPUT_PULLUP);

  loadConfigAndRelays();
  setupTouchButtons();

#if ENABLE_IR_RF
  irrecv.enableIRIn();
  irsend.begin();
  rfSwitch.enableReceive(digitalPinToInterrupt(PIN_RF_RX));
  rfSwitch.enableTransmit(PIN_RF_TX);
#endif

  setupBle();
  if (needsProvisioning()) {
    startSetupAp();
  }
  startWiFiConnection();

  Serial.println("[READY] ESP32-C3 Super Mini san sang! BLE: MTMN-SMART | AP: MTMN-SMART-SETUP");
}

void loop() {
  unsigned long now = millis();

  updateStatusLed(now);
  handleBootButton(now);
  handleTouchButtons(now);
  handleSerialInput();

  if (setupApActive) {
    setupDns.processNextRequest();
    setupServer.handleClient();

    bool connectedAndReady = (WiFi.status() == WL_CONNECTED) &&
      (cfgMode != "firebase" || (!fbIdToken.isEmpty() && !cfgFbUid.isEmpty()));
    if (setupApStopAtMs != 0 && static_cast<long>(now - setupApStopAtMs) >= 0 && connectedAndReady) {
      stopSetupAp();
    } else if (!needsProvisioning() && connectedAndReady && (now - setupApStartedMs >= 180000UL)) {
      stopSetupAp();
    }
  }

  // 1. Khởi động lại quảng bá BLE sau khi điện thoại ngắt kết nối
  if (bleShouldRestartAdv) {
    bleShouldRestartAdv = false;
    delay(150);
    BLEDevice::startAdvertising();
  }

  // 2. Xử lý lệnh BLE (hỗ trợ ghép gói MTU nhỏ kết thúc bằng '\n' hoặc lệnh đơn)
  processBleStream(now);

  // 3. Theo dõi WiFi không chặn
  if (WiFi.status() == WL_CONNECTED) {
    if (wifiConnecting) {
      wifiConnecting = false;
      lastPollMs = 0;
      Serial.printf("[WiFi] Da ket noi: %s\n", WiFi.localIP().toString().c_str());
      notifyBleStatus();
    }
  } else if (now - lastWifiAttemptMs >= WIFI_RETRY_MS) {
    startWiFiConnection();
  }

#if ENABLE_IR_RF
  // 4. Thu mã hồng ngoại IR
  if (irrecv.decode(&irResults)) {
    if (now - lastSignalMs > SIGNAL_DEBOUNCE_MS && irResults.value != UINT64_MAX) {
      lastSignalMs = now;
      String hexCode = "0x" + uint64ToString(irResults.value, 16);
      reportSignal("ir", hexCode, irResults.bits);
    }
    irrecv.resume();
  }

  // 5. Thu mã RF 433MHz
  if (rfSwitch.available()) {
    unsigned long rfVal = rfSwitch.getReceivedValue();
    unsigned int rfBits = rfSwitch.getReceivedBitlength();
    if (rfVal != 0 && now - lastSignalMs > SIGNAL_DEBOUNCE_MS) {
      lastSignalMs = now;
      reportSignal("rf", String(rfVal), static_cast<int>(rfBits));
    }
    rfSwitch.resetAvailable();
  }
#endif

  // 6. Đồng bộ trạng thái từ Cloud Firestore hoặc VPS khi có WiFi
  if (WiFi.status() == WL_CONNECTED && now - lastPollMs >= cfgPollMs) {
    lastPollMs = now;
    pollNetwork();
  }
}
