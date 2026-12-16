# 02 · Đặc tả quy tắc nghiệp vụ — HOLO Library

Mỗi quy tắc có mã `BR-xx`; test đặt tên theo mã: `tests/library.test.ts` (qua HTTP, máy chủ thật trên CSDL
tạm) và `packages/shared/src/library.test.ts` (hàm tính thuần). Tiền là số nguyên đồng; thời gian lưu ms UTC,
ngày / hạn trả tính theo múi giờ thư viện (cài đặt lúc thiết lập).

## Danh mục

**BR-01 Đầu sách, ISBN.** ISBN nhập 10 hoặc 13 chữ số (bỏ dấu gạch, khoảng trắng), kiểm chữ số kiểm tra
(ISBN-10 mod 11, cho phép X; ISBN-13 mod 10). Không trùng ISBN trong một thư viện. Mã đầu sách tự sinh
`S00001` nếu để trống, không trùng. Đầu sách `ngừng cho mượn` không cho mượn và không đặt giữ.

**BR-02 Bản sách, mã vạch, vị trí kệ.** Mỗi bản có mã riêng; mặc định `<mã đầu sách>-NN` tăng dần, có thể
nhập mã nhãn có sẵn (chuẩn hóa chữ hoa, không trùng). Quét / gõ mã tìm được bản (`/copies/by-code`). Nhập
nhiều bản một lúc, in nhãn Code 128 kèm tên sách và kệ. Mọi thay đổi bản sách ghi `copy_events`.

## Bạn đọc & thẻ

**BR-03 Thẻ bạn đọc, phí thường niên.** Cấp thẻ theo hạng: thu phí thường niên vào ca đang mở (phiếu `PT-`),
hạn thẻ = hôm nay + số tháng của hạng (cuối ngày). Gia hạn cộng dồn từ hạn cũ nếu thẻ còn hạn, từ hôm nay nếu
đã hết hạn; đổi hạng tính như gia hạn theo hạng mới. Gửi lại cùng `clientKey` chỉ ghi một lần. Bạn đọc chưa có
thẻ không được mượn.

**BR-04 Khóa thẻ.** Lý do không cho mượn / gia hạn / đặt giữ:
- *Khóa tay* (quản lý khóa, bắt buộc lý do): chặn cứng, **không** duyệt vượt được.
- *Chưa có thẻ*: chặn cứng.
- *Thẻ hết hạn*, *có sách quá hạn hơn `lockOverdueDays` ngày*, *nợ lớn hơn `lockDebtMinor`*: tạm khóa
  mượn; quản lý có quyền `loans.waive` duyệt bằng PIN thì được mượn, ghi nhật ký lý do duyệt.
Nợ = công nợ bạn đọc + tiền còn phải thu của các phiếu đã trả sách chưa quyết toán.

## Mượn, gia hạn, đặt giữ

**BR-05 Số sách tối đa, không mượn trùng đầu sách.** Số cuốn đang mượn sau khi mượn không vượt `maxLoans`
của hạng (vượt cần duyệt PIN). Một bạn đọc không mượn cùng lúc hai bản của một đầu sách (chặn cứng).

**BR-06 Mượn bằng quét mã, hạn trả.** Chỉ mượn bản *trên kệ* cùng chi nhánh, hoặc bản *giữ chờ* đúng cho bạn
đọc đó. Hạn trả = cuối ngày (23:59:59 theo múi giờ thư viện) của hôm nay + `loanDays`. Phí thuê mỗi cuốn =
phí thuê đầu sách trừ giảm theo hạng. Hạng yêu cầu cọc: thu cọc theo đầu sách khi mượn, chưa thu cần duyệt.
Bản chuyển *đang mượn*; gửi lại cùng `clientKey` trả về phiếu đã tạo.

**BR-07 Gia hạn.** Gia hạn từng cuốn khi: chưa quá hạn, chưa hết `maxRenewals`, **không có ai đang chờ đặt
giữ** đầu sách đó, thẻ không bị chặn (BR-04). Hạn mới = max(hôm nay, hạn cũ) + `loanDays`; cộng thêm phí thuê
một lượt.

**BR-08 Đặt giữ, hàng chờ.** Chỉ đặt khi không còn bản trên kệ ở chi nhánh nhận; không đặt khi đang mượn hoặc
đã đặt đầu sách đó; số đặt giữ đang chờ không vượt `maxLoans`. Khi một bản được trả về (hoặc bỏ giữ), bản đó
chuyển *giữ chờ* cho người đầu hàng (theo thời điểm đặt), hạn lấy = `holdDays` ngày. Bản giữ chờ chỉ người đó
mượn được. Quá hạn lấy thì đặt giữ *quá hạn lấy*, bản chuyển cho người kế tiếp hoặc về kệ (chạy định kỳ và khi
mở danh sách). Hủy đặt giữ bắt buộc lý do.

## Trả sách & tiền

**BR-09 Phí quá hạn theo ngày.** Trễ không quá `graceMinutes` không tính phí. Quá thì số ngày = làm tròn lên
theo 24 giờ, phí = số ngày × phí quá hạn / ngày của hạng (chốt lúc mượn), mỗi cuốn tối đa giá bìa nếu bật
`lateFeeCapToPrice`.

**BR-10 Trả từng cuốn.** Trả một phần thì phiếu vẫn *đang mượn*. Trả đủ: không còn tiền phải thu / hoàn thì
phiếu tự *đã quyết toán*, còn thì *đã trả sách* chờ quyết toán. Bản trả về lên kệ hoặc giữ cho người đặt
(BR-08).

**BR-11 Hỏng / mất, bồi thường.** Trả *hỏng*: phí bồi thường do thủ thư nhập (không vượt giá bìa), bản chuyển
*đang sửa*. *Mất*: mặc định giá bìa, bản chuyển *mất*. Có khoản bồi thường thì bắt buộc `customerConfirmed`
(bạn đọc đồng ý).

**BR-12 Quyết toán, cọc, công nợ.** Quyết toán: cấn cọc vào khoản còn phải thu, hoàn phần cọc dư, thu thêm
hoặc ghi công nợ; chỉ khi đã trả đủ sách mới hoàn cọc. Thu nợ riêng (`TN-`) không vượt số nợ. Mọi thu chi cần
ca đang mở.

## Kiểm soát chung

**BR-13 Chống gửi trùng khi mất kết nối.** Mọi thao tác ghi (mượn, trả, gia hạn, thu tiền, cấp thẻ, quyết
toán, thanh lý…) mang `clientKey` / `Idempotency-Key`; gửi lại cùng khóa trả kết quả cũ, không ghi lần hai.

**BR-14 Lý do và hạn mức giảm giá.** Giảm giá bắt buộc lý do, không lớn hơn phí thuê; vượt hạn mức theo vai
trò (% và số tiền mỗi phiếu, cài đặt) cần người có quyền `loans.discount` duyệt PIN. Sửa / hủy phụ phí /
khóa thẻ / chuyển kệ / đổi trạng thái / thanh lý / hủy đặt giữ bắt buộc lý do; nhật ký ghi người, thời điểm,
lý do.

**BR-15 Điều chỉnh sau quyết toán.** Phiếu *đã quyết toán* không sửa; chỉ thêm chứng từ điều chỉnh (có lý do,
quyền `loans.adjust` hoặc duyệt PIN), phiếu mở lại *đã trả sách* để thu / hoàn phần chênh.

## Kho sách

**BR-16 Kiểm kê.** Mỗi chi nhánh một phiên mở; có thể chỉ kiểm dãy kệ theo tiền tố. Quét: *đủ*, *sai kệ*
(kệ quét khác sổ), *đã quét rồi*, *đang cho mượn*, *chi nhánh khác*, *đã mất / ngừng / thanh lý*, *ngoài dãy
kệ*. Chốt (có ghi chú): tùy chọn sửa kệ theo vị trí quét, đánh dấu *mất* các bản thiếu (lý do kiểm kê); bản
đã báo mất mà quét thấy tự về kệ.

**BR-17 Chuyển vị trí, trạng thái bản sách.** Chuyển kệ / chi nhánh nhiều bản một lúc, bắt buộc lý do; chỉ
bản trên kệ mới chuyển chi nhánh. Không đổi trạng thái bản đang mượn hoặc đang giữ chờ (trả / hủy đặt giữ
trước).

**BR-18 Thanh lý.** Bán bản sách không đang mượn / giữ chờ: giá bán, người mua, hình thức, lý do; tiền vào ca
(phiếu `TL-`), bản chuyển *đã thanh lý*, tính vào doanh thu kỳ.

**BR-19 Nhắc hạn.** Danh sách cuốn quá hạn và đến hạn trong `remindDays` ngày tới, kèm SĐT, số ngày quá hạn,
phí tạm tính; ghi *đã nhắc* (kênh gọi điện / SMS / khác) theo phiếu.

**BR-20 Báo cáo, phân quyền.** Báo cáo: sách đang mượn, quá hạn, sách phổ biến (lượt mượn, số bạn đọc, gia
hạn, người chờ), theo thể loại, doanh thu theo ngày (phiếu mượn ghi nhận khi trả đủ sách; phí thẻ và thanh lý
ghi nhận khi thu), phí thẻ, thanh lý, công nợ; xuất Excel / CSV theo ngôn ngữ. Quyền theo vai trò (nhân viên
kho không cho mượn, không thu tiền) và theo chi nhánh của người dùng.

## Ca làm việc
Ca chung cho thư viện: tiền đầu ca + thu cọc / phí thuê / phụ phí / phí thẻ / thanh lý / thu nợ tiền mặt − hoàn
cọc / hoàn tiền mặt = tiền mặt dự kiến; kết ca nhập tiền đếm thực tế, chênh lệch ghi lại.
