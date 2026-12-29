/*
 * MTMN SMART — Firmware dành riêng cho ESP32-C3 Super Mini
 * (Chạy song song WiFi + Bluetooth BLE + Firebase Cloud Firestore, không cần VPS)
 *
 * Đặc điểm tối ưu cho ESP32-C3 Super Mini:
 *   1. Flash firmware MỘT LẦN DUY NHẤT — sau đó có thể ĐỔI CHÂN NGÕ RA/VÀO (Relay, TTP223, IR, RF)
 *      bất kỳ lúc nào qua Web (http://192.168.4.1/pins hoặc http://<IP_ESP32>/pins), Bluetooth BLE hoặc USB Serial
 *      mà KHÔNG cần sửa code hay nạp lại khi thay đổi phần cứng!
 *   2. Sơ đồ chân mặc định ban đầu (tránh xung đột Boot GPIO 2,8,9 / Flash 11-17 / USB 18,19):
 *        - Relay 1 (quat_phong_ngu): GPIO 4 (Active LOW)
 *        - Relay 2 (den_phong_ngu):  GPIO 5 (Active LOW)
 *        - Relay 3 (den_ngu):        GPIO 6 (Active LOW)
 *        - Relay 4 (den_san_vuon):   -1 (Tắt/dự phòng — giải phóng GPIO 7 cho cảm ứng #3)
 *        - Nút cảm ứng TTP223 #1:    GPIO 20 -> Relay 1
 *        - Nút cảm ứng TTP223 #2:    GPIO 21 -> Relay 2
 *        - Nút cảm ứng TTP223 #3:    GPIO 7  -> Relay 3
 *        - Thu / Phát IR:            GPIO 0 / GPIO 1 (có thể đặt -1 để tắt và lấy chân dùng việc khác)
 *        - Thu / Phát RF 433MHz:     GPIO 3 / GPIO 10 (có thể đặt -1 để tắt và lấy chân dùng việc khác)
 *        - Đèn LED xanh trên bo:     GPIO 8 (Active LOW — mặc định báo trạng thái Relay, đổi chế độ được qua Web/App/BLE/Serial)
 *        - Nút BOOT trên bo:         GPIO 9 (Bấm nhanh: bật/tắt Relay 1; giữ 2.5s: phát WiFi cài đặt; giữ 6.5s: xóa cấu hình)
 *   3. Giảm nhẹ công suất phát WiFi (`WIFI_POWER_11dBm`) giúp khắc phục lỗi kén WiFi / sụt áp
 *      thường gặp trên các mạch ESP32-C3 Super Mini dùng anten gốm nhỏ.
 *
 * Thiết lập bắt buộc trong Arduino IDE (menu Tools):
 *   - Board:            ESP32C3 Dev Module
 *   - USB CDC On Boot:  Enabled          (Bắt buộc để xem Serial & nhả GPIO 20/21 khỏi UART0)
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

// ======== SƠ ĐỒ CHÂN MẶC ĐỊNH BAN ĐẦU (đổi lại bất kỳ lúc nào qua Web/BLE/Serial mà không cần nạp lại code) ========
constexpr int PIN_RELAY_1    = 4;
constexpr int PIN_RELAY_2    = 5;
constexpr int PIN_RELAY_3    = 6;
constexpr int PIN_RELAY_4    = -1; // Dự phòng (giải phóng GPIO 7 cho cảm ứng #3)
constexpr int PIN_STATUS_LED = 8;  // LED xanh dương gắn sẵn trên bo Super Mini (LOW = sáng)
constexpr int PIN_BOOT_BTN   = 9;  // Nút BOOT gắn sẵn trên bo Super Mini (LOW = nhấn)

// 3 nút cảm ứng TTP223 mặc định ghép sẵn với 3 relay đầu tiên (đổi GPIO bất kỳ lúc nào qua Web/BLE/Serial)
#define ENABLE_TOUCH_BUTTONS 1
constexpr int PIN_TOUCH_1        = 20; // Chạm để bật/tắt Thiết bị 1 (quat_phong_ngu / GPIO 4)
constexpr int PIN_TOUCH_2        = 21; // Chạm để bật/tắt Thiết bị 2 (den_phong_ngu / GPIO 5)
constexpr int PIN_TOUCH_3        = 7;  // Chạm để bật/tắt Thiết bị 3 (den_ngu / GPIO 6)
constexpr bool TOUCH_ACTIVE_HIGH = true;

#if ENABLE_IR_RF
constexpr int PIN_IR_RX      = 0;  // Thu IR VS1838B (đặt -1 trong cấu hình nếu không dùng)
constexpr int PIN_IR_TX      = 1;  // Phát IR qua transistor S8050/2N2222 (đặt -1 nếu không dùng)
constexpr int PIN_RF_RX      = 3;  // Thu RF 433MHz (đặt -1 nếu không dùng)
constexpr int PIN_RF_TX      = 10; // Phát RF 433MHz H34A-433 (đặt -1 nếu không dùng)
#endif

constexpr bool RELAY_ACTIVE_LOW = true;
constexpr bool LED_ACTIVE_LOW   = true;

// Danh sách GPIO hợp lệ trên ESP32-C3 Super Mini (loại trừ 8=LED, 9=BOOT, 11-17=Flash, 18-19=USB)
const int SAFE_C3_GPIOS[] = {0, 1, 2, 3, 4, 5, 6, 7, 10, 20, 21};
constexpr size_t SAFE_C3_GPIO_COUNT = sizeof(SAFE_C3_GPIOS) / sizeof(SAFE_C3_GPIOS[0]);

struct RelayMap {
  char deviceId[40];
  int gpio;       // -1 = tắt kênh này
  bool activeLow; // true = Active LOW, false = Active HIGH
  bool state;
};

// Ánh xạ ID document Firestore với 4 kênh Relay (có thể sửa ID, GPIO, Active LOW/HIGH sau khi flash)
RelayMap RELAYS[] = {
  {"k1", PIN_RELAY_1, RELAY_ACTIVE_LOW, false},
  {"k2", PIN_RELAY_2, RELAY_ACTIVE_LOW, false},
  {"k3", PIN_RELAY_3, RELAY_ACTIVE_LOW, false},
  {"k4", PIN_RELAY_4, RELAY_ACTIVE_LOW, false},
};
constexpr size_t RELAY_COUNT = sizeof(RELAYS) / sizeof(RELAYS[0]);

int cfgIrRx = 0;
int cfgIrTx = 1;
int cfgRfRx = 3;
int cfgRfTx = 10;
// Chế độ đèn LED xanh trên bo (GPIO 8): "wifi" (mặc định) | "relay_any" | "relay_1" | "relay_2" | "relay_3" | "relay_4" | "pulse" | "off"
String cfgLedMode = "wifi";

Preferences prefs;

#if ENABLE_IR_RF
IRrecv* irrecv = nullptr;
IRsend* irsend = nullptr;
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

// Trạng thái WiFi, nút nhấn, đồng bộ phần cứng & LED
bool wifiConnecting = false;
unsigned long lastWifiAttemptMs = 0;
unsigned long lastPollMs = 0;
unsigned long lastHwSyncMs = 0;
unsigned long lastHwHeartbeatMs = 0;
unsigned long lastNetworkOkMs = 0;
unsigned long connectedReadySinceMs = 0;
unsigned long offlineSinceMs = 0;
unsigned long localAppliedRev = 0;
bool hwInitialSynced = false;
unsigned long lastSignalMs = 0;
unsigned long lastLedMs = 0;
bool ledPhase = false;
bool ledPulseActive = false;
unsigned long ledPulseUntilMs = 0;
constexpr unsigned long WIFI_RETRY_MS = 15000;
constexpr unsigned long HW_SYNC_INTERVAL_MS = 10000;
constexpr unsigned long HW_HEARTBEAT_MS = 10000;
constexpr unsigned long SIGNAL_DEBOUNCE_MS = 800;
constexpr unsigned long BLE_FALLBACK_START_MS = 30000;
constexpr unsigned long BLE_OFFLINE_REOPEN_MS = 60000;
constexpr unsigned long BLE_REBOOT_REOPEN_MS = 120000;
constexpr unsigned long BLE_IDLE_SHUTDOWN_MS = 15000;
constexpr unsigned long BLE_CONNECTED_MAX_HOLD_MS = 45000;

// Nút BOOT vật lý (GPIO 9)
bool btnPrevLow = false;
unsigned long btnDownMs = 0;
bool btnApHandled = false;
bool btnResetHandled = false;

// 3 nút cảm ứng TTP223 (hoặc nút nhấn / cảm biến mức logic — cấu hình động qua Web/BLE/Serial)
struct TouchButtonState {
  int gpio;          // -1 = tắt nút này
  size_t relayIndex; // 0..3
  bool activeHigh;   // true = TTP223 Active HIGH, false = Active LOW (nút nhấn GND)
  bool lastRaw;
  bool stableActive;
  unsigned long lastChangeMs;
  unsigned long lastToggleMs;
};

#if ENABLE_TOUCH_BUTTONS
TouchButtonState TOUCH_BTNS[] = {
  {PIN_TOUCH_1, 0, TOUCH_ACTIVE_HIGH, false, false, 0, 0},
  {PIN_TOUCH_2, 1, TOUCH_ACTIVE_HIGH, false, false, 0, 0},
  {PIN_TOUCH_3, 2, TOUCH_ACTIVE_HIGH, false, false, 0, 0},
};
constexpr size_t TOUCH_BTN_COUNT = sizeof(TOUCH_BTNS) / sizeof(TOUCH_BTNS[0]);
#endif

// Bộ đệm nhận lệnh từ USB Serial Monitor
String serialLineBuf;

// Web Portal (`MTMN-SMART-SETUP` 192.168.4.1 & LAN http://<IP_ESP32>/)
WebServer setupServer(80);
DNSServer setupDns;
bool setupApActive = false;
bool webServerStarted = false;
unsigned long setupApStartedMs = 0;
unsigned long setupApStopAtMs = 0;

// Đối tượng Bluetooth BLE + Bộ đệm ghép gói an toàn theo MTU nhỏ
BLEServer* bleServer = nullptr;
BLECharacteristic* bleTxChar = nullptr;
bool bleActive = false;
bool bleWasDeinit = false;
bool forceBleOnBoot = false;
bool bleClientConnected = false;
bool bleShouldRestartAdv = false;
String bleIsrRxQueue;
String bleStreamBuf;
unsigned long bleLastRxMs = 0;
portMUX_TYPE bleMux = portMUX_INITIALIZER_UNLOCKED;

void setupBle();
void shutdownBleCompletely();
void ensureBleEnabled(bool allowReboot);

bool isSafeC3Gpio(int gpio) {
  if (gpio == -1) return true; // -1 = tắt chức năng
  for (size_t i = 0; i < SAFE_C3_GPIO_COUNT; i++) {
    if (SAFE_C3_GPIOS[i] == gpio) return true;
  }
  return false;
}

void writeRelayPin(int gpio, bool activeLow, bool on) {
  if (gpio < 0) return;
  int level = activeLow ? (on ? LOW : HIGH) : (on ? HIGH : LOW);
  digitalWrite(gpio, level);
}

void setStatusLed(bool on) {
  int level = LED_ACTIVE_LOW ? (on ? LOW : HIGH) : (on ? HIGH : LOW);
  digitalWrite(PIN_STATUS_LED, level);
}

bool isValidLedMode(const String& m) {
  return m == "relay_any" || m == "relay_1" || m == "relay_2" ||
         m == "relay_3" || m == "relay_4" || m == "wifi" ||
         m == "pulse" || m == "off";
}

void triggerLedPulse(unsigned long durationMs = 180) {
  if (cfgLedMode == "off") return;
  ledPulseActive = true;
  ledPulseUntilMs = millis() + durationMs;
}

void updateStatusLed(unsigned long now) {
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
    // Luôn tắt, chỉ nháy sáng 1 lần khi có tín hiệu tác động đến relay
    setStatusLed(pulsing);
    return;
  }

  bool baseOn = false;
  if (cfgLedMode == "relay_any") {
    for (size_t i = 0; i < RELAY_COUNT; i++) {
      if (RELAYS[i].gpio >= 0 && RELAYS[i].state) {
        baseOn = true;
        break;
      }
    }
  } else if (cfgLedMode == "relay_1" || cfgLedMode == "relay_2" ||
             cfgLedMode == "relay_3" || cfgLedMode == "relay_4") {
    size_t idx = static_cast<size_t>(cfgLedMode.charAt(6) - '1');
    baseOn = (idx < RELAY_COUNT && RELAYS[idx].gpio >= 0 && RELAYS[idx].state);
  } else {
    // Chế độ "wifi" (mặc định):
    // - Đang tìm WiFi / chưa có mạng: nháy nhanh (150ms)
    // - Đã có WiFi nhưng chờ Firebase: nháy vừa (450ms)
    // - Đã kết nối WiFi + Firebase thành công: nháy chậm (1200ms)
    unsigned long intervalMs = 150;
    if (WiFi.status() == WL_CONNECTED) {
      bool fbReady = (cfgMode != "firebase") || (!fbIdToken.isEmpty() && !cfgFbUid.isEmpty());
      intervalMs = fbReady ? 1200 : 450;
    }
    if (now - lastLedMs >= intervalMs) {
      lastLedMs = now;
      ledPhase = !ledPhase;
    }
    baseOn = ledPhase;
  }

  // Nháy đảo trạng thái 1 lần (180ms) mỗi khi relay nhận lệnh đóng/ngắt
  setStatusLed(pulsing ? !baseOn : baseOn);
}

void savePinConfigToNvs() {
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    char kPin[10], kId[10], kLow[10];
    snprintf(kPin, sizeof(kPin), "r%u_pin", static_cast<unsigned>(i));
    snprintf(kId, sizeof(kId), "r%u_id", static_cast<unsigned>(i));
    snprintf(kLow, sizeof(kLow), "r%u_alow", static_cast<unsigned>(i));
    prefs.putInt(kPin, RELAYS[i].gpio);
    prefs.putString(kId, RELAYS[i].deviceId);
    prefs.putBool(kLow, RELAYS[i].activeLow);
  }
#if ENABLE_TOUCH_BUTTONS
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    char kPin[10], kRel[10], kHi[10];
    snprintf(kPin, sizeof(kPin), "t%u_pin", static_cast<unsigned>(i));
    snprintf(kRel, sizeof(kRel), "t%u_rel", static_cast<unsigned>(i));
    snprintf(kHi, sizeof(kHi), "t%u_ahi", static_cast<unsigned>(i));
    prefs.putInt(kPin, TOUCH_BTNS[i].gpio);
    prefs.putUChar(kRel, static_cast<uint8_t>(TOUCH_BTNS[i].relayIndex));
    prefs.putBool(kHi, TOUCH_BTNS[i].activeHigh);
  }
#endif
  prefs.putInt("ir_rx", cfgIrRx);
  prefs.putInt("ir_tx", cfgIrTx);
  prefs.putInt("rf_rx", cfgRfRx);
  prefs.putInt("rf_tx", cfgRfTx);
  prefs.putString("led_mode", cfgLedMode);
}

void resetPinDefaultsToNvs() {
  const char* defIds[4] = {"k1", "k2", "k3", "k4"};
  const int defPins[4] = {PIN_RELAY_1, PIN_RELAY_2, PIN_RELAY_3, PIN_RELAY_4};
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    strlcpy(RELAYS[i].deviceId, defIds[i], sizeof(RELAYS[i].deviceId));
    RELAYS[i].gpio = defPins[i];
    RELAYS[i].activeLow = RELAY_ACTIVE_LOW;
  }
#if ENABLE_TOUCH_BUTTONS
  TOUCH_BTNS[0].gpio = PIN_TOUCH_1;
  TOUCH_BTNS[0].relayIndex = 0;
  TOUCH_BTNS[0].activeHigh = TOUCH_ACTIVE_HIGH;
  TOUCH_BTNS[1].gpio = PIN_TOUCH_2;
  TOUCH_BTNS[1].relayIndex = 1;
  TOUCH_BTNS[1].activeHigh = TOUCH_ACTIVE_HIGH;
  TOUCH_BTNS[2].gpio = PIN_TOUCH_3;
  TOUCH_BTNS[2].relayIndex = 2;
  TOUCH_BTNS[2].activeHigh = TOUCH_ACTIVE_HIGH;
#endif
  cfgIrRx = 0;
  cfgIrTx = 1;
  cfgRfRx = 3;
  cfgRfTx = 10;
  cfgLedMode = "wifi";
  savePinConfigToNvs();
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

  // Tải sơ đồ chân Relay động từ NVS
  const int defPins[4] = {PIN_RELAY_1, PIN_RELAY_2, PIN_RELAY_3, PIN_RELAY_4};
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    char kPin[10], kId[10], kLow[10], kState[12];
    snprintf(kPin, sizeof(kPin), "r%u_pin", static_cast<unsigned>(i));
    snprintf(kId, sizeof(kId), "r%u_id", static_cast<unsigned>(i));
    snprintf(kLow, sizeof(kLow), "r%u_alow", static_cast<unsigned>(i));
    snprintf(kState, sizeof(kState), "rel_%u", static_cast<unsigned>(i));

    int loadedPin = prefs.getInt(kPin, defPins[i]);
    if (!isSafeC3Gpio(loadedPin)) loadedPin = defPins[i];
    RELAYS[i].gpio = loadedPin;

    String loadedId = prefs.getString(kId, RELAYS[i].deviceId);
    loadedId.trim();
    if (!loadedId.isEmpty()) {
      strlcpy(RELAYS[i].deviceId, loadedId.c_str(), sizeof(RELAYS[i].deviceId));
    }

    RELAYS[i].activeLow = prefs.getBool(kLow, RELAY_ACTIVE_LOW);
    bool saved = prefs.getBool(kState, false);
    RELAYS[i].state = saved;
    if (RELAYS[i].gpio >= 0) {
      pinMode(RELAYS[i].gpio, OUTPUT);
      writeRelayPin(RELAYS[i].gpio, RELAYS[i].activeLow, saved);
    }
  }

#if ENABLE_TOUCH_BUTTONS
  const int defTouchPins[3] = {PIN_TOUCH_1, PIN_TOUCH_2, PIN_TOUCH_3};
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    char kPin[10], kRel[10], kHi[10];
    snprintf(kPin, sizeof(kPin), "t%u_pin", static_cast<unsigned>(i));
    snprintf(kRel, sizeof(kRel), "t%u_rel", static_cast<unsigned>(i));
    snprintf(kHi, sizeof(kHi), "t%u_ahi", static_cast<unsigned>(i));

    int tp = prefs.getInt(kPin, defTouchPins[i]);
    if (!isSafeC3Gpio(tp)) tp = defTouchPins[i];
    TOUCH_BTNS[i].gpio = tp;

    uint8_t relIdx = prefs.getUChar(kRel, static_cast<uint8_t>(i));
    TOUCH_BTNS[i].relayIndex = (relIdx < RELAY_COUNT) ? relIdx : i;
    TOUCH_BTNS[i].activeHigh = prefs.getBool(kHi, TOUCH_ACTIVE_HIGH);
  }
#endif

  cfgIrRx = prefs.getInt("ir_rx", 0);
  cfgIrTx = prefs.getInt("ir_tx", 1);
  cfgRfRx = prefs.getInt("rf_rx", 3);
  cfgRfTx = prefs.getInt("rf_tx", 10);
  if (!isSafeC3Gpio(cfgIrRx)) cfgIrRx = 0;
  if (!isSafeC3Gpio(cfgIrTx)) cfgIrTx = 1;
  if (!isSafeC3Gpio(cfgRfRx)) cfgRfRx = 3;
  if (!isSafeC3Gpio(cfgRfTx)) cfgRfTx = 10;
  cfgLedMode = prefs.getString("led_mode", "wifi");
  cfgLedMode.trim();
  if (!isValidLedMode(cfgLedMode)) cfgLedMode = "wifi";
  localAppliedRev = prefs.getULong("hw_rev", 0);
  forceBleOnBoot = prefs.getBool("force_ble", false);
  if (forceBleOnBoot) {
    prefs.putBool("force_ble", false);
  }
  updateStatusLed(millis());
}

bool setRelayById(const char* id, bool on, bool persist = true) {
  if (!id) return false;
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (RELAYS[i].gpio >= 0 && strcmp(RELAYS[i].deviceId, id) == 0) {
      if (RELAYS[i].state != on) {
        RELAYS[i].state = on;
        writeRelayPin(RELAYS[i].gpio, RELAYS[i].activeLow, on);
        triggerLedPulse(180);
        updateStatusLed(millis());
        if (persist) {
          char key[12];
          snprintf(key, sizeof(key), "rel_%u", static_cast<unsigned>(i));
          prefs.putBool(key, on);
        }
        Serial.printf("[RELAY] %s (GPIO %d) -> %s\n", id, RELAYS[i].gpio, on ? "ON" : "OFF");
      }
      return true;
    }
  }
  return false;
}

bool toggleRelayById(const char* id) {
  if (!id) return false;
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (RELAYS[i].gpio >= 0 && strcmp(RELAYS[i].deviceId, id) == 0) {
      return setRelayById(id, !RELAYS[i].state, true);
    }
  }
  return false;
}

String buildPinsJson() {
  JsonDocument doc;
  JsonArray relArr = doc["relays"].to<JsonArray>();
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    JsonObject o = relArr.add<JsonObject>();
    o["ch"] = i + 1;
    o["gpio"] = RELAYS[i].gpio;
    o["id"] = RELAYS[i].deviceId;
    o["activeLow"] = RELAYS[i].activeLow;
    o["on"] = RELAYS[i].state;
  }
#if ENABLE_TOUCH_BUTTONS
  JsonArray tArr = doc["touch"].to<JsonArray>();
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    JsonObject o = tArr.add<JsonObject>();
    o["ch"] = i + 1;
    o["gpio"] = TOUCH_BTNS[i].gpio;
    o["relay"] = TOUCH_BTNS[i].relayIndex + 1;
    o["activeHigh"] = TOUCH_BTNS[i].activeHigh;
  }
#endif
  doc["irRx"] = cfgIrRx;
  doc["irTx"] = cfgIrTx;
  doc["rfRx"] = cfgRfRx;
  doc["rfTx"] = cfgRfTx;
  doc["ledMode"] = cfgLedMode;
  String out;
  serializeJson(doc, out);
  return out;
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
  doc["bleActive"] = bleActive;
  doc["fb"]      = (!fbIdToken.isEmpty() && !cfgFbUid.isEmpty());
  doc["setupap"] = setupApActive;
  doc["pollms"]  = cfgPollMs;
  doc["ledMode"] = cfgLedMode;

  JsonObject devs = doc["devices"].to<JsonObject>();
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (RELAYS[i].gpio >= 0) {
      devs[RELAYS[i].deviceId] = RELAYS[i].state ? "on" : "off";
    }
  }

  String out;
  serializeJson(doc, out);
  return out;
}

void notifyBleStatus() {
  if (!bleActive || !bleTxChar) return;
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
  if (strcmp(protocol, "ir") == 0 && irsend != nullptr) {
    if (irrecv != nullptr) irrecv->disableIRIn();
    irsend->sendNEC(value, bits > 0 ? bits : 32);
    delay(40);
    if (irrecv != nullptr) irrecv->enableIRIn();
    Serial.printf("[IR TX] %s (%d bit)\n", codeStr, bits);
  } else if (strcmp(protocol, "rf") == 0 && cfgRfTx >= 0) {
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
  WiFi.softAPdisconnect(true);
  setupApActive = false;
  setupApStopAtMs = 0;
  if (hasValidWifiConfig()) {
    WiFi.mode(WIFI_STA);
    WiFi.setTxPower(WIFI_POWER_11dBm);
  }
  Serial.println("[SETUP AP] Da tat WiFi cai dat MTMN-SMART-SETUP (van giu trang cau hinh qua IP mang nha)");
  notifyBleStatus();
}

String buildGpioOptionsHtml(int selectedPin) {
  String out = "<option value='-1'";
  if (selectedPin == -1) out += " selected";
  out += ">Tắt (Không dùng)</option>";
  for (size_t i = 0; i < SAFE_C3_GPIO_COUNT; i++) {
    int p = SAFE_C3_GPIOS[i];
    out += "<option value='" + String(p) + "'";
    if (selectedPin == p) out += " selected";
    out += ">GPIO " + String(p);
    if (p == 2) out += " (Cẩn thận: strapping)";
    else if (p == 20 || p == 21) out += " (UART0/USB CDC)";
    out += "</option>";
  }
  return out;
}

void sendPortalPage() {
  String currentSsid = hasValidWifiConfig() ? htmlEscape(cfgWifiSsid) : "";
  String currentUid = htmlEscape(cfgFbUid);
  String lanIp = (WiFi.status() == WL_CONNECTED) ? WiFi.localIP().toString() : "";
  String html = F(
    "<!doctype html><html lang='vi'><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>Cài đặt MTMN SMART</title>"
    "<style>"
    "*{box-sizing:border-box}body{margin:0;background:#070a0f;color:#eef2f6;font-family:system-ui,-apple-system,sans-serif;padding:16px}"
    ".card{max-width:460px;margin:0 auto;background:#10161e;border:1px solid #232f3e;border-radius:18px;padding:18px}"
    "h1{font-size:17px;margin:0 0 4px;color:#fff}p{font-size:12.5px;color:#8b9bb0;margin:0 0 12px;line-height:1.45}"
    ".tabs{display:flex;gap:8px;margin-bottom:14px}"
    ".tab{flex:1;text-align:center;padding:9px 8px;border-radius:10px;text-decoration:none;font-size:12.5px;font-weight:700;background:#151d28;color:#cbd5e1;border:1px solid #232f3e}"
    ".tab.on{background:#f59e0b;color:#090d12;border-color:#f59e0b}"
    "label{display:block;font-size:12px;font-weight:600;color:#cbd5e1;margin:12px 0 5px}"
    "input,select,textarea{width:100%;background:#090d12;color:#fff;border:1px solid #232f3e;border-radius:10px;padding:11px 12px;font-size:14px}"
    "textarea{min-height:74px;font-family:monospace;font-size:12px}"
    ".row{display:flex;gap:8px;align-items:center}.btn{width:100%;margin-top:16px;background:#f59e0b;color:#090d12;border:0;border-radius:11px;padding:13px;font-size:14px;font-weight:800;cursor:pointer}"
    ".scan{background:#151d28;color:#e2e8f0;border:1px solid #2c3a4e;border-radius:10px;padding:10px 12px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}"
    ".hint{font-size:11px;color:#8b9bb0;margin-top:4px}"
    ".badge{display:inline-block;background:#132a21;color:#34d399;border:1px solid #1d6e52;border-radius:8px;padding:4px 9px;font-size:11px;margin-bottom:10px}"
    "</style></head><body><div class='card'>"
    "<h1>MTMN SMART</h1>"
    "<div class='tabs'><a class='tab on' href='/'>WiFi &amp; Firebase</a><a class='tab' href='/pins'>Cấu hình chân GPIO</a></div>");
  if (!lanIp.isEmpty()) {
    html += "<div class='badge'>Đang nối WiFi · IP LAN: " + lanIp + "</div>";
  }
  html += F(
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

void sendPinsPage() {
  String html = F(
    "<!doctype html><html lang='vi'><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>Cấu hình chân GPIO — MTMN SMART</title>"
    "<style>"
    "*{box-sizing:border-box}body{margin:0;background:#070a0f;color:#eef2f6;font-family:system-ui,-apple-system,sans-serif;padding:14px}"
    ".card{max-width:520px;margin:0 auto;background:#10161e;border:1px solid #232f3e;border-radius:18px;padding:16px}"
    "h1{font-size:17px;margin:0 0 4px;color:#fff}h2{font-size:13.5px;margin:14px 0 8px;color:#f59e0b}"
    "p{font-size:12px;color:#8b9bb0;margin:0 0 12px;line-height:1.45}"
    ".tabs{display:flex;gap:8px;margin-bottom:12px}"
    ".tab{flex:1;text-align:center;padding:9px 8px;border-radius:10px;text-decoration:none;font-size:12.5px;font-weight:700;background:#151d28;color:#cbd5e1;border:1px solid #232f3e}"
    ".tab.on{background:#f59e0b;color:#090d12;border-color:#f59e0b}"
    ".box{background:#090d12;border:1px solid #1e293b;border-radius:12px;padding:10px;margin-bottom:9px}"
    ".boxhead{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12.5px;font-weight:700;color:#e2e8f0}"
    ".grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}"
    "label{display:block;font-size:11px;color:#94a3b8;margin-bottom:3px}"
    "input,select{width:100%;background:#10161e;color:#fff;border:1px solid #232f3e;border-radius:8px;padding:8px 9px;font-size:13px}"
    ".btn{width:100%;margin-top:14px;background:#f59e0b;color:#090d12;border:0;border-radius:11px;padding:13px;font-size:14px;font-weight:800;cursor:pointer}"
    ".btn2{width:100%;margin-top:8px;background:#151d28;color:#cbd5e1;border:1px solid #2c3a4e;border-radius:10px;padding:10px;font-size:12.5px;font-weight:700;cursor:pointer}"
    ".tbtn{background:#151d28;color:#34d399;border:1px solid #1d6e52;border-radius:7px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer}"
    "</style></head><body><div class='card'>"
    "<h1>Cấu hình Ngõ ra / Vào ESP32-C3</h1>"
    "<div class='tabs'><a class='tab' href='/'>WiFi &amp; Firebase</a><a class='tab on' href='/pins'>Cấu hình chân GPIO</a></div>"
    "<p>Đổi chân GPIO, tên thiết bị Firestore hoặc tắt module không dùng mà không cần nạp lại code. Chừa trống chân <b>8 (LED)</b>, <b>9 (BOOT)</b>, <b>18–19 (USB)</b>.</p>"
    "<form method='POST' action='/savepins'>"
    "<h2>1. 4 Kênh Ngõ ra (Relay / Đèn / Quạt)</h2>");

  for (size_t i = 0; i < RELAY_COUNT; i++) {
    String idx = String(i);
    html += "<div class='box'><div class='boxhead'><span>Kênh " + String(i + 1) + "</span>";
    if (RELAYS[i].gpio >= 0) {
      html += "<button type='button' class='tbtn' onclick=\"testRel('" + htmlEscape(RELAYS[i].deviceId) + "',this)\">";
      html += RELAYS[i].state ? "Đang BẬT (Thử đảo)" : "Đang TẮT (Thử đảo)";
      html += "</button>";
    }
    html += "</div><div class='grid'>";
    html += "<div><label>Chân GPIO</label><select name='r" + idx + "_pin'>" + buildGpioOptionsHtml(RELAYS[i].gpio) + "</select></div>";
    html += "<div><label>Kiểu kích</label><select name='r" + idx + "_alow'>";
    html += "<option value='1'" + String(RELAYS[i].activeLow ? " selected" : "") + ">Active LOW (Relay opto)</option>";
    html += "<option value='0'" + String(!RELAYS[i].activeLow ? " selected" : "") + ">Active HIGH (MOSFET/LED)</option>";
    html += "</select></div></div>";
    html += "<div style='margin-top:6px'><label>ID thiết bị trên Firestore</label><input name='r" + idx + "_id' maxlength='38' value='" + htmlEscape(RELAYS[i].deviceId) + "'></div>";
    html += "</div>";
  }

#if ENABLE_TOUCH_BUTTONS
  html += F("<h2>2. 3 Nút cảm ứng TTP223 / Nút nhấn</h2>");
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    String idx = String(i);
    html += "<div class='box'><div class='boxhead'><span>Nút cảm ứng #" + String(i + 1) + "</span></div><div class='grid'>";
    html += "<div><label>Chân GPIO</label><select name='t" + idx + "_pin'>" + buildGpioOptionsHtml(TOUCH_BTNS[i].gpio) + "</select></div>";
    html += "<div><label>Điều khiển kênh</label><select name='t" + idx + "_rel'>";
    for (size_t r = 0; r < RELAY_COUNT; r++) {
      html += "<option value='" + String(r) + "'" + String(TOUCH_BTNS[i].relayIndex == r ? " selected" : "") + ">Kênh " + String(r + 1) + " (" + htmlEscape(RELAYS[r].deviceId) + ")</option>";
    }
    html += "</select></div></div>";
    html += "<div style='margin-top:6px'><label>Mức kích ngõ vào</label><select name='t" + idx + "_ahi'>";
    html += "<option value='1'" + String(TOUCH_BTNS[i].activeHigh ? " selected" : "") + ">Active HIGH (TTP223 / RCWL-0516)</option>";
    html += "<option value='0'" + String(!TOUCH_BTNS[i].activeHigh ? " selected" : "") + ">Active LOW (Nút nhấn nối GND)</option>";
    html += "</select></div></div>";
  }
#endif

  html += F("<h2>3. Thu / Phát Hồng ngoại IR &amp; RF 433MHz</h2><div class='box'><div class='grid'>");
  html += "<div><label>Thu IR (VS1838B)</label><select name='ir_rx'>" + buildGpioOptionsHtml(cfgIrRx) + "</select></div>";
  html += "<div><label>Phát IR (LED IR)</label><select name='ir_tx'>" + buildGpioOptionsHtml(cfgIrTx) + "</select></div>";
  html += "<div><label>Thu RF 433MHz</label><select name='rf_rx'>" + buildGpioOptionsHtml(cfgRfRx) + "</select></div>";
  html += "<div><label>Phát RF (H34A-433)</label><select name='rf_tx'>" + buildGpioOptionsHtml(cfgRfTx) + "</select></div>";
  html += F("</div></div>");
  html += F("<h2>4. Đèn LED báo trạng thái trên mạch (GPIO 8)</h2><div class='box'><label>Chế độ hiển thị đèn LED xanh</label><select name='led_mode'>");
  html += "<option value='wifi'" + String(cfgLedMode == "wifi" ? " selected" : "") + ">Báo mạng (Tìm WiFi nháy nhanh · Đã nối nháy chậm · Bấm nút nháy 1 cái)</option>";
  html += "<option value='pulse'" + String(cfgLedMode == "pulse" ? " selected" : "") + ">Nháy 1 lần khi bấm công tắc (báo tín hiệu đến relay)</option>";
  html += "<option value='relay_any'" + String(cfgLedMode == "relay_any" ? " selected" : "") + ">Báo Relay (Sáng khi có ít nhất 1 relay BẬT)</option>";
  for (size_t r = 0; r < RELAY_COUNT; r++) {
    String val = "relay_" + String(r + 1);
    html += "<option value='" + val + "'" + String(cfgLedMode == val ? " selected" : "") + ">Theo Kênh " + String(r + 1) + " (" + htmlEscape(RELAYS[r].deviceId) + ")</option>";
  }
  html += "<option value='off'" + String(cfgLedMode == "off" ? " selected" : "") + ">Luôn tắt đèn LED</option>";
  html += F("</select></div>"
    "<button class='btn' type='submit'>Lưu cấu hình chân &amp; Khởi động lại</button>"
    "</form>"
    "<form method='POST' action='/resetpins' onsubmit=\"return confirm('Khôi phục toàn bộ chân về mặc định?');\">"
    "<button class='btn2' type='submit'>Khôi phục sơ đồ chân mặc định</button>"
    "</form></div>"
    "<script>"
    "async function testRel(id,btn){try{const r=await fetch('/testrelay?id='+encodeURIComponent(id));const d=await r.json();"
    "btn.textContent=d.on?'Đang BẬT (Thử đảo)':'Đang TẮT (Thử đảo)';}catch(e){}}"
    "</script></body></html>");
  setupServer.send(200, "text/html; charset=utf-8", html);
}

void handleSavePins() {
  int nextRelPin[RELAY_COUNT];
  bool nextRelLow[RELAY_COUNT];
  String nextRelId[RELAY_COUNT];
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    String idx = String(i);
    nextRelPin[i] = setupServer.arg("r" + idx + "_pin").toInt();
    nextRelLow[i] = (setupServer.arg("r" + idx + "_alow") != "0");
    nextRelId[i] = setupServer.arg("r" + idx + "_id");
    nextRelId[i].trim();
    if (!isSafeC3Gpio(nextRelPin[i])) nextRelPin[i] = -1;
    if (nextRelId[i].isEmpty()) nextRelId[i] = "relay_" + String(i + 1);
  }

#if ENABLE_TOUCH_BUTTONS
  int nextTouchPin[TOUCH_BTN_COUNT];
  size_t nextTouchRel[TOUCH_BTN_COUNT];
  bool nextTouchHi[TOUCH_BTN_COUNT];
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    String idx = String(i);
    nextTouchPin[i] = setupServer.arg("t" + idx + "_pin").toInt();
    int relIdx = setupServer.arg("t" + idx + "_rel").toInt();
    nextTouchRel[i] = (relIdx >= 0 && relIdx < static_cast<int>(RELAY_COUNT)) ? static_cast<size_t>(relIdx) : i;
    nextTouchHi[i] = (setupServer.arg("t" + idx + "_ahi") != "0");
    if (!isSafeC3Gpio(nextTouchPin[i])) nextTouchPin[i] = -1;
  }
#endif

  int nextIrRx = setupServer.arg("ir_rx").toInt();
  int nextIrTx = setupServer.arg("ir_tx").toInt();
  int nextRfRx = setupServer.arg("rf_rx").toInt();
  int nextRfTx = setupServer.arg("rf_tx").toInt();
  if (!isSafeC3Gpio(nextIrRx)) nextIrRx = -1;
  if (!isSafeC3Gpio(nextIrTx)) nextIrTx = -1;
  if (!isSafeC3Gpio(nextRfRx)) nextRfRx = -1;
  if (!isSafeC3Gpio(nextRfTx)) nextRfTx = -1;
  String nextLedMode = setupServer.arg("led_mode");
  nextLedMode.trim();
  if (!isValidLedMode(nextLedMode)) nextLedMode = "wifi";

  // Kiểm tra trùng chân GPIO đang bật
  int usedPins[16];
  size_t usedCount = 0;
  auto pushPinCheck = [&](int p) -> bool {
    if (p < 0) return true;
    for (size_t k = 0; k < usedCount; k++) {
      if (usedPins[k] == p) return false;
    }
    if (usedCount < 16) usedPins[usedCount++] = p;
    return true;
  };

  bool conflict = false;
  int conflictPin = -1;
  for (size_t i = 0; i < RELAY_COUNT; i++) {
    if (!pushPinCheck(nextRelPin[i])) { conflict = true; conflictPin = nextRelPin[i]; break; }
  }
#if ENABLE_TOUCH_BUTTONS
  if (!conflict) {
    for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
      if (!pushPinCheck(nextTouchPin[i])) { conflict = true; conflictPin = nextTouchPin[i]; break; }
    }
  }
#endif
  if (!conflict && !pushPinCheck(nextIrRx)) { conflict = true; conflictPin = nextIrRx; }
  if (!conflict && !pushPinCheck(nextIrTx)) { conflict = true; conflictPin = nextIrTx; }
  if (!conflict && !pushPinCheck(nextRfRx)) { conflict = true; conflictPin = nextRfRx; }
  if (!conflict && !pushPinCheck(nextRfTx)) { conflict = true; conflictPin = nextRfTx; }

  if (conflict) {
    setupServer.send(400, "text/html; charset=utf-8",
      "<html><body style='background:#070a0f;color:#fecaca;font-family:sans-serif;padding:24px'>"
      "<h2>Trùng chân GPIO " + String(conflictPin) + "</h2>"
      "<p>Một chân GPIO chỉ dùng được cho 1 chức năng. Vui lòng quay lại và chọn chân khác (hoặc Tắt chức năng không dùng).</p>"
      "<a href='/pins' style='color:#f59e0b;font-weight:bold'>Quay lại sửa chân</a></body></html>");
    return;
  }

  for (size_t i = 0; i < RELAY_COUNT; i++) {
    RELAYS[i].gpio = nextRelPin[i];
    RELAYS[i].activeLow = nextRelLow[i];
    strlcpy(RELAYS[i].deviceId, nextRelId[i].c_str(), sizeof(RELAYS[i].deviceId));
  }
#if ENABLE_TOUCH_BUTTONS
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    TOUCH_BTNS[i].gpio = nextTouchPin[i];
    TOUCH_BTNS[i].relayIndex = nextTouchRel[i];
    TOUCH_BTNS[i].activeHigh = nextTouchHi[i];
  }
#endif
  cfgIrRx = nextIrRx;
  cfgIrTx = nextIrTx;
  cfgRfRx = nextRfRx;
  cfgRfTx = nextRfTx;
  cfgLedMode = nextLedMode;

  savePinConfigToNvs();
  updateStatusLed(millis());
  setupServer.send(200, "text/html; charset=utf-8",
    "<!doctype html><html lang='vi'><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<meta http-equiv='refresh' content='3;url=/pins'></head>"
    "<body style='background:#070a0f;color:#eef2f6;font-family:sans-serif;padding:24px'>"
    "<div style='max-width:420px;margin:20px auto;background:#10161e;border:1px solid #1d6e52;border-radius:16px;padding:20px'>"
    "<h2 style='color:#34d399;margin-top:0'>Đã lưu sơ đồ chân mới!</h2>"
    "<p>ESP32-C3 đang khởi động lại (khoảng 2 giây) để áp dụng phần cứng mới...</p>"
    "</div></body></html>");
  Serial.println("[PINS] Da luu cau hinh chan moi tu Web -> Khoi dong lai");
  delay(350);
  ESP.restart();
}

void handleResetPins() {
  resetPinDefaultsToNvs();
  setupServer.send(200, "text/html; charset=utf-8",
    "<html><head><meta charset='utf-8'><meta http-equiv='refresh' content='3;url=/pins'></head>"
    "<body style='background:#070a0f;color:#eef2f6;font-family:sans-serif;padding:24px'>"
    "<h2>Đã khôi phục sơ đồ chân mặc định</h2><p>Đang khởi động lại...</p></body></html>");
  delay(350);
  ESP.restart();
}

void handleApiPins() {
  setupServer.send(200, "application/json", buildPinsJson());
}

void handleToggleTest() {
  String id = setupServer.arg("id");
  id.trim();
  bool newOn = false;
  if (toggleRelayById(id.c_str())) {
    for (size_t i = 0; i < RELAY_COUNT; i++) {
      if (strcmp(RELAYS[i].deviceId, id.c_str()) == 0) {
        newOn = RELAYS[i].state;
        break;
      }
    }
    pushRelayStateToNetwork(id.c_str(), newOn);
    notifyBleStatus();
  }
  setupServer.send(200, "application/json", String("{\"ok\":true,\"on\":") + (newOn ? "true" : "false") + "}");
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
    "<p style='line-height:1.5;color:#9fb0c3;font-size:13px'>Đóng trang này sau khoảng 5–10 giây và điều khiển trên Web hoặc App điện thoại (mặc định LED xanh GPIO 8 sáng khi có Relay BẬT).</p>"
    "</div></body></html>";
  setupServer.send(200, "text/html; charset=utf-8", okHtml);

  Serial.printf("[SETUP AP] Da luu WiFi '%s' tu Web Portal\n", cfgWifiSsid.c_str());
  hwInitialSynced = false;
  lastHwSyncMs = 0;
  WiFi.disconnect(false, false);
  startWiFiConnection();
  setupApStopAtMs = millis() + 45000UL;
  notifyBleStatus();
}

void initWebPortalRoutes() {
  if (webServerStarted) return;
  setupServer.on("/", HTTP_GET, sendPortalPage);
  setupServer.on("/pins", HTTP_GET, sendPinsPage);
  setupServer.on("/save", HTTP_POST, handlePortalSave);
  setupServer.on("/savepins", HTTP_POST, handleSavePins);
  setupServer.on("/resetpins", HTTP_POST, handleResetPins);
  setupServer.on("/api/pins", HTTP_GET, handleApiPins);
  setupServer.on("/testrelay", HTTP_GET, handleToggleTest);
  setupServer.on("/scan", HTTP_GET, handlePortalScan);
  setupServer.onNotFound(sendPortalPage);
  setupServer.begin();
  webServerStarted = true;
}

void startSetupAp() {
  if (setupApActive) return;
  WiFi.mode(WIFI_AP_STA);
  IPAddress apIp(192, 168, 4, 1);
  WiFi.softAPConfig(apIp, apIp, IPAddress(255, 255, 255, 0));
  WiFi.softAP(SETUP_AP_SSID);
  WiFi.setTxPower(WIFI_POWER_11dBm);

  setupDns.start(53, "*", apIp);
  initWebPortalRoutes();

  setupApActive = true;
  setupApStartedMs = millis();
  setupApStopAtMs = 0;
  Serial.printf("[SETUP AP] Dang phat WiFi cai dat '%s' -> mo http://192.168.4.1\n", SETUP_AP_SSID);
  notifyBleStatus();
}

void sanitizeDeviceKey(const String& src, char* dst, size_t maxLen, const char* fallback) {
  String clean;
  clean.reserve(maxLen);
  for (size_t i = 0; i < src.length() && clean.length() + 1 < maxLen; i++) {
    char c = src[i];
    if (isalnum(static_cast<unsigned char>(c)) || c == '_' || c == '-') {
      clean += c;
    } else if (c == ' ') {
      clean += '_';
    }
  }
  if (clean.isEmpty()) {
    strlcpy(dst, fallback, maxLen);
  } else {
    strlcpy(dst, clean.c_str(), maxLen);
  }
}

bool pushHardwareDocToFirestore(unsigned long revToWrite, bool isCreate) {
  if (WiFi.status() != WL_CONNECTED || cfgMode != "firebase") return false;
  if (!ensureFirebaseToken() || cfgFbUid.isEmpty()) return false;

  JsonDocument doc;
  JsonArray writes = doc["writes"].to<JsonArray>();
  JsonObject w = writes.add<JsonObject>();
  JsonObject upd = w["update"].to<JsonObject>();
  upd["name"] = firestoreDbPath() + "/users/" + cfgFbUid + "/hardware/" + NODE_ID;

  JsonObject f = upd["fields"].to<JsonObject>();
  f["ownerId"]["stringValue"] = cfgFbUid;
  f["board"]["stringValue"] = "ESP32-C3 Super Mini";
  f["connected"]["booleanValue"] = true;
  f["ip"]["stringValue"] = (WiFi.status() == WL_CONNECTED) ? WiFi.localIP().toString() : "";
  f["ssid"]["stringValue"] = (WiFi.status() == WL_CONNECTED) ? WiFi.SSID() : "";

  for (size_t i = 0; i < RELAY_COUNT; i++) {
    char kPin[8], kId[8], kLow[8], defId[16];
    snprintf(kPin, sizeof(kPin), "r%uPin", static_cast<unsigned>(i + 1));
    snprintf(kId, sizeof(kId), "r%uId", static_cast<unsigned>(i + 1));
    snprintf(kLow, sizeof(kLow), "r%uLow", static_cast<unsigned>(i + 1));
    snprintf(defId, sizeof(defId), "relay_%u", static_cast<unsigned>(i + 1));
    char safeId[40];
    sanitizeDeviceKey(String(RELAYS[i].deviceId), safeId, sizeof(safeId), defId);
    f[kPin]["integerValue"] = String(RELAYS[i].gpio);
    f[kId]["stringValue"] = safeId;
    f[kLow]["booleanValue"] = RELAYS[i].activeLow;
  }

#if ENABLE_TOUCH_BUTTONS
  for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
    char kPin[8], kRel[8], kHi[8];
    snprintf(kPin, sizeof(kPin), "t%uPin", static_cast<unsigned>(i + 1));
    snprintf(kRel, sizeof(kRel), "t%uRel", static_cast<unsigned>(i + 1));
    snprintf(kHi, sizeof(kHi), "t%uHi", static_cast<unsigned>(i + 1));
    f[kPin]["integerValue"] = String(TOUCH_BTNS[i].gpio);
    f[kRel]["integerValue"] = String(static_cast<unsigned>(TOUCH_BTNS[i].relayIndex));
    f[kHi]["booleanValue"] = TOUCH_BTNS[i].activeHigh;
  }
#else
  f["t1Pin"]["integerValue"] = "-1";
  f["t2Pin"]["integerValue"] = "-1";
  f["t3Pin"]["integerValue"] = "-1";
  f["t1Rel"]["integerValue"] = "0";
  f["t2Rel"]["integerValue"] = "1";
  f["t3Rel"]["integerValue"] = "2";
  f["t1Hi"]["booleanValue"] = true;
  f["t2Hi"]["booleanValue"] = true;
  f["t3Hi"]["booleanValue"] = true;
#endif

  f["irRx"]["integerValue"] = String(cfgIrRx);
  f["irTx"]["integerValue"] = String(cfgIrTx);
  f["rfRx"]["integerValue"] = String(cfgRfRx);
  f["rfTx"]["integerValue"] = String(cfgRfTx);
  f["ledMode"]["stringValue"] = cfgLedMode;
  f["applyRev"]["integerValue"] = String(revToWrite);

  JsonArray transforms = w["updateTransforms"].to<JsonArray>();
  JsonObject tf = transforms.add<JsonObject>();
  tf["fieldPath"] = "updatedAt";
  tf["setToServerValue"] = "REQUEST_TIME";

  w["currentDocument"]["exists"] = !isCreate;

  String body, resp;
  serializeJson(doc, body);
  int code = httpRequest("POST", firestoreBaseDocsUrl() + ":commit", body, resp, "application/json", fbIdToken);
  if (code == 401) {
    fbIdToken = "";
    return false;
  }
  Serial.printf("[HW SYNC] Push hardware/%s rev=%lu -> HTTP %d\n", NODE_ID, revToWrite, code);
  if (code == 200) {
    lastNetworkOkMs = millis();
    return true;
  }
  return false;
}

int readFsInt(JsonVariantConst v, int fallback) {
  if (v.isNull()) return fallback;
  JsonVariantConst iv = v["integerValue"];
  if (!iv.isNull()) {
    const char* s = iv | "";
    if (strlen(s) > 0) return static_cast<int>(strtol(s, nullptr, 10));
    return iv.as<int>();
  }
  return fallback;
}

bool readFsBool(JsonVariantConst v, bool fallback) {
  if (v.isNull()) return fallback;
  JsonVariantConst bv = v["booleanValue"];
  if (!bv.isNull()) return bv.as<bool>();
  return fallback;
}

String readFsStr(JsonVariantConst v, const String& fallback) {
  if (v.isNull()) return fallback;
  JsonVariantConst sv = v["stringValue"];
  if (!sv.isNull()) return String(sv.as<const char*>());
  return fallback;
}

void syncHardwareWithFirestore() {
  if (WiFi.status() != WL_CONNECTED || cfgMode != "firebase") return;
  if (!ensureFirebaseToken() || cfgFbUid.isEmpty()) return;

  String url = firestoreBaseDocsUrl() + "/users/" + cfgFbUid + "/hardware/" + NODE_ID;
  String resp;
  int status = httpRequest("GET", url, "", resp, "", fbIdToken);
  if (status == 401) {
    fbIdToken = "";
    return;
  }
  if (status == 404) {
    if (pushHardwareDocToFirestore(localAppliedRev, true)) {
      hwInitialSynced = true;
    }
    return;
  }
  if (status != 200) return;

  JsonDocument doc;
  if (deserializeJson(doc, resp)) return;
  JsonObject fields = doc["fields"].as<JsonObject>();
  if (fields.isNull()) return;

  unsigned long remoteRev = static_cast<unsigned long>(max(0, readFsInt(fields["applyRev"], 0)));
  if (remoteRev > localAppliedRev) {
    int nextRelPin[RELAY_COUNT];
    bool nextRelLow[RELAY_COUNT];
    char nextRelId[RELAY_COUNT][40];
    for (size_t i = 0; i < RELAY_COUNT; i++) {
      char kPin[8], kId[8], kLow[8], defId[16];
      snprintf(kPin, sizeof(kPin), "r%uPin", static_cast<unsigned>(i + 1));
      snprintf(kId, sizeof(kId), "r%uId", static_cast<unsigned>(i + 1));
      snprintf(kLow, sizeof(kLow), "r%uLow", static_cast<unsigned>(i + 1));
      snprintf(defId, sizeof(defId), "relay_%u", static_cast<unsigned>(i + 1));
      nextRelPin[i] = readFsInt(fields[kPin], RELAYS[i].gpio);
      nextRelLow[i] = readFsBool(fields[kLow], RELAYS[i].activeLow);
      String rId = readFsStr(fields[kId], String(RELAYS[i].deviceId));
      sanitizeDeviceKey(rId, nextRelId[i], sizeof(nextRelId[i]), defId);
      if (!isSafeC3Gpio(nextRelPin[i])) nextRelPin[i] = -1;
    }

    int nextTouchPin[3] = {-1, -1, -1};
    size_t nextTouchRel[3] = {0, 1, 2};
    bool nextTouchHi[3] = {true, true, true};
#if ENABLE_TOUCH_BUTTONS
    for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
      char kPin[8], kRel[8], kHi[8];
      snprintf(kPin, sizeof(kPin), "t%uPin", static_cast<unsigned>(i + 1));
      snprintf(kRel, sizeof(kRel), "t%uRel", static_cast<unsigned>(i + 1));
      snprintf(kHi, sizeof(kHi), "t%uHi", static_cast<unsigned>(i + 1));
      nextTouchPin[i] = readFsInt(fields[kPin], TOUCH_BTNS[i].gpio);
      int relIdx = readFsInt(fields[kRel], static_cast<int>(TOUCH_BTNS[i].relayIndex));
      nextTouchRel[i] = (relIdx >= 0 && relIdx < static_cast<int>(RELAY_COUNT)) ? static_cast<size_t>(relIdx) : i;
      nextTouchHi[i] = readFsBool(fields[kHi], TOUCH_BTNS[i].activeHigh);
      if (!isSafeC3Gpio(nextTouchPin[i])) nextTouchPin[i] = -1;
    }
#endif

    int nextIrRx = readFsInt(fields["irRx"], cfgIrRx);
    int nextIrTx = readFsInt(fields["irTx"], cfgIrTx);
    int nextRfRx = readFsInt(fields["rfRx"], cfgRfRx);
    int nextRfTx = readFsInt(fields["rfTx"], cfgRfTx);
    if (!isSafeC3Gpio(nextIrRx)) nextIrRx = -1;
    if (!isSafeC3Gpio(nextIrTx)) nextIrTx = -1;
    if (!isSafeC3Gpio(nextRfRx)) nextRfRx = -1;
    if (!isSafeC3Gpio(nextRfTx)) nextRfTx = -1;
    String nextLedMode = readFsStr(fields["ledMode"], cfgLedMode);
    nextLedMode.trim();
    if (!isValidLedMode(nextLedMode)) nextLedMode = cfgLedMode;

    int usedPins[16];
    size_t usedCount = 0;
    auto pushPinOk = [&](int p) -> bool {
      if (p < 0) return true;
      for (size_t k = 0; k < usedCount; k++) {
        if (usedPins[k] == p) return false;
      }
      if (usedCount < 16) usedPins[usedCount++] = p;
      return true;
    };
    bool ok = true;
    for (size_t i = 0; i < RELAY_COUNT; i++) {
      if (!pushPinOk(nextRelPin[i])) { ok = false; break; }
    }
#if ENABLE_TOUCH_BUTTONS
    if (ok) {
      for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
        if (!pushPinOk(nextTouchPin[i])) { ok = false; break; }
      }
    }
#endif
    if (ok && (!pushPinOk(nextIrRx) || !pushPinOk(nextIrTx) || !pushPinOk(nextRfRx) || !pushPinOk(nextRfTx))) {
      ok = false;
    }

    if (ok) {
      bool pinsChanged = (cfgIrRx != nextIrRx || cfgIrTx != nextIrTx ||
                          cfgRfRx != nextRfRx || cfgRfTx != nextRfTx);
      if (!pinsChanged) {
        for (size_t i = 0; i < RELAY_COUNT; i++) {
          if (RELAYS[i].gpio != nextRelPin[i] ||
              RELAYS[i].activeLow != nextRelLow[i] ||
              strcmp(RELAYS[i].deviceId, nextRelId[i]) != 0) {
            pinsChanged = true;
            break;
          }
        }
      }
#if ENABLE_TOUCH_BUTTONS
      if (!pinsChanged) {
        for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
          if (TOUCH_BTNS[i].gpio != nextTouchPin[i] ||
              TOUCH_BTNS[i].relayIndex != nextTouchRel[i] ||
              TOUCH_BTNS[i].activeHigh != nextTouchHi[i]) {
            pinsChanged = true;
            break;
          }
        }
      }
#endif
      for (size_t i = 0; i < RELAY_COUNT; i++) {
        RELAYS[i].gpio = nextRelPin[i];
        RELAYS[i].activeLow = nextRelLow[i];
        strlcpy(RELAYS[i].deviceId, nextRelId[i], sizeof(RELAYS[i].deviceId));
      }
#if ENABLE_TOUCH_BUTTONS
      for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
        TOUCH_BTNS[i].gpio = nextTouchPin[i];
        TOUCH_BTNS[i].relayIndex = nextTouchRel[i];
        TOUCH_BTNS[i].activeHigh = nextTouchHi[i];
      }
#endif
      cfgIrRx = nextIrRx;
      cfgIrTx = nextIrTx;
      cfgRfRx = nextRfRx;
      cfgRfTx = nextRfTx;
      cfgLedMode = nextLedMode;
      localAppliedRev = remoteRev;
      savePinConfigToNvs();
      prefs.putULong("hw_rev", localAppliedRev);
      updateStatusLed(millis());
      notifyBleStatus();
      if (pinsChanged) {
        Serial.printf("[HW SYNC] Ap dung so do chan moi tu App (rev=%lu) -> Khoi dong lai...\n", localAppliedRev);
        delay(250);
        ESP.restart();
      } else {
        Serial.printf("[HW SYNC] Da cap nhat che do LED=%s (rev=%lu, khong can khoi dong lai)\n",
                      cfgLedMode.c_str(), localAppliedRev);
      }
      return;
    }
    Serial.println("[HW SYNC] Bo qua so do chan tu Firestore do trung chan GPIO");
  }

  String localIp = WiFi.localIP().toString();
  String localSsid = WiFi.SSID();
  bool remoteConnected = readFsBool(fields["connected"], false);
  String remoteIp = readFsStr(fields["ip"], "");
  String remoteSsid = readFsStr(fields["ssid"], "");
  bool mismatch = !hwInitialSynced || !remoteConnected || !remoteIp.equals(localIp) || !remoteSsid.equals(localSsid);
  if (!mismatch) {
    for (size_t i = 0; i < RELAY_COUNT; i++) {
      char kPin[8], kId[8], kLow[8];
      snprintf(kPin, sizeof(kPin), "r%uPin", static_cast<unsigned>(i + 1));
      snprintf(kId, sizeof(kId), "r%uId", static_cast<unsigned>(i + 1));
      snprintf(kLow, sizeof(kLow), "r%uLow", static_cast<unsigned>(i + 1));
      if (readFsInt(fields[kPin], -99) != RELAYS[i].gpio ||
          readFsBool(fields[kLow], !RELAYS[i].activeLow) != RELAYS[i].activeLow ||
          !readFsStr(fields[kId], "").equals(RELAYS[i].deviceId)) {
        mismatch = true;
        break;
      }
    }
  }
#if ENABLE_TOUCH_BUTTONS
  if (!mismatch) {
    for (size_t i = 0; i < TOUCH_BTN_COUNT; i++) {
      char kPin[8], kRel[8], kHi[8];
      snprintf(kPin, sizeof(kPin), "t%uPin", static_cast<unsigned>(i + 1));
      snprintf(kRel, sizeof(kRel), "t%uRel", static_cast<unsigned>(i + 1));
      snprintf(kHi, sizeof(kHi), "t%uHi", static_cast<unsigned>(i + 1));
      if (readFsInt(fields[kPin], -99) != TOUCH_BTNS[i].gpio ||
          readFsInt(fields[kRel], -99) != static_cast<int>(TOUCH_BTNS[i].relayIndex) ||
          readFsBool(fields[kHi], !TOUCH_BTNS[i].activeHigh) != TOUCH_BTNS[i].activeHigh) {
        mismatch = true;
        break;
      }
    }
  }
#endif
  if (!mismatch) {
    if (readFsInt(fields["irRx"], -99) != cfgIrRx ||
        readFsInt(fields["irTx"], -99) != cfgIrTx ||
        readFsInt(fields["rfRx"], -99) != cfgRfRx ||
        readFsInt(fields["rfTx"], -99) != cfgRfTx ||
        !readFsStr(fields["ledMode"], "").equals(cfgLedMode)) {
      mismatch = true;
    }
  }

  unsigned long nowMs = millis();
  if (mismatch || !hwInitialSynced || (nowMs - lastHwHeartbeatMs >= HW_HEARTBEAT_MS)) {
    unsigned long revToUse = (remoteRev > localAppliedRev) ? remoteRev : localAppliedRev;
    if (pushHardwareDocToFirestore(revToUse, false)) {
      hwInitialSynced = true;
      lastHwHeartbeatMs = nowMs;
    }
  }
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
      lastNetworkOkMs = millis();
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
            if (RELAYS[i].gpio >= 0 && id.equals(RELAYS[i].deviceId) && RELAYS[i].state != nextOn) {
              setRelayById(RELAYS[i].deviceId, nextOn, true);
              changed = true;
            }
          }
        }
        if (changed) notifyBleStatus();
      }
    } else if (status > 0) {
      Serial.printf("[FB POLL] HTTP %d: %s\n", status, resp.c_str());
    }
    return;
  }

  // Chế độ VPS cũ (server.py)
  if (cfgVpsUrl.isEmpty() || cfgVpsUrl == "http://IP_VPS/home") return;
  String url = cfgVpsUrl + "/api/hardware/state?node=" + NODE_ID;
  int status = httpRequest("GET", url, "", resp, "", "", true);
  if (status == 200) {
    lastNetworkOkMs = millis();
    JsonDocument doc;
    if (!deserializeJson(doc, resp)) {
      bool changed = false;
      JsonArray devices = doc["devices"].as<JsonArray>();
      for (JsonObject d : devices) {
        const char* id = d["id"] | "";
        const char* st = d["state"] | "off";
        bool nextOn = strcmp(st, "on") == 0;
        for (size_t i = 0; i < RELAY_COUNT; i++) {
          if (RELAYS[i].gpio >= 0 && strcmp(RELAYS[i].deviceId, id) == 0 && RELAYS[i].state != nextOn) {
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

void sendWifiScanOverBle() {
  Serial.println("[WIFI] Dang quet mang 2.4GHz quanh ESP32...");
  if (bleTxChar && bleClientConnected) {
    bleTxChar->setValue("{\"type\":\"wifi_start\"}");
    bleTxChar->notify();
    delay(35);
  }
  if (WiFi.getMode() == WIFI_OFF) {
    WiFi.mode(WIFI_STA);
    delay(60);
  }
  int count = WiFi.scanNetworks(false, false, false, 180);
  struct NetEntry {
    String ssid;
    int rssi;
    bool enc;
  };
  NetEntry nets[15];
  int found = 0;

  for (int i = 0; i < count; i++) {
    String s = WiFi.SSID(i);
    if (s.isEmpty()) continue;
    int rssi = WiFi.RSSI(i);
    bool enc = (WiFi.encryptionType(i) != WIFI_AUTH_OPEN);
    int dupIdx = -1;
    for (int j = 0; j < found; j++) {
      if (nets[j].ssid.equals(s)) {
        dupIdx = j;
        break;
      }
    }
    if (dupIdx >= 0) {
      if (rssi > nets[dupIdx].rssi) {
        nets[dupIdx].rssi = rssi;
        nets[dupIdx].enc = enc;
      }
      continue;
    }
    if (found < 15) {
      nets[found++] = {s, rssi, enc};
    } else {
      int weakest = 0;
      for (int j = 1; j < found; j++) {
        if (nets[j].rssi < nets[weakest].rssi) weakest = j;
      }
      if (rssi > nets[weakest].rssi) {
        nets[weakest] = {s, rssi, enc};
      }
    }
  }
  WiFi.scanDelete();

  for (int i = 0; i < found - 1; i++) {
    for (int j = i + 1; j < found; j++) {
      if (nets[j].rssi > nets[i].rssi) {
        NetEntry tmp = nets[i];
        nets[i] = nets[j];
        nets[j] = tmp;
      }
    }
  }

  JsonDocument serialDoc;
  JsonArray serialArr = serialDoc.to<JsonArray>();
  for (int i = 0; i < found; i++) {
    JsonObject sObj = serialArr.add<JsonObject>();
    sObj["ssid"] = nets[i].ssid;
    sObj["rssi"] = nets[i].rssi;
    sObj["enc"] = nets[i].enc;

    if (bleTxChar && bleClientConnected) {
      JsonDocument itemDoc;
      itemDoc["type"] = "wifi_item";
      itemDoc["ssid"] = nets[i].ssid;
      itemDoc["rssi"] = nets[i].rssi;
      itemDoc["enc"] = nets[i].enc;
      String itemJson;
      serializeJson(itemDoc, itemJson);
      bleTxChar->setValue(itemJson.c_str());
      bleTxChar->notify();
      delay(40);
    }
  }
  String serialOut;
  serializeJson(serialDoc, serialOut);
  Serial.printf("[WIFI] Tim thay %d mang: %s\n", found, serialOut.c_str());

  if (bleTxChar && bleClientConnected) {
    JsonDocument doneDoc;
    doneDoc["type"] = "wifi_done";
    doneDoc["count"] = found;
    String doneJson;
    serializeJson(doneDoc, doneJson);
    bleTxChar->setValue(doneJson.c_str());
    bleTxChar->notify();
  }
}

// ======== XỬ LÝ LỆNH CHUNG TỪ USB SERIAL MONITOR HOẶC BLUETOOTH BLE ========
// Lệnh chữ ngắn gọn:
//   STATUS
//   SCANWIFI                           (quét các mạng WiFi 2.4GHz quanh ESP32)
//   WIFI TenWiFi|MatKhau
//   FBUID <uid>
//   FBTOKEN <token_ket_noi>
//   POLL <mili_giay>        (vd: POLL 5000 hoặc POLL 10000)
//   ON quat_phong_ngu | OFF quat_phong_ngu | TOGGLE den_phong_ngu
//   PINS                               (xem sơ đồ chân GPIO hiện tại)
//   PIN RELAY <1..4> <gpio|-1> [id] [low|high]
//   PIN TOUCH <1..3> <gpio|-1> [relay1..4] [high|low]
//   PIN IR <rx_gpio|-1> <tx_gpio|-1>
//   PIN RF <rx_gpio|-1> <tx_gpio|-1>
//   PIN LED <relay_any|relay_1|relay_2|relay_3|relay_4|wifi|off>
//   PIN RESET                          (khôi phục chân mặc định)
//   REBOOT | RESET
// Hoặc JSON:
//   {"cmd":"set","id":"quat_phong_ngu","on":true}
//   {"cmd":"toggle","id":"den_phong_ngu"}
//   {"cmd":"wifi","ssid":"TenWiFi","pass":"MatKhau"}
//   {"cmd":"config","mode":"firebase","fbuid":"...","fbtok":"...","pollms":5000}
//   {"cmd":"getpins"}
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

    if (strcmp(cmd, "scanwifi") == 0) {
      sendWifiScanOverBle();
    } else if (strcmp(cmd, "set") == 0) {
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
    } else if (strcmp(cmd, "getpins") == 0) {
      String pj = buildPinsJson();
      Serial.println(pj);
      if (bleTxChar && bleClientConnected) {
        bleTxChar->setValue(pj.c_str());
        bleTxChar->notify();
      }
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
      if (!doc["ledMode"].isNull()) {
        String lm = String((const char*)(doc["ledMode"] | "relay_any"));
        lm.trim();
        if (isValidLedMode(lm)) {
          cfgLedMode = lm;
          prefs.putString("led_mode", cfgLedMode);
          updateStatusLed(millis());
        }
      }
      Serial.println("[CONFIG] Da luu cau hinh moi");
      hwInitialSynced = false;
      lastHwSyncMs = 0;
      lastPollMs = 0;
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
  } else if (raw.equalsIgnoreCase("SCANWIFI")) {
    sendWifiScanOverBle();
  } else if (raw.equalsIgnoreCase("PINS")) {
    String pj = buildPinsJson();
    Serial.println(pj);
    if (bleTxChar && bleClientConnected) {
      bleTxChar->setValue(pj.c_str());
      bleTxChar->notify();
    }
  } else if (raw.equalsIgnoreCase("PIN RESET")) {
    resetPinDefaultsToNvs();
    Serial.println("[PINS] Da khoi phuc mac dinh -> Khoi dong lai...");
    delay(250);
    ESP.restart();
  } else if (raw.startsWith("PIN ") || raw.startsWith("pin ")) {
    // Tách tối đa 6 token theo khoảng trắng
    String args[6];
    int argc = 0;
    String rest = raw.substring(4);
    rest.trim();
    while (!rest.isEmpty() && argc < 6) {
      int sp = rest.indexOf(' ');
      if (sp < 0) {
        args[argc++] = rest;
        rest = "";
      } else {
        args[argc++] = rest.substring(0, sp);
        rest = rest.substring(sp + 1);
        rest.trim();
      }
    }
    if (argc >= 3 && args[0].equalsIgnoreCase("RELAY")) {
      int ch = args[1].toInt();
      int gpio = args[2].toInt();
      if (ch >= 1 && ch <= static_cast<int>(RELAY_COUNT) && isSafeC3Gpio(gpio)) {
        size_t idx = static_cast<size_t>(ch - 1);
        RELAYS[idx].gpio = gpio;
        if (argc >= 4 && !args[3].equalsIgnoreCase("low") && !args[3].equalsIgnoreCase("high")) {
          strlcpy(RELAYS[idx].deviceId, args[3].c_str(), sizeof(RELAYS[idx].deviceId));
        }
        String lastArg = args[argc - 1];
        if (lastArg.equalsIgnoreCase("high")) RELAYS[idx].activeLow = false;
        else if (lastArg.equalsIgnoreCase("low")) RELAYS[idx].activeLow = true;
        savePinConfigToNvs();
        Serial.printf("[PINS] Relay %d -> GPIO %d (%s, %s). Dang khoi dong lai...\n",
                      ch, gpio, RELAYS[idx].deviceId, RELAYS[idx].activeLow ? "Active LOW" : "Active HIGH");
        delay(250);
        ESP.restart();
      } else {
        Serial.println("[PINS] Loi cu phap hoac GPIO khong an toan");
      }
    } else if (argc >= 3 && args[0].equalsIgnoreCase("TOUCH")) {
#if ENABLE_TOUCH_BUTTONS
      int ch = args[1].toInt();
      int gpio = args[2].toInt();
      if (ch >= 1 && ch <= static_cast<int>(TOUCH_BTN_COUNT) && isSafeC3Gpio(gpio)) {
        size_t idx = static_cast<size_t>(ch - 1);
        TOUCH_BTNS[idx].gpio = gpio;
        if (argc >= 4) {
          int relCh = args[3].toInt();
          if (relCh >= 1 && relCh <= static_cast<int>(RELAY_COUNT)) {
            TOUCH_BTNS[idx].relayIndex = static_cast<size_t>(relCh - 1);
          }
        }
        if (argc >= 5) {
          if (args[4].equalsIgnoreCase("low")) TOUCH_BTNS[idx].activeHigh = false;
          else if (args[4].equalsIgnoreCase("high")) TOUCH_BTNS[idx].activeHigh = true;
        }
        savePinConfigToNvs();
        Serial.printf("[PINS] Touch %d -> GPIO %d (Relay %u). Dang khoi dong lai...\n",
                      ch, gpio, static_cast<unsigned>(TOUCH_BTNS[idx].relayIndex + 1));
        delay(250);
        ESP.restart();
      }
#endif
    } else if (argc >= 3 && args[0].equalsIgnoreCase("IR")) {
      int rx = args[1].toInt();
      int tx = args[2].toInt();
      if (isSafeC3Gpio(rx) && isSafeC3Gpio(tx)) {
        cfgIrRx = rx;
        cfgIrTx = tx;
        savePinConfigToNvs();
        Serial.printf("[PINS] IR -> RX:%d TX:%d. Dang khoi dong lai...\n", cfgIrRx, cfgIrTx);
        delay(250);
        ESP.restart();
      }
    } else if (argc >= 3 && args[0].equalsIgnoreCase("RF")) {
      int rx = args[1].toInt();
      int tx = args[2].toInt();
      if (isSafeC3Gpio(rx) && isSafeC3Gpio(tx)) {
        cfgRfRx = rx;
        cfgRfTx = tx;
        savePinConfigToNvs();
        Serial.printf("[PINS] RF -> RX:%d TX:%d. Dang khoi dong lai...\n", cfgRfRx, cfgRfTx);
        delay(250);
        ESP.restart();
      }
    } else if (argc >= 2 && args[0].equalsIgnoreCase("LED")) {
      String lm = args[1];
      lm.toLowerCase();
      if (isValidLedMode(lm)) {
        cfgLedMode = lm;
        prefs.putString("led_mode", cfgLedMode);
        updateStatusLed(millis());
        hwInitialSynced = false;
        lastHwSyncMs = 0;
        Serial.printf("[PINS] LED GPIO 8 -> %s\n", cfgLedMode.c_str());
        notifyBleStatus();
      } else {
        Serial.println("[PINS] Che do LED khong hop le (relay_any|relay_1..4|wifi|pulse|off)");
      }
    }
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
    ensureBleEnabled(true);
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
      hwInitialSynced = false;
      lastHwSyncMs = 0;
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
    if (bleActive) {
      bleShouldRestartAdv = true;
      Serial.println("[BLE] Dien thoai ngat ket noi -> mo lai quang ba");
    }
  }
};

class MtmnBleRxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) override {
    std::string rxVal = pCharacteristic->getValue();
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
  bleActive = true;
  Serial.printf("[BLE] Dang phat Bluetooth: %s\n", BLE_DEVICE_NAME);
}

void shutdownBleCompletely() {
  if (!bleActive) return;
  Serial.println("[BLE] Da ket noi app on dinh -> Tat Bluetooth de giam dong dien & nhiet");
  if (bleClientConnected && bleTxChar) {
    notifyBleStatus();
    delay(60);
  }
  BLEDevice::stopAdvertising();
  bleShouldRestartAdv = false;
  bleClientConnected = false;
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
    Serial.println("[BLE] Khoi dong lai nhe de bat lai Bluetooth ghep doi...");
    prefs.putBool("force_ble", true);
    delay(150);
    ESP.restart();
  }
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
    Serial.println("[BTN] Giu nut BOOT 2.5s -> Bat WiFi cai dat & Bluetooth ghep doi");
    startSetupAp();
    ensureBleEnabled(true);
  } else if (isLow && !btnResetHandled && (now - btnDownMs >= 6500)) {
    btnResetHandled = true;
    Serial.println("[BTN] Giu nut BOOT 6.5s -> Xoa cau hinh & khoi dong lai");
    prefs.clear();
    delay(200);
    ESP.restart();
  } else if (!isLow && btnPrevLow && !btnApHandled && !btnResetHandled && (now - btnDownMs >= 50)) {
    // Bấm nhanh nút BOOT -> đảo trạng thái kênh Relay đầu tiên đang bật
    for (size_t i = 0; i < RELAY_COUNT; i++) {
      if (RELAYS[i].gpio >= 0) {
        const char* firstId = RELAYS[i].deviceId;
        if (toggleRelayById(firstId)) {
          pushRelayStateToNetwork(firstId, RELAYS[i].state);
          notifyBleStatus();
        }
        break;
      }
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
    if (TOUCH_BTNS[i].gpio >= 0) {
      pinMode(TOUCH_BTNS[i].gpio, TOUCH_BTNS[i].activeHigh ? INPUT_PULLDOWN : INPUT_PULLUP);
    }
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
    if (tb.gpio < 0 || tb.relayIndex >= RELAY_COUNT || RELAYS[tb.relayIndex].gpio < 0) continue;
    int rawLevel = digitalRead(tb.gpio);
    bool active = tb.activeHigh ? (rawLevel == HIGH) : (rawLevel == LOW);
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
          Serial.printf("[TOUCH] Nut %u (GPIO %d) -> %s: %s\n",
                        static_cast<unsigned>(i + 1),
                        tb.gpio,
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
  if (cfgIrRx >= 0) {
    irrecv = new IRrecv(static_cast<uint16_t>(cfgIrRx));
    irrecv->enableIRIn();
  }
  if (cfgIrTx >= 0) {
    irsend = new IRsend(static_cast<uint16_t>(cfgIrTx));
    irsend->begin();
  }
  if (cfgRfRx >= 0) {
    rfSwitch.enableReceive(digitalPinToInterrupt(cfgRfRx));
  }
  if (cfgRfTx >= 0) {
    rfSwitch.enableTransmit(cfgRfTx);
  }
#endif

  // Initialize WiFi stack before starting WebServer (avoids lwIP crash on ESP32-C3)
  if (needsProvisioning()) {
    startSetupAp();
  } else {
    WiFi.mode(WIFI_STA);
    WiFi.setTxPower(WIFI_POWER_11dBm);
  }
  startWiFiConnection();
  initWebPortalRoutes();
  if (needsProvisioning() || forceBleOnBoot) {
    if (forceBleOnBoot && !setupApActive) {
      startSetupAp();
    }
    setupBle();
  } else {
    Serial.println("[BLE] Tam tat Bluetooth luc khoi dong (chi bat khi chua ket noi duoc app)");
  }

  Serial.println("[READY] ESP32-C3 Super Mini san sang! Web config: /pins");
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

  // 1. Tự động bật/tắt Bluetooth BLE để giảm dòng điện và nhiệt độ khi đã kết nối app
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
    if (bleActive && !setupApActive) {
      unsigned long stableMs = now - connectedReadySinceMs;
      bool safeToClose = (!bleClientConnected && stableMs >= BLE_IDLE_SHUTDOWN_MS) ||
                         (stableMs >= BLE_CONNECTED_MAX_HOLD_MS);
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

  // 2. Khởi động lại quảng bá BLE sau khi điện thoại ngắt kết nối (khi BLE còn bật)
  if (bleActive && bleShouldRestartAdv) {
    bleShouldRestartAdv = false;
    delay(150);
    BLEDevice::startAdvertising();
  }

  // 3. Xử lý lệnh BLE (hỗ trợ ghép gói MTU nhỏ kết thúc bằng '\n' hoặc lệnh đơn)
  if (bleActive) {
    processBleStream(now);
  }

  // 3. Theo dõi WiFi không chặn
  if (WiFi.status() == WL_CONNECTED) {
    if (wifiConnecting) {
      wifiConnecting = false;
      lastPollMs = 0;
      Serial.printf("[WiFi] Da ket noi: %s -> mo http://%s/pins de doi chan GPIO bat ky luc nao\n",
                    WiFi.localIP().toString().c_str(),
                    WiFi.localIP().toString().c_str());
      notifyBleStatus();
    }
  } else if (now - lastWifiAttemptMs >= WIFI_RETRY_MS) {
    startWiFiConnection();
  }

#if ENABLE_IR_RF
  // 4. Thu mã hồng ngoại IR (nếu đang bật chân IR RX)
  if (irrecv != nullptr && irrecv->decode(&irResults)) {
    if (now - lastSignalMs > SIGNAL_DEBOUNCE_MS && irResults.value != UINT64_MAX) {
      lastSignalMs = now;
      String hexCode = "0x" + uint64ToString(irResults.value, 16);
      reportSignal("ir", hexCode, irResults.bits);
    }
    irrecv->resume();
  }

  // 5. Thu mã RF 433MHz (nếu đang bật chân RF RX)
  if (cfgRfRx >= 0 && rfSwitch.available()) {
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

  // 7. Đồng bộ danh sách chân GPIO ESP32-C3 lên Firestore (users/{uid}/hardware/{NODE_ID})
  if (WiFi.status() == WL_CONNECTED && cfgMode == "firebase" && !fbIdToken.isEmpty() && !cfgFbUid.isEmpty()) {
    if (!hwInitialSynced || (now - lastHwSyncMs >= HW_SYNC_INTERVAL_MS)) {
      lastHwSyncMs = now;
      syncHardwareWithFirestore();
    }
  }
}
