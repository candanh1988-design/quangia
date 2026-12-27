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

## Giao diện & tính năng đã đồng bộ giống bản web
- Tiêu đề **`HỆ THỐNG NHÀ THÔNG MINH MÁY TÍNH MŨI NÉ`** hiển thị rõ trên thanh đầu trang và màn hình đăng nhập.
- Hàng nút chọn khu vực dạng **icon tròn** (`Tất cả`, `Khách`, `Bếp`, `Tắm`, `Ngủ`, `Vườn`).
- **Banner ảnh phòng** (`assets/rooms/*.jpg`) kèm nền mờ twilight, dòng `Trực tiếp · Cập nhật HH:MM:SS` và nút **Xem camera** khi khu vực có camera.
- Thẻ thiết bị có công tắc **I/O** giống web, ánh sáng viền theo màu loại thiết bị, hiển thị `${khu vực} · Tuya / Nội bộ` và nút **bút chì (✏️)** để **đổi tên, đổi khu vực, đổi biểu tượng** (`POST /api/devices/rename`) hoặc xóa thiết bị (có hộp thoại xác nhận).

## Đổi icon ứng dụng APK (logo MN của bạn)
1. Lưu ảnh logo MN bạn chọn vào đường dẫn:
   ```text
   deploy/quangia/flutter_app/assets/icon/app_icon.png
   ```
   *(Nên xuất ảnh vuông 1024×1024 px, nền xanh đậm phủ kín hoặc trong suốt.)*
2. Thêm vào `pubspec.yaml`:
   ```yaml
   dev_dependencies:
     flutter_launcher_icons: ^0.14.3

   flutter_launcher_icons:
     android: true
     ios: false
     image_path: "assets/icon/app_icon.png"
     adaptive_icon_background: "#0B204A"
     adaptive_icon_foreground: "assets/icon/app_icon.png"
   ```
3. Chạy lệnh tạo toàn bộ icon Android rồi build lại APK:
   ```bash
   flutter pub get
   dart run flutter_launcher_icons
   flutter build apk --release
   ```

## Mẹo dùng camera RTSP trên app
- Vào **Camera** → bấm icon bút chì trên camera → dán link RTSP dạng:
  `rtsp://USER:MAT_KHAU@IP_CAMERA:554/onvif2`
- Chọn **`udp`** cho Yoosee (nhẹ, ít trễ) hoặc **`tcp`** cho Tapo/Imou/Ezviz/Hikvision/Dahua.
- Link RTSP chỉ lưu nội bộ trong máy Android qua `shared_preferences`, không lưu lên VPS.
