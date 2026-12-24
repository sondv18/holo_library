// SPDX-License-Identifier: GPL-3.0-or-later
// Lõi nghiệp vụ thư viện / tiệm thuê sách (dùng chung máy chủ + giao diện).
// Mọi số tiền là số nguyên đồng; thời gian là mili-giây UTC. Mã quy tắc BR-xx: docs/02-dac-ta.md.
import { businessDate, zonedDateToEpoch } from './time.ts';

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

// ---------------- ISBN (BR-01)
/** Bỏ gạch, khoảng trắng; in hoa (chữ X ở ISBN-10). */
export function normalizeIsbn(input: string): string {
  return input.toUpperCase().replace(/[^0-9X]/g, '');
}

/** BR-01: kiểm tra chữ số kiểm tra ISBN-10 / ISBN-13 (đã chuẩn hóa). */
export function isValidIsbn(isbn: string): boolean {
  if (/^\d{9}[\dX]$/.test(isbn)) {
    let s = 0;
    for (let i = 0; i < 10; i++) s += (isbn[i] === 'X' ? 10 : Number(isbn[i])) * (10 - i);
    return s % 11 === 0;
  }
  if (/^\d{13}$/.test(isbn)) {
    let s = 0;
    for (let i = 0; i < 13; i++) s += Number(isbn[i]) * (i % 2 === 0 ? 1 : 3);
    return s % 10 === 0;
  }
  return false;
}

/** Thêm chữ số kiểm tra cho 12 chữ số đầu của ISBN-13. */
export function isbn13(first12: string): string {
  if (!/^\d{12}$/.test(first12)) throw new Error('Cần 12 chữ số');
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return first12 + String((10 - (s % 10)) % 10);
}

/** BR-02: chuẩn hóa mã vạch bản sách để so trùng: bỏ khoảng trắng; in hoa. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/\s+/g, '');
}

// ---------------- hạn trả, hạn thẻ, phí quá hạn
/** Cuối ngày (23:59:59.999 giờ thư viện) của ngày chứa epochMs. */
export function endOfBusinessDay(epochMs: number, timeZone: string): number {
  const next = zonedDateToEpoch(businessDate(epochMs + DAY_MS, timeZone), timeZone);
  const today = zonedDateToEpoch(businessDate(epochMs, timeZone), timeZone);
  // next có thể là ngày kế (bình thường) hoặc cách 2 ngày khi đổi giờ; lấy đầu ngày kế của "today"
  return (next > today + DAY_MS + 2 * HOUR_MS ? today + DAY_MS : next) - 1;
}

/** BR-06: hạn trả = cuối ngày (giờ thư viện) sau `days` ngày kể từ `from`. */
export function dueDateFrom(from: number, days: number, timeZone: string): number {
  return endOfBusinessDay(from + Math.max(0, days) * DAY_MS, timeZone);
}

/** Cộng tháng theo lịch (UTC), giữ ngày trong tháng (31/1 + 1 tháng = 28|29/2). */
export function addMonths(epochMs: number, months: number): number {
  const d = new Date(epochMs);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target.getTime();
}

/** BR-03: hạn thẻ mới khi cấp / gia hạn = cuối ngày của max(hạn cũ, hôm nay) + số tháng của hạng thẻ. */
export function nextCardExpiry(currentExpiry: number | null, now: number, months: number, timeZone: string): number {
  const from = currentExpiry && currentExpiry > now ? currentExpiry : now;
  // Cộng tháng trên NGÀY theo giờ thư viện (không theo UTC: trước 7:00 sáng giờ VN ngày UTC còn là hôm qua).
  const ymd = businessDate(from, timeZone);
  const y = Number(ymd.slice(0, 4)), m = Number(ymd.slice(4, 6)) - 1, d = Number(ymd.slice(6, 8));
  const lastDay = new Date(Date.UTC(y, m + months + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m + months, Math.min(d, lastDay)));
  const target = `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, '0')}${String(t.getUTCDate()).padStart(2, '0')}`;
  return endOfBusinessDay(zonedDateToEpoch(target, timeZone), timeZone);
}

/**
 * BR-09: phí quá hạn của một cuốn. Trễ trong ân hạn (phút) thì 0; quá ân hạn tính tròn NGÀY × phí / ngày.
 * capMinor (giá bìa) > 0 thì phí quá hạn không vượt mức này.
 */
export function lateFee(
  dueAt: number,
  returnedAt: number,
  dayFeeMinor: number,
  graceMinutes: number,
  capMinor: number | null = null,
): { lateMs: number; lateDays: number; feeMinor: number } {
  const lateMs = Math.max(0, returnedAt - dueAt);
  if (lateMs <= graceMinutes * 60_000) return { lateMs, lateDays: 0, feeMinor: 0 };
  const lateDays = Math.max(1, Math.ceil(lateMs / DAY_MS));
  let feeMinor = lateDays * Math.max(0, dayFeeMinor);
  if (capMinor !== null && capMinor > 0) feeMinor = Math.min(feeMinor, capMinor);
  return { lateMs, lateDays, feeMinor };
}

/** Số ngày quá hạn (0 nếu chưa quá hạn), làm tròn lên. */
export function overdueDays(dueAt: number, now: number): number {
  return now > dueAt ? Math.ceil((now - dueAt) / DAY_MS) : 0;
}

/** Phí thuê sau giảm theo hạng thẻ (phần vạn), làm tròn về đồng. */
export function tierRentFee(rentFeeMinor: number, discountBp: number): number {
  const bp = Math.min(10000, Math.max(0, discountBp));
  return rentFeeMinor - Math.round((rentFeeMinor * bp) / 10000);
}

// ---------------- khóa thẻ (BR-04)
export interface CardState {
  /** null = chưa cấp thẻ */
  tierId: string | null;
  cardExpiresAt: number | null;
  locked: boolean;
  lockReason: string | null;
  /** Số ngày quá hạn lớn nhất trong các cuốn đang mượn */
  maxOverdueDays: number;
  /** Nợ = công nợ + tiền còn phải thu của phiếu đã trả chưa quyết toán */
  debtMinor: number;
}
export interface LockPolicy {
  /** Có cuốn quá hạn hơn số ngày này thì khóa mượn (0 = quá hạn là khóa). */
  lockOverdueDays: number;
  /** Nợ lớn hơn mức này thì khóa mượn (0 = có nợ là khóa). */
  lockDebtMinor: number;
}
export type CardBlock = { code: 'NO_CARD' | 'EXPIRED' | 'LOCKED' | 'OVERDUE' | 'DEBT'; message: string };

/** BR-04: các lý do thẻ không được mượn / gia hạn / đặt giữ. LOCKED (khóa tay) không duyệt vượt được. */
export function cardBlocks(s: CardState, policy: LockPolicy, now: number): CardBlock[] {
  const out: CardBlock[] = [];
  if (!s.tierId || !s.cardExpiresAt) out.push({ code: 'NO_CARD', message: 'Bạn đọc chưa được cấp thẻ' });
  else if (s.cardExpiresAt < now) out.push({ code: 'EXPIRED', message: 'Thẻ bạn đọc đã hết hạn' });
  if (s.locked) out.push({ code: 'LOCKED', message: `Thẻ đang bị khóa${s.lockReason ? `: ${s.lockReason}` : ''}` });
  if (s.maxOverdueDays > policy.lockOverdueDays) out.push({ code: 'OVERDUE', message: `Có sách quá hạn ${s.maxOverdueDays} ngày` });
  if (s.debtMinor > policy.lockDebtMinor) out.push({ code: 'DEBT', message: `Còn nợ ${s.debtMinor.toLocaleString('vi-VN')} đồng` });
  return out;
}

export type CardStatus = 'none' | 'active' | 'expired' | 'locked' | 'blocked';
export const CARD_STATUS_LABELS: Record<CardStatus, string> = {
  none: 'Chưa có thẻ',
  active: 'Đang hiệu lực',
  expired: 'Hết hạn',
  locked: 'Đang khóa',
  blocked: 'Tạm khóa mượn',
};
export function cardStatus(blocks: CardBlock[]): CardStatus {
  const has = (c: CardBlock['code']) => blocks.some((b) => b.code === c);
  if (has('NO_CARD')) return 'none';
  if (has('LOCKED')) return 'locked';
  if (has('EXPIRED')) return 'expired';
  if (blocks.length) return 'blocked';
  return 'active';
}

// ---------------- nhãn trạng thái
export const LOAN_STATUSES = ['active', 'returned', 'closed'] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];
export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  active: 'Đang mượn',
  returned: 'Đã trả sách',
  closed: 'Đã quyết toán',
};

export const ITEM_STATUSES = ['out', 'returned', 'lost'] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  out: 'Đang mượn',
  returned: 'Đã trả',
  lost: 'Báo mất',
};

export const RETURN_CONDITIONS = ['ok', 'damaged', 'lost'] as const;
export type ReturnCondition = (typeof RETURN_CONDITIONS)[number];
export const RETURN_CONDITION_LABELS: Record<ReturnCondition, string> = {
  ok: 'Bình thường',
  damaged: 'Hư hỏng',
  lost: 'Mất',
};

export const COPY_STATES = ['available', 'on_loan', 'on_hold', 'repair', 'lost', 'retired', 'sold'] as const;
export type CopyState = (typeof COPY_STATES)[number];
export const COPY_STATE_LABELS: Record<CopyState, string> = {
  available: 'Trên kệ',
  on_loan: 'Đang cho mượn',
  on_hold: 'Giữ chờ bạn đọc',
  repair: 'Đang sửa',
  lost: 'Đã mất',
  retired: 'Ngừng lưu hành',
  sold: 'Đã thanh lý',
};
/** Bản sách không còn lưu hành: không cho mượn, không tính vào kiểm kê. */
export const COPY_GONE_STATES: CopyState[] = ['lost', 'retired', 'sold'];

export const COPY_CONDITIONS = ['new', 'good', 'fair', 'worn'] as const;
export type CopyCondition = (typeof COPY_CONDITIONS)[number];
export const COPY_CONDITION_LABELS: Record<CopyCondition, string> = {
  new: 'Mới',
  good: 'Tốt',
  fair: 'Khá',
  worn: 'Cũ',
};

/** Thể loại gợi ý (người dùng có thể gõ thể loại khác). */
export const CATEGORY_SUGGESTIONS = ['Văn học', 'Thiếu nhi', 'Truyện tranh', 'Kinh tế', 'Kỹ năng sống', 'Khoa học', 'Giáo khoa, tham khảo', 'Ngoại ngữ', 'Lịch sử', 'Tâm lý', 'Khác'];

export const RESERVATION_STATUSES = ['waiting', 'ready', 'fulfilled', 'cancelled', 'expired'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  waiting: 'Đang chờ',
  ready: 'Sách đã về, chờ lấy',
  fulfilled: 'Đã mượn',
  cancelled: 'Đã hủy',
  expired: 'Quá hạn lấy',
};

export const CHARGE_KINDS = ['late', 'damage', 'loss', 'other', 'adjust'] as const;
export type ChargeKind = (typeof CHARGE_KINDS)[number];
export const CHARGE_KIND_LABELS: Record<ChargeKind, string> = {
  late: 'Phí quá hạn',
  damage: 'Bồi thường hư hỏng',
  loss: 'Bồi thường mất sách',
  other: 'Phí khác',
  adjust: 'Điều chỉnh',
};

export const PAYMENT_KINDS = ['deposit', 'deposit_refund', 'payment', 'refund', 'deposit_apply', 'to_debt'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = {
  deposit: 'Thu cọc',
  deposit_refund: 'Hoàn cọc',
  payment: 'Thu tiền',
  refund: 'Hoàn tiền',
  deposit_apply: 'Cấn trừ cọc',
  to_debt: 'Ghi công nợ',
};

export const CARD_FEE_KINDS = ['issue', 'renew', 'change'] as const;
export type CardFeeKind = (typeof CARD_FEE_KINDS)[number];
export const CARD_FEE_KIND_LABELS: Record<CardFeeKind, string> = {
  issue: 'Cấp thẻ',
  renew: 'Gia hạn thẻ',
  change: 'Đổi hạng thẻ',
};

export const INVENTORY_STATUSES = ['open', 'closed', 'cancelled'] as const;
export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];
export const INVENTORY_STATUS_LABELS: Record<InventoryStatus, string> = {
  open: 'Đang kiểm',
  closed: 'Đã chốt',
  cancelled: 'Đã hủy',
};

export const METHOD_LABELS: Record<string, string> = { cash: 'Tiền mặt', bank_transfer: 'Chuyển khoản', card: 'Thẻ', debt: 'Ghi nợ', internal: 'Nội bộ' };

// ---------------- tiền của phiếu mượn
export interface LoanMoney {
  baseMinor: number;
  chargesMinor: number;
  discountMinor: number;
  totalMinor: number;
  paidMinor: number;
  depositHeldMinor: number;
  balanceMinor: number;
}

/** BR-12: tổng hợp tiền một phiếu: phí thuê + phụ phí − giảm giá; đã thu; cọc đang giữ; còn phải thu. */
export function loanMoney(baseMinor: number, discountMinor: number, charges: number[], payments: { kind: PaymentKind; amountMinor: number }[]): LoanMoney {
  const chargesMinor = charges.reduce((a, b) => a + b, 0);
  const sum = (k: PaymentKind) => payments.filter((p) => p.kind === k).reduce((a, p) => a + p.amountMinor, 0);
  const depositHeldMinor = sum('deposit') - sum('deposit_refund') - sum('deposit_apply');
  const paidMinor = sum('payment') + sum('deposit_apply') + sum('to_debt') - sum('refund');
  const totalMinor = baseMinor + chargesMinor - discountMinor;
  return { baseMinor, chargesMinor, discountMinor, totalMinor, paidMinor, depositHeldMinor, balanceMinor: totalMinor - paidMinor };
}

/** Chia một số tiền theo trọng số; tổng các phần luôn bằng số gốc (phần dư dồn vào phần cuối). */
export function allocate(totalMinor: number, weights: number[]): number[] {
  if (!weights.length) return [];
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  let left = totalMinor;
  return weights.map((w, i) => {
    if (i === weights.length - 1) return left;
    const part = sumW > 0 ? Math.round((totalMinor * Math.max(0, w)) / sumW) : Math.round(totalMinor / weights.length);
    left -= part;
    return part;
  });
}

/**
 * BR-16: so sánh kiểm kê. expected = bản lẽ ra có trên kệ (id → kệ ghi nhận); scanned = bản quét được (id → kệ lúc quét).
 * Trả: đủ, sai vị trí, thiếu, thừa (quét được nhưng không nằm trong danh sách lẽ ra có).
 */
export function compareInventory(expected: Map<string, string | null>, scanned: Map<string, string | null>) {
  const found: string[] = [];
  const misplaced: string[] = [];
  const missing: string[] = [];
  const unexpected: string[] = [];
  for (const [id, shelf] of expected) {
    if (!scanned.has(id)) missing.push(id);
    else {
      found.push(id);
      const seen = scanned.get(id);
      if (seen && (shelf ?? '').toUpperCase() !== seen.toUpperCase()) misplaced.push(id);
    }
  }
  for (const id of scanned.keys()) if (!expected.has(id)) unexpected.push(id);
  return { found, misplaced, missing, unexpected };
}
