# Hướng dẫn trong ứng dụng (Product Tour / Onboarding)

Module `apps/web/src/onboarding/` chỉ cho người dùng từng bước ngay trên màn hình. Module gồm:

- tour Chào mừng;
- checklist người mới;
- tour theo từng màn;
- trang **Hướng dẫn** để xem lại;
- khung **Có gì mới** theo số phiên bản.

Module chép từ HOLO POS (`D:/ai_code/pos_local`, bản gốc). Bản chép gần nhất là HOLO Costume, cùng khuôn với
HOLO Library. Chỉ phần riêng của thư viện được sửa.

## Nguyên tắc

- **Không đụng luồng nghiệp vụ.** Không sửa server, API, service hay DB. Trong giao diện chỉ thêm:
  - thuộc tính `data-tour="..."` vào JSX;
  - `OnboardingProvider`, bọc một lần ở `App.tsx`;
  - mục menu **Hướng dẫn** và nút ❓;
  - thẻ bật/tắt trong Cài đặt, checklist ở Tổng quan.
- **Lỗi không lan ra app.**
  - Mọi thành phần của module nằm trong ranh giới lỗi riêng (`Boundary.tsx`), bộ chạy tour bọc `try/catch`.
  - Không tìm thấy phần tử của một bước thì bỏ qua bước đó. Bộ chạy chờ tối đa 5 giây, bước có điều kiện thì
    1,2 giây.
  - Lỗi khác thì dừng tour, app vẫn chạy bình thường.
- **Chạy offline.** Driver.js (MIT) cài qua npm, đóng gói cùng app, không dùng CDN.
- **Lưu trên máy.**
  - Trạng thái lưu ở `localStorage`, khóa `holo.onb.v1:library:<storeId>:<userId>`: tour đã xem, sự kiện,
    checklist thu gọn hay ẩn, công tắc, phiên bản đã thấy.
  - Không lưu gì trên server.
- **Lọc theo quyền.**
  - Tour khai báo `perms`, theo quyền của menu trong `packages/shared/src/permissions.ts`.
  - Mỗi vai trò chỉ thấy tour của màn mình được dùng.
  - Checklist chỉ hiện cho người có `settings.manage`, tức chủ thư viện.
  - Màn Thiết lập lần đầu và Đăng nhập nằm ngoài Provider nên không bao giờ có tour.
- **Tắt được.**
  - Cài đặt > Hướng dẫn (hoặc trang Hướng dẫn) có công tắc, lưu theo tài khoản trên máy đó.
  - Tắt hẳn khi build: `VITE_HOLO_ONBOARDING=off pnpm build`. Trang Hướng dẫn vẫn còn phần chữ.

## Thành phần

| File | Vai trò |
| --- | --- |
| `adapter.ts` | **Chỗ nối duy nhất với app**: mã app (`library`), tên, số phiên bản, tài khoản đang đăng nhập (`useAccount`), gọi API (`apiGet`), ngôn ngữ, màn không hiện gì (`/print/`), đường dẫn trang Hướng dẫn, văn bản `docs/user-guide/HUONG-DAN-NHANH.txt`. |
| `tours/index.ts` | **Nội dung**: danh sách tour (`TOURS`), hành trình (`JOURNEYS`), checklist (`CHECKLIST`), quyền thấy checklist. Chỉ là dữ liệu. |
| `facts.ts` | Dữ kiện cho checklist, đọc từ API GET có sẵn. |
| `i18n.en.ts`, `i18n.ts` | Bản dịch tiếng Anh của module. Khóa là câu tiếng Việt gốc. Câu thiếu thì tra từ điển chung, không có nữa thì giữ tiếng Việt. |
| `types.ts`, `storage.ts`, `registry.ts`, `version.ts`, `dom.ts`, `engine.ts`, `Provider.tsx`, `components.tsx`, `Boundary.tsx`, `context.ts`, `index.ts`, `onboarding.css` | Lõi, giống hệt HOLO POS. `Provider.tsx` › `routeEvent` ghi sự kiện `print:loan`, `print:labels`, `visit:/reports`. |
| `onboarding.test.ts` | Unit test và kiểm tra tĩnh: mọi `data-tour` mà tour dùng phải có trong mã nguồn. |
| `scripts/tour-e2e.ts` | Playwright trên app đang chạy, máy tính và điện thoại (chi tiết ở mục Kiểm thử). |

## Hành trình đầy đủ

`journey-full` đi qua các màn theo thứ tự nghiệp vụ thư viện:

Tổng quan → Cài đặt thư viện → Hạng thẻ → Đầu sách → Bản sách & kệ → Bạn đọc & thẻ → Quầy mượn trả →
Phiếu mượn → Đặt giữ sách → Kiểm kê → Ca làm việc → Báo cáo.

Màn tài khoản không có quyền bị bỏ khỏi chuỗi:

| Vai trò | Các màn |
| --- | --- |
| Chủ thư viện | Tổng quan → Cài đặt thư viện → Hạng thẻ → Đầu sách → Bản sách & kệ → Bạn đọc & thẻ → Quầy mượn trả → Phiếu mượn → Đặt giữ sách → Kiểm kê → Ca làm việc → Báo cáo |
| Quản lý | như chủ thư viện, trừ Cài đặt thư viện |
| Thủ thư | Tổng quan → Hạng thẻ → Đầu sách → Bản sách & kệ → Bạn đọc & thẻ → Quầy mượn trả → Phiếu mượn → Đặt giữ sách → Kiểm kê → Ca làm việc |
| Nhân viên kho sách | Tổng quan → Hạng thẻ → Đầu sách → Bản sách & kệ → Bạn đọc & thẻ → Phiếu mượn → Đặt giữ sách → Kiểm kê |

**Điều khiển trong hành trình**

- Bước cuối mỗi màn có nút **Tiếp: <màn kế> →**.
- **Trước** ở bước đầu màn quay về bước cuối màn trước.
- **Bỏ qua** hoặc ✕ dừng cả hành trình.
- Bộ đếm có dạng **Màn x/y · Bước a/b**. Bước bị bỏ (chưa mở phiếu, chưa bấm thẻ Trả) không tính vào bộ đếm.

**Bước cần người dùng thao tác**

Các bước dưới đây dùng `advanceWhen: { appear }`, không dùng `{ route }`: đổi đường dẫn xảy ra trước khi dữ
liệu tải xong. Bước kế của mỗi chỗ là `optional`.

- **Quầy mượn trả:** bước "Trả / gia hạn" chờ người dùng bấm thẻ *Trả / gia hạn* (`appear: 'return-scan'`).
- **Phiếu mượn:** bước "Mở một phiếu" chờ nội dung phiếu hiện ra (`appear: 'loan-items'`). Các bước sau đó: sách
  trong phiếu, phụ phí, tiền và quyết toán.
- **Đầu sách** và **Bạn đọc:** chờ form thêm mới hiện ra (`title-form`, `reader-form`).

**Tự hiện và tiếp tục**

- Hành trình tự hiện khoảng 1 giây sau khi chủ thư viện (`autoStartRoles: ['admin']`) đăng nhập lần đầu.
- Đóng giữa chừng cũng tính là đã xem, nhưng chỗ dừng được lưu lại.
- Trang Hướng dẫn có **Xem toàn bộ từ đầu** / **Tiếp tục từ chỗ dừng**.
- Nút ❓ có **Từ màn này đến hết** / **Chỉ màn này**.
- Bước không có `target` hiện thành hộp giữa màn hình, có nền mờ phía sau.

## Checklist 6 việc

Checklist ở Tổng quan và trang Hướng dẫn. Việc có dữ liệu thì tính từ dữ liệu thật, không đếm lượt bấm:

| Việc | Xong khi |
| --- | --- |
| Thông tin thư viện | đã có SĐT hoặc địa chỉ (`GET /settings`) |
| Thêm đầu sách đầu tiên | `GET /titles?limit=1` có kết quả |
| Thêm bạn đọc đầu tiên | `GET /readers?limit=1` có kết quả |
| Cho mượn cuốn sách đầu tiên | `GET /loans?limit=1` có kết quả |
| In nhãn mã vạch | sự kiện `print:labels` hoặc `print:loan`, hoặc đã xem tour In |
| Xem báo cáo | sự kiện `visit:/reports` |

## Thêm một tour

1. Gắn `data-tour="ten-moi"` vào phần tử trong JSX.
   - `Button` chuyển tiếp thuộc tính lạ, nên gắn thẳng được.
   - `Card`, `Table`, `Tabs`, `Modal` (`components/ui.tsx`) nhận thuộc tính `tour="ten-moi"`.
   - `Table` gắn tên vào cả bố cục điện thoại và máy tính; bộ chạy lấy phần tử **đang hiện**.
2. Thêm `TourDef` vào `tours/index.ts`.
   - Có `screen` nếu tour nằm trong hành trình.
   - Bước đầu có `route`.
   - Thêm id vào `FULL_JOURNEY.tourIds`, đúng chỗ theo thứ tự nghiệp vụ.
3. Thêm bản dịch tiếng Anh vào `i18n.en.ts`; test báo câu thiếu.
4. Chạy `TZ=UTC pnpm test`, rồi chạy `scripts/tour-e2e.ts` trên app đang chạy.

**Tour Có gì mới** cho bản mới: thêm `TourDef` có `whatsNewVersion: 'x.y.z'`. Bản 0.1.0 là bản đầu tiên nên
chưa có tour loại này.

## Kiểm thử

```bash
TZ=UTC pnpm test && pnpm typecheck && pnpm lint && pnpm build

# Trên app đang chạy (Edge có sẵn; tài khoản thử, dữ liệu thử — không dùng dữ liệu thật):
LB_E2E_URL=http://127.0.0.1:<cổng> LB_E2E_USER=<chủ> LB_E2E_PASS=<mk> \
LB_E2E_USER2=<thủ thư> LB_E2E_PASS2=<mk> LB_E2E_SHOTS=./tour-shots node scripts/tour-e2e.ts
```

Kịch bản e2e chạy trên máy tính (1366×800) và điện thoại (390×844):

- mở từng màn của từng tour, kiểm phần tử `data-tour` có trên màn hình;
- chạy hết từng tour;
- chạy hành trình từ đầu: đúng thứ tự màn theo quyền, đúng "Màn x/y";
- "Trước" ở màn 2 quay về màn 1;
- "Bỏ qua" dừng hành trình, rồi "Tiếp tục từ chỗ dừng" mở đúng bước;
- ❓ > "Từ màn này đến hết" ở một màn giữa;
- **mở bản ghi thật**: bấm một phiếu mượn, bước kế phải chỉ vào nội dung phiếu; bấm thẻ Trả / gia hạn, bước kế
  phải chỉ vào ô quét sách trả.

Kịch bản chỉ ghi một việc vào dữ liệu: mở ca nếu chưa có ca.

## Giới hạn hiện tại

- Trạng thái lưu theo máy. Đổi máy hoặc trình duyệt thì hành trình hiện lại.
- Chưa có tour cho Nhắc hạn trả, Chi nhánh, Người dùng, Sao lưu. Nút ❓ ở các màn đó mở trang Hướng dẫn.
- Hướng dẫn dạng chữ chỉ có tiếng Việt.
