// SPDX-License-Identifier: GPL-3.0-or-later
// Bản dịch tiếng Anh của module Hướng dẫn. Khóa = câu tiếng Việt gốc (như packages/shared/src/i18n/en).
// Để riêng trong module để chép sang app HOLO khác chỉ cần chép cả thư mục onboarding/.
const en: Record<string, string> = {
  // Giao diện chung
  'Hướng dẫn': 'Guide',
  'Hướng dẫn màn này': 'Guide for this screen',
  'Tiếp': 'Next',
  'Trước': 'Back',
  'Xong': 'Done',
  'Đóng': 'Close',
  'Bước {current}/{total}': 'Step {current}/{total}',
  'Xem': 'Start',
  'Xem lại': 'Replay',
  'Đã xem': 'Viewed',
  'Có cập nhật': 'Updated',
  'Mới': 'New',
  'Tất cả hướng dẫn': 'All guides',
  'Hướng dẫn từng bước': 'Step-by-step guides',
  'Bấm "Xem" để được chỉ từng bước ngay trên màn hình. Chỉ liệt kê các màn tài khoản của bạn được dùng.':
    'Click "Start" for an on-screen walkthrough. Only screens your account can use are listed.',
  'Hiện lại hướng dẫn cho người mới': 'Show beginner guides again',
  'Đã bật lại hướng dẫn cho người mới.': 'Beginner guides are back on.',
  'Bật hướng dẫn và mẹo trên màn hình': 'Show on-screen guides and tips',
  'Tắt thì không tự hiện hướng dẫn, ẩn nút ❓ và danh sách việc cần làm. Lưu riêng trên máy này cho tài khoản của bạn.':
    'When off, guides no longer start on their own and the ❓ button and to-do list are hidden. Saved on this device for your account.',
  'Hướng dẫn đang tắt. Bật lại để dùng nút ❓ và danh sách việc cần làm.': 'Guides are turned off. Turn them on to use the ❓ button and the to-do list.',
  'Hướng dẫn đã bị tắt khi đóng gói phần mềm.': 'Guides were disabled when this build was made.',
  'Hướng dẫn nhanh (văn bản)': 'Quick guide (text)',
  'Bản hướng dẫn dạng chữ hiện có bằng tiếng Việt.': 'The text guide is currently available in Vietnamese only.',
  'Không mở được hướng dẫn trên màn này.': 'Could not open the guide on this screen.',
  'Màn này chưa có hướng dẫn từng bước. Xem tất cả hướng dẫn?': 'This screen has no walkthrough yet. See all guides?',
  // Checklist
  'Việc cần làm để bắt đầu': 'Getting started',
  'Bấm một việc để được hướng dẫn từng bước.': 'Click a task for a step-by-step walkthrough.',
  '{done}/{total} việc': '{done}/{total} tasks',
  'Thu gọn': 'Collapse',
  'Mở rộng': 'Expand',
  'Ẩn': 'Hide',
  'Hiện danh sách việc cần làm': 'Show the to-do list',
  'Đã ẩn danh sách việc cần làm. Mở lại ở trang Hướng dẫn.': 'To-do list hidden. Reopen it from the Guide page.',
  'Tuyệt vời! Bạn đã hoàn thành các bước bắt đầu.': 'Great! You have finished getting started.',
  'Điền thông tin thư viện': 'Fill in library details',
  'Thêm đầu sách đầu tiên': 'Add your first title',
  'Thêm bạn đọc đầu tiên': 'Add your first reader',
  'Cho mượn cuốn sách đầu tiên': 'Lend your first book',
  'In nhãn mã vạch': 'Print barcode labels',
  'Xem báo cáo': 'View reports',
  // Tour: Chào mừng
  'Chào mừng đến HOLO Library': 'Welcome to HOLO Library',
  'Làm quen menu, quầy mượn trả và danh sách việc cần làm.': 'Get to know the menu, the circulation desk and the to-do list.',
  'Hướng dẫn sẽ đi lần lượt qua các màn chính, từ cài đặt thư viện, đầu sách, bạn đọc tới mượn trả và báo cáo. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'The guide walks you through the main screens, from library settings, titles and readers to lending, returns and reports. Click "Next" to continue, "Skip" to stop; reopen and continue anytime from the Guide page.',
  'Menu chính': 'Main menu',
  'Các màn được chia theo nhóm: Mượn trả, Kho sách, Quản trị. Bạn chỉ thấy các màn mà tài khoản được phép dùng.':
    'Screens are grouped: Circulation, Collection, Administration. You only see the screens your account may use.',
  'Quầy mượn trả (F1)': 'Circulation desk (F1)',
  'Bấm đây hoặc phím F1 ở bất kỳ đâu để cho mượn, nhận trả và gia hạn sách.': 'Click here or press F1 anywhere to lend, return and renew books.',
  'Hôm nay có gì': 'Today at a glance',
  'Số sách đang cho mượn, bản sách trên kệ, sách quá hạn và doanh thu hôm nay. Bên dưới là danh sách sách quá hạn và sách đặt giữ đã về chờ bạn đọc lấy.':
    'Books on loan, copies on the shelf, overdue books and today\'s revenue. Below are the overdue books and reserved books waiting for pickup.',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thư viện). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off when done (based on your library data). Click a task for a step-by-step walkthrough.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner runs the guide from the current screen to the end, or just that screen. The Guide page in the menu replays everything or continues where you left off.',
  // Tour: Cài đặt thư viện
  'Thông tin thư viện và quy định mượn trả': 'Library details and loan rules',
  'Tên, số điện thoại, địa chỉ, nội quy in trên phiếu, quy định mượn trả.': 'Name, phone, address, rules printed on slips, loan rules.',
  'Thông tin thư viện': 'Library details',
  'Điền số điện thoại, địa chỉ. Các thông tin này được in trên phiếu mượn, phiếu thu phí thẻ.': 'Enter the phone number and address. They are printed on loan slips and card fee receipts.',
  'Nội quy và in ấn': 'Rules and printing',
  'Nội quy thư viện in trên phiếu mượn, khổ giấy in. Để trống sẽ dùng nội quy mẫu; hãy tự rà soát cho phù hợp với thư viện.':
    'Library rules printed on loan slips, and the paper size. Leave blank to use the sample rules; review them to suit your library.',
  'Nhận chuyển khoản VietQR': 'Receive VietQR transfers',
  'Nhập ngân hàng và số tài khoản để hiện mã VietQR khi thu phí thẻ, phí thuê, tiền phạt.': 'Enter your bank and account number to show a VietQR code when collecting card fees, rental fees and fines.',
  'Quy định mượn trả': 'Loan rules',
  'Thời gian ân hạn, số ngày giữ sách đặt trước, ngưỡng quá hạn và nợ thì khóa mượn, nhắc hạn trước mấy ngày. Số cuốn, số ngày mượn, phí quá hạn đặt theo hạng thẻ.':
    'Grace period, days to hold reserved books, overdue and debt limits that block borrowing, and how many days ahead to send reminders. Book limits, loan days and late fees are set per card tier.',
  'Lưu cài đặt': 'Save settings',
  'Bấm "Lưu cài đặt" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.':
    'Click "Save settings" after editing. This task ticks itself off once a phone number or address is set.',
  // Tour: Hạng thẻ
  'Hạng thẻ bạn đọc': 'Reader card tiers',
  'Phí thường niên, số cuốn, số ngày mượn, số lần gia hạn, cọc, phí quá hạn mỗi ngày.': 'Annual fee, book limit, loan days, renewals, deposit, daily late fee.',
  'Quy định theo hạng thẻ': 'Rules per card tier',
  'Mỗi hạng thẻ (thường, VIP, thiếu nhi...) có phí thường niên, thời hạn thẻ, số cuốn mượn cùng lúc, số ngày mượn, số lần gia hạn, tiền cọc và phí quá hạn mỗi ngày.':
    'Each tier (standard, VIP, children...) has an annual fee, card validity, books at a time, loan days, renewals, deposit and a daily late fee.',
  'Thêm hạng thẻ': 'Add card tier',
  'Bấm "Thêm hạng thẻ" để tạo hạng mới. Sửa hạng không ảnh hưởng các phiếu đã mượn.': 'Click "Add card tier" to create a new tier. Editing a tier does not affect existing loans.',
  // Tour: Đầu sách
  'Thêm đầu sách theo ISBN, tác giả, thể loại; giá bìa, phí thuê, tiền cọc; đặt giữ khi hết bản.': 'Add titles by ISBN, author, category; cover price, rental fee, deposit; reserve when no copies are left.',
  'Thêm đầu sách': 'Add title',
  'Bấm "Thêm đầu sách" để mở form. Hướng dẫn sẽ tự đi tiếp khi form hiện ra.': 'Click "Add title" to open the form. The guide continues when the form appears.',
  'Thông tin đầu sách': 'Title details',
  'Nhập tên sách, ISBN, tác giả, thể loại, nhà xuất bản; giá bìa, phí thuê mỗi lượt và cọc mỗi cuốn nếu có. Bấm Lưu khi xong.':
    'Enter the title, ISBN, author, category and publisher; cover price, rental fee per loan and deposit per copy if any. Click Save when done.',
  'Tìm và lọc': 'Search and filter',
  'Tìm theo tên sách, tác giả, ISBN, mã đầu sách; lọc theo thể loại.': 'Search by title, author, ISBN or title code; filter by category.',
  'Bản sách và đặt giữ': 'Copies and reservations',
  'Bấm một đầu sách để xem các bản sách, thêm bản sách mới (mỗi bản một mã vạch) và đặt giữ cho bạn đọc khi đã hết bản trên kệ.':
    'Click a title to see its copies, add new copies (one barcode each) and reserve it for a reader when no copy is on the shelf.',
  // Tour: Bản sách & kệ
  'Bản sách, kệ và nhãn mã vạch': 'Copies, shelves and barcode labels',
  'Mỗi cuốn một mã vạch, vị trí kệ, tình trạng; in nhãn, chuyển kệ, thanh lý.': 'One barcode per copy, shelf location, condition; print labels, move shelves, sell off.',
  'Tìm bản sách': 'Find copies',
  'Tìm theo mã vạch, tên sách, kệ; lọc theo trạng thái (trên kệ, đang cho mượn, giữ chờ, đang sửa, đã mất...).':
    'Search by barcode, title or shelf; filter by status (on shelf, on loan, on hold, in repair, lost...).',
  'Danh sách bản sách': 'Copy list',
  'Đánh dấu các dòng để in nhãn hoặc chuyển kệ. Bấm một bản để xem lịch sử mượn, sửa tình trạng hoặc thanh lý.':
    'Tick rows to print labels or move shelves. Click a copy to see its loan history, change its condition or sell it off.',
  'In nhãn mã vạch cho các bản đã chọn để dán vào gáy sách; quầy mượn trả quét mã này.': 'Print barcode labels for the selected copies to stick on the spine; the circulation desk scans this code.',
  // Tour: Bạn đọc & thẻ
  'Bạn đọc và thẻ': 'Readers and cards',
  'Thêm bạn đọc, cấp và gia hạn thẻ, khóa thẻ, thu nợ.': 'Add readers, issue and renew cards, lock cards, collect debts.',
  'Thêm bạn đọc': 'Add reader',
  'Bấm "Thêm bạn đọc" để mở form. Hướng dẫn sẽ tự đi tiếp khi form hiện ra.': 'Click "Add reader" to open the form. The guide continues when the form appears.',
  'Thông tin bạn đọc': 'Reader details',
  'Nhập họ tên, số điện thoại, năm sinh, CCCD hoặc thẻ học sinh, trường / cơ quan. Sau khi lưu, mở bạn đọc để cấp thẻ theo hạng và thu phí thẻ.':
    'Enter the full name, phone, birth year, ID or student card, school / workplace. After saving, open the reader to issue a card by tier and collect the card fee.',
  'Tìm bạn đọc': 'Find readers',
  'Tìm theo mã thẻ, tên, số điện thoại, giấy tờ; lọc theo trạng thái thẻ (hiệu lực, hết hạn, đang khóa, sắp hết hạn) và hạng thẻ.':
    'Search by card number, name, phone or ID; filter by card status (valid, expired, locked, expiring soon) and tier.',
  'Hồ sơ bạn đọc': 'Reader profile',
  'Bấm một bạn đọc để cấp, gia hạn thẻ, khóa thẻ (ghi lý do), thu nợ và xem lịch sử mượn, đặt giữ.':
    'Click a reader to issue or renew a card, lock it (with a reason), collect debts and see loan and reservation history.',
  // Tour: Quầy mượn trả
  'Cho mượn và nhận trả sách': 'Lending and returning books',
  'Quét thẻ bạn đọc, quét sách, xác nhận phiếu mượn; nhận trả, gia hạn, tính phí quá hạn.': 'Scan the reader card and books, confirm the loan; take returns, renew, charge late fees.',
  '1. Bạn đọc': '1. Reader',
  'Quét hoặc gõ mã thẻ, tìm theo tên, số điện thoại; cấp thẻ hoặc gia hạn thẻ ngay tại đây. Thẻ hết hạn, có sách quá hạn, đang nợ cần quản lý duyệt bằng PIN; thẻ bị khóa không cho mượn.':
    'Scan or type the card number, or search by name or phone; issue or renew a card right here. Expired cards, overdue books or debts need a manager\'s PIN; locked cards cannot borrow.',
  '2. Quét sách': '2. Scan books',
  'Quét mã vạch từng cuốn. Phần mềm kiểm tra số cuốn tối đa theo hạng thẻ và sách đang giữ cho người khác.':
    'Scan each book\'s barcode. The app checks the tier\'s book limit and books held for someone else.',
  '3. Xác nhận phiếu mượn': '3. Confirm the loan',
  'Xem hạn trả, phí thuê, tiền cọc; thu tiền ngay bằng tiền mặt, chuyển khoản hoặc thẻ rồi xác nhận. Phiếu mượn in được ngay.':
    'Check the due date, rental fee and deposit; collect payment by cash, transfer or card, then confirm. The loan slip prints right away.',
  'Trả / gia hạn': 'Return / renew',
  'Bấm thẻ "Trả / gia hạn" khi bạn đọc mang sách tới trả. Hướng dẫn sẽ tự đi tiếp khi màn trả sách hiện ra.':
    'Click the "Return / renew" tab when a reader brings books back. The guide continues when the return screen appears.',
  'Quét sách trả': 'Scan returned books',
  'Quét mã vạch cuốn sách: phiếu mượn tự mở. Chọn tình trạng (bình thường, hư hỏng, mất), phí quá hạn tự tính theo hạng thẻ; gia hạn nếu còn lượt. Sách có người đặt giữ sẽ được giữ lại cho họ.':
    'Scan the book\'s barcode: its loan opens automatically. Choose the condition (normal, damaged, lost); late fees follow the card tier; renew if renewals remain. Books someone has reserved are held for them.',
  // Tour: Phiếu mượn
  'Phiếu mượn, phí phạt và quyết toán': 'Loans, fines and settlement',
  'Tìm phiếu, mở phiếu để gia hạn, nhận trả, thêm phí, thu tiền và quyết toán.': 'Find a loan and open it to renew, take returns, add charges, collect and settle.',
  'Tìm phiếu mượn': 'Find loans',
  'Tìm theo số phiếu, mã thẻ, tên bạn đọc, mã vạch, tên sách; lọc theo trạng thái (đang mượn, chờ quyết toán, đã quyết toán), sách quá hạn, sắp đến hạn.':
    'Search by loan number, card number, reader name, barcode or title; filter by status (on loan, awaiting settlement, settled), overdue, due soon.',
  'Mở một phiếu': 'Open a loan',
  'Bấm vào một phiếu để mở. Hướng dẫn sẽ tự đi tiếp khi phiếu mở ra.': 'Click a loan to open it. The guide continues when the loan opens.',
  'Sách trong phiếu': 'Books on this loan',
  'Hạn trả, số lần gia hạn của từng cuốn. Gia hạn hoặc nhận trả ngay tại đây.': 'Due date and renewals for each book. Renew or take returns right here.',
  'Phụ phí, bồi thường': 'Charges and compensation',
  'Phí quá hạn tự tính khi trả; thêm phí hư hỏng, mất sách nếu có. Hủy phí bắt buộc ghi lý do.': 'Late fees are calculated on return; add damage or loss charges if needed. Voiding a charge requires a reason.',
  'Thu tiền và quyết toán': 'Collect and settle',
  'Thu tiền mặt, chuyển khoản VietQR; trả đủ sách rồi bấm Quyết toán: phí được cấn trừ vào cọc, phần dư hoàn lại hoặc ghi nợ. Phiếu đã đóng chỉ điều chỉnh bằng chứng từ.':
    'Collect cash or VietQR transfers; once all books are back, click Settle: charges are offset against the deposit, the rest refunded or recorded as debt. Closed loans are only adjusted with a voucher.',
  // Tour: Nhắc hạn trả
  'Nhắc hạn trả': 'Due-date reminders',
  'Danh sách sách quá hạn và sắp đến hạn để gọi điện, nhắn tin bạn đọc, rồi ghi nhận đã nhắc.':
    'A list of overdue and soon-due books to call or message readers, then record that you reminded them.',
  'Chọn sách cần nhắc': 'Choose books to remind about',
  'Danh sách gồm mọi cuốn đã quá hạn và cuốn đến hạn trong số ngày tới bạn nhập (mặc định 2 ngày). Lọc theo chi nhánh và chọn cách nhắc: gọi điện, SMS, Zalo, email.':
    'The list has every overdue book plus books due within the number of days you enter (2 by default). Filter by branch and choose how you remind: phone call, SMS, Zalo, email.',
  'Bạn đọc cần liên hệ': 'Readers to contact',
  'Mỗi dòng là một cuốn: bạn đọc, số điện thoại, email, sách, số phiếu, hạn trả và số ngày quá hạn (tô đỏ). Cột Đã nhắc cho biết lần nhắc gần nhất để khỏi gọi trùng. Bấm vào dòng để mở phiếu mượn.':
    'Each row is one book: reader, phone, email, book, loan number, due date and days overdue (in red). The Reminded column shows the last reminder so nobody calls twice. Click a row to open the loan.',
  'Ghi nhận đã nhắc': 'Record reminders',
  'Xuất Excel': 'Export to Excel',
  'Gọi hoặc nhắn xong, đánh dấu các dòng đã liên hệ rồi bấm nút này: phiếu mượn được ghi lần nhắc theo cách đã chọn ở trên.':
    'After calling or messaging, tick the rows you contacted and click this button: the loans record the reminder with the method chosen above.',
  'Tải danh sách về máy để chia cho nhiều người gọi hoặc gửi tin nhắn hàng loạt.':
    'Download the list to share the calls among several people or send messages in bulk.',
  // Tour: Đặt giữ sách
  'Hàng chờ đặt giữ: sách trả về được giữ cho người đầu hàng, quá hạn lấy thì chuyển người kế.': 'Reservation queue: returned books are held for the first reader; if not picked up in time, they pass to the next.',
  'Hàng chờ': 'Queue',
  'Đặt giữ từ trang Đầu sách khi đã hết bản trên kệ. Lọc người đang chờ, sách đã về chờ lấy, đã kết thúc.': 'Reserve from the Titles page when no copy is on the shelf. Filter by waiting, ready for pickup, finished.',
  'Sách đã về': 'Ready for pickup',
  'Khi có người trả, bản sách được giữ cho người đầu hàng và hiện ở đây; quá số ngày giữ mà chưa lấy thì chuyển cho người kế tiếp.':
    'When a copy is returned it is held for the first reader in line and shown here; if not picked up within the hold days, it passes to the next.',
  // Tour: Kiểm kê
  'Kiểm kê kho sách': 'Stocktake',
  'Quét từng bản trên kệ; phần mềm so với sổ để tìm sách thiếu, sai kệ.': 'Scan every copy on the shelf; the app compares with the records to find missing and misplaced books.',
  'Mở phiên kiểm kê': 'Start a stocktake',
  'Chọn chi nhánh và kệ cần kiểm, rồi quét mã vạch từng bản đang nằm trên kệ.': 'Choose the branch and shelf, then scan the barcode of each copy on the shelf.',
  'Kết quả kiểm kê': 'Stocktake results',
  'Mở một phiên để xem bản thiếu, bản sai kệ, bản lạ; xử lý từng dòng rồi đóng phiên và xuất Excel.': 'Open a session to see missing, misplaced and unknown copies; resolve each line, then close the session and export to Excel.',
  // Tour: Ca làm việc
  'Ca làm việc và tiền mặt': 'Shifts and cash',
  'Mở ca, kết ca, đối soát tiền mặt thu trong ca.': 'Open and close shifts, reconcile the cash taken during the shift.',
  'Ca hiện tại': 'Current shift',
  'Mở ca với số tiền mặt đầu ca trước khi thu tiền. Phí thẻ, phí thuê, tiền phạt, cọc thu bằng tiền mặt được tính vào ca đang mở.':
    'Open a shift with the starting cash before collecting money. Card fees, rental fees, fines and deposits paid in cash count toward the open shift.',
  'Lịch sử ca': 'Shift history',
  'Cuối ca đếm tiền và bấm Kết ca: lệch so với dự kiến thì phải ghi chú. Bấm một ca để xem, in phiếu ca.':
    'At the end of the shift count the cash and click Close shift; any difference needs a note. Click a shift to view or print its report.',
  // Tour: Báo cáo
  'Lượt mượn, doanh thu, sách mượn nhiều, bạn đọc nợ; xuất Excel.': 'Loans, revenue, popular books, reader debts; export to Excel.',
  'Khoảng ngày và chi nhánh': 'Date range and branch',
  'Chọn hôm nay, 7 ngày, tháng này hoặc khoảng tùy ý; lọc theo chi nhánh.': 'Choose today, 7 days, this month or a custom range; filter by branch.',
  'Số liệu tổng': 'Totals',
  'Lượt mượn, doanh thu phiếu mượn (phí thuê + quá hạn + bồi thường − giảm giá) ghi nhận khi trả đủ sách, phí thẻ và thanh lý ghi nhận khi thu.':
    'Loans, loan revenue (rental + late fees + compensation − discounts) recognised when all books are returned; card fees and sales recognised when collected.',
  'Các loại báo cáo': 'Report types',
  'Sách phổ biến, theo thể loại, đang mượn, quá hạn, doanh thu theo ngày, phí thẻ, thanh lý, công nợ bạn đọc.': 'Popular books, by category, on loan, overdue, daily revenue, card fees, sales, reader debts.',
  'Xuất Excel / CSV': 'Export Excel / CSV',
  'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.': 'Download reports to send to your accountant or keep on file.',
  // Tour: In phiếu mượn và nhãn sách
  'In phiếu mượn và nhãn sách': 'Print loan slips and book labels',
  'Nội quy in trên phiếu, in phiếu mượn, in nhãn mã vạch.': 'Rules printed on slips, printing loan slips and barcode labels.',
  'Nội quy và khổ giấy': 'Rules and paper size',
  'Sửa nội quy in trên phiếu mượn và khổ giấy in.': 'Edit the rules printed on loan slips and the paper size.',
  'Đánh dấu các bản sách rồi bấm "In nhãn" để dán lên sách. Phiếu mượn in từ quầy mượn trả hoặc nút In phiếu trong phiếu mượn.':
    'Tick copies and click "Print labels" to stick them on the books. Loan slips print from the circulation desk or the Print button on a loan.',
  'Có gì mới': "What's new",
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
  'Đi lần lượt qua các màn chính, từ cài đặt thư viện, đầu sách, bạn đọc tới mượn trả, phí phạt và xem báo cáo.':
    'Goes through the main screens in order, from library settings, titles and readers to lending, fines and reports.',
  'Tổng quan': 'Overview',
  'Cài đặt thư viện': 'Library settings',
  'Hạng thẻ': 'Card tiers',
  'Đầu sách': 'Titles',
  'Bản sách & kệ': 'Copies & shelves',
  'Bạn đọc & thẻ': 'Readers & cards',
  'Quầy mượn trả': 'Circulation desk',
  'Phiếu mượn': 'Loans',
  'Đặt giữ sách': 'Reservations',
  'Kiểm kê': 'Stocktake',
  'Ca làm việc': 'Shifts',
  'Báo cáo': 'Reports',
  'Tiếp: {screen} →': 'Next: {screen} →',
  'Màn {screen}/{screens} · Bước {current}/{total}': 'Screen {screen}/{screens} · Step {current}/{total}',
  'Bỏ qua': 'Skip',
  'Dừng hướng dẫn': 'Stop the guide',
  'Xem toàn bộ từ đầu': 'Start from the beginning',
  'Tiếp tục từ chỗ dừng': 'Continue where you left off',
  'Đang dừng ở: {screen}': 'Stopped at: {screen}',
  'Từ màn này đến hết': 'From this screen to the end',
  'Chỉ màn này': 'This screen only',
  'Hướng dẫn theo từng màn': 'Guides by screen',
  'Xem lại một màn riêng lẻ.': 'Replay a single screen.',
  'Chạy liền mạch qua {n} màn; màn tài khoản của bạn không dùng sẽ tự bỏ qua.': 'Runs through {n} screens in one go; screens your account cannot use are skipped.',
};

export default en;
