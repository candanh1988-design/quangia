# Hướng dẫn triển khai Quản Gia Nhà — Tuya Device Sharing SDK + Realtime SSE

Ứng dụng web điều khiển thiết bị thông minh tự host trên VPS Ubuntu 24.04 với:
- SDK chính thức **`tuya-device-sharing-sdk`** (đăng nhập bằng mã QR từ app **Smart Life / Tuya Smart**, không cần dự án Tuya IoT Developer).
- **Cập nhật thời gian thực (Realtime)** bằng **Tuya MQTT (`SharingMQ`)** → **Server-Sent Events (`GET /api/stream`)**.
- **Đổi tên thiết bị** (giữ nguyên tên tùy chỉnh khi đồng bộ lại từ Tuya).
- **Xóa thiết bị** (ẩn thiết bị Tuya khỏi các lần đồng bộ sau, có thể khôi phục bất kỳ lúc nào trong mục **Tuya**).
- **Nhiều camera WiFi theo khu vực** (xem trực tiếp MJPEG qua `camera_agent.py`, chụp lưu ảnh, cảnh báo chuyển động).
- **API nội bộ cho Xiaozhi (`xiaozhi-esp32-server`)** bật/tắt thiết bị và hỏi trạng thái nhà/camera.

## 1. Cây thư mục trên VPS

```text
/opt/quangia/
├── server.py               # Backend Python (ThreadingHTTPServer + SSE + REST API + MJPEG relay)
├── tuya_bridge.py          # Cầu nối chính thức tuya-device-sharing-sdk (QR + MQTT + send_commands)
├── camera_agent.py         # Tải về máy LAN ở nhà (không cần chạy trên VPS)
├── camera_agent.env.example # File mẫu cấu hình camera (không chứa mật khẩu thật)
├── requirements.txt        # tuya-device-sharing-sdk, qrcode
├── venv/                   # Môi trường ảo Python chứa Tuya SDK
├── config.json             # Tự sinh lần chạy đầu (chmod 600, không lưu plaintext password)
├── tuya_session.json       # Token phiên Tuya (chmod 600, tự làm mới qua SharingTokenListener)
├── CREDENTIALS.txt         # Tự sinh lần chạy đầu (chmod 600, chứa mật khẩu ban đầu & API key)
├── data/                   # Quyền 700
│   ├── quangia.db          # SQLite (WAL) - devices, events, cameras, hidden_tuya_devices
│   ├── quangia.db-wal
│   ├── quangia.db-shm
│   └── snapshots/          # Ảnh chụp JPEG từ camera (tự xoay vòng tối đa 200 ảnh)
└── web/
    ├── index.html          # Web app tiếng Việt, 1 file duy nhất, icon SVG nội bộ, không CDN ngoài
    └── rooms/              # Ảnh nền từng khu vực (all/living/kitchen/bathroom/bedroom/garden.jpg)

/etc/systemd/system/
└── quangia.service         # systemd unit chạy /opt/quangia/venv/bin/python /opt/quangia/server.py
```

## 2. Cài đặt trên Ubuntu 24.04

### Bước 1: Kiểm tra gateway Docker bridge và tạo thư mục + venv

```bash
ip addr show | grep 172.18.0.1
sudo apt-get update && sudo apt-get install -y python3-venv python3-pip
sudo mkdir -p /opt/quangia/web /opt/quangia/data
sudo chmod 700 /opt/quangia/data
sudo python3 -m venv /opt/quangia/venv
```

### Bước 2: Chép mã nguồn và cài `tuya-device-sharing-sdk`

```bash
sudo nano /opt/quangia/server.py
sudo nano /opt/quangia/tuya_bridge.py
sudo nano /opt/quangia/requirements.txt
sudo nano /opt/quangia/web/index.html

sudo chmod 755 /opt/quangia/server.py /opt/quangia/tuya_bridge.py
sudo chmod 644 /opt/quangia/web/index.html /opt/quangia/requirements.txt

# Cài Tuya Device Sharing SDK chính thức và qrcode (xuất SVG không cần Pillow)
sudo /opt/quangia/venv/bin/pip install --upgrade pip
sudo /opt/quangia/venv/bin/pip install -r /opt/quangia/requirements.txt

# Kiểm tra cú pháp Python
sudo /opt/quangia/venv/bin/python -m py_compile /opt/quangia/server.py /opt/quangia/tuya_bridge.py
```

### Bước 3: Cài systemd service và xem thông tin đăng nhập lần đầu

```bash
sudo nano /etc/systemd/system/quangia.service
sudo systemctl daemon-reload
sudo systemctl enable --now quangia
sudo systemctl status quangia --no-pager

# Đọc mật khẩu 16 ký tự và API key tự sinh ở lần chạy đầu
sudo cat /opt/quangia/CREDENTIALS.txt
```

### Bước 4: Cập nhật Nginx (bao gồm luồng SSE `/home/api/stream`)

Thêm vào bên trong block `server { ... }` hiện có (giữ nguyên các location `/xiaozhi/...`):

```nginx
location = /home {
    return 301 /home/;
}

location = /home/api/stream {
    proxy_pass http://172.18.0.1:8100/api/stream;
    proxy_http_version 1.1;

    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header Connection "";

    proxy_buffering off;
    proxy_cache off;
    chunked_transfer_encoding on;
    proxy_connect_timeout 5s;
    proxy_send_timeout 3600s;
    proxy_read_timeout 3600s;
}

location = /home/api/ingest {
    proxy_pass http://172.18.0.1:8100/api/ingest;
    proxy_http_version 1.1;
    client_max_body_size 4m;

    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header Connection "";

    proxy_connect_timeout 5s;
    proxy_send_timeout 30s;
    proxy_read_timeout 30s;
}

location = /home/api/camera/frame {
    proxy_pass http://172.18.0.1:8100/api/camera/frame;
    proxy_http_version 1.1;
    client_max_body_size 1m;

    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header Connection "";

    proxy_connect_timeout 5s;
    proxy_send_timeout 15s;
    proxy_read_timeout 15s;
}

location = /home/api/camera/live {
    proxy_pass http://172.18.0.1:8100/api/camera/live;
    proxy_http_version 1.1;

    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header Connection "";

    proxy_buffering off;
    proxy_cache off;
    chunked_transfer_encoding on;
    proxy_connect_timeout 5s;
    proxy_send_timeout 3600s;
    proxy_read_timeout 3600s;
}

location /home/ {
    proxy_pass http://172.18.0.1:8100/;
    proxy_http_version 1.1;

    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header Connection "";

    proxy_connect_timeout 5s;
    proxy_send_timeout 30s;
    proxy_read_timeout 30s;
}
```

Kiểm tra và reload Nginx:

```bash
sudo nginx -t && sudo systemctl reload nginx
sudo journalctl -u quangia -f
```

## 3. Cách kết nối tài khoản Tuya / Smart Life trên web app

1. Đăng nhập `http://<IP_VPS>/home/`.
2. Bấm nút **Tuya** ở góc trên bên phải.
3. Mở app **Smart Life** hoặc **Tuya Smart** trên điện thoại → **Tôi** → **Cài đặt** → **Tài khoản & Bảo mật** → sao chép **User Code**.
4. Dán **User Code** vào web app → bấm **Tạo mã QR đăng nhập**.
5. Dùng nút quét QR trong app Smart Life / Tuya Smart quét mã trên màn hình và xác nhận cấp quyền.
6. Web app tự động đồng bộ toàn bộ thiết bị hỗ trợ bật/tắt (đèn, quạt, ổ cắm, công tắc) và mở luồng cập nhật **MQTT + SSE thời gian thực**.

## 4. Lệnh kiểm tra `curl` minh họa

```bash
# 1. Health check
curl -i http://127.0.0.1/home/api/health

# 2. Đăng nhập lấy cookie qg_session
PW='THAY_BANG_MAT_KHAU'
curl -i -c /tmp/qg.cookie \
  -H 'Content-Type: application/json' \
  -d "{\"password\":\"$PW\"}" \
  http://127.0.0.1/home/api/login

# 3. Xem state + trạng thái Tuya SDK
curl -s -b /tmp/qg.cookie http://127.0.0.1/home/api/state | python3 -m json.tool
curl -s -b /tmp/qg.cookie http://127.0.0.1/home/api/tuya/status | python3 -m json.tool

# 4. Đổi tên thiết bị
curl -s -b /tmp/qg.cookie \
  -H 'Content-Type: application/json' \
  -d '{"id":"den_demo","name":"Đèn trần phòng khách","room":"Phòng khách"}' \
  http://127.0.0.1/home/api/devices/rename | python3 -m json.tool

# 5. Xóa thiết bị
curl -s -b /tmp/qg.cookie \
  -H 'Content-Type: application/json' \
  -d '{"id":"quat_demo"}' \
  http://127.0.0.1/home/api/devices/delete | python3 -m json.tool

# 6. Nghe luồng realtime SSE (Ctrl+C để thoát)
curl -N -b /tmp/qg.cookie http://127.0.0.1/home/api/stream

# Dọn cookie tạm
rm -f /tmp/qg.cookie
```

## 5. Cách đổi mật khẩu sau này

```bash
sudo /opt/quangia/venv/bin/python /opt/quangia/server.py --set-password
sudo systemctl restart quangia
```

Sau khi lưu mật khẩu ở nơi an toàn, có thể xóa file `CREDENTIALS.txt`:

```bash
sudo rm -f /opt/quangia/CREDENTIALS.txt
```

## 6. Hướng dẫn thêm nhiều camera WiFi theo khu vực

Hệ thống đã hỗ trợ **nhiều camera (tối đa 20)**, mỗi camera gắn với 1 khu vực (`Phòng khách`, `Nhà bếp`, `Phòng tắm`, `Phòng ngủ`, `Sân vườn` hoặc tự nhập) và 1 mã `CAMERA_ID`.

### Bước 1: Khai báo camera trên web app
1. Mở nút **Camera** trên web app → bấm **+ Thêm camera**.
2. Nhập **Tên camera**, chọn **Khu vực**, chọn **Hãng** (`Yoosee`, `Tapo`, `Imou`, `Ezviz`, `Hikvision`, `Dahua`, `Khác`).
3. Để trống ô **Mã camera** nếu muốn tự tạo (ví dụ `cam_khach`).
4. Sau khi lưu, ghi lại dòng **`CAMERA_ID="..."`** hiển thị bên dưới khung hình. Khu vực nào có camera sẽ tự hiện nút **Xem camera** ngay trên banner nền khu vực đó.

### Bước 2: Chạy `camera_agent.py` trên máy cùng mạng WiFi/LAN nhà bạn
Máy chạy script cần có **Python 3** và **`ffmpeg`** (không cần `pip install` thêm thư viện nào):

```bash
cp camera_agent.env.example cam_cong.env
chmod 600 cam_cong.env
nano cam_cong.env
```

Điền tối thiểu các dòng sau (tự thay thông tin thật — **không ghi mật khẩu thật vào README/git**):

```env
CAMERA_ID="cam_cong"
CAMERA_NAME="Camera Yoosee cổng"
RTSP_URL="rtsp://USER:MAT_KHAU@IP_CAMERA:554/onvif2"
RTSP_TRANSPORT="udp"
VPS_INGEST_URL="http://IP_VPS/home/api/ingest"
VPS_FRAME_URL="http://IP_VPS/home/api/camera/frame"
VPS_API_KEY="DAN_API_KEY_TU_CREDENTIALS_TXT"
```

Chạy thử gửi 1 sự kiện kiểm tra, sau đó chạy nền:

```bash
python3 camera_agent.py --env cam_cong.env --test
python3 camera_agent.py --env cam_cong.env
```

Khi thêm camera thứ 2 (ví dụ phòng khách), chỉ cần nhân bản file env, đổi `CAMERA_ID`, `CAMERA_NAME`, `RTSP_URL` rồi chạy thêm 1 tiến trình:

```bash
cp camera_agent.env.example cam_khach.env
chmod 600 cam_khach.env
# Sửa CAMERA_ID="cam_khach", RTSP_URL=...
python3 camera_agent.py --env cam_khach.env
```

### Lưu ý khi thêm camera các hãng khác
- Đa số camera IP có **ONVIF / RTSP** đều dùng được bằng cách điền đúng `RTSP_URL` vào file `.env`:
  - **Yoosee:** `rtsp://admin:<mat_khau>@<ip>:554/onvif2` (ưu tiên `udp` và luồng phụ `onvif2` cho nhẹ).
  - **Tapo / Imou / Ezviz / Hikvision / Dahua:** lấy link RTSP trong app hoặc cài đặt ONVIF của hãng, thường dùng `RTSP_TRANSPORT="tcp"`.
- Nếu camera **không** có RTSP (chỉ xem được qua app cloud riêng của hãng) thì không kéo luồng trực tiếp vào `camera_agent.py` được.

## 7. Hướng dẫn kết nối Xiaozhi (`xiaozhi-esp32-server`)

Vì `xiaozhi-esp32-server` chạy cùng Docker bridge với VPS (`172.18.0.1`), plugin/tool của Xiaozhi có thể gọi thẳng backend **Quản Gia Nhà** qua mạng nội bộ (không cần mở port ra ngoài Internet):

- **Header bắt buộc:** `X-Api-Key: <API_KEY trong /opt/quangia/CREDENTIALS.txt hoặc config.json>`
- **Lấy trạng thái thiết bị, camera & 10 hoạt động gần nhất:**
  ```bash
  curl -s -H "X-Api-Key: $API_KEY" http://172.18.0.1:8100/api/assistant/status
  ```
- **Bật / tắt thiết bị bằng giọng nói:**
  ```bash
  # Tắt cụ thể
  curl -s -X POST http://172.18.0.1:8100/api/assistant/devices/set \
    -H "Content-Type: application/json" \
    -H "X-Api-Key: $API_KEY" \
    -d '{"id":"den_demo","on":false}'

  # Hoặc đảo trạng thái
  curl -s -X POST http://172.18.0.1:8100/api/assistant/devices/set \
    -H "Content-Type: application/json" \
    -H "X-Api-Key: $API_KEY" \
    -d '{"id":"den_demo","toggle":true}'
  ```

## 8. Các chú ý bảo mật & vận hành quan trọng

1. **Không lưu mật khẩu camera trên VPS:** Link `RTSP_URL` và mật khẩu camera chỉ nằm trong file `*.env` (`chmod 600`) trên máy LAN ở nhà bạn.
2. **Bảo vệ `X-Api-Key`:** Khóa này cho phép gửi ảnh camera (`/api/ingest`, `/api/camera/frame`) và điều khiển thiết bị qua `/api/assistant/*`. Chỉ đặt trên máy LAN của bạn và cấu hình nội bộ Xiaozhi, không đưa ra trình duyệt hay đẩy lên GitHub.
3. **Phân quyền trình duyệt:** Toàn bộ thao tác thêm/sửa/xóa camera, xem luồng trực tiếp `/api/camera/live`, xem ảnh `/api/snapshots/*` đều bắt buộc đăng nhập cookie `qg_session` và kiểm tra header `Origin` chống CSRF.
4. **Hạn chế lưu đầy ổ cứng:** VPS tự giữ tối đa **200 ảnh chụp JPEG** mới nhất trong `/opt/quangia/data/snapshots/` và giới hạn mỗi ảnh tối đa 2 MB.
5. **Bật HTTPS nếu truy cập từ ngoài:** Nên chạy qua domain có SSL (Let's Encrypt) và bật `"cookie_secure": true` trong `/opt/quangia/config.json` sau khi đã có HTTPS.
6. **Không sửa nhầm `/xiaozhi/...`:** Khi dán thêm block Nginx cho `/home/`, giữ nguyên toàn bộ location `/xiaozhi/...` đang chạy và luôn kiểm tra bằng `sudo nginx -t` trước khi reload.
7. **Tối ưu ảnh nền khu vực:** Đảm bảo 6 file ảnh (`all.jpg`, `living.jpg`, `kitchen.jpg`, `bathroom.jpg`, `bedroom.jpg`, `garden.jpg`) nằm trong `/opt/quangia/web/rooms/` với quyền `644`.

## 9. Phần cứng ESP32-S3 (Relay GPIO + IR + RF 433MHz + Mic/Loa trợ lý)

Thư mục `esp32_s3/` đi kèm sẵn mã nguồn mẫu và sơ đồ chân không xung đột cho bo **ESP32-S3 (N8R2 / N16R8)**:
- **`esp32_s3/quangia_esp32_s3.ino`**: firmware mẫu điều khiển 4 relay (`GPIO 4, 5, 6, 7`), thu/phát hồng ngoại IR (`GPIO 15/16`), thu/phát RF 433MHz (`GPIO 17/18`) và chừa sẵn chân I2S cho **Mic INMP441** (`WS=13, SCK=14, SD=12`) & **Loa MAX98357A** (`DIN=9, BCLK=10, LRC=11`).
- **`esp32_s3/HARDWARE_GUIDE.md`**: bảng đấu dây chi tiết, lưu ý transistor cho LED IR, cầu phân áp cho RF 5V, nguồn `5V 2A–3A` và cách ghép với firmware **Xiaozhi**.
- **API phần cứng trên `server.py` (yêu cầu `X-Api-Key`):**
  - `GET /api/hardware/state?node=<id>` — đồng bộ trạng thái thiết bị nội bộ & nhận lệnh IR/RF chờ phát.
  - `POST /api/hardware/command` — xếp lệnh phát IR/RF (`{"protocol":"ir","code":"0x20DF10EF","bits":32}`).
  - `POST /api/hardware/report` — ESP32-S3 báo cáo mã IR/RF vừa học được hoặc nút bấm vật lý đổi trạng thái.
  - `GET /api/hardware/status` — kiểm tra node online & mã IR/RF gần nhất.

## 10. Build app Android (`.apk`) bằng Flutter

Thư mục **`flutter_app/`** chứa sẵn dự án Flutter hoàn chỉnh:
- **`http`**: gọi trực tiếp API VPS (`/api/login`, `/api/state`, `/api/devices/*`, `/api/cameras*`).
- **`shared_preferences`**: lưu địa chỉ VPS, cookie `qg_session` và link RTSP từng camera **riêng trên điện thoại**.
- **`media_kit` (`libmpv`)**: phát trực tiếp RTSP (`udp` cho Yoosee, `tcp` cho Tapo/Imou/Ezviz/Hikvision/Dahua) với độ trễ thấp (cùng engine với lệnh `mpv`).
- Xem chi tiết lệnh build tại `flutter_app/README.md` (`flutter create --platforms=android .` → `flutter pub get` → `flutter build apk --release`).

> Nhật ký chi tiết những gì đã làm và các bước tiếp theo được lưu tại **`PROGRESS.md`**.




