// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm thử nghiệp vụ thư viện qua HTTP, đặt tên theo mã quy tắc BR-xx (docs/02-dac-ta.md).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isbn13 } from '@library/shared';
import {
  Client,
  DAY,
  HOUR,
  approvalToken,
  createCopy,
  createReader,
  createTier,
  createTitle,
  idem,
  lend,
  mainBranch,
  makeEnv,
  openShift,
  readerWithCard,
  staff,
  type TestEnv,
} from './helpers.ts';

let env: TestEnv;
let c: Client;
beforeEach(async () => {
  env = await makeEnv();
  c = await Client.login(env);
  await openShift(c);
});
afterEach(async () => {
  await env.close();
});

/** Thẻ + một đầu sách có `n` bản, sẵn sàng cho mượn. */
async function basic(n = 1, tierOver: Record<string, unknown> = {}, titleOver: Record<string, unknown> = {}) {
  const tier = await createTier(c, tierOver);
  const title = await createTitle(c, 'Sách test', titleOver);
  const copies = [];
  for (let i = 0; i < n; i++) copies.push(await createCopy(c, title.id));
  const reader = await readerWithCard(c, tier.id);
  return { tier, title, copies, reader };
}

describe('BR-01 đầu sách, ISBN', () => {
  it('kiểm tra chữ số kiểm tra và chặn trùng ISBN', async () => {
    const bad = await c.post('/titles', { name: 'A', isbn: '9786040000000', priceMinor: 0, rentFeeMinor: 0, depositMinor: 0 });
    expect(bad.statusCode).toBe(422);
    const isbn = isbn13('978604000001');
    const t = await createTitle(c, 'A', { isbn: isbn.slice(0, 3) + '-' + isbn.slice(3) });
    expect(t.isbn).toBe(isbn);
    expect(t.code).toMatch(/^S\d{5}$/);
    const dup = await c.post('/titles', { name: 'B', isbn, priceMinor: 0, rentFeeMinor: 0, depositMinor: 0 });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe('DUPLICATE_ISBN');
    const search = await c.ok<any>('GET', `/titles?q=${isbn}`);
    expect(search.items.map((x: any) => x.id)).toEqual([t.id]);
  });
});

describe('BR-02 bản sách, mã vạch, vị trí kệ', () => {
  it('mã tự sinh theo đầu sách, không trùng, tìm được bằng quét mã', async () => {
    const t = await createTitle(c);
    const a = await createCopy(c, t.id, { shelf: 'B2' });
    expect(a.code).toBe(`${t.code}-01`);
    expect(a.state).toBe('available');
    const bulk = await c.ok<any>('POST', '/copies/bulk', { titleId: t.id, branchId: await mainBranch(c), quantity: 3, shelf: 'B2' });
    expect(bulk.ids).toHaveLength(3);
    const dup = await c.post('/copies', { titleId: t.id, branchId: await mainBranch(c), code: a.code.toLowerCase() });
    expect(dup.json().code).toBe('DUPLICATE_CODE');
    const found = await c.ok<any>('GET', `/copies/by-code/${encodeURIComponent(' ' + a.code.toLowerCase())}`);
    expect(found.id).toBe(a.id);
    const title = await c.ok<any>('GET', `/titles/${t.id}`);
    expect(title.copies).toBe(4);
  });
});

describe('BR-03 thẻ bạn đọc, phí thường niên', () => {
  it('cấp thẻ thu phí vào ca, gia hạn cộng dồn hạn thẻ, chống gửi trùng', async () => {
    const tier = await createTier(c, { annualFeeMinor: 120_000, cardMonths: 12 });
    const r = await createReader(c);
    const key = idem();
    const first = await c.ok<any>('POST', `/readers/${r.id}/card`, { tierId: tier.id, method: 'cash', idempotencyKey: key });
    expect(first.kind).toBe('issue');
    const again = await c.ok<any>('POST', `/readers/${r.id}/card`, { tierId: tier.id, method: 'cash', idempotencyKey: key });
    expect(again.feeId).toBe(first.feeId);
    expect((await c.ok<any[]>('GET', `/readers/${r.id}/card-fees`)).length).toBe(1);
    const renew = await c.ok<any>('POST', `/readers/${r.id}/card`, { tierId: tier.id, method: 'cash', idempotencyKey: idem() });
    expect(renew.kind).toBe('renew');
    expect(renew.expiresAt - first.expiresAt).toBeGreaterThan(360 * DAY);
    const reader = await c.ok<any>('GET', `/readers/${r.id}`);
    expect(reader.cardStatus).toBe('active');
    const shift = await c.ok<any>('GET', '/shifts/current');
    expect(JSON.stringify(shift)).toContain('240000');
  });
  it('chưa có thẻ thì không cho mượn', async () => {
    const t = await createTitle(c);
    const cp = await createCopy(c, t.id);
    const r = await createReader(c);
    const res = await lend(c, r.id, [cp.id]);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('NO_CARD');
  });
});

describe('BR-04 khóa thẻ', () => {
  it('khóa tay chặn cứng; thẻ hết hạn cần quản lý duyệt', async () => {
    const { reader, copies, tier } = await basic(2, { cardMonths: 1 });
    await c.ok('POST', `/readers/${reader.id}/lock`, { locked: true, reason: 'Làm rách sách nhiều lần' });
    const locked = await lend(c, reader.id, [copies[0].id]);
    expect(locked.json().code).toBe('CANNOT_LEND');
    await c.ok('POST', `/readers/${reader.id}/lock`, { locked: false, reason: 'Đã nhắc nhở' });
    env.clock.now += 40 * DAY;
    const lib = await staff(env, c, 'librarian');
    const exp = await lend(lib, reader.id, [copies[0].id]);
    expect(exp.statusCode).toBe(428);
    const token = await approvalToken(lib, 'loans.waive');
    const ok = await lend(lib, reader.id, [copies[0].id], {}, { 'x-approval-token': token });
    expect(ok.statusCode).toBe(200);
    expect(tier.id).toBeTruthy();
  });
  it('có sách quá hạn thì tạm khóa mượn thêm', async () => {
    const tier = await createTier(c);
    const t1 = await createTitle(c, 'Một');
    const t2 = await createTitle(c, 'Hai');
    const a = await createCopy(c, t1.id);
    const b = await createCopy(c, t2.id);
    const r = await readerWithCard(c, tier.id);
    expect((await lend(c, r.id, [a.id])).statusCode).toBe(200);
    env.clock.now += 16 * DAY;
    const reader = await c.ok<any>('GET', `/readers/${r.id}`);
    expect(reader.cardStatus).toBe('blocked');
    expect(reader.blocks.map((x: any) => x.code)).toContain('OVERDUE');
    const lib = await staff(env, c, 'librarian');
    expect((await lend(lib, r.id, [b.id])).statusCode).toBe(428);
  });
});

describe('BR-05 số sách tối đa, không mượn trùng đầu sách', () => {
  it('vượt số cuốn của hạng cần duyệt; hai bản cùng đầu sách bị chặn', async () => {
    const tier = await createTier(c, { maxLoans: 1 });
    const t1 = await createTitle(c, 'Một');
    const t2 = await createTitle(c, 'Hai');
    const a1 = await createCopy(c, t1.id);
    const a2 = await createCopy(c, t1.id);
    const b = await createCopy(c, t2.id);
    const r = await readerWithCard(c, tier.id);
    const same = await lend(c, r.id, [a1.id, a2.id]);
    expect(same.json().code).toBe('CANNOT_LEND');
    const lib = await staff(env, c, 'librarian');
    expect((await lend(lib, r.id, [a1.id, b.id])).statusCode).toBe(428);
    const preview = await lib.ok<any>('POST', '/loans/preview', { customerId: r.id, copyIds: [a1.id, b.id] });
    expect(preview.soft.join()).toContain('Vượt số sách tối đa');
  });
});

describe('BR-06 mượn bằng quét mã, hạn trả', () => {
  it('hạn trả là cuối ngày sau số ngày của hạng; bản chuyển đang mượn; chống gửi trùng', async () => {
    const { reader, copies, title } = await basic(1);
    const clientKey = idem();
    const r1 = await lend(c, reader.id, [copies[0].id], { clientKey, pay: { method: 'cash' } });
    expect(r1.statusCode).toBe(200);
    const loan = r1.json();
    const r2 = await lend(c, reader.id, [copies[0].id], { clientKey, pay: { method: 'cash' } });
    expect(r2.json().id).toBe(loan.id);
    expect(loan.code).toMatch(/^PM/);
    // Kiểm theo múi giờ thư viện trong cài đặt, không phụ thuộc múi giờ máy chạy test.
    const { timezone } = await c.ok<any>('GET', '/settings');
    const local = (ms: number) => new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(ms);
    expect(local(loan.items[0].dueAt)).toMatch(/ 23:59$/);
    expect(local(loan.items[0].dueAt + 1)).toMatch(/ 00:00$/);
    expect(local(loan.items[0].dueAt).slice(0, 10)).toBe(local(env.clock.now + 14 * DAY).slice(0, 10));
    expect(loan.items[0].dueAt - env.clock.now).toBeGreaterThan(14 * DAY - 11 * HOUR);
    expect(loan.money.paidMinor).toBe(title.rentFeeMinor);
    expect((await c.ok<any>('GET', `/copies/${copies[0].id}`)).state).toBe('on_loan');
    const again = await lend(c, reader.id, [copies[0].id]);
    expect(again.json().code).toBe('CANNOT_LEND');
    const byCode = await c.ok<any>('GET', `/loans/by-copy/${copies[0].code}`);
    expect(byCode.loan.id).toBe(loan.id);
  });
  it('hạng thẻ yêu cầu cọc: chưa thu cọc cần duyệt, có thu thì giữ cọc', async () => {
    const { reader, copies, title } = await basic(1, { depositRequired: true });
    const lib = await staff(env, c, 'librarian');
    expect((await lend(lib, reader.id, [copies[0].id])).statusCode).toBe(428);
    const ok = (await lend(lib, reader.id, [copies[0].id], { pay: { method: 'cash' } })).json();
    expect(ok.money.depositHeldMinor).toBe(title.depositMinor);
  });
});

describe('BR-07 gia hạn', () => {
  it('gia hạn khi chưa quá hạn, cộng phí thuê, không vượt số lần', async () => {
    const { reader, copies } = await basic(1, { maxRenewals: 1 });
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    env.clock.now += 10 * DAY;
    const r = await c.ok<any>('POST', `/loans/${loan.id}/renew`, { itemIds: [loan.items[0].id] });
    expect(r.items[0].renewCount).toBe(1);
    expect(r.items[0].dueAt).toBeGreaterThan(loan.items[0].dueAt + 13 * DAY);
    expect(r.money.baseMinor).toBe(2 * loan.money.baseMinor);
    const twice = await c.post(`/loans/${loan.id}/renew`, { itemIds: [loan.items[0].id] });
    expect(twice.json().code).toBe('CANNOT_RENEW');
  });
  it('không gia hạn khi có người đang chờ đặt giữ', async () => {
    const { reader, copies, tier, title } = await basic(1, { maxRenewals: 3 });
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    const other = await readerWithCard(c, tier.id, 'Người chờ');
    await c.ok('POST', '/reservations', { titleId: title.id, customerId: other.id, branchId: await mainBranch(c), clientKey: idem() });
    const res = await c.post(`/loans/${loan.id}/renew`, { itemIds: [loan.items[0].id] });
    expect(res.json().code).toBe('CANNOT_RENEW');
    expect(res.json().message).toContain('đang chờ');
  });
  it('không gia hạn sách đã quá hạn', async () => {
    const { reader, copies } = await basic(1);
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    env.clock.now += 20 * DAY;
    expect((await c.post(`/loans/${loan.id}/renew`, { itemIds: [loan.items[0].id] })).json().code).toBe('CANNOT_RENEW');
  });
});

describe('BR-08 đặt giữ, hàng chờ', () => {
  it('chỉ đặt khi hết bản trên kệ; trả sách thì giữ cho người đầu hàng; người khác không mượn được', async () => {
    const { reader, copies, tier, title } = await basic(1);
    const branchId = await mainBranch(c);
    const p1 = await readerWithCard(c, tier.id, 'Chờ 1');
    const p2 = await readerWithCard(c, tier.id, 'Chờ 2');
    const early = await c.post('/reservations', { titleId: title.id, customerId: p1.id, branchId, clientKey: idem() });
    expect(early.json().code).toBe('COPY_AVAILABLE');
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    const v1 = await c.ok<any>('POST', '/reservations', { titleId: title.id, customerId: p1.id, branchId, clientKey: idem() });
    env.clock.now += 1000;
    await c.ok('POST', '/reservations', { titleId: title.id, customerId: p2.id, branchId, clientKey: idem() });
    const dup = await c.post('/reservations', { titleId: title.id, customerId: p1.id, branchId, clientKey: idem() });
    expect(dup.json().code).toBe('ALREADY_RESERVED');
    await c.ok('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
    expect((await c.ok<any>('GET', `/copies/${copies[0].id}`)).state).toBe('on_hold');
    const r1 = await c.ok<any>('GET', `/reservations?titleId=${title.id}`);
    expect(r1.find((x: any) => x.id === v1.id).status).toBe('ready');
    expect((await lend(c, p2.id, [copies[0].id])).json().code).toBe('CANNOT_LEND');
    const got = (await lend(c, p1.id, [copies[0].id])).json();
    expect(got.status).toBe('active');
    const after = await c.ok<any[]>('GET', `/reservations?titleId=${title.id}`);
    expect(after.find((x: any) => x.id === v1.id).status).toBe('fulfilled');
  });
  it('quá hạn lấy thì chuyển cho người kế tiếp', async () => {
    const { reader, copies, tier, title } = await basic(1);
    const branchId = await mainBranch(c);
    const p1 = await readerWithCard(c, tier.id, 'Chờ 1');
    const p2 = await readerWithCard(c, tier.id, 'Chờ 2');
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    await c.ok('POST', '/reservations', { titleId: title.id, customerId: p1.id, branchId, clientKey: idem() });
    env.clock.now += 1000;
    await c.ok('POST', '/reservations', { titleId: title.id, customerId: p2.id, branchId, clientKey: idem() });
    await c.ok('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
    env.clock.now += 5 * DAY;
    const list = await c.ok<any[]>('GET', `/reservations?titleId=${title.id}`);
    expect(list.find((x: any) => x.customerId === p1.id).status).toBe('expired');
    expect(list.find((x: any) => x.customerId === p2.id).status).toBe('ready');
  });
});

describe('BR-09 phí quá hạn theo ngày', () => {
  it('tính tròn ngày sau ân hạn, không vượt giá bìa', async () => {
    const { reader, copies } = await basic(1, { lateDayFeeMinor: 3_000 });
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    env.clock.now = loan.items[0].dueAt + 2 * DAY + HOUR;
    const r = await c.ok<any>('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
    const late = r.charges.find((x: any) => x.kind === 'late');
    expect(late.amountMinor).toBe(9_000);
    expect(r.status).toBe('returned');
  });
  it('trần giá bìa', async () => {
    const { reader, copies } = await basic(1, { lateDayFeeMinor: 10_000 }, { priceMinor: 30_000 });
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    env.clock.now = loan.items[0].dueAt + 30 * DAY;
    const r = await c.ok<any>('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
    expect(r.charges.find((x: any) => x.kind === 'late').amountMinor).toBe(30_000);
  });
});

describe('BR-10 trả từng cuốn', () => {
  it('trả một phần giữ phiếu đang mượn; trả đủ và không nợ thì tự đóng', async () => {
    const tier = await createTier(c);
    const t1 = await createTitle(c, 'Một', { rentFeeMinor: 0 });
    const t2 = await createTitle(c, 'Hai', { rentFeeMinor: 0 });
    const a = await createCopy(c, t1.id);
    const b = await createCopy(c, t2.id);
    const r = await readerWithCard(c, tier.id);
    const loan = (await lend(c, r.id, [a.id, b.id])).json();
    const p = await c.ok<any>('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
    expect(p.status).toBe('active');
    expect(p.outCount).toBe(1);
    const f = await c.ok<any>('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[1].id, condition: 'ok' }], clientKey: idem() });
    expect(f.status).toBe('closed');
  });
});

describe('BR-11 hỏng / mất, bồi thường cần xác nhận', () => {
  it('bồi thường cần bạn đọc xác nhận; mất mặc định giá bìa; hỏng chuyển sửa', async () => {
    const tier = await createTier(c);
    const t1 = await createTitle(c, 'Một', { priceMinor: 80_000 });
    const t2 = await createTitle(c, 'Hai');
    const a = await createCopy(c, t1.id);
    const b = await createCopy(c, t2.id);
    const r = await readerWithCard(c, tier.id);
    const loan = (await lend(c, r.id, [a.id, b.id])).json();
    const items = [
      { itemId: loan.items[0].id, condition: 'lost' },
      { itemId: loan.items[1].id, condition: 'damaged', feeMinor: 20_000, note: 'Rách bìa' },
    ];
    const no = await c.post(`/loans/${loan.id}/return`, { items, clientKey: idem() });
    expect(no.statusCode).toBe(422);
    const ok = await c.ok<any>('POST', `/loans/${loan.id}/return`, { items, customerConfirmed: true, clientKey: idem() });
    expect(ok.charges.find((x: any) => x.kind === 'loss').amountMinor).toBe(80_000);
    expect(ok.charges.find((x: any) => x.kind === 'damage').amountMinor).toBe(20_000);
    expect((await c.ok<any>('GET', `/copies/${a.id}`)).state).toBe('lost');
    expect((await c.ok<any>('GET', `/copies/${b.id}`)).state).toBe('repair');
  });
});

describe('BR-12 quyết toán, cọc, công nợ', () => {
  it('cấn cọc vào phí, hoàn phần cọc dư, đóng phiếu', async () => {
    const { reader, copies, title } = await basic(1, { depositRequired: true, lateDayFeeMinor: 5_000 });
    const loan = (await lend(c, reader.id, [copies[0].id], { pay: { method: 'cash' } })).json();
    env.clock.now = loan.items[0].dueAt + 2 * DAY;
    const ret = await c.ok<any>('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
    expect(ret.money.balanceMinor).toBe(10_000);
    const s = await c.ok<any>('POST', `/loans/${loan.id}/settle`, { collectMethod: 'cash', refundMethod: 'cash', idempotencyKey: idem() });
    expect(s.status).toBe('closed');
    const refund = s.payments.find((x: any) => x.kind === 'deposit_refund');
    expect(refund.amountMinor).toBe(title.depositMinor - 10_000);
  });
  it('ghi công nợ rồi thu nợ', async () => {
    const { reader, copies } = await basic(1, { lateDayFeeMinor: 5_000 });
    const loan = (await lend(c, reader.id, [copies[0].id], { pay: { method: 'cash' } })).json();
    env.clock.now = loan.items[0].dueAt + 3 * DAY;
    await c.ok('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
    await c.ok('POST', `/loans/${loan.id}/settle`, { collectMethod: 'debt', idempotencyKey: idem() });
    const rd = await c.ok<any>('GET', `/readers/${reader.id}`);
    expect(rd.debtBalanceMinor).toBe(15_000);
    expect(rd.blocks.map((x: any) => x.code)).toContain('DEBT');
    await c.ok('POST', `/readers/${reader.id}/debt-payments`, { amountMinor: 15_000, method: 'cash' }, { 'idempotency-key': idem() });
    expect((await c.ok<any>('GET', `/readers/${reader.id}`)).debtBalanceMinor).toBe(0);
  });
});

describe('BR-13 chống gửi trùng khi mất kết nối', () => {
  it('trả sách và thu tiền gửi lại cùng khóa chỉ ghi một lần', async () => {
    const { reader, copies } = await basic(1, { lateDayFeeMinor: 5_000 });
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    env.clock.now = loan.items[0].dueAt + DAY;
    const body = { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() };
    await c.ok('POST', `/loans/${loan.id}/return`, body);
    const again = await c.ok<any>('POST', `/loans/${loan.id}/return`, body);
    expect(again.charges.filter((x: any) => x.kind === 'late')).toHaveLength(1);
    const pay = { kind: 'payment', method: 'cash', amountMinor: 5_000, idempotencyKey: idem() };
    await c.ok('POST', `/loans/${loan.id}/payments`, pay);
    const p2 = await c.ok<any>('POST', `/loans/${loan.id}/payments`, pay);
    expect(p2.payments.filter((x: any) => x.kind === 'payment')).toHaveLength(1);
  });
});

describe('BR-14 lý do và hạn mức giảm giá', () => {
  it('giảm giá cần lý do; vượt hạn mức thủ thư cần duyệt', async () => {
    const { reader, copies } = await basic(1, {}, { rentFeeMinor: 50_000 });
    const lib = await staff(env, c, 'librarian');
    const noReason = await lend(lib, reader.id, [copies[0].id], { discountMinor: 1_000 });
    expect(noReason.statusCode).toBe(422);
    const over = await lend(lib, reader.id, [copies[0].id], { discountMinor: 20_000, discountReason: 'Khách quen' });
    expect(over.statusCode).toBe(428);
    const token = await approvalToken(lib, 'loans.discount');
    const ok = await lend(lib, reader.id, [copies[0].id], { discountMinor: 20_000, discountReason: 'Khách quen' }, { 'x-approval-token': token });
    expect(ok.json().money.discountMinor).toBe(20_000);
  });
});

describe('BR-15 điều chỉnh sau quyết toán', () => {
  it('phiếu đóng chỉ nhận dòng điều chỉnh có lý do, mở lại để thu / hoàn', async () => {
    const { reader, copies } = await basic(1);
    const loan = (await lend(c, reader.id, [copies[0].id], { pay: { method: 'cash' } })).json();
    const r = await c.ok<any>('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
    expect(r.status).toBe('closed');
    const other = await c.post(`/loans/${loan.id}/charges`, { kind: 'other', description: 'Phí khác', amountMinor: 1000 });
    expect(other.json().code).toBe('CLOSED');
    const noReason = await c.post(`/loans/${loan.id}/charges`, { kind: 'adjust', description: 'Điều chỉnh', amountMinor: -1000 });
    expect(noReason.statusCode).toBe(422);
    const adj = await c.ok<any>('POST', `/loans/${loan.id}/charges`, { kind: 'adjust', description: 'Hoàn bớt phí thuê', amountMinor: -1000, reason: 'Thu nhầm' });
    expect(adj.status).toBe('returned');
    expect(adj.money.balanceMinor).toBe(-1000);
  });
});

describe('BR-16 kiểm kê', () => {
  it('quét: đủ, sai kệ, thiếu; chốt sửa kệ và đánh dấu mất', async () => {
    const t = await createTitle(c);
    const a = await createCopy(c, t.id, { shelf: 'A1' });
    const b = await createCopy(c, t.id, { shelf: 'A1' });
    const m = await createCopy(c, t.id, { shelf: 'A1' });
    const k = await c.ok<any>('POST', '/inventory', { branchId: await mainBranch(c) });
    expect((await c.post('/inventory', { branchId: await mainBranch(c) })).json().code).toBe('COUNT_OPEN');
    expect((await c.ok<any>('POST', `/inventory/${k.id}/scan`, { code: a.code, shelf: 'A1' })).result).toBe('ok');
    expect((await c.ok<any>('POST', `/inventory/${k.id}/scan`, { code: b.code, shelf: 'C3' })).result).toBe('misplaced');
    expect((await c.ok<any>('POST', `/inventory/${k.id}/scan`, { code: a.code, shelf: 'A1' })).result).toBe('duplicate');
    const view = await c.ok<any>('GET', `/inventory/${k.id}`);
    expect(view.missing.map((x: any) => x.copyId)).toEqual([m.id]);
    const closed = await c.ok<any>('POST', `/inventory/${k.id}/close`, { markMissingLost: true, fixShelves: true, reason: 'Chốt kiểm kê tháng' });
    expect(closed.status).toBe('closed');
    expect((await c.ok<any>('GET', `/copies/${b.id}`)).shelf).toBe('C3');
    expect((await c.ok<any>('GET', `/copies/${m.id}`)).state).toBe('lost');
  });
});

describe('BR-17 chuyển vị trí, trạng thái bản sách', () => {
  it('chuyển kệ có lý do; không đổi trạng thái bản đang mượn', async () => {
    const { reader, copies, title } = await basic(1);
    const free = await createCopy(c, title.id);
    await c.ok('POST', '/copies/move', { copyIds: [free.id], shelf: 'D9', reason: 'Sắp xếp lại kệ' });
    expect((await c.ok<any>('GET', `/copies/${free.id}`)).shelf).toBe('D9');
    await lend(c, reader.id, [copies[0].id]);
    const st = await c.post(`/copies/${copies[0].id}/state`, { state: 'repair', reason: 'Bong gáy' });
    expect(st.json().code).toBe('COPY_ON_LOAN');
    const hist = await c.ok<any[]>('GET', `/copies/${free.id}/history`);
    expect(hist.length).toBeGreaterThan(0);
  });
});

describe('BR-18 thanh lý', () => {
  it('bán bản sách cũ thu tiền vào ca, bản chuyển đã thanh lý', async () => {
    const t = await createTitle(c);
    const a = await createCopy(c, t.id);
    const r = await c.ok<any>('POST', `/copies/${a.id}/sell`, { priceMinor: 15_000, method: 'cash', reason: 'Sách cũ', idempotencyKey: idem() });
    expect(r.copy.state).toBe('sold');
    expect((await c.post(`/copies/${a.id}/sell`, { priceMinor: 1, method: 'cash', reason: 'Lần hai', idempotencyKey: idem() })).json().code).toBe('COPY_SOLD');
  });
});

describe('BR-19 nhắc hạn', () => {
  it('liệt kê cuốn sắp đến hạn / quá hạn và ghi đã nhắc', async () => {
    const { reader, copies } = await basic(1);
    const loan = (await lend(c, reader.id, [copies[0].id])).json();
    expect(await c.ok<any[]>('GET', '/reminders?days=2')).toHaveLength(0);
    env.clock.now = loan.items[0].dueAt - DAY;
    const list = await c.ok<any[]>('GET', '/reminders?days=2');
    expect(list.map((x) => x.loanId)).toEqual([loan.id]);
    await c.ok('POST', '/reminders/mark', { loanIds: [loan.id], channel: 'zalo' });
    expect((await c.ok<any[]>('GET', '/reminders?days=2'))[0].remindedAt).toBe(env.clock.now);
  });
});

describe('BR-20 báo cáo, phân quyền', () => {
  it('báo cáo đang mượn, quá hạn, sách phổ biến; nhân viên kho không cho mượn', async () => {
    const { reader, copies } = await basic(1);
    const loan = (await lend(c, reader.id, [copies[0].id], { pay: { method: 'cash' } })).json();
    expect(await c.ok<any[]>('GET', '/reports/on-loan')).toHaveLength(1);
    env.clock.now = loan.items[0].dueAt + DAY;
    expect(await c.ok<any[]>('GET', '/reports/overdue')).toHaveLength(1);
    const pop = await c.ok<any[]>('GET', `/reports/popular?from=2026-12-01&to=2027-12-31`);
    expect(pop[0].borrows).toBe(1);
    const dash = await c.ok<any>('GET', '/reports/dashboard');
    expect(dash.overdueItems).toBe(1);
    const xlsx = await c.get('/reports/overdue?format=xlsx');
    expect(xlsx.statusCode).toBe(200);
    const stocker = await staff(env, c, 'stocker');
    expect((await lend(stocker, reader.id, [copies[0].id])).statusCode).toBe(403);
  });
});
