# 01 · Mô tả sản phẩm — HOLO Library

**HOLO Library** — phần mềm quản lý **thư viện nhỏ, tiệm cho thuê sách, phòng đọc** (trường học, cộng đồng,
quán cà phê sách, tiệm truyện tranh). Từ danh mục đầu sách theo ISBN, mã vạch và vị trí kệ của từng bản, thẻ
bạn đọc theo hạng (phí thường niên, hạn thẻ, số sách tối đa), mượn / trả / gia hạn nhanh bằng quét mã, đặt giữ
sách đang được mượn theo hàng chờ, phí quá hạn theo ngày, khóa mượn khi quá hạn hoặc còn nợ, hỏng / mất và bồi
thường, cọc, tới kiểm kê kho sách, chuyển kệ, thanh lý và báo cáo lượt đọc, sách phổ biến, doanh thu.

Thuộc bộ sản phẩm HOLO (dựng từ khuôn HOLO Costume): chạy **offline trên một máy Windows** hoặc **trên VPS**
(nhiều máy / điện thoại qua mạng), giao diện Việt / Anh, sáng / tối, mã nguồn mở GPL-3.0-or-later.

## Khái niệm chính

| Khái niệm | Ý nghĩa | Bảng |
|---|---|---|
| **Đầu sách** | Một tác phẩm / ấn bản: mã `S00001`, ISBN 10/13 (kiểm chữ số kiểm tra, không trùng), tên, tác giả, thể loại, NXB, năm, ngôn ngữ, giá bìa, phí thuê mỗi lượt (0 = miễn phí), cọc mỗi cuốn, ngừng cho mượn | `titles` |
| **Bản sách** | Từng cuốn vật lý: mã vạch riêng `S00001-01` (in nhãn Code 128), chi nhánh, kệ, tình trạng (mới / tốt / khá / cũ), giá nhập, trạng thái: trên kệ / đang mượn / giữ chờ / đang sửa / mất / ngừng / thanh lý | `copies`, `copy_events` |
| **Hạng thẻ** | Quy định mượn: phí thường niên, thời hạn thẻ (tháng), số sách tối đa đang mượn, số ngày mượn, số lần gia hạn, có thu cọc không, giảm phí thuê, phí quá hạn / cuốn / ngày | `card_tiers` |
| **Bạn đọc & thẻ** | Hồ sơ (mã thẻ `BD00001`, SĐT, giấy tờ, trường / cơ quan), hạng thẻ, hạn thẻ, khóa thẻ có lý do, công nợ | `customers`, `card_fees`, `customer_ledger_entries` |
| **Phiếu mượn** | Một bạn đọc, nhiều cuốn; mỗi cuốn có hạn trả, số lần gia hạn, trạng thái riêng (đang mượn / đã trả / mất). Phiếu: đang mượn → đã trả sách (chờ quyết toán) → đã quyết toán | `loans`, `loan_items` |
| **Phụ phí, thu chi** | Phí quá hạn, bồi thường hỏng / mất, phí khác, điều chỉnh; sổ tiền: thu cọc, cấn cọc, hoàn cọc, thu, hoàn, ghi nợ | `loan_charges`, `loan_payments` |
| **Đặt giữ** | Hàng chờ theo đầu sách khi hết bản trên kệ; bản được trả sẽ giữ cho người đầu hàng trong số ngày cài đặt | `reservations` |
| **Kiểm kê** | Phiên quét mã từng bản trên kệ của một chi nhánh (có thể giới hạn dãy kệ), so với sổ: đủ / thiếu / sai kệ / ngoài danh sách | `inventory_counts`, `inventory_scans` |
| **Thanh lý** | Bán bản sách cũ, tiền vào ca | `copy_sales` |

Số chứng từ theo ngày: `PM-` phiếu mượn, `PT-` phiếu thu (cọc, phí, phí thẻ), `PC-` phiếu chi (hoàn), `CT-`
cấn trừ / ghi nợ, `TN-` thu nợ, `TL-` thanh lý, `KK-` kiểm kê.

## Người dùng & vai trò

| Vai trò | Làm được |
|---|---|
| **Chủ thư viện** (admin) | Toàn quyền: người dùng, cài đặt, chi nhánh, sao lưu / khôi phục |
| **Quản lý** | Như thủ thư, thêm: khóa / mở thẻ, thanh lý, điều chỉnh phiếu đã quyết toán, công nợ, báo cáo, duyệt PIN (giảm giá vượt hạn mức, cho mượn khi thẻ chưa đủ điều kiện) |
| **Thủ thư** | Quầy mượn trả, gia hạn, đặt giữ, bạn đọc, cấp / gia hạn thẻ, thu tiền, ca |
| **Nhân viên kho sách** | Đầu sách, bản sách, in nhãn, chuyển kệ, kiểm kê; không cho mượn, không thu tiền |

Nhân viên gắn một chi nhánh chỉ thấy bản sách, phiếu mượn, đặt giữ, kiểm kê của chi nhánh đó.

## Một ngày ở quầy

1. Mở ca. Bạn đọc mới: thêm hồ sơ, **cấp thẻ** theo hạng, thu phí thường niên (in phiếu thu phí thẻ).
2. **Cho mượn**: quét thẻ bạn đọc → quét mã vạch từng cuốn → phần mềm báo hạn trả, phí thuê, cọc, lý do không
   cho mượn (thẻ hết hạn, quá hạn, còn nợ, vượt số cuốn, đã mượn cùng đầu sách, sách đang giữ cho người khác)
   → quản lý duyệt PIN nếu cần → in phiếu mượn có nội quy.
3. **Trả / gia hạn**: quét mã cuốn sách → trả (bình thường / hỏng / mất, bạn đọc xác nhận bồi thường) hoặc gia
   hạn (khi chưa quá hạn, chưa hết lượt và không ai chờ). Trả đủ và không còn tiền → phiếu tự đóng.
4. Sách có người đặt giữ khi trả về được **giữ cho người đầu hàng chờ**; Tổng quan hiện danh sách chờ lấy.
5. **Nhắc hạn**: danh sách cuốn sắp đến hạn / quá hạn, gọi điện hoặc nhắn tin rồi ghi đã nhắc.
6. Cuối ca: kết ca, đếm tiền mặt, in phiếu kết ca.

Định kỳ: **kiểm kê** từng dãy kệ, **chuyển kệ / chi nhánh**, **thanh lý** sách cũ, xem **báo cáo**.

## Ngoài phạm vi bản 0.1
- Mượn liên thư viện, OPAC công khai cho bạn đọc tự tra và đặt giữ.
- Biên mục MARC21 / Z39.50, nhập danh mục từ nguồn ngoài.
- Gửi SMS / Zalo / email nhắc hạn tự động (bản 0.1 chỉ liệt kê và ghi đã nhắc).
- Cổng tự mượn trả (kiosk), RFID.
