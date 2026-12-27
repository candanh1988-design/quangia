# Tự động cập nhật app & VPS bằng GitHub

Thư mục `.github/workflows/` đã được tạo sẵn 2 quy trình tự động mỗi khi bạn đẩy code (push) lên nhánh `main` của GitHub:

## 1. Tự động build file `.apk` (`build-apk.yml`)
- **Khi nào chạy:** Mỗi khi có thay đổi trong `deploy/quangia/flutter_app/`, hoặc khi bạn bấm **Run workflow** thủ công trong tab **Actions** trên GitHub.
- **Lấy file APK mới ở đâu:**
  - Vào repo GitHub → tab **Actions** → chọn lần chạy xanh mới nhất → tải **`quangia-nha-release-apk`**.
  - Nếu bạn gắn tag phiên bản (ví dụ `git tag v1.0.1 && git push origin v1.0.1`), GitHub sẽ tự đăng file **`app-release.apk`** vào mục **Releases** để tải thẳng về điện thoại.
- **Tự đổi icon logo MN:** Khi bạn đặt file ảnh `deploy/quangia/flutter_app/assets/icon/app_icon.png` và thêm cấu hình `flutter_launcher_icons:` vào `pubspec.yaml`, workflow sẽ tự tạo icon trước khi build APK.

## 2. Tự động cập nhật Web & Backend lên VPS (`deploy-vps.yml`)
- **Khi nào chạy:** Mỗi khi có thay đổi ở `server.py`, `tuya_bridge.py`, `camera_agent.py`, hoặc `deploy/quangia/web/**`.
- **An toàn dữ liệu:** Chỉ cập nhật file code và thư mục `web/`, **không đụng tới `config.json`, `CREDENTIALS.txt` hay thư mục `data/`** trên VPS.
- **Cài đặt 1 lần duy nhất (nếu chưa cài thì workflow sẽ tự bỏ qua an toàn, không báo lỗi đỏ):**
  Vào repo GitHub → **Settings** → **Secrets and variables** → **Actions** → thêm các Secret sau:
  - `VPS_HOST`: IP hoặc tên miền VPS.
  - `VPS_USER`: tài khoản SSH có quyền ghi `/opt/quangia/` và chạy `sudo systemctl restart quangia`.
  - `VPS_SSH_KEY`: khóa bí mật SSH (private key) tương ứng với public key đã thêm vào `~/.ssh/authorized_keys` trên VPS.
  - `VPS_PORT`: *(tùy chọn, mặc định `22`)*.

## 3. Muốn điện thoại tự cập nhật ngầm (không cần cài lại APK)?
Bạn có thể kết hợp thêm **Shorebird** (miễn phí gói cơ bản cho Flutter):
1. Đăng ký tại `shorebird.dev`, tạo `SHOREBIRD_TOKEN` rồi lưu vào GitHub Secrets.
2. Chạy `shorebird release android` 1 lần đầu để cài APK gốc lên điện thoại.
3. Các lần sau sửa giao diện Dart chỉ cần chạy `shorebird patch android` (hoặc gọi từ GitHub Actions) — điện thoại mở app sẽ tự tải giao diện mới về.
