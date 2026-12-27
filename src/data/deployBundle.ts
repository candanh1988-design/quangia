import serverPyRaw from '../../deploy/quangia/server.py?raw';
import tuyaBridgeRaw from '../../deploy/quangia/tuya_bridge.py?raw';
import requirementsRaw from '../../deploy/quangia/requirements.txt?raw';
import indexHtmlRaw from '../../deploy/quangia/web/index.html?raw';
import systemdUnitRaw from '../../deploy/quangia/quangia.service?raw';
import nginxSnippetRaw from '../../deploy/quangia/nginx-quangia.conf?raw';
import readmeRaw from '../../deploy/quangia/README.md?raw';
import cameraAgentRaw from '../../deploy/quangia/camera_agent.py?raw';
import cameraEnvRaw from '../../deploy/quangia/camera_agent.env.example?raw';

export interface DeployFile {
  id: 'server' | 'tuya' | 'camera' | 'camera_env' | 'requirements' | 'web' | 'systemd' | 'nginx' | 'readme';
  label: string;
  targetPath: string;
  downloadName: string;
  language: string;
  description: string;
  content: string;
}

export const DEPLOY_FILES: DeployFile[] = [
  {
    id: 'server',
    label: 'server.py',
    targetPath: '/opt/quangia/server.py',
    downloadName: 'server.py',
    language: 'Python 3.12',
    description:
      'Backend ThreadingHTTPServer bind 172.18.0.1:8100, luồng SSE /api/stream, SQLite WAL tự nâng cấp, API đổi tên, xóa thiết bị và định tuyến Tuya SDK.',
    content: serverPyRaw,
  },
  {
    id: 'tuya',
    label: 'tuya_bridge.py',
    targetPath: '/opt/quangia/tuya_bridge.py',
    downloadName: 'tuya_bridge.py',
    language: 'Tuya SDK Bridge',
    description:
      'Tích hợp chính thức tuya-device-sharing-sdk: đăng nhập QR code, tự cập nhật token chmod 600, lắng nghe MQTT realtime và gửi lệnh send_commands().',
    content: tuyaBridgeRaw,
  },
  {
    id: 'camera',
    label: 'camera_agent.py',
    targetPath: 'Máy ở nhà (LAN) · camera_agent.py',
    downloadName: 'camera_agent.py',
    language: 'Python 3 + ffmpeg',
    description:
      'Chạy trên máy LAN cùng mạng camera Yoosee (192.168.1.13). Đọc luồng RTSP UDP onvif2, phát hiện chuyển động, chụp ảnh JPEG gửi về /home/api/ingest (tùy chọn gửi Telegram).',
    content: cameraAgentRaw,
  },
  {
    id: 'camera_env',
    label: 'camera_agent.env.example',
    targetPath: 'Máy ở nhà (LAN) · camera_agent.env',
    downloadName: 'camera_agent.env.example',
    language: 'Env template',
    description:
      'File mẫu cấu hình RTSP, API key VPS và tùy chọn Telegram (không chứa mật khẩu thật; đổi tên thành camera_agent.env và chmod 600).',
    content: cameraEnvRaw,
  },
  {
    id: 'web',
    label: 'web/index.html',
    targetPath: '/opt/quangia/web/index.html',
    downloadName: 'index.html',
    language: 'HTML / CSS / JS thuần',
    description:
      'Giao diện tiếng Việt tối gọn icon SVG nội bộ, SSE realtime, modal quét QR Tuya, đổi tên thiết bị và xác nhận xóa (không CDN ngoài).',
    content: indexHtmlRaw,
  },
  {
    id: 'requirements',
    label: 'requirements.txt',
    targetPath: '/opt/quangia/requirements.txt',
    downloadName: 'requirements.txt',
    language: 'pip requirements',
    description:
      'Cài đặt SDK chính thức tuya-device-sharing-sdk và qrcode (tạo ảnh SVG QR sắc nét không cần Pillow).',
    content: requirementsRaw,
  },
  {
    id: 'systemd',
    label: 'quangia.service',
    targetPath: '/etc/systemd/system/quangia.service',
    downloadName: 'quangia.service',
    language: 'systemd unit',
    description:
      'Chạy /opt/quangia/venv/bin/python /opt/quangia/server.py sau Docker, Restart=always, log ra journald.',
    content: systemdUnitRaw,
  },
  {
    id: 'nginx',
    label: 'nginx-quangia.conf',
    targetPath: 'Thêm vào site Nginx hiện tại',
    downloadName: 'nginx-quangia.conf',
    language: 'Nginx config',
    description:
      'Thêm location = /home/api/stream tắt buffering cho SSE realtime và giữ nguyên các location /xiaozhi/... đang chạy.',
    content: nginxSnippetRaw,
  },
  {
    id: 'readme',
    label: 'README.md',
    targetPath: '/opt/quangia/README.md',
    downloadName: 'README.md',
    language: 'Markdown',
    description:
      'Hướng dẫn đầy đủ cài đặt venv, Tuya SDK, SSE Nginx, quét QR kết nối Smart Life / Tuya Smart, lệnh test curl và đổi mật khẩu.',
    content: readmeRaw,
  },
];

export const DIRECTORY_TREE = `/opt/quangia/
├── server.py               # Backend Python (ThreadingHTTPServer + SSE + REST API)
├── tuya_bridge.py          # Cầu nối chính thức tuya-device-sharing-sdk (QR + MQTT)
├── requirements.txt        # tuya-device-sharing-sdk, qrcode
├── venv/                   # Môi trường ảo Python chứa Tuya SDK
├── config.json             # Tự sinh lần chạy đầu (chmod 600, không lưu plaintext password)
├── tuya_session.json       # Phiên Tuya (chmod 600, tự cập nhật qua SharingTokenListener)
├── CREDENTIALS.txt         # Tự sinh lần chạy đầu (chmod 600, chứa mật khẩu ban đầu & API key)
├── data/                   # Quyền 700
│   ├── quangia.db          # SQLite (WAL) - devices, events, hidden_tuya_devices
│   ├── quangia.db-wal
│   ├── quangia.db-shm
│   └── snapshots/          # Ảnh JPEG camera (chmod 700, tự giữ 200 ảnh mới nhất)
└── web/
    ├── index.html          # Web app tiếng Việt, 1 file duy nhất, không CDN ngoài
    └── rooms/              # 6 ảnh nền khu vực (.jpg)

Máy tính / Mini PC / Raspberry Pi ở mạng nhà (LAN):
├── camera_agent.py         # Kết nối camera Yoosee RTSP UDP onvif2 -> gửi VPS
└── camera_agent.env        # Chứa mật khẩu camera & API key (chmod 600)

/etc/systemd/system/
└── quangia.service         # systemd unit chạy server.py trong venv`;

export interface CommandBlock {
  title: string;
  note?: string;
  command: string;
}

export const INSTALL_STEPS: CommandBlock[] = [
  {
    title: '1. Kiểm tra 172.18.0.1, tạo thư mục và môi trường ảo Python',
    command: `ip addr show | grep 172.18.0.1
sudo apt-get update && sudo apt-get install -y python3-venv python3-pip
sudo mkdir -p /opt/quangia/web /opt/quangia/data
sudo chmod 700 /opt/quangia/data
sudo python3 -m venv /opt/quangia/venv`,
  },
  {
    title: '2. Đặt file mã nguồn và cài tuya-device-sharing-sdk',
    note: 'Sao chép server.py, tuya_bridge.py, requirements.txt và web/index.html từ tab "Mã nguồn".',
    command: `sudo nano /opt/quangia/server.py
sudo nano /opt/quangia/tuya_bridge.py
sudo nano /opt/quangia/requirements.txt
sudo nano /opt/quangia/web/index.html

sudo chmod 755 /opt/quangia/server.py /opt/quangia/tuya_bridge.py
sudo chmod 644 /opt/quangia/web/index.html /opt/quangia/requirements.txt

sudo /opt/quangia/venv/bin/pip install --upgrade pip
sudo /opt/quangia/venv/bin/pip install -r /opt/quangia/requirements.txt
sudo /opt/quangia/venv/bin/python -m py_compile /opt/quangia/server.py /opt/quangia/tuya_bridge.py`,
  },
  {
    title: '3. Tạo systemd service, khởi chạy và đọc mật khẩu lần đầu',
    command: `sudo nano /etc/systemd/system/quangia.service
sudo systemctl daemon-reload
sudo systemctl enable --now quangia
sudo systemctl status quangia --no-pager

sudo cat /opt/quangia/CREDENTIALS.txt`,
  },
  {
    title: '4. Cập nhật Nginx (bao gồm luồng SSE /home/api/stream) và reload',
    note: 'Giữ nguyên các location /xiaozhi/... đang có.',
    command: `ls -la /etc/nginx/sites-enabled/
sudo nano /etc/nginx/sites-enabled/<ten-file-site-cua-ban>
sudo nginx -t && sudo systemctl reload nginx`,
  },
  {
    title: '5. Xem log thời gian thực trên journald',
    command: `sudo journalctl -u quangia -f`,
  },
];

export const CURL_TESTS: CommandBlock[] = [
  {
    title: 'Kiểm tra /api/health và đăng nhập lấy cookie',
    command: `curl -i http://127.0.0.1/home/api/health

PW='THAY_BANG_MAT_KHAU'
curl -i -c /tmp/qg.cookie \\
  -H 'Content-Type: application/json' \\
  -d "{\\"password\\":\\"$PW\\"}" \\
  http://127.0.0.1/home/api/login`,
  },
  {
    title: 'Xem trạng thái thiết bị, events và Tuya SDK',
    command: `curl -s -b /tmp/qg.cookie http://127.0.0.1/home/api/state | python3 -m json.tool
curl -s -b /tmp/qg.cookie http://127.0.0.1/home/api/tuya/status | python3 -m json.tool`,
  },
  {
    title: 'Đổi tên và xóa thiết bị',
    command: `# Đổi tên thiết bị (giữ nguyên tên tùy chỉnh khi đồng bộ Tuya)
curl -s -b /tmp/qg.cookie \\
  -H 'Content-Type: application/json' \\
  -d '{"id":"den_demo","name":"Đèn trần phòng khách","room":"Phòng khách"}' \\
  http://127.0.0.1/home/api/devices/rename | python3 -m json.tool

# Xóa thiết bị (nếu là thiết bị Tuya sẽ tự đưa vào danh sách ẩn)
curl -s -b /tmp/qg.cookie \\
  -H 'Content-Type: application/json' \\
  -d '{"id":"quat_demo"}' \\
  http://127.0.0.1/home/api/devices/delete | python3 -m json.tool`,
  },
  {
    title: 'Nghe luồng cập nhật thời gian thực SSE',
    command: `curl -N -b /tmp/qg.cookie http://127.0.0.1/home/api/stream
# Sau khi kiểm tra xong, xóa file cookie tạm:
rm -f /tmp/qg.cookie`,
  },
];

export const PASSWORD_CHANGE_STEPS: CommandBlock[] = [
  {
    title: 'Đổi mật khẩu an toàn qua CLI tích hợp trong server.py',
    note: 'Tạo salt ngẫu nhiên mới, băm PBKDF2-HMAC-SHA256, xoay session_secret để đăng xuất mọi phiên cũ.',
    command: `sudo /opt/quangia/venv/bin/python /opt/quangia/server.py --set-password
sudo systemctl restart quangia`,
  },
  {
    title: 'Xóa mật khẩu ban đầu trong CREDENTIALS.txt sau khi đã lưu riêng',
    command: `sudo rm -f /opt/quangia/CREDENTIALS.txt`,
  },
];
