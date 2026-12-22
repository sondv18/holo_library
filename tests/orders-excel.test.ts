// SPDX-License-Identifier: GPL-3.0-or-later
// Excel đơn hàng hằng ngày: tùy chọn trong Sao lưu, mặc định bật, giữ 5 bản gần nhất.
// HOLO Library: trang Lượt mượn trả (mỗi cuốn mượn / trả trong ngày) + trang Phí phạt + trang Phiếu thu chi.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Client, HOUR, createCopy, createTier, createTitle, idem, lend, makeEnv, openShift, readerWithCard, staff, DAY, type TestEnv } from './helpers.ts';
import { exportOrdersExcel, ordersExcelDir, runDailyOrdersExcel } from '../apps/server/src/application/ordersExcel.ts';

let env: TestEnv;
let admin: Client;
// exceljs là phụ thuộc của apps/server, nạp từ đó để đọc lại file đã xuất.
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');

beforeEach(async () => {
  env = await makeEnv();
  admin = await Client.login(env);
});
afterEach(async () => {
  await env.close();
});

/** Làm thẻ (có phí), mượn 2 cuốn, thu cọc, trả 1 cuốn hư hỏng có phí bồi thường, thêm 1 phí rồi hủy, cùng ngày. */
async function lendDay() {
  await openShift(admin);
  const tier = await createTier(admin);
  const title = await createTitle(admin, 'Dế Mèn test');
  const c1 = await createCopy(admin, title.id);
  const c2 = await createCopy(admin, (await createTitle(admin, 'Tấm Cám test')).id);
  const reader = await readerWithCard(admin, tier.id, 'Bạn đọc Excel');
  const res = await lend(admin, reader.id, [c1.id, c2.id]);
  if (res.statusCode >= 300) throw new Error(res.body);
  const loan = res.json();
  await admin.ok('POST', `/loans/${loan.id}/payments`, { kind: 'deposit', method: 'cash', amountMinor: 100_000, idempotencyKey: idem() });
  env.clock.now += HOUR;
  await admin.ok('POST', `/loans/${loan.id}/return`, { items: [{ itemId: loan.items[0].id, condition: 'ok' }], clientKey: idem() });
  env.clock.now += HOUR;
  const ch = await admin.ok<any>('POST', `/loans/${loan.id}/charges`, { kind: 'other', description: 'Bọc lại bìa', amountMinor: 7_000 });
  await admin.ok('POST', `/loans/${loan.id}/charges/${ch.charges.find((x: any) => x.description === 'Bọc lại bìa').id}/void`, { reason: 'Nhập nhầm' });
  return { loan, reader, c1, c2 };
}

describe('Excel đơn hàng hằng ngày', () => {
  it('mặc định bật; hôm nay chưa xuất, qua ngày thì xuất đúng 1 file có lượt mượn trả, phí và phiếu thu; chạy lại không xuất trùng', async () => {
    const settings = await admin.ok<any>('GET', '/settings');
    expect(settings.backupOrdersExcel).toBe(true);
    const { loan, c1 } = await lendDay();
    expect(await runDailyOrdersExcel(env.ctx)).toEqual([]); // ngày đang làm chưa xuất
    env.clock.now += DAY;
    expect(await runDailyOrdersExcel(env.ctx)).toEqual(['DonHang_2026-12-14.xlsx']);
    expect(await runDailyOrdersExcel(env.ctx)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(ordersExcelDir(env.ctx), 'DonHang_2026-12-14.xlsx'));
    const moves = wb.getWorksheet('Lượt mượn trả')!;
    expect(moves.rowCount).toBe(4); // 2 cuốn mượn + 1 cuốn trả
    expect(moves.getRow(2).getCell(1).value).toBe(loan.code);
    expect(moves.getRow(2).getCell(3).value).toBe('Mượn');
    expect(moves.getRow(2).getCell(7).value).toBe('Dế Mèn test');
    expect(moves.getRow(2).getCell(9).value).toBe(5_000);
    expect(moves.getRow(2).getCell(9).numFmt).toBe('#,##0');
    expect(moves.getRow(4).getCell(3).value).toBe('Trả');
    expect(moves.getRow(4).getCell(6).value).toBe(c1.code);
    expect(moves.getRow(4).getCell(11).value).toBe('Bình thường');
    const fees = wb.getWorksheet('Phí phạt')!;
    expect(fees.rowCount).toBe(2);
    expect(fees.getRow(2).getCell(4).value).toBe('Phí khác');
    expect(fees.getRow(2).getCell(6).value).toBe(7_000);
    expect(fees.getRow(2).getCell(7).value).toBe('Đã hủy');
    expect(fees.getRow(2).getCell(9).value).toBe('Nhập nhầm');
    const pays = wb.getWorksheet('Phiếu thu chi')!;
    expect(pays.rowCount).toBe(3); // phí làm thẻ + thu cọc
    expect(pays.getRow(2).getCell(5).value).toBe('Cấp thẻ');
    expect(pays.getRow(2).getCell(7).value).toBe(100_000);
    expect(pays.getRow(3).getCell(3).value).toBe(loan.code);
    expect(pays.getRow(3).getCell(5).value).toBe('Thu cọc');
    expect(pays.getRow(3).getCell(6).value).toBe('Tiền mặt');
  });

  it('API liệt kê và tải về; nhân viên không có quyền; tên file lạ bị chặn', async () => {
    await lendDay();
    env.clock.now += DAY;
    await runDailyOrdersExcel(env.ctx);
    const list = await admin.ok<any>('GET', '/admin/orders-excel');
    expect(list.enabled).toBe(true);
    expect(list.keep).toBe(5);
    expect(list.items.map((f: any) => f.name)).toEqual(['DonHang_2026-12-14.xlsx']);
    const dl = await admin.get('/admin/orders-excel/DonHang_2026-12-14.xlsx/download');
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toContain('spreadsheetml');
    expect((await admin.get('/admin/orders-excel/..%2Flibrary.db/download')).statusCode).toBe(422);
    const lib = await staff(env, admin, 'librarian');
    expect((await lib.get('/admin/orders-excel')).statusCode).toBe(403);
  });

  it('giữ 5 bản gần nhất, cả ở thư mục sao lưu ngoài', async () => {
    const ext = path.join(env.dir, 'usb');
    env.ctx.setSetting('backupExternalDir', ext);
    await lendDay();
    const dir = ordersExcelDir(env.ctx);
    fs.mkdirSync(path.join(ext, 'excel'), { recursive: true });
    for (let d = 1; d <= 6; d++) {
      const n = `DonHang_2026-12-0${d}.xlsx`;
      fs.writeFileSync(path.join(dir, n), 'x');
      fs.writeFileSync(path.join(ext, 'excel', n), 'x');
    }
    fs.writeFileSync(path.join(dir, 'ghi-chu.txt'), 'không phải file Excel đơn, không được xóa');
    expect(await exportOrdersExcel(env.ctx, '20261214')).toBe('DonHang_2026-12-14.xlsx');
    const kept = fs.readdirSync(dir).filter((f) => f.startsWith('DonHang_')).sort();
    expect(kept).toEqual(['DonHang_2026-12-03.xlsx', 'DonHang_2026-12-04.xlsx', 'DonHang_2026-12-05.xlsx', 'DonHang_2026-12-06.xlsx', 'DonHang_2026-12-14.xlsx']);
    expect(fs.readdirSync(path.join(ext, 'excel')).sort()).toEqual(kept);
    expect(fs.existsSync(path.join(dir, 'ghi-chu.txt'))).toBe(true);
  });

  it('ngày không có đơn không tạo file; tắt tùy chọn thì không xuất', async () => {
    expect(await exportOrdersExcel(env.ctx, '20261214')).toBeNull();
    const s = await admin.ok<any>('GET', '/settings');
    await admin.ok('PUT', '/settings', { ...s, backupOrdersExcel: false, timezone: undefined, sessionIdleHours: 12 });
    expect((await admin.ok<any>('GET', '/settings')).backupOrdersExcel).toBe(false);
    await lendDay();
    env.clock.now += DAY;
    expect(await runDailyOrdersExcel(env.ctx)).toEqual([]);
    expect(fs.readdirSync(ordersExcelDir(env.ctx))).toEqual([]);
  });
});
