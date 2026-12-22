// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Library. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.en.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Library',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, quầy mượn trả và danh sách việc cần làm.',
  routes: ['/'],
  steps: [
    {
      route: '/',
      title: 'Chào mừng đến HOLO Library',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn chính, từ cài đặt thư viện, đầu sách, bạn đọc tới mượn trả và báo cáo. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Các màn được chia theo nhóm: Mượn trả, Kho sách, Quản trị. Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'bottom',
    },
    {
      target: 'nav-circulation',
      device: 'desktop',
      optional: true,
      title: 'Quầy mượn trả (F1)',
      body: 'Bấm đây hoặc phím F1 ở bất kỳ đâu để cho mượn, nhận trả và gia hạn sách.',
      side: 'bottom',
    },
    {
      target: 'dashboard-stats',
      optional: true,
      title: 'Hôm nay có gì',
      body: 'Số sách đang cho mượn, bản sách trên kệ, sách quá hạn và doanh thu hôm nay. Bên dưới là danh sách sách quá hạn và sách đặt giữ đã về chờ bạn đọc lấy.',
      side: 'bottom',
    },
    {
      target: 'onb-checklist',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thư viện). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const storeInfo: TourDef = {
  id: 'store-info',
  title: 'Thông tin thư viện và quy định mượn trả',
  screen: 'Cài đặt thư viện',
  summary: 'Tên, số điện thoại, địa chỉ, nội quy in trên phiếu, quy định mượn trả.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-store',
      route: '/settings',
      title: 'Thông tin thư viện',
      body: 'Điền số điện thoại, địa chỉ. Các thông tin này được in trên phiếu mượn, phiếu thu phí thẻ.',
      side: 'bottom',
    },
    {
      target: 'settings-rules',
      title: 'Nội quy và in ấn',
      body: 'Nội quy thư viện in trên phiếu mượn, khổ giấy in. Để trống sẽ dùng nội quy mẫu; hãy tự rà soát cho phù hợp với thư viện.',
      side: 'top',
    },
    {
      target: 'settings-bank',
      optional: true,
      title: 'Nhận chuyển khoản VietQR',
      body: 'Nhập ngân hàng và số tài khoản để hiện mã VietQR khi thu phí thẻ, phí thuê, tiền phạt.',
      side: 'top',
    },
    {
      target: 'settings-loan-rules',
      optional: true,
      title: 'Quy định mượn trả',
      body: 'Thời gian ân hạn, số ngày giữ sách đặt trước, ngưỡng quá hạn và nợ thì khóa mượn, nhắc hạn trước mấy ngày. Số cuốn, số ngày mượn, phí quá hạn đặt theo hạng thẻ.',
      side: 'top',
    },
    {
      target: 'settings-save',
      title: 'Lưu cài đặt',
      body: 'Bấm "Lưu cài đặt" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const tiers: TourDef = {
  id: 'tiers',
  title: 'Hạng thẻ bạn đọc',
  screen: 'Hạng thẻ',
  summary: 'Phí thường niên, số cuốn, số ngày mượn, số lần gia hạn, cọc, phí quá hạn mỗi ngày.',
  routes: ['/tiers'],
  perms: ['readers.read'],
  steps: [
    {
      target: 'tiers-list',
      route: '/tiers',
      title: 'Quy định theo hạng thẻ',
      body: 'Mỗi hạng thẻ (thường, VIP, thiếu nhi...) có phí thường niên, thời hạn thẻ, số cuốn mượn cùng lúc, số ngày mượn, số lần gia hạn, tiền cọc và phí quá hạn mỗi ngày.',
      side: 'top',
    },
    {
      target: 'tiers-add',
      optional: true,
      title: 'Thêm hạng thẻ',
      body: 'Bấm "Thêm hạng thẻ" để tạo hạng mới. Sửa hạng không ảnh hưởng các phiếu đã mượn.',
      side: 'bottom',
    },
  ],
};

const titles: TourDef = {
  id: 'titles',
  title: 'Đầu sách',
  screen: 'Đầu sách',
  summary: 'Thêm đầu sách theo ISBN, tác giả, thể loại; giá bìa, phí thuê, tiền cọc; đặt giữ khi hết bản.',
  routes: ['/titles'],
  perms: ['catalog.read'],
  steps: [
    {
      target: 'titles-add',
      route: '/titles',
      optional: true,
      title: 'Thêm đầu sách',
      body: 'Bấm "Thêm đầu sách" để mở form. Hướng dẫn sẽ tự đi tiếp khi form hiện ra.',
      side: 'bottom',
      advanceWhen: { appear: 'title-form' },
    },
    {
      target: 'title-form',
      optional: true,
      title: 'Thông tin đầu sách',
      body: 'Nhập tên sách, ISBN, tác giả, thể loại, nhà xuất bản; giá bìa, phí thuê mỗi lượt và cọc mỗi cuốn nếu có. Bấm Lưu khi xong.',
      side: 'top',
    },
    {
      target: 'titles-filter',
      title: 'Tìm và lọc',
      body: 'Tìm theo tên sách, tác giả, ISBN, mã đầu sách; lọc theo thể loại.',
      side: 'bottom',
    },
    {
      target: 'titles-list',
      title: 'Bản sách và đặt giữ',
      body: 'Bấm một đầu sách để xem các bản sách, thêm bản sách mới (mỗi bản một mã vạch) và đặt giữ cho bạn đọc khi đã hết bản trên kệ.',
      side: 'top',
    },
  ],
};

const copies: TourDef = {
  id: 'copies',
  title: 'Bản sách, kệ và nhãn mã vạch',
  screen: 'Bản sách & kệ',
  summary: 'Mỗi cuốn một mã vạch, vị trí kệ, tình trạng; in nhãn, chuyển kệ, thanh lý.',
  routes: ['/copies'],
  perms: ['catalog.read'],
  steps: [
    {
      target: 'copies-filter',
      route: '/copies',
      title: 'Tìm bản sách',
      body: 'Tìm theo mã vạch, tên sách, kệ; lọc theo trạng thái (trên kệ, đang cho mượn, giữ chờ, đang sửa, đã mất...).',
      side: 'bottom',
    },
    {
      target: 'copies-list',
      title: 'Danh sách bản sách',
      body: 'Đánh dấu các dòng để in nhãn hoặc chuyển kệ. Bấm một bản để xem lịch sử mượn, sửa tình trạng hoặc thanh lý.',
      side: 'top',
    },
    {
      target: 'copies-labels',
      optional: true,
      title: 'In nhãn mã vạch',
      body: 'In nhãn mã vạch cho các bản đã chọn để dán vào gáy sách; quầy mượn trả quét mã này.',
      side: 'bottom',
    },
  ],
};

const readers: TourDef = {
  id: 'readers',
  title: 'Bạn đọc và thẻ',
  screen: 'Bạn đọc & thẻ',
  summary: 'Thêm bạn đọc, cấp và gia hạn thẻ, khóa thẻ, thu nợ.',
  routes: ['/readers'],
  perms: ['readers.read'],
  steps: [
    {
      target: 'readers-add',
      route: '/readers',
      optional: true,
      title: 'Thêm bạn đọc',
      body: 'Bấm "Thêm bạn đọc" để mở form. Hướng dẫn sẽ tự đi tiếp khi form hiện ra.',
      side: 'bottom',
      advanceWhen: { appear: 'reader-form' },
    },
    {
      target: 'reader-form',
      optional: true,
      title: 'Thông tin bạn đọc',
      body: 'Nhập họ tên, số điện thoại, năm sinh, CCCD hoặc thẻ học sinh, trường / cơ quan. Sau khi lưu, mở bạn đọc để cấp thẻ theo hạng và thu phí thẻ.',
      side: 'top',
    },
    {
      target: 'readers-filter',
      title: 'Tìm bạn đọc',
      body: 'Tìm theo mã thẻ, tên, số điện thoại, giấy tờ; lọc theo trạng thái thẻ (hiệu lực, hết hạn, đang khóa, sắp hết hạn) và hạng thẻ.',
      side: 'bottom',
    },
    {
      target: 'readers-list',
      title: 'Hồ sơ bạn đọc',
      body: 'Bấm một bạn đọc để cấp, gia hạn thẻ, khóa thẻ (ghi lý do), thu nợ và xem lịch sử mượn, đặt giữ.',
      side: 'top',
    },
  ],
};

const circulation: TourDef = {
  id: 'circulation',
  title: 'Cho mượn và nhận trả sách',
  screen: 'Quầy mượn trả',
  summary: 'Quét thẻ bạn đọc, quét sách, xác nhận phiếu mượn; nhận trả, gia hạn, tính phí quá hạn.',
  routes: ['/circulation'],
  perms: ['loans.create'],
  steps: [
    {
      target: 'circ-reader',
      route: '/circulation',
      optional: true,
      title: '1. Bạn đọc',
      body: 'Quét hoặc gõ mã thẻ, tìm theo tên, số điện thoại; cấp thẻ hoặc gia hạn thẻ ngay tại đây. Thẻ hết hạn, có sách quá hạn, đang nợ cần quản lý duyệt bằng PIN; thẻ bị khóa không cho mượn.',
      side: 'bottom',
    },
    {
      target: 'circ-scan',
      optional: true,
      title: '2. Quét sách',
      body: 'Quét mã vạch từng cuốn. Phần mềm kiểm tra số cuốn tối đa theo hạng thẻ và sách đang giữ cho người khác.',
      side: 'top',
    },
    {
      target: 'circ-confirm',
      optional: true,
      title: '3. Xác nhận phiếu mượn',
      body: 'Xem hạn trả, phí thuê, tiền cọc; thu tiền ngay bằng tiền mặt, chuyển khoản hoặc thẻ rồi xác nhận. Phiếu mượn in được ngay.',
      side: 'top',
    },
    {
      target: 'circulation-tabs',
      title: 'Trả / gia hạn',
      body: 'Bấm thẻ "Trả / gia hạn" khi bạn đọc mang sách tới trả. Hướng dẫn sẽ tự đi tiếp khi màn trả sách hiện ra.',
      side: 'bottom',
      advanceWhen: { appear: 'return-scan' },
    },
    {
      target: 'return-scan',
      optional: true,
      title: 'Quét sách trả',
      body: 'Quét mã vạch cuốn sách: phiếu mượn tự mở. Chọn tình trạng (bình thường, hư hỏng, mất), phí quá hạn tự tính theo hạng thẻ; gia hạn nếu còn lượt. Sách có người đặt giữ sẽ được giữ lại cho họ.',
      side: 'bottom',
    },
  ],
};

const loans: TourDef = {
  id: 'loans',
  title: 'Phiếu mượn, phí phạt và quyết toán',
  screen: 'Phiếu mượn',
  summary: 'Tìm phiếu, mở phiếu để gia hạn, nhận trả, thêm phí, thu tiền và quyết toán.',
  routes: ['/loans'],
  perms: ['loans.read'],
  steps: [
    {
      target: 'loans-filter',
      route: '/loans',
      title: 'Tìm phiếu mượn',
      body: 'Tìm theo số phiếu, mã thẻ, tên bạn đọc, mã vạch, tên sách; lọc theo trạng thái (đang mượn, chờ quyết toán, đã quyết toán), sách quá hạn, sắp đến hạn.',
      side: 'bottom',
    },
    {
      target: 'loans-list',
      title: 'Mở một phiếu',
      body: 'Bấm vào một phiếu để mở. Hướng dẫn sẽ tự đi tiếp khi phiếu mở ra.',
      side: 'top',
      advanceWhen: { appear: 'loan-items' },
    },
    {
      target: 'loan-items',
      optional: true,
      title: 'Sách trong phiếu',
      body: 'Hạn trả, số lần gia hạn của từng cuốn. Gia hạn hoặc nhận trả ngay tại đây.',
      side: 'bottom',
    },
    {
      target: 'loan-charges',
      optional: true,
      title: 'Phụ phí, bồi thường',
      body: 'Phí quá hạn tự tính khi trả; thêm phí hư hỏng, mất sách nếu có. Hủy phí bắt buộc ghi lý do.',
      side: 'top',
    },
    {
      target: 'loan-money',
      optional: true,
      title: 'Thu tiền và quyết toán',
      body: 'Thu tiền mặt, chuyển khoản VietQR; trả đủ sách rồi bấm Quyết toán: phí được cấn trừ vào cọc, phần dư hoàn lại hoặc ghi nợ. Phiếu đã đóng chỉ điều chỉnh bằng chứng từ.',
      side: 'left',
    },
  ],
};

const reminders: TourDef = {
  id: 'reminders',
  title: 'Nhắc hạn trả',
  screen: 'Nhắc hạn trả',
  summary: 'Danh sách sách quá hạn và sắp đến hạn để gọi điện, nhắn tin bạn đọc, rồi ghi nhận đã nhắc.',
  routes: ['/reminders'],
  perms: ['loans.read'],
  steps: [
    {
      target: 'reminders-filter',
      route: '/reminders',
      title: 'Chọn sách cần nhắc',
      body: 'Danh sách gồm mọi cuốn đã quá hạn và cuốn đến hạn trong số ngày tới bạn nhập (mặc định 2 ngày). Lọc theo chi nhánh và chọn cách nhắc: gọi điện, SMS, Zalo, email.',
      side: 'bottom',
    },
    {
      target: 'reminders-list',
      optional: true, // chỉ có khi có sách quá hạn / sắp đến hạn
      title: 'Bạn đọc cần liên hệ',
      body: 'Mỗi dòng là một cuốn: bạn đọc, số điện thoại, email, sách, số phiếu, hạn trả và số ngày quá hạn (tô đỏ). Cột Đã nhắc cho biết lần nhắc gần nhất để khỏi gọi trùng. Bấm vào dòng để mở phiếu mượn.',
      side: 'top',
    },
    {
      target: 'reminders-mark',
      optional: true, // chỉ hiện với tài khoản được lập phiếu mượn
      title: 'Ghi nhận đã nhắc',
      body: 'Gọi hoặc nhắn xong, đánh dấu các dòng đã liên hệ rồi bấm nút này: phiếu mượn được ghi lần nhắc theo cách đã chọn ở trên.',
      side: 'bottom',
    },
    {
      target: 'reminders-export',
      title: 'Xuất Excel',
      body: 'Tải danh sách về máy để chia cho nhiều người gọi hoặc gửi tin nhắn hàng loạt.',
      side: 'bottom',
    },
  ],
};

const reservations: TourDef = {
  id: 'reservations',
  title: 'Đặt giữ sách',
  screen: 'Đặt giữ sách',
  summary: 'Hàng chờ đặt giữ: sách trả về được giữ cho người đầu hàng, quá hạn lấy thì chuyển người kế.',
  routes: ['/reservations'],
  perms: ['loans.read'],
  steps: [
    {
      target: 'reservations-filter',
      route: '/reservations',
      title: 'Hàng chờ',
      body: 'Đặt giữ từ trang Đầu sách khi đã hết bản trên kệ. Lọc người đang chờ, sách đã về chờ lấy, đã kết thúc.',
      side: 'bottom',
    },
    {
      target: 'reservations-list',
      title: 'Sách đã về',
      body: 'Khi có người trả, bản sách được giữ cho người đầu hàng và hiện ở đây; quá số ngày giữ mà chưa lấy thì chuyển cho người kế tiếp.',
      side: 'top',
    },
  ],
};

const inventory: TourDef = {
  id: 'inventory',
  title: 'Kiểm kê kho sách',
  screen: 'Kiểm kê',
  summary: 'Quét từng bản trên kệ; phần mềm so với sổ để tìm sách thiếu, sai kệ.',
  routes: ['/inventory'],
  perms: ['catalog.read'],
  steps: [
    {
      target: 'inventory-start',
      route: '/inventory',
      optional: true,
      title: 'Mở phiên kiểm kê',
      body: 'Chọn chi nhánh và kệ cần kiểm, rồi quét mã vạch từng bản đang nằm trên kệ.',
      side: 'bottom',
    },
    {
      target: 'inventory-list',
      title: 'Kết quả kiểm kê',
      body: 'Mở một phiên để xem bản thiếu, bản sai kệ, bản lạ; xử lý từng dòng rồi đóng phiên và xuất Excel.',
      side: 'top',
    },
  ],
};

const shifts: TourDef = {
  id: 'shifts',
  title: 'Ca làm việc và tiền mặt',
  screen: 'Ca làm việc',
  summary: 'Mở ca, kết ca, đối soát tiền mặt thu trong ca.',
  routes: ['/shifts'],
  perms: ['shifts.open_close'],
  steps: [
    {
      target: 'shifts-current',
      route: '/shifts',
      title: 'Ca hiện tại',
      body: 'Mở ca với số tiền mặt đầu ca trước khi thu tiền. Phí thẻ, phí thuê, tiền phạt, cọc thu bằng tiền mặt được tính vào ca đang mở.',
      side: 'bottom',
    },
    {
      target: 'shifts-history',
      optional: true,
      title: 'Lịch sử ca',
      body: 'Cuối ca đếm tiền và bấm Kết ca: lệch so với dự kiến thì phải ghi chú. Bấm một ca để xem, in phiếu ca.',
      side: 'top',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Lượt mượn, doanh thu, sách mượn nhiều, bạn đọc nợ; xuất Excel.',
  routes: ['/reports'],
  perms: ['reports.view'],
  steps: [
    {
      target: 'reports-filter',
      route: '/reports',
      title: 'Khoảng ngày và chi nhánh',
      body: 'Chọn hôm nay, 7 ngày, tháng này hoặc khoảng tùy ý; lọc theo chi nhánh.',
      side: 'bottom',
    },
    {
      target: 'reports-stats',
      optional: true,
      title: 'Số liệu tổng',
      body: 'Lượt mượn, doanh thu phiếu mượn (phí thuê + quá hạn + bồi thường − giảm giá) ghi nhận khi trả đủ sách, phí thẻ và thanh lý ghi nhận khi thu.',
      side: 'bottom',
    },
    {
      target: 'reports-tabs',
      title: 'Các loại báo cáo',
      body: 'Sách phổ biến, theo thể loại, đang mượn, quá hạn, doanh thu theo ngày, phí thẻ, thanh lý, công nợ bạn đọc.',
      side: 'bottom',
    },
    {
      target: 'reports-export',
      title: 'Xuất Excel / CSV',
      body: 'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.',
      side: 'left',
    },
  ],
};

const printing: TourDef = {
  id: 'printing',
  title: 'In phiếu mượn và nhãn sách',
  summary: 'Nội quy in trên phiếu, in phiếu mượn, in nhãn mã vạch.',
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-rules',
      route: '/settings',
      title: 'Nội quy và khổ giấy',
      body: 'Sửa nội quy in trên phiếu mượn và khổ giấy in.',
      side: 'top',
    },
    {
      target: 'copies-labels',
      route: '/copies',
      title: 'In nhãn mã vạch',
      body: 'Đánh dấu các bản sách rồi bấm "In nhãn" để dán lên sách. Phiếu mượn in từ quầy mượn trả hoặc nút In phiếu trong phiếu mượn.',
      side: 'bottom',
    },
  ],
};

export const TOURS: TourDef[] = [welcome, storeInfo, tiers, titles, copies, readers, circulation, loans, reminders, reservations, inventory, shifts, reports, printing];

/**
 * Hành trình đầy đủ: đi liền mạch qua các màn theo thứ tự nghiệp vụ thư viện
 * (cài đặt → hạng thẻ → đầu sách → bản sách → bạn đọc → quầy mượn trả → phiếu mượn / phí phạt → nhắc hạn trả → đặt giữ → kiểm kê → ca → báo cáo).
 * Màn người dùng không có quyền thì tự bỏ qua (quản lý: không có Cài đặt thư viện; thủ thư: Tổng quan → Hạng thẻ →
 * Đầu sách → Bản sách & kệ → Bạn đọc & thẻ → Quầy mượn trả → Phiếu mượn → Nhắc hạn trả → Đặt giữ sách → Kiểm kê → Ca làm việc;
 * nhân viên kho sách: Tổng quan → Hạng thẻ → Đầu sách → Bản sách & kệ → Bạn đọc & thẻ → Phiếu mượn → Nhắc hạn trả → Đặt giữ sách → Kiểm kê).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài đặt thư viện, đầu sách, bạn đọc tới mượn trả, phí phạt và xem báo cáo.',
  tourIds: ['welcome', 'store-info', 'tiers', 'titles', 'copies', 'readers', 'circulation', 'loans', 'reminders', 'reservations', 'inventory', 'shifts', 'reports'],
  autoStartRoles: ['admin'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ thư viện, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'store-info', title: 'Điền thông tin thư viện', tourId: 'store-info', fact: 'storeInfo' },
  { id: 'first-title', title: 'Thêm đầu sách đầu tiên', tourId: 'titles', fact: 'hasTitle' },
  { id: 'first-reader', title: 'Thêm bạn đọc đầu tiên', tourId: 'readers', fact: 'hasReader' },
  { id: 'first-loan', title: 'Cho mượn cuốn sách đầu tiên', tourId: 'circulation', fact: 'hasLoan' },
  { id: 'labels', title: 'In nhãn mã vạch', tourId: 'printing', events: ['print:labels', 'print:loan'] },
  { id: 'reports', title: 'Xem báo cáo', tourId: 'reports', events: ['visit:/reports'] },
];

/** Quyền cần có để thấy checklist người mới (chủ thư viện). */
export const CHECKLIST_PERM = 'settings.manage';
