# Hướng dẫn triển khai Quản Gia Nhà — Tuya Device Sharing SDK + Realtime SSE

Ứng dụng web điều khiển thiết bị thông minh tự host trên VPS Ubuntu 24.04 với:
- SDK chính thức **`tuya-device-sharing-sdk`** (đăng nhập bằng mã QR từ app **Smart Life / Tuya Smart**, không cần dự án Tuya IoT Developer).
- **Cập nhật thời gian thực (Realtime)** bằng **Tuya MQTT (`SharingMQ`)** → **Server-Sent Events (`GET /api/stream`)**.
- **Đổi tên thiết bị** (giữ nguyên tên tùy chỉnh khi đồng bộ lại từ Tuya).
- **Xóa thiết bị** (ẩn thiết bị Tuya khỏi các lần đồng bộ sau, có thể khôi phục bất kỳ lúc nào trong mục **Tuya**).

## 1. Cây thư mục trên VPS

```text
/opt/quangia/
├── server.py               # Backend Python (ThreadingHTTPServer + SSE + REST API)
├── tuya_bridge.py          # Cầu nối chính thức tuya-device-sharing-sdk (QR + MQTT + send_commands)
├── requirements.txt        # tuya-device-sharing-sdk, qrcode
├── venv/                   # Môi trường ảo Python chứa Tuya SDK
├── config.json             # Tự sinh lần chạy đầu (chmod 600, không lưu plaintext password)
├── tuya_session.json       # Token phiên Tuya (chmod 600, tự làm mới qua SharingTokenListener)
├── CREDENTIALS.txt         # Tự sinh lần chạy đầu (chmod 600, chứa mật khẩu ban đầu & API key)
├── data/                   # Quyền 700
│   ├── quangia.db          # SQLite (WAL) - devices, events, hidden_tuya_devices
│   ├── quangia.db-wal
│   └── quangia.db-shm
└── web/
    └── index.html          # Web app tiếng Việt, 1 file duy nhất, icon SVG nội bộ, không CDN ngoài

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
