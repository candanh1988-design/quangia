# Hướng dẫn phần cứng ESP32-S3 cho Quản Gia Nhà (Relay + IR + RF + Mic/Loa + Firebase)

Gợi ý dùng bo **ESP32-S3-DevKitC-1 N16R8** (16MB Flash, 8MB PSRAM) vì đủ bộ nhớ chạy cả trợ lý giọng nói **Xiaozhi** lẫn điều khiển **GPIO / IR / RF** và kết nối **Cloud Firestore (TLS)**.

## 1. Sơ đồ chân an toàn (không xung đột PSRAM / USB / Boot)

| Chức năng | Module khuyên dùng | Chân ESP32-S3 | Ghi chú kỹ thuật |
| --- | --- | --- | --- |
| Relay kênh 1 (`quat_phong_ngu`) | Module relay opto 4 kênh (5V) | `GPIO 4` | Đa số là Active LOW; nối nguồn 5V riêng cho cuộn hút |
| Relay kênh 2 (`den_phong_ngu`) | Module relay opto 4 kênh (5V) | `GPIO 5` | Khớp sẵn với 2 thiết bị mẫu trên Web & Android |
| Relay kênh 3 (`den_ngu`) | Module relay opto 4 kênh (5V) | `GPIO 6` | — |
| Relay kênh 4 (`den_san_vuon`) | Module relay opto 4 kênh (5V) | `GPIO 7` | — |
| Nút cảm ứng 1 (`quat_phong_ngu`) | Module cảm ứng `TTP223` (3.3V) | `GPIO 1` | Cấp `3.3V`, để mặc định không hàn cầu A/B (ESP32 thường dùng `GPIO 18`) |
| Nút cảm ứng 2 (`den_phong_ngu`) | Module cảm ứng `TTP223` (3.3V) | `GPIO 2` | Cấp `3.3V`, đồng bộ 2 chiều lên Firebase & BLE (ESP32 thường dùng `GPIO 19`) |
| Thu IR (học remote) | VS1838B | `GPIO 15` | Cấp `3.3V` |
| Phát IR (điều khiển TV/điều hòa/quạt) | LED IR 940nm + S8050/2N2222 | `GPIO 16` | **Không** nối LED IR trực tiếp vào GPIO; qua transistor + trở 100Ω–220Ω |
| Thu RF 433MHz | RXB6 / SRX882 | `GPIO 17` | Nếu cấp `5V`, **bắt buộc** qua cầu phân áp 10kΩ/20kΩ xuống `3.3V` |
| Phát RF 433MHz | FS1000A / STX882 | `GPIO 18` | Gắn anten xoắn ~17.3cm để phát xa ổn định |
| Mic I2S (trợ lý) | INMP441 | `WS=13`, `SCK=14`, `SD=12` | `VDD=3.3V`, `L/R` nối `GND` (kênh trái) |
| Loa I2S (trợ lý) | MAX98357A + loa 4Ω 3W | `DIN=9`, `BCLK=10`, `LRC=11` | `VIN=5V` để âm lượng rõ, không méo tiếng |

**Các chân TUYỆT ĐỐI TRÁNH trên ESP32-S3:**
- `GPIO 0, 3, 45, 46` (strapping khi boot)
- `GPIO 19, 20` (USB D−/D+)
- `GPIO 26–32` (Flash)
- `GPIO 33–37` (Octal PSRAM trên bản N16R8)
- `GPIO 43, 44` (UART0 Serial/nạp code)

## 2. Nguồn điện & an toàn điện lưới 220V
- Dùng nguồn **`5V 2A–3A`** ổn định (loa MAX98357A + 4 relay + WiFi có thể giật dòng đột ngột, nguồn yếu sẽ làm ESP32-S3 tự khởi động lại).
- **Cách ly tuyệt đối** phần nguồn điều khiển `3.3V/5V` với đường `220V AC` trên relay; đóng hộp cách điện và đấu qua aptomat/CB bảo vệ.

## 3. Kết nối trực tiếp Firebase Cloud Firestore (không cần VPS)
Firmware `quangia_esp32_s3.ino` mặc định chạy ở chế độ **`firebase`** (Cloud Firestore):
- **Endpoint đọc danh sách thiết bị:**
  `GET https://firestore.googleapis.com/v1/projects/glowing-frame-ntpdm/databases/ai-studio-qungianh-f359b8fa-8fda-4f6e-bce5-04e21b7394d5/documents/users/<UID>/devices?pageSize=50`
- **Endpoint cập nhật trạng thái công tắc (`commit` + `REQUEST_TIME`):**
  `POST https://firestore.googleapis.com/v1/projects/glowing-frame-ntpdm/databases/ai-studio-qungianh-f359b8fa-8fda-4f6e-bce5-04e21b7394d5/documents:commit`

**Cách ghép đôi tự động (kiểu Tuya, không cần chép tay hay dùng nRF Connect):**
1. **Cách 1 — Bluetooth 1 chạm:** Đăng nhập Web (Chrome Android/PC) hoặc mở App Android APK → bấm **Ghép ESP32** (biểu tượng Bluetooth) → nhập tên & mật khẩu WiFi nhà → bấm **Quét & Ghép đôi MTMN-SMART**. App tự động truyền `PAIR MTMN1.<uid>.<token>` + WiFi sang ESP32.
2. **Cách 2 — WiFi phát từ ESP32 (`MTMN-SMART-SETUP`, dùng được trên iPhone Safari):** Khi chưa có cấu hình, ESP32 tự phát WiFi **`MTMN-SMART-SETUP`** (`192.168.4.1`). Trên Web/App bấm **Chép Mã ghép đôi nhanh**, vào WiFi `MTMN-SMART-SETUP`, chọn WiFi nhà trong danh sách quét sẵn và dán mã vào là xong.

ESP32 tự động dùng `Refresh Token` để xin `ID Token` mới mỗi ~45 phút qua `securetoken.googleapis.com`, đồng bộ 2 chiều với Web & Android mà không cần VPS.

## 4. Kết nối song song WiFi & Bluetooth (BLE)
Firmware `quangia_esp32_s3.ino` chạy **đồng thời cả WiFi và Bluetooth BLE** (tương thích cả **ESP32-S3**, **ESP32-C3**, lẫn **ESP32 thường**):
- **Tên Bluetooth phát ra:** `MTMN-SMART`
- **Tên WiFi cài đặt (khi chưa có mạng hoặc gọi `SETUPAP`):** `MTMN-SMART-SETUP` (`http://192.168.4.1`)
- **Service UUID:** `4fafc201-1fb5-459e-8fcc-c5c9c331914b`
- **Gửi lệnh (RX Write, hỗ trợ ghép gói MTU nhỏ kết thúc `\n`):** `beb5483e-36e1-4688-b7f5-ea07361b26a8`
- **Nhận trạng thái (TX Read/Notify):** `1c95d5e3-d8f7-4e3a-a7c5-9b2a1c4f0101`

**Điều khiển & cài đặt nhanh qua Bluetooth (kể cả khi mất WiFi/Internet):**
- Gửi chữ thường: `STATUS`, `PAIR MTMN1.<uid>.<token>`, `SETUPAP`, `ON quat_phong_ngu`, `OFF quat_phong_ngu`, `TOGGLE den_phong_ngu`, `WIFI TenWiFi|MatKhau`, `FBUID <uid>`, `FBTOKEN <token>`, `RESET`, `REBOOT`.
- Hoặc gửi JSON:
  - Bật/tắt relay: `{"cmd":"set","id":"quat_phong_ngu","on":true}`
  - Đổi WiFi: `{"cmd":"wifi","ssid":"TenWiFi","pass":"MatKhau"}`
  - Bật WiFi cài đặt: `{"cmd":"setupap"}`
  - Cấu hình Firebase: `{"cmd":"config","mode":"firebase","fbuid":"<UID>","fbtok":"<TOKEN>"}`
  - Chuyển sang VPS cũ: `{"cmd":"config","mode":"vps","vps":"http://IP_VPS/home","apikey":"..."}`

Lưu ý: Không lưu mật khẩu WiFi, Firebase Refresh Token hoặc `API_KEY` thật lên GitHub/README công khai.
