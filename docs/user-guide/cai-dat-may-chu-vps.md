# Cài HOLO Library lên máy chủ (VPS)

Dùng khi bạn muốn **nhân viên và chủ thư viện vào phần mềm bằng trình duyệt Chrome từ bất cứ đâu**, kể cả bằng mạng 4G trên điện thoại. Nếu chỉ dùng một máy tại quầy, dùng bản cài Windows (`Setup.exe`) là đủ, không cần làm theo tài liệu này.

> **Lưu ý quan trọng:** khi chạy trên máy chủ, quầy **cần Internet** để cho mượn, trả sách. Mất mạng tại thư viện thì không vào được phần mềm. Nên có mạng dự phòng (phát 4G từ điện thoại).

## 1. Chuẩn bị

| Cần có | Ghi chú |
|---|---|
| Một VPS Ubuntu 22.04/24.04 (hoặc Debian 12) | 1 CPU, 1 GB RAM, 20 GB ổ là đủ cho một thư viện. Khoảng 100–200 nghìn đồng/tháng. **Hosting PHP thông thường (cPanel) không chạy được** |
| Một tên miền | Ví dụ `thuedo.cuahang.vn`. Tạo **bản ghi A** trỏ về IP của VPS |
| Cổng 80 và 443 mở | Để tự cấp chứng chỉ HTTPS |

## 2. Cài đặt (một lệnh)

Đăng nhập VPS bằng SSH rồi chạy:

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_library/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Script sẽ:
1. Cài Docker (nếu máy chưa có).
2. Hỏi tên miền, tạo thư mục `/opt/library-holoai`.
3. Tải và chạy HOLO Library cùng Caddy (tự cấp HTTPS).
4. In ra **mã khởi tạo thư viện lần đầu**.

Mở `https://<tên miền của bạn>`, nhập **mã khởi tạo**, tên thư viện và tài khoản chủ thư viện. Mã khởi tạo chống người lạ chiếm thư viện trong khoảng thời gian bạn chưa thiết lập; sau khi thiết lập xong, mã tự hết hiệu lực.

Quên mã khởi tạo thì xem lại bằng:

```bash
cd /opt/library-holoai && docker compose logs library | grep "Mã khởi tạo"
```

## 3. Cài như ứng dụng trên điện thoại

Mở địa chỉ POS bằng Chrome trên điện thoại, bấm menu ⋮ rồi chọn **Thêm vào màn hình chính** (iPhone: Safari, nút Chia sẻ, **Thêm vào MH chính**). Biểu tượng HOLO Library xuất hiện như một ứng dụng.

Trên điện thoại có thanh điều hướng dưới đáy: **Tổng quan, Mượn trả, Phiếu mượn, Bạn đọc** và nút **Thêm** để mở toàn bộ menu.

## 4. In hóa đơn từ Chrome

Bản trên máy chủ in qua hộp thoại in của Chrome. Muốn máy thu ngân **in thẳng không cần bấm**, tạo shortcut Chrome trên máy đó với tham số:

```
"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing --app=https://thuedo.cuahang.vn
```

Máy in hóa đơn phải đặt là **máy in mặc định** của Windows.

## 5. Sao lưu

- Phần mềm tự sao lưu mỗi ngày, khi kết ca và khi tắt máy chủ, vào `/opt/library-holoai/data/backups`.
- **Bản sao lưu nằm cùng máy chủ sẽ mất nếu VPS hỏng.** Hãy chọn ít nhất một cách sau:
  - Định kỳ vào **Sao lưu & khôi phục** trên trình duyệt, bấm **Tải về** bản mới nhất để cất về máy tính.
  - Hoặc đồng bộ thư mục `/opt/library-holoai/backup-ext` lên Google Drive bằng [rclone](https://rclone.org/drive/). Mỗi bản sao lưu đều được chép thêm vào thư mục này. Ví dụ, sau khi `rclone config` tạo kết nối tên `gdrive`, thêm vào `crontab -e`:

    ```
    30 * * * * rclone copy /opt/library-holoai/backup-ext gdrive:SaoLuuThuVien
    ```

- Nên bật **Mã hóa bản sao lưu** trong màn Sao lưu khi cất bản sao lưu lên đám mây.

## 6. Cập nhật phiên bản mới

```bash
cd /opt/library-holoai
docker compose pull
docker compose up -d
```

Phần mềm tự sao lưu trước khi nâng cấp dữ liệu.

## 7. Chuyển dữ liệu từ máy tính lên máy chủ

1. Trên bản cài Windows: **Sao lưu & khôi phục**, bấm **Sao lưu ngay**, rồi **Tải về** file `.lbbak`.
2. Trên máy chủ: thiết lập thư viện lần đầu (tạm thời, sẽ bị thay), vào **Sao lưu & khôi phục**, chọn **Khôi phục từ file**, chọn file `.lbbak` vừa tải.

Làm ngược lại để chuyển từ máy chủ về máy tính.

## 8. Bảo mật

- Chỉ truy cập qua **HTTPS**. Cookie đăng nhập chỉ gửi qua HTTPS.
- Phần mềm chỉ nhận truy cập qua tên miền đã khai báo.
- Đăng nhập sai nhiều lần bị khóa tạm (theo tài khoản và theo địa chỉ IP). Nhật ký ghi lại cả lần đăng nhập thành công và thất bại kèm IP.
- Đặt mật khẩu mạnh cho tài khoản chủ thư viện; mỗi nhân viên một tài khoản riêng với vai trò phù hợp.
- Giữ VPS được cập nhật bảo mật (`sudo apt update && sudo apt upgrade`).

## Cấu hình nâng cao (biến môi trường)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `LB_MODE` | `server` (trong image) | Bật chế độ máy chủ |
| `LB_PUBLIC_HOSTS` | (bắt buộc) | Tên miền được phép, cách nhau dấu phẩy |
| `LB_PORT` | `48130` | Cổng lắng nghe |
| `LB_SECURE_COOKIE` | `1` | Đặt `0` chỉ khi thử trong mạng LAN bằng http |
| `LB_TRUST_PROXY` | `loopback,uniquelocal` | Proxy tin cậy để lấy IP thật của người dùng |
| `LB_SETUP_TOKEN` | tự sinh | Mã khởi tạo lần đầu |
| `LB_EXTERNAL_BACKUP_DIR` | `/backup-ext` | Thư mục chép thêm mỗi bản sao lưu |

## Quên mật khẩu chủ hoặc quản trị

Trên máy chủ, vào thư mục cài đặt rồi chạy:

```bash
docker compose exec library node server/main.cjs reset-password
```

Lệnh in ra mật khẩu tạm. Đăng nhập bằng mật khẩu này rồi đổi ngay. Có nhiều tài khoản thì thêm tên đăng nhập ở cuối lệnh. Dữ liệu giữ nguyên.
