// SPDX-License-Identifier: GPL-3.0-or-later
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { Db } from '../apps/server/src/db/database.ts';
import { AppContext } from '../apps/server/src/core/context.ts';
import { buildApp } from '../apps/server/src/http/app.ts';
import { backupIdle } from '../apps/server/src/application/backup.ts';

export interface TestEnv {
  app: FastifyInstance;
  ctx: AppContext;
  dir: string;
  clock: { now: number };
  close: () => Promise<void>;
}

export async function makeEnv(opts: { sample?: boolean; file?: boolean } = {}): Promise<TestEnv> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lbholo-'));
  const db = new Db(opts.file ? path.join(dir, 'library.db') : ':memory:');
  db.migrate();
  const clock = { now: Date.UTC(2026, 11, 14, 3, 0, 0) }; // 10:00 giờ VN
  const ctx = new AppContext(db, { dataDir: dir, version: '0.0.0-test', now: () => clock.now, launcherToken: 'launcher-test-token' });
  const app = await buildApp(ctx, { logger: false, port: 47999 });
  await app.ready();
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/setup',
    headers: { host: '127.0.0.1:47999' },
    payload: {
      storeName: 'Cửa hàng Test',
      adminUsername: 'admin',
      adminFullName: 'Chủ cửa hàng',
      adminPassword: 'admin12345',
      adminPin: '1234',
      sampleData: opts.sample ?? false,
    },
  });
  if (res.statusCode !== 200) throw new Error('setup failed: ' + res.body);
  // Kiểm thử tua đồng hồ nhiều ngày: phiên đăng nhập không hết hạn giữa chừng
  ctx.setSetting('sessionIdleHours', 24 * 60);
  return {
    app,
    ctx,
    dir,
    clock,
    close: async () => {
      await backupIdle();
      await app.close();
      ctx.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export class Client {
  cookie = '';
  csrf = '';
  constructor(private readonly env: TestEnv) {}

  static async login(env: TestEnv, username = 'admin', password = 'admin12345'): Promise<Client> {
    const c = new Client(env);
    const r = await env.app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { host: '127.0.0.1:47999' }, payload: { username, password } });
    if (r.statusCode !== 200) throw new Error('login failed: ' + r.body);
    const sc = r.headers['set-cookie'];
    c.cookie = (Array.isArray(sc) ? sc[0] : sc)!.split(';')[0]!;
    const me = await c.get('/auth/me');
    c.csrf = me.json().csrfToken;
    return c;
  }

  async req(method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) {
    return this.env.app.inject({
      method: method as any,
      url: '/api/v1' + url,
      headers: { host: '127.0.0.1:47999', cookie: this.cookie, 'x-csrf-token': this.csrf, ...headers },
      payload: payload as any,
    });
  }
  get(url: string, headers?: Record<string, string>) {
    return this.req('GET', url, undefined, headers);
  }
  post(url: string, payload?: unknown, headers?: Record<string, string>) {
    return this.req('POST', url, payload ?? {}, headers);
  }
  put(url: string, payload?: unknown, headers?: Record<string, string>) {
    return this.req('PUT', url, payload, headers);
  }
  patch(url: string, payload?: unknown, headers?: Record<string, string>) {
    return this.req('PATCH', url, payload, headers);
  }
  del(url: string, headers?: Record<string, string>) {
    return this.req('DELETE', url, undefined, headers);
  }
  /** Gọi và yêu cầu mã thành công, trả JSON. */
  async ok<T = any>(method: string, url: string, payload?: unknown, headers?: Record<string, string>): Promise<T> {
    const r = await this.req(method, url, payload ?? (method === 'GET' ? undefined : {}), headers);
    if (r.statusCode >= 300) throw new Error(`${method} ${url} -> ${r.statusCode} ${r.body}`);
    return r.json() as T;
  }
}

let keySeq = 0;
export const idem = () => `test-key-${Date.now()}-${++keySeq}`;

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export async function openShift(c: Client, cash = 500000) {
  return c.ok<any>('POST', '/shifts/open', { openingCashMinor: cash });
}

export async function mainBranch(c: Client): Promise<string> {
  return (await c.ok<any[]>('GET', '/branches'))[0].id;
}

/** Hạng thẻ: phí năm 100k, 12 tháng, tối đa 3 cuốn, 14 ngày, gia hạn 1 lần, phí quá hạn 2k / ngày. */
export async function createTier(c: Client, over: Record<string, unknown> = {}) {
  return c.ok<any>('POST', '/tiers', {
    name: 'Thẻ test',
    annualFeeMinor: 100_000,
    cardMonths: 12,
    maxLoans: 3,
    loanDays: 14,
    maxRenewals: 1,
    depositRequired: false,
    rentDiscountBp: 0,
    lateDayFeeMinor: 2_000,
    ...over,
  });
}

/** Đầu sách: giá bìa 100k, phí thuê 5k / lượt, cọc 50k. */
export async function createTitle(c: Client, name = 'Sách test', over: Record<string, unknown> = {}) {
  return c.ok<any>('POST', '/titles', { name, author: 'Tác giả', category: 'Văn học', priceMinor: 100_000, rentFeeMinor: 5_000, depositMinor: 50_000, ...over });
}

/** Một bản sách của đầu sách. */
export async function createCopy(c: Client, titleId: string, opts: { branchId?: string; code?: string; shelf?: string } = {}) {
  return c.ok<any>('POST', '/copies', { titleId, branchId: opts.branchId ?? (await mainBranch(c)), shelf: opts.shelf ?? 'A1', code: opts.code ?? null });
}

export async function createReader(c: Client, name = 'Bạn đọc test', over: Record<string, unknown> = {}) {
  return c.ok<any>('POST', '/readers', { name, phone: `09${String(++keySeq).padStart(8, '0')}`, ...over });
}

/** Bạn đọc đã có thẻ hạng `tierId` (cần ca đang mở nếu hạng có phí). */
export async function readerWithCard(c: Client, tierId: string, name?: string) {
  const r = await createReader(c, name);
  await c.ok('POST', `/readers/${r.id}/card`, { tierId, method: 'cash', idempotencyKey: idem() });
  return c.ok<any>('GET', `/readers/${r.id}`);
}

export async function lend(c: Client, customerId: string, copyIds: string[], over: Record<string, unknown> = {}, headers?: Record<string, string>) {
  return c.req('POST', '/loans', { customerId, copyIds, clientKey: idem(), ...over }, headers);
}

/** Lấy mã duyệt PIN của admin (PIN 1234 trong makeEnv) cho quyền `permission`. */
export async function approvalToken(c: Client, permission: string, username = 'admin', pin = '1234'): Promise<string> {
  return (await c.ok<any>('POST', '/auth/approve', { username, pin, permission })).token;
}

/** Tạo nhân viên và đăng nhập. */
export async function staff(env: TestEnv, admin: Client, role: 'manager' | 'librarian' | 'stocker', username = role + 'x') {
  await admin.ok('POST', '/admin/users', { username, fullName: username, role, password: 'staff12345', pin: '5678' });
  return Client.login(env, username, 'staff12345');
}
