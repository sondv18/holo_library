# HOLO Library

Phần mềm quản lý **thư viện nhỏ, tiệm cho thuê sách, phòng đọc** — thư viện trường, thư viện cộng đồng, quán cà phê sách, tiệm truyện tranh. Dùng theo một trong hai cách:

- **Cài trên một máy Windows** tại quầy: không cần Internet, dữ liệu nằm trên máy của bạn.
- **Cài lên máy chủ (VPS)**: chủ và thủ thư vào bằng trình duyệt từ bất cứ đâu, kể cả điện thoại.

Phần mềm tự do, giấy phép **GPL-3.0-or-later**, dùng miễn phí, phi thương mại.

## Tính năng chính (bản 0.1)

- **Đầu sách** theo ISBN (kiểm chữ số kiểm tra, chặn trùng), tác giả, thể loại, NXB, năm, giá bìa, phí thuê mỗi lượt, cọc.
- **Bản sách**: mỗi cuốn một mã vạch riêng, in **nhãn Code 128** kèm tên sách và kệ; vị trí kệ, chi nhánh, tình trạng; lịch sử từng bản.
- **Thẻ bạn đọc** theo hạng: phí thường niên, hạn thẻ, số sách tối đa đang mượn, số ngày mượn, số lần gia hạn, phí quá hạn, có thu cọc hay không; cấp / gia hạn / đổi hạng có phiếu thu.
- **Quầy mượn trả** (F1): quét thẻ, quét từng cuốn, xem hạn trả và phí trước khi cho mượn; trả và gia hạn chỉ cần quét mã cuốn sách. In phiếu mượn có nội quy.
- **Khóa mượn**: thẻ hết hạn, có sách quá hạn, còn nợ thì tạm khóa (quản lý duyệt PIN); khóa tay có lý do thì chặn hẳn.
- **Đặt giữ** sách đang được mượn theo hàng chờ: sách trả về tự giữ cho người đầu hàng, quá hạn lấy thì chuyển người kế tiếp; không gia hạn khi có người chờ.
- **Phí quá hạn theo ngày** (có ân hạn, trần giá bìa tùy chọn), **hỏng / mất** bồi thường có xác nhận, **cọc**, quyết toán cấn cọc, hoàn cọc, ghi công nợ, thu nợ; điều chỉnh sau quyết toán bằng chứng từ.
- **Nhắc hạn**: danh sách sắp đến hạn / quá hạn kèm SĐT, ghi đã nhắc.
- **Kiểm kê kho sách** bằng quét mã theo dãy kệ: đủ, thiếu, sai kệ; chốt sửa kệ, đánh dấu mất. **Chuyển vị trí**, **thanh lý** sách cũ.
- **Báo cáo**: sách đang mượn, quá hạn, sách phổ biến, theo thể loại, doanh thu theo ngày, phí thẻ, thanh lý, công nợ. Xuất Excel / CSV.
- Nhiều **chi nhánh**; vai trò Chủ / Quản lý / Thủ thư / Nhân viên kho sách; hạn mức giảm giá; duyệt bằng PIN; nhật ký ai làm gì, lúc nào, lý do.
- Ca làm việc và đối soát tiền mặt; sao lưu tự động, ra USB, mã hóa tùy chọn. Tiếng Việt / English, giao diện sáng / tối.

## Cài đặt (người dùng)

Tải tại [trang Releases](https://github.com/sondv18/holo_library/releases): `LibraryHoloAI-<phiên bản>-Setup.exe` (cài cho người dùng hiện tại, không cần quyền Administrator) hoặc bản `portable.zip` (giải nén và chạy `LibraryHoloAI.exe`). Yêu cầu Windows 10/11 64-bit có Microsoft Edge. Xem [hướng dẫn nhanh](docs/user-guide/HUONG-DAN-NHANH.txt).

## Cài lên máy chủ (VPS)

Một lệnh trên VPS Ubuntu/Debian (Docker + HTTPS tự động):

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_library/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Chi tiết: [Cài HOLO Library lên máy chủ](docs/user-guide/cai-dat-may-chu-vps.md). Image: `ghcr.io/sondv18/holo_library`.

## Phát triển

Mã nguồn: https://github.com/sondv18/holo_library


Yêu cầu: Node.js ≥ 26 (dùng `node:sqlite`), pnpm 10, Windows để build launcher.

```powershell
pnpm install
pnpm test            # kiểm thử (vitest), đặt tên theo mã quy tắc BR-xx
pnpm typecheck
pnpm build           # build web (Vite) + bundle server (esbuild)
pnpm package         # đóng gói release/ (launcher C#, runtime Node, portable zip, Setup.exe nếu có NSIS)
```

Chạy thử khi phát triển: `pnpm --filter @library/server dev` (cổng 48130, dữ liệu theo `LB_DATA_DIR`) và `pnpm --filter @library/web dev` (Vite proxy `/api`).

Cấu trúc:

| Thư mục | Nội dung |
|---|---|
| `apps/server` | Fastify + node:sqlite, nghiệp vụ trong `src/application`, HTTP trong `src/http` |
| `apps/web` | React + Vite + Tailwind; quầy mượn trả `src/pages/Circulation.tsx`, phiếu mượn `src/pages/Loan*.tsx` |
| `packages/shared` | Tiền tệ số nguyên, ISBN, hạn trả, phí quá hạn, khóa thẻ (`library.ts`), VietQR, phân quyền, i18n, schema zod |
| `launcher` | Launcher C# .NET Framework 4.8 (khay hệ thống, chạy server ẩn, mở Edge `--app`) |
| `installer` | Script NSIS |
| `docs` | Mô tả sản phẩm, đặc tả (BR-xx), kế hoạch, kiến trúc, ADR, hướng dẫn |

## Giấy phép

Copyright © HOLO Library contributors. Phát hành theo [GNU GPL v3 hoặc mới hơn](LICENSE). Phần mềm cung cấp "nguyên trạng", không bảo hành. Các thành phần bên thứ ba giữ giấy phép riêng (xem `THIRD_PARTY_LICENSES.txt` trong bản phát hành).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Library được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
