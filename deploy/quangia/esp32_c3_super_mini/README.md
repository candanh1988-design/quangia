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
| LED báo trạng thái (trên bo) | `GPIO 8` | Nháy nhanh = chờ WiFi · Nháy chậm = chờ Firebase · Sáng đứng = Đã thông |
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
   - **`IRremoteESP8266`** và **`rc-switch`** *(hoặc sửa `#define ENABLE_IR_RF 0` ở dòng 38 nếu bạn chỉ dùng Relay)*
3. Vào menu **Tools**, chọn đúng như sau:
   - **Board:** `ESP32C3 Dev Module`
   - **USB CDC On Boot:** **`Enabled`** *(bắt buộc để mở Serial Monitor qua cổng Type-C)*
   - **Partition Scheme:** **`Huge APP (3MB No OTA/1MB SPIFFS)`** *(bắt buộc vì dùng đồng thời WiFi + Bluetooth BLE + Captive Portal + HTTPS Firebase trên Flash 4MB)*
   - **Flash Mode:** `DIO`
   - **Upload Speed:** `921600` (nếu báo lỗi nạp hãy hạ xuống `460800`)
4. Nếu máy tính chưa nhận cổng nạp lần đầu: **giữ nút `BOOT` → cắm cáp USB-C (hoặc bấm `RST`) → thả `BOOT`**, chọn cổng COM mới hiện rồi bấm **Upload**.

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
- `STATUS`: xem trạng thái WiFi, IP, Bluetooth, Firebase và 4 Relay.
- `PAIR MTMN1.<uid>.<token>`: ghép đôi nhanh 1 lệnh.
- `WIFI TenWiFi|MatKhau` / `FBUID <uid>` / `FBTOKEN <token>`: cài thủ công từng thông số.
- `SETUPAP`: bật lại WiFi `MTMN-SMART-SETUP` để cấu hình lại từ trình duyệt.
- `ON quat_phong_ngu` / `OFF quat_phong_ngu` / `TOGGLE den_phong_ngu`: bật/tắt trực tiếp kể cả khi mất Internet.
- `POLL 10000`: đổi chu kỳ hỏi Firestore sang 10 giây (tiết kiệm lượt đọc gói miễn phí nếu chạy 24/7).
- `RESET`: xóa toàn bộ WiFi/Token lưu trong bộ nhớ và khởi động lại.
