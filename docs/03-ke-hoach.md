# 03 · Kế hoạch xây dựng — HOLO Library

Nguyên tắc:
- **Dựng từ khuôn HOLO Costume** (`D:/ai_code/holo_costume`, chỉ đọc): giữ đăng nhập, phân quyền + PIN duyệt,
  i18n, giao diện sáng / tối & màu, khách hàng & công nợ, ca, thanh toán / VietQR, sao lưu, launcher Windows,
  bộ cài, Docker, CI, mẫu → nhiều bản có mã riêng, đơn nhiều món, cọc, quá hạn, hỏng / mất bồi thường, trả từng
  phần, quyết toán, thanh lý. Bỏ phần riêng của trang phục (size, màu, lịch giữ có thời gian giặt, giặt / sửa,
  số đo, bộ trang phục, phụ kiện, hợp đồng / biên bản giao nhận).
- Thêm phần riêng ngành sách: đầu sách theo ISBN, bản sách có mã vạch và vị trí kệ, thẻ bạn đọc theo hạng
  (phí thường niên, hạn thẻ, số sách tối đa), mượn / trả / gia hạn bằng quét mã, đặt giữ theo hàng chờ, phí quá
  hạn theo ngày, khóa mượn khi quá hạn / nợ, kiểm kê, chuyển kệ, nhắc hạn.
- Mỗi giai đoạn kết thúc bằng một bản dùng được. Quy tắc theo mã `BR-xx` ở `02-dac-ta.md`; test đặt tên theo mã.
- Giấy phép & miễn trừ bắt buộc: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý
  ở màn Thiết lập lần đầu.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Library |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `LibraryHoloAI` |
| Repo | GitHub `sondv18/holo_library` (thư mục máy `D:/ai_code/holo_library`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\LibraryHoloAI\data` |
| Tiền tố biến môi trường | `LB_` (`LB_DATA_DIR`, `LB_WEB_DIR`, `LB_PORT`, `LB_MODE`, `LB_ALLOW_LAN`, `LB_PUBLIC_HOSTS`) |
| Khóa localStorage | `lb.` (`lb.lang`, `lb.theme`, `lb.accent`, `lb.menu`, `lb.nav`) |
| Gói | `@library/shared`, `@library/web`, `@library/server` |
| Cổng mặc định | 48130 |
| Cookie phiên | `lbsid`; tệp sao lưu `.lbbak`; CSDL `library.db` |
| Màu nhận diện | chàm `#4338ca`; biểu tượng cuốn sách mở có dải đánh dấu vàng |

> Đã phát hành thì **không đổi tên kỹ thuật** — máy đã cài sẽ mất dữ liệu. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung ✅
- Sao chép khung HOLO Costume (bỏ node_modules, release, .git, .devdata), đổi tên theo bảng trên.
- Vai trò chủ thư viện / quản lý / thủ thư / nhân viên kho sách; chi nhánh gắn người dùng.
- Migration 0001 mới: đầu sách, bản sách, hạng thẻ, phí thẻ, phiếu mượn, đặt giữ, kiểm kê, thanh lý.
- Biểu tượng (favicon, icon PWA, icon đăng nhập, `launcher/assets/app.ico`) theo ngành; 0.1.0 ở 4 `package.json`.

**Xong khi:** typecheck, lint, test, build qua; đăng nhập được.

## Giai đoạn 1 — Mượn trả thư viện → bản 0.1 ✅

| STT | Màn hình | Quy tắc |
|---|---|---|
| 1 | Tổng quan: đang mượn, quá hạn, đến hạn hôm nay, sách trên kệ, chờ quyết toán, đặt giữ chờ lấy, thẻ sắp hết hạn / khóa, kiểm kê đang mở | BR-04, BR-08, BR-19 |
| 2 | Quầy mượn trả (F1): quét thẻ → quét sách → xem hạn trả, phí, lý do chặn → duyệt PIN → in phiếu; tab trả / gia hạn bằng quét mã | BR-03…BR-11, BR-13, BR-14 |
| 3 | Phiếu mượn: danh sách lọc trạng thái / quá hạn; chi tiết gia hạn, trả từng cuốn, hỏng / mất, phụ phí, thu chi, quyết toán, điều chỉnh, nhắc hạn | BR-07, BR-09…BR-15 |
| 4 | Bạn đọc & thẻ: hồ sơ, cấp / gia hạn / đổi hạng thẻ (in phiếu thu), khóa / mở thẻ, công nợ, thu nợ | BR-03, BR-04, BR-12 |
| 5 | Hạng thẻ | BR-03, BR-05, BR-06, BR-09 |
| 6 | Đầu sách (ISBN, thêm bản, in nhãn, hàng chờ, đặt giữ); bản sách (lọc kệ / trạng thái, chuyển vị trí, đổi trạng thái, thanh lý, lịch sử) | BR-01, BR-02, BR-08, BR-17, BR-18 |
| 7 | Đặt giữ, nhắc hạn | BR-08, BR-19 |
| 8 | Kiểm kê kho sách | BR-16 |
| 9 | Ca làm việc & đối soát (gồm phí thẻ, thanh lý) | BR-12 |
| 10 | Báo cáo: sách phổ biến, theo thể loại, đang mượn, quá hạn, doanh thu theo ngày, phí thẻ, thanh lý, công nợ; Excel / CSV | BR-20 |
| 11 | In: phiếu mượn (nội quy sửa được), phiếu thu phí thẻ, nhãn mã vạch Code 128, phiếu thu nợ, phiếu kết ca | — |
| 12 | Chi nhánh, người dùng, cài đặt (ân hạn, ngày giữ đặt trước, ngưỡng khóa quá hạn / nợ, nhắc trước, trần phí quá hạn, hạn mức giảm giá), dữ liệu mẫu | BR-04, BR-14 |

**Xong khi:** một ngày làm việc chạy trọn: cấp thẻ → mượn nhiều cuốn bằng quét mã → gia hạn → đặt giữ sách
đang mượn → trả từng cuốn (quá hạn / hỏng / mất) → sách về giữ cho người chờ → quyết toán cấn cọc; kiểm kê một
dãy kệ; số liệu ca và báo cáo khớp. Có test theo mã BR.

## Giai đoạn 2 → bản 0.2
1. Ca theo chi nhánh.
2. Gửi nhắc hạn / báo sách đặt giữ đã về qua SMS / Zalo / email (hàng đợi `outbox_events`).
3. Tra cứu công khai (OPAC) cho bạn đọc: xem còn sách, tự đặt giữ, xem phiếu đang mượn.
4. Nhập danh mục từ Excel / tra ISBN từ nguồn ngoài (tùy chọn, có thể tắt).
5. In thẻ bạn đọc có mã vạch; chụp ảnh bìa sách.
6. Gộp nhiều cuốn quá hạn thành một phiếu nhắc; báo cáo lượt đọc theo bạn đọc / trường lớp.

## Giai đoạn 3 → bản 1.0
- Kiosk tự mượn trả, RFID (tùy chọn).
- Mượn liên chi nhánh: đặt giữ nhận ở chi nhánh khác, chuyển sách theo lô.
- Kiểm thử ở thư viện thật ≥ 1 tuần; phát hành Setup.exe, portable.zip, Docker.
