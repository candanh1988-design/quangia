# Hướng dẫn build APK Android — Quản Gia Nhà (Flutter)

Dự án dùng:
- **`http`**: gọi trực tiếp các API trên VPS (`server.py`).
- **`shared_preferences`**: lưu địa chỉ VPS, cookie phiên `qg_session` và link RTSP từng camera **ngay trên điện thoại** (không gửi mật khẩu camera lên VPS).
- **`media_kit` (`libmpv`)**: phát mượt luồng **RTSP** (`udp` cho Yoosee, `tcp` cho Tapo/Imou/Ezviz/Hikvision/Dahua) với độ trễ thấp — cùng engine với lệnh `mpv` bạn đã chạy thử thành công.

## Các bước build file `.apk`

1. Cài [Flutter SDK](https://docs.flutter.dev/get-started/install) và Android SDK (kiểm tra bằng `flutter doctor`).
2. Mở terminal tại thư mục `flutter_app/` và tạo phần khung Android:

```bash
flutter create --platforms=android .
```

3. Mở file `android/app/src/main/AndroidManifest.xml`, thêm quyền mạng vào trong `<manifest>`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
```

Nếu VPS hoặc camera dùng `http://` (chưa bật HTTPS), thêm `android:usesCleartextTraffic="true"` vào thẻ `<application ...>`.

4. Tải thư viện và build file APK:

```bash
flutter pub get
flutter build apk --release
```

File cài đặt nằm tại:

```text
build/app/outputs/flutter-apk/app-release.apk
```

Chép file đó sang điện thoại Android để cài đặt (hoặc chạy `flutter install` khi cắm cáp USB).

## Mẹo dùng camera RTSP trên app
- Vào tab **Camera** → bấm icon bút chì trên camera → dán link RTSP dạng:
  `rtsp://USER:MAT_KHAU@IP_CAMERA:554/onvif2`
- Chọn **`udp`** cho Yoosee (nhẹ, ít trễ) hoặc **`tcp`** cho Tapo/Imou/Ezviz/Hikvision/Dahua.
- Link RTSP chỉ lưu nội bộ trong máy Android qua `shared_preferences`, không lưu lên VPS.
