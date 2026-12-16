// SPDX-License-Identifier: GPL-3.0-or-later
// Đa ngôn ngữ phía server: thông báo lỗi dịch được bằng translateMessage, tài liệu do server tạo theo X-Lang.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { translateMessage } from '@library/shared';
import { Client, makeEnv, type TestEnv } from './helpers.ts';

// exceljs là phụ thuộc của apps/server (không có ở gốc repo)
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');

describe('translateMessage: thông báo lỗi server', () => {
  const cases: [string, string][] = [
    ['Bạn chưa đăng nhập hoặc phiên đã hết hạn', 'You are not signed in or your session has expired'],
    ['Bạn không có quyền thực hiện thao tác này', 'You do not have permission to perform this action'],
    ['Phiên làm việc không hợp lệ, vui lòng tải lại trang', 'Invalid session, please reload the page'],
    ['Cơ sở dữ liệu đang bận, vui lòng thử lại', 'The database is busy, please try again'],
    ['Lỗi hệ thống. Mã tra cứu: ab12cd34', 'System error. Reference code: ab12cd34'],
    ['Bản ghi không tồn tại', 'Record does not exist'],
    ['Bản S00001-01 đang được mượn ở phiếu khác, hãy trả sách trước', 'Copy S00001-01 is on loan in another slip; return it first'],
    ['Chưa mở ca. Vui lòng mở ca trước khi thu chi tiền.', 'No shift is open. Please open a shift before handling money.'],
    ['Mã bản sách S00001-01 đã tồn tại', 'Copy code S00001-01 already exists'],
    ['Đăng nhập sai nhiều lần. Thử lại sau 42 giây.', 'Too many failed sign-in attempts. Try again in 42 seconds.'],
  ];
  it.each(cases)('%s', (vi, en) => {
    expect(translateMessage('en', vi)).toBe(en);
    expect(translateMessage('vi', vi)).toBe(vi);
  });
});

describe('Server theo ngôn ngữ yêu cầu (X-Lang)', () => {
  let env: TestEnv;
  let admin: Client;
  beforeEach(async () => {
    env = await makeEnv();
    admin = await Client.login(env);
  });
  afterEach(async () => {
    await env.close();
  });

  it('lỗi API dịch theo X-Lang, mặc định tiếng Việt', async () => {
    const vi = await admin.get('/titles/khong-co');
    expect(vi.json().message).toBe('Đầu sách không tồn tại');
    const en = await admin.get('/titles/khong-co', { 'x-lang': 'en' });
    expect(en.statusCode).toBe(404);
    expect(en.json().message).toBe('Title does not exist');
    const unauth = await env.app.inject({ method: 'GET', url: '/api/v1/titles', headers: { host: '127.0.0.1:47999', 'x-lang': 'en' } });
    expect(unauth.json().message).toBe('You are not signed in or your session has expired');
    const zod = await admin.post('/titles', {}, { 'x-lang': 'en' });
    expect(zod.statusCode).toBe(422);
    expect(zod.json().message).toMatch(/^Invalid data: /);
  });

  it('báo cáo Excel theo ngôn ngữ', async () => {
    const x = await admin.get('/reports/popular?format=xlsx', { 'x-lang': 'en' });
    expect(x.statusCode).toBe(200);
    expect(String(x.headers['content-disposition'])).toContain('report-popular.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.rawPayload as any);
    expect(wb.worksheets[0]!.name).toBe('Popular books');
    expect(wb.worksheets[0]!.getRow(1).getCell(2).value).toBe('Title');
    const csv = await admin.get('/loans?format=csv');
    expect(csv.body).toContain('Số phiếu');
  });
});
