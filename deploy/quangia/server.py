#!/usr/bin/env python3
"""
Quản Gia Nhà — Backend Server (Tuya Device Sharing SDK + Realtime SSE)
Bind mặc định: 172.18.0.1:8100 (được Nginx proxy từ /home/).
Hỗ trợ:
- Đăng nhập mật khẩu băm PBKDF2-HMAC-SHA256, cookie qg_session HMAC 30 ngày.
- Cập nhật thời gian thực qua Server-Sent Events (GET /api/stream).
- Điều khiển, đổi tên, xóa thiết bị (local + thiết bị thật qua tuya-device-sharing-sdk).
- Đồng bộ trạng thái MQTT trực tiếp từ Tuya Cloud.
"""

from __future__ import annotations

import base64
import datetime as dt
import getpass
import hashlib
import hmac
import http.cookies
import json
import os
import queue
import re
import secrets
import signal
import sqlite3
import sys
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from tuya_bridge import TuyaBridge  # noqa: E402

BASE_DIR = Path(os.environ.get("QG_BASE_DIR", "/opt/quangia")).resolve()
DATA_DIR = BASE_DIR / "data"
WEB_DIR = BASE_DIR / "web"
CONFIG_PATH = BASE_DIR / "config.json"
CREDENTIALS_PATH = BASE_DIR / "CREDENTIALS.txt"
TUYA_SESSION_PATH = BASE_DIR / "tuya_session.json"
DB_PATH = DATA_DIR / "quangia.db"
INDEX_PATH = WEB_DIR / "index.html"

DEFAULT_BIND_HOST = os.environ.get("QG_HOST", "172.18.0.1")
DEFAULT_BIND_PORT = int(os.environ.get("QG_PORT", "8100"))

COOKIE_NAME = "qg_session"
COOKIE_PATH = "/home"
SESSION_DAYS = 30
PBKDF2_ITERATIONS = 260_000
MAX_BODY_BYTES = 64 * 1024  # 64 KB
MAX_INGEST_BODY_BYTES = 3 * 1024 * 1024  # 3 MB (cho JSON + ảnh chụp JPEG base64)
MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024  # 2 MB sau giải mã
MAX_LIVE_FRAME_BYTES = 768 * 1024  # 768 KB cho mỗi khung hình live MJPEG
MAX_SNAPSHOT_FILES = 200
SNAPSHOTS_DIR = DATA_DIR / "snapshots"
SNAPSHOT_FILE_RE = re.compile(r"^[A-Za-z0-9_-]{8,80}\.jpg$")
SNAPSHOT_REL_RE = re.compile(r"^api/snapshots/[A-Za-z0-9_-]{8,80}\.jpg$")
LIVE_ONLINE_TIMEOUT_SECONDS = 15.0
MAX_CAMERAS = 20
DEFAULT_CAMERA_ID = "cam_cong"
CAMERA_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{2,48}$")
ALLOWED_CAMERA_BRANDS = {"Yoosee", "Tapo", "Imou", "Ezviz", "Hikvision", "Dahua", "Khác"}
MAX_EVENTS_RETURNED = 30
SSE_HEARTBEAT_SECONDS = 20

LOGIN_MAX_FAILURES = 8
LOGIN_WINDOW_SECONDS = 60

PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
DEVICE_ID_MAX_LEN = 96
TEXT_SHORT_MAX_LEN = 120
TEXT_DETAIL_MAX_LEN = 500
SNAPSHOT_MAX_LEN = 300

ALLOWED_DEVICE_KINDS = {
    "light",
    "lamp_garden",
    "fan",
    "washer",
    "tv",
    "ac",
    "heater",
    "sprinkler",
    "rice_cooker",
    "switch",
}

ALLOWED_ROOM_IMAGES = {
    "all.jpg",
    "living.jpg",
    "kitchen.jpg",
    "bathroom.jpg",
    "bedroom.jpg",
    "garden.jpg",
}

DB_WRITE_LOCK = threading.Lock()
SNAPSHOT_LOCK = threading.Lock()
LOGIN_LOCK = threading.Lock()
LOGIN_FAILURES: dict[str, list[float]] = {}

CONFIG: dict[str, Any] = {}
TUYA: TuyaBridge | None = None


class LiveCameraHub:
    """Giữ khung hình JPEG mới nhất trong RAM theo từng camera_id để phát MJPEG trực tiếp."""

    def __init__(self) -> None:
        self._cond = threading.Condition()
        self._slots: dict[str, dict[str, Any]] = {}

    def _slot_locked(self, cam_id: str) -> dict[str, Any]:
        slot = self._slots.get(cam_id)
        if slot is None:
            if len(self._slots) >= MAX_CAMERAS:
                oldest_id = min(self._slots, key=lambda k: self._slots[k]["last_ts"])
                if oldest_id != cam_id and self._slots[oldest_id]["viewers"] == 0:
                    del self._slots[oldest_id]
            slot = {
                "frame": b"",
                "seq": 0,
                "last_ts": 0.0,
                "last_iso": "",
                "camera_name": "",
                "viewers": 0,
            }
            self._slots[cam_id] = slot
        return slot

    def update(self, cam_id: str, jpeg_bytes: bytes, camera_name: str = "") -> int:
        with self._cond:
            slot = self._slot_locked(cam_id)
            slot["frame"] = jpeg_bytes
            slot["seq"] += 1
            slot["last_ts"] = time.monotonic()
            slot["last_iso"] = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
            if camera_name:
                slot["camera_name"] = camera_name[:80]
            viewers = int(slot["viewers"])
            self._cond.notify_all()
            return viewers

    def enter_viewer(self, cam_id: str) -> None:
        with self._cond:
            slot = self._slot_locked(cam_id)
            slot["viewers"] += 1

    def leave_viewer(self, cam_id: str) -> None:
        with self._cond:
            slot = self._slots.get(cam_id)
            if slot is not None:
                slot["viewers"] = max(0, int(slot["viewers"]) - 1)

    def remove(self, cam_id: str) -> None:
        with self._cond:
            self._slots.pop(cam_id, None)
            self._cond.notify_all()

    def wait_next(self, cam_id: str, last_seq: int, timeout: float = 10.0) -> tuple[int, bytes]:
        with self._cond:
            slot = self._slots.get(cam_id)
            cur_seq = int(slot["seq"]) if slot is not None else 0
            if cur_seq == last_seq:
                self._cond.wait(timeout=timeout)
                slot = self._slots.get(cam_id)
            if slot is None:
                return 0, b""
            return int(slot["seq"]), slot["frame"]

    def get_latest(self, cam_id: str) -> tuple[bytes, str, str]:
        with self._cond:
            slot = self._slots.get(cam_id)
            if slot is None:
                return b"", "", ""
            return slot["frame"], str(slot["camera_name"]), str(slot["last_iso"])

    def status(self, cam_id: str = DEFAULT_CAMERA_ID) -> dict[str, Any]:
        with self._cond:
            slot = self._slots.get(cam_id)
            if slot is None:
                return {
                    "id": cam_id,
                    "online": False,
                    "has_frame": False,
                    "camera_name": "",
                    "last_frame_ts": "",
                    "age_seconds": None,
                    "viewers": 0,
                }
            has_frame = bool(slot["frame"])
            age = round(time.monotonic() - float(slot["last_ts"]), 1) if float(slot["last_ts"]) > 0 else None
            online = has_frame and age is not None and age <= LIVE_ONLINE_TIMEOUT_SECONDS
            return {
                "id": cam_id,
                "online": online,
                "has_frame": has_frame,
                "camera_name": str(slot["camera_name"]),
                "last_frame_ts": str(slot["last_iso"]),
                "age_seconds": age,
                "viewers": int(slot["viewers"]),
            }


LIVE_CAMERA = LiveCameraHub()


def log(message: str) -> None:
    ts = dt.datetime.now(dt.timezone.utc).astimezone().strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{ts}] {message}", flush=True)


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


class SSEHub:
    """Quản lý các kết nối Server-Sent Events và phát sự kiện realtime tới mọi trình duyệt."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._clients: set[queue.Queue[str | None]] = set()
        self._seq = 0

    def subscribe(self) -> queue.Queue[str | None]:
        q: queue.Queue[str | None] = queue.Queue(maxsize=64)
        with self._lock:
            self._clients.add(q)
        return q

    def unsubscribe(self, q: queue.Queue[str | None]) -> None:
        with self._lock:
            self._clients.discard(q)

    def broadcast(self, event_name: str, payload: dict[str, Any]) -> None:
        with self._lock:
            self._seq += 1
            seq = self._seq
            clients = list(self._clients)
        data = json.dumps(payload, ensure_ascii=False)
        message = f"id: {seq}\nevent: {event_name}\ndata: {data}\n\n"
        for q in clients:
            try:
                q.put_nowait(message)
            except queue.Full:
                try:
                    q.get_nowait()
                    q.put_nowait(message)
                except (queue.Empty, queue.Full):
                    pass

    def close_all(self) -> None:
        with self._lock:
            clients = list(self._clients)
            self._clients.clear()
        for q in clients:
            try:
                q.put_nowait(None)
            except queue.Full:
                pass


SSE_HUB = SSEHub()

HARDWARE_PROTOCOLS = {"ir", "rf"}
HARDWARE_CODE_RE = re.compile(r"^[0-9a-fA-FxX_-]{1,64}$")
HARDWARE_NODE_ONLINE_SECONDS = 15.0
HARDWARE_MAX_QUEUE = 50


class HardwareHub:
    """Bộ đệm RAM an toàn luồng cho nút ESP32-S3 (GPIO relay + IR/RF)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._commands: list[dict[str, Any]] = []
        self._seq = 0
        self._last_seen = 0.0
        self._last_node = ""
        self._last_signal: dict[str, Any] | None = None

    def mark_seen(self, node_id: str = "") -> None:
        with self._lock:
            self._last_seen = time.monotonic()
            if node_id:
                self._last_node = node_id

    def queue_command(self, protocol: str, code: str, bits: int = 32, label: str = "") -> dict[str, Any]:
        with self._lock:
            self._seq += 1
            cmd = {
                "seq": self._seq,
                "protocol": protocol,
                "code": code,
                "bits": bits,
                "label": label,
                "ts": utc_now_iso(),
            }
            if len(self._commands) >= HARDWARE_MAX_QUEUE:
                self._commands.pop(0)
            self._commands.append(cmd)
            return cmd

    def pop_commands(self, node_id: str = "") -> list[dict[str, Any]]:
        with self._lock:
            self._last_seen = time.monotonic()
            if node_id:
                self._last_node = node_id
            cmds = list(self._commands)
            self._commands.clear()
            return cmds

    def record_signal(self, protocol: str, code: str, bits: int = 32, node_id: str = "") -> dict[str, Any]:
        sig = {
            "protocol": protocol,
            "code": code,
            "bits": bits,
            "node_id": node_id or "esp32_s3",
            "ts": utc_now_iso(),
        }
        with self._lock:
            self._last_seen = time.monotonic()
            if node_id:
                self._last_node = node_id
            self._last_signal = sig
        return sig

    def status(self) -> dict[str, Any]:
        with self._lock:
            now = time.monotonic()
            age = round(now - self._last_seen, 1) if self._last_seen > 0 else None
            online = age is not None and age <= HARDWARE_NODE_ONLINE_SECONDS
            return {
                "online": online,
                "node_id": self._last_node or "esp32_s3",
                "age_seconds": age,
                "pending_commands": len(self._commands),
                "last_signal": dict(self._last_signal) if self._last_signal else None,
            }


HARDWARE_HUB = HardwareHub()


def hash_password(password: str, salt_hex: str, iterations: int = PBKDF2_ITERATIONS) -> str:
    salt = bytes.fromhex(salt_hex)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return dk.hex()


def verify_password(password: str, cfg: dict[str, Any]) -> bool:
    try:
        salt_hex = str(cfg["password_salt"])
        expected_hex = str(cfg["password_hash"])
        iterations = int(cfg.get("password_iterations", PBKDF2_ITERATIONS))
    except (KeyError, ValueError, TypeError):
        return False
    actual_hex = hash_password(password, salt_hex, iterations)
    return hmac.compare_digest(actual_hex, expected_hex)


def write_secret_file(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(f".{path.name}.tmp.{os.getpid()}.{secrets.token_hex(4)}")
    fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(str(tmp_path), 0o600)
        os.replace(str(tmp_path), str(path))
        os.chmod(str(path), 0o600)
    except Exception:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def generate_password(length: int = 16) -> str:
    return "".join(secrets.choice(PASSWORD_ALPHABET) for _ in range(length))


def load_or_create_config() -> dict[str, Any]:
    BASE_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(str(DATA_DIR), 0o700)
    except OSError:
        pass

    if CONFIG_PATH.exists():
        try:
            os.chmod(str(CONFIG_PATH), 0o600)
        except OSError:
            pass
        with CONFIG_PATH.open("r", encoding="utf-8") as f:
            cfg = json.load(f)
        for key in ("password_salt", "password_hash", "session_secret", "api_key"):
            if not cfg.get(key):
                raise RuntimeError(f"config.json thiếu trường bắt buộc: {key}")
        cfg.setdefault("password_iterations", PBKDF2_ITERATIONS)
        cfg.setdefault("session_days", SESSION_DAYS)
        cfg.setdefault("cookie_secure", False)
        cfg.setdefault("bind_host", DEFAULT_BIND_HOST)
        cfg.setdefault("bind_port", DEFAULT_BIND_PORT)
        return cfg

    password = generate_password(16)
    salt_hex = secrets.token_hex(16)
    pw_hash = hash_password(password, salt_hex, PBKDF2_ITERATIONS)
    session_secret = secrets.token_hex(32)
    api_key = secrets.token_hex(32)

    cfg = {
        "password_salt": salt_hex,
        "password_hash": pw_hash,
        "password_iterations": PBKDF2_ITERATIONS,
        "session_secret": session_secret,
        "api_key": api_key,
        "session_days": SESSION_DAYS,
        "cookie_secure": False,
        "bind_host": DEFAULT_BIND_HOST,
        "bind_port": DEFAULT_BIND_PORT,
        "created_at": utc_now_iso(),
    }

    write_secret_file(CONFIG_PATH, json.dumps(cfg, indent=2, ensure_ascii=False) + "\n")

    creds_text = (
        "==============================================\n"
        "  THÔNG TIN ĐĂNG NHẬP - QUẢN GIA NHÀ\n"
        "==============================================\n"
        f"Thời gian tạo : {cfg['created_at']}\n"
        f"Mật khẩu Web  : {password}\n"
        f"API Key Ingest: {api_key}\n"
        "\n"
        "Ghi chú bảo mật:\n"
        "- File này chỉ để bạn đọc thông tin lần đầu (chmod 600).\n"
        "- Mật khẩu trong config.json đã được băm PBKDF2-HMAC-SHA256.\n"
        "- Phiên Tuya (nếu kết nối) lưu riêng tại tuya_session.json (chmod 600).\n"
        "- Để đổi mật khẩu sau này: sudo /opt/quangia/venv/bin/python /opt/quangia/server.py --set-password\n"
        "  sau đó chạy: sudo systemctl restart quangia\n"
    )
    write_secret_file(CREDENTIALS_PATH, creds_text)
    log(f"Lần chạy đầu: đã tạo {CONFIG_PATH} và {CREDENTIALS_PATH} (chmod 600).")
    return cfg


def cli_set_password() -> int:
    cfg = load_or_create_config()
    try:
        pw1 = getpass.getpass("Nhập mật khẩu mới (tối thiểu 8 ký tự): ")
        pw2 = getpass.getpass("Nhập lại mật khẩu mới: ")
    except (EOFError, KeyboardInterrupt):
        print("\nĐã hủy.")
        return 1

    if pw1 != pw2:
        print("Lỗi: hai lần nhập mật khẩu không khớp.", file=sys.stderr)
        return 1
    if len(pw1) < 8:
        print("Lỗi: mật khẩu phải có ít nhất 8 ký tự.", file=sys.stderr)
        return 1

    salt_hex = secrets.token_hex(16)
    cfg["password_salt"] = salt_hex
    cfg["password_hash"] = hash_password(pw1, salt_hex, PBKDF2_ITERATIONS)
    cfg["password_iterations"] = PBKDF2_ITERATIONS
    cfg["session_secret"] = secrets.token_hex(32)
    cfg["password_updated_at"] = utc_now_iso()

    write_secret_file(CONFIG_PATH, json.dumps(cfg, indent=2, ensure_ascii=False) + "\n")

    creds_note = (
        "==============================================\n"
        "  QUẢN GIA NHÀ - THÔNG TIN BẢO MẬT\n"
        "==============================================\n"
        f"Mật khẩu Web  : (đã đổi lúc {cfg['password_updated_at']}, không lưu plaintext)\n"
        f"API Key Ingest: {cfg['api_key']}\n"
    )
    write_secret_file(CREDENTIALS_PATH, creds_note)
    print("Đã cập nhật mật khẩu và vô hiệu hóa các phiên đăng nhập cũ.")
    print("Chạy lệnh sau để áp dụng: sudo systemctl restart quangia")
    return 0


def open_db() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    """Khởi tạo và tự nâng cấp schema SQLite (WAL), bảng devices/events/hidden_tuya_devices."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with DB_WRITE_LOCK:
        conn = open_db()
        try:
            conn.execute("PRAGMA journal_mode = WAL;")
            conn.execute("PRAGMA synchronous = NORMAL;")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS devices (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    room TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    state TEXT NOT NULL CHECK(state IN ('on', 'off')),
                    updated TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT 'local',
                    tuya_id TEXT NOT NULL DEFAULT '',
                    switch_code TEXT NOT NULL DEFAULT '',
                    online INTEGER NOT NULL DEFAULT 1,
                    category TEXT NOT NULL DEFAULT '',
                    custom_name INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS hidden_tuya_devices (
                    tuya_id TEXT PRIMARY KEY,
                    deleted_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    type TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT '',
                    title TEXT NOT NULL,
                    detail TEXT NOT NULL DEFAULT '',
                    person TEXT NOT NULL DEFAULT '',
                    snapshot TEXT NOT NULL DEFAULT ''
                );

                CREATE INDEX IF NOT EXISTS idx_events_id_desc ON events(id DESC);

                CREATE TABLE IF NOT EXISTS cameras (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    room TEXT NOT NULL DEFAULT 'Sân vườn',
                    brand TEXT NOT NULL DEFAULT 'Khác',
                    created_at TEXT NOT NULL
                );
                """
            )

            # Tự migration cho DB cũ từ Bước 1 (chưa có cột Tuya)
            existing_cols = {
                row["name"] for row in conn.execute("PRAGMA table_info(devices)").fetchall()
            }
            migrations = [
                ("source", "TEXT NOT NULL DEFAULT 'local'"),
                ("tuya_id", "TEXT NOT NULL DEFAULT ''"),
                ("switch_code", "TEXT NOT NULL DEFAULT ''"),
                ("online", "INTEGER NOT NULL DEFAULT 1"),
                ("category", "TEXT NOT NULL DEFAULT ''"),
                ("custom_name", "INTEGER NOT NULL DEFAULT 0"),
            ]
            for col_name, col_def in migrations:
                if col_name not in existing_cols:
                    conn.execute(f"ALTER TABLE devices ADD COLUMN {col_name} {col_def}")

            # Chỉ seed các thiết bị mẫu khi bảng devices hoàn toàn trống (lần đầu tiên)
            device_count = conn.execute("SELECT COUNT(*) FROM devices").fetchone()[0]
            hidden_count = conn.execute("SELECT COUNT(*) FROM hidden_tuya_devices").fetchone()[0]
            if device_count == 0 and hidden_count == 0:
                now = utc_now_iso()
                seed_devices = [
                    ("den_demo", "Đèn phòng khách", "Phòng khách", "light", "on", now, "local", "", "", 1, "", 0),
                    ("quat_demo", "Quạt đứng", "Phòng khách", "fan", "off", now, "local", "", "", 1, "", 0),
                    ("tv_khach", "Tivi phòng khách", "Phòng khách", "tv", "on", now, "local", "", "", 1, "", 0),
                    ("den_bep", "Đèn bếp", "Nhà bếp", "light", "off", now, "local", "", "", 1, "", 0),
                    ("noi_com", "Nồi cơm điện", "Nhà bếp", "rice_cooker", "off", now, "local", "", "", 1, "", 0),
                    ("binh_nong_lanh", "Bình nóng lạnh", "Phòng tắm", "heater", "off", now, "local", "", "", 1, "", 0),
                    ("may_giat", "Máy giặt cửa trước", "Phòng tắm", "washer", "off", now, "local", "", "", 1, "", 0),
                    ("den_ngu", "Đèn ngủ đầu giường", "Phòng ngủ", "light", "off", now, "local", "", "", 1, "", 0),
                    ("dieu_hoa_ngu", "Điều hòa phòng ngủ", "Phòng ngủ", "ac", "off", now, "local", "", "", 1, "", 0),
                    ("den_san_vuon", "Đèn trụ sân vườn", "Sân vườn", "lamp_garden", "on", now, "local", "", "", 1, "", 0),
                    ("tuoi_san_vuon", "Vòi tưới tự động", "Sân vườn", "sprinkler", "off", now, "local", "", "", 1, "", 0),
                ]
                conn.executemany(
                    """
                    INSERT OR IGNORE INTO devices
                    (id, name, room, kind, state, updated, source, tuya_id, switch_code, online, category, custom_name)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    seed_devices,
                )

            camera_count = conn.execute("SELECT COUNT(*) FROM cameras").fetchone()[0]
            if camera_count == 0:
                conn.execute(
                    "INSERT OR IGNORE INTO cameras (id, name, room, brand, created_at) VALUES (?, ?, ?, ?, ?)",
                    (DEFAULT_CAMERA_ID, "Camera Yoosee cổng", "Sân vườn", "Yoosee", utc_now_iso()),
                )
            conn.commit()
        finally:
            conn.close()


def b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_session_token(cfg: dict[str, Any]) -> str:
    now = int(time.time())
    ttl = int(cfg.get("session_days", SESSION_DAYS)) * 24 * 60 * 60
    payload = {"iat": now, "exp": now + ttl, "v": 1}
    payload_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload_b64 = b64url_encode(payload_bytes)
    secret = str(cfg["session_secret"]).encode("utf-8")
    sig = hmac.new(secret, payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{b64url_encode(sig)}"


def verify_session_token(token: str, cfg: dict[str, Any]) -> bool:
    if not token or "." not in token:
        return False
    parts = token.split(".")
    if len(parts) != 2:
        return False
    payload_b64, sig_b64 = parts
    if not payload_b64 or not sig_b64:
        return False
    try:
        secret = str(cfg["session_secret"]).encode("utf-8")
        expected_sig = hmac.new(secret, payload_b64.encode("ascii"), hashlib.sha256).digest()
        provided_sig = b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return False
        payload = json.loads(b64url_decode(payload_b64).decode("utf-8"))
        return int(payload.get("exp", 0)) > int(time.time())
    except Exception:
        return False


def build_session_cookie_header(token: str, cfg: dict[str, Any]) -> str:
    ttl = int(cfg.get("session_days", SESSION_DAYS)) * 24 * 60 * 60
    parts = [
        f"{COOKIE_NAME}={token}",
        f"Path={COOKIE_PATH}",
        f"Max-Age={ttl}",
        "HttpOnly",
        "SameSite=Lax",
    ]
    if cfg.get("cookie_secure", False):
        parts.append("Secure")
    return "; ".join(parts)


def build_clear_cookie_header(cfg: dict[str, Any]) -> str:
    parts = [
        f"{COOKIE_NAME}=",
        f"Path={COOKIE_PATH}",
        "Max-Age=0",
        "HttpOnly",
        "SameSite=Lax",
    ]
    if cfg.get("cookie_secure", False):
        parts.append("Secure")
    return "; ".join(parts)


def check_login_rate_limit(client_ip: str) -> tuple[bool, int]:
    now = time.monotonic()
    cutoff = now - LOGIN_WINDOW_SECONDS
    with LOGIN_LOCK:
        if len(LOGIN_FAILURES) > 512:
            stale = [ip for ip, ts_list in LOGIN_FAILURES.items() if not ts_list or ts_list[-1] < cutoff]
            for ip in stale:
                LOGIN_FAILURES.pop(ip, None)

        attempts = [t for t in LOGIN_FAILURES.get(client_ip, []) if t >= cutoff]
        if attempts:
            LOGIN_FAILURES[client_ip] = attempts
        else:
            LOGIN_FAILURES.pop(client_ip, None)

        if len(attempts) >= LOGIN_MAX_FAILURES:
            retry_after = max(1, int(LOGIN_WINDOW_SECONDS - (now - attempts[0])))
            return False, retry_after
        return True, 0


def record_login_failure(client_ip: str) -> None:
    now = time.monotonic()
    cutoff = now - LOGIN_WINDOW_SECONDS
    with LOGIN_LOCK:
        attempts = [t for t in LOGIN_FAILURES.get(client_ip, []) if t >= cutoff]
        attempts.append(now)
        LOGIN_FAILURES[client_ip] = attempts


def clear_login_failures(client_ip: str) -> None:
    with LOGIN_LOCK:
        LOGIN_FAILURES.pop(client_ip, None)


def clean_text(value: Any, max_len: int, default: str = "") -> str:
    if value is None:
        return default
    if not isinstance(value, (str, int, float, bool)):
        return default
    text = str(value).strip()
    return text[:max_len] if len(text) > max_len else text


def row_to_device(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "room": row["room"],
        "kind": row["kind"],
        "state": row["state"],
        "updated": row["updated"],
        "source": row["source"],
        "tuya_id": row["tuya_id"],
        "switch_code": row["switch_code"],
        "online": bool(row["online"]),
        "category": row["category"],
        "custom_name": bool(row["custom_name"]),
    }


def row_to_event(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "ts": row["ts"],
        "type": row["type"],
        "source": row["source"],
        "title": row["title"],
        "detail": row["detail"],
        "person": row["person"],
        "snapshot": row["snapshot"],
    }


def fetch_devices(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT id, name, room, kind, state, updated, source, tuya_id, switch_code, online, category, custom_name
        FROM devices
        ORDER BY room ASC, source DESC, name ASC, id ASC
        """
    ).fetchall()
    return [row_to_device(r) for r in rows]


def fetch_recent_events(conn: sqlite3.Connection, limit: int = MAX_EVENTS_RETURNED) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT id, ts, type, source, title, detail, person, snapshot
        FROM events
        ORDER BY id DESC
        LIMIT ?
        """,
        (limit,),
    ).fetchall()
    return [row_to_event(r) for r in rows]


def fetch_hidden_tuya_count(conn: sqlite3.Connection) -> int:
    return int(conn.execute("SELECT COUNT(*) FROM hidden_tuya_devices").fetchone()[0])


def fetch_cameras(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT id, name, room, brand, created_at FROM cameras ORDER BY room ASC, name ASC, id ASC"
    ).fetchall()
    result: list[dict[str, Any]] = []
    for r in rows:
        cam_id = r["id"]
        st = LIVE_CAMERA.status(cam_id)
        result.append(
            {
                "id": cam_id,
                "name": r["name"],
                "room": r["room"],
                "brand": r["brand"],
                "created_at": r["created_at"],
                "online": st["online"],
                "has_frame": st["has_frame"],
                "age_seconds": st["age_seconds"],
                "last_frame_ts": st["last_frame_ts"],
                "viewers": st["viewers"],
            }
        )
    return result


def slugify_camera_id(name: str) -> str:
    raw = re.sub(r"[^a-zA-Z0-9]+", "_", name.lower()).strip("_")[:24]
    suffix = secrets.token_hex(3)
    return f"cam_{raw}_{suffix}" if raw else f"cam_{suffix}"


def build_full_state() -> dict[str, Any]:
    conn = open_db()
    try:
        devices = fetch_devices(conn)
        events = fetch_recent_events(conn, MAX_EVENTS_RETURNED)
        cameras = fetch_cameras(conn)
        hidden_count = fetch_hidden_tuya_count(conn)
    finally:
        conn.close()
    tuya_status = TUYA.get_status() if TUYA is not None else {"sdk_installed": False, "connected": False}
    tuya_status["hidden_count"] = hidden_count
    return {
        "devices": devices,
        "events": events,
        "cameras": cameras,
        "tuya": tuya_status,
        "ts": utc_now_iso(),
    }


def broadcast_state(reason: str) -> None:
    try:
        state = build_full_state()
        state["reason"] = reason
        SSE_HUB.broadcast("state", state)
    except Exception as exc:
        log(f"Lỗi broadcast SSE: {exc}")


def insert_event_record(
    conn: sqlite3.Connection,
    *,
    event_type: str,
    source: str,
    title: str,
    detail: str,
    person: str = "",
    snapshot: str = "",
) -> dict[str, Any]:
    ts = utc_now_iso()
    cur = conn.execute(
        """
        INSERT INTO events (ts, type, source, title, detail, person, snapshot)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (ts, event_type, source, title, detail, person, snapshot),
    )
    return {
        "id": cur.lastrowid,
        "ts": ts,
        "type": event_type,
        "source": source,
        "title": title,
        "detail": detail,
        "person": person,
        "snapshot": snapshot,
    }


def save_snapshot_bytes(img_bytes: bytes) -> tuple[str | None, str | None]:
    if not img_bytes or len(img_bytes) > MAX_SNAPSHOT_BYTES:
        return None, "Dung lượng ảnh chụp không hợp lệ (tối đa 2 MB)."
    if not (img_bytes.startswith(b"\xff\xd8\xff") and img_bytes.endswith(b"\xff\xd9")):
        return None, "Chỉ chấp nhận ảnh định dạng JPEG hợp lệ."

    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d_%H%M%S")
    filename = f"cam_{stamp}_{secrets.token_hex(6)}.jpg"
    with SNAPSHOT_LOCK:
        snap_dir = (DATA_DIR / "snapshots").resolve()
        snap_dir.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(snap_dir, 0o700)
        except OSError:
            pass
        target = (snap_dir / filename).resolve()
        if not str(target).startswith(str(snap_dir) + os.sep):
            return None, "Đường dẫn ảnh không hợp lệ."
        target.write_bytes(img_bytes)
        try:
            os.chmod(target, 0o600)
        except OSError:
            pass
        # Tự dọn bớt ảnh cũ để không đầy ổ đĩa VPS
        try:
            files = sorted(
                (p for p in snap_dir.iterdir() if p.is_file() and SNAPSHOT_FILE_RE.match(p.name)),
                key=lambda p: p.stat().st_mtime,
                reverse=True,
            )
            for old in files[MAX_SNAPSHOT_FILES:]:
                old.unlink(missing_ok=True)
        except OSError:
            pass
    return f"api/snapshots/{filename}", None


def save_snapshot_b64(b64_data: str) -> tuple[str | None, str | None]:
    raw_b64 = b64_data.strip()
    # Cho phép tiền tố data URL chuẩn nhưng vẫn kiểm tra chữ ký JPEG nhị phân bên dưới
    if raw_b64.startswith("data:"):
        comma = raw_b64.find(",")
        if comma == -1:
            return None, "Ảnh snapshot_b64 không hợp lệ."
        raw_b64 = raw_b64[comma + 1 :].strip()
    if len(raw_b64) > (MAX_SNAPSHOT_BYTES * 4) // 3 + 16:
        return None, "Ảnh chụp quá lớn (tối đa 2 MB)."
    try:
        img_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception:
        return None, "Dữ liệu base64 của ảnh chụp không hợp lệ."
    return save_snapshot_bytes(img_bytes)


def validate_event_payload(body: dict[str, Any], default_source: str) -> tuple[dict[str, str] | None, str | None]:
    event_type = clean_text(body.get("type"), TEXT_SHORT_MAX_LEN, "info") or "info"
    title = clean_text(body.get("title"), TEXT_SHORT_MAX_LEN, "")
    if not title:
        return None, "Trường 'title' là bắt buộc."
    source = clean_text(body.get("source"), TEXT_SHORT_MAX_LEN, default_source)
    detail = clean_text(body.get("detail"), TEXT_DETAIL_MAX_LEN, "")
    person = clean_text(body.get("person"), TEXT_SHORT_MAX_LEN, "")
    raw_snapshot = clean_text(body.get("snapshot"), SNAPSHOT_MAX_LEN, "")
    snapshot = raw_snapshot if (raw_snapshot and SNAPSHOT_REL_RE.match(raw_snapshot)) else ""
    return (
        {
            "type": event_type,
            "source": source,
            "title": title,
            "detail": detail,
            "person": person,
            "snapshot": snapshot,
        },
        None,
    )


# ===== Callbacks cho TuyaBridge =====
def on_tuya_sync_device(info: dict[str, Any]) -> None:
    tuya_id = str(info["tuya_id"])
    with DB_WRITE_LOCK:
        conn = open_db()
        try:
            # Bỏ qua nếu người dùng đã xóa/ẩn thiết bị Tuya này trên web app
            hidden = conn.execute(
                "SELECT 1 FROM hidden_tuya_devices WHERE tuya_id = ?", (tuya_id,)
            ).fetchone()
            if hidden is not None:
                return

            existing = conn.execute(
                "SELECT id, name, room, kind, state, custom_name FROM devices WHERE id = ?",
                (info["id"],),
            ).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO devices
                    (id, name, room, kind, state, updated, source, tuya_id, switch_code, online, category, custom_name)
                    VALUES (?, ?, ?, ?, ?, ?, 'tuya', ?, ?, ?, ?, 0)
                    """,
                    (
                        info["id"],
                        info["name"],
                        info["room"],
                        info["kind"],
                        info["state"],
                        info["updated"],
                        tuya_id,
                        info["switch_code"],
                        info["online"],
                        info["category"],
                    ),
                )
            else:
                # Giữ nguyên tên/phòng/icon tùy chỉnh nếu người dùng đã chỉnh trên web app
                next_name = existing["name"] if existing["custom_name"] else info["name"]
                next_room = existing["room"] if existing["custom_name"] else info["room"]
                next_kind = existing["kind"] if existing["custom_name"] else info["kind"]
                conn.execute(
                    """
                    UPDATE devices
                    SET name = ?, room = ?, kind = ?, state = ?, updated = ?,
                        switch_code = ?, online = ?, category = ?
                    WHERE id = ?
                    """,
                    (
                        next_name,
                        next_room,
                        next_kind,
                        info["state"],
                        info["updated"],
                        info["switch_code"],
                        info["online"],
                        info["category"],
                        info["id"],
                    ),
                )
                if existing["state"] != info["state"]:
                    action = "Bật" if info["state"] == "on" else "Tắt"
                    insert_event_record(
                        conn,
                        event_type="device",
                        source="tuya-mqtt",
                        title=f"{action} {next_name}",
                        detail=f"{next_room} · đồng bộ realtime ({existing['state']} -> {info['state']})",
                    )
            conn.commit()
        finally:
            conn.close()


def on_tuya_remove_device(tuya_id: str) -> None:
    with DB_WRITE_LOCK:
        conn = open_db()
        try:
            conn.execute("DELETE FROM devices WHERE tuya_id = ? AND source = 'tuya'", (tuya_id,))
            conn.commit()
        finally:
            conn.close()


def on_tuya_event(event_type: str, source: str, title: str, detail: str) -> None:
    with DB_WRITE_LOCK:
        conn = open_db()
        try:
            insert_event_record(conn, event_type=event_type, source=source, title=title, detail=detail)
            conn.commit()
        finally:
            conn.close()


class QuanGiaHandler(BaseHTTPRequestHandler):
    server_version = "QuanGia/2.0"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        msg = format % args if args else format
        log(f"{self.get_client_ip()} - {msg}")

    def get_client_ip(self) -> str:
        peer_ip = self.client_address[0] if self.client_address else "unknown"
        forwarded_real = self.headers.get("X-Real-IP", "").strip()
        if forwarded_real and peer_ip in ("127.0.0.1", "::1", str(CONFIG.get("bind_host", ""))):
            return forwarded_real[:64]
        return peer_ip

    def normalize_path(self) -> str:
        parsed = urlparse(self.path)
        path = parsed.path or "/"
        if path == "/home":
            return "/"
        if path.startswith("/home/"):
            path = path[len("/home"):]
        if len(path) > 1 and path.endswith("/"):
            path = path.rstrip("/")
        return path

    def get_session_cookie(self) -> str:
        raw_cookie = self.headers.get("Cookie", "")
        if not raw_cookie:
            return ""
        jar = http.cookies.SimpleCookie()
        try:
            jar.load(raw_cookie)
        except http.cookies.CookieError:
            return ""
        morsel = jar.get(COOKIE_NAME)
        return morsel.value if morsel else ""

    def is_authenticated(self) -> bool:
        return verify_session_token(self.get_session_cookie(), CONFIG)

    def check_same_origin_csrf(self) -> bool:
        origin = self.headers.get("Origin", "").strip()
        if not origin:
            return True
        parsed_origin = urlparse(origin)
        if parsed_origin.scheme not in ("http", "https") or not parsed_origin.netloc:
            return False
        origin_host = parsed_origin.netloc.lower()
        fwd_host = self.headers.get("X-Forwarded-Host", "").split(",")[0].strip().lower()
        host = self.headers.get("Host", "").strip().lower()
        allowed_hosts = {h for h in (fwd_host, host) if h}
        return origin_host in allowed_hosts

    def send_security_headers(self, is_api: bool) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        if is_api:
            self.send_header("Cache-Control", "no-store")
        else:
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self' 'unsafe-inline'; "
                "style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                "connect-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
            )
            self.send_header("Cache-Control", "no-cache")

    def _drain_small_body(self) -> None:
        if getattr(self, "_body_consumed", False):
            return
        raw_len = self.headers.get("Content-Length", "").strip()
        if not raw_len:
            return
        try:
            content_length = int(raw_len)
        except ValueError:
            return
        if 0 < content_length <= MAX_BODY_BYTES:
            try:
                self.rfile.read(content_length)
                self._body_consumed = True
            except OSError:
                pass

    def send_json(
        self,
        status: int,
        payload: dict[str, Any],
        extra_headers: list[tuple[str, str]] | None = None,
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        if self.command == "POST":
            self._drain_small_body()
        if int(status) >= 400:
            self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if int(status) >= 400:
            self.send_header("Connection", "close")
        self.send_security_headers(is_api=True)
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def send_html_file(self, path: Path) -> None:
        try:
            resolved = path.resolve()
            if not str(resolved).startswith(str(WEB_DIR.resolve()) + os.sep):
                self.send_json(HTTPStatus.FORBIDDEN, {"error": "Không có quyền truy cập."})
                return
            data = resolved.read_bytes()
        except FileNotFoundError:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy giao diện web."})
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_security_headers(is_api=False)
        self.end_headers()
        self.wfile.write(data)

    def read_json_body(self, max_bytes: int = MAX_BODY_BYTES) -> tuple[dict[str, Any] | None, str | None, int]:
        raw_len = self.headers.get("Content-Length", "").strip()
        if not raw_len:
            return {}, None, HTTPStatus.OK
        try:
            content_length = int(raw_len)
        except ValueError:
            return None, "Header Content-Length không hợp lệ.", HTTPStatus.BAD_REQUEST
        if content_length < 0:
            return None, "Content-Length không hợp lệ.", HTTPStatus.BAD_REQUEST
        if content_length > max_bytes:
            limit_label = f"{max_bytes // (1024 * 1024)} MB" if max_bytes >= 1024 * 1024 else f"{max_bytes // 1024} KB"
            return None, f"Dữ liệu gửi lên quá lớn (tối đa {limit_label}).", HTTPStatus.REQUEST_ENTITY_TOO_LARGE
        raw_body = self.rfile.read(content_length) if content_length > 0 else b"{}"
        self._body_consumed = True
        try:
            parsed = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, "Body không phải JSON hợp lệ.", HTTPStatus.BAD_REQUEST
        if not isinstance(parsed, dict):
            return None, "JSON body phải là một object.", HTTPStatus.BAD_REQUEST
        return parsed, None, HTTPStatus.OK

    def require_auth(self) -> bool:
        if not self.is_authenticated():
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Chưa đăng nhập."})
            return False
        return True

    def send_room_image(self, filename: str) -> None:
        if filename not in ALLOWED_ROOM_IMAGES:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy hình nền khu vực."})
            return
        rooms_dir = (WEB_DIR / "rooms").resolve()
        target = (rooms_dir / filename).resolve()
        if not str(target).startswith(str(rooms_dir) + os.sep):
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Không có quyền truy cập."})
            return
        try:
            data = target.read_bytes()
        except FileNotFoundError:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Chưa chép file ảnh khu vực lên VPS."})
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "image/jpeg")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "public, max-age=86400")
        self.end_headers()
        self.wfile.write(data)

    def send_snapshot_image(self, filename: str) -> None:
        if not SNAPSHOT_FILE_RE.match(filename):
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy ảnh chụp camera."})
            return
        snap_dir = (DATA_DIR / "snapshots").resolve()
        target = (snap_dir / filename).resolve()
        if not str(target).startswith(str(snap_dir) + os.sep):
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Không có quyền truy cập."})
            return
        try:
            data = target.read_bytes()
        except FileNotFoundError:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Ảnh chụp không còn tồn tại."})
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "image/jpeg")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "private, max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        path = self.normalize_path()

        if path in ("/", "/index.html"):
            self.send_html_file(INDEX_PATH)
            return

        if path.startswith("/rooms/"):
            self.send_room_image(path[len("/rooms/"):])
            return

        if path == "/favicon.ico":
            self.send_response(HTTPStatus.NO_CONTENT)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        if path == "/api/health":
            self.send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/me":
            self.send_json(HTTPStatus.OK, {"authenticated": self.is_authenticated()})
            return

        if path == "/api/devices":
            if not self.require_auth():
                return
            conn = open_db()
            try:
                devices = fetch_devices(conn)
            finally:
                conn.close()
            self.send_json(HTTPStatus.OK, {"devices": devices})
            return

        if path == "/api/state":
            if not self.require_auth():
                return
            self.send_json(HTTPStatus.OK, build_full_state())
            return

        if path == "/api/tuya/status":
            if not self.require_auth():
                return
            status = TUYA.get_status() if TUYA is not None else {"sdk_installed": False, "connected": False}
            conn = open_db()
            try:
                status["hidden_count"] = fetch_hidden_tuya_count(conn)
            finally:
                conn.close()
            self.send_json(HTTPStatus.OK, {"ok": True, "tuya": status})
            return

        if path == "/api/stream":
            if not self.require_auth():
                return
            self.handle_sse_stream()
            return

        if path.startswith("/api/snapshots/"):
            if not self.require_auth():
                return
            self.send_snapshot_image(path[len("/api/snapshots/"):])
            return

        if path == "/api/cameras":
            if not self.require_auth():
                return
            conn = open_db()
            try:
                cameras = fetch_cameras(conn)
            finally:
                conn.close()
            self.send_json(HTTPStatus.OK, {"ok": True, "cameras": cameras})
            return

        if path == "/api/camera/status":
            if not self.require_auth():
                return
            cam_id = self.get_query_camera_id()
            st = LIVE_CAMERA.status(cam_id)
            conn = open_db()
            try:
                row = conn.execute("SELECT name, room, brand FROM cameras WHERE id = ?", (cam_id,)).fetchone()
            finally:
                conn.close()
            if row is not None:
                st["camera_name"] = row["name"]
                st["room"] = row["room"]
                st["brand"] = row["brand"]
            elif not st["camera_name"]:
                st["camera_name"] = cam_id
            self.send_json(HTTPStatus.OK, {"ok": True, "camera": st})
            return

        if path == "/api/camera/snapshot":
            if not self.require_auth():
                return
            cam_id = self.get_query_camera_id()
            frame, _cam_name, _last_iso = LIVE_CAMERA.get_latest(cam_id)
            if not frame:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": "Chưa có khung hình từ camera."})
                return
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(frame)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(frame)
            return

        if path == "/api/camera/live":
            if not self.require_auth():
                return
            cam_id = self.get_query_camera_id()
            self.handle_camera_live(cam_id)
            return

        if path == "/api/assistant/status":
            if not self.require_api_key():
                return
            conn = open_db()
            try:
                devices = fetch_devices(conn)
                cameras = fetch_cameras(conn)
                events = fetch_recent_events(conn, 10)
            finally:
                conn.close()
            self.send_json(HTTPStatus.OK, {"ok": True, "devices": devices, "cameras": cameras, "events": events})
            return

        if path == "/api/hardware/state":
            if not self.require_api_key():
                return
            query = parse_qs(urlparse(self.path).query)
            node_id = clean_text((query.get("node") or ["esp32_s3"])[0], 48, "esp32_s3")
            conn = open_db()
            try:
                all_devs = fetch_devices(conn)
            finally:
                conn.close()
            local_devs = [
                {"id": d["id"], "name": d["name"], "room": d["room"], "state": d["state"]}
                for d in all_devs
                if d.get("source") != "tuya"
            ]
            cmds = HARDWARE_HUB.pop_commands(node_id)
            self.send_json(HTTPStatus.OK, {"ok": True, "devices": local_devs, "commands": cmds})
            return

        if path == "/api/hardware/status":
            api_key_hdr = self.headers.get("X-Api-Key", "")
            expected_key = CONFIG.get("api_key", "")
            has_key = bool(api_key_hdr and expected_key and hmac.compare_digest(api_key_hdr, expected_key))
            if not has_key and not self.require_auth():
                return
            self.send_json(HTTPStatus.OK, {"ok": True, "hardware": HARDWARE_HUB.status()})
            return

        if path.startswith("/api/"):
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy API."})
            return

        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy trang."})

    def handle_sse_stream(self) -> None:
        """Luồng Server-Sent Events đẩy trạng thái mới ngay khi Tuya MQTT hoặc người dùng thay đổi."""
        self.close_connection = True
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

        q = SSE_HUB.subscribe()
        try:
            # Gửi snapshot khởi tạo ngay khi kết nối
            init_payload = json.dumps(build_full_state(), ensure_ascii=False)
            self.wfile.write(f"event: state\ndata: {init_payload}\n\n".encode("utf-8"))
            self.wfile.flush()

            while True:
                if not self.is_authenticated():
                    break
                try:
                    msg = q.get(timeout=SSE_HEARTBEAT_SECONDS)
                except queue.Empty:
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
                    continue
                if msg is None:
                    break
                self.wfile.write(msg.encode("utf-8"))
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, TimeoutError, OSError):
            pass
        finally:
            SSE_HUB.unsubscribe(q)

    def require_api_key(self) -> bool:
        provided_key = self.headers.get("X-Api-Key", "").strip()
        expected_key = str(CONFIG.get("api_key", ""))
        if not provided_key or not expected_key or not hmac.compare_digest(provided_key, expected_key):
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "API key không hợp lệ."})
            return False
        return True

    def get_query_camera_id(self) -> str:
        qs = parse_qs(urlparse(self.path).query)
        raw_id = (qs.get("id", [DEFAULT_CAMERA_ID])[0] or DEFAULT_CAMERA_ID).strip()
        return raw_id if CAMERA_ID_RE.match(raw_id) else DEFAULT_CAMERA_ID

    def handle_camera_live(self, cam_id: str = DEFAULT_CAMERA_ID) -> None:
        """Luồng MJPEG thời gian thực đọc từ RAM theo từng camera (không lưu đĩa, yêu cầu đăng nhập)."""
        boundary = b"qgframe"
        self.close_connection = True
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=qgframe")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

        LIVE_CAMERA.enter_viewer(cam_id)
        last_seq = 0
        try:
            while True:
                if not self.is_authenticated():
                    break
                seq, frame = LIVE_CAMERA.wait_next(cam_id, last_seq, timeout=10.0)
                if not frame:
                    continue
                if seq == last_seq:
                    continue
                last_seq = seq
                header = (
                    b"--" + boundary + b"\r\n"
                    b"Content-Type: image/jpeg\r\n"
                    + f"Content-Length: {len(frame)}\r\n\r\n".encode("ascii")
                )
                self.wfile.write(header)
                self.wfile.write(frame)
                self.wfile.write(b"\r\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, TimeoutError, OSError):
            pass
        finally:
            LIVE_CAMERA.leave_viewer(cam_id)

    def handle_camera_frame_upload(self) -> None:
        if not self.require_api_key():
            return

        raw_len = self.headers.get("Content-Length", "").strip()
        try:
            content_length = int(raw_len)
        except ValueError:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Content-Length không hợp lệ."})
            return
        if content_length <= 0 or content_length > MAX_LIVE_FRAME_BYTES:
            self.send_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "Khung hình không hợp lệ (tối đa 768 KB)."})
            return

        frame = self.rfile.read(content_length)
        self._body_consumed = True
        if not (frame.startswith(b"\xff\xd8\xff") and frame.endswith(b"\xff\xd9")):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Chỉ chấp nhận khung hình JPEG."})
            return

        raw_cam_id = self.headers.get("X-Camera-Id", DEFAULT_CAMERA_ID).strip()
        cam_id = raw_cam_id if CAMERA_ID_RE.match(raw_cam_id) else DEFAULT_CAMERA_ID
        cam_name = clean_text(unquote(self.headers.get("X-Camera-Name", "")), 80, "")
        viewers = LIVE_CAMERA.update(cam_id, frame, cam_name)
        self.send_json(HTTPStatus.OK, {"ok": True, "camera_id": cam_id, "viewers": viewers})

    def handle_camera_capture(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return
        raw_id = clean_text(body.get("id"), 48, DEFAULT_CAMERA_ID) or DEFAULT_CAMERA_ID
        cam_id = raw_id if CAMERA_ID_RE.match(raw_id) else DEFAULT_CAMERA_ID

        frame, live_name, _last_iso = LIVE_CAMERA.get_latest(cam_id)
        if not frame:
            self.send_json(HTTPStatus.CONFLICT, {"error": "Chưa có hình trực tiếp từ camera này để chụp."})
            return
        snap_rel, snap_err = save_snapshot_bytes(frame)
        if snap_err or not snap_rel:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": snap_err or "Không lưu được ảnh chụp."})
            return
        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                row = conn.execute("SELECT name, room FROM cameras WHERE id = ?", (cam_id,)).fetchone()
                cam_name = row["name"] if row is not None else (live_name or cam_id)
                cam_room = row["room"] if row is not None else ""
                detail = f"{cam_room} · Lưu thủ công từ xem trực tiếp" if cam_room else "Lưu thủ công từ màn hình xem trực tiếp"
                event = insert_event_record(
                    conn,
                    event_type="camera",
                    source=cam_name,
                    title=f"Chụp trực tiếp từ {cam_name}",
                    detail=detail,
                    person="Chụp từ web",
                    snapshot=snap_rel,
                )
                conn.commit()
            finally:
                conn.close()
        broadcast_state("camera:capture")
        self.send_json(HTTPStatus.CREATED, {"ok": True, "event": event})

    def handle_cameras_add(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return
        name = clean_text(body.get("name"), 80, "")
        room = clean_text(body.get("room"), 60, "Sân vườn") or "Sân vườn"
        brand = clean_text(body.get("brand"), 32, "Khác") or "Khác"
        if brand not in ALLOWED_CAMERA_BRANDS:
            brand = "Khác"
        if not name:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Tên camera không được để trống."})
            return
        raw_id = clean_text(body.get("id"), 48, "")
        cam_id = raw_id if (raw_id and CAMERA_ID_RE.match(raw_id)) else slugify_camera_id(name)

        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                count = conn.execute("SELECT COUNT(*) FROM cameras").fetchone()[0]
                if count >= MAX_CAMERAS:
                    self.send_json(HTTPStatus.BAD_REQUEST, {"error": f"Đã đạt giới hạn tối đa {MAX_CAMERAS} camera."})
                    return
                if conn.execute("SELECT 1 FROM cameras WHERE id = ?", (cam_id,)).fetchone() is not None:
                    cam_id = slugify_camera_id(name)
                now = utc_now_iso()
                conn.execute(
                    "INSERT INTO cameras (id, name, room, brand, created_at) VALUES (?, ?, ?, ?, ?)",
                    (cam_id, name, room, brand, now),
                )
                insert_event_record(
                    conn,
                    event_type="camera",
                    source="web",
                    title=f"Thêm camera {name}",
                    detail=f"{room} · {brand} · mã {cam_id}",
                )
                conn.commit()
            finally:
                conn.close()
        broadcast_state("camera:add")
        self.send_json(
            HTTPStatus.CREATED,
            {
                "ok": True,
                "camera": {"id": cam_id, "name": name, "room": room, "brand": brand, "online": False, "has_frame": False},
            },
        )

    def handle_cameras_update(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return
        cam_id = clean_text(body.get("id"), 48, "")
        name = clean_text(body.get("name"), 80, "")
        room = clean_text(body.get("room"), 60, "")
        brand = clean_text(body.get("brand"), 32, "")
        if not cam_id or not CAMERA_ID_RE.match(cam_id):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Mã camera không hợp lệ."})
            return
        if not name:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Tên camera không được để trống."})
            return

        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                row = conn.execute("SELECT id, name, room, brand FROM cameras WHERE id = ?", (cam_id,)).fetchone()
                if row is None:
                    self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy camera."})
                    return
                final_room = room or row["room"]
                final_brand = brand if brand in ALLOWED_CAMERA_BRANDS else row["brand"]
                conn.execute(
                    "UPDATE cameras SET name = ?, room = ?, brand = ? WHERE id = ?",
                    (name, final_room, final_brand, cam_id),
                )
                insert_event_record(
                    conn,
                    event_type="camera",
                    source="web",
                    title=f"Cập nhật camera {name}",
                    detail=f"{final_room} · {final_brand}",
                )
                conn.commit()
            finally:
                conn.close()
        broadcast_state("camera:update")
        self.send_json(HTTPStatus.OK, {"ok": True, "camera": {"id": cam_id, "name": name, "room": final_room, "brand": final_brand}})

    def handle_cameras_delete(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return
        cam_id = clean_text(body.get("id"), 48, "")
        if not cam_id or not CAMERA_ID_RE.match(cam_id):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Mã camera không hợp lệ."})
            return

        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                row = conn.execute("SELECT name, room FROM cameras WHERE id = ?", (cam_id,)).fetchone()
                if row is None:
                    self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy camera."})
                    return
                conn.execute("DELETE FROM cameras WHERE id = ?", (cam_id,))
                insert_event_record(
                    conn,
                    event_type="camera",
                    source="web",
                    title=f"Xóa camera {row['name']}",
                    detail=f"{row['room']} · mã {cam_id}",
                )
                conn.commit()
            finally:
                conn.close()
        LIVE_CAMERA.remove(cam_id)
        broadcast_state("camera:delete")
        self.send_json(HTTPStatus.OK, {"ok": True, "deleted_id": cam_id})

    def do_POST(self) -> None:
        self._body_consumed = False
        path = self.normalize_path()

        if path == "/api/login":
            self.handle_login()
            return

        if path == "/api/logout":
            if not self.check_same_origin_csrf():
                self.send_json(HTTPStatus.FORBIDDEN, {"error": "Origin không hợp lệ."})
                return
            cookie = build_clear_cookie_header(CONFIG)
            self.send_json(
                HTTPStatus.OK,
                {"ok": True, "authenticated": False},
                extra_headers=[("Set-Cookie", cookie)],
            )
            return

        if path == "/api/ingest":
            self.handle_ingest()
            return

        if path == "/api/camera/frame":
            self.handle_camera_frame_upload()
            return

        if path == "/api/assistant/devices/set":
            if not self.require_api_key():
                return
            self.handle_devices_set()
            return

        if path == "/api/hardware/report":
            if not self.require_api_key():
                return
            self.handle_hardware_report()
            return

        if path == "/api/hardware/command":
            api_key_hdr = self.headers.get("X-Api-Key", "")
            expected_key = CONFIG.get("api_key", "")
            has_key = bool(api_key_hdr and expected_key and hmac.compare_digest(api_key_hdr, expected_key))
            if not has_key:
                if not self.require_auth():
                    return
                if not self.check_same_origin_csrf():
                    self.send_json(HTTPStatus.FORBIDDEN, {"error": "Origin không hợp lệ."})
                    return
            self.handle_hardware_command()
            return

        # Tất cả API POST còn lại yêu cầu đăng nhập + kiểm tra CSRF Origin
        if path in (
            "/api/devices/add",
            "/api/devices/set",
            "/api/devices/rename",
            "/api/devices/delete",
            "/api/events",
            "/api/cameras/add",
            "/api/cameras/update",
            "/api/cameras/delete",
            "/api/camera/capture",
            "/api/tuya/qr/start",
            "/api/tuya/qr/poll",
            "/api/tuya/sync",
            "/api/tuya/restore-hidden",
            "/api/tuya/disconnect",
        ):
            if not self.require_auth():
                return
            if not self.check_same_origin_csrf():
                self.send_json(HTTPStatus.FORBIDDEN, {"error": "Origin không hợp lệ."})
                return

            if path == "/api/devices/add":
                self.handle_devices_add()
            elif path == "/api/devices/set":
                self.handle_devices_set()
            elif path == "/api/devices/rename":
                self.handle_devices_rename()
            elif path == "/api/devices/delete":
                self.handle_devices_delete()
            elif path == "/api/events":
                self.handle_create_event(default_source="web")
            elif path == "/api/cameras/add":
                self.handle_cameras_add()
            elif path == "/api/cameras/update":
                self.handle_cameras_update()
            elif path == "/api/cameras/delete":
                self.handle_cameras_delete()
            elif path == "/api/camera/capture":
                self.handle_camera_capture()
            elif path == "/api/tuya/qr/start":
                self.handle_tuya_qr_start()
            elif path == "/api/tuya/qr/poll":
                self.handle_tuya_qr_poll()
            elif path == "/api/tuya/sync":
                self.handle_tuya_sync()
            elif path == "/api/tuya/restore-hidden":
                self.handle_tuya_restore_hidden()
            elif path == "/api/tuya/disconnect":
                self.handle_tuya_disconnect()
            return

        if path.startswith("/api/"):
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy API."})
            return

        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy trang."})

    def handle_login(self) -> None:
        if not self.check_same_origin_csrf():
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Origin không hợp lệ."})
            return

        client_ip = self.get_client_ip()
        allowed, retry_after = check_login_rate_limit(client_ip)
        if not allowed:
            self.send_json(
                HTTPStatus.TOO_MANY_REQUESTS,
                {"error": f"Thử sai quá nhiều lần. Vui lòng chờ {retry_after} giây."},
                extra_headers=[("Retry-After", str(retry_after))],
            )
            return

        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return

        password = body.get("password")
        if not isinstance(password, str) or not password:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Vui lòng nhập mật khẩu."})
            return

        if not verify_password(password, CONFIG):
            record_login_failure(client_ip)
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Mật khẩu không đúng."})
            return

        clear_login_failures(client_ip)
        token = create_session_token(CONFIG)
        cookie = build_session_cookie_header(token, CONFIG)
        self.send_json(
            HTTPStatus.OK,
            {"ok": True, "authenticated": True},
            extra_headers=[("Set-Cookie", cookie)],
        )

    def handle_devices_set(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return

        device_id = clean_text(body.get("id"), DEVICE_ID_MAX_LEN, "")
        if not device_id:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Thiếu trường 'id' thiết bị."})
            return

        use_toggle = body.get("toggle") is True
        has_on = "on" in body
        if not use_toggle and not has_on:
            self.send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": "Cần truyền 'toggle': true hoặc 'on': true/false."},
            )
            return
        if not use_toggle and not isinstance(body.get("on"), bool):
            self.send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": "Trường 'on' phải là kiểu boolean (true/false)."},
            )
            return

        conn = open_db()
        try:
            row = conn.execute(
                """
                SELECT id, name, room, kind, state, updated, source, tuya_id, switch_code, online, category, custom_name
                FROM devices WHERE id = ?
                """,
                (device_id,),
            ).fetchone()
        finally:
            conn.close()

        if row is None:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy thiết bị."})
            return

        old_state = row["state"]
        new_state = ("off" if old_state == "on" else "on") if use_toggle else ("on" if body["on"] else "off")

        # Nếu là thiết bị thật từ Tuya SDK -> gửi lệnh cloud trước
        if row["source"] == "tuya":
            if TUYA is None:
                self.send_json(HTTPStatus.BAD_GATEWAY, {"error": "Dịch vụ Tuya chưa sẵn sàng."})
                return
            if not row["online"]:
                self.send_json(HTTPStatus.CONFLICT, {"error": f"Thiết bị '{row['name']}' đang ngoại tuyến trên Tuya."})
                return
            try:
                TUYA.set_switch_state(row["tuya_id"], row["switch_code"], new_state == "on")
            except RuntimeError as exc:
                self.send_json(HTTPStatus.BAD_GATEWAY, {"error": str(exc)})
                return

        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                now = utc_now_iso()
                conn.execute(
                    "UPDATE devices SET state = ?, updated = ? WHERE id = ?",
                    (new_state, now, device_id),
                )
                action_label = "Bật" if new_state == "on" else "Tắt"
                state_note = f"{old_state} -> {new_state}"
                if old_state == new_state:
                    state_note = f"{old_state} -> {new_state} (giữ nguyên)"

                event = insert_event_record(
                    conn,
                    event_type="device",
                    source="tuya" if row["source"] == "tuya" else "web",
                    title=f"{action_label} {row['name']}",
                    detail=f"{row['room']} · {device_id}: {state_note}",
                )
                conn.commit()
                updated_row = conn.execute(
                    """
                    SELECT id, name, room, kind, state, updated, source, tuya_id, switch_code, online, category, custom_name
                    FROM devices WHERE id = ?
                    """,
                    (device_id,),
                ).fetchone()
                updated_device = row_to_device(updated_row)
            finally:
                conn.close()

        broadcast_state("device:set")
        self.send_json(HTTPStatus.OK, {"ok": True, "device": updated_device, "event": event})

    def handle_hardware_command(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return
        protocol = clean_text(body.get("protocol"), 12, "").lower()
        if protocol not in HARDWARE_PROTOCOLS:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Trường 'protocol' phải là 'ir' hoặc 'rf'."})
            return
        code = clean_text(body.get("code"), 64, "")
        if not HARDWARE_CODE_RE.match(code):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Mã IR/RF không hợp lệ (chỉ nhận hex hoặc số)."})
            return
        bits_raw = body.get("bits", 32)
        if not isinstance(bits_raw, int) or isinstance(bits_raw, bool) or not (1 <= bits_raw <= 128):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Trường 'bits' phải là số nguyên 1..128."})
            return
        label = clean_text(body.get("label"), TEXT_SHORT_MAX_LEN, "")
        cmd = HARDWARE_HUB.queue_command(protocol, code, bits_raw, label)
        self.send_json(HTTPStatus.ACCEPTED, {"ok": True, "command": cmd})

    def handle_hardware_report(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return
        node_id = clean_text(body.get("node_id"), 48, "esp32_s3")
        HARDWARE_HUB.mark_seen(node_id)
        result: dict[str, Any] = {"ok": True}

        # Ghi nhận tín hiệu IR/RF học được từ remote
        protocol = clean_text(body.get("protocol"), 12, "").lower()
        code = clean_text(body.get("code"), 64, "")
        if protocol in HARDWARE_PROTOCOLS and code:
            if not HARDWARE_CODE_RE.match(code):
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Mã IR/RF không hợp lệ."})
                return
            bits_raw = body.get("bits", 32)
            bits = bits_raw if isinstance(bits_raw, int) and not isinstance(bits_raw, bool) and 1 <= bits_raw <= 128 else 32
            sig = HARDWARE_HUB.record_signal(protocol, code, bits, node_id)
            with DB_WRITE_LOCK:
                conn = open_db()
                try:
                    insert_event_record(
                        conn,
                        event_type="sensor",
                        source=node_id,
                        title=f"Nhận mã {protocol.upper()} từ ESP32-S3",
                        detail=f"Mã: {code} ({bits} bit)",
                    )
                    conn.commit()
                finally:
                    conn.close()
            result["signal"] = sig

        # Báo cáo nút bấm tay / GPIO đổi trạng thái thiết bị nội bộ
        device_id = clean_text(body.get("device_id"), DEVICE_ID_MAX_LEN, "")
        if device_id and "on" in body:
            if not isinstance(body.get("on"), bool):
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Trường 'on' phải là boolean."})
                return
            new_state = "on" if body["on"] else "off"
            with DB_WRITE_LOCK:
                conn = open_db()
                try:
                    row = conn.execute(
                        "SELECT id, name, room, source FROM devices WHERE id = ?",
                        (device_id,),
                    ).fetchone()
                    if row is not None and row["source"] != "tuya":
                        now = utc_now_iso()
                        conn.execute(
                            "UPDATE devices SET state = ?, updated = ? WHERE id = ?",
                            (new_state, now, device_id),
                        )
                        insert_event_record(
                            conn,
                            event_type="device",
                            source=node_id,
                            title=f"{'Bật' if new_state == 'on' else 'Tắt'} {row['name']}",
                            detail=f"{row['room']} · nút nhấn ESP32-S3",
                        )
                        conn.commit()
                        result["device_id"] = device_id
                        result["state"] = new_state
                finally:
                    conn.close()
            broadcast_state("hardware:report")

        self.send_json(HTTPStatus.OK, result)

    def handle_devices_add(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return

        name = clean_text(body.get("name"), 80, "")
        room = clean_text(body.get("room"), 60, "Phòng khách") or "Phòng khách"
        kind = clean_text(body.get("kind"), 32, "switch").lower()
        if not name:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Tên thiết bị không được để trống."})
            return
        if kind not in ALLOWED_DEVICE_KINDS:
            kind = "switch"

        new_id = f"dev_{secrets.token_hex(4)}"
        now = utc_now_iso()
        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                conn.execute(
                    """
                    INSERT INTO devices
                    (id, name, room, kind, state, updated, source, tuya_id, switch_code, online, category, custom_name)
                    VALUES (?, ?, ?, ?, 'off', ?, 'local', '', '', 1, '', 1)
                    """,
                    (new_id, name, room, kind, now),
                )
                event = insert_event_record(
                    conn,
                    event_type="device",
                    source="web",
                    title=f"Thêm {name}",
                    detail=f"{room} · loại {kind}",
                )
                conn.commit()
                created_row = conn.execute(
                    """
                    SELECT id, name, room, kind, state, updated, source, tuya_id, switch_code, online, category, custom_name
                    FROM devices WHERE id = ?
                    """,
                    (new_id,),
                ).fetchone()
                created_device = row_to_device(created_row)
            finally:
                conn.close()

        broadcast_state("device:add")
        self.send_json(HTTPStatus.CREATED, {"ok": True, "device": created_device, "event": event})

    def handle_devices_rename(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return

        device_id = clean_text(body.get("id"), DEVICE_ID_MAX_LEN, "")
        new_name = clean_text(body.get("name"), 80, "")
        has_room = "room" in body
        new_room = clean_text(body.get("room"), 60, "") if has_room else None
        has_kind = "kind" in body
        new_kind = clean_text(body.get("kind"), 32, "").lower() if has_kind else None

        if not device_id:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Thiếu trường 'id' thiết bị."})
            return
        if not new_name:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Tên thiết bị không được để trống."})
            return

        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                row = conn.execute(
                    "SELECT id, name, room, kind FROM devices WHERE id = ?",
                    (device_id,),
                ).fetchone()
                if row is None:
                    self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy thiết bị."})
                    return

                final_room = (new_room or row["room"]) if has_room else row["room"]
                final_kind = new_kind if (has_kind and new_kind in ALLOWED_DEVICE_KINDS) else row["kind"]
                now = utc_now_iso()
                conn.execute(
                    "UPDATE devices SET name = ?, room = ?, kind = ?, updated = ?, custom_name = 1 WHERE id = ?",
                    (new_name, final_room, final_kind, now, device_id),
                )
                detail = f"{row['name']} -> {new_name}"
                if final_room != row["room"]:
                    detail += f" ({row['room']} -> {final_room})"
                if final_kind != row["kind"]:
                    detail += f" · icon {final_kind}"
                event = insert_event_record(
                    conn,
                    event_type="device",
                    source="web",
                    title="Cập nhật thiết bị",
                    detail=detail,
                )
                conn.commit()
                updated_row = conn.execute(
                    """
                    SELECT id, name, room, kind, state, updated, source, tuya_id, switch_code, online, category, custom_name
                    FROM devices WHERE id = ?
                    """,
                    (device_id,),
                ).fetchone()
                updated_device = row_to_device(updated_row)
            finally:
                conn.close()

        broadcast_state("device:rename")
        self.send_json(HTTPStatus.OK, {"ok": True, "device": updated_device, "event": event})

    def handle_devices_delete(self) -> None:
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return

        device_id = clean_text(body.get("id"), DEVICE_ID_MAX_LEN, "")
        if not device_id:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Thiếu trường 'id' thiết bị."})
            return

        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                row = conn.execute(
                    "SELECT id, name, room, source, tuya_id FROM devices WHERE id = ?",
                    (device_id,),
                ).fetchone()
                if row is None:
                    self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy thiết bị."})
                    return

                conn.execute("DELETE FROM devices WHERE id = ?", (device_id,))
                # Nếu là thiết bị Tuya, ghi vào hidden_tuya_devices để lần đồng bộ sau không tự thêm lại
                if row["source"] == "tuya" and row["tuya_id"]:
                    conn.execute(
                        "INSERT OR REPLACE INTO hidden_tuya_devices (tuya_id, deleted_at) VALUES (?, ?)",
                        (row["tuya_id"], utc_now_iso()),
                    )
                event = insert_event_record(
                    conn,
                    event_type="device",
                    source="web",
                    title=f"Xóa {row['name']}",
                    detail=f"{row['room']} · {device_id}",
                )
                conn.commit()
            finally:
                conn.close()

        broadcast_state("device:delete")
        self.send_json(HTTPStatus.OK, {"ok": True, "deleted_id": device_id, "event": event})

    def handle_create_event(self, default_source: str, max_bytes: int = MAX_BODY_BYTES, allow_snapshot_upload: bool = False) -> None:
        body, err, status = self.read_json_body(max_bytes=max_bytes)
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return

        if allow_snapshot_upload and "snapshot_b64" in body and body.get("snapshot_b64"):
            raw_b64 = body.get("snapshot_b64")
            if not isinstance(raw_b64, str):
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Trường 'snapshot_b64' phải là chuỗi base64."})
                return
            snap_rel, snap_err = save_snapshot_b64(raw_b64)
            if snap_err or not snap_rel:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": snap_err or "Không lưu được ảnh chụp."})
                return
            body = dict(body)
            body["snapshot"] = snap_rel

        cleaned, val_err = validate_event_payload(body, default_source=default_source)
        if val_err or cleaned is None:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": val_err or "Dữ liệu sự kiện không hợp lệ."})
            return

        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                event = insert_event_record(
                    conn,
                    event_type=cleaned["type"],
                    source=cleaned["source"],
                    title=cleaned["title"],
                    detail=cleaned["detail"],
                    person=cleaned["person"],
                    snapshot=cleaned["snapshot"],
                )
                conn.commit()
            finally:
                conn.close()

        broadcast_state("event:created")
        self.send_json(HTTPStatus.CREATED, {"ok": True, "event": event})

    def handle_ingest(self) -> None:
        provided_key = self.headers.get("X-Api-Key", "").strip()
        expected_key = str(CONFIG.get("api_key", ""))
        if not provided_key or not expected_key or not hmac.compare_digest(provided_key, expected_key):
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "API key không hợp lệ."})
            return
        self.handle_create_event(
            default_source="camera",
            max_bytes=MAX_INGEST_BODY_BYTES,
            allow_snapshot_upload=True,
        )

    # ===== Tuya SDK Endpoints =====
    def handle_tuya_qr_start(self) -> None:
        if TUYA is None:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "TuyaBridge chưa khởi tạo."})
            return
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return
        user_code = clean_text(body.get("user_code"), 64, "")
        schema = clean_text(body.get("schema"), 40, "haauthorize") or "haauthorize"
        try:
            result = TUYA.start_qr_login(user_code, schema)
            self.send_json(HTTPStatus.OK, result)
        except ValueError as exc:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        except RuntimeError as exc:
            self.send_json(HTTPStatus.BAD_GATEWAY, {"error": str(exc)})

    def handle_tuya_qr_poll(self) -> None:
        if TUYA is None:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "TuyaBridge chưa khởi tạo."})
            return
        body, err, status = self.read_json_body()
        if err or body is None:
            self.send_json(status, {"error": err or "Dữ liệu không hợp lệ."})
            return
        qr_token = clean_text(body.get("qr_token"), 256, "")
        user_code = clean_text(body.get("user_code"), 64, "")
        try:
            result = TUYA.poll_qr_login(qr_token, user_code)
            if result.get("status") == "authorized":
                broadcast_state("tuya:connected")
            http_status = HTTPStatus.OK if result.get("ok") else HTTPStatus.BAD_REQUEST
            self.send_json(http_status, result)
        except ValueError as exc:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        except RuntimeError as exc:
            self.send_json(HTTPStatus.BAD_GATEWAY, {"error": str(exc)})

    def handle_tuya_sync(self) -> None:
        if TUYA is None:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "TuyaBridge chưa khởi tạo."})
            return
        try:
            count = TUYA.sync_devices()
            self.send_json(HTTPStatus.OK, {"ok": True, "synced_count": count, "state": build_full_state()})
        except RuntimeError as exc:
            self.send_json(HTTPStatus.BAD_GATEWAY, {"error": str(exc)})

    def handle_tuya_restore_hidden(self) -> None:
        with DB_WRITE_LOCK:
            conn = open_db()
            try:
                removed = conn.execute("DELETE FROM hidden_tuya_devices").rowcount
                insert_event_record(
                    conn,
                    event_type="tuya",
                    source="web",
                    title="Khôi phục thiết bị Tuya đã ẩn",
                    detail=f"Đã mở khóa {removed} thiết bị để đồng bộ lại.",
                )
                conn.commit()
            finally:
                conn.close()

        synced = 0
        if TUYA is not None and TUYA.get_status().get("connected"):
            try:
                synced = TUYA.sync_devices()
            except RuntimeError:
                pass
        broadcast_state("tuya:restore")
        self.send_json(HTTPStatus.OK, {"ok": True, "restored": removed, "synced_count": synced})

    def handle_tuya_disconnect(self) -> None:
        if TUYA is None:
            self.send_json(HTTPStatus.OK, {"ok": True})
            return
        TUYA.disconnect()
        broadcast_state("tuya:disconnect")
        self.send_json(HTTPStatus.OK, {"ok": True, "tuya": TUYA.get_status()})


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> int:
    global CONFIG, TUYA

    if len(sys.argv) > 1 and sys.argv[1] == "--set-password":
        return cli_set_password()

    CONFIG = load_or_create_config()
    init_db()

    TUYA = TuyaBridge(
        TUYA_SESSION_PATH,
        on_sync_device=on_tuya_sync_device,
        on_remove_device=on_tuya_remove_device,
        on_event=on_tuya_event,
        on_status_change=lambda: broadcast_state("tuya:mqtt"),
        log_fn=log,
    )
    TUYA.start_if_configured()

    host = str(CONFIG.get("bind_host", DEFAULT_BIND_HOST))
    port = int(CONFIG.get("bind_port", DEFAULT_BIND_PORT))

    httpd = ReusableThreadingHTTPServer((host, port), QuanGiaHandler)

    def handle_signal(signum: int, _frame: Any) -> None:
        log(f"Nhận tín hiệu {signum}, đang dừng server...")
        SSE_HUB.close_all()
        if TUYA is not None:
            TUYA.stop()
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, handle_signal)
    signal.signal(signal.SIGINT, handle_signal)

    log(f"Quản Gia Nhà đang chạy tại http://{host}:{port} (DB: {DB_PATH})")
    try:
        httpd.serve_forever(poll_interval=0.5)
    finally:
        SSE_HUB.close_all()
        if TUYA is not None:
            TUYA.stop()
        httpd.server_close()
        log("Server đã dừng.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
