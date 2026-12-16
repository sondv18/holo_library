# Kiến trúc HOLO Library

```
LibraryHoloAI.exe (C# launcher, khay hệ thống)
   │ chạy ẩn                       │ mở
   ▼                               ▼
runtime\node.exe server\main.cjs   msedge --app=http://127.0.0.1:<port>/ --kiosk-printing
   │  Fastify 127.0.0.1 only  ◄────┘  (React SPA từ web\)
   ▼
%LOCALAPPDATA%\LibraryHoloAI\data\library.db (SQLite WAL) + backups\*.lbbak + logs\
```

## Nguyên tắc dữ liệu
- Tiền: số nguyên đồng (`*_minor`); thời gian: ms UTC, ngày làm việc theo múi giờ thư viện. Làm tròn half-up (`packages/shared/src/money.ts`).
- **Bản sách & mượn trả** (`catalog.ts`, `loans.ts`): mượn kiểm tra thẻ (`cardBlocks`), số cuốn, trùng đầu sách, trạng thái bản (`available` hoặc `on_hold` đúng bạn đọc) và đổi `copies.state` → `on_loan` trong cùng `BEGIN IMMEDIATE`, nên hai quầy quét cùng một cuốn chỉ một phiếu ghi được. Mỗi cuốn (`loan_items`) chốt hạn trả, phí thuê, phí quá hạn / ngày, giá bìa lúc mượn; trả từng cuốn, gia hạn từng cuốn.
- **Đặt giữ** (`reservations.ts`): hàng chờ theo đầu sách; trả sách gọi `assignQueue` giữ bản cho người đầu hàng (`on_hold`, hạn lấy `holdDays`); `expireHolds` chạy định kỳ trong `main.ts`. `reconcileCopies` đối chiếu trạng thái bản với cuốn đang mượn.
- **Sổ tiền** `loan_payments` (thu cọc, cấn trừ, hoàn cọc, thu, hoàn, ghi nợ) + `loan_charges` (quá hạn, hỏng, mất, khác, điều chỉnh); số dư cọc, còn phải thu tính từ sổ (`loanMoney` trong `packages/shared/src/library.ts`), không lưu trùng. Phí thẻ (`card_fees`), thanh lý (`copy_sales`), thu nợ (`debt_payments`) vào ca.
- Mọi lệnh ghi: `BEGIN IMMEDIATE` (lồng nhau dùng SAVEPOINT), audit log + nhật ký phiếu / bản sách trong cùng transaction.
- Số chứng từ theo ngày (múi giờ thư viện): `PM-YYYYMMDD-0001` (phiếu mượn), `PT-`, `PC-`, `CT-`, `TN-`, `TL-` (thanh lý), `KK-` (kiểm kê); không tái sử dụng.
- Mượn, trả, gia hạn, thu chi, cấp thẻ, quyết toán idempotent bằng `clientKey` / `Idempotency-Key`.
- Phạm vi chi nhánh lọc ở máy chủ theo `users.branch_id`.

## Bảo mật cục bộ
- Server chỉ nghe 127.0.0.1; kiểm tra Host/Origin (chống DNS rebinding / CSRF từ trang khác).
- Cookie phiên HttpOnly SameSite=Strict + header `X-CSRF-Token`; CSP chặn script ngoài.
- Mật khẩu/PIN băm scrypt; giới hạn đăng nhập sai.
- Thao tác vượt quyền trả `428 APPROVAL_REQUIRED`; quản lý nhập PIN ⇒ token duyệt dùng 1 lần, hết hạn 2 phút, ghi `approver_id` vào audit.
- Endpoint launcher dùng token ngẫu nhiên trong file `data/launcher.token`.

## Sao lưu
`.lbbak` = zip(manifest.json, library.db) tạo bằng `DatabaseSync.backup()` (an toàn khi đang chạy); tùy chọn mã hóa AES-256-GCM (header `PHBAKENC1`, khóa dẫn xuất scrypt). Khôi phục: kiểm tra checksum, schema, `integrity_check` trên bản tạm, tự sao lưu bản hiện tại trước khi thay.

## In
- Phiếu mượn (`/print/loan/:id`, có nội quy và VietQR tùy chọn), phiếu thu phí thẻ, phiếu thu nợ, phiếu kết ca: iframe ẩn ⇒ `window.print()`, khổ A4 / 80 / 58 mm theo cài đặt. Nhãn bản sách (`/print/labels?ids=`): mã vạch Code 128 vẽ SVG (`components/Barcode.tsx`), 3 cột A4.
