# HOLO Library — ghi chú cho Claude

- Phần mềm quản lý **thư viện nhỏ, tiệm cho thuê sách, phòng đọc**. **Bản 0.1 = Giai đoạn 1**
  (`docs/release-notes/v0.1.0.md`); đặc tả ở `docs/01-mo-ta-san-pham.md`, `docs/02-dac-ta.md` (quy tắc
  `BR-01…BR-20`), `docs/03-ke-hoach.md`.
- Dựng từ khuôn HOLO Costume (`D:/ai_code/holo_costume`, **chỉ đọc**, không sửa khuôn gốc).
- Lõi: `titles` (đầu sách: ISBN, tác giả, thể loại, NXB, giá bìa, phí thuê, cọc), `copies` (bản sách: mã vạch
  `S00001-01`, chi nhánh, kệ, tình trạng; trạng thái available / on_loan / on_hold / repair / lost / retired /
  sold) + `copy_events`, `card_tiers` (hạng thẻ: phí thường niên, số tháng, maxLoans, loanDays, maxRenewals,
  cọc, giảm phí, phí quá hạn / ngày), `customers` (= bạn đọc: thẻ, hạn thẻ, khóa) + `card_fees`, `loans` +
  `loan_items` (mỗi cuốn hạn trả, số lần gia hạn, giá chốt), `loan_charges`, `loan_payments`, `reservations`
  (hàng chờ), `inventory_counts` / `inventory_scans`, `copy_sales` (thanh lý).
  Mã: `apps/server/src/application/{catalog,readers,loans,reservations,inventory,reports,seed}.ts`; hàm thuần
  (ISBN, hạn trả, phí quá hạn, khóa thẻ, tiền phiếu, kiểm kê) ở `packages/shared/src/library.ts`.
- Khóa thẻ (BR-04): `cardBlocks()` trả lý do; `LOCKED` / chưa có thẻ chặn cứng, còn lại (hết hạn, quá hạn, nợ)
  duyệt vượt bằng PIN quyền `loans.waive`. Đổi trạng thái bản sách và ghi phiếu trong **cùng** `db.tx`.
- Đặt giữ (BR-08): trả sách → `assignQueue` (`reservations.ts`) giữ bản cho người đầu hàng; `expireHolds` chạy định kỳ ở
  `main.ts`. `reconcileCopies` so `copies.state` với `loan_items` đang mượn (meta `copyMismatch`).
- Tiền phiếu tính lại từ sổ (`loanMoney`); thao tác ghi có idempotency (`clientKey` / `Idempotency-Key`). Giảm
  giá / hủy phụ phí / khóa thẻ / chuyển kệ / thanh lý / hủy đặt giữ bắt buộc lý do; phiếu `closed` chỉ điều
  chỉnh bằng chứng từ (BR-15).
- Monorepo pnpm: `apps/server` (Fastify 5 + node:sqlite), `apps/web` (React 19 + Vite + Tailwind 4 + TanStack
  Query), `packages/shared` (`@library/shared`: zod, quyền, i18n, tính tiền), `launcher` (C#), `installer` (NSIS).
- Tên kỹ thuật `LibraryHoloAI`; tiền tố biến `LB_`; cổng 48130; localStorage `lb.`; cookie phiên `lbsid`;
  repo `sondv18/holo_library`. Không đổi các tên này sau khi phát hành.
- Node portable: `export PATH="/d/ai_code/pos_local/.tools/node:$PATH"` (npx không chạy, dùng `pnpm exec`).
- Trước khi commit: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Test đặt tên theo mã BR
  (`tests/library.test.ts`, `packages/shared/src/library.test.ts`).
- i18n: khóa là câu tiếng Việt trong `t('...')`; `node scripts/i18n.mjs missing` liệt kê câu thiếu,
  `merge <file.json> <nhóm>` thêm bản dịch vào `packages/shared/src/i18n/en/library.ts`. `tests/i18n-coverage.test.ts`
  chặn câu thiếu (cả nhãn gián tiếp: menu, trạng thái, kết quả kiểm kê, nội quy mẫu `DEFAULT_RULES`).
- Tiền số nguyên đồng; thời gian ms UTC, hạn trả = cuối ngày theo múi giờ thư viện. Migration chỉ thêm mới.
  Lỗi API `{code,message,details}` (lỗi nhập 422); 428 ⇒ client hỏi PIN, gửi lại `X-Approval-Token`.
- Giao diện: không `font-weight` 800 (dùng 700); tiếng Việt không bọc dấu nháy; màu nhận diện chàm `#4338ca`.
- Giấy phép & miễn trừ bắt buộc: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý
  ở Thiết lập lần đầu. Không nhúng khóa / mật khẩu mặc định. Dữ liệu thử ở `.devdata/` (gitignore).
