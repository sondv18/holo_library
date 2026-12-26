// SPDX-License-Identifier: GPL-3.0-or-later
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  ApproveInput,
  BranchInput,
  CARD_FEE_KIND_LABELS,
  CARD_STATUS_LABELS,
  COPY_CONDITION_LABELS,
  COPY_STATE_LABELS,
  CardIssueInput,
  ChangePasswordInput,
  ChargeInput,
  CopyBulkInput,
  CopyInput,
  CopyMoveInput,
  CopySaleInput,
  CopyStateInput,
  DebtPaymentInput,
  InventoryCloseInput,
  InventoryScanInput,
  InventoryStartInput,
  LOAN_STATUS_LABELS,
  LoanCreateInput,
  LoanPaymentInput,
  LoanPreviewInput,
  LoginInput,
  METHOD_LABELS,
  ReaderInput,
  ReaderLockInput,
  ReasonInput,
  RemindInput,
  RenewInput,
  ReservationInput,
  ReturnInput,
  SettleInput,
  SetupInput,
  ShiftCloseInput,
  ShiftOpenInput,
  StoreSettingsInput,
  TierInput,
  TitleInput,
  UserInput,
  businessDate,
  startOfBusinessDay,
  zonedDateToEpoch,
  buildVietQr,
  translate,
  translateMessage,
  type Permission,
  type Lang,
} from '@library/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { requirePerm } from '../core/context.ts';
import { AppError, badRequest, forbidden } from '../core/errors.ts';
import { safeEqual } from '../core/security.ts';
import { SESSION_COOKIE, reqLang } from './app.ts';
import * as auth from '../application/auth.ts';
import { resetTopPassword, topAccounts } from '../application/recovery.ts';
import * as catalog from '../application/catalog.ts';
import * as loans from '../application/loans.ts';
import * as readers from '../application/readers.ts';
import * as reservations from '../application/reservations.ts';
import * as inventory from '../application/inventory.ts';
import * as shifts from '../application/shifts.ts';
import * as reports from '../application/reports.ts';
import * as settings from '../application/settings.ts';
import * as backup from '../application/backup.ts';
import * as ordersExcel from '../application/ordersExcel.ts';
import * as io from '../application/io.ts';
import { writeLauncherConfig, checkForUpdate, diagnostics } from '../application/system.ts';
import { EXIT_INSTALL_UPDATE, prepareInstall, startUpdate, updateState } from '../application/selfUpdate.ts';

const LIMIT = z.object({ lineBp: z.number().int().min(0).max(10000).nullable(), orderBp: z.number().int().min(0).max(10000).nullable(), maxOrderMinor: z.number().int().min(0).nullable() });
const DISCOUNT_LIMITS = z.object({ admin: LIMIT, manager: LIMIT, librarian: LIMIT, stocker: LIMIT });

function nextDay(d: string): string {
  const s = d.replace(/-/g, '');
  const t = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)) + 1));
  return `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, '0')}${String(t.getUTCDate()).padStart(2, '0')}`;
}

export async function registerRoutes(app: FastifyInstance, ctx: AppContext, opts: { port: number }): Promise<void> {
  /** Đóng máy chủ sau khi trả lời xong; launcher đọc mã thoát để biết việc tiếp theo. */
  const exitSoon = (code: number) => {
    if (ctx.opts.exit) return ctx.opts.exit(code);
    setTimeout(() => {
      app.close().finally(() => {
        ctx.db.close();
        process.exit(code);
      });
    }, 100);
  };
  const A = (req: FastifyRequest): Actor => req.actor!;
  const need = (req: FastifyRequest, p: Permission) => requirePerm(A(req), p);
  const q = (req: FastifyRequest) => req.query as Record<string, string | undefined>;
  const p = (req: FastifyRequest) => req.params as Record<string, string>;
  const approval = (req: FastifyRequest) => (req.headers['x-approval-token'] as string | undefined) ?? null;
  const range = (req: FastifyRequest) => {
    const tz = ctx.tz();
    const today = businessDate(ctx.now(), tz);
    const from = q(req).from ?? today;
    const to = q(req).to ?? from;
    if (!/^\d{4}-?\d{2}-?\d{2}$/.test(from) || !/^\d{4}-?\d{2}-?\d{2}$/.test(to)) throw badRequest('Khoảng ngày không hợp lệ');
    return { from: zonedDateToEpoch(from, tz), to: zonedDateToEpoch(nextDay(to), tz) };
  };
  const num = (v: string | undefined, d: number) => (v && /^\d+$/.test(v) ? Number(v) : d);
  const send = async (reply: any, buf: Buffer | string, filename: string, type: string) =>
    reply.header('Content-Type', type).header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`).send(buf);
  /** Tên file tải về theo ngôn ngữ (khóa từ điển là tên gốc tiếng Việt không dấu). */
  const fname = (lang: Lang, viName: string) => translate(lang, viName);

  const base = '/api/v1';

  // ---------- Health / setup / auth
  app.get(`${base}/health/ready`, async () => ({
    ok: true,
    version: ctx.opts.version,
    setup: auth.isSetupDone(ctx),
    schema: ctx.db.schemaVersion(),
    clockWarning: auth.isSetupDone(ctx) ? ctx.clockWarning() : null,
  }));
  app.get(`${base}/setup/status`, async () => ({
    setup: auth.isSetupDone(ctx),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    mode: ctx.isServer ? 'server' : 'desktop',
    needSetupToken: ctx.isServer && !auth.isSetupDone(ctx),
  }));
  app.post(`${base}/setup`, async (req) => {
    const input = SetupInput.parse(req.body);
    if (ctx.opts.server && !auth.isSetupDone(ctx) && !safeEqual(input.setupToken ?? '', ctx.opts.server.setupToken)) {
      throw new AppError(403, 'BAD_SETUP_TOKEN', 'Mã khởi tạo không đúng. Xem mã trong nhật ký máy chủ (docker compose logs library).');
    }
    auth.runSetup(ctx, input);
    writeLauncherConfig(ctx);
    if (ctx.opts.server) fs.rmSync(path.join(ctx.opts.dataDir, 'setup-token.txt'), { force: true });
    return { ok: true };
  });

  app.post(`${base}/auth/login`, async (req, reply) => {
    auth.requireSetup(ctx);
    const input = LoginInput.parse(req.body);
    const r = auth.login(ctx, input.username, input.password, req.ip);
    reply.setCookie(SESSION_COOKIE, r.token, { httpOnly: true, sameSite: 'strict', path: '/', secure: !!ctx.opts.server?.secureCookie });
    return { ok: true };
  });
  app.post(`${base}/auth/logout`, async (req, reply) => {
    auth.logout(ctx, A(req));
    reply.clearCookie(SESSION_COOKIE, { path: '/', secure: !!ctx.opts.server?.secureCookie });
    return { ok: true };
  });
  app.get(`${base}/auth/me`, async (req) => {
    const a = A(req);
    const store = ctx.store()!;
    return {
      user: {
        id: a.userId,
        username: a.username,
        fullName: a.fullName,
        role: a.role,
        branchId: a.branchId,
        branchName: a.branchId ? ((ctx.db.get<{ name: string }>('SELECT name FROM branches WHERE id = ?', a.branchId)?.name ?? null) as string | null) : null,
      },
      permissions: [...a.permissions],
      csrfToken: req.csrf,
      store: { id: store.id, name: store.name, timezone: store.timezone },
    };
  });
  app.post(`${base}/auth/approve`, async (req) => {
    const input = ApproveInput.parse(req.body);
    return auth.approve(ctx, input.username, input.pin, input.permission);
  });
  app.get(`${base}/auth/approvers`, async (req) => auth.approvers(ctx, String(q(req).permission ?? '')));
  app.post(`${base}/auth/change-password`, async (req) => {
    const input = ChangePasswordInput.parse(req.body);
    auth.changePassword(ctx, A(req), input.oldPassword, input.newPassword);
    return { ok: true };
  });

  // ---------- Users
  app.get(`${base}/admin/users`, async (req) => {
    need(req, 'users.manage');
    return auth.listUsers(ctx);
  });
  app.post(`${base}/admin/users`, async (req) => {
    need(req, 'users.manage');
    return { id: auth.saveUser(ctx, A(req), null, UserInput.parse(req.body)) };
  });
  app.put(`${base}/admin/users/:id`, async (req) => {
    need(req, 'users.manage');
    return { id: auth.saveUser(ctx, A(req), p(req).id!, UserInput.parse(req.body)) };
  });

  // ---------- Settings
  app.get(`${base}/settings`, async () => settings.getStoreSettings(ctx));
  app.put(`${base}/settings`, async (req) => {
    need(req, 'settings.manage');
    settings.saveStoreSettings(ctx, A(req), StoreSettingsInput.parse(req.body));
    writeLauncherConfig(ctx);
    return settings.getStoreSettings(ctx);
  });
  app.get(`${base}/settings/vietqr-test`, async (req) => {
    need(req, 'settings.manage');
    const bin = ctx.getSetting<string | null>('bankBin', null);
    const acc = ctx.getSetting<string | null>('bankAccountNo', null);
    if (!bin || !acc) throw new AppError(409, 'BANK_NOT_CONFIGURED', 'Chưa cấu hình tài khoản ngân hàng');
    return { payload: buildVietQr({ bankBin: bin, accountNo: acc, amountMinor: 10000, content: 'TT THU QR' }) };
  });
  app.get(`${base}/settings/discount-limits`, async () => settings.getDiscountLimits(ctx));
  app.put(`${base}/settings/discount-limits`, async (req) => {
    need(req, 'settings.manage');
    settings.saveDiscountLimits(ctx, A(req), DISCOUNT_LIMITS.parse(req.body));
    return settings.getDiscountLimits(ctx);
  });

  // ---------- Chi nhánh
  app.get(`${base}/branches`, async () => catalog.listBranches(ctx));
  app.post(`${base}/branches`, async (req) => {
    need(req, 'settings.manage');
    return { id: catalog.saveBranch(ctx, A(req), null, BranchInput.parse(req.body)) };
  });
  app.put(`${base}/branches/:id`, async (req) => {
    need(req, 'settings.manage');
    return { id: catalog.saveBranch(ctx, A(req), p(req).id!, BranchInput.parse(req.body)) };
  });

  // ---------- Đầu sách
  app.get(`${base}/titles`, async (req, reply) => {
    need(req, 'catalog.read');
    const x = q(req);
    const data = catalog.listTitles(ctx, A(req), { q: x.q, category: x.category, branchId: x.branchId, active: x.active, limit: x.format ? 5000 : num(x.limit, 500), offset: num(x.offset, 0) });
    if (x.format) {
      const lang = reqLang(req);
      const sheet: reports.Sheet = {
        title: 'Danh mục đầu sách',
        columns: [
          { key: 'code', header: 'Mã đầu sách' },
          { key: 'isbn', header: 'ISBN' },
          { key: 'name', header: 'Tên sách' },
          { key: 'author', header: 'Tác giả' },
          { key: 'category', header: 'Thể loại' },
          { key: 'publisher', header: 'Nhà xuất bản' },
          { key: 'publishYear', header: 'Năm XB', type: 'number' },
          { key: 'priceMinor', header: 'Giá bìa', type: 'money' },
          { key: 'rentFeeMinor', header: 'Phí thuê / lượt', type: 'money' },
          { key: 'depositMinor', header: 'Cọc / cuốn', type: 'money' },
          { key: 'copies', header: 'Số bản', type: 'number' },
          { key: 'available', header: 'Trên kệ', type: 'number' },
          { key: 'onLoan', header: 'Đang mượn', type: 'number' },
          { key: 'waiting', header: 'Người chờ', type: 'number' },
          { key: 'loanCount', header: 'Lượt mượn', type: 'number' },
        ],
        rows: data.items,
      };
      return exportSheet(reply, sheet, x.format, fname(lang, 'dau-sach'), lang);
    }
    return data;
  });
  app.get(`${base}/titles/categories`, async (req) => {
    need(req, 'catalog.read');
    return catalog.categories(ctx);
  });
  app.get(`${base}/titles/:id`, async (req) => {
    need(req, 'catalog.read');
    return catalog.getTitle(ctx, p(req).id!);
  });
  app.post(`${base}/titles`, async (req) => {
    need(req, 'catalog.write');
    return catalog.getTitle(ctx, catalog.saveTitle(ctx, A(req), null, TitleInput.parse(req.body)));
  });
  app.put(`${base}/titles/:id`, async (req) => {
    need(req, 'catalog.write');
    return catalog.getTitle(ctx, catalog.saveTitle(ctx, A(req), p(req).id!, TitleInput.parse(req.body)));
  });

  // ---------- Bản sách
  app.get(`${base}/copies`, async (req, reply) => {
    need(req, 'catalog.read');
    const x = q(req);
    const items = catalog.listCopies(ctx, A(req), { q: x.q, branchId: x.branchId, titleId: x.titleId, state: x.state, shelf: x.shelf });
    if (x.format) {
      const lang = reqLang(req);
      const sheet: reports.Sheet = {
        title: 'Danh sách bản sách',
        columns: [
          { key: 'code', header: 'Mã vạch' },
          { key: 'titleCode', header: 'Mã đầu sách' },
          { key: 'titleName', header: 'Tên sách' },
          { key: 'isbn', header: 'ISBN' },
          { key: 'branchName', header: 'Chi nhánh' },
          { key: 'shelf', header: 'Kệ' },
          { key: 'conditionLabel', header: 'Tình trạng' },
          { key: 'stateLabel', header: 'Trạng thái' },
          { key: 'loanCount', header: 'Lượt mượn', type: 'number' },
          { key: 'purchaseCostMinor', header: 'Giá nhập', type: 'money' },
        ],
        rows: items.map((i) => ({ ...i, stateLabel: translate(lang, COPY_STATE_LABELS[i.state]), conditionLabel: translate(lang, COPY_CONDITION_LABELS[i.condition]) })),
      };
      return exportSheet(reply, sheet, x.format, fname(lang, 'ban-sach'), lang);
    }
    return items;
  });
  app.get(`${base}/copies/by-code/:code`, async (req) => {
    need(req, 'catalog.read');
    return catalog.findCopyByCode(ctx, A(req), p(req).code!);
  });
  app.get(`${base}/copies/:id`, async (req) => {
    need(req, 'catalog.read');
    return catalog.getCopy(ctx, A(req), p(req).id!);
  });
  app.get(`${base}/copies/:id/history`, async (req) => {
    need(req, 'catalog.read');
    return catalog.copyHistory(ctx, A(req), p(req).id!);
  });
  app.post(`${base}/copies`, async (req) => {
    need(req, 'catalog.write');
    return catalog.getCopy(ctx, A(req), catalog.saveCopy(ctx, A(req), null, CopyInput.parse(req.body)));
  });
  app.post(`${base}/copies/bulk`, async (req) => {
    need(req, 'catalog.write');
    return { ids: catalog.bulkCreateCopies(ctx, A(req), CopyBulkInput.parse(req.body)) };
  });
  app.post(`${base}/copies/move`, async (req) => {
    need(req, 'catalog.write');
    return catalog.moveCopies(ctx, A(req), CopyMoveInput.parse(req.body));
  });
  app.put(`${base}/copies/:id`, async (req) => {
    need(req, 'catalog.write');
    return catalog.getCopy(ctx, A(req), catalog.saveCopy(ctx, A(req), p(req).id!, CopyInput.parse(req.body)));
  });
  app.post(`${base}/copies/:id/state`, async (req) => {
    need(req, 'catalog.write');
    catalog.setCopyState(ctx, A(req), p(req).id!, CopyStateInput.parse(req.body));
    return catalog.getCopy(ctx, A(req), p(req).id!);
  });
  app.post(`${base}/copies/:id/sell`, async (req) => {
    need(req, 'catalog.write');
    need(req, 'payments.collect');
    const r = catalog.sellCopy(ctx, A(req), p(req).id!, CopySaleInput.parse(req.body));
    return { ...r, copy: catalog.getCopy(ctx, A(req), p(req).id!) };
  });

  // ---------- Phiếu mượn
  app.get(`${base}/loans`, async (req, reply) => {
    need(req, 'loans.read');
    const x = q(req);
    const r = x.from || x.to ? range(req) : null;
    const f: loans.LoanFilter = {
      q: x.q,
      status: x.status,
      branchId: x.branchId,
      customerId: x.customerId,
      copyId: x.copyId,
      view: x.view,
      from: r?.from,
      to: r?.to,
      limit: x.format ? 5000 : num(x.limit, 100),
      offset: num(x.offset, 0),
    };
    const data = loans.listLoans(ctx, A(req), f);
    if (x.format) {
      const lang = reqLang(req);
      const sheet: reports.Sheet = {
        title: 'Phiếu mượn',
        columns: [
          { key: 'code', header: 'Số phiếu' },
          { key: 'statusLabel', header: 'Trạng thái' },
          { key: 'branchName', header: 'Chi nhánh' },
          { key: 'cardCode', header: 'Mã thẻ' },
          { key: 'customerName', header: 'Bạn đọc' },
          { key: 'customerPhone', header: 'SĐT' },
          { key: 'titles', header: 'Sách' },
          { key: 'itemCount', header: 'Số cuốn', type: 'number' },
          { key: 'outCount', header: 'Chưa trả', type: 'number' },
          { key: 'createdAt', header: 'Ngày mượn', type: 'datetime' },
          { key: 'dueAt', header: 'Hạn trả', type: 'datetime' },
          { key: 'overdueDays', header: 'Số ngày quá hạn', type: 'number' },
          { key: 'totalMinor', header: 'Tổng tiền', type: 'money' },
          { key: 'paidMinor', header: 'Đã thanh toán', type: 'money' },
          { key: 'balanceMinor', header: 'Còn lại', type: 'money' },
          { key: 'depositHeldMinor', header: 'Cọc đang giữ', type: 'money' },
        ],
        rows: data.items.map((i) => ({ ...i, statusLabel: translate(lang, LOAN_STATUS_LABELS[i.status]) })),
      };
      return exportSheet(reply, sheet, x.format, fname(lang, 'phieu-muon'), lang);
    }
    return data;
  });
  app.post(`${base}/loans/preview`, async (req) => {
    need(req, 'loans.create');
    const input = LoanPreviewInput.parse(req.body);
    return loans.checkoutPreview(ctx, A(req), input.customerId, input.copyIds);
  });
  app.get(`${base}/loans/by-copy/:code`, async (req) => {
    need(req, 'loans.read');
    return loans.findOutItemByCode(ctx, A(req), p(req).code!);
  });
  app.get(`${base}/loans/:id`, async (req) => {
    need(req, 'loans.read');
    return loans.getLoan(ctx, A(req), p(req).id!);
  });
  app.post(`${base}/loans`, async (req) => {
    need(req, 'loans.create');
    const r = loans.createLoan(ctx, A(req), LoanCreateInput.parse(req.body), approval(req));
    return loans.getLoan(ctx, A(req), r.id);
  });
  app.post(`${base}/loans/:id/renew`, async (req) => {
    need(req, 'loans.create');
    return loans.renewItems(ctx, A(req), p(req).id!, RenewInput.parse(req.body).itemIds, approval(req));
  });
  app.post(`${base}/loans/:id/return`, async (req) => {
    need(req, 'loans.return');
    return loans.returnItems(ctx, A(req), p(req).id!, ReturnInput.parse(req.body));
  });
  app.post(`${base}/loans/:id/charges`, async (req) => {
    need(req, 'loans.return');
    return loans.addCharge(ctx, A(req), p(req).id!, ChargeInput.parse(req.body), approval(req));
  });
  app.post(`${base}/loans/:id/charges/:chargeId/void`, async (req) => {
    need(req, 'loans.return');
    return loans.voidCharge(ctx, A(req), p(req).id!, p(req).chargeId!, ReasonInput.parse(req.body).reason, approval(req));
  });
  app.post(`${base}/loans/:id/payments`, async (req) => loans.addPayment(ctx, A(req), p(req).id!, LoanPaymentInput.parse(req.body)));
  app.post(`${base}/loans/:id/settle`, async (req) => {
    need(req, 'loans.return');
    return loans.settleLoan(ctx, A(req), p(req).id!, SettleInput.parse(req.body));
  });
  app.get(`${base}/loans/:id/vietqr`, async (req) => {
    need(req, 'loans.read');
    const r = loans.getLoan(ctx, A(req), p(req).id!);
    const bin = ctx.getSetting<string | null>('bankBin', null);
    const acc = ctx.getSetting<string | null>('bankAccountNo', null);
    if (!bin || !acc) throw new AppError(409, 'BANK_NOT_CONFIGURED', 'Chưa cấu hình tài khoản ngân hàng');
    const amount = Number(q(req).amount ?? Math.max(0, r.money.balanceMinor));
    if (!Number.isInteger(amount) || amount <= 0) throw badRequest('Số tiền không hợp lệ');
    return { payload: buildVietQr({ bankBin: bin, accountNo: acc, amountMinor: amount, content: `TT ${r.code}` }), amountMinor: amount };
  });

  // ---------- Nhắc hạn
  app.get(`${base}/reminders`, async (req, reply) => {
    need(req, 'loans.read');
    const x = q(req);
    const rows = loans.reminders(ctx, A(req), num(x.days, ctx.getSetting<number>('remindDays', 2)), x.branchId);
    if (x.format) {
      const lang = reqLang(req);
      const sheet: reports.Sheet = {
        title: 'Nhắc hạn trả sách',
        columns: [
          { key: 'cardCode', header: 'Mã thẻ' },
          { key: 'customerName', header: 'Bạn đọc' },
          { key: 'phone', header: 'SĐT' },
          { key: 'email', header: 'Email' },
          { key: 'loanCode', header: 'Số phiếu' },
          { key: 'copyCode', header: 'Mã vạch' },
          { key: 'titleName', header: 'Tên sách' },
          { key: 'dueAt', header: 'Hạn trả', type: 'datetime' },
          { key: 'overdueDays', header: 'Số ngày quá hạn', type: 'number' },
          { key: 'remindedAt', header: 'Đã nhắc lúc', type: 'datetime' },
        ],
        rows,
      };
      return exportSheet(reply, sheet, x.format, fname(lang, 'nhac-han'), lang);
    }
    return rows;
  });
  app.post(`${base}/reminders/mark`, async (req) => {
    need(req, 'loans.create');
    const input = RemindInput.parse(req.body);
    return loans.markReminded(ctx, A(req), input.loanIds, input.channel);
  });

  // ---------- Đặt giữ
  app.get(`${base}/reservations`, async (req) => {
    need(req, 'loans.read');
    const x = q(req);
    return reservations.listReservations(ctx, A(req), { status: x.status, titleId: x.titleId, customerId: x.customerId, branchId: x.branchId });
  });
  app.post(`${base}/reservations`, async (req) => {
    need(req, 'loans.create');
    const r = reservations.createReservation(ctx, A(req), ReservationInput.parse(req.body), approval(req));
    return reservations.getReservation(ctx, r.id);
  });
  app.post(`${base}/reservations/:id/cancel`, async (req) => {
    need(req, 'loans.create');
    return reservations.cancelReservation(ctx, A(req), p(req).id!, ReasonInput.parse(req.body).reason);
  });

  // ---------- Kiểm kê
  app.get(`${base}/inventory`, async (req) => {
    need(req, 'catalog.read');
    return inventory.listCounts(ctx, A(req));
  });
  app.post(`${base}/inventory`, async (req) => {
    need(req, 'inventory.run');
    return inventory.getCount(ctx, A(req), inventory.startCount(ctx, A(req), InventoryStartInput.parse(req.body)));
  });
  app.get(`${base}/inventory/:id`, async (req, reply) => {
    need(req, 'catalog.read');
    const c = inventory.getCount(ctx, A(req), p(req).id!);
    const x = q(req);
    if (x.format) {
      const lang = reqLang(req);
      const kindLabel: Record<string, string> = { missing: 'Thiếu', misplaced: 'Sai vị trí', unexpected: 'Ngoài danh sách' };
      const rows = (['missing', 'misplaced', 'unexpected'] as const).flatMap((k) =>
        c[k].map((l) => ({ ...l, kind: translate(lang, kindLabel[k]!), stateLabel: translate(lang, COPY_STATE_LABELS[l.state as keyof typeof COPY_STATE_LABELS] ?? l.state) })),
      );
      const sheet: reports.Sheet = {
        title: `Kiểm kê ${c.code}`,
        columns: [
          { key: 'kind', header: 'Kết quả' },
          { key: 'code', header: 'Mã vạch' },
          { key: 'titleName', header: 'Tên sách' },
          { key: 'shelf', header: 'Kệ theo sổ' },
          { key: 'shelfSeen', header: 'Kệ khi quét' },
          { key: 'stateLabel', header: 'Trạng thái' },
        ],
        rows,
      };
      return exportSheet(reply, sheet, x.format, `${fname(lang, 'kiem-ke')}-${c.code}`, lang);
    }
    return c;
  });
  app.post(`${base}/inventory/:id/scan`, async (req) => {
    need(req, 'inventory.run');
    const input = InventoryScanInput.parse(req.body);
    return inventory.scan(ctx, A(req), p(req).id!, input.code, input.shelf);
  });
  app.post(`${base}/inventory/:id/close`, async (req) => {
    need(req, 'inventory.run');
    const input = InventoryCloseInput.parse(req.body);
    if (input.markMissingLost) need(req, 'catalog.write');
    return inventory.closeCount(ctx, A(req), p(req).id!, input);
  });
  app.post(`${base}/inventory/:id/cancel`, async (req) => {
    need(req, 'inventory.run');
    return inventory.cancelCount(ctx, A(req), p(req).id!, ReasonInput.parse(req.body).reason);
  });

  // ---------- Hạng thẻ, bạn đọc & công nợ
  app.get(`${base}/tiers`, async (req) => {
    need(req, 'readers.read');
    return readers.listTiers(ctx);
  });
  app.post(`${base}/tiers`, async (req) => {
    need(req, 'settings.manage');
    return readers.getTier(ctx, readers.saveTier(ctx, A(req), null, TierInput.parse(req.body)));
  });
  app.put(`${base}/tiers/:id`, async (req) => {
    need(req, 'settings.manage');
    return readers.getTier(ctx, readers.saveTier(ctx, A(req), p(req).id!, TierInput.parse(req.body)));
  });
  app.get(`${base}/readers`, async (req, reply) => {
    need(req, 'readers.read');
    const x = q(req);
    const data = readers.searchReaders(ctx, x.q ?? '', {
      onlyDebt: x.onlyDebt === '1',
      status: x.status,
      tierId: x.tierId,
      expiringDays: x.expiringDays ? num(x.expiringDays, 30) : undefined,
      limit: x.format ? 5000 : num(x.limit, 50),
      offset: num(x.offset, 0),
    });
    if (x.format) {
      const lang = reqLang(req);
      const sheet: reports.Sheet = {
        title: 'Bạn đọc',
        columns: [
          { key: 'code', header: 'Mã thẻ' },
          { key: 'name', header: 'Bạn đọc' },
          { key: 'phone', header: 'SĐT' },
          { key: 'organization', header: 'Trường / cơ quan' },
          { key: 'tierName', header: 'Hạng thẻ' },
          { key: 'cardExpiresAt', header: 'Hạn thẻ', type: 'date' },
          { key: 'statusLabel', header: 'Trạng thái thẻ' },
          { key: 'onLoan', header: 'Đang mượn', type: 'number' },
          { key: 'debtBalanceMinor', header: 'Dư nợ', type: 'money' },
        ],
        rows: data.items.map((i) => ({ ...i, statusLabel: translate(lang, CARD_STATUS_LABELS[i.cardStatus]) })),
      };
      return exportSheet(reply, sheet, x.format, fname(lang, 'ban-doc'), lang);
    }
    return data;
  });
  app.get(`${base}/readers/by-card/:code`, async (req) => {
    need(req, 'readers.read');
    return readers.findReaderByCard(ctx, p(req).code!);
  });
  app.get(`${base}/readers/:id`, async (req) => {
    need(req, 'readers.read');
    return readers.getReader(ctx, p(req).id!);
  });
  app.post(`${base}/readers`, async (req) => {
    need(req, 'readers.write');
    const input = ReaderInput.parse(req.body);
    if (input.openingDebtMinor) need(req, 'debt.sell');
    return readers.getReader(ctx, readers.saveReader(ctx, A(req), null, input));
  });
  app.put(`${base}/readers/:id`, async (req) => {
    need(req, 'readers.write');
    return readers.getReader(ctx, readers.saveReader(ctx, A(req), p(req).id!, ReaderInput.parse(req.body)));
  });
  app.post(`${base}/readers/:id/card`, async (req) => {
    need(req, 'readers.write');
    const r = readers.issueCard(ctx, A(req), p(req).id!, CardIssueInput.parse(req.body));
    return { ...r, reader: readers.getReader(ctx, p(req).id!) };
  });
  app.get(`${base}/readers/:id/card-fees`, async (req) => {
    need(req, 'readers.read');
    return readers.cardFees(ctx, p(req).id!);
  });
  app.post(`${base}/readers/:id/lock`, async (req) => {
    need(req, 'readers.lock');
    const input = ReaderLockInput.parse(req.body);
    return readers.setReaderLock(ctx, A(req), p(req).id!, input.locked, input.reason);
  });
  app.get(`${base}/readers/:id/ledger`, async (req) => {
    need(req, 'readers.read');
    return readers.readerLedger(ctx, p(req).id!);
  });
  app.post(`${base}/readers/:id/debt-payments`, async (req) => {
    need(req, 'debt.collect');
    const key = String(req.headers['idempotency-key'] ?? '');
    if (key.length < 8) throw badRequest('Thiếu Idempotency-Key');
    return readers.collectDebt(ctx, A(req), p(req).id!, DebtPaymentInput.parse(req.body), key);
  });
  app.get(`${base}/debt-payments/:id`, async (req) => {
    need(req, 'readers.read');
    return readers.getDebtPayment(ctx, p(req).id!);
  });

  // ---------- Shifts
  app.get(`${base}/shifts/current`, async () => {
    const s = shifts.currentShift(ctx);
    return s ? shifts.shiftSummary(ctx, s.id) : null;
  });
  app.post(`${base}/shifts/open`, async (req) => {
    need(req, 'shifts.open_close');
    const id = shifts.openShift(ctx, A(req), ShiftOpenInput.parse(req.body).openingCashMinor);
    return shifts.shiftSummary(ctx, id);
  });
  app.post(`${base}/shifts/:id/close`, async (req) => {
    need(req, 'shifts.open_close');
    const input = ShiftCloseInput.parse(req.body);
    const r = shifts.closeShift(ctx, A(req), p(req).id!, input.countedCashMinor, input.note);
    backup.createBackup(ctx, 'ket-ca', A(req)).catch((e) => req.log.error(e, 'auto backup after shift close failed'));
    return r;
  });
  app.get(`${base}/shifts`, async (req) => {
    const r = range(req);
    return shifts.listShifts(ctx, A(req), r.from, r.to);
  });
  app.get(`${base}/shifts/:id`, async (req) => {
    const s = shifts.shiftSummary(ctx, p(req).id!);
    if (s.cashierId !== A(req).userId) need(req, 'shifts.view_all');
    return s;
  });

  // ---------- Reports
  const exportSheet = async (reply: any, sheet: reports.Sheet, format: string, name: string, lang: Lang) => {
    if (format === 'csv') return send(reply, io.sheetToCsv(ctx, sheet, lang), `${name}.csv`, 'text/csv; charset=utf-8');
    return send(reply, await io.sheetToXlsx(ctx, [sheet], lang), `${name}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  };
  app.get(`${base}/reports/dashboard`, async (req) => {
    const from = startOfBusinessDay(ctx.now(), ctx.tz());
    const to = zonedDateToEpoch(nextDay(businessDate(ctx.now(), ctx.tz())), ctx.tz());
    return reports.dashboard(ctx, A(req), from, to);
  });
  app.get(`${base}/reports/summary`, async (req) => {
    need(req, 'reports.view');
    return reports.revenueSummary(ctx, A(req), range(req), q(req).branchId);
  });
  app.get(`${base}/reports/:kind`, async (req, reply) => {
    need(req, 'reports.view');
    const kind = p(req).kind!;
    const r = range(req);
    const lang = reqLang(req);
    const branchId = q(req).branchId;
    let sheet: reports.Sheet;
    if (kind === 'popular') {
      sheet = {
        title: 'Sách phổ biến',
        columns: [
          { key: 'code', header: 'Mã đầu sách' },
          { key: 'name', header: 'Tên sách' },
          { key: 'author', header: 'Tác giả' },
          { key: 'category', header: 'Thể loại' },
          { key: 'borrows', header: 'Lượt mượn', type: 'number' },
          { key: 'readers', header: 'Số bạn đọc', type: 'number' },
          { key: 'renewals', header: 'Lượt gia hạn', type: 'number' },
          { key: 'waiting', header: 'Người chờ', type: 'number' },
          { key: 'copies', header: 'Số bản', type: 'number' },
          { key: 'rentMinor', header: 'Phí thuê', type: 'money' },
        ],
        rows: reports.popularTitles(ctx, A(req), r, branchId),
      };
    } else if (kind === 'categories') {
      sheet = {
        title: 'Lượt mượn theo thể loại',
        columns: [
          { key: 'category', header: 'Thể loại' },
          { key: 'borrows', header: 'Lượt mượn', type: 'number' },
          { key: 'titles', header: 'Số đầu sách', type: 'number' },
          { key: 'readers', header: 'Số bạn đọc', type: 'number' },
        ],
        rows: reports.categoryReport(ctx, A(req), r, branchId),
      };
    } else if (kind === 'on-loan' || kind === 'overdue') {
      sheet = {
        title: kind === 'overdue' ? 'Sách quá hạn' : 'Sách đang mượn',
        columns: [
          { key: 'loanCode', header: 'Số phiếu' },
          { key: 'cardCode', header: 'Mã thẻ' },
          { key: 'customerName', header: 'Bạn đọc' },
          { key: 'phone', header: 'SĐT' },
          { key: 'copyCode', header: 'Mã vạch' },
          { key: 'titleName', header: 'Tên sách' },
          { key: 'branchName', header: 'Chi nhánh' },
          { key: 'borrowedAt', header: 'Ngày mượn', type: 'datetime' },
          { key: 'dueAt', header: 'Hạn trả', type: 'datetime' },
          { key: 'renewCount', header: 'Lần gia hạn', type: 'number' },
          { key: 'overdueDays', header: 'Số ngày quá hạn', type: 'number' },
        ],
        rows: reports.onLoanReport(ctx, A(req), kind === 'overdue', branchId),
      };
    } else if (kind === 'sales') {
      sheet = {
        title: 'Thanh lý sách',
        columns: [
          { key: 'docNo', header: 'Số phiếu' },
          { key: 'at', header: 'Thời gian', type: 'datetime' },
          { key: 'code', header: 'Mã vạch' },
          { key: 'titleName', header: 'Tên sách' },
          { key: 'buyer', header: 'Người mua' },
          { key: 'methodLabel', header: 'Hình thức' },
          { key: 'priceMinor', header: 'Giá bán', type: 'money' },
          { key: 'reason', header: 'Lý do' },
          { key: 'createdBy', header: 'Người lập' },
        ],
        rows: reports.salesReport(ctx, A(req), r, branchId).map((x) => ({ ...x, methodLabel: translate(lang, METHOD_LABELS[x.method] ?? x.method) })),
      };
    } else if (kind === 'card-fees') {
      sheet = {
        title: 'Phí thẻ bạn đọc',
        columns: [
          { key: 'docNo', header: 'Số phiếu' },
          { key: 'at', header: 'Thời gian', type: 'datetime' },
          { key: 'cardCode', header: 'Mã thẻ' },
          { key: 'customerName', header: 'Bạn đọc' },
          { key: 'tierName', header: 'Hạng thẻ' },
          { key: 'kindLabel', header: 'Loại' },
          { key: 'methodLabel', header: 'Hình thức' },
          { key: 'amountMinor', header: 'Số tiền', type: 'money' },
          { key: 'expiresTo', header: 'Hạn thẻ mới', type: 'date' },
          { key: 'createdBy', header: 'Người lập' },
        ],
        rows: reports.cardFeeReport(ctx, r).map((x) => ({
          ...x,
          kindLabel: translate(lang, CARD_FEE_KIND_LABELS[x.kind as keyof typeof CARD_FEE_KIND_LABELS] ?? x.kind),
          methodLabel: translate(lang, METHOD_LABELS[x.method] ?? x.method),
        })),
      };
    } else if (kind === 'revenue') {
      sheet = {
        title: 'Doanh thu',
        columns: [
          { key: 'day', header: 'Ngày' },
          { key: 'loans', header: 'Số phiếu trả', type: 'number' },
          { key: 'rentMinor', header: 'Phí thuê', type: 'money' },
          { key: 'chargesMinor', header: 'Phụ phí, bồi thường', type: 'money' },
          { key: 'cardFeeMinor', header: 'Phí thẻ', type: 'money' },
          { key: 'salesMinor', header: 'Thanh lý', type: 'money' },
          { key: 'totalMinor', header: 'Tổng', type: 'money' },
        ],
        rows: reports.revenueByDay(ctx, A(req), r, branchId) as any,
      };
    } else if (kind === 'debts') {
      sheet = {
        title: 'Công nợ',
        columns: [
          { key: 'code', header: 'Mã thẻ' },
          { key: 'name', header: 'Bạn đọc' },
          { key: 'phone', header: 'SĐT' },
          { key: 'debtBalanceMinor', header: 'Dư nợ', type: 'money' },
        ],
        rows: reports.debtReport(ctx) as any,
      };
    } else throw badRequest('Loại báo cáo không hợp lệ');
    if (q(req).format) return exportSheet(reply, sheet, q(req).format!, `${fname(lang, 'bao-cao')}-${kind}`, lang);
    return sheet.rows;
  });

  // ---------- Backup
  app.get(`${base}/admin/backups`, async (req) => {
    need(req, 'backup.create');
    return { items: backup.listBackups(ctx), status: backup.backupStatus(ctx) };
  });
  app.post(`${base}/admin/backups`, async (req) => {
    need(req, 'backup.create');
    const r = await backup.createBackup(ctx, 'thu-cong', A(req));
    return { ...r, file: path.basename(r.file) };
  });
  app.get(`${base}/admin/backups/:name/download`, async (req, reply) => {
    need(req, 'backup.create');
    return send(reply, backup.readBackupFile(ctx, p(req).name!), p(req).name!, 'application/octet-stream');
  });
  app.get(`${base}/admin/orders-excel`, async (req) => {
    need(req, 'backup.create');
    return { enabled: ordersExcel.ordersExcelEnabled(ctx), keep: ordersExcel.ORDERS_EXCEL_KEEP, items: ordersExcel.listOrdersExcel(ctx) };
  });
  app.get(`${base}/admin/orders-excel/:name/download`, async (req, reply) => {
    need(req, 'backup.create');
    return send(reply, ordersExcel.readOrdersExcel(ctx, p(req).name!), p(req).name!, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });
  app.put(`${base}/admin/backup-password`, async (req) => {
    need(req, 'settings.manage');
    const b = z.object({ password: z.string().min(8).max(128).nullable() }).parse(req.body);
    backup.setBackupPassword(ctx, A(req), b.password);
    return backup.backupStatus(ctx);
  });
  const restoreBody = (req: FastifyRequest): Buffer => {
    const name = q(req).file;
    if (name) return backup.readBackupFile(ctx, name);
    if (!Buffer.isBuffer(req.body)) throw badRequest('Cần gửi file sao lưu');
    return req.body;
  };
  app.post(`${base}/admin/restore/validate`, async (req) => {
    need(req, 'backup.restore');
    const v = backup.validateBackup(ctx, restoreBody(req), (req.headers['x-backup-password'] as string) || undefined);
    return { manifest: v.manifest, warnings: v.warnings.map((w) => translateMessage(reqLang(req), w)) };
  });
  app.post(`${base}/admin/restore`, async (req) => {
    need(req, 'backup.restore');
    const r = await backup.restoreBackup(ctx, A(req), restoreBody(req), (req.headers['x-backup-password'] as string) || undefined);
    return r;
  });

  // ---------- System
  app.get(`${base}/system/info`, async (req) => ({
    version: ctx.opts.version,
    node: process.versions.node,
    sqlite: process.versions.sqlite,
    schema: ctx.db.schemaVersion(),
    dataDir: A(req).permissions.has('settings.manage') ? ctx.opts.dataDir : null,
    backup: backup.backupStatus(ctx),
    clockWarning: ctx.clockWarning(),
    integrity: ctx.getMeta('last_integrity_check'),
    platform: process.platform,
    mode: ctx.isServer ? 'server' : 'desktop',
  }));
  // Cập nhật ngay (bản cài Windows): tải, sao lưu, rồi thoát để launcher mở bộ cài
  app.post(`${base}/system/update/start`, async (req) => {
    need(req, 'settings.manage');
    return startUpdate(ctx);
  });
  app.get(`${base}/system/update/status`, async (req) => {
    need(req, 'settings.manage');
    return updateState(ctx);
  });
  app.post(`${base}/system/update/install`, async (req, reply) => {
    need(req, 'settings.manage');
    const r = await prepareInstall(ctx, A(req));
    reply.send({ ok: true, ...r });
    exitSoon(EXIT_INSTALL_UPDATE);
    return reply;
  });
  app.get(`${base}/system/update-check`, async (req) => {
    const r: Awaited<ReturnType<typeof checkForUpdate>> = await checkForUpdate(ctx);
    return 'error' in r && typeof r.error === 'string' ? { ...r, error: translateMessage(reqLang(req), r.error) } : r;
  });
  app.get(`${base}/system/diagnostics`, async (req, reply) => {
    need(req, 'settings.manage');
    return send(reply, JSON.stringify(diagnostics(ctx), null, 2), fname(reqLang(req), 'chan-doan-library-holoai') + '.json', 'application/json');
  });
  app.post(`${base}/system/open-external`, async (req) => {
    // Mở trình duyệt TRÊN MÁY CHẠY SERVER: chỉ có nghĩa khi chạy trên một máy.
    if (ctx.isServer) throw forbidden('Chức năng này chỉ dùng khi chạy trên một máy');
    const b = z.object({ path: z.string().regex(/^\/[\w\-/?=&.%]*$/) }).parse(req.body);
    const url = `http://127.0.0.1:${opts.port}${b.path}`;
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    return { ok: true, url };
  });

  // ---------- Launcher (xác thực bằng token file cục bộ)
  app.get(`${base}/launcher/status`, async () => {
    const setup = auth.isSetupDone(ctx);
    return {
      version: ctx.opts.version,
      openDrafts: 0,
      shiftOpen: setup ? !!shifts.currentShift(ctx) : false,
    };
  });
  app.post(`${base}/launcher/backup`, async () => {
    if (!auth.isSetupDone(ctx)) return { ok: false };
    const r = await backup.createBackup(ctx, 'thu-cong', null);
    return { ok: true, file: path.basename(r.file), external: r.external, externalError: r.externalError };
  });
  // Đặt lại mật khẩu khi chủ quên (biểu tượng cạnh đồng hồ). Danh sách dạng văn bản: mỗi dòng tên đăng nhập<TAB>họ tên.
  app.get(`${base}/launcher/accounts`, async (_req, reply) => {
    const list = auth.isSetupDone(ctx) ? topAccounts(ctx) : [];
    return reply.type('text/plain; charset=utf-8').send(list.map((a) => `${a.username}\t${a.fullName.replace(/\s+/g, ' ')}\n`).join(''));
  });
  app.post(`${base}/launcher/reset-password`, async (req) => {
    const b = (req.body ?? {}) as { username?: unknown; password?: unknown };
    resetTopPassword(ctx, String(b.username ?? ''), String(b.password ?? ''), 'launcher');
    return { ok: true };
  });
  app.post(`${base}/launcher/shutdown`, async (_req, reply) => {
    if (auth.isSetupDone(ctx)) {
      try {
        await backup.createBackup(ctx, 'thoat', null);
      } catch (e) {
        app.log.error(e);
      }
    }
    reply.send({ ok: true });
    exitSoon(0);
    return reply;
  });

}
