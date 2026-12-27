#!/usr/bin/env python3
"""
Quản Gia Nhà — Camera Agent chạy trên máy tính / Mini PC / Raspberry Pi trong mạng LAN gia đình.
Kết nối camera WiFi Yoosee qua RTSP (UDP giống lệnh mpv), phát hiện chuyển động / khách đến,
chụp ảnh JPEG và gửi báo cáo realtime về VPS (/home/api/ingest) bằng X-Api-Key.

Chỉ dùng thư viện chuẩn Python 3 + ffmpeg (không cần cài pip / OpenCV).

Cách chạy thử 1 lần (chụp 1 ảnh & gửi test về Quản Gia Nhà):
    python3 camera_agent.py --test

Cách chạy nền giám sát liên tục:
    python3 camera_agent.py
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import json
import os
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

FRAME_W = 160
FRAME_H = 90
FRAME_SIZE = FRAME_W * FRAME_H
MAX_SNAPSHOT_BYTES = 1_900_000  # Chừa biên dưới giới hạn 2 MB trên VPS

RUNNING = True


def _handle_stop(_signum: int, _frame: object) -> None:
    global RUNNING
    RUNNING = False


def log(msg: str) -> None:
    stamp = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{stamp}] {msg}", flush=True)


def mask_rtsp_url(url: str) -> str:
    return re.sub(r"(rtsp://[^:/@\s]+:)([^@\s]+)(@)", r"\1***\3", url, flags=re.IGNORECASE)


def load_env_file(env_path: Path) -> None:
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError as exc:
        log(f"Không đọc được file cấu hình {env_path}: {exc}")


def cfg_str(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def cfg_int(name: str, default: int) -> int:
    raw = cfg_str(name, str(default))
    try:
        return int(raw)
    except ValueError:
        return default


def cfg_float(name: str, default: float) -> float:
    raw = cfg_str(name, str(default))
    try:
        return float(raw)
    except ValueError:
        return default


def capture_jpeg(rtsp_url: str, transport: str, timeout_s: int = 12) -> bytes | None:
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel", "error",
        "-rtsp_transport", transport,
        "-fflags", "nobuffer",
        "-flags", "low_delay",
        "-i", rtsp_url,
        "-frames:v", "1",
        "-q:v", "4",
        "-vf", "scale='min(960,iw)':-2",
        "-f", "image2pipe",
        "-vcodec", "mjpeg",
        "pipe:1",
    ]
    try:
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout_s, check=False)
    except FileNotFoundError:
        log("Chưa cài ffmpeg. Cài bằng: sudo apt-get install -y ffmpeg")
        return None
    except subprocess.TimeoutExpired:
        log("Quá thời gian chụp ảnh từ camera RTSP.")
        return None

    data = proc.stdout or b""
    if proc.returncode != 0 or not data.startswith(b"\xff\xd8\xff"):
        err = (proc.stderr or b"").decode("utf-8", errors="replace").strip()
        if err:
            log(f"Lỗi ffmpeg khi chụp ảnh: {err[:220]}")
        return None
    if len(data) > MAX_SNAPSHOT_BYTES:
        log(f"Ảnh chụp quá lớn ({len(data)} bytes), bỏ qua.")
        return None
    return data


def post_ingest(
    ingest_url: str,
    api_key: str,
    *,
    camera_name: str,
    title: str,
    detail: str,
    person: str,
    jpeg_bytes: bytes | None,
) -> bool:
    payload: dict[str, object] = {
        "type": "camera",
        "source": camera_name,
        "title": title,
        "detail": detail,
        "person": person,
    }
    if jpeg_bytes:
        payload["snapshot_b64"] = base64.b64encode(jpeg_bytes).decode("ascii")

    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        ingest_url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Api-Key": api_key,
            "User-Agent": "QuanGiaCameraAgent/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            ok = 200 <= resp.status < 300
            if ok:
                log(f"Đã gửi báo cáo về Quản Gia Nhà ({resp.status}).")
            else:
                log(f"VPS trả về mã lạ: {resp.status}")
            return ok
    except urllib.error.HTTPError as exc:
        msg = exc.read().decode("utf-8", errors="replace")[:200]
        log(f"Lỗi gửi báo cáo ({exc.code}): {msg}")
        return False
    except Exception as exc:
        log(f"Không kết nối được VPS {ingest_url}: {exc}")
        return False


def send_telegram_photo(bot_token: str, chat_id: str, caption: str, jpeg_bytes: bytes | None) -> None:
    if not bot_token or not chat_id:
        return
    if not jpeg_bytes:
        url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
        data = json.dumps({"chat_id": chat_id, "text": caption}).encode("utf-8")
        req = urllib.request.Request(url, data=data, method="POST", headers={"Content-Type": "application/json"})
    else:
        boundary = f"----QuanGiaCam{int(time.time() * 1000)}"
        parts: list[bytes] = []
        for field, value in (("chat_id", chat_id), ("caption", caption)):
            parts.append(
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="{field}"\r\n\r\n'
                f"{value}\r\n".encode("utf-8")
            )
        parts.append(
            (
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="photo"; filename="khach.jpg"\r\n'
                f"Content-Type: image/jpeg\r\n\r\n"
            ).encode("utf-8")
            + jpeg_bytes
            + f"\r\n--{boundary}--\r\n".encode("utf-8")
        )
        body = b"".join(parts)
        url = f"https://api.telegram.org/bot{bot_token}/sendPhoto"
        req = urllib.request.Request(
            url,
            data=body,
            method="POST",
            headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            if 200 <= resp.status < 300:
                log("Đã gửi thông báo Telegram.")
    except Exception as exc:
        log(f"Không gửi được Telegram: {exc}")


def compute_change_percent(prev_bg: list[float], frame: bytes, pixel_delta: int) -> float:
    changed = 0
    for i in range(FRAME_SIZE):
        px = frame[i]
        diff = px - prev_bg[i]
        if diff < 0:
            diff = -diff
        if diff >= pixel_delta:
            changed += 1
        # Cập nhật nền chậm để thích nghi ánh sáng sáng/tối tự nhiên
        prev_bg[i] = prev_bg[i] * 0.88 + px * 0.12
    return (changed * 100.0) / FRAME_SIZE


def run_monitor(
    rtsp_url: str,
    transport: str,
    ingest_url: str,
    api_key: str,
    camera_name: str,
    fps: int,
    pixel_delta: int,
    min_change_pct: float,
    cooldown_s: int,
    tg_token: str,
    tg_chat_id: str,
) -> None:
    log(f"Bắt đầu giám sát {camera_name}: {mask_rtsp_url(rtsp_url)} (transport={transport})")
    last_alert = 0.0

    while RUNNING:
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel", "error",
            "-rtsp_transport", transport,
            "-fflags", "nobuffer",
            "-flags", "low_delay",
            "-i", rtsp_url,
            "-vf", f"fps={fps},scale={FRAME_W}:{FRAME_H}",
            "-pix_fmt", "gray",
            "-f", "rawvideo",
            "pipe:1",
        ]
        try:
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        except FileNotFoundError:
            log("Chưa cài ffmpeg. Cài bằng: sudo apt-get install -y ffmpeg")
            return

        bg: list[float] | None = None
        warmup = 0
        streak = 0

        try:
            assert proc.stdout is not None
            while RUNNING:
                buf = proc.stdout.read(FRAME_SIZE)
                if len(buf) < FRAME_SIZE:
                    break
                if bg is None:
                    bg = [float(b) for b in buf]
                    warmup = fps * 3  # Chờ 3 giây ổn định hình
                    continue

                pct = compute_change_percent(bg, buf, pixel_delta)
                if warmup > 0:
                    warmup -= 1
                    continue

                if pct >= min_change_pct:
                    streak += 1
                else:
                    streak = 0

                now = time.monotonic()
                if streak >= 2 and (now - last_alert) >= cooldown_s:
                    streak = 0
                    last_alert = now
                    ts_label = dt.datetime.now().strftime("%H:%M:%S %d/%m")
                    log(f"Phát hiện chuyển động ({pct:.1f}%) — đang chụp ảnh...")
                    jpg = capture_jpeg(rtsp_url, transport)
                    title = f"Có chuyển động tại {camera_name}"
                    detail = f"Thay đổi {pct:.1f}% lúc {ts_label}"
                    post_ingest(
                        ingest_url,
                        api_key,
                        camera_name=camera_name,
                        title=title,
                        detail=detail,
                        person="Khách / Chưa nhận diện",
                        jpeg_bytes=jpg,
                    )
                    send_telegram_photo(tg_token, tg_chat_id, f"[Quản Gia Nhà] {title} ({ts_label})", jpg)
        finally:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass

        if RUNNING:
            log("Mất luồng camera, thử kết nối lại sau 5 giây...")
            time.sleep(5)


def main() -> int:
    parser = argparse.ArgumentParser(description="Camera Agent (Yoosee RTSP) cho Quản Gia Nhà")
    parser.add_argument("--env", default="camera_agent.env", help="Đường dẫn file cấu hình env")
    parser.add_argument("--test", action="store_true", help="Chụp thử 1 ảnh và gửi báo cáo test lên VPS rồi thoát")
    args = parser.parse_args()

    script_dir = Path(__file__).resolve().parent
    env_path = Path(args.env)
    if not env_path.is_absolute():
        env_path = script_dir / env_path
    load_env_file(env_path)

    rtsp_url = cfg_str("RTSP_URL")
    ingest_url = cfg_str("QG_INGEST_URL")
    api_key = cfg_str("QG_API_KEY")
    camera_name = cfg_str("CAMERA_NAME", "Camera Yoosee cổng")
    transport = cfg_str("RTSP_TRANSPORT", "udp").lower()
    if transport not in ("udp", "tcp"):
        transport = "udp"
    fps = max(1, min(5, cfg_int("DETECT_FPS", 2)))
    pixel_delta = max(8, min(80, cfg_int("PIXEL_DELTA", 28)))
    min_change_pct = max(0.5, min(60.0, cfg_float("MIN_CHANGE_PERCENT", 3.5)))
    cooldown_s = max(10, min(600, cfg_int("COOLDOWN_SECONDS", 45)))
    tg_token = cfg_str("TELEGRAM_BOT_TOKEN")
    tg_chat_id = cfg_str("TELEGRAM_CHAT_ID")

    if not rtsp_url or not ingest_url or not api_key:
        log("Thiếu cấu hình bắt buộc: RTSP_URL, QG_INGEST_URL hoặc QG_API_KEY.")
        log("Hãy sao chép camera_agent.env.example thành camera_agent.env (chmod 600) và điền thông tin.")
        return 1

    signal.signal(signal.SIGINT, _handle_stop)
    signal.signal(signal.SIGTERM, _handle_stop)

    if args.test:
        log(f"Đang chụp thử 1 ảnh từ {mask_rtsp_url(rtsp_url)} (transport={transport})...")
        jpg = capture_jpeg(rtsp_url, transport)
        if not jpg:
            log("Chụp thử thất bại. Kiểm tra IP camera, mật khẩu hoặc thử đổi RTSP_TRANSPORT=tcp.")
            return 2
        log(f"Chụp thành công ({len(jpg) // 1024} KB). Đang gửi lên Quản Gia Nhà...")
        ok = post_ingest(
            ingest_url,
            api_key,
            camera_name=camera_name,
            title=f"Ảnh kiểm tra từ {camera_name}",
            detail=f"Kết nối RTSP {transport.upper()} hoạt động tốt",
            person="Kiểm tra hệ thống",
            jpeg_bytes=jpg,
        )
        send_telegram_photo(tg_token, tg_chat_id, f"[Quản Gia Nhà] Kiểm tra {camera_name} thành công.", jpg)
        return 0 if ok else 3

    run_monitor(
        rtsp_url=rtsp_url,
        transport=transport,
        ingest_url=ingest_url,
        api_key=api_key,
        camera_name=camera_name,
        fps=fps,
        pixel_delta=pixel_delta,
        min_change_pct=min_change_pct,
        cooldown_s=cooldown_s,
        tg_token=tg_token,
        tg_chat_id=tg_chat_id,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
