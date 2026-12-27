#!/usr/bin/env python3
"""
Tuya Device Sharing SDK Bridge (tuya-device-sharing-sdk) cho Quản Gia Nhà.

Chức năng:
- Đăng nhập tài khoản Smart Life / Tuya Smart bằng QR code (không cần dự án IoT Developer).
- Tự lưu và cập nhật token qua SharingTokenListener vào tuya_session.json (chmod 600).
- Lắng nghe MQTT thời gian thực qua SharingDeviceListener (update_device / add_device / remove_device).
- Đồng bộ danh sách thiết bị có công tắc bật/tắt vào SQLite của backend.
- Gửi lệnh bật/tắt thật qua Manager.send_commands().
"""

from __future__ import annotations

import base64
import datetime as dt
import io
import json
import os
import secrets
import threading
import time
from pathlib import Path
from typing import Any, Callable

# Hằng số chính thức dùng chung cho luồng Tuya Device Sharing QR Login
TUYA_CLIENT_ID = os.environ.get("TUYA_CLIENT_ID", "HA_3y9q4ak7g4ephrvke")
TUYA_SCHEMA = os.environ.get("TUYA_SCHEMA", "haauthorize")
QR_HEADER = "tuyaSmart--qrLogin?token="

PREFERRED_SWITCH_CODES = (
    "switch_led",
    "switch_1",
    "switch",
    "switch_fan",
    "switch_on",
    "led_switch",
    "switch_all",
)

FAN_CATEGORIES = {"fs", "fskg", "fsd", "fsl"}
LIGHT_CATEGORIES = {"dj", "dd", "xdd", "fwl", "dc", "tgq", "fwd", "tyndj", "gyd", "lyq"}
GARDEN_LIGHT_CATEGORIES = {"tyndj", "gyd", "yd"}
WASHER_CATEGORIES = {"xyj", "xgy", "hwj"}
TV_CATEGORIES = {"tv", "dsj", "yx"}
AC_CATEGORIES = {"kt", "wk", "wkf"}
HEATER_CATEGORIES = {"rsq", "znrsq"}
COOKER_CATEGORIES = {"dfb", "ylg", "dcl"}
SPRINKLER_CATEGORIES = {"ggq", "jsq", "sfkzq"}

# Kiểm tra SDK có sẵn trong môi trường Python hay chưa
try:
    from tuya_sharing import (
        CustomerDevice,
        LoginControl,
        Manager,
        SharingDeviceListener,
        SharingTokenListener,
    )

    SDK_AVAILABLE = True
    SDK_IMPORT_ERROR = ""
except Exception as exc:  # pragma: no cover - phụ thuộc môi trường VPS
    CustomerDevice = Any  # type: ignore[assignment,misc]
    LoginControl = None  # type: ignore[assignment]
    Manager = None  # type: ignore[assignment]
    SharingDeviceListener = object  # type: ignore[assignment,misc]
    SharingTokenListener = object  # type: ignore[assignment,misc]
    SDK_AVAILABLE = False
    SDK_IMPORT_ERROR = str(exc)

try:
    import qrcode
    import qrcode.image.svg

    QR_AVAILABLE = True
except Exception:
    qrcode = None  # type: ignore[assignment]
    QR_AVAILABLE = False


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def write_secret_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(f".{path.name}.tmp.{os.getpid()}.{secrets.token_hex(4)}")
    fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write("\n")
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


def mask_user_code(user_code: str) -> str:
    if not user_code:
        return ""
    if len(user_code) <= 4:
        return "****"
    return f"{user_code[:2]}***{user_code[-2:]}"


def detect_kind(category: str, switch_code: str, name: str) -> str:
    cat = (category or "").lower().strip()
    sc = (switch_code or "").lower()
    nm = (name or "").lower()

    if cat in WASHER_CATEGORIES or "máy giặt" in nm or "may giat" in nm or "washer" in nm:
        return "washer"
    if cat in TV_CATEGORIES or "tivi" in nm or "smart tv" in nm or nm.startswith("tv ") or " tv" in nm or nm == "tv":
        return "tv"
    if cat in AC_CATEGORIES or "điều hòa" in nm or "dieu hoa" in nm or "máy lạnh" in nm or "may lanh" in nm or "air con" in nm:
        return "ac"
    if cat in HEATER_CATEGORIES or "nóng lạnh" in nm or "nong lanh" in nm or "nước nóng" in nm or "water heater" in nm:
        return "heater"
    if cat in SPRINKLER_CATEGORIES or "tưới" in nm or "tuoi" in nm or "bơm vườn" in nm or "sprinkler" in nm:
        return "sprinkler"
    if cat in COOKER_CATEGORIES or "nồi cơm" in nm or "noi com" in nm or "rice cooker" in nm:
        return "rice_cooker"
    if cat in GARDEN_LIGHT_CATEGORIES or (
        ("đèn" in nm or "den " in nm or "light" in nm)
        and ("vườn" in nm or "vuon" in nm or "sân" in nm or "san " in nm or "cổng" in nm or "cong " in nm or "ngoài trời" in nm)
    ):
        return "lamp_garden"
    if cat in FAN_CATEGORIES or "fan" in sc or "quạt" in nm or "quat " in nm:
        return "fan"
    if cat in LIGHT_CATEGORIES or "led" in sc or "đèn" in nm or "den " in nm or "light" in nm:
        return "light"
    return "switch"


def detect_room(name: str, kind: str) -> str:
    nm = (name or "").lower()
    if any(k in nm for k in ("sân vườn", "san vuon", "vườn", "vuon", "cổng", "cong ", "hiên", "ngoài trời", "ban công", "ban cong")):
        return "Sân vườn"
    if any(k in nm for k in ("phòng ngủ", "phong ngu", "đèn ngủ", "den ngu", "bedroom", "ngủ")):
        return "Phòng ngủ"
    if any(k in nm for k in ("phòng tắm", "phong tam", "nhà tắm", "nha tam", "wc", "toilet", "bình nóng", "máy giặt", "bath")):
        return "Phòng tắm"
    if any(k in nm for k in ("bếp", "bep", "kitchen", "nồi cơm", "noi com", "ăn", "tủ lạnh")):
        return "Nhà bếp"
    if any(k in nm for k in ("phòng khách", "phong khach", "living", "khách", "tivi", " tv")):
        return "Phòng khách"
    if kind in ("lamp_garden", "sprinkler"):
        return "Sân vườn"
    if kind in ("washer", "heater"):
        return "Phòng tắm"
    if kind == "rice_cooker":
        return "Nhà bếp"
    if kind == "ac":
        return "Phòng ngủ"
    return "Phòng khách"


def pick_switch_dp(device: Any) -> tuple[str, bool] | None:
    """Tìm DP công tắc boolean chính của CustomerDevice."""
    status = getattr(device, "status", None) or {}
    if not isinstance(status, dict):
        return None

    for code in PREFERRED_SWITCH_CODES:
        if code in status and isinstance(status[code], bool):
            return code, bool(status[code])

    for code, val in status.items():
        if isinstance(code, str) and code.startswith("switch") and isinstance(val, bool):
            return code, bool(val)

    return None


def extract_device_info(device: Any) -> dict[str, Any] | None:
    """Chuyển đổi CustomerDevice thành dict chuẩn cho SQLite."""
    tuya_id = str(getattr(device, "id", "") or "").strip()
    if not tuya_id:
        return None

    picked = pick_switch_dp(device)
    if picked is None:
        return None

    switch_code, is_on = picked
    raw_name = str(getattr(device, "name", "") or tuya_id).strip()
    category = str(getattr(device, "category", "") or "").strip()
    online = bool(getattr(device, "online", True))

    kind = detect_kind(category, switch_code, raw_name)
    room = detect_room(raw_name, kind)

    return {
        "id": f"tuya_{tuya_id}",
        "tuya_id": tuya_id,
        "name": raw_name[:80],
        "room": room,
        "kind": kind,
        "state": "on" if is_on else "off",
        "switch_code": switch_code,
        "online": 1 if online else 0,
        "category": category,
        "source": "tuya",
        "updated": utc_now_iso(),
    }


def make_qr_svg_data_url(payload: str) -> str:
    """Tạo ảnh QR dạng SVG data URL (không cần Pillow, hiển thị sắc nét trên điện thoại)."""
    if not QR_AVAILABLE or qrcode is None:
        return ""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    svg_bytes = buf.getvalue()
    b64 = base64.b64encode(svg_bytes).decode("ascii")
    return f"data:image/svg+xml;base64,{b64}"


class _TokenListener(SharingTokenListener):
    def __init__(self, bridge: "TuyaBridge") -> None:
        if SharingTokenListener is not object:
            super().__init__()
        self._bridge = bridge

    def update_token(self, token_info: dict[str, Any]) -> None:
        self._bridge._on_token_updated(token_info)


class _DeviceListener(SharingDeviceListener):
    def __init__(self, bridge: "TuyaBridge") -> None:
        if SharingDeviceListener is not object:
            super().__init__()
        self._bridge = bridge

    def update_device(self, device: Any, updated_status_properties: Any = None) -> None:
        self._bridge._on_device_updated(device)

    def add_device(self, device: Any) -> None:
        self._bridge._on_device_added(device)

    def remove_device(self, device_id: str) -> None:
        self._bridge._on_device_removed(str(device_id))


class TuyaBridge:
    """Quản lý vòng đời kết nối Tuya Device Sharing SDK và đồng bộ realtime."""

    def __init__(
        self,
        session_path: Path,
        *,
        on_sync_device: Callable[[dict[str, Any]], None],
        on_remove_device: Callable[[str], None],
        on_event: Callable[[str, str, str, str], None],
        on_status_change: Callable[[], None],
        log_fn: Callable[[str], None],
    ) -> None:
        self.session_path = session_path
        self._on_sync_device = on_sync_device
        self._on_remove_device = on_remove_device
        self._on_event = on_event
        self._on_status_change = on_status_change
        self._log = log_fn

        self._lock = threading.RLock()
        self._session: dict[str, Any] | None = None
        self._manager: Any = None
        self._login_control: Any = None
        self._mq_running = False
        self._last_sync = ""
        self._last_error = ""
        self._pending_qr: dict[str, dict[str, Any]] = {}

    def start_if_configured(self) -> None:
        """Tự khôi phục phiên Tuya từ tuya_session.json khi backend khởi động."""
        if not SDK_AVAILABLE:
            self._log(
                f"Tuya SDK chưa được cài đặt ({SDK_IMPORT_ERROR}). "
                "Chạy: /opt/quangia/venv/bin/pip install -r /opt/quangia/requirements.txt"
            )
            return
        if not self.session_path.exists():
            return
        try:
            os.chmod(str(self.session_path), 0o600)
        except OSError:
            pass
        try:
            with self.session_path.open("r", encoding="utf-8") as f:
                session = json.load(f)
            if not isinstance(session, dict) or not session.get("token_info"):
                return
            self._connect_manager(session, announce=False)
            self._log("Đã khôi phục kết nối Tuya Device Sharing SDK và luồng MQTT.")
        except Exception as exc:
            self._last_error = f"Không thể khôi phục phiên Tuya: {exc}"
            self._log(self._last_error)

    def stop(self) -> None:
        with self._lock:
            manager = self._manager
            self._manager = None
            self._mq_running = False
        if manager is not None:
            try:
                mq = getattr(manager, "mq", None)
                if mq is not None:
                    mq.stop()
            except Exception:
                pass

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            connected = self._manager is not None and self._session is not None
            user_code = str(self._session.get("user_code", "")) if self._session else ""
            endpoint = str(self._session.get("endpoint", "")) if self._session else ""
            device_count = len(getattr(self._manager, "device_map", {}) or {}) if self._manager else 0
            return {
                "sdk_installed": SDK_AVAILABLE,
                "sdk_error": SDK_IMPORT_ERROR if not SDK_AVAILABLE else "",
                "qr_image_supported": QR_AVAILABLE,
                "connected": connected,
                "mq_running": self._mq_running,
                "user_code_masked": mask_user_code(user_code),
                "endpoint": endpoint,
                "tuya_device_count": device_count,
                "last_sync": self._last_sync,
                "last_error": self._last_error,
            }

    def start_qr_login(self, user_code: str, schema: str = TUYA_SCHEMA) -> dict[str, Any]:
        if not SDK_AVAILABLE or LoginControl is None:
            raise RuntimeError(
                "Chưa cài đặt tuya-device-sharing-sdk trên máy chủ. "
                "Vui lòng cài bằng pip trong venv rồi khởi động lại dịch vụ."
            )

        clean_code = user_code.strip()
        if not clean_code or len(clean_code) < 3:
            raise ValueError("Vui lòng nhập User Code hợp lệ từ app Smart Life / Tuya Smart.")

        clean_schema = (schema or TUYA_SCHEMA).strip() or TUYA_SCHEMA
        login_control = LoginControl()
        response = login_control.qr_code(TUYA_CLIENT_ID, clean_schema, clean_code)

        if not isinstance(response, dict) or not response.get("success", False):
            err_msg = response.get("msg", "Không rõ lỗi") if isinstance(response, dict) else "Phản hồi không hợp lệ"
            err_code = response.get("code", "") if isinstance(response, dict) else ""
            raise RuntimeError(f"Không thể tạo mã QR Tuya ({err_code}): {err_msg}")

        result = response.get("result") or {}
        qr_token = str(result.get("qrcode", "")).strip()
        if not qr_token:
            raise RuntimeError("Tuya không trả về mã qrcode.")

        qr_payload = f"{QR_HEADER}{qr_token}"
        qr_image_url = make_qr_svg_data_url(qr_payload)

        now = time.time()
        with self._lock:
            self._login_control = login_control
            # Dọn QR cũ quá hạn
            expired = [k for k, v in self._pending_qr.items() if v.get("exp", 0) < now]
            for k in expired:
                self._pending_qr.pop(k, None)
            self._pending_qr[qr_token] = {
                "user_code": clean_code,
                "schema": clean_schema,
                "exp": now + 180,
            }

        return {
            "ok": True,
            "qr_token": qr_token,
            "qr_payload": qr_payload,
            "qr_image_data_url": qr_image_url,
            "expires_in": 180,
        }

    def poll_qr_login(self, qr_token: str, user_code: str = "") -> dict[str, Any]:
        if not SDK_AVAILABLE or LoginControl is None:
            raise RuntimeError("Chưa cài đặt tuya-device-sharing-sdk trên máy chủ.")

        clean_token = qr_token.strip()
        if not clean_token:
            raise ValueError("Thiếu qr_token.")

        with self._lock:
            pending = self._pending_qr.get(clean_token)
            login_control = self._login_control or LoginControl()

        if pending is None:
            return {"ok": False, "status": "expired", "error": "Mã QR đã hết hạn. Vui lòng tạo lại."}
        if pending.get("exp", 0) < time.time():
            with self._lock:
                self._pending_qr.pop(clean_token, None)
            return {"ok": False, "status": "expired", "error": "Mã QR đã hết hạn. Vui lòng tạo lại."}

        effective_user_code = user_code.strip() or str(pending["user_code"])
        ret, info = login_control.login_result(clean_token, TUYA_CLIENT_ID, effective_user_code)

        if not ret:
            return {"ok": True, "status": "pending"}

        if not isinstance(info, dict):
            return {"ok": False, "status": "error", "error": "Dữ liệu đăng nhập Tuya không hợp lệ."}

        endpoint = str(info.get("endpoint", "") or "").strip()
        terminal_id = str(info.get("terminal_id", "") or "").strip()
        token_info = {
            k: info[k]
            for k in ("t", "uid", "expire_time", "access_token", "refresh_token")
            if k in info
        }
        if not token_info.get("access_token") or not endpoint:
            return {"ok": False, "status": "error", "error": "Tuya không trả đủ token hoặc endpoint."}

        session = {
            "user_code": effective_user_code,
            "schema": pending["schema"],
            "terminal_id": terminal_id,
            "endpoint": endpoint,
            "token_info": token_info,
            "connected_at": utc_now_iso(),
        }

        with self._lock:
            self._pending_qr.pop(clean_token, None)

        synced_count = self._connect_manager(session, announce=True)
        return {
            "ok": True,
            "status": "authorized",
            "synced_count": synced_count,
            "tuya": self.get_status(),
        }

    def _connect_manager(self, session: dict[str, Any], announce: bool) -> int:
        # Ngắt kết nối cũ nếu có
        self.stop()

        write_secret_json(self.session_path, session)

        token_listener = _TokenListener(self)
        device_listener = _DeviceListener(self)

        # Khởi tạo Manager theo đúng thứ tự tham số chuẩn của tuya-device-sharing-sdk
        manager = Manager(
            TUYA_CLIENT_ID,
            session["user_code"],
            session.get("terminal_id", ""),
            session["endpoint"],
            session["token_info"],
            token_listener,
        )
        manager.add_device_listener(device_listener)
        manager.update_device_cache()

        mq_ok = False
        try:
            manager.refresh_mq()
            mq = getattr(manager, "mq", None)
            if mq is not None and not getattr(mq, "is_alive", lambda: False)():
                mq.start()
            mq_ok = True
        except Exception as exc:
            self._log(f"Cảnh báo: không khởi động được Tuya MQTT ({exc}). Vẫn có thể đồng bộ thủ công.")

        with self._lock:
            self._session = session
            self._manager = manager
            self._mq_running = mq_ok
            self._last_error = ""

        synced_count = self._sync_all_from_cache(manager)
        if announce:
            self._on_event(
                "tuya",
                "tuya",
                "Đã kết nối tài khoản Tuya",
                f"Đã đồng bộ {synced_count} thiết bị hỗ trợ bật/tắt.",
            )
        self._on_status_change()
        return synced_count

    def _sync_all_from_cache(self, manager: Any) -> int:
        device_map = getattr(manager, "device_map", {}) or {}
        count = 0
        for dev in list(device_map.values()):
            info = extract_device_info(dev)
            if info is not None:
                self._on_sync_device(info)
                count += 1
        with self._lock:
            self._last_sync = utc_now_iso()
        return count

    def sync_devices(self) -> int:
        with self._lock:
            manager = self._manager
        if manager is None:
            raise RuntimeError("Chưa kết nối tài khoản Tuya.")
        try:
            manager.update_device_cache()
            count = self._sync_all_from_cache(manager)
            self._on_event("tuya", "tuya", "Đồng bộ Tuya thành công", f"Cập nhật {count} thiết bị.")
            self._on_status_change()
            return count
        except Exception as exc:
            with self._lock:
                self._last_error = f"Lỗi đồng bộ Tuya: {exc}"
            raise RuntimeError(f"Không thể đồng bộ thiết bị từ Tuya: {exc}") from exc

    def set_switch_state(self, tuya_id: str, switch_code: str, target_on: bool) -> None:
        with self._lock:
            manager = self._manager
        if manager is None:
            raise RuntimeError("Tài khoản Tuya chưa được kết nối.")

        code = switch_code or "switch_1"
        try:
            res = manager.send_commands(tuya_id, [{"code": code, "value": bool(target_on)}])
            if isinstance(res, dict) and res.get("success") is False:
                raise RuntimeError(res.get("msg") or f"Mã lỗi Tuya {res.get('code', '')}")
        except Exception as exc:
            with self._lock:
                self._last_error = f"Lỗi gửi lệnh Tuya ({tuya_id}): {exc}"
            raise RuntimeError(f"Tuya từ chối lệnh điều khiển: {exc}") from exc

    def disconnect(self) -> None:
        self.stop()
        with self._lock:
            self._session = None
            self._last_error = ""
        try:
            self.session_path.unlink(missing_ok=True)
        except OSError:
            pass
        self._on_event("tuya", "tuya", "Đã ngắt kết nối Tuya", "Đã xóa phiên tuya_session.json.")
        self._on_status_change()

    # ===== SDK Callbacks =====
    def _on_token_updated(self, token_info: dict[str, Any]) -> None:
        with self._lock:
            if not self._session:
                return
            self._session["token_info"] = token_info
            self._session["token_updated_at"] = utc_now_iso()
            session_copy = dict(self._session)
        try:
            write_secret_json(self.session_path, session_copy)
            self._log("Đã tự động cập nhật token Tuya vào tuya_session.json.")
        except Exception as exc:
            self._log(f"Lỗi lưu token Tuya mới: {exc}")

    def _on_device_updated(self, device: Any) -> None:
        info = extract_device_info(device)
        if info is None:
            return
        try:
            self._on_sync_device(info)
            with self._lock:
                self._last_sync = utc_now_iso()
            self._on_status_change()
        except Exception as exc:
            self._log(f"Lỗi cập nhật thiết bị Tuya realtime: {exc}")

    def _on_device_added(self, device: Any) -> None:
        info = extract_device_info(device)
        if info is None:
            return
        try:
            self._on_sync_device(info)
            self._on_event("tuya", "mqtt", f"Thêm thiết bị Tuya: {info['name']}", info["tuya_id"])
            self._on_status_change()
        except Exception as exc:
            self._log(f"Lỗi thêm thiết bị Tuya realtime: {exc}")

    def _on_device_removed(self, tuya_id: str) -> None:
        try:
            self._on_remove_device(tuya_id)
            self._on_event("tuya", "mqtt", "Thiết bị bị gỡ khỏi Tuya", tuya_id)
            self._on_status_change()
        except Exception as exc:
            self._log(f"Lỗi gỡ thiết bị Tuya realtime: {exc}")
