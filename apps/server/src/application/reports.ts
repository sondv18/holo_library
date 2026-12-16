// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo: tổng quan quầy, doanh thu, sách đang mượn / quá hạn, lượt đọc, sách phổ biến, thể loại, phí thẻ, thanh lý, công nợ (BR-20).
import { businessDate, formatDate, formatDateTime, overdueDays } from '@library/shared';
import type { Row } from '../db/database.ts';
import type { Actor, AppContext } from '../core/context.ts';
import { graceMs } from './readers.ts';
import { expireHolds } from './reservations.ts';

export interface Range {
  from: number;
  to: number;
}

function branchFilter(actor: Actor, branchId: string | undefined, col: string): { sql: string; params: any[] } {
  const b = actor.branchId ?? branchId;
  return b ? { sql: ` AND ${col} = ?`, params: [b] } : { sql: '', params: [] };
}

/** Doanh thu mượn sách ghi nhận khi trả đủ sách: phí thuê + phụ phí − giảm giá của phiếu đã trả trong kỳ. */
function recognized(ctx: AppContext, actor: Actor, r: Range, branchId?: string) {
  const bf = branchFilter(actor, branchId, 'l.branch_id');
  return ctx.db.all<Row>(
    `SELECT l.id, l.code, l.returned_at, l.base_minor, l.discount_minor, l.branch_id,
       (SELECT COALESCE(SUM(amount_minor),0) FROM loan_charges WHERE loan_id = l.id AND voided_at IS NULL AND kind = 'late') AS late,
       (SELECT COALESCE(SUM(amount_minor),0) FROM loan_charges WHERE loan_id = l.id AND voided_at IS NULL AND kind IN ('damage','loss')) AS comp,
       (SELECT COALESCE(SUM(amount_minor),0) FROM loan_charges WHERE loan_id = l.id AND voided_at IS NULL AND kind NOT IN ('late','damage','loss')) AS other
     FROM loans l WHERE l.store_id = ? AND l.status IN ('returned','closed') AND l.returned_at >= ? AND l.returned_at < ?${bf.sql}`,
    ctx.storeId(),
    r.from,
    r.to,
    ...bf.params,
  );
}

function cardFeeRows(ctx: AppContext, r: Range) {
  return ctx.db.all<Row>(
    `SELECT f.*, c.name AS customer_name, c.code AS card_code, t.name AS tier_name, u.full_name AS by_name FROM card_fees f
     JOIN customers c ON c.id = f.customer_id JOIN card_tiers t ON t.id = f.tier_id JOIN users u ON u.id = f.created_by
     WHERE f.store_id = ? AND f.created_at >= ? AND f.created_at < ? ORDER BY f.created_at`,
    ctx.storeId(),
    r.from,
    r.to,
  );
}

function salesRows(ctx: AppContext, actor: Actor, r: Range, branchId?: string) {
  const bf = branchFilter(actor, branchId, 'c.branch_id');
  return ctx.db.all<Row>(
    `SELECT s.*, c.code, t.name AS title_name, u.full_name AS by_name FROM copy_sales s JOIN copies c ON c.id = s.copy_id JOIN titles t ON t.id = c.title_id JOIN users u ON u.id = s.created_by
     WHERE s.store_id = ? AND s.created_at >= ? AND s.created_at < ?${bf.sql} ORDER BY s.created_at`,
    ctx.storeId(),
    r.from,
    r.to,
    ...bf.params,
  );
}

export function revenueSummary(ctx: AppContext, actor: Actor, r: Range, branchId?: string) {
  const rows = recognized(ctx, actor, r, branchId);
  const s = (k: string) => rows.reduce((a, x) => a + (x[k] as number), 0);
  const rent = s('base_minor');
  const late = s('late');
  const comp = s('comp');
  const other = s('other');
  const discount = s('discount_minor');
  const bf = branchFilter(actor, branchId, 'l.branch_id');
  const pays = ctx.db.all<Row>(
    `SELECT p.kind, p.method, SUM(p.amount_minor) AS amount FROM loan_payments p JOIN loans l ON l.id = p.loan_id
     WHERE p.store_id = ? AND p.created_at >= ? AND p.created_at < ?${bf.sql} GROUP BY p.kind, p.method`,
    ctx.storeId(),
    r.from,
    r.to,
    ...bf.params,
  );
  // Phí thẻ thuộc cả thư viện (không theo chi nhánh): chỉ tính khi xem toàn bộ
  const fees = actor.branchId || branchId ? [] : cardFeeRows(ctx, r);
  const feeMinor = fees.reduce((a, f) => a + (f.amount_minor as number), 0);
  const sales = salesRows(ctx, actor, r, branchId);
  const salesMinor = sales.reduce((a, x) => a + (x.price_minor as number), 0);
  const lbf = branchFilter(actor, branchId, 'l.branch_id');
  const borrows = ctx.db.get<Row>(
    `SELECT COUNT(*) AS n FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.store_id = ? AND i.borrowed_at >= ? AND i.borrowed_at < ?${lbf.sql}`,
    ctx.storeId(),
    r.from,
    r.to,
    ...lbf.params,
  )!.n as number;
  return {
    loans: rows.length,
    borrows,
    rentMinor: rent,
    lateMinor: late,
    compensationMinor: comp,
    otherChargesMinor: other,
    discountMinor: discount,
    loanRevenueMinor: rent + late + comp + other - discount,
    cardFeeCount: fees.length,
    cardFeeMinor: feeMinor,
    salesCount: sales.length,
    salesMinor,
    totalMinor: rent + late + comp + other - discount + feeMinor + salesMinor,
    cashflow: pays.map((p) => ({ kind: p.kind as string, method: p.method as string, amountMinor: p.amount as number })),
  };
}

/** Doanh thu theo ngày (ngày trả đủ sách; phí thẻ và thanh lý theo ngày thu). */
export function revenueByDay(ctx: AppContext, actor: Actor, r: Range, branchId?: string) {
  const tz = ctx.tz();
  const map = new Map<string, { day: string; loans: number; rentMinor: number; chargesMinor: number; cardFeeMinor: number; salesMinor: number; totalMinor: number }>();
  const get = (day: string) => {
    let e = map.get(day);
    if (!e) map.set(day, (e = { day, loans: 0, rentMinor: 0, chargesMinor: 0, cardFeeMinor: 0, salesMinor: 0, totalMinor: 0 }));
    return e;
  };
  for (const x of recognized(ctx, actor, r, branchId)) {
    const e = get(businessDate(x.returned_at, tz));
    e.loans++;
    e.rentMinor += x.base_minor - x.discount_minor;
    e.chargesMinor += x.late + x.comp + x.other;
    e.totalMinor += x.base_minor - x.discount_minor + x.late + x.comp + x.other;
  }
  if (!actor.branchId && !branchId)
    for (const f of cardFeeRows(ctx, r)) {
      const e = get(businessDate(f.created_at, tz));
      e.cardFeeMinor += f.amount_minor;
      e.totalMinor += f.amount_minor;
    }
  for (const s of salesRows(ctx, actor, r, branchId)) {
    const e = get(businessDate(s.created_at, tz));
    e.salesMinor += s.price_minor;
    e.totalMinor += s.price_minor;
  }
  return [...map.values()].sort((a, b) => a.day.localeCompare(b.day)).map((e) => ({ ...e, day: `${e.day.slice(6, 8)}/${e.day.slice(4, 6)}/${e.day.slice(0, 4)}` }));
}

/** Sách phổ biến: lượt mượn (kể cả gia hạn) theo đầu sách trong kỳ, kèm số người đang chờ và số bản. */
export function popularTitles(ctx: AppContext, actor: Actor, r: Range, branchId?: string) {
  const bf = branchFilter(actor, branchId, 'l.branch_id');
  return ctx.db
    .all<Row>(
      `SELECT t.id, t.code, t.name, t.author, t.category, COUNT(*) AS borrows, COUNT(DISTINCT l.customer_id) AS readers, SUM(i.renew_count) AS renewals,
         SUM(i.base_minor) AS rent,
         (SELECT COUNT(*) FROM reservations v WHERE v.title_id = t.id AND v.status = 'waiting') AS waiting,
         (SELECT COUNT(*) FROM copies c WHERE c.title_id = t.id AND c.state NOT IN ('lost','retired','sold')) AS copies
       FROM loan_items i JOIN loans l ON l.id = i.loan_id JOIN titles t ON t.id = i.title_id
       WHERE l.store_id = ? AND i.borrowed_at >= ? AND i.borrowed_at < ?${bf.sql}
       GROUP BY t.id ORDER BY borrows DESC, t.name LIMIT 500`,
      ctx.storeId(),
      r.from,
      r.to,
      ...bf.params,
    )
    .map((x) => ({
      titleId: x.id as string,
      code: x.code as string,
      name: x.name as string,
      author: x.author as string | null,
      category: x.category as string | null,
      borrows: x.borrows as number,
      readers: x.readers as number,
      renewals: x.renewals as number,
      rentMinor: x.rent as number,
      waiting: x.waiting as number,
      copies: x.copies as number,
    }));
}

/** Lượt mượn theo thể loại trong kỳ. */
export function categoryReport(ctx: AppContext, actor: Actor, r: Range, branchId?: string) {
  const bf = branchFilter(actor, branchId, 'l.branch_id');
  return ctx.db
    .all<Row>(
      `SELECT COALESCE(NULLIF(t.category,''), '-') AS category, COUNT(*) AS borrows, COUNT(DISTINCT t.id) AS titles, COUNT(DISTINCT l.customer_id) AS readers
       FROM loan_items i JOIN loans l ON l.id = i.loan_id JOIN titles t ON t.id = i.title_id
       WHERE l.store_id = ? AND i.borrowed_at >= ? AND i.borrowed_at < ?${bf.sql} GROUP BY 1 ORDER BY borrows DESC`,
      ctx.storeId(),
      r.from,
      r.to,
      ...bf.params,
    )
    .map((x) => ({ category: x.category as string, borrows: x.borrows as number, titles: x.titles as number, readers: x.readers as number }));
}

/** Sách đang mượn (onlyOverdue: chỉ quá hạn). */
export function onLoanReport(ctx: AppContext, actor: Actor, onlyOverdue: boolean, branchId?: string) {
  const bf = branchFilter(actor, branchId, 'l.branch_id');
  const now = ctx.now();
  const grace = graceMs(ctx);
  return ctx.db
    .all<Row>(
      `SELECT i.id, i.borrowed_at, i.due_at, i.renew_count, l.id AS loan_id, l.code AS loan_code, c.name AS customer_name, c.code AS card_code, c.phone,
         cp.code AS copy_code, t.name AS title_name, b.name AS branch_name
       FROM loan_items i JOIN loans l ON l.id = i.loan_id JOIN customers c ON c.id = l.customer_id JOIN copies cp ON cp.id = i.copy_id JOIN titles t ON t.id = i.title_id
       JOIN branches b ON b.id = l.branch_id
       WHERE l.store_id = ? AND i.status = 'out'${onlyOverdue ? ' AND i.due_at < ?' : ''}${bf.sql} ORDER BY i.due_at LIMIT 5000`,
      ctx.storeId(),
      ...(onlyOverdue ? [now - grace] : []),
      ...bf.params,
    )
    .map((x) => ({
      itemId: x.id as string,
      loanId: x.loan_id as string,
      loanCode: x.loan_code as string,
      customerName: x.customer_name as string,
      cardCode: x.card_code as string,
      phone: x.phone as string | null,
      copyCode: x.copy_code as string,
      titleName: x.title_name as string,
      branchName: x.branch_name as string,
      borrowedAt: x.borrowed_at as number,
      dueAt: x.due_at as number,
      renewCount: x.renew_count as number,
      overdueDays: overdueDays(x.due_at + grace, now),
    }));
}

export function salesReport(ctx: AppContext, actor: Actor, r: Range, branchId?: string) {
  return salesRows(ctx, actor, r, branchId).map((x) => ({
    docNo: x.doc_no as string,
    at: x.created_at as number,
    code: x.code as string,
    titleName: x.title_name as string,
    buyer: x.buyer as string | null,
    method: x.method as string,
    priceMinor: x.price_minor as number,
    reason: x.reason as string,
    createdBy: x.by_name as string,
  }));
}

export function cardFeeReport(ctx: AppContext, r: Range) {
  return cardFeeRows(ctx, r).map((f) => ({
    docNo: f.doc_no as string,
    at: f.created_at as number,
    cardCode: f.card_code as string,
    customerName: f.customer_name as string,
    tierName: f.tier_name as string,
    kind: f.kind as string,
    method: f.method as string,
    amountMinor: f.amount_minor as number,
    expiresTo: f.expires_to as number,
    createdBy: f.by_name as string,
  }));
}

export function debtReport(ctx: AppContext) {
  return ctx.db
    .all<Row>('SELECT code, name, phone, debt_balance_minor FROM customers WHERE store_id = ? AND debt_balance_minor <> 0 ORDER BY debt_balance_minor DESC', ctx.storeId())
    .map((c) => ({ code: c.code as string, name: c.name as string, phone: c.phone as string | null, debtBalanceMinor: c.debt_balance_minor as number }));
}

export function dashboard(ctx: AppContext, actor: Actor, todayFrom: number, todayTo: number) {
  expireHolds(ctx);
  const now = ctx.now();
  const sid = ctx.storeId();
  const lbf = branchFilter(actor, undefined, 'l.branch_id');
  const cbf = branchFilter(actor, undefined, 'c.branch_id');
  const vbf = branchFilter(actor, undefined, 'v.branch_id');
  const grace = graceMs(ctx);
  const states = ctx.db.all<Row>(`SELECT c.state, COUNT(*) AS n FROM copies c WHERE c.store_id = ?${cbf.sql} GROUP BY c.state`, sid, ...cbf.params);
  const one = (sql: string, ...p: any[]) => (ctx.db.get<Row>(sql, ...p)!.n ?? 0) as number;
  const outItems = one(`SELECT COUNT(*) AS n FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.store_id = ? AND i.status = 'out'${lbf.sql}`, sid, ...lbf.params);
  const overdueItems = one(`SELECT COUNT(*) AS n FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.store_id = ? AND i.status = 'out' AND i.due_at < ?${lbf.sql}`, sid, now - grace, ...lbf.params);
  const dueToday = one(`SELECT COUNT(*) AS n FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.store_id = ? AND i.status = 'out' AND i.due_at >= ? AND i.due_at < ?${lbf.sql}`, sid, now, todayTo, ...lbf.params);
  const borrowedToday = one(`SELECT COUNT(*) AS n FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.store_id = ? AND i.borrowed_at >= ? AND i.borrowed_at < ?${lbf.sql}`, sid, todayFrom, todayTo, ...lbf.params);
  const returnedToday = one(`SELECT COUNT(*) AS n FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.store_id = ? AND i.returned_at >= ? AND i.returned_at < ?${lbf.sql}`, sid, todayFrom, todayTo, ...lbf.params);
  const toSettle = one(`SELECT COUNT(*) AS n FROM loans l WHERE l.store_id = ? AND l.status = 'returned'${lbf.sql}`, sid, ...lbf.params);
  const ready = ctx.db
    .all<Row>(
      `SELECT v.id, v.expires_at, t.name AS title_name, cu.name AS customer_name, cu.phone, cp.code AS copy_code FROM reservations v JOIN titles t ON t.id = v.title_id
       JOIN customers cu ON cu.id = v.customer_id LEFT JOIN copies cp ON cp.id = v.copy_id WHERE v.store_id = ? AND v.status = 'ready'${vbf.sql} ORDER BY v.expires_at LIMIT 50`,
      sid,
      ...vbf.params,
    )
    .map((v) => ({ id: v.id as string, titleName: v.title_name as string, customerName: v.customer_name as string, phone: v.phone as string | null, copyCode: v.copy_code as string | null, expiresAt: v.expires_at as number }));
  const waiting = one(`SELECT COUNT(*) AS n FROM reservations v WHERE v.store_id = ? AND v.status = 'waiting'${vbf.sql}`, sid, ...vbf.params);
  const expiringCards = one('SELECT COUNT(*) AS n FROM customers WHERE store_id = ? AND active = 1 AND card_expires_at >= ? AND card_expires_at < ?', sid, now, now + 30 * 86_400_000);
  const lockedCards = one('SELECT COUNT(*) AS n FROM customers WHERE store_id = ? AND locked = 1', sid);
  const openCounts = one(`SELECT COUNT(*) AS n FROM inventory_counts c WHERE c.store_id = ? AND c.status = 'open'${cbf.sql}`, sid, ...cbf.params);
  const overdue = onLoanReport(ctx, actor, true).slice(0, 20);
  const today = actor.permissions.has('reports.view') ? revenueSummary(ctx, actor, { from: todayFrom, to: todayTo }) : null;
  return {
    now,
    copyStates: Object.fromEntries(states.map((s) => [s.state, s.n])) as Record<string, number>,
    outItems,
    overdueItems,
    dueToday,
    borrowedToday,
    returnedToday,
    toSettle,
    ready,
    waiting,
    expiringCards,
    lockedCards,
    openCounts,
    overdue,
    today,
  };
}

/** Chuyển dữ liệu báo cáo thành bảng (tiêu đề + dòng) để xuất Excel/CSV. */
export interface Sheet {
  title: string;
  columns: { key: string; header: string; type?: 'money' | 'qty' | 'date' | 'datetime' | 'text' | 'number' }[];
  rows: Record<string, unknown>[];
}

export function fmtCell(ctx: AppContext, v: unknown, type?: string): string | number | null {
  if (v === null || v === undefined) return null;
  if (type === 'qty') return (v as number) / 1000;
  if (type === 'date') return formatDate(v as number, ctx.tz());
  if (type === 'datetime') return formatDateTime(v as number, ctx.tz());
  return v as any;
}
