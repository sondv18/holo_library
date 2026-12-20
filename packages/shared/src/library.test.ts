// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  HOUR_MS,
  addMonths,
  cardBlocks,
  cardStatus,
  compareInventory,
  dueDateFrom,
  isValidIsbn,
  isbn13,
  lateFee,
  loanMoney,
  nextCardExpiry,
  normalizeCode,
  normalizeIsbn,
  overdueDays,
  tierRentFee,
} from './library.ts';
import { businessDate } from './time.ts';

const TZ = 'Asia/Ho_Chi_Minh';

describe('BR-01 ISBN', () => {
  it('chuẩn hóa và kiểm tra chữ số kiểm tra', () => {
    expect(normalizeIsbn('978-604-1-23456-7 ')).toBe('9786041234567');
    expect(isValidIsbn('9780306406157')).toBe(true);
    expect(isValidIsbn('9780306406158')).toBe(false);
    expect(isValidIsbn('080442957X')).toBe(true);
    expect(isValidIsbn('0804429570')).toBe(false);
    expect(isValidIsbn(isbn13('978604000123'))).toBe(true);
  });
});

describe('BR-02 mã vạch', () => {
  it('bỏ khoảng trắng, in hoa', () => {
    expect(normalizeCode(' s00001-01 ')).toBe('S00001-01');
  });
});

describe('BR-03 hạn thẻ', () => {
  it('cộng tháng giữ ngày cuối tháng', () => {
    expect(new Date(addMonths(Date.UTC(2027, 0, 31), 1)).getUTCDate()).toBe(28);
  });
  it('gia hạn sớm cộng dồn từ hạn cũ; hết hạn thì tính từ hôm nay', () => {
    const now = Date.UTC(2026, 11, 14, 3);
    const old = now + 10 * DAY_MS;
    expect(nextCardExpiry(old, now, 12, TZ)).toBeGreaterThan(old + 364 * DAY_MS);
    const expired = now - 10 * DAY_MS;
    const e = nextCardExpiry(expired, now, 12, TZ);
    expect(e).toBeLessThan(now + 367 * DAY_MS);
    expect(e).toBeGreaterThan(now + 364 * DAY_MS);
  });
  it('cộng tháng theo ngày giờ thư viện, không theo UTC (cấp thẻ lúc 6:00 sáng 31/1 giờ VN)', () => {
    // 31/01/2027 06:00 giờ VN = 30/01 23:00 UTC: theo UTC sẽ ra 28/02 23:00 UTC = 01/03 giờ VN (sai một ngày)
    const issued = Date.UTC(2027, 0, 30, 23);
    const e = nextCardExpiry(null, issued, 1, 'Asia/Ho_Chi_Minh');
    expect(businessDate(e, 'Asia/Ho_Chi_Minh')).toBe('20270228');
    expect(businessDate(e + 1, 'Asia/Ho_Chi_Minh')).toBe('20270301');
    // 12 tháng từ 15/03/2027 05:00 giờ VN (14/03 UTC) => hết ngày 15/03/2028
    expect(businessDate(nextCardExpiry(null, Date.UTC(2027, 2, 14, 22), 12, 'Asia/Ho_Chi_Minh'), 'Asia/Ho_Chi_Minh')).toBe('20280315');
  });
});

describe('BR-04 khóa thẻ', () => {
  const base = { tierId: 't', cardExpiresAt: 2e12, locked: false, lockReason: null, maxOverdueDays: 0, debtMinor: 0 };
  const policy = { lockOverdueDays: 0, lockDebtMinor: 0 };
  it('các lý do khóa', () => {
    expect(cardStatus(cardBlocks(base, policy, 1e12))).toBe('active');
    expect(cardStatus(cardBlocks({ ...base, tierId: null }, policy, 1e12))).toBe('none');
    expect(cardStatus(cardBlocks({ ...base, cardExpiresAt: 1 }, policy, 1e12))).toBe('expired');
    expect(cardStatus(cardBlocks({ ...base, locked: true }, policy, 1e12))).toBe('locked');
    expect(cardStatus(cardBlocks({ ...base, maxOverdueDays: 1 }, policy, 1e12))).toBe('blocked');
    expect(cardBlocks({ ...base, maxOverdueDays: 3 }, { ...policy, lockOverdueDays: 7 }, 1e12)).toHaveLength(0);
    expect(cardBlocks({ ...base, debtMinor: 5000 }, { ...policy, lockDebtMinor: 10000 }, 1e12)).toHaveLength(0);
    expect(cardBlocks({ ...base, debtMinor: 5000 }, policy, 1e12)[0]!.code).toBe('DEBT');
  });
});

describe('BR-06 hạn trả', () => {
  it('cuối ngày giờ thư viện sau số ngày mượn', () => {
    const from = Date.UTC(2026, 11, 14, 3); // 10:00 14/12 giờ VN
    const due = dueDateFrom(from, 14, TZ);
    expect(due).toBe(Date.UTC(2026, 11, 28, 17) - 1); // 23:59:59.999 28/12 giờ VN
  });
});

describe('BR-09 phí quá hạn', () => {
  it('trong ân hạn không tính; tròn lên theo ngày; trần giá bìa', () => {
    const due = 1_000_000_000_000;
    expect(lateFee(due, due + 30 * 60_000, 2000, 60).feeMinor).toBe(0);
    expect(lateFee(due, due + HOUR_MS, 2000, 0)).toMatchObject({ lateDays: 1, feeMinor: 2000 });
    expect(lateFee(due, due + DAY_MS + 1, 2000, 0).feeMinor).toBe(4000);
    expect(lateFee(due, due + 100 * DAY_MS, 2000, 0, 50_000).feeMinor).toBe(50_000);
    expect(overdueDays(due, due - 1)).toBe(0);
    expect(overdueDays(due, due + 1)).toBe(1);
  });
});

describe('phí thuê theo hạng, tiền phiếu (BR-12)', () => {
  it('giảm theo phần vạn', () => {
    expect(tierRentFee(5000, 5000)).toBe(2500);
    expect(tierRentFee(5000, 10000)).toBe(0);
  });
  it('cọc, đã thu, còn phải thu', () => {
    const m = loanMoney(10_000, 0, [6_000], [
      { kind: 'deposit', amountMinor: 50_000 },
      { kind: 'payment', amountMinor: 10_000 },
      { kind: 'deposit_apply', amountMinor: 6_000 },
    ]);
    expect(m).toMatchObject({ totalMinor: 16_000, paidMinor: 16_000, depositHeldMinor: 44_000, balanceMinor: 0 });
  });
});

describe('BR-16 so khớp kiểm kê', () => {
  it('đủ, sai kệ, thiếu, thừa', () => {
    const r = compareInventory(
      new Map([
        ['a', 'A1'],
        ['b', 'A1'],
        ['c', 'A2'],
      ]),
      new Map([
        ['a', 'a1'],
        ['b', 'B1'],
        ['x', 'A1'],
      ]),
    );
    expect(r).toEqual({ found: ['a', 'b'], misplaced: ['b'], missing: ['c'], unexpected: ['x'] });
  });
});
