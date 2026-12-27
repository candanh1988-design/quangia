# Hướng dẫn phần cứng ESP32-S3 cho Quản Gia Nhà (Relay + IR + RF + Mic/Loa)

Gợi ý dùng bo **ESP32-S3-DevKitC-1 N16R8** (16MB Flash, 8MB PSRAM) vì đủ bộ nhớ chạy cả trợ lý giọng nói **Xiaozhi** lẫn điều khiển **GPIO / IR / RF**.

## 1. Sơ đồ chân an toàn (không xung đột PSRAM / USB / Boot)

| Chức năng | Module khuyên dùng | Chân ESP32-S3 | Ghi chú kỹ thuật |
| --- | --- | --- | --- |
| Relay kênh 1–4 | Module relay opto 4 kênh (5V) | `GPIO 4, 5, 6, 7` | Đa số là Active LOW; nối nguồn 5V riêng cho cuộn hút |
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

## 3. Kết hợp mạch Mic + Loa làm trợ lý giọng nói Xiaozhi
Bạn có 2 cách triển khai rất gọn:
1. **Dùng 1 bo ESP32-S3 duy nhất (tích hợp trong firmware `xiaozhi-esp32`):** khai báo đúng cặp chân I2S (`INMP441` = `12/13/14`, `MAX98357A` = `9/10/11`), còn trên **`xiaozhi-esp32-server`** (VPS) tạo tool/plugin gọi nội bộ:
   - `GET http://172.18.0.1:8100/api/assistant/status` (kèm header `X-Api-Key`)
   - `POST http://172.18.0.1:8100/api/assistant/devices/set` (`{"id": "den_demo", "on": true}` hoặc `{"id": "den_demo", "toggle": true}`)
   - `POST http://172.18.0.1:8100/api/hardware/command` (`{"protocol": "ir", "code": "0x20DF10EF", "bits": 32}`)
2. **Tách 2 bo (dễ sửa, ổn định nhất):** 1 bo ESP32-S3 chỉ chạy loa/mic **Xiaozhi**, bo còn lại chạy `quangia_esp32_s3.ino` cho Relay/IR/RF. Khi bạn nói "bật đèn phòng ngủ", Xiaozhi gọi API VPS, bo Relay/IR/RF tự nhận lệnh sau ~1 giây.

## 4. API phần cứng đã mở sẵn trên `server.py`
Tất cả yêu cầu từ ESP32-S3 bắt buộc có header **`X-Api-Key`** (lấy trong `/opt/quangia/CREDENTIALS.txt`):

```bash
# 1. ESP32-S3 hỏi trạng thái các thiết bị nội bộ (không phải Tuya) + rút hàng đợi lệnh IR/RF
curl -s -H "X-Api-Key: $API_KEY" "http://172.18.0.1:8100/api/hardware/state?node=esp32_s3_phong_ngu"

# 2. Gửi lệnh phát hồng ngoại IR hoặc RF 433MHz
curl -s -X POST http://172.18.0.1:8100/api/hardware/command \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: $API_KEY" \
  -d '{"protocol":"ir","code":"0x20DF10EF","bits":32,"label":"Nguồn Tivi"}'

# 3. Xem trạng thái online ESP32-S3 & mã IR/RF vừa học được gần nhất
curl -s -H "X-Api-Key: $API_KEY" "http://172.18.0.1:8100/api/hardware/status"

# 4. ESP32-S3 báo cáo mã IR/RF vừa nhận hoặc nút nhấn vật lý đổi trạng thái
curl -s -X POST http://172.18.0.1:8100/api/hardware/report \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: $API_KEY" \
  -d '{"node_id":"esp32_s3_phong_ngu","protocol":"rf","code":"5592332","bits":24}'
```

Lưu ý: Không lưu mật khẩu WiFi hoặc `API_KEY` thật lên GitHub/README công khai.
