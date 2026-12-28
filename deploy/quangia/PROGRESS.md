# Nhật ký tiến độ — Quản Gia Nhà (Máy Tính Mũi Né)

> File này ghi lại toàn bộ những gì đã hoàn thành, cấu trúc hiện tại và bước tiếp theo để dễ theo dõi cho các lần làm việc sau.
> **Bảo mật:** Không ghi mật khẩu WiFi, mật khẩu camera hay `API_KEY` thật vào file này.

**Cập nhật lần cuối:** 2026-12-28

---

## 1. Đã hoàn thành

#### A. Giao diện Web (`src/App.tsx`, `src/components/Esp32PairingModal.tsx`, `src/firebase.ts`, `firestore.rules`) & Web VPS (`deploy/quangia/web/index.html`)
- **Đã chuyển sang hoạt động độc lập hoàn toàn với Firebase Auth + Cloud Firestore (không cần VPS):**
  - Xác thực **Đăng nhập bằng Google** (`GoogleAuthProvider` + `signInWithPopup`) và quy tắc bảo mật `firestore.rules` (tách riêng theo `users/{uid}`, kiểm tra kiểu dữ liệu, timestamp `request.time`, và `email_verified == true`).
  - Đồng bộ thời gian thực (`onSnapshot`) các bộ sưu tập `users/{uid}/rooms`, `users/{uid}/devices`, và `users/{uid}/settings/system` trên Firestore Database `ai-studio-qungianh-f359b8fa-8fda-4f6e-bce5-04e21b7394d5`.
  - Hỗ trợ nút **Khởi tạo phòng & thiết bị mẫu** (`writeBatch` tạo 5 khu vực + `QUẠT`, `ĐÈN`), thêm/sửa/xóa khu vực và thiết bị trực tiếp trên Firestore.
  - **Ghép đôi ESP32 tự động kiểu Tuya (`Esp32PairingModal.tsx`):** nút **Ghép ESP32** trên đầu trang & trong **Cấu hình** hỗ trợ quét Bluetooth **Web Bluetooth 1 chạm** (`MTMN-SMART`) tự đẩy `PAIR MTMN1.<uid>.<token>` + WiFi và thử bật/tắt 4 kênh offline qua BLE, kèm tab **WiFi ESP32 (`MTMN-SMART-SETUP`)** cho iPhone Safari với nút **Chép Mã ghép đôi nhanh**.
  - Mục **Cấu hình → Firebase & AI** cung cấp nút chép nhanh `User UID`, `Firestore REST Endpoint`, và `Token kết nối` (ẩn mặc định, dùng cho app Android & ESP32).
  - Mục **Cấu hình → Chân ESP32** (tự động xuất hiện ngay khi ESP32-C3 Super Mini kết nối thành công qua `users/{uid}/hardware/{nodeId}`): hiển thị trực quan **danh sách 11 chân GPIO khả dụng (`0, 1, 2, 3, 4, 5, 6, 7, 10, 20, 21`)**, cho phép thiết lập 4 Relay, 2 nút TTP223/cảm biến, và IR/RF 433MHz, kiểm tra trùng chân và đẩy xuống ESP32-C3 từ xa không cần nạp lại code.
- Thiết kế tối gọn giữ nguyên bản sắc:
  - Thanh đầu trang 1 hàng: logo + tiêu đề **`MÁY TÍNH MŨI NÉ SMART`**, nút **`Ghép ESP32`**, **`Cấu hình` (⚙️)** và **`Đăng xuất`**.
  - Hàng chọn khu vực hình tròn (`Tất cả`, `Khách`, `Bếp`, `Tắm`, `Ngủ`, `Vườn`), banner ảnh nền thay đổi theo phòng, và các thẻ công tắc kính phát sáng nằm nổi ngay bên trong khung ảnh khu vực.
  - Đã gỡ bỏ hoàn toàn phần Camera và mục Nhật ký hoạt động dư thừa trên Web & Android.

### B. Backend VPS tùy chọn (`deploy/quangia/server.py` + `tuya_bridge.py` + `nginx-quangia.conf`)
- Vẫn giữ nguyên mã nguồn tham khảo nếu muốn tự chạy VPS riêng hoặc cầu nối Tuya LAN/MQTT.
- Xác thực `qg_session` (`HttpOnly`, `SameSite=Lax`, PBKDF2-HMAC-SHA256) + kiểm tra `Origin` chống CSRF, và API cho AI/Xiaozhi (`X-Api-Key`).

### C. Agent Camera LAN (`deploy/quangia/camera_agent.py`, `camera_agent.env.example`)
- File tham khảo chạy trên máy LAN (Python 3 + `ffmpeg`) nếu triển khai kèm hệ thống VPS cũ.

### D. Phần cứng ESP32 / ESP32-S3 / ESP32-C3 Super Mini (`deploy/quangia/esp32_s3/`, `deploy/quangia/esp32_c3_super_mini/`)
- `esp32_c3_super_mini/quangia_esp32_c3_super_mini.ino` + `README.md` và `esp32_s3/quangia_esp32_s3.ino`:
  - Chạy song song **WiFi + Bluetooth BLE (`MTMN-SMART`)** + **Captive Portal (`MTMN-SMART-SETUP` tại `192.168.4.1`)** tích hợp quét danh sách WiFi xung quanh (`WIFI_AP_STA`, tự tắt AP sau khi nối xong WiFi & Firebase).
  - Bộ đệm ghép gói BLE chia nhỏ MTU (`bleStreamBuf`, kết thúc `\n` + tương thích ngược lệnh đơn) nhận mượt mà `PAIR MTMN1.<uid>.<token>` và `WIFI ssid|pass` từ cả Web Bluetooth lẫn app Android.
  - Trên ESP32-C3 Super Mini: **Nạp 1 lần dùng trọn đời** — đồng bộ hai chiều sơ đồ chân GPIO lên `users/{uid}/hardware/esp32_c3_super_mini` để đổi trực tiếp trong **App / Web → Cấu hình → Chân ESP32** (cũng như qua Web nội bộ `http://<IP>/pins`, BLE `PIN ...` hoặc USB Serial), lưu Flash NVS (`r0_pin..`, `hw_rev`). Mặc định: `4,5,6,7` (4 Relay), `20,21` (2 nút `TTP223`), `0,1` (IR), `3,10` (RF), `GPIO 8` (LED), `GPIO 9` (`BOOT`), hạ nhẹ `WIFI_POWER_11dBm`. (Bản `esp32_s3` dùng `GPIO 1,2` cho 2 nút `TTP223`).

### E. Dự án Flutter Android build APK (`deploy/quangia/flutter_app/`)
- Gói sử dụng: `http`, `shared_preferences`, `flutter_blue_plus`, `permission_handler`.
- `lib/ble_pairing_sheet.dart`: quét & kết nối **Bluetooth BLE 1 chạm** (`MTMN-SMART`), tự xin quyền Bluetooth Android 12+, truyền `PAIR` + `WIFI` chia gói theo MTU, theo dõi trực tiếp WiFi/IP/Firebase trên bo mạch và bật/tắt 4 kênh offline qua BLE, kèm tab hướng dẫn WiFi **`MTMN-SMART-SETUP`**.
- `lib/api_service.dart` & `lib/main.dart`: mặc định kết nối trực tiếp Firebase Cloud Firestore REST API (đăng nhập bằng Token kết nối hoặc `MTMN1.<uid>.<token>`), tích hợp tab **Cấu hình → Chân ESP32** đồng bộ danh sách 11 chân GPIO từ Firestore khi ESP32-C3 đã kết nối, vẫn giữ tùy chọn chuyển sang **VPS riêng**.

### F. Tài liệu tổng hợp & Tự động hóa GitHub Actions
- `build-apk.yml`: tự động build `app-release.apk`, tự tiêm quyền `INTERNET`, `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_CONNECT`, `BLUETOOTH`, `BLUETOOTH_ADMIN`, `ACCESS_FINE_LOCATION` vào `AndroidManifest.xml`, đổi tên app thành **`MÁY TÍNH MŨI NÉ SMART`**, và tự đăng GitHub Release khi gắn tag `v*`.
- `deploy-vps.yml`: đồng bộ phần VPS tùy chọn (tự bỏ qua an toàn nếu chưa cài GitHub Secrets).

---

## 2. Trạng thái hiện tại & Việc cần làm tiếp (phía triển khai)
- [x] Thiết lập Firebase Project (`glowing-frame-ntpdm`), Cloud Firestore (`ai-studio-qungianh-f359b8fa-8fda-4f6e-bce5-04e21b7394d5`) và triển khai `firestore.rules`.
- [x] Tích hợp Firebase Auth (Google), đồng bộ Cloud Firestore realtime & trình **Ghép đôi ESP32 tự động** (`Web Bluetooth` + `MTMN-SMART-SETUP`) + **Cấu hình → Chân ESP32** trên Web (`src/App.tsx`, `src/components/Esp32PairingModal.tsx`).
- [x] Nâng cấp app Flutter Android (`api_service.dart`, `ble_pairing_sheet.dart`, `main.dart`) & CI (`build-apk.yml`) hỗ trợ quét BLE, đồng bộ `hardware` & đổi danh sách chân GPIO ngay trong **Cấu hình → Chân ESP32**.
- [x] Nâng cấp firmware ESP32-C3 Super Mini & ESP32-S3 với bộ đệm ghép gói BLE + Captive Portal `MTMN-SMART-SETUP` (`192.168.4.1`) + đồng bộ chân GPIO 2 chiều Firestore.
- [ ] **Việc bạn làm khi sử dụng thực tế:**
  1. Nạp firmware mới vào bo ESP32-C3 Super Mini / ESP32-S3 một lần qua Arduino IDE (`Huge APP 3MB No OTA`).
  2. Đẩy code mới lên GitHub để GitHub Actions build file `app-release.apk` mới nhất có sẵn Bluetooth ghép đôi ESP32 và mục **Cấu hình → Chân ESP32**.
  3. Mở Web hoặc App Android → bấm **Ghép ESP32** → quét Bluetooth `MTMN-SMART` (hoặc nối WiFi `MTMN-SMART-SETUP` trên iPhone). Khi ghép xong, vào **Cấu hình → Chân ESP32** để xem và đổi toàn bộ 11 chân GPIO.

