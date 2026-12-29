# Hướng dẫn nạp Firmware cho ESP32-C3 Super Mini

Firmware nằm tại:
`deploy/quangia/esp32_c3_super_mini/quangia_esp32_c3_super_mini.ino`

---

## 1. Sơ đồ chân trên ESP32-C3 Super Mini

Các chân đã được chọn để **tránh xung đột** với chân boot (`GPIO 2, 8, 9`), Flash nội (`GPIO 11–17`), và USB (`GPIO 18, 19`):

| Chức năng | Chân ESP32-C3 Super Mini | Ghi chú |
| --- | --- | --- |
| Relay 1 (`quat_phong_ngu`) | `GPIO 4` | Active LOW |
| Relay 2 (`den_phong_ngu`) | `GPIO 5` | Active LOW |
| Relay 3 (`den_ngu`) | `GPIO 6` | Active LOW |
| Relay 4 (`den_san_vuon`) | `GPIO 7` | Active LOW |
| Nút cảm ứng TTP223 #1 (chạm bật/tắt `quat_phong_ngu`) | `GPIO 20` | Nối `VCC → 3.3V`, `GND → GND`, `I/O → GPIO 20` (để mặc định không hàn cầu A/B; bật `USB CDC On Boot: Enabled`) |
| Nút cảm ứng TTP223 #2 (chạm bật/tắt `den_phong_ngu`) | `GPIO 21` | Nối `VCC → 3.3V`, `GND → GND`, `I/O → GPIO 21` (đồng bộ 2 chiều lên Firebase & Bluetooth ngay khi chạm) |
| Thu IR (`VS1838B`) | `GPIO 0` | Cấp `3.3V` |
| Phát IR (`LED IR + S8050`) | `GPIO 1` | Qua transistor + trở `100Ω–220Ω` |
| Thu RF 433MHz | `GPIO 3` | Nếu dùng module `5V` phải qua cầu phân áp xuống `3.3V` |
| Phát RF 433MHz | `GPIO 10` | Gắn anten ~17.3 cm |
| LED báo trạng thái (trên bo) | `GPIO 8` | Mặc định báo trạng thái Relay (sáng khi có ít nhất 1 relay BẬT). Có thể đổi sang theo từng Kênh 1–4, báo WiFi/Firebase hoặc tắt từ Web/App/`/pins`/BLE/Serial |
| Nút `BOOT` (trên bo) | `GPIO 9` | Bấm nhanh = bật/tắt Relay 1 · Giữ `2.5 giây` = phát WiFi cài đặt `MTMN-SMART-SETUP` · Giữ `6.5 giây` = xóa cấu hình |

> **Lưu ý nguồn & cảm ứng TTP223:**
> - Module relay 4 kênh nên cấp nguồn `5V` riêng cho cuộn hút (nối chung `GND` với ESP32-C3), tránh sụt áp làm mạch khởi động lại.
> - Hai module `TTP223` cấp nguồn **`3.3V`** (không hàn cầu nối `A` hay `B` trên bo TTP223 để chạy chế độ nhấn nhả Active-HIGH). Chờ ~1.5 giây sau khi cấp nguồn để TTP223 tự hiệu chuẩn bề mặt rồi mới chạm.
> - Do dùng `GPIO 20/21` cho 2 nút cảm ứng, mục **Tools → USB CDC On Boot** bắt buộc phải chọn **`Enabled`** để Serial chạy qua cổng USB-C (`GPIO 18/19`) mà không đụng chân `20/21`.

---

## 2. Thiết lập BẮT BUỘC trong Arduino IDE trước khi nạp

1. Cài gói bo **esp32** (Espressif Systems) trong **Boards Manager**.
2. Cài thư viện trong **Library Manager**:
   - **`ArduinoJson`** (bản `7.x`)
   - **`IRremoteESP8266`** và **`rc-switch`** *(hoặc sửa `#define ENABLE_IR_RF 0` nếu chỉ dùng Relay)*
   - *Lưu ý về Bluetooth:* Thư viện BLE (`BLEDevice.h`, `BLEServer.h`, `BLEUtils.h`, `BLE2902.h`) đã **có sẵn** trong gói bo **esp32** (Espressif Systems). **Không cài** thư viện ngoài `ESP32_BLE_Arduino` từ Library Manager để tránh xung đột `ringbuf_type_t`.
3. Vào menu **Tools**, chọn đúng như sau:
   - **Board:** `ESP32C3 Dev Module`
   - **USB CDC On Boot:** **`Enabled`** *(bắt buộc để mở Serial Monitor qua cổng Type-C)*
   - **Partition Scheme:** **`Huge APP (3MB No OTA/1MB SPIFFS)`** *(bắt buộc vì dùng đồng thời WiFi + Bluetooth BLE + Captive Portal + HTTPS Firebase trên Flash 4MB)*
   - **Flash Mode:** `DIO`
   - **Upload Speed:** `921600` (nếu báo lỗi nạp hãy hạ xuống `460800`)
4. Nếu máy tính chưa nhận cổng nạp lần đầu: **giữ nút `BOOT` → cắm cáp USB-C (hoặc bấm `RST`) → thả `BOOT`**, chọn cổng COM mới hiện rồi bấm **Upload**.

### Cách khác không cần Arduino IDE: PlatformIO & GitHub Actions (`.bin`)
- **Tự động build file `.bin` trên GitHub Actions:** mở tab **Actions → Build ESP32-C3 Firmware (.bin) → Run workflow** (hoặc đẩy code lên `main` trong thư mục `deploy/quangia/esp32_c3_super_mini/`). Khi chạy xong, tải gói **`mtmn-smart-esp32c3-bin`**:
  - **`mtmn-smart-esp32c3-merged.bin`**: nạp **1 file duy nhất ở địa chỉ `0x0`** bằng **ESP Web Tool** (Chrome/Edge) hoặc **ESP Flash Download Tool** (`Chip: ESP32-C3`, `Flash Mode: DIO`, `Flash Size: 4MB`).
  - **`mtmn-smart-esp32c3-app.bin`**: chỉ phần chương trình (nếu nạp riêng ở địa chỉ `0x10000`).
- **Build trên máy bằng PlatformIO (VS Code):** mở thư mục `deploy/quangia/esp32_c3_super_mini/` (đã có sẵn `platformio.ini` ghim đúng `espressif32 @ 6.12.0` / Arduino core `2.0.17` và 3 thư viện `ArduinoJson`, `IRremoteESP8266`, `rc-switch`) rồi bấm **Build** / **Upload**. Không bị xung đột thư viện `ESP32_BLE_Arduino`.

---

## 3. Tự động ghép đôi ESP32 với Web / App Android (kiểu Tuya — không cần nRF Connect)

Sau khi nạp firmware xong một lần duy nhất, người dùng cuối kết nối theo 1 trong 2 cách sau:

### Cách 1: Ghép đôi Bluetooth 1 chạm (Chrome Android / Máy tính / App Android APK)
1. Cấp nguồn ESP32-C3 Super Mini.
2. Mở **Web (`Ghép ESP32`)** hoặc **App Android APK (biểu tượng Bluetooth)**.
3. Nhập **Tên WiFi 2.4GHz + Mật khẩu WiFi** nhà bạn → bấm **Quét & Ghép đôi MTMN-SMART**.
4. App tự đẩy tài khoản Firebase + WiFi sang ESP32 qua Bluetooth và cho phép bật/tắt thử 4 relay ngay lập tức (kể cả khi mất mạng).

### Cách 2: Ghép đôi qua WiFi ESP32 (`MTMN-SMART-SETUP` — dùng cho iPhone Safari & mọi điện thoại)
1. Khi mạch mới chưa có WiFi/Token (hoặc bạn giữ nút **`BOOT` 2.5 giây**), ESP32 tự phát WiFi tên **`MTMN-SMART-SETUP`** (không mật khẩu).
2. Trên Web/App vào **Ghép ESP32 → tab WiFi ESP32** → bấm **Chép Mã ghép đôi nhanh** (`MTMN1....`).
3. Kết nối WiFi điện thoại vào **`MTMN-SMART-SETUP`**. Trang cài đặt (`192.168.4.1`) tự bật lên → chọn WiFi nhà trong danh sách quét sẵn, nhập mật khẩu WiFi và **dán Mã ghép đôi** → bấm **Lưu & Kết nối ngay**.
4. Khi đèn LED xanh (`GPIO 8`) sáng đứng liên tục nghĩa là đã nối WiFi + Firebase thành công (WiFi cài đặt sẽ tự tắt sau 45 giây).

### Lệnh nâng cao qua USB Serial (`115200 baud`) hoặc Bluetooth BLE:
- `STATUS`: xem trạng thái WiFi, IP, Bluetooth, Firebase và các Relay đang bật.
- `PAIR MTMN1.<uid>.<token>`: ghép đôi nhanh 1 lệnh.
- `WIFI TenWiFi|MatKhau` / `FBUID <uid>` / `FBTOKEN <token>`: cài thủ công từng thông số.
- `SETUPAP`: bật lại WiFi `MTMN-SMART-SETUP` để cấu hình lại từ trình duyệt.
- `ON quat_phong_ngu` / `OFF quat_phong_ngu` / `TOGGLE den_phong_ngu`: bật/tắt trực tiếp kể cả khi mất Internet.
- `POLL 10000`: đổi chu kỳ hỏi Firestore sang 10 giây (tiết kiệm lượt đọc gói miễn phí nếu chạy 24/7).
- `RESET`: xóa toàn bộ cấu hình (WiFi/Token/Chân) và khởi động lại.

---

## 4. Nạp 1 lần duy nhất — Đổi chân ngõ ra / vào bất kỳ lúc nào (không cần sửa code)

Toàn bộ sơ đồ chân **4 kênh Relay**, **2 nút cảm ứng TTP223**, và **4 chân IR/RF** được lưu trong bộ nhớ Flash NVS (`mtmn_c3`) và tự động đồng bộ lên tài khoản Firebase ngay khi ESP32-C3 kết nối thành công:

1. **Ngay trong Web / App Android (khuyên dùng):**
   - Khi ESP32-C3 đã ghép đôi WiFi + Firebase thành công, mở **Cấu hình (⚙️)** trên Web hoặc App Android → sẽ tự động xuất hiện thẻ **`Thiết lập danh sách chân ESP32-C3 Super Mini`** và tab **`Chân ESP32`**.
   - Tại đây hiển thị **danh sách 11 chân GPIO khả dụng** (`0, 1, 2, 3, 4, 5, 6, 7, 10, 20, 21`) kèm trạng thái đang dùng/còn trống, cho phép đổi chân, tắt module (`-1`), đổi Active LOW/HIGH, gán ID thiết bị và bấm **Lưu chân xuống ESP32-C3** từ xa (bo mạch tự lưu Flash NVS và khởi động lại sau 5–20 giây).
2. **Qua trình duyệt mạng LAN / WiFi cài đặt:**
   - Khi đang nối WiFi nhà: mở **`http://<IP_ESP32>/pins`** *(xem IP trong mục Ghép ESP32 hoặc Cấu hình → Chân ESP32)*.
   - Hoặc giữ nút **`BOOT` 2.5 giây** → vào WiFi **`MTMN-SMART-SETUP`** → mở **`http://192.168.4.1/pins`**.
   - Tại đây bạn có thể: đổi chân GPIO (`0, 1, 2, 3, 4, 5, 6, 7, 10, 20, 21`), **Tắt (`-1`)** module không dùng, chọn **Active LOW / Active HIGH**, đổi **ID thiết bị Firestore**, bấm **Thử đảo** từng relay trực tiếp, rồi bấm **Lưu cấu hình chân & Khởi động lại**.
3. **Qua Bluetooth BLE hoặc USB Serial:**
   - `PINS`: xem bảng cấu hình chân hiện tại dạng JSON.
   - `PIN RELAY <1..4> <gpio|-1> [id_thiet_bi] [low|high]` *(ví dụ: `PIN RELAY 3 10 den_ngu low` hoặc `PIN RELAY 4 -1` để tắt kênh 4)*.
   - `PIN TOUCH <1..2> <gpio|-1> [kenh_1..4] [high|low]` *(ví dụ: `PIN TOUCH 1 20 1 high`)*.
   - `PIN IR <rx|-1> <tx|-1>` và `PIN RF <rx|-1> <tx|-1>` *(ví dụ: `PIN RF -1 10` nếu chỉ gắn mạch phát `H34A-433`)*.
   - `PIN LED <relay_any|relay_1|relay_2|relay_3|relay_4|wifi|off>` *(mặc định `relay_any`: sáng khi có relay đang BẬT; áp dụng ngay không cần khởi động lại)*.
   - `PIN RESET`: đưa toàn bộ sơ đồ chân về mặc định (không làm mất WiFi & tài khoản Firebase).

