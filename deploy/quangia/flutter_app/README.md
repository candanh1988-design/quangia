# Hướng dẫn build APK Android — MÁY TÍNH MŨI NÉ SMART (Flutter)

Dự án dùng:
- **`http`**: đồng bộ trực tiếp với **Firebase Cloud Firestore** (`glowing-frame-ntpdm` / `ai-studio-qungianh-f359b8fa-8fda-4f6e-bce5-04e21b7394d5`) không cần VPS, hoặc tùy chọn kết nối VPS (`server.py`) cũ.
- **`shared_preferences`**: lưu Token đăng nhập Firebase, chế độ kết nối (`firebase` / `vps`), cấu hình `NODE_ID` & AI trên điện thoại.

## Đăng nhập không cần VPS (chế độ mặc định)
1. Mở bản Web và đăng nhập bằng **Google**.
2. Vào **Cấu hình (⚙️) → Firebase & AI → Token kết nối**, bấm **Chép**.
3. Mở app Android vừa cài, giữ tab **Firebase (Không VPS)**, dán token vào ô **Token kết nối Firebase** rồi bấm **Kết nối Firebase**.
   - Toàn bộ danh sách khu vực, thiết bị, bật/tắt công tắc và chỉnh sửa đều đồng bộ trực tiếp với tài khoản của bạn trên Cloud Firestore.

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

Nếu vẫn dùng VPS cũ chạy `http://` (chưa bật HTTPS), thêm `android:usesCleartextTraffic="true"` vào thẻ `<application ...>`.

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
- Tiêu đề **`MÁY TÍNH MŨI NÉ SMART`** hiển thị rõ trên thanh đầu trang và màn hình đăng nhập.
- Hàng nút chọn khu vực dạng **icon tròn** (`Tất cả`, `Khách`, `Bếp`, `Tắm`, `Ngủ`, `Vườn`) và đồng bộ thêm/sửa/xóa khu vực trực tiếp với Firestore.
- **Banner ảnh phòng** (`assets/rooms/*.jpg`) kèm nền mờ twilight và các thẻ công tắc kính phát sáng nhỏ gọn ngay bên trong khung ảnh.
- Thẻ thiết bị có công tắc **I/O** giống web, ánh sáng viền theo màu loại thiết bị và nút **bút chì (✏️)** để **đổi tên, đổi khu vực, đổi biểu tượng** hoặc xóa thiết bị (có hộp thoại xác nhận).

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
