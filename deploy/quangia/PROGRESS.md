# Nhật ký tiến độ — Quản Gia Nhà (Máy Tính Mũi Né)

> File này ghi lại toàn bộ những gì đã hoàn thành, cấu trúc hiện tại và bước tiếp theo để dễ theo dõi cho các lần làm việc sau.
> **Bảo mật:** Không ghi mật khẩu WiFi, mật khẩu camera hay `API_KEY` thật vào file này.

**Cập nhật lần cuối:** 2026-12-27

---

## 1. Đã hoàn thành

### A. Giao diện Web xem thử (`src/App.tsx`) & Web VPS (`deploy/quangia/web/index.html`)
- Thiết kế tối gọn đúng theo ảnh mẫu:
  - Thanh đầu trang: logo + tiêu đề **`HỆ THỐNG NHÀ THÔNG MINH MÁY TÍNH MŨI NÉ`** (đã cập nhật trên bản web xem thử `src/App.tsx`), nút `Cài ứng dụng`, `+ Thêm`, `Camera`, `Tuya · Đã nối`, làm mới, `Đăng xuất`.
  - Hàng chọn khu vực hình tròn: `Tất cả`, `Khách`, `Bếp`, `Tắm`, `Ngủ`, `Vườn`.
  - Banner ảnh nền thay đổi theo từng khu vực (6 ảnh trong `web/rooms/`).
  - Dòng trạng thái trực tiếp (`Trực tiếp · Cập nhật HH:MM:SS`).
  - Lưới thiết bị gọn sạch (`QUẠT`, `ĐÈN` mặc định trên bản xem thử) — đã xóa các tab dư thừa (`Xem thử` / `Mã nguồn` / `Triển khai`), xóa phần mô phỏng và gỡ mục `Hoạt động gần nhất` trên cả `src/App.tsx` lẫn `deploy/quangia/web/index.html`.
- Quản lý nhiều camera theo khu vực:
  - Hộp thoại **Camera** hỗ trợ `+ Thêm camera`, `Sửa`, `Xóa`, chọn hãng (`Yoosee`, `Tapo`, `Imou`, `Ezviz`, `Hikvision`, `Dahua`, `Khác`), gán khu vực và hiển thị `CAMERA_ID`.
  - Khu vực nào có camera sẽ tự hiện nút **Xem camera** trên banner khu vực đó.
- **Cấu hình AI & API (nút ⚙️ cạnh nút làm mới trên thanh đầu trang):**
  - Bản web xem thử (`src/App.tsx`): mở hộp thoại nhập/lưu **Địa chỉ VPS**, **Địa chỉ AI / Xiaozhi Server**, **X-Api-Key** (ẩn/hiện, chỉ lưu `localStorage`), và sao chép nhanh 3 endpoint (`/api/assistant/status`, `/api/assistant/devices/set`, `/api/hardware/command`).
  - Bản web VPS (`deploy/quangia/web/index.html`): mở hộp thoại nhập/lưu **Địa chỉ AI / Xiaozhi Server** (`localStorage`), tự tạo và sao chép 3 endpoint theo địa chỉ web hiện tại; **không hiển thị hoặc lộ `api_key` thật của VPS ra trình duyệt** (lấy tại `/opt/quangia/CREDENTIALS.txt`).
- **Hiệu ứng thẻ thiết bị kiểu công tắc kính phát sáng (trên cả Web xem thử, Web VPS và Flutter APK):**
  - Khi **tắt**: thẻ kính trong suốt tối nhẹ, không đổ màu nền, vạch đáy mờ.
  - Khi **bật**: toàn bộ thẻ sáng chuyển sắc từ dưới lên theo đúng màu thiết bị (xanh dương/ngọc cho quạt/máy lạnh/máy giặt, cam/vàng cho đèn/nồi cơm, xanh lá cho công tắc/tưới cây, tím cho TV...), kèm viền sáng đáy và thanh đèn nhỏ ở cạnh dưới (giữ nguyên toàn bộ icon, công tắc I/O và nút bút chì sửa tên).
- Đã tối ưu hiển thị điện thoại trên web xem thử (`src/App.tsx`, `src/index.css`): tiêu đề không bị cắt mép phải, hàng nút trên gọn 1 hàng, 6 icon khu vực gọn 1 hàng, ẩn thanh cuộn ngang trắng và đặt `color-scheme: dark`.
- Lưu trạng thái tạm thời trên trình duyệt xem thử qua `localStorage`.

### B. Backend VPS (`deploy/quangia/server.py` + `tuya_bridge.py` + `nginx-quangia.conf`)
- Xác thực `qg_session` (`HttpOnly`, `SameSite=Lax`, PBKDF2-HMAC-SHA256) + kiểm tra `Origin` chống CSRF.
- Tích hợp SDK chính thức **`tuya-device-sharing-sdk`** (đăng nhập QR code, đồng bộ MQTT realtime → SSE `/api/stream`, đổi tên, xóa/khôi phục thiết bị ẩn).
- **Nhiều camera (bảng SQLite `cameras`, tối đa 20):**
  - `GET /api/cameras`, `POST /api/cameras/add`, `/update`, `/delete`.
  - Live MJPEG theo từng `id`: `GET /api/camera/live?id=...`, `GET /api/camera/status?id=...`, `POST /api/camera/capture`, `POST /api/camera/frame` (header `X-Camera-Id` + `X-Api-Key`).
  - Ảnh chụp lưu tại `data/snapshots/` (giới hạn 2 MB/ảnh, tự giữ tối đa 200 ảnh).
- **API nội bộ cho AI / Xiaozhi (yêu cầu `X-Api-Key`):**
  - `GET /api/assistant/status` — trả danh sách thiết bị, camera và 10 sự kiện mới nhất.
  - `POST /api/assistant/devices/set` — bật/tắt (`{"id":"den_demo","on":false}` hoặc `{"id":"den_demo","toggle":true}`).
- **API phần cứng ESP32-S3 (yêu cầu `X-Api-Key` hoặc session+CSRF cho `/command`):**
  - `GET /api/hardware/state?node=<id>` — đồng bộ thiết bị nội bộ & rút hàng đợi lệnh IR/RF.
  - `POST /api/hardware/command` — xếp lệnh phát IR/RF (`protocol`: `"ir"`/`"rf"`, `code`, `bits`).
  - `POST /api/hardware/report` — báo cáo mã IR/RF học được hoặc nút bấm vật lý đổi trạng thái.
  - `GET /api/hardware/status` — trạng thái online node ESP32-S3 & mã gần nhất.
- Đã test tự động: **tất cả kiểm tra API multi-camera, Xiaozhi và ESP32-S3 hardware đều đạt (`PASS`)**, không lộ mật khẩu camera.

### C. Agent Camera LAN (`deploy/quangia/camera_agent.py`, `camera_agent.env.example`)
- Chạy trên máy cùng mạng WiFi/LAN nhà bạn (chỉ cần Python 3 + `ffmpeg`).
- Hỗ trợ nhiều camera qua biến `CAMERA_ID` và tham số `--env <file.env>`.
- Gửi cả cảnh báo chuyển động (`/api/ingest`) lẫn khung hình live MJPEG (`/api/camera/frame`).

### D. Phần cứng ESP32-S3 (`deploy/quangia/esp32_s3/`)
- `quangia_esp32_s3.ino`: **firmware điều khiển** (4 relay GPIO `4/5/6/7`, thu/phát IR `15/16`, thu/phát RF 433MHz `17/18`). *Lưu ý: chưa phải firmware giọng nói Xiaozhi; đã chừa sẵn chân I2S mic `INMP441` (`12/13/14`) và loa `MAX98357A` (`9/10/11`) để dùng chung không xung đột.*
- `HARDWARE_GUIDE.md`: sơ đồ đấu dây chi tiết, lưu ý an toàn điện 220V, nguồn `5V 2A–3A`, transistor cho LED IR và cầu phân áp cho RF 5V.

### E. Dự án Flutter Android build APK (`deploy/quangia/flutter_app/`)
- Gói sử dụng: `http`, `shared_preferences`, `media_kit` (`libmpv` phát mượt RTSP `udp`/`tcp` như lệnh `mpv`).
- Các file đã tạo: `pubspec.yaml`, `lib/api_service.dart`, `lib/rtsp_view.dart`, `lib/main.dart`, `README.md`, và 6 ảnh phòng `assets/rooms/*.jpg`.
- **Đã đồng bộ giao diện giống hệt bản web:**
  - Tiêu đề **`HỆ THỐNG NHÀ THÔNG MINH MÁY TÍNH MŨI NÉ`** hiển thị rõ ở đầu trang (không còn bị co mất).
  - Hàng chọn khu vực đổi từ chữ sang **icon tròn** (`Tất cả`, `Khách`, `Bếp`, `Tắm`, `Ngủ`, `Vườn`).
  - Có **banner ảnh phòng**, nền mờ twilight, dòng `Trực tiếp · Cập nhật HH:MM:SS` và nút **Xem camera** theo phòng.
  - Thẻ thiết bị dùng **công tắc I/O**, viền sáng theo loại thiết bị, dòng `${khu vực} · Tuya / Nội bộ`, và nút **bút chì (✏️)** mở hộp thoại **đổi tên / đổi khu vực / đổi biểu tượng** (`POST /api/devices/rename`) hoặc xóa có xác nhận.
- Đã bổ sung nút **⚙️ Cấu hình kết nối & API AI** ngay trong app Flutter (VPS URL, Xiaozhi URL, `X-Api-Key`, sao chép endpoint, Test API AI).
- Hướng dẫn gắn icon app (logo **MN** người dùng gửi) bằng `flutter_launcher_icons` đã ghi trong `flutter_app/README.md`.

### F. Tài liệu tổng hợp
- Đã cập nhật `deploy/quangia/README.md` đầy đủ tới Mục 10 (VPS, Tuya, Nginx camera, nhiều camera theo khu vực, Xiaozhi, bảo mật, ESP32-S3, Flutter APK).

---

## 2. Trạng thái hiện tại & Việc cần làm tiếp (phía triển khai)
- [x] Giao diện web xem thử gọn sạch + đổi tiêu đề mới + nút ⚙️ cấu hình AI.
- [x] Backend `server.py` hỗ trợ Tuya + Multi-camera + Xiaozhi API + ESP32-S3 Hardware API.
- [x] Agent camera LAN hỗ trợ nhiều `CAMERA_ID`.
- [x] Bộ khung firmware điều khiển ESP32-S3 + sơ đồ chân không xung đột.
- [x] Bộ khung Flutter Android đồng bộ giao diện giống web + sửa/đổi tên thiết bị + cấu hình VPS/API AI.
- [ ] **Chưa làm / Cần bạn thực hiện khi triển khai thực tế:**
  1. Đồng bộ các file mới (`server.py`, `web/index.html`, `nginx-quangia.conf`) lên VPS `/opt/quangia/`, kiểm tra `sudo nginx -t && sudo systemctl reload nginx && sudo systemctl restart quangia`.
  2. Chạy `camera_agent.py` với file `.env` thật trên máy LAN ở nhà.
  3. (Nếu cần đồng bộ tiêu đề) Đổi chữ `Quản Gia Nhà` → `HỆ THỐNG NHÀ THÔNG MINH MÁY TÍNH MŨI NÉ` trong `deploy/quangia/web/index.html`.
  4. Lưu ảnh logo **MN** vào `deploy/quangia/flutter_app/assets/icon/app_icon.png`, thêm `flutter_launcher_icons` theo `flutter_app/README.md`, rồi chạy `flutter pub get && dart run flutter_launcher_icons && flutter build apk --release` để xuất APK mới.
  5. Nạp firmware `xiaozhi-esp32` (cho bo mic/loa) và `quangia_esp32_s3.ino` (cho bo relay/IR/RF) nếu làm phần cứng.
