// SPDX-License-Identifier: GPL-3.0-or-later
// Chữ người dùng thấy ở launcher (menu khay, thông báo, thuộc tính file .exe), hộp gỡ cài, script cài VPS và thông báo
// lỗi máy chủ không còn sót tên ngành của khuôn gốc (POS bán hàng, cửa hàng, trang phục).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
/** Chỉ lấy chuỗi trong dấu nháy kép (bỏ chú thích). */
const strings = (src: string) => [...src.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => m[1]!);
const LEFTOVER = /bán hàng|ban hang|\bPOS\b|cửa hàng|trang phục|cắt tóc|Costume|Salon/i;

describe('Chữ sót từ khuôn gốc trong file phát hành', () => {
  it('launcher: menu khay, thông báo, mô tả file .exe', () => {
    expect(strings(read('launcher/LibraryHoloAI.cs')).filter((s) => LEFTOVER.test(s))).toEqual([]);
  });
  it('bộ cài: hộp thoại gỡ cài', () => {
    const msgs = read('installer/LibraryHoloAI.nsi').split('\n').filter((l) => /MessageBox/.test(l));
    expect(msgs.filter((l) => LEFTOVER.test(l))).toEqual([]);
  });
  it('script cài VPS: dòng in ra màn hình', () => {
    const echo = read('deploy/install.sh').split('\n').filter((l) => /^\s*echo/.test(l));
    expect(echo.filter((l) => LEFTOVER.test(l))).toEqual([]);
  });
  it('thông báo lỗi thiết lập lần đầu nói thư viện', () => {
    expect(read('apps/server/src/application/auth.ts')).not.toMatch(/'Cửa hàng/);
    expect(read('apps/server/src/core/context.ts')).not.toMatch(/'Cửa hàng/);
  });
  it('ví dụ thư mục sao lưu không còn SaoLuuPOS của khuôn', () => {
    for (const f of ['apps/web/src/pages/Backup.tsx', 'packages/shared/src/i18n/en/admin.ts', 'docs/user-guide/cai-dat-may-chu-vps.md'])
      expect(read(f), f).not.toMatch(/SaoLuuPOS|POSBackup/);
  });
});
