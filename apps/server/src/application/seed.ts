// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu mẫu để dùng thử (chọn trong màn Thiết lập lần đầu). Tên bạn đọc / giấy tờ / ISBN đều là dữ liệu giả, có chữ "(mẫu)".
import type { Row } from '../db/database.ts';
import type { AppContext } from '../core/context.ts';
import { DAY_MS, HOUR_MS, isbn13, type TitleInput } from '@library/shared';
import { loadActor } from './auth.ts';
import { bulkCreateCopies, saveBranch, saveTitle } from './catalog.ts';
import { createLoan, returnItems, settleLoan } from './loans.ts';
import { issueCard, saveReader, saveTier } from './readers.ts';
import { createReservation } from './reservations.ts';
import { openShift } from './shifts.ts';

/** Chạy fn như thể đồng hồ đang ở thời điểm `at` (để dựng lịch sử mẫu). */
function at<T>(ctx: AppContext, t: number, fn: () => T): T {
  const old = ctx.opts.now;
  (ctx.opts as { now?: () => number }).now = () => t;
  try {
    return fn();
  } finally {
    (ctx.opts as { now?: () => number }).now = old;
  }
}

export function seedSampleData(ctx: AppContext, adminId: string): void {
  const actor = loadActor(ctx, adminId, 'seed')!;
  const now = ctx.now();
  const hourStart = now - (now % HOUR_MS);
  const main = ctx.db.get<Row>('SELECT id FROM branches WHERE store_id = ? ORDER BY code LIMIT 1', ctx.storeId())!.id as string;
  const b2 = saveBranch(ctx, actor, null, { name: 'Điểm đọc khu B (mẫu)', address: null, phone: null, active: true });

  const tierStd = saveTier(ctx, actor, null, { name: 'Thẻ thường', annualFeeMinor: 100_000, cardMonths: 12, maxLoans: 5, loanDays: 14, maxRenewals: 2, depositRequired: false, rentDiscountBp: 0, lateDayFeeMinor: 2_000, active: true });
  const tierVip = saveTier(ctx, actor, null, { name: 'Thẻ VIP', annualFeeMinor: 250_000, cardMonths: 12, maxLoans: 10, loanDays: 21, maxRenewals: 3, depositRequired: false, rentDiscountBp: 5000, lateDayFeeMinor: 1_000, active: true });
  const tierGuest = saveTier(ctx, actor, null, { name: 'Khách vãng lai', annualFeeMinor: 0, cardMonths: 1, maxLoans: 2, loanDays: 7, maxRenewals: 0, depositRequired: true, rentDiscountBp: 0, lateDayFeeMinor: 5_000, active: true });

  let n = 0;
  const T = (name: string, author: string, category: string, publisher: string, o: Partial<TitleInput> = {}) =>
    saveTitle(ctx, actor, null, {
      isbn: isbn13(`978604000${String(++n).padStart(3, '0')}`),
      name: `${name} (mẫu)`,
      author,
      category,
      publisher,
      publishYear: 2020,
      language: 'Tiếng Việt',
      description: null,
      priceMinor: 90_000,
      rentFeeMinor: 5_000,
      depositMinor: 90_000,
      active: true,
      ...o,
    });
  const B = (titleId: string, quantity: number, shelf: string, branchId = main) => bulkCreateCopies(ctx, actor, { titleId, branchId, quantity, shelf, condition: 'good', purchaseCostMinor: null });

  const deMen = T('Chú dế phiêu lưu', 'Tác giả A', 'Thiếu nhi', 'NXB Mẫu Thiếu Nhi', { priceMinor: 60_000, depositMinor: 60_000, rentFeeMinor: 3_000 });
  const toi = T('Cánh đồng hoa vàng', 'Tác giả B', 'Văn học', 'NXB Mẫu Trẻ', { priceMinor: 110_000, depositMinor: 110_000 });
  const nha = T('Nhà giả kim nhỏ', 'Tác giả C', 'Văn học', 'NXB Mẫu Văn Học', { priceMinor: 79_000, depositMinor: 79_000 });
  const dac = T('Đắc nhân tâm cho học trò', 'Tác giả D', 'Kỹ năng sống', 'NXB Mẫu Tổng Hợp', { priceMinor: 86_000, depositMinor: 86_000 });
  const kt = T('Kinh tế học vỡ lòng', 'Tác giả E', 'Kinh tế', 'NXB Mẫu Kinh Tế', { priceMinor: 150_000, depositMinor: 150_000, rentFeeMinor: 8_000 });
  const tt = T('Thám tử nhí tập 1', 'Tác giả F', 'Truyện tranh', 'NXB Mẫu Kim Đồng', { priceMinor: 25_000, depositMinor: 25_000, rentFeeMinor: 2_000 });
  const tt2 = T('Thám tử nhí tập 2', 'Tác giả F', 'Truyện tranh', 'NXB Mẫu Kim Đồng', { priceMinor: 25_000, depositMinor: 25_000, rentFeeMinor: 2_000 });
  const vu = T('Vũ trụ trong hạt cát', 'Tác giả G', 'Khoa học', 'NXB Mẫu Tri Thức', { priceMinor: 120_000, depositMinor: 120_000 });
  const ls = T('Lược sử làng quê', 'Tác giả H', 'Lịch sử', 'NXB Mẫu Văn Hóa');
  const en = T('Tiếng Anh giao tiếp 30 ngày', 'Tác giả I', 'Ngoại ngữ', 'NXB Mẫu Giáo Dục', { priceMinor: 95_000, depositMinor: 95_000 });

  const [deMen1, deMen2] = B(deMen, 2, 'A1') as [string, string];
  const [toi1] = B(toi, 1, 'B2') as [string];
  const [nha1, nha2] = B(nha, 2, 'B2') as [string, string];
  const [dac1] = B(dac, 1, 'C1') as [string];
  const [kt1] = B(kt, 1, 'D3') as [string];
  const [tt1, tt1b, tt1c] = B(tt, 3, 'E1') as [string, string, string];
  B(tt2, 2, 'E1');
  B(vu, 1, 'D1');
  B(ls, 1, 'F2');
  B(en, 2, 'G1');
  B(nha, 1, 'K1', b2);
  B(tt, 1, 'K2', b2);
  void tt1c;
  void nha2;

  const R = (name: string, phone: string, k: string, organization: string | null) =>
    saveReader(ctx, actor, null, { name, phone, email: null, idNo: `DEMO${k}`, birthYear: 2000, address: null, organization, note: 'Bạn đọc mẫu', active: true });
  const r1 = R('Nguyễn Lan (mẫu)', '0900000011', '0011', 'Lớp 10A (mẫu)');
  const r2 = R('Trần Minh (mẫu)', '0900000012', '0012', null);
  const r3 = R('Lê Hoa (mẫu)', '0900000013', '0013', 'Công ty mẫu');
  const r4 = R('Phạm Quân (mẫu)', '0900000014', '0014', null);
  const r5 = R('Võ An (mẫu)', '0900000015', '0015', 'Lớp 7B (mẫu)');

  // Ca cũ: cấp thẻ, cho mượn, trả trễ có phí, quyết toán
  const t0 = hourStart - 20 * DAY_MS;
  at(ctx, t0, () => openShift(ctx, actor, 0));
  at(ctx, t0, () => issueCard(ctx, actor, r1, { tierId: tierStd, method: 'cash', idempotencyKey: 'seed-card-1' }));
  at(ctx, t0, () => issueCard(ctx, actor, r2, { tierId: tierVip, method: 'bank_transfer', idempotencyKey: 'seed-card-2' }));
  at(ctx, t0, () => issueCard(ctx, actor, r3, { tierId: tierStd, method: 'cash', idempotencyKey: 'seed-card-3' }));
  at(ctx, t0, () => issueCard(ctx, actor, r4, { tierId: tierGuest, method: 'cash', idempotencyKey: 'seed-card-4' }));
  // Thẻ đã hết hạn để thử khóa mượn
  at(ctx, hourStart - 400 * DAY_MS, () => issueCard(ctx, actor, r5, { tierId: tierStd, method: 'cash', idempotencyKey: 'seed-card-5' }));
  const l0 = at(ctx, t0 + HOUR_MS, () => createLoan(ctx, actor, { customerId: r3, copyIds: [dac1, vuCopy(ctx)], discountMinor: 0, pay: { method: 'cash' }, clientKey: 'seed-l0' }, null)).id;
  const items0 = ctx.db.all<Row>('SELECT id FROM loan_items WHERE loan_id = ? ORDER BY sort', l0);
  at(ctx, t0 + 17 * DAY_MS, () =>
    returnItems(ctx, actor, l0, { items: items0.map((i) => ({ itemId: i.id as string, condition: 'ok' as const })), customerConfirmed: true, clientKey: 'seed-l0-ret' }),
  );
  at(ctx, t0 + 17 * DAY_MS, () => settleLoan(ctx, actor, l0, { collectMethod: 'cash', refundMethod: 'cash', idempotencyKey: 'seed-l0-settle' }));
  ctx.db.run("UPDATE shifts SET status = 'closed', closed_at = ?, expected_cash_minor = 0, counted_cash_minor = 0, diff_minor = 0 WHERE store_id = ? AND status = 'open'", t0 + 17 * DAY_MS + HOUR_MS, ctx.storeId());

  // Ca hiện tại
  openShift(ctx, actor, 500_000);
  // Đang mượn bình thường (VIP, giảm 50% phí thuê)
  at(ctx, hourStart - 3 * DAY_MS, () => createLoan(ctx, actor, { customerId: r2, copyIds: [toi1, kt1], discountMinor: 0, pay: { method: 'cash' }, clientKey: 'seed-l1' }, null));
  // Quá hạn: mượn 16 ngày trước, hạn 14 ngày
  at(ctx, hourStart - 16 * DAY_MS, () => createLoan(ctx, actor, { customerId: r1, copyIds: [deMen1, tt1], discountMinor: 0, pay: null, clientKey: 'seed-l2' }, null));
  // Khách vãng lai: cọc theo giá sách
  at(ctx, hourStart - 2 * DAY_MS, () => createLoan(ctx, actor, { customerId: r4, copyIds: [nha1], discountMinor: 0, pay: { method: 'cash' }, clientKey: 'seed-l3' }, null));
  // Hàng chờ đặt giữ cho "Cánh đồng hoa vàng" (đang được mượn) và "Kinh tế học"
  createReservation(ctx, actor, { titleId: toi, customerId: r1, branchId: main, note: null, clientKey: 'seed-v1' }, null);
  createReservation(ctx, actor, { titleId: toi, customerId: r3, branchId: main, note: null, clientKey: 'seed-v2' }, null);
  createReservation(ctx, actor, { titleId: kt, customerId: r3, branchId: main, note: null, clientKey: 'seed-v3' }, null);
  void deMen2;
  void tt1b;
}

/** Bản sách đầu tiên của đầu sách "Vũ trụ trong hạt cát". */
function vuCopy(ctx: AppContext): string {
  return ctx.db.get<Row>("SELECT c.id FROM copies c JOIN titles t ON t.id = c.title_id WHERE t.name LIKE 'Vũ trụ%' ORDER BY c.code LIMIT 1")!.id as string;
}
