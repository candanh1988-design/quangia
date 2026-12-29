/*
 * MTMN SMART — Firmware tinh gọn dành riêng cho ESP32-C3 Super Mini
 * (2 Relay + 2 Nút cảm ứng TTP223 vật lý, hoạt động độc lập ngay cả khi mất mạng)
 *
 * Sơ đồ chân phần cứng CỐ ĐỊNH (an toàn tuyệt đối, không xung đột Boot/Flash/USB):
 *   - Relay 1 (k1):           GPIO 3 (Active LOW — Relay Opto cách ly)
 *   - Relay 2 (k2):           GPIO 4 (Active LOW — Relay Opto cách ly)
 *   - Cảm ứng TTP223 #1:      GPIO 5 (Active HIGH) -> Chạm ngắn: đảo Relay 1 (k1) | Giữ 5s: tắt/mở 2 relay báo hiệu & khôi phục cài đặt WiFi/BLE
 *   - Cảm ứng TTP223 #2:      GPIO 6 (Active HIGH) -> Chạm ngắn: đảo Relay 2 (k2) | Giữ 5s: tắt/mở 2 relay báo hiệu & khôi phục cài đặt WiFi/BLE
 *   - Đèn LED báo trạng thái: GPIO 8 (Active LOW — nháy nhanh tìm WiFi, nháy chậm khi có mạng, nháy 180ms khi bấm nút)
 *   - Nút BOOT trên mạch:     GPIO 9 (Bấm nhanh: đảo Relay 1; Giữ 2.5s: mở WiFi & BLE cài đặt; Giữ 6.5s: khôi phục & xóa cấu hình)
 *   - Cổng USB Serial CDC:    GPIO 18 / 19
 *
 * Tính năng chống mất đồng bộ khi mất mạng (relayDirty flag):
 *   - Khi mất mạng hoặc chưa có WiFi: bấm cảm ứng TTP223 đảo Relay ngay tức thì (0ms trễ, không chờ HTTP).
 *   - Lưu trạng thái và cờ dirty vào Flash NVS.
 *   - Ngay khi có mạng WiFi & Firebase trở lại: ESP32 ưu tiên đẩy trạng thái công tắc vật lý lên Firestore trước,
 *     tránh bị app ghi đè ngược về trạng thái cũ.
 *
 * Tiết kiệm dòng, nhiệt độ & ổn định kết nối:
 *   - WiFi Modem Sleep bật (bắt buộc để WiFi + BLE chạy ổn định cùng nhau và giảm nhiệt).
 *   - Bluetooth BLE tự động tắt hoàn toàn sau khi đã kết nối ổn định với app và Firebase.
 *   - Công suất WiFi 13dBm & BLE +3dBm cân bằng tầm phủ sóng và nhiệt độ mạch.
 *
 * Thiết lập trong Arduino IDE (menu Tools):
 *   - Board:            ESP32C3 Dev Module
 *   - USB CDC On Boot:  Enabled
 *   - Partition Scheme: Huge APP (3MB No OTA/1MB SPIFFS) hoặc Default (2MB)
 *   - Flash Mode:       DIO
 *   - Upload Speed:     921600 (hoặc 460800)
 *
 * Thư viện Arduino cần cài:
 *   - ArduinoJson (>= 7.x)
 */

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

// ======== SƠ ĐỒ CHÂN CỐ ĐỊNH ========
constexpr int PIN_RELAY_1     = 3; // GPIO 3
constexpr int PIN_RELAY_2     = 4; // GPIO 4
constexpr int PIN_TOUCH_1     = 5; // GPIO 5 (TTP223 #1)
constexpr int PIN_TOUCH_2     = 6; // GPIO 6 (TTP223 #2)
constexpr int PIN_STATUS_LED  = 8; // GPIO 8 (LED xanh trên mạch ESP32-C3 Super Mini)
constexpr int PIN_BOOT_BTN    = 9; // GPIO 9 (Nút BOOT vật lý trên mạch)

constexpr bool RELAY_ACTIVE_LOW = true;
constexpr bool LED_ACTIVE_LOW   = true;
constexpr bool TOUCH_ACTIVE_HIGH = true;

// ======== CẤU HÌNH MẶC ĐỊNH ========
const char* SETUP_AP_SSID           = "MTMN-SMART-SETUP";
const char* BLE_DEVICE_NAME         = "MTMN-SMART";
const char* NODE_ID                 = "esp32_c3_super_mini";

const char* DEFAULT_WIFI_SSID       = "";
const char* DEFAULT_WIFI_PASSWORD   = "";
const char* DEFAULT_MODE            = "firebase";
const char* DEFAULT_FB_PROJECT      = "glowing-frame-ntpdm";
const char* DEFAULT_FB_DATABASE     = "ai-studio-qungianh-f359b8fa-8fda-4f6e-bce5-04e21b7394d5";
const char* DEFAULT_FB_APIKEY       = "AIzaSyAECUaxPILmlsvYEYRmMb9rEY_UDD0mVjs";
const char* DEFAULT_FB_UID          = "";
const char* DEFAULT_FB_TOKEN        = "";
const char* DEFAULT_VPS_URL         = "";
const char* DEFAULT_API_KEY         = "MTMN_SECRET_KEY_CHANGE_ME";
constexpr unsigned long DEFAULT_POLL_MS = 5000;

// ======== UUID BLUETOOTH BLE ========
#define BLE_SERVICE_UUID "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define BLE_RX_CHAR_UUID "beb5483e-36e1-4688-b7f5-ea07361b26a8"
#define BLE_TX_CHAR_UUID "1c95d5e3-d8f7-4e3a-a7c5-9b2a1c4f0101"

// Cấu trúc kênh Relay
struct RelayChannel {
  int gpio;
  const char* deviceId;
  bool activeLow;
  bool state;
};

RelayChannel RELAYS[] = {
  {PIN_RELAY_1, "k1", RELAY_ACTIVE_LOW, false},
  {PIN_RELAY_2, "k2", RELAY_ACTIVE_LOW, false},
};
constexpr size_t RELAY_COUNT = sizeof(RELAYS) / sizeof(RELAYS[0]);

// Cờ dirty cho từng relay: đánh dấu trạng thái vật lý đã thay đổi nhưng chưa đẩy lên Firebase
bool relayDirty[RELAY_COUNT] = {false, false};

// Cấu trúc nút cảm ứng TTP223
struct TouchButtonState {
  int gpio;
  size_t relayIndex;
  bool activeHigh;
  bool lastRaw;
  bool stableActive;
  unsigned long lastChangeMs;
  unsigned long lastToggleMs;
  unsigned long pressStartMs;
  bool longPressHandled;
};

TouchButtonState TOUCH_BTNS[] = {
  {PIN_TOUCH_1, 0, TOUCH_ACTIVE_HIGH, false, false, 0, 0, 0, false},
  {PIN_TOUCH_2, 1, TOUCH_ACTIVE_HIGH, false, false, 0, 0, 0, false},
};
constexpr size_t TOUCH_BTN_COUNT = sizeof(TOUCH_BTNS) / sizeof(TOUCH_BTNS[0]);

// Preferences lưu Flash NVS
Preferences prefs;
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
String cfgLedMode = "wifi"; // wifi | pulse | relay_any | relay_1 | relay_2 | off
unsigned long cfgPollMs = DEFAULT_POLL_MS;

String fbIdToken;
unsigned long fbTokenExpiresMs = 0;

// Biến trạng thái WiFi & Đồng bộ
bool wifiConnecting = false;
unsigned long lastWifiAttemptMs = 0;
unsigned long lastPollMs = 0;
unsigned long lastHwSyncMs = 0;
unsigned long lastHwHeartbeatMs = 0;
unsigned long lastNetworkOkMs = 0;
unsigned long connectedReadySinceMs = 0;
unsigned long offlineSinceMs = 0;
bool hwInitialSynced = false;

// Đèn LED trạng thái
unsigned long lastLedMs = 0;
bool ledPhase = false;
bool ledPulseActive = false;
unsigned long ledPulseUntilMs = 0;
bool touchHoldVisualActive = false;

constexpr wifi_power_t WIFI_TX_POWER            = WIFI_POWER_13dBm;
constexpr unsigned long WIFI_RETRY_MS           = 15000;
constexpr unsigned long HW_SYNC_INTERVAL_MS     = 10000;
constexpr unsigned long HW_HEARTBEAT_MS         = 10000;
constexpr unsigned long TOUCH_DEBOUNCE_PRESS_MS   = 50;
constexpr unsigned long TOUCH_DEBOUNCE_RELEASE_MS = 80;
constexpr unsigned long TOUCH_HOLD_VISUAL_MS      = 1500;
constexpr unsigned long TOUCH_HOLD_RESET_MS       = 5000;
constexpr unsigned long BLE_FALLBACK_START_MS     = 30000;
constexpr unsigned long BLE_OFFLINE_REOPEN_MS     = 60000;
constexpr unsigned long BLE_REBOOT_REOPEN_MS      = 120000;
constexpr unsigned long BLE_IDLE_SHUTDOWN_MS      = 20000;
constexpr unsigned long BLE_CONNECTED_MAX_HOLD_MS = 90000;

// Nút BOOT vật lý (GPIO 9)
bool btnPrevLow = false;
unsigned long btnDownMs = 0;
bool btnApHandled = false;
bool btnResetHandled = false;

// Bộ đệm Serial
String serialLineBuf;

// Web Server cài đặt WiFi & Firebase
WebServer setupServer(80);
DNSServer setupDns;
bool setupApActive = false;
bool webServerStarted = false;
unsigned long setupApStartedMs = 0;
unsigned long setupApStopAtMs = 0;

// Bluetooth BLE
BLEServer* bleServer = nullptr;
BLECharacteristic* bleTxChar = nullptr;
bool bleActive = false;
bool bleWasDeinit = false;
bool forceBleOnBoot = false;
volatile bool bleClientConnected = false;
volatile bool bleJustConnected = false;
volatile bool bleJustDisconnected = false;
volatile bool bleShouldRestartAdv = false;
unsigned long bleRestartAdvAtMs = 0;
bool bleScanRequested = false;
String bleIsrRxQueue;
String bleStreamBuf;
unsigned long bleLastRxMs = 0;
portMUX_TYPE bleMux = portMUX_INITIALIZER_UNLOCKED;

// Khai báo hàm trước
void setupBle();
void shutdownBleCompletely();
void ensureBleEnabled(bool allowReboot);
void startSetupAp();
void stopSetupAp();
void sendBleNotify(const String& json);
void notifyBleStatus();
void runBleWifiScan();
void performResetToPairing(const char* reason);
bool setRelayById(const char* id, bool on, bool markDirty = true, bool persist = true);
bool toggleRelayById(const char* id, bool markDirty = true);
bool pushPendingRelayStatesToFirestore();
bool pushHardwareDocToFirestore();
String buildStatusJson();
void handleCommand(String raw, const char* origin);

// ======== ĐIỀU KHIỂN RELAY & ĐÈN LED ========
inline void writeRelayPin(int gpio, bool activeLow, bool on) {
  if (gpio < 0) return;
  digitalWrite(gpio, activeLow ? (on ? LOW : HIGH) : (on ? HIGH : LOW));
}

inline void setStatusLed(bool on) {
  digitalWrite(PIN_STATUS_LED, LED_ACTIVE_LOW ? (on ? LOW : HIGH) : (on ? HIGH : LOW));
}

bool isValidLedMode(const String& m) {
  return m == "wifi" || m == "pulse" || m == "relay_any" ||
         m == "relay_1" || m == "relay_2" || m == "off";
}

void triggerLedPulse(unsigned long durationMs = 180) {
  if (cfgLedMode == "off") return;
  ledPulseActive = true;
  ledPulseUntilMs = millis() + durationMs;
}

void updateStatusLed(unsigned long now) {
  // Khi người dùng đang giữ phím cảm ứng chờ khôi phục: nháy LED rất nhanh (70ms) để báo hiệu
  if (touchHoldVisualActive) {
    if (now - lastLedMs >= 70) {
      lastLedMs = now;
      ledPhase = !ledPhase;
    }
    setStatusLed(ledPhase);
    return;
  }

  if (cfgLedMode == "off") {
    ledPulseActive = false;
    setStatusLed(false);
    return;
  }

  bool pulsing = false;
  if (ledPulseActive) {
    if (static_cast<long>(ledPulseUntilMs - now) > 0) {
      pulsing = true;
    } else {
      ledPulseActive = false;
    }
  }

  if (cfgLedMode == "pulse") {
    setStatusLed(pulsing);
    return;
  }

  bool baseOn = false;
  if (cfgLedMode == "relay_any") {
    baseOn = RELAYS[0].state || RELAYS[1].state;
  } else if (cfgLedMode == "relay_1") {
    baseOn = RELAYS[0].state;
  } else if (cfgLedMode == "relay_2") {
    baseOn = RELAYS[1].state;
  } else {
    // Chế độ "wifi" mặc định:
    // 1. Chưa có WiFi / Đang dò mạng: nháy nhanh 150ms
    // 2. Đã có WiFi nhưng chưa nối Firebase: nháy vừa 450ms
    // 3. Đã có WiFi & Firebase: nháy chậm 1200ms
    unsigned long intervalMs = 1200;
    if (WiFi.status() != WL_CONNECTED) {
      intervalMs = 150;
    } else if (cfgMode == "firebase" && (fbIdToken.isEmpty() || cfgFbUid.isEmpty())) {
      intervalMs = 450;
    }

    if (now - lastLedMs >= intervalMs) {
      lastLedMs = now;
      ledPhase = !ledPhase;
    }
    baseOn = ledPhase;
  }

  // Khi có xung pulse tác động công tắc: đảo ngược trạng thái sáng/tối trong 180ms
  setStatusLed(pulsing ? !baseOn : baseOn);
}

// ======== LƯU & TẢI TRẠNG THÁI FLASH NVS ========
void loadSavedState() {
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
  cfgLedMode        = prefs.getString("led_mode", "wifi");
  if (!isValidLedMode(cfgLedMode)) cfgLedMode = "wifi";

  if (cfgPollMs < 2000UL) cfgPollMs = 2000UL;
  if (cfgPollMs > 300000UL) cfgPollMs = 300000UL;

  cfgFbUid.trim();
  cfgFbRefreshToken.trim();

  // Khởi tạo chân ngõ ra Relay cố định
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    pinMode(RELAYS[i].gpio, OUTPUT);
    char kState[12], kDirty[12];
    snprintf(kState, sizeof(kState), "rel_%u", static_cast<unsigned>(i));
    snprintf(kDirty, sizeof(kDirty), "dirty_%u", static_cast<unsigned>(i));
    RELAYS[i].state = prefs.getBool(kState, false);
    relayDirty[i]   = prefs.getBool(kDirty, false);
    writeRelayPin(RELAYS[i].gpio, RELAYS[i].activeLow, RELAYS[i].state);
    Serial.printf("[INIT] Relay %u (%s - GPIO %d) -> %s (dirty=%d)\n",
                  static_cast<unsigned>(i + 1),
                  RELAYS[i].deviceId,
                  RELAYS[i].gpio,
                  RELAYS[i].state ? "ON" : "OFF",
                  relayDirty[i]);
  }

  // Khởi tạo chân nút cảm ứng TTP223
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    pinMode(TOUCH_BTNS[i].gpio, INPUT);
    TOUCH_BTNS[i].lastRaw = false;
    TOUCH_BTNS[i].stableActive = false;
    TOUCH_BTNS[i].lastChangeMs = 0;
    TOUCH_BTNS[i].lastToggleMs = 0;
    TOUCH_BTNS[i].pressStartMs = 0;
    TOUCH_BTNS[i].longPressHandled = false;
  }

  forceBleOnBoot = prefs.getBool("force_ble", false);
  if (forceBleOnBoot) {
    prefs.putBool("force_ble", false);
  }
}

// Bật/tắt Relay theo ID kênh ('k1' hoặc 'k2')
bool setRelayById(const char* id, bool on, bool markDirty, bool persist) {
  if (!id) return false;
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (strcmp(RELAYS[i].deviceId, id) == 0) {
      if (RELAYS[i].state != on) {
        RELAYS[i].state = on;
        writeRelayPin(RELAYS[i].gpio, RELAYS[i].activeLow, on);
        triggerLedPulse(180);
        updateStatusLed(millis());

        if (markDirty) {
          relayDirty[i] = true;
          char kDirty[12];
          snprintf(kDirty, sizeof(kDirty), "dirty_%u", static_cast<unsigned>(i));
          prefs.putBool(kDirty, true);
        }

        if (persist) {
          char kState[12];
          snprintf(kState, sizeof(kState), "rel_%u", static_cast<unsigned>(i));
          prefs.putBool(kState, on);
        }
        Serial.printf("[RELAY] %s (GPIO %d) -> %s (dirty=%d)\n", id, RELAYS[i].gpio, on ? "ON" : "OFF", relayDirty[i]);
      }
      return true;
    }
  }
  return false;
}

bool toggleRelayById(const char* id, bool markDirty) {
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (strcmp(RELAYS[i].deviceId, id) == 0) {
      return setRelayById(id, !RELAYS[i].state, markDirty, true);
    }
  }
  return false;
}

// Khôi phục mạch về chế độ ghép đôi WiFi + BLE kèm nhấp tắt/mở cả 2 relay báo hiệu rõ ràng
void performResetToPairing(const char* reason) {
  Serial.printf("[RESET] %s -> Tat/mo 2 relay bao hieu, xoa cau hinh & khoi phuc ghep doi!\n", reason);

  // Báo hiệu vật lý không thể nhầm lẫn: tắt cả 2 -> bật cả 2 -> tắt cả 2 (kêu tách-tách rõ ràng dù trước đó bật hay tắt)
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    RELAYS[i].state = false;
    writeRelayPin(RELAYS[i].gpio, RELAYS[i].activeLow, false);
  }
  setStatusLed(true);
  delay(280);

  for (size_t i = 0; i < RELAY_COUNT; i++) {
    RELAYS[i].state = true;
    writeRelayPin(RELAYS[i].gpio, RELAYS[i].activeLow, true);
  }
  setStatusLed(false);
  delay(400);

  for (size_t i = 0; i < RELAY_COUNT; i++) {
    RELAYS[i].state = false;
    writeRelayPin(RELAYS[i].gpio, RELAYS[i].activeLow, false);
  }
  setStatusLed(true);
  delay(280);
  setStatusLed(false);
  delay(120);
  setStatusLed(true);
  delay(120);
  setStatusLed(false);

  // Nếu có điện thoại đang nối BLE thì gửi trạng thái cuối cùng trước khi khởi động lại
  notifyBleStatus();

  // Xóa sạch WiFi, UID/token cũ và cờ dirty, ép bật Bluetooth + WiFi AP ngay sau khi khởi động lại
  prefs.clear();
  prefs.putBool("force_ble", true);
  delay(150);
  ESP.restart();
}

// ======== XỬ LÝ NÚT CẢM ỨNG VẬT LÝ (CÓ CHỐNG NHIỄU & GIỮ 5S KHÔI PHỤC) ========
void handleTouchButtons(unsigned long now) {
  if (now < 1200) return; // Chờ TTP223 ổn định điện dung lúc mới cấp nguồn
  bool anyHoldingVisual = false;

  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    TouchButtonState& tb = TOUCH_BTNS[i];
    int rawLevel = digitalRead(tb.gpio);
    bool active = tb.activeHigh ? (rawLevel == HIGH) : (rawLevel == LOW);

    if (active != tb.lastRaw) {
      tb.lastRaw = active;
      tb.lastChangeMs = now;
    }

    unsigned long debounceMs = active ? TOUCH_DEBOUNCE_PRESS_MS : TOUCH_DEBOUNCE_RELEASE_MS;
    if ((now - tb.lastChangeMs >= debounceMs) && (active != tb.stableActive)) {
      tb.stableActive = active;
      if (active) {
        // Vừa chạm ổn định
        tb.pressStartMs = now;
        tb.longPressHandled = false;
      } else {
        // Vừa nhả ổn định
        unsigned long pressDuration = now - tb.pressStartMs;
        if (!tb.longPressHandled && pressDuration < (TOUCH_HOLD_RESET_MS - 400)) {
          if (now - tb.lastToggleMs >= 220) {
            tb.lastToggleMs = now;
            const char* devId = RELAYS[tb.relayIndex].deviceId;
            toggleRelayById(devId, true);
            notifyBleStatus();
            if (WiFi.status() == WL_CONNECTED && !fbIdToken.isEmpty() && !cfgFbUid.isEmpty()) {
              pushPendingRelayStatesToFirestore();
            }
          }
        }
        tb.longPressHandled = false;
      }
    }

    if (tb.stableActive && !tb.longPressHandled) {
      unsigned long heldMs = now - tb.pressStartMs;
      if (heldMs >= TOUCH_HOLD_VISUAL_MS) {
        anyHoldingVisual = true;
      }
      if (heldMs >= TOUCH_HOLD_RESET_MS) {
        tb.longPressHandled = true;
        touchHoldVisualActive = false;
        char reasonBuf[48];
        snprintf(reasonBuf, sizeof(reasonBuf), "Giu phim cam ung #%u 5s", static_cast<unsigned>(i + 1));
        performResetToPairing(reasonBuf);
        return;
      }
    }
  }

  touchHoldVisualActive = anyHoldingVisual;
}

// ======== HTTP CLIENT & FIREBASE ========
int httpRequest(const String& method, const String& url, const String& payload,
                String& responseOut, const String& contentType = "",
                const String& bearerToken = "") {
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

  http.setTimeout(3500);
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

        // Luôn đồng bộ chuẩn UID trả về từ Google Auth token
        if (!uid.isEmpty() && cfgFbUid != uid) {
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

// Đẩy trạng thái công tắc vật lý lên Firestore (khi vừa bấm hoặc khi có mạng lại)
bool pushPendingRelayStatesToFirestore() {
  if (WiFi.status() != WL_CONNECTED || cfgMode != "firebase") return false;
  if (!ensureFirebaseToken() || cfgFbUid.isEmpty()) return false;

  bool hasDirty = false;
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (relayDirty[i]) { hasDirty = true; break; }
  }
  if (!hasDirty) return true;

  JsonDocument doc;
  JsonArray writes = doc["writes"].to<JsonArray>();

  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (!relayDirty[i]) continue;
    JsonObject w = writes.add<JsonObject>();
    JsonObject upd = w["update"].to<JsonObject>();
    upd["name"] = firestoreDbPath() + "/users/" + cfgFbUid + "/devices/" + String(RELAYS[i].deviceId);
    upd["fields"]["state"]["stringValue"] = RELAYS[i].state ? "on" : "off";

    JsonArray maskPaths = w["updateMask"]["fieldPaths"].to<JsonArray>();
    maskPaths.add("state");

    JsonArray transforms = w["updateTransforms"].to<JsonArray>();
    JsonObject tf = transforms.add<JsonObject>();
    tf["fieldPath"] = "updatedAt";
    tf["setToServerValue"] = "REQUEST_TIME";

    w["currentDocument"]["exists"] = true;
  }

  String body, resp;
  serializeJson(doc, body);
  int code = httpRequest("POST", firestoreBaseDocsUrl() + ":commit", body, resp, "application/json", fbIdToken);
  if (code == 200) {
    lastNetworkOkMs = millis();
    for (size_t i = 0; i < RELAY_COUNT; i++) {
      if (relayDirty[i]) {
        relayDirty[i] = false;
        char kDirty[12];
        snprintf(kDirty, sizeof(kDirty), "dirty_%u", static_cast<unsigned>(i));
        prefs.putBool(kDirty, false);
      }
    }
    Serial.println("[FB PUSH] Da dong bo trang thai cong tac vat ly len Firestore");
    return true;
  } else if (code == 401) {
    fbIdToken = "";
  }
  Serial.printf("[FB PUSH] Loi commit -> HTTP %d\n", code);
  return false;
}

// Đồng bộ phần cứng và nhịp tim (heartbeat) lên Firestore
bool pushHardwareDocToFirestore() {
  if (WiFi.status() != WL_CONNECTED || cfgMode != "firebase") return false;
  if (!ensureFirebaseToken() || cfgFbUid.isEmpty()) return false;

  JsonDocument doc;
  JsonArray writes = doc["writes"].to<JsonArray>();
  JsonObject w = writes.add<JsonObject>();
  JsonObject upd = w["update"].to<JsonObject>();
  upd["name"] = firestoreDbPath() + "/users/" + cfgFbUid + "/hardware/" + NODE_ID;

  JsonObject f = upd["fields"].to<JsonObject>();
  f["ownerId"]["stringValue"] = cfgFbUid;
  f["board"]["stringValue"] = "ESP32-C3 Super Mini (2 Relay + 2 Touch)";
  f["connected"]["booleanValue"] = true;
  f["ip"]["stringValue"] = WiFi.localIP().toString();
  f["ssid"]["stringValue"] = WiFi.SSID();

  // Sơ đồ chân cố định gửi lên Firestore để App hiển thị
  f["r1Pin"]["integerValue"] = "3";
  f["r2Pin"]["integerValue"] = "4";
  f["r3Pin"]["integerValue"] = "-1";
  f["r4Pin"]["integerValue"] = "-1";
  f["r1Id"]["stringValue"]  = "k1";
  f["r2Id"]["stringValue"]  = "k2";
  f["r3Id"]["stringValue"]  = "k3";
  f["r4Id"]["stringValue"]  = "k4";
  f["r1Low"]["booleanValue"] = true;
  f["r2Low"]["booleanValue"] = true;
  f["r3Low"]["booleanValue"] = true;
  f["r4Low"]["booleanValue"] = true;

  f["t1Pin"]["integerValue"] = "5";
  f["t2Pin"]["integerValue"] = "6";
  f["t3Pin"]["integerValue"] = "-1";
  f["t1Rel"]["integerValue"] = "0";
  f["t2Rel"]["integerValue"] = "1";
  f["t3Rel"]["integerValue"] = "2";
  f["t1Hi"]["booleanValue"]  = true;
  f["t2Hi"]["booleanValue"]  = true;
  f["t3Hi"]["booleanValue"]  = true;

  f["irRx"]["integerValue"] = "-1";
  f["irTx"]["integerValue"] = "-1";
  f["rfRx"]["integerValue"] = "-1";
  f["rfTx"]["integerValue"] = "-1";
  f["ledMode"]["stringValue"] = cfgLedMode;
  f["applyRev"]["integerValue"] = "1";

  JsonArray transforms = w["updateTransforms"].to<JsonArray>();
  JsonObject tf = transforms.add<JsonObject>();
  tf["fieldPath"] = "updatedAt";
  tf["setToServerValue"] = "REQUEST_TIME";

  String body, resp;
  serializeJson(doc, body);
  int code = httpRequest("POST", firestoreBaseDocsUrl() + ":commit", body, resp, "application/json", fbIdToken);
  if (code == 200) {
    lastNetworkOkMs = millis();
    hwInitialSynced = true;
    lastHwHeartbeatMs = millis();
    return true;
  } else if (code == 401) {
    fbIdToken = "";
  }
  return false;
}

// Kiểm tra lệnh bật/tắt từ Firestore (hoặc VPS)
void pollNetwork() {
  if (WiFi.status() != WL_CONNECTED) return;

  // Nếu có công tắc vật lý vừa bấm, ưu tiên gửi lên trước thay vì đọc về
  if (relayDirty[0] || relayDirty[1]) {
    pushPendingRelayStatesToFirestore();
    return;
  }

  if (cfgMode == "firebase") {
    if (!ensureFirebaseToken() || cfgFbUid.isEmpty()) return;

    // Đọc trạng thái từng kênh k1, k2 qua REST API single document GET (chống 403 collection list)
    for (size_t i = 0; i < RELAY_COUNT; i++) {
      handleTouchButtons(millis());
      if (relayDirty[i]) continue;
      String url = firestoreBaseDocsUrl() + "/users/" + cfgFbUid + "/devices/" + RELAYS[i].deviceId;
      String resp;
      int status = httpRequest("GET", url, "", resp, "", fbIdToken);
      if (status == 200) {
        lastNetworkOkMs = millis();
        JsonDocument doc;
        if (!deserializeJson(doc, resp)) {
          const char* st = doc["fields"]["state"]["stringValue"] | "off";
          bool nextOn = (strcmp(st, "on") == 0);
          if (RELAYS[i].state != nextOn) {
            setRelayById(RELAYS[i].deviceId, nextOn, false, true); // không mark dirty vì là lệnh từ app
            notifyBleStatus();
          }
        }
      } else if (status == 401) {
        fbIdToken = "";
        break;
      } else if (status != 404 && status > 0) {
        Serial.printf("[FB POLL] Kênh %s -> HTTP %d\n", RELAYS[i].deviceId, status);
      }
      handleTouchButtons(millis());
    }
  }
}

// ======== KHỞI TẠO WIFI & WEB SETUP PORTAL ========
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
  return false;
}

String htmlEscape(const String& s) {
  String out;
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '&') out += "&amp;";
    else if (c == '<') out += "&lt;";
    else if (c == '>') out += "&gt;";
    else if (c == '"') out += "&quot;";
    else out += c;
  }
  return out;
}

void startWiFiConnection() {
  if (!hasValidWifiConfig()) return;
  WiFi.mode(setupApActive ? WIFI_AP_STA : WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.setSleep(true); // Bắt buộc cho ổn định đồng thời WiFi + BLE và giảm nhiệt
  WiFi.begin(cfgWifiSsid.c_str(), cfgWifiPass.c_str());
  WiFi.setTxPower(WIFI_TX_POWER);
  wifiConnecting = true;
  lastWifiAttemptMs = millis();
  Serial.printf("[WiFi] Dang ket noi toi '%s'...\n", cfgWifiSsid.c_str());
}

void stopSetupAp() {
  if (!setupApActive) return;
  setupDns.stop();
  WiFi.softAPdisconnect(true);
  setupApActive = false;
  setupApStopAtMs = 0;
  if (hasValidWifiConfig()) {
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(true);
    WiFi.setTxPower(WIFI_TX_POWER);
  }
  Serial.println("[SETUP AP] Da tat WiFi cai dat MTMN-SMART-SETUP");
  notifyBleStatus();
}

void sendPortalPage() {
  String currentSsid = hasValidWifiConfig() ? htmlEscape(cfgWifiSsid) : "";
  String lanIp = (WiFi.status() == WL_CONNECTED) ? WiFi.localIP().toString() : "";
  String html = F(
    "<!doctype html><html lang='vi'><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>Cài đặt MTMN SMART</title>"
    "<style>"
    "*{box-sizing:border-box}body{margin:0;background:#070a0f;color:#eef2f6;font-family:system-ui,-apple-system,sans-serif;padding:16px}"
    ".card{max-width:440px;margin:0 auto;background:#10161e;border:1px solid #232f3e;border-radius:18px;padding:18px}"
    "h1{font-size:18px;margin:0 0 6px;color:#fff}p{font-size:13px;color:#8b9bb0;margin:0 0 14px;line-height:1.45}"
    "label{display:block;font-size:12px;font-weight:600;color:#cbd5e1;margin:12px 0 5px}"
    "input,select,textarea{width:100%;background:#090d12;color:#fff;border:1px solid #232f3e;border-radius:10px;padding:11px 12px;font-size:14px}"
    "textarea{min-height:70px;font-family:monospace;font-size:12px}"
    ".row{display:flex;gap:8px;align-items:center}.btn{width:100%;margin-top:16px;background:#f59e0b;color:#090d12;border:0;border-radius:11px;padding:13px;font-size:14px;font-weight:800;cursor:pointer}"
    ".scan{background:#151d28;color:#e2e8f0;border:1px solid #2c3a4e;border-radius:10px;padding:10px 12px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}"
    ".badge{display:inline-block;background:#132a21;color:#34d399;border:1px solid #1d6e52;border-radius:8px;padding:4px 9px;font-size:11px;margin-bottom:10px}"
    ".box{background:#0a0f16;border:1px solid #1a2533;border-radius:10px;padding:10px;margin-top:10px;font-size:12px;color:#94a3b8}"
    "</style></head><body><div class='card'>"
    "<h1>MTMN SMART — 2 Relay</h1>");
  if (!lanIp.isEmpty()) {
    html += "<div class='badge'>Đang nối WiFi · IP LAN: " + lanIp + "</div>";
  }
  html += F(
    "<p>Kết nối mạch ESP32-C3 vào WiFi nhà bạn để điều khiển từ xa qua App.</p>"
    "<form method='POST' action='/save'>"
    "<label>1. Chọn WiFi nhà bạn (2.4GHz)</label>"
    "<div class='row'><select id='netSelect' onchange='pickSsid(this.value)'><option value=''>Đang quét WiFi...</option></select>"
    "<button type='button' class='scan' onclick='scanWifi()'>Quét lại</button></div>"
    "<label>Tên WiFi (SSID)</label>"
    "<input id='ssid' name='ssid' required value='");
  html += currentSsid;
  html += F("' placeholder='Nhập hoặc chọn tên WiFi'>"
    "<label>Mật khẩu WiFi</label>"
    "<input name='pass' type='password' placeholder='Nhập mật khẩu WiFi'>"
    "<label>2. Mã ghép đôi từ App (MTMN1....)</label>"
    "<textarea name='paircode' placeholder='Mở App → Ghép ESP32 → bấm Chép Mã ghép đôi rồi dán vào đây'></textarea>"
    "<div class='box'><b>Sơ đồ chân cố định:</b><br>"
    "• Relay 1 (k1): GPIO 3 | Cảm ứng 1: GPIO 5<br>"
    "• Relay 2 (k2): GPIO 4 | Cảm ứng 2: GPIO 6<br>"
    "• Đèn LED: GPIO 8 | Nút BOOT: GPIO 9</div>"
    "<button class='btn' type='submit'>Lưu &amp; Kết nối ngay</button>"
    "</form></div>"
    "<script>"
    "function pickSsid(v){if(v)document.getElementById('ssid').value=v;}"
    "async function scanWifi(){const sel=document.getElementById('netSelect');sel.innerHTML='<option value=\"\">Đang quét...</option>';"
    "try{const r=await fetch('/scan');const list=await r.json();"
    "sel.innerHTML='<option value=\"\">-- Chọn mạng WiFi --</option>';"
    "list.forEach(n=>{const o=document.createElement('option');o.value=n.ssid;o.textContent=n.ssid+' ('+n.rssi+' dBm)';sel.appendChild(o);});"
    "}catch(e){sel.innerHTML='<option value=\"\">Tự gõ SSID bên dưới</option>';}}"
    "scanWifi();"
    "</script></body></html>");
  setupServer.send(200, "text/html; charset=utf-8", html);
}

void handlePortalScan() {
  int count = WiFi.scanNetworks();
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();
  for (int i = 0; i < count && i < 15; i++) {
    String s = WiFi.SSID(i);
    if (s.isEmpty()) continue;
    JsonObject obj = arr.add<JsonObject>();
    obj["ssid"] = s;
    obj["rssi"] = WiFi.RSSI(i);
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
    setupServer.send(400, "text/html; charset=utf-8", "Thiếu tên WiFi");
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
    }
  }

  setupServer.send(200, "text/html; charset=utf-8",
    "<html><body style='background:#070a0f;color:#34d399;font-family:sans-serif;padding:24px'>"
    "<h2>Đã lưu cấu hình!</h2><p>ESP32 đang kết nối vào WiFi. Bạn có thể đóng trang này.</p>"
    "</body></html>");

  Serial.printf("[SETUP] Da luu WiFi '%s'\n", cfgWifiSsid.c_str());
  WiFi.disconnect(false, false);
  startWiFiConnection();
  setupApStopAtMs = millis() + 35000UL;
  notifyBleStatus();
}

void initWebServer() {
  if (webServerStarted) return;
  setupServer.on("/", HTTP_GET, sendPortalPage);
  setupServer.on("/save", HTTP_POST, handlePortalSave);
  setupServer.on("/scan", HTTP_GET, handlePortalScan);
  setupServer.onNotFound(sendPortalPage);
  setupServer.begin();
  webServerStarted = true;
}

void startSetupAp() {
  if (setupApActive) return;
  WiFi.mode(WIFI_AP_STA);
  WiFi.setSleep(true);
  IPAddress apIp(192, 168, 4, 1);
  WiFi.softAPConfig(apIp, apIp, IPAddress(255, 255, 255, 0));
  WiFi.softAP(SETUP_AP_SSID);
  WiFi.setTxPower(WIFI_TX_POWER);

  setupDns.start(53, "*", apIp);
  initWebServer();

  setupApActive = true;
  setupApStartedMs = millis();
  setupApStopAtMs = 0;
  Serial.printf("[SETUP AP] Dang phat WiFi '%s' -> mo http://192.168.4.1\n", SETUP_AP_SSID);
  notifyBleStatus();
}

// ======== BLUETOOTH BLE ========
class MtmnBleServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    bleClientConnected = true;
    bleJustConnected = true;
    bleShouldRestartAdv = false;
  }
  void onDisconnect(BLEServer* server) override {
    bleClientConnected = false;
    bleJustDisconnected = true;
    if (bleActive) {
      bleShouldRestartAdv = true;
    }
  }
};

class MtmnBleRxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) override {
    auto rxVal = pCharacteristic->getValue();
    String chunk = String(rxVal.c_str());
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
  if (bleActive || bleWasDeinit) return;
  BLEDevice::init(BLE_DEVICE_NAME);
  BLEDevice::setMTU(517);
  BLEDevice::setPower(ESP_PWR_LVL_P3); // +3dBm: ổn định hơn khi ở trong hộp mà vẫn mát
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
  advertising->setMinInterval(0x40); // 40ms
  advertising->setMaxInterval(0x80); // 80ms
  advertising->setMinPreferred(0x06);
  advertising->setMaxPreferred(0x12);
  BLEDevice::startAdvertising();
  bleActive = true;
  Serial.printf("[BLE] Dang phat Bluetooth: %s\n", BLE_DEVICE_NAME);
}

void shutdownBleCompletely() {
  if (!bleActive) return;
  Serial.println("[BLE] Da ket noi WiFi & Firebase on dinh -> Tat Bluetooth de giam dong dien & nhiet");
  if (bleClientConnected && bleTxChar) {
    notifyBleStatus();
    delay(50);
  }
  BLEDevice::stopAdvertising();
  bleShouldRestartAdv = false;
  bleClientConnected = false;
  bleJustConnected = false;
  bleJustDisconnected = false;
  bleScanRequested = false;
  bleTxChar = nullptr;
  bleServer = nullptr;
  portENTER_CRITICAL(&bleMux);
  bleIsrRxQueue = "";
  portEXIT_CRITICAL(&bleMux);
  bleStreamBuf = "";
  BLEDevice::deinit(true);
  bleActive = false;
  bleWasDeinit = true;
}

void ensureBleEnabled(bool allowReboot) {
  if (bleActive) return;
  if (!bleWasDeinit) {
    setupBle();
    return;
  }
  if (allowReboot) {
    Serial.println("[BLE] Khoi dong lai de bat lai Bluetooth ghep doi...");
    prefs.putBool("force_ble", true);
    delay(100);
    ESP.restart();
  }
}

String buildStatusJson() {
  JsonDocument doc;
  doc["node"]    = NODE_ID;
  doc["board"]   = "ESP32-C3 Super Mini";
  doc["mode"]    = cfgMode;
  doc["wifi"]    = (WiFi.status() == WL_CONNECTED);
  doc["ssid"]    = (WiFi.status() == WL_CONNECTED) ? WiFi.SSID() : "";
  doc["ip"]      = (WiFi.status() == WL_CONNECTED) ? WiFi.localIP().toString() : "";
  doc["ble"]     = static_cast<bool>(bleClientConnected);
  doc["fb"]      = (!fbIdToken.isEmpty() && !cfgFbUid.isEmpty());
  doc["ledMode"] = cfgLedMode;

  JsonObject devs = doc["devices"].to<JsonObject>();
  devs["k1"] = RELAYS[0].state ? "on" : "off";
  devs["k2"] = RELAYS[1].state ? "on" : "off";

  String out;
  serializeJson(doc, out);
  return out;
}

void sendBleNotify(const String& json) {
  if (!bleActive || !bleTxChar) return;
  bleTxChar->setValue(json.c_str());
  if (bleClientConnected) {
    bleTxChar->notify();
  }
}

void notifyBleStatus() {
  if (!bleActive || !bleTxChar) return;
  sendBleNotify(buildStatusJson());
}

// Quét WiFi 2.4GHz và trả về đúng định dạng wifi_start / wifi_item / wifi_done mà App mong đợi
void runBleWifiScan() {
  if (!bleActive || !bleTxChar) return;
  Serial.println("[BLE] Nhan lenh SCANWIFI -> Dang quet mang WiFi 2.4GHz...");

  sendBleNotify("{\"type\":\"wifi_start\"}");
  delay(35);

  bool wasConnecting = wifiConnecting;
  if (WiFi.status() != WL_CONNECTED && wasConnecting) {
    WiFi.disconnect(false, false);
    delay(40);
  }

  int count = WiFi.scanNetworks(false, false, false, 180);

  struct WifiEntry {
    String ssid;
    int32_t rssi;
    bool enc;
  };
  const int MAX_NETS = 12;
  WifiEntry nets[MAX_NETS];
  int uniqueCount = 0;

  for (int i = 0; i < count; i++) {
    String ssid = WiFi.SSID(i);
    ssid.trim();
    if (ssid.isEmpty()) continue;
    int32_t rssi = WiFi.RSSI(i);
    bool enc = (WiFi.encryptionType(i) != WIFI_AUTH_OPEN);

    int existingIdx = -1;
    for (int j = 0; j < uniqueCount; j++) {
      if (nets[j].ssid == ssid) { existingIdx = j; break; }
    }
    if (existingIdx >= 0) {
      if (rssi > nets[existingIdx].rssi) {
        nets[existingIdx].rssi = rssi;
        nets[existingIdx].enc = enc;
      }
    } else if (uniqueCount < MAX_NETS) {
      nets[uniqueCount++] = {ssid, rssi, enc};
    }
  }
  WiFi.scanDelete();

  // Sắp xếp tín hiệu mạnh lên đầu
  for (int i = 0; i < uniqueCount - 1; i++) {
    for (int j = i + 1; j < uniqueCount; j++) {
      if (nets[j].rssi > nets[i].rssi) {
        WifiEntry tmp = nets[i];
        nets[i] = nets[j];
        nets[j] = tmp;
      }
    }
  }

  for (int i = 0; i < uniqueCount && bleClientConnected; i++) {
    JsonDocument item;
    item["type"] = "wifi_item";
    item["ssid"] = nets[i].ssid;
    item["rssi"] = nets[i].rssi;
    item["enc"]  = nets[i].enc;
    String line;
    serializeJson(item, line);
    sendBleNotify(line);
    delay(40);
    yield();
    handleTouchButtons(millis());
  }

  JsonDocument done;
  done["type"]  = "wifi_done";
  done["count"] = uniqueCount;
  String doneLine;
  serializeJson(done, doneLine);
  sendBleNotify(doneLine);
  Serial.printf("[BLE] Quet WiFi xong: %d mang\n", uniqueCount);

  if (WiFi.status() != WL_CONNECTED && wasConnecting && hasValidWifiConfig()) {
    startWiFiConnection();
  }
}

// Xử lý lệnh text hoặc JSON từ USB Serial hoặc BLE
void handleCommand(String raw, const char* origin) {
  raw.trim();
  if (raw.isEmpty()) return;

  if (raw.startsWith("{")) {
    JsonDocument doc;
    if (!deserializeJson(doc, raw)) {
      const char* cmd = doc["cmd"] | "";
      if (strcmp(cmd, "set") == 0) {
        const char* id = doc["id"] | "";
        bool on = doc["on"] | false;
        setRelayById(id, on, true);
        notifyBleStatus();
        if (WiFi.status() == WL_CONNECTED) pushPendingRelayStatesToFirestore();
      } else if (strcmp(cmd, "toggle") == 0) {
        const char* id = doc["id"] | "";
        toggleRelayById(id, true);
        notifyBleStatus();
        if (WiFi.status() == WL_CONNECTED) pushPendingRelayStatesToFirestore();
      } else if (strcmp(cmd, "status") == 0) {
        Serial.println(buildStatusJson());
        notifyBleStatus();
      } else if (strcmp(cmd, "scanwifi") == 0) {
        bleScanRequested = true;
      } else if (strcmp(cmd, "reboot") == 0) {
        delay(100);
        ESP.restart();
      }
    }
    return;
  }

  // Lệnh văn bản
  if (raw.equalsIgnoreCase("STATUS")) {
    Serial.println(buildStatusJson());
    notifyBleStatus();
  } else if (raw.equalsIgnoreCase("SCANWIFI")) {
    if (bleActive) {
      bleScanRequested = true;
    }
  } else if (raw.startsWith("ON ") || raw.startsWith("on ")) {
    String id = raw.substring(3);
    id.trim();
    setRelayById(id.c_str(), true, true);
    notifyBleStatus();
    if (WiFi.status() == WL_CONNECTED) pushPendingRelayStatesToFirestore();
  } else if (raw.startsWith("OFF ") || raw.startsWith("off ")) {
    String id = raw.substring(4);
    id.trim();
    setRelayById(id.c_str(), false, true);
    notifyBleStatus();
    if (WiFi.status() == WL_CONNECTED) pushPendingRelayStatesToFirestore();
  } else if (raw.startsWith("TOGGLE ") || raw.startsWith("toggle ")) {
    String id = raw.substring(7);
    id.trim();
    toggleRelayById(id.c_str(), true);
    notifyBleStatus();
    if (WiFi.status() == WL_CONNECTED) pushPendingRelayStatesToFirestore();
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
      hwInitialSynced = false;
      Serial.println("[PAIR] Da ghep doi nhanh UID & Token");
      notifyBleStatus();
    } else {
      Serial.println("[PAIR] Ma ghep doi khong hop le!");
    }
  } else if (raw.startsWith("WIFI ") || raw.startsWith("wifi ")) {
    String body = raw.substring(5);
    int sep = body.indexOf('|');
    if (sep > 0) {
      cfgWifiSsid = body.substring(0, sep);
      cfgWifiPass = body.substring(sep + 1);
      cfgWifiSsid.trim();
      prefs.putString("ssid", cfgWifiSsid);
      prefs.putString("pass", cfgWifiPass);
      lastPollMs = 0;
      WiFi.disconnect(false, false);
      delay(40);
      startWiFiConnection();
      if (setupApActive) {
        setupApStopAtMs = millis() + 45000UL;
      }
      notifyBleStatus();
    }
  } else if (raw.startsWith("LED ") || raw.startsWith("led ")) {
    String lm = raw.substring(4);
    lm.trim();
    lm.toLowerCase();
    if (isValidLedMode(lm)) {
      cfgLedMode = lm;
      prefs.putString("led_mode", cfgLedMode);
      Serial.printf("[LED] Che do LED -> %s\n", cfgLedMode.c_str());
      notifyBleStatus();
    }
  } else if (raw.equalsIgnoreCase("REBOOT")) {
    delay(100);
    ESP.restart();
  } else if (raw.equalsIgnoreCase("RESET")) {
    performResetToPairing("Lenh RESET");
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

  // Cho phép tối đa 600ms giữa các mảnh BLE (chống cắt cụt lệnh PAIR dài khi có nhiễu WiFi/BLE)
  if (!bleStreamBuf.isEmpty() && (now - bleLastRxMs >= 600)) {
    String line = bleStreamBuf;
    bleStreamBuf = "";
    line.replace("\r", "");
    handleCommand(line, "BLE");
  }
}

// Nút nhấn BOOT vật lý trên bo (GPIO 9)
void handleBootButton(unsigned long now) {
  if (now < 1500) return;
  bool isLow = (digitalRead(PIN_BOOT_BTN) == LOW);
  if (isLow && !btnPrevLow) {
    btnDownMs = now;
    btnApHandled = false;
    btnResetHandled = false;
  } else if (isLow && !btnApHandled && (now - btnDownMs >= 2500)) {
    btnApHandled = true;
    Serial.println("[BTN] Giu nut BOOT 2.5s -> Bat WiFi cai dat & Bluetooth ghep doi");
    startSetupAp();
    ensureBleEnabled(true);
  } else if (isLow && !btnResetHandled && (now - btnDownMs >= 6500)) {
    btnResetHandled = true;
    performResetToPairing("Giu nut BOOT 6.5s");
  } else if (!isLow && btnPrevLow && !btnApHandled && !btnResetHandled && (now - btnDownMs >= 50)) {
    // Bấm nhanh nút BOOT: đảo trạng thái Relay 1 (k1)
    toggleRelayById("k1", true);
    notifyBleStatus();
    if (WiFi.status() == WL_CONNECTED) pushPendingRelayStatesToFirestore();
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
    } else if (serialLineBuf.length() < 1000) {
      serialLineBuf += c;
    }
  }
}

// ======== CHƯƠNG TRÌNH CHÍNH SETUP & LOOP ========
void setup() {
  Serial.begin(115200);

  // Đèn LED trạng thái
  pinMode(PIN_STATUS_LED, OUTPUT);
  setStatusLed(false);

  // Nút BOOT trên mạch
  pinMode(PIN_BOOT_BTN, INPUT_PULLUP);

  loadSavedState();

  if (needsProvisioning()) {
    startSetupAp();
  } else {
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(true);
    WiFi.setTxPower(WIFI_TX_POWER);
  }

  startWiFiConnection();
  initWebServer();

  if (needsProvisioning() || forceBleOnBoot) {
    if (forceBleOnBoot && !setupApActive) {
      startSetupAp();
    }
    setupBle();
  } else {
    Serial.println("[BLE] Tam tat Bluetooth luc khoi dong (chi bat khi chua ket noi duoc app)");
  }

  Serial.println("[READY] ESP32-C3 Super Mini san sang (2 Relay: k1/GPIO3, k2/GPIO4 | 2 Touch: GPIO5, GPIO6)!");
}

void loop() {
  unsigned long now = millis();

  updateStatusLed(now);
  handleBootButton(now);
  handleTouchButtons(now);
  handleSerialInput();

  if (webServerStarted) {
    setupServer.handleClient();
  }

  if (setupApActive) {
    setupDns.processNextRequest();
    bool connectedAndReady = (WiFi.status() == WL_CONNECTED) &&
      (cfgMode != "firebase" || (!fbIdToken.isEmpty() && !cfgFbUid.isEmpty()));
    if (setupApStopAtMs != 0 && static_cast<long>(now - setupApStopAtMs) >= 0 && connectedAndReady) {
      stopSetupAp();
    } else if (!needsProvisioning() && connectedAndReady && (now - setupApStartedMs >= 180000UL)) {
      stopSetupAp();
    }
  }

  // Tự động tắt Bluetooth BLE sau khi đã kết nối app ổn định để giảm dòng & nhiệt độ
  bool appConnectedNow = false;
  if (WiFi.status() == WL_CONNECTED) {
    if (cfgMode == "firebase") {
      bool recentOk = (lastNetworkOkMs != 0) && (now - lastNetworkOkMs <= BLE_OFFLINE_REOPEN_MS);
      appConnectedNow = !fbIdToken.isEmpty() && !cfgFbUid.isEmpty() && hwInitialSynced && recentOk;
    } else {
      appConnectedNow = true;
    }
  }

  if (appConnectedNow) {
    offlineSinceMs = 0;
    if (connectedReadySinceMs == 0) {
      connectedReadySinceMs = now;
    }
    if (bleActive && !setupApActive && !bleScanRequested) {
      unsigned long stableMs = now - connectedReadySinceMs;
      bool bleIdleLong = (!bleClientConnected && (now - bleLastRxMs >= 15000UL));
      bool safeToClose = (bleIdleLong && stableMs >= BLE_IDLE_SHUTDOWN_MS) ||
                         (stableMs >= BLE_CONNECTED_MAX_HOLD_MS && (now - bleLastRxMs >= 20000UL));
      if (safeToClose) {
        shutdownBleCompletely();
      }
    }
  } else {
    connectedReadySinceMs = 0;
    if (offlineSinceMs == 0) {
      offlineSinceMs = now;
    }
    if (!bleActive) {
      bool initialConnectTimeout = (lastNetworkOkMs == 0) && (now >= BLE_FALLBACK_START_MS);
      bool lostConnTimeout = (lastNetworkOkMs != 0) && ((now - offlineSinceMs) >= BLE_OFFLINE_REOPEN_MS);
      if (initialConnectTimeout || lostConnTimeout || setupApActive) {
        bool allowReboot = setupApActive || ((now - offlineSinceMs) >= BLE_REBOOT_REOPEN_MS);
        ensureBleEnabled(allowReboot);
      }
    }
  }

  // Xử lý sự kiện BLE ngoài callback (tránh nghẽn task Bluedroid / USB CDC)
  if (bleJustConnected) {
    bleJustConnected = false;
    bleLastRxMs = now;
    Serial.println("[BLE] App dien thoai da ket noi");
  }
  if (bleJustDisconnected) {
    bleJustDisconnected = false;
    bleScanRequested = false;
    Serial.println("[BLE] App ngat ket noi -> cho mo lai quang ba");
  }

  // Khởi động lại quảng bá BLE không chặn sau 250ms kể từ lúc ngắt kết nối (chống lỗi GATT 133)
  if (bleActive && bleShouldRestartAdv) {
    if (bleRestartAdvAtMs == 0) {
      bleRestartAdvAtMs = now + 250UL;
    } else if (static_cast<long>(now - bleRestartAdvAtMs) >= 0) {
      bleShouldRestartAdv = false;
      bleRestartAdvAtMs = 0;
      if (!bleClientConnected) {
        BLEDevice::startAdvertising();
        Serial.println("[BLE] Da mo lai quang ba Bluetooth");
      }
    }
  } else {
    bleRestartAdvAtMs = 0;
  }

  if (bleActive) {
    processBleStream(now);
    if (bleScanRequested) {
      bleScanRequested = false;
      runBleWifiScan();
    }
  }

  // Theo dõi WiFi không chặn
  if (WiFi.status() == WL_CONNECTED) {
    if (wifiConnecting) {
      wifiConnecting = false;
      lastPollMs = 0;
      Serial.printf("[WiFi] Da ket noi: %s (RSSI %d dBm)\n",
                    WiFi.localIP().toString().c_str(), WiFi.RSSI());
      notifyBleStatus();
      // Ngay khi có WiFi: đồng bộ các công tắc vật lý đã bấm trong lúc mất mạng + xác thực Firebase ngay
      pushPendingRelayStatesToFirestore();
      if (cfgMode == "firebase" && ensureFirebaseToken() && !cfgFbUid.isEmpty()) {
        pushHardwareDocToFirestore();
        notifyBleStatus();
      }
    }
  } else if (now - lastWifiAttemptMs >= WIFI_RETRY_MS) {
    startWiFiConnection();
  }

  // Kiểm tra lệnh mới từ Firestore (hoặc VPS)
  if (WiFi.status() == WL_CONNECTED && now - lastPollMs >= cfgPollMs) {
    lastPollMs = now;
    pollNetwork();
  }

  // Gửi heartbeat lên Firestore mỗi 10 giây (để App Web/PWA hiển thị đèn xanh online theo thời gian thực)
  if (WiFi.status() == WL_CONNECTED && cfgMode == "firebase" && !fbIdToken.isEmpty() && !cfgFbUid.isEmpty()) {
    if (!hwInitialSynced || (now - lastHwHeartbeatMs >= HW_HEARTBEAT_MS)) {
      pushHardwareDocToFirestore();
    }
  }
}
