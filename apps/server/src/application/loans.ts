// SPDX-License-Identifier: GPL-3.0-or-later
// Phiếu mượn: quét thẻ + quét sách → mượn (thu cọc, phí thuê) → gia hạn từng cuốn → trả từng cuốn (quá hạn, hỏng, mất)
// → quyết toán (cấn cọc, hoàn cọc, ghi nợ). Mỗi cuốn (loan_items) là một bản sách, chốt hạn trả và mức phí riêng.
// Mã quy tắc BR-xx: docs/02-dac-ta.md.
import {
  dueDateFrom,
  lateFee,
  loanMoney,
  normalizeCode,
  normalizeSearch,
  overdueDays,
  tierRentFee,
  type ChargeInput,
  type LoanCreateInput,
  type LoanPaymentInput,
  type LoanStatus,
  type PaymentKind,
  type ReturnInput,
  type SettleInput,
} from '@library/shared';
import type { z } from 'zod';
import type { Row } from '../db/database.ts';
import { permOrApproval, requireBranch, requirePerm, type Actor, type AppContext } from '../core/context.ts';
import { AppError, badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { copyEvent, idem, inList } from './common.ts';
import { addLedger, getReader, getTier, graceMs } from './readers.ts';
import { assignQueue, expireHolds } from './reservations.ts';
import { getDiscountLimits } from './settings.ts';
import { requireOpenShift } from './shifts.ts';

type Approval = string | null;

// ---------------- tiện ích
function event(ctx: AppContext, actor: Actor | null, loanId: string, kind: string, message: string, data?: unknown): void {
  ctx.db.run(
    'INSERT INTO loan_events(id, loan_id, kind, message, data_json, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
    uuidv7(),
    loanId,
    kind,
    message,
    data === undefined ? null : JSON.stringify(data),
    actor?.userId ?? null,
    ctx.now(),
  );
}

function loadRow(ctx: AppContext, actor: Actor | null, id: string): Row {
  const r = ctx.db.get<Row>('SELECT * FROM loans WHERE id = ? AND store_id = ?', id, ctx.storeId());
  if (!r) throw notFound('Phiếu mượn');
  if (actor) requireBranch(actor, r.branch_id);
  return r;
}

function requireStatus(r: Row, ...allowed: LoanStatus[]): void {
  if (!allowed.includes(r.status)) throw conflict('BAD_STATUS', `Phiếu ${r.code} đang ở trạng thái không cho phép thao tác này`, { status: r.status, allowed });
}

function items(ctx: AppContext, loanId: string, ...statuses: string[]): Row[] {
  const st = statuses.length ? statuses : ['out', 'returned', 'lost'];
  return ctx.db.all<Row>(
    `SELECT i.*, c.code AS copy_code, c.shelf, c.state AS copy_state, t.name AS title_name, t.author, t.code AS title_code
     FROM loan_items i JOIN copies c ON c.id = i.copy_id JOIN titles t ON t.id = i.title_id
     WHERE i.loan_id = ? AND i.status IN (${inList(st)}) ORDER BY i.sort, i.created_at`,
    loanId,
    ...st,
  );
}

function recomputeBase(ctx: AppContext, loanId: string): number {
  const base = ctx.db.get<Row>('SELECT COALESCE(SUM(base_minor),0) AS s FROM loan_items WHERE loan_id = ?', loanId)!.s as number;
  ctx.db.run('UPDATE loans SET base_minor = ?, updated_at = ? WHERE id = ?', base, ctx.now(), loanId);
  return base;
}

function moneyOf(ctx: AppContext, loanId: string, baseMinor: number, discountMinor: number) {
  const charges = ctx.db.all<Row>('SELECT amount_minor FROM loan_charges WHERE loan_id = ? AND voided_at IS NULL', loanId).map((c) => c.amount_minor as number);
  const pays = ctx.db.all<Row>('SELECT kind, amount_minor FROM loan_payments WHERE loan_id = ?', loanId).map((p) => ({ kind: p.kind as PaymentKind, amountMinor: p.amount_minor as number }));
  return loanMoney(baseMinor, discountMinor, charges, pays);
}
const moneyRow = (ctx: AppContext, r: Row) => {
  const fresh = ctx.db.get<Row>('SELECT base_minor, discount_minor FROM loans WHERE id = ?', r.id)!;
  return moneyOf(ctx, r.id, fresh.base_minor, fresh.discount_minor);
};

/** BR-14: giảm giá luôn cần lý do; vượt hạn mức vai trò cần duyệt. */
function checkDiscount(ctx: AppContext, actor: Actor, baseMinor: number, discountMinor: number, reason: string | null | undefined, approval: Approval): string | null {
  if (discountMinor <= 0) return null;
  if (discountMinor > baseMinor) throw badRequest('Giảm giá lớn hơn phí thuê');
  if (!reason?.trim()) throw badRequest('Cần nhập lý do giảm giá');
  const lim = getDiscountLimits(ctx)[actor.role];
  const overBp = lim.orderBp !== null && discountMinor * 10000 > baseMinor * lim.orderBp;
  const overMax = lim.maxOrderMinor !== null && discountMinor > lim.maxOrderMinor;
  if (overBp || overMax) return permOrApproval(ctx, actor, 'loans.discount', approval, 'Giảm giá vượt hạn mức, cần quản lý duyệt') ?? actor.userId;
  return actor.userId;
}

function addChargeRow(ctx: AppContext, actor: Actor, loanId: string, kind: string, description: string, amount: number, auto: boolean, reason: string | null, opts: { itemId?: string | null; confirmed?: boolean } = {}): string {
  const id = uuidv7();
  ctx.db.run(
    'INSERT INTO loan_charges(id, loan_id, item_id, kind, description, amount_minor, auto, reason, confirmed_by_customer, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    id,
    loanId,
    opts.itemId ?? null,
    kind,
    description.slice(0, 255),
    amount,
    auto ? 1 : 0,
    reason,
    opts.confirmed ? 1 : 0,
    actor.userId,
    ctx.now(),
  );
  return id;
}

function addPaymentRow(ctx: AppContext, actor: Actor, loanId: string, kind: PaymentKind, method: string, amount: number, shiftId: string | null, note: string | null, key: string): string {
  const id = uuidv7();
  const docNo = ctx.nextDocNo(kind === 'deposit' || kind === 'payment' ? 'PT' : kind === 'deposit_refund' || kind === 'refund' ? 'PC' : 'CT');
  ctx.db.run(
    'INSERT INTO loan_payments(id, store_id, loan_id, doc_no, shift_id, kind, method, amount_minor, note, created_by, created_at, idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    id,
    ctx.storeId(),
    loanId,
    docNo,
    shiftId,
    kind,
    method,
    amount,
    note,
    actor.userId,
    ctx.now(),
    key,
  );
  ctx.touchTxnTime(ctx.now());
  return id;
}

/** Người đang chờ (hoặc đã được giữ sách) cho đầu sách ở chi nhánh, trừ bạn đọc `exceptReader`. */
function othersWaiting(ctx: AppContext, titleId: string, branchId: string, exceptReader: string): number {
  return ctx.db.get<Row>("SELECT COUNT(*) AS n FROM reservations WHERE title_id = ? AND branch_id = ? AND status IN ('waiting','ready') AND customer_id <> ?", titleId, branchId, exceptReader)!.n as number;
}

// ---------------- đọc
function itemDto(ctx: AppContext, i: Row, loan: Row) {
  const now = ctx.now();
  const od = i.status === 'out' ? overdueDays(i.due_at + graceMs(ctx), now) : 0;
  let renewBlock: string | null = null;
  if (i.status !== 'out') renewBlock = 'Đã trả';
  else if (i.renew_count >= i.max_renewals) renewBlock = 'Đã gia hạn tối đa';
  else if (now > i.due_at + graceMs(ctx)) renewBlock = 'Sách đã quá hạn';
  else if (othersWaiting(ctx, i.title_id, loan.branch_id, loan.customer_id) > 0) renewBlock = 'Có người đang chờ đặt giữ';
  return {
    id: i.id as string,
    copyId: i.copy_id as string,
    copyCode: i.copy_code as string,
    shelf: i.shelf as string | null,
    titleId: i.title_id as string,
    titleCode: i.title_code as string,
    titleName: i.title_name as string,
    author: i.author as string | null,
    status: i.status as 'out' | 'returned' | 'lost',
    borrowedAt: i.borrowed_at as number,
    dueAt: i.due_at as number,
    renewCount: i.renew_count as number,
    maxRenewals: i.max_renewals as number,
    loanDays: i.loan_days as number,
    rentFeeMinor: i.rent_fee_minor as number,
    baseMinor: i.base_minor as number,
    depositMinor: i.deposit_minor as number,
    lateDayFeeMinor: i.late_day_fee_minor as number,
    replacementMinor: i.replacement_minor as number,
    returnedAt: i.returned_at as number | null,
    returnCondition: i.return_condition as string | null,
    returnNote: i.return_note as string | null,
    overdueDays: od,
    /** Phí quá hạn nếu trả ngay bây giờ (để quầy báo trước). */
    lateFeeNowMinor: i.status === 'out' ? lateFee(i.due_at, now, i.late_day_fee_minor, ctx.getSetting<number>('graceMinutes', 0), lateCap(ctx, i.replacement_minor)).feeMinor : 0,
    renewBlock,
  };
}

function lateCap(ctx: AppContext, priceMinor: number): number | null {
  return ctx.getSetting<boolean>('lateFeeCapToPrice', true) ? priceMinor : null;
}

export function getLoan(ctx: AppContext, actor: Actor | null, id: string) {
  const r = loadRow(ctx, actor, id);
  const reader = getReader(ctx, r.customer_id);
  const branch = ctx.db.get<Row>('SELECT name, address, phone FROM branches WHERE id = ?', r.branch_id)!;
  const users = (uid: string | null) => (uid ? (ctx.db.get<Row>('SELECT full_name FROM users WHERE id = ?', uid)?.full_name ?? null) : null);
  const its = items(ctx, id).map((i) => itemDto(ctx, i, r));
  const charges = ctx.db.all<Row>('SELECT ch.*, u.full_name AS by_name FROM loan_charges ch JOIN users u ON u.id = ch.created_by WHERE ch.loan_id = ? ORDER BY ch.created_at', id).map((ch) => ({
    id: ch.id as string,
    itemId: ch.item_id as string | null,
    kind: ch.kind as string,
    description: ch.description as string,
    amountMinor: ch.amount_minor as number,
    auto: !!ch.auto,
    reason: ch.reason as string | null,
    confirmedByCustomer: !!ch.confirmed_by_customer,
    createdBy: ch.by_name as string,
    createdAt: ch.created_at as number,
    voidedAt: ch.voided_at as number | null,
    voidReason: ch.void_reason as string | null,
  }));
  const payments = ctx.db.all<Row>('SELECT p.*, u.full_name AS by_name FROM loan_payments p JOIN users u ON u.id = p.created_by WHERE p.loan_id = ? ORDER BY p.created_at', id).map((p) => ({
    id: p.id as string,
    docNo: p.doc_no as string,
    kind: p.kind as PaymentKind,
    method: p.method as string,
    amountMinor: p.amount_minor as number,
    note: p.note as string | null,
    createdBy: p.by_name as string,
    createdAt: p.created_at as number,
  }));
  const events = ctx.db.all<Row>('SELECT e.*, u.full_name AS by_name FROM loan_events e LEFT JOIN users u ON u.id = e.created_by WHERE e.loan_id = ? ORDER BY e.created_at, e.id', id).map((e) => ({
    id: e.id as string,
    kind: e.kind as string,
    message: e.message as string,
    createdBy: e.by_name as string | null,
    createdAt: e.created_at as number,
  }));
  const out = its.filter((i) => i.status === 'out');
  return {
    id: r.id as string,
    code: r.code as string,
    status: r.status as LoanStatus,
    branchId: r.branch_id as string,
    branch: { name: branch.name as string, address: branch.address as string | null, phone: branch.phone as string | null },
    reader,
    items: its,
    outCount: out.length,
    dueAt: out.length ? Math.min(...out.map((i) => i.dueAt)) : null,
    overdue: out.some((i) => i.overdueDays > 0),
    discountReason: r.discount_reason as string | null,
    depositRequiredMinor: r.deposit_required_minor as number,
    money: moneyOf(ctx, id, r.base_minor, r.discount_minor),
    note: r.note as string | null,
    remindedAt: r.reminded_at as number | null,
    closedAt: r.closed_at as number | null,
    returnedAt: r.returned_at as number | null,
    createdBy: users(r.created_by),
    createdAt: r.created_at as number,
    charges,
    payments,
    events,
  };
}
export type LoanDto = ReturnType<typeof getLoan>;

export interface LoanFilter {
  q?: string;
  status?: string;
  branchId?: string;
  customerId?: string;
  copyId?: string;
  from?: number;
  to?: number;
  /** 'overdue' | 'due_soon' */
  view?: string;
  limit?: number;
  offset?: number;
}

export function listLoans(ctx: AppContext, actor: Actor, f: LoanFilter) {
  const where = ['l.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  const branch = actor.branchId ?? f.branchId;
  if (branch) {
    where.push('l.branch_id = ?');
    params.push(branch);
  }
  if (f.status) {
    const st = f.status.split(',').filter(Boolean);
    where.push(`l.status IN (${inList(st)})`);
    params.push(...st);
  }
  if (f.customerId) {
    where.push('l.customer_id = ?');
    params.push(f.customerId);
  }
  if (f.copyId) {
    where.push('l.id IN (SELECT loan_id FROM loan_items WHERE copy_id = ?)');
    params.push(f.copyId);
  }
  if (f.from !== undefined && f.to !== undefined) {
    where.push('l.created_at >= ? AND l.created_at < ?');
    params.push(f.from, f.to);
  }
  const now = ctx.now();
  if (f.view === 'overdue') {
    where.push("l.id IN (SELECT loan_id FROM loan_items WHERE status = 'out' AND due_at < ?)");
    params.push(now - graceMs(ctx));
  }
  if (f.view === 'due_soon') {
    where.push("l.id IN (SELECT loan_id FROM loan_items WHERE status = 'out' AND due_at >= ? AND due_at < ?)");
    params.push(now, now + ctx.getSetting<number>('remindDays', 2) * 86_400_000);
  }
  if (f.q?.trim()) {
    const s = `%${normalizeSearch(f.q)}%`;
    where.push('(l.code LIKE ? OR c.search_text LIKE ? OR c.code = ? OR l.id IN (SELECT i.loan_id FROM loan_items i JOIN copies cp ON cp.id = i.copy_id JOIN titles t ON t.id = i.title_id WHERE cp.code_normalized LIKE ? OR t.search_text LIKE ?))');
    params.push(`%${f.q.trim().toUpperCase()}%`, s, f.q.trim().toUpperCase(), `%${normalizeCode(f.q)}%`, s);
  }
  const from = `FROM loans l JOIN customers c ON c.id = l.customer_id JOIN branches b ON b.id = l.branch_id WHERE ${where.join(' AND ')}`;
  const total = ctx.db.get<Row>(`SELECT COUNT(*) AS n ${from}`, ...params)!.n as number;
  const rows = ctx.db.all<Row>(
    `SELECT l.*, c.name AS customer_name, c.code AS card_code, c.phone AS customer_phone, b.name AS branch_name,
       (SELECT GROUP_CONCAT(t.name, '; ') FROM loan_items i JOIN titles t ON t.id = i.title_id WHERE i.loan_id = l.id) AS titles,
       (SELECT COUNT(*) FROM loan_items i WHERE i.loan_id = l.id) AS item_count,
       (SELECT COUNT(*) FROM loan_items i WHERE i.loan_id = l.id AND i.status = 'out') AS out_count,
       (SELECT MIN(due_at) FROM loan_items i WHERE i.loan_id = l.id AND i.status = 'out') AS min_due,
       (SELECT COALESCE(SUM(amount_minor),0) FROM loan_charges WHERE loan_id = l.id AND voided_at IS NULL) AS charges_minor,
       (SELECT COALESCE(SUM(CASE kind WHEN 'payment' THEN amount_minor WHEN 'deposit_apply' THEN amount_minor WHEN 'to_debt' THEN amount_minor WHEN 'refund' THEN -amount_minor ELSE 0 END),0) FROM loan_payments WHERE loan_id = l.id) AS paid_minor,
       (SELECT COALESCE(SUM(CASE kind WHEN 'deposit' THEN amount_minor WHEN 'deposit_refund' THEN -amount_minor WHEN 'deposit_apply' THEN -amount_minor ELSE 0 END),0) FROM loan_payments WHERE loan_id = l.id) AS deposit_held
     ${from} ORDER BY CASE l.status WHEN 'active' THEN 0 WHEN 'returned' THEN 1 ELSE 2 END, l.created_at DESC LIMIT ? OFFSET ?`,
    ...params,
    Math.min(f.limit ?? 100, 5000),
    f.offset ?? 0,
  );
  const grace = graceMs(ctx);
  return {
    total,
    items: rows.map((r) => {
      const totalMinor = r.base_minor + r.charges_minor - r.discount_minor;
      return {
        id: r.id as string,
        code: r.code as string,
        status: r.status as LoanStatus,
        branchName: r.branch_name as string,
        customerId: r.customer_id as string,
        customerName: r.customer_name as string,
        cardCode: r.card_code as string,
        customerPhone: r.customer_phone as string | null,
        titles: (r.titles ?? '') as string,
        itemCount: r.item_count as number,
        outCount: r.out_count as number,
        dueAt: r.min_due as number | null,
        overdue: r.min_due !== null && now > r.min_due + grace,
        overdueDays: r.min_due !== null ? overdueDays(r.min_due + grace, now) : 0,
        totalMinor,
        paidMinor: r.paid_minor as number,
        balanceMinor: totalMinor - r.paid_minor,
        depositHeldMinor: r.deposit_held as number,
        remindedAt: r.reminded_at as number | null,
        createdAt: r.created_at as number,
      };
    }),
  };
}

// ---------------- mượn
interface Plan {
  reader: ReturnType<typeof getReader>;
  tier: ReturnType<typeof getTier>;
  branchId: string;
  copies: Row[];
  /** vấn đề chặn cứng */
  hard: string[];
  /** vấn đề cần quản lý duyệt (PIN) */
  soft: string[];
  dueAt: number;
  rentMinor: number;
  depositMinor: number;
}

/**
 * BR-04, BR-05, BR-06: kiểm tra một lượt mượn. Chặn cứng: chưa có thẻ, thẻ khóa tay, bản sách không sẵn sàng,
 * giữ cho người khác, khác chi nhánh, trùng đầu sách. Cần duyệt: thẻ hết hạn, đang có sách quá hạn, còn nợ, vượt số cuốn tối đa.
 */
function plan(ctx: AppContext, actor: Actor, customerId: string, copyIds: string[]): Plan {
  expireHolds(ctx);
  const reader = getReader(ctx, customerId);
  const hard: string[] = [];
  const soft: string[] = [];
  if (!reader.active) hard.push('Bạn đọc đã ngừng hoạt động');
  for (const b of reader.blocks) (b.code === 'NO_CARD' || b.code === 'LOCKED' ? hard : soft).push(b.message);
  if (!reader.tierId) throw conflict('NO_CARD', 'Bạn đọc chưa được cấp thẻ, hãy cấp thẻ trước');
  const tier = getTier(ctx, reader.tierId);
  if (reader.onLoan + copyIds.length > tier.maxLoans) soft.push(`Vượt số sách tối đa của hạng ${tier.name}: đang mượn ${reader.onLoan}, thêm ${copyIds.length}, tối đa ${tier.maxLoans}`);
  const copies: Row[] = [];
  let branchId: string | null = actor.branchId;
  const titles = new Set<string>();
  const borrowing = new Set(
    ctx.db.all<Row>("SELECT i.title_id FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.customer_id = ? AND i.status = 'out'", customerId).map((x) => x.title_id as string),
  );
  for (const cid of copyIds) {
    const c = ctx.db.get<Row>(
      `SELECT c.*, t.name AS title_name, t.active AS title_active, t.rent_fee_minor, t.deposit_minor, t.price_minor,
         (SELECT customer_id FROM reservations v WHERE v.copy_id = c.id AND v.status = 'ready') AS hold_reader
       FROM copies c JOIN titles t ON t.id = c.title_id WHERE c.id = ? AND c.store_id = ?`,
      cid,
      ctx.storeId(),
    );
    if (!c) throw notFound('Bản sách');
    requireBranch(actor, c.branch_id);
    branchId ??= c.branch_id as string;
    if (c.branch_id !== branchId) hard.push(`Bản ${c.code} thuộc chi nhánh khác`);
    if (c.state === 'on_hold' && c.hold_reader !== customerId) hard.push(`Bản ${c.code} đang giữ cho bạn đọc khác đặt trước`);
    else if (c.state === 'on_loan') hard.push(`Bản ${c.code} đang được mượn ở phiếu khác, hãy trả sách trước`);
    else if (c.state === 'repair') hard.push(`Bản ${c.code} đang sửa`);
    else if (c.state !== 'available' && c.state !== 'on_hold') hard.push(`Bản ${c.code} không còn lưu hành`);
    if (!c.title_active) hard.push(`Đầu sách ${c.title_name} đang ngừng cho mượn`);
    if (titles.has(c.title_id) || borrowing.has(c.title_id)) hard.push(`Bạn đọc đã mượn một bản của "${c.title_name}"`);
    titles.add(c.title_id);
    copies.push(c);
  }
  const rentMinor = copies.reduce((a, c) => a + tierRentFee(c.rent_fee_minor, tier.rentDiscountBp), 0);
  const depositMinor = tier.depositRequired ? copies.reduce((a, c) => a + (c.deposit_minor as number), 0) : 0;
  return { reader, tier, branchId: branchId!, copies, hard, soft, dueAt: dueDateFrom(ctx.now(), tier.loanDays, ctx.tz()), rentMinor, depositMinor };
}

/** Xem trước lượt mượn cho quầy: vấn đề, hạn trả, phí thuê, cọc. */
export function checkoutPreview(ctx: AppContext, actor: Actor, customerId: string, copyIds: string[]) {
  const p = plan(ctx, actor, customerId, copyIds);
  return { hard: p.hard, soft: p.soft, dueAt: p.dueAt, rentMinor: p.rentMinor, depositMinor: p.depositMinor, maxLoans: p.tier.maxLoans, onLoan: p.reader.onLoan };
}

export function createLoan(ctx: AppContext, actor: Actor, input: z.infer<typeof LoanCreateInput>, approval: Approval) {
  return idem(ctx, 'loan.create', input.clientKey, () => {
    const prev = ctx.db.get<Row>('SELECT id, code FROM loans WHERE client_key = ?', input.clientKey);
    if (prev) return { id: prev.id as string, code: prev.code as string };
    const p = plan(ctx, actor, input.customerId, input.copyIds);
    if (p.hard.length) throw conflict('CANNOT_LEND', p.hard.join('; '), { problems: p.hard });
    const soft = [...p.soft];
    if (p.depositMinor > 0 && !input.pay) soft.push(`Chưa thu cọc ${p.depositMinor.toLocaleString('vi-VN')} đồng`);
    let waivedBy: string | null = null;
    if (soft.length) waivedBy = permOrApproval(ctx, actor, 'loans.waive', approval, `Chưa đủ điều kiện cho mượn: ${soft.join('; ')}`) ?? actor.userId;
    const id = uuidv7();
    const code = ctx.nextDocNo('PM');
    const now = ctx.now();
    ctx.db.run(
      `INSERT INTO loans(id, store_id, branch_id, code, status, customer_id, tier_id, base_minor, discount_minor, deposit_required_minor, note, client_key, created_by, created_at, updated_at)
       VALUES (?,?,?,?,'active',?,?,0,0,?,?,?,?,?,?)`,
      id,
      ctx.storeId(),
      p.branchId,
      code,
      p.reader.id,
      p.tier.id,
      p.depositMinor,
      input.note ?? null,
      input.clientKey,
      actor.userId,
      now,
      now,
    );
    p.copies.forEach((c, k) => {
      const rent = tierRentFee(c.rent_fee_minor, p.tier.rentDiscountBp);
      ctx.db.run(
        `INSERT INTO loan_items(id, loan_id, copy_id, title_id, status, borrowed_at, due_at, loan_days, renew_count, max_renewals, rent_fee_minor, base_minor, deposit_minor,
           late_day_fee_minor, replacement_minor, sort, created_at) VALUES (?,?,?,?,'out',?,?,?,0,?,?,?,?,?,?,?,?)`,
        uuidv7(),
        id,
        c.id,
        c.title_id,
        now,
        p.dueAt,
        p.tier.loanDays,
        p.tier.maxRenewals,
        rent,
        rent,
        p.tier.depositRequired ? c.deposit_minor : 0,
        p.tier.lateDayFeeMinor,
        c.price_minor,
        k,
        now,
      );
      ctx.db.run("UPDATE copies SET state = 'on_loan', loan_count = loan_count + 1, updated_at = ? WHERE id = ?", now, c.id);
      copyEvent(ctx, actor, c.id, 'loan', `Cho mượn: ${p.reader.name} (${p.reader.code}), phiếu ${code}`);
      // BR-08: mượn đúng sách mình đặt giữ thì đặt giữ hoàn tất.
      ctx.db.run(
        "UPDATE reservations SET status = 'fulfilled', fulfilled_loan_id = ?, closed_at = ? WHERE customer_id = ? AND title_id = ? AND status IN ('waiting','ready')",
        id,
        now,
        p.reader.id,
        c.title_id,
      );
    });
    const base = recomputeBase(ctx, id);
    const discountBy = checkDiscount(ctx, actor, base, input.discountMinor, input.discountReason, waivedBy ? null : approval);
    ctx.db.run('UPDATE loans SET discount_minor = ?, discount_reason = ?, discount_by = ? WHERE id = ?', input.discountMinor, input.discountMinor > 0 ? (input.discountReason ?? null) : null, discountBy, id);
    if (input.pay) {
      requirePerm(actor, 'payments.collect');
      const shift = requireOpenShift(ctx);
      if (p.depositMinor > 0) addPaymentRow(ctx, actor, id, 'deposit', input.pay.method, p.depositMinor, shift.id, 'Thu cọc khi mượn', `${input.clientKey}:dep`);
      const due = base - input.discountMinor;
      if (due > 0) addPaymentRow(ctx, actor, id, 'payment', input.pay.method, due, shift.id, 'Thu phí thuê khi mượn', `${input.clientKey}:pay`);
    }
    event(ctx, actor, id, 'create', `Cho mượn ${p.copies.length} cuốn, hạn trả theo hạng ${p.tier.name}`, { copies: p.copies.map((c) => c.code), dueAt: p.dueAt });
    if (waivedBy) event(ctx, actor, id, 'waive', `Duyệt cho mượn: ${soft.join('; ')}`, { approvedBy: waivedBy });
    ctx.audit(actor, 'loan.create', 'loan', id, { code, copies: p.copies.length, waived: soft, discountMinor: input.discountMinor, discountReason: input.discountReason ?? null }, waivedBy && waivedBy !== actor.userId ? waivedBy : discountBy !== actor.userId ? discountBy : null);
    ctx.outbox('loan', id, 'loan.created', { loanId: id, code });
    return { id, code };
  });
}

// ---------------- gia hạn
/**
 * BR-07: gia hạn từng cuốn khi: chưa quá hạn, chưa hết số lần gia hạn, không có người khác đang chờ đặt giữ,
 * thẻ không bị khóa tay (hết hạn / nợ cần quản lý duyệt). Hạn mới = cuối ngày (max(hạn cũ, hôm nay) + số ngày mượn);
 * cộng thêm một lượt phí thuê.
 */
export function renewItems(ctx: AppContext, actor: Actor, id: string, itemIds: string[], approval: Approval) {
  ctx.db.tx(() => {
    const r = loadRow(ctx, actor, id);
    requireStatus(r, 'active');
    expireHolds(ctx);
    const reader = getReader(ctx, r.customer_id);
    const lock = reader.blocks.find((b) => b.code === 'LOCKED');
    if (lock) throw conflict('CARD_LOCKED', lock.message);
    const soft = reader.blocks.filter((b) => b.code === 'EXPIRED' || b.code === 'DEBT').map((b) => b.message);
    const out = new Map(items(ctx, id, 'out').map((i) => [i.id as string, i]));
    const now = ctx.now();
    const done: string[] = [];
    for (const iid of new Set(itemIds)) {
      const i = out.get(iid);
      if (!i) throw badRequest('Cuốn sách không còn trong phiếu hoặc đã trả');
      const d = itemDto(ctx, i, r);
      if (d.renewBlock) throw conflict('CANNOT_RENEW', `${i.copy_code}: ${d.renewBlock}`);
      const newDue = dueDateFrom(Math.max(now, i.due_at), i.loan_days, ctx.tz());
      ctx.db.run('UPDATE loan_items SET due_at = ?, renew_count = renew_count + 1, base_minor = base_minor + rent_fee_minor WHERE id = ?', newDue, iid);
      done.push(`${i.copy_code}`);
    }
    let approver: string | null = null;
    if (soft.length) approver = permOrApproval(ctx, actor, 'loans.waive', approval, `Gia hạn khi thẻ chưa đủ điều kiện: ${soft.join('; ')}`) ?? actor.userId;
    recomputeBase(ctx, id);
    event(ctx, actor, id, 'renew', `Gia hạn ${done.join(', ')}`, { items: itemIds, approvedBy: approver });
    ctx.audit(actor, 'loan.renew', 'loan', id, { items: done }, approver !== actor.userId ? approver : null);
  });
  return getLoan(ctx, actor, id);
}

// ---------------- trả sách
/**
 * BR-09, BR-10, BR-11: trả một phần hoặc toàn bộ cuốn. Mỗi cuốn: phí quá hạn theo ngày (sau ân hạn, không vượt giá bìa
 * nếu bật), hỏng (nhập phí ≤ giá bìa, bản đi sửa), mất (mặc định giá bìa, bản chuyển đã mất). Có bồi thường cần bạn đọc
 * xác nhận. Bản trả bình thường: giữ cho người đầu hàng chờ (nếu có) hoặc lên kệ. Hết cuốn đang mượn thì phiếu "đã trả";
 * không còn tiền phải thu / cọc thì tự đóng.
 */
export function returnItems(ctx: AppContext, actor: Actor, id: string, input: z.infer<typeof ReturnInput>) {
  idem(ctx, 'loan.return', input.clientKey, () => {
    const r = loadRow(ctx, actor, id);
    requireStatus(r, 'active');
    const now = ctx.now();
    const out = new Map(items(ctx, id, 'out').map((i) => [i.id as string, i]));
    const seen = new Set<string>();
    const plans: { item: Row; condition: 'ok' | 'damaged' | 'lost'; fee: number; note: string | null }[] = [];
    for (const x of input.items) {
      const item = out.get(x.itemId);
      if (!item || seen.has(x.itemId)) throw badRequest('Cuốn sách không còn trong phiếu hoặc bị chọn hai lần');
      seen.add(x.itemId);
      let fee = 0;
      if (x.condition === 'damaged') {
        fee = x.feeMinor ?? 0;
        if (item.replacement_minor > 0 && fee > item.replacement_minor) throw badRequest(`Phí hư hỏng ${item.copy_code} lớn hơn giá bìa`);
      }
      if (x.condition === 'lost') fee = x.feeMinor ?? item.replacement_minor;
      plans.push({ item, condition: x.condition, fee, note: x.note ?? null });
    }
    const compensation = plans.reduce((a, p) => a + p.fee, 0);
    if (compensation > 0 && !input.customerConfirmed) throw badRequest('Cần bạn đọc xác nhận các khoản bồi thường trước khi ghi');
    const grace = ctx.getSetting<number>('graceMinutes', 0);
    for (const p of plans) {
      const i = p.item;
      const late = lateFee(i.due_at, now, i.late_day_fee_minor, grace, lateCap(ctx, i.replacement_minor));
      if (late.feeMinor > 0) addChargeRow(ctx, actor, id, 'late', `Quá hạn ${late.lateDays} ngày: ${i.copy_code} ${i.title_name}`, late.feeMinor, true, null, { itemId: i.id });
      if (p.fee > 0) {
        const label = p.condition === 'lost' ? 'Mất sách' : 'Hư hỏng';
        addChargeRow(ctx, actor, id, p.condition === 'lost' ? 'loss' : 'damage', `${label}: ${i.copy_code} ${i.title_name}${p.note ? ` (${p.note})` : ''}`, p.fee, false, null, { itemId: i.id, confirmed: true });
      }
      ctx.db.run(
        'UPDATE loan_items SET status = ?, returned_at = ?, return_condition = ?, return_note = ? WHERE id = ?',
        p.condition === 'lost' ? 'lost' : 'returned',
        now,
        p.condition,
        p.note,
        i.id,
      );
      if (p.condition === 'lost') {
        ctx.db.run("UPDATE copies SET state = 'lost', updated_at = ? WHERE id = ?", now, i.copy_id);
        copyEvent(ctx, actor, i.copy_id, 'lost', `Bạn đọc báo mất, phiếu ${r.code}`);
      } else if (p.condition === 'damaged') {
        ctx.db.run("UPDATE copies SET state = 'repair', updated_at = ? WHERE id = ?", now, i.copy_id);
        copyEvent(ctx, actor, i.copy_id, 'return', `Trả sách hư hỏng, chuyển sửa, phiếu ${r.code}${p.note ? `: ${p.note}` : ''}`);
      } else {
        ctx.db.run("UPDATE copies SET state = 'available', updated_at = ? WHERE id = ?", now, i.copy_id);
        copyEvent(ctx, actor, i.copy_id, 'return', `Trả sách, phiếu ${r.code}`);
        assignQueue(ctx, actor, i.copy_id);
      }
    }
    const left = items(ctx, id, 'out').length;
    const codes = plans.map((p) => p.item.copy_code).join(', ');
    event(ctx, actor, id, 'return', left ? `Trả ${codes} (còn ${left} cuốn đang mượn)` : `Trả đủ sách: ${codes}`, {
      items: plans.map((p) => ({ code: p.item.copy_code, condition: p.condition, fee: p.fee })),
    });
    if (left === 0) {
      ctx.db.run("UPDATE loans SET status = 'returned', returned_at = ?, updated_at = ? WHERE id = ?", now, now, id);
      const m = moneyRow(ctx, r);
      if (m.balanceMinor === 0 && m.depositHeldMinor === 0) {
        ctx.db.run("UPDATE loans SET status = 'closed', closed_at = ? WHERE id = ?", now, id);
        event(ctx, actor, id, 'settle', 'Không còn khoản phải thu, tự đóng phiếu');
      }
    }
    ctx.audit(actor, 'loan.return', 'loan', id, { items: plans.length, left, compensation });
    ctx.outbox('loan', id, left ? 'loan.partially_returned' : 'loan.returned', { loanId: id });
    return { ok: true };
  });
  return getLoan(ctx, actor, id);
}

/** Quét mã bản sách ở quầy trả: tìm cuốn đang mượn của bản đó. */
export function findOutItemByCode(ctx: AppContext, actor: Actor, code: string) {
  const row = ctx.db.get<Row>(
    `SELECT i.id AS item_id, i.loan_id FROM loan_items i JOIN copies c ON c.id = i.copy_id
     WHERE c.store_id = ? AND c.code_normalized = ? AND i.status = 'out'`,
    ctx.storeId(),
    normalizeCode(code),
  );
  if (!row) {
    const c = ctx.db.get<Row>('SELECT code, state FROM copies WHERE store_id = ? AND code_normalized = ?', ctx.storeId(), normalizeCode(code));
    if (!c) throw notFound(`Bản sách mã ${code}`);
    throw conflict('NOT_ON_LOAN', `Bản ${c.code} không đang được mượn`);
  }
  const loan = getLoan(ctx, actor, row.loan_id);
  return { loan, item: loan.items.find((i) => i.id === row.item_id)! };
}

// ---------------- phụ phí
/** BR-15: phiếu đã quyết toán chỉ nhận dòng điều chỉnh có lý do và quyền, mở lại để thu / hoàn chênh lệch. */
export function addCharge(ctx: AppContext, actor: Actor, id: string, input: z.infer<typeof ChargeInput>, approval: Approval) {
  ctx.db.tx(() => {
    const r = loadRow(ctx, actor, id);
    requireStatus(r, 'active', 'returned', 'closed');
    let approver: string | null = null;
    if (input.amountMinor < 0 && input.kind !== 'adjust') throw badRequest('Chỉ dòng điều chỉnh mới được âm');
    if (input.kind === 'adjust' && !input.reason?.trim()) throw badRequest('Cần nhập lý do điều chỉnh');
    if (input.amountMinor < 0) approver = permOrApproval(ctx, actor, 'loans.discount', approval, 'Giảm trừ cần quản lý duyệt');
    if (r.status === 'closed') {
      if (input.kind !== 'adjust') throw conflict('CLOSED', 'Phiếu đã quyết toán: chỉ thêm chứng từ điều chỉnh');
      approver = permOrApproval(ctx, actor, 'loans.adjust', approval, 'Điều chỉnh phiếu đã quyết toán cần quản lý duyệt') ?? approver;
      ctx.db.run("UPDATE loans SET status = 'returned', closed_at = NULL, updated_at = ? WHERE id = ?", ctx.now(), id);
      event(ctx, actor, id, 'reopen', `Mở lại phiếu để điều chỉnh: ${input.reason}`);
    }
    const m = moneyRow(ctx, r);
    if (m.totalMinor + input.amountMinor < 0) throw badRequest('Tổng tiền phiếu không được âm');
    const cid = addChargeRow(ctx, actor, id, input.kind, input.description, input.amountMinor, false, input.reason ?? null);
    event(ctx, actor, id, 'charge', `${input.description}: ${input.amountMinor}`, { chargeId: cid, reason: input.reason ?? null });
    ctx.audit(actor, 'loan.charge', 'loan', id, { ...input, chargeId: cid }, approver);
  });
  return getLoan(ctx, actor, id);
}

export function voidCharge(ctx: AppContext, actor: Actor, id: string, chargeId: string, reason: string, approval: Approval) {
  ctx.db.tx(() => {
    const r = loadRow(ctx, actor, id);
    requireStatus(r, 'active', 'returned');
    const ch = ctx.db.get<Row>('SELECT * FROM loan_charges WHERE id = ? AND loan_id = ?', chargeId, id);
    if (!ch) throw notFound('Phụ phí');
    if (ch.voided_at) throw conflict('ALREADY_VOIDED', 'Phụ phí đã hủy');
    const approver = permOrApproval(ctx, actor, 'loans.discount', approval, 'Hủy phụ phí cần quản lý duyệt');
    const m = moneyRow(ctx, r);
    if (m.totalMinor - ch.amount_minor < 0) throw badRequest('Tổng tiền phiếu không được âm');
    ctx.db.run('UPDATE loan_charges SET voided_at = ?, voided_by = ?, void_reason = ? WHERE id = ?', ctx.now(), actor.userId, reason, chargeId);
    event(ctx, actor, id, 'charge_void', `Hủy phụ phí ${ch.description}: ${reason}`, { chargeId });
    ctx.audit(actor, 'loan.charge_void', 'loan', id, { chargeId, amount: ch.amount_minor, reason }, approver);
  });
  return getLoan(ctx, actor, id);
}

// ---------------- thu chi, quyết toán
export function addPayment(ctx: AppContext, actor: Actor, id: string, input: z.infer<typeof LoanPaymentInput>) {
  idem(ctx, 'loan.payment', input.idempotencyKey, () => {
    const r = loadRow(ctx, actor, id);
    requireStatus(r, 'active', 'returned');
    requirePerm(actor, input.kind === 'deposit' || input.kind === 'payment' ? 'payments.collect' : 'payments.refund');
    const shift = requireOpenShift(ctx);
    const m = moneyRow(ctx, r);
    if (input.kind === 'deposit_refund') {
      if (r.status === 'active') throw conflict('BAD_STATUS', 'Bạn đọc chưa trả đủ sách, chưa hoàn cọc được');
      if (input.amountMinor > m.depositHeldMinor) throw badRequest(`Số hoàn lớn hơn tiền cọc đang giữ (${m.depositHeldMinor})`);
    }
    if (input.kind === 'payment' && input.amountMinor > Math.max(0, m.balanceMinor)) throw badRequest(`Số thu lớn hơn số còn phải thu (${Math.max(0, m.balanceMinor)})`);
    if (input.kind === 'refund' && input.amountMinor > Math.max(0, -m.balanceMinor)) throw badRequest(`Số hoàn lớn hơn số bạn đọc trả thừa (${Math.max(0, -m.balanceMinor)})`);
    const pid = addPaymentRow(ctx, actor, id, input.kind, input.method, input.amountMinor, shift.id, input.note ?? null, input.idempotencyKey);
    event(ctx, actor, id, 'payment', `${input.kind}: ${input.amountMinor}`, { paymentId: pid, method: input.method });
    ctx.audit(actor, 'loan.payment', 'loan', id, { kind: input.kind, method: input.method, amount: input.amountMinor });
    return { paymentId: pid };
  });
  return getLoan(ctx, actor, id);
}

/** BR-12: quyết toán — cấn trừ cọc vào số còn nợ, hoàn cọc dư, thu phần thiếu (hoặc ghi công nợ), hoàn tiền thừa; đóng phiếu. */
export function settleLoan(ctx: AppContext, actor: Actor, id: string, input: z.infer<typeof SettleInput>) {
  idem(ctx, 'loan.settle', input.idempotencyKey, () => {
    const r = loadRow(ctx, actor, id);
    requireStatus(r, 'returned');
    let m = moneyRow(ctx, r);
    const key = input.idempotencyKey;
    let shiftId: string | null = null;
    const shift = () => (shiftId ??= requireOpenShift(ctx).id);
    let n = 0;
    const k = () => `${key}:${++n}`;
    const apply = Math.min(m.depositHeldMinor, Math.max(0, m.balanceMinor));
    if (apply > 0) addPaymentRow(ctx, actor, id, 'deposit_apply', 'internal', apply, null, 'Cấn trừ cọc', k());
    m = moneyRow(ctx, r);
    if (m.depositHeldMinor > 0) {
      requirePerm(actor, 'payments.refund');
      addPaymentRow(ctx, actor, id, 'deposit_refund', input.refundMethod, m.depositHeldMinor, shift(), 'Hoàn cọc', k());
    }
    if (m.balanceMinor > 0) {
      if (input.collectMethod === 'debt') {
        requirePerm(actor, 'debt.sell');
        addPaymentRow(ctx, actor, id, 'to_debt', 'internal', m.balanceMinor, null, 'Ghi công nợ', k());
        addLedger(ctx, actor, r.customer_id, 'loan_debt', 'loan', id, m.balanceMinor, null, `Phiếu mượn ${r.code}`);
      } else {
        requirePerm(actor, 'payments.collect');
        addPaymentRow(ctx, actor, id, 'payment', input.collectMethod, m.balanceMinor, shift(), 'Thu tiền', k());
      }
    } else if (m.balanceMinor < 0) {
      requirePerm(actor, 'payments.refund');
      addPaymentRow(ctx, actor, id, 'refund', input.refundMethod, -m.balanceMinor, shift(), 'Hoàn tiền thừa', k());
    }
    const fin = moneyRow(ctx, r);
    if (fin.balanceMinor !== 0 || fin.depositHeldMinor !== 0) throw new AppError(500, 'SETTLE_MISMATCH', 'Quyết toán không cân');
    ctx.db.run("UPDATE loans SET status = 'closed', closed_at = ?, updated_at = ? WHERE id = ?", ctx.now(), ctx.now(), id);
    event(ctx, actor, id, 'settle', 'Quyết toán, đóng phiếu', { totalMinor: fin.totalMinor });
    ctx.audit(actor, 'loan.settle', 'loan', id, { totalMinor: fin.totalMinor, collectMethod: input.collectMethod, refundMethod: input.refundMethod });
    ctx.outbox('loan', id, 'loan.closed', { loanId: id });
    return { ok: true };
  });
  return getLoan(ctx, actor, id);
}

// ---------------- nhắc hạn
/** BR-19: danh sách cuốn sắp đến hạn (trong `days` ngày) và quá hạn, theo bạn đọc, để gọi / nhắn nhắc. */
export function reminders(ctx: AppContext, actor: Actor, days: number, branchId?: string) {
  const now = ctx.now();
  const branch = actor.branchId ?? branchId;
  const rows = ctx.db.all<Row>(
    `SELECT i.id, i.due_at, i.loan_id, i.renew_count, i.max_renewals, l.code AS loan_code, l.reminded_at, l.branch_id, c.id AS customer_id, c.name AS customer_name, c.code AS card_code,
       c.phone, c.email, cp.code AS copy_code, t.name AS title_name
     FROM loan_items i JOIN loans l ON l.id = i.loan_id JOIN customers c ON c.id = l.customer_id JOIN copies cp ON cp.id = i.copy_id JOIN titles t ON t.id = i.title_id
     WHERE l.store_id = ? AND i.status = 'out' AND i.due_at < ?${branch ? ' AND l.branch_id = ?' : ''} ORDER BY i.due_at`,
    ctx.storeId(),
    now + days * 86_400_000,
    ...(branch ? [branch] : []),
  );
  const grace = graceMs(ctx);
  return rows.map((r) => ({
    itemId: r.id as string,
    loanId: r.loan_id as string,
    loanCode: r.loan_code as string,
    customerId: r.customer_id as string,
    customerName: r.customer_name as string,
    cardCode: r.card_code as string,
    phone: r.phone as string | null,
    email: r.email as string | null,
    copyCode: r.copy_code as string,
    titleName: r.title_name as string,
    dueAt: r.due_at as number,
    overdueDays: overdueDays(r.due_at + grace, now),
    remindedAt: r.reminded_at as number | null,
  }));
}

export function markReminded(ctx: AppContext, actor: Actor, loanIds: string[], channel: string) {
  return ctx.db.tx(() => {
    for (const id of new Set(loanIds)) {
      loadRow(ctx, actor, id);
      ctx.db.run('UPDATE loans SET reminded_at = ? WHERE id = ?', ctx.now(), id);
      event(ctx, actor, id, 'remind', `Đã nhắc hạn trả (${channel})`);
    }
    ctx.audit(actor, 'loan.remind', 'loan', null, { loanIds, channel });
    return { count: new Set(loanIds).size };
  });
}
