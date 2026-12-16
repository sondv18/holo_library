// SPDX-License-Identifier: GPL-3.0-or-later
// Bạn đọc, hạng thẻ, cấp / gia hạn thẻ (phí thường niên), khóa thẻ, sổ công nợ.
import {
  cardBlocks,
  cardStatus,
  nextCardExpiry,
  normalizePhone,
  normalizeSearch,
  overdueDays,
  type CardBlock,
  type CardFeeKind,
  type CardIssueInput,
  type ReaderInput,
  type TierInput,
} from '@library/shared';
import type { z } from 'zod';
import type { Row } from '../db/database.ts';
import type { Actor, AppContext } from '../core/context.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { idem } from './common.ts';
import { requireOpenShift } from './shifts.ts';

// ---------------- Hạng thẻ
function tierDto(r: Row) {
  return {
    id: r.id as string,
    code: r.code as string,
    name: r.name as string,
    annualFeeMinor: r.annual_fee_minor as number,
    cardMonths: r.card_months as number,
    maxLoans: r.max_loans as number,
    loanDays: r.loan_days as number,
    maxRenewals: r.max_renewals as number,
    depositRequired: !!r.deposit_required,
    rentDiscountBp: r.rent_discount_bp as number,
    lateDayFeeMinor: r.late_day_fee_minor as number,
    active: !!r.active,
    readers: (r.readers ?? 0) as number,
  };
}
export type TierDto = ReturnType<typeof tierDto>;

export function listTiers(ctx: AppContext): TierDto[] {
  return ctx.db
    .all<Row>('SELECT t.*, (SELECT COUNT(*) FROM customers c WHERE c.tier_id = t.id) AS readers FROM card_tiers t WHERE t.store_id = ? ORDER BY t.active DESC, t.annual_fee_minor, t.name', ctx.storeId())
    .map(tierDto);
}

export function getTier(ctx: AppContext, id: string): TierDto {
  const r = ctx.db.get<Row>('SELECT * FROM card_tiers WHERE id = ? AND store_id = ?', id, ctx.storeId());
  if (!r) throw notFound('Hạng thẻ');
  return tierDto(r);
}

export function saveTier(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof TierInput>): string {
  return ctx.db.tx(() => {
    const vals = [input.name, input.annualFeeMinor, input.cardMonths, input.maxLoans, input.loanDays, input.maxRenewals, input.depositRequired, input.rentDiscountBp, input.lateDayFeeMinor, input.active, ctx.now()];
    if (!id) {
      id = uuidv7();
      const code = `H${String(ctx.nextCounter('HT')).padStart(2, '0')}`;
      ctx.db.run(
        `INSERT INTO card_tiers(name, annual_fee_minor, card_months, max_loans, loan_days, max_renewals, deposit_required, rent_discount_bp, late_day_fee_minor, active, updated_at, id, store_id, code, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ...vals,
        id,
        ctx.storeId(),
        code,
        ctx.now(),
      );
    } else {
      const r = ctx.db.run(
        `UPDATE card_tiers SET name = ?, annual_fee_minor = ?, card_months = ?, max_loans = ?, loan_days = ?, max_renewals = ?, deposit_required = ?, rent_discount_bp = ?,
           late_day_fee_minor = ?, active = ?, updated_at = ? WHERE id = ? AND store_id = ?`,
        ...vals,
        id,
        ctx.storeId(),
      );
      if (!r.changes) throw notFound('Hạng thẻ');
    }
    ctx.audit(actor, 'tier.save', 'tier', id, input);
    return id;
  });
}

// ---------------- Bạn đọc
/** Tiền còn phải thu của một phiếu mượn (alias l). */
export const LOAN_BALANCE_SQL = `(l.base_minor - l.discount_minor
   + (SELECT COALESCE(SUM(amount_minor),0) FROM loan_charges WHERE loan_id = l.id AND voided_at IS NULL)
   - (SELECT COALESCE(SUM(CASE kind WHEN 'payment' THEN amount_minor WHEN 'deposit_apply' THEN amount_minor WHEN 'to_debt' THEN amount_minor WHEN 'refund' THEN -amount_minor ELSE 0 END),0) FROM loan_payments WHERE loan_id = l.id))`;

const READER_SELECT = `SELECT c.*, t.name AS tier_name,
   (SELECT COUNT(*) FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.customer_id = c.id AND i.status = 'out') AS on_loan,
   (SELECT MIN(i.due_at) FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.customer_id = c.id AND i.status = 'out') AS min_due,
   (SELECT COALESCE(SUM(MAX(0, ${LOAN_BALANCE_SQL})),0) FROM loans l WHERE l.customer_id = c.id AND l.status = 'returned') AS unsettled,
   (SELECT COUNT(*) FROM reservations v WHERE v.customer_id = c.id AND v.status IN ('waiting','ready')) AS reservations
   FROM customers c LEFT JOIN card_tiers t ON t.id = c.tier_id`;

function readerDto(ctx: AppContext, r: Row) {
  const now = ctx.now();
  const maxOverdueDays = r.min_due ? overdueDays(r.min_due + graceMs(ctx), now) : 0;
  const debtMinor = (r.debt_balance_minor as number) + ((r.unsettled ?? 0) as number);
  const blocks = cardBlocks(
    { tierId: r.tier_id, cardExpiresAt: r.card_expires_at, locked: !!r.locked, lockReason: r.lock_reason, maxOverdueDays, debtMinor },
    lockPolicy(ctx),
    now,
  );
  return {
    id: r.id as string,
    code: r.code as string,
    name: r.name as string,
    phone: r.phone as string | null,
    email: r.email as string | null,
    idNo: r.id_no as string | null,
    birthYear: r.birth_year as number | null,
    address: r.address as string | null,
    organization: r.organization as string | null,
    note: r.note as string | null,
    tierId: r.tier_id as string | null,
    tierName: r.tier_name as string | null,
    cardIssuedAt: r.card_issued_at as number | null,
    cardExpiresAt: r.card_expires_at as number | null,
    locked: !!r.locked,
    lockReason: r.lock_reason as string | null,
    lockedAt: r.locked_at as number | null,
    debtBalanceMinor: r.debt_balance_minor as number,
    unsettledMinor: (r.unsettled ?? 0) as number,
    onLoan: (r.on_loan ?? 0) as number,
    reservations: (r.reservations ?? 0) as number,
    maxOverdueDays,
    blocks,
    cardStatus: cardStatus(blocks),
    active: !!r.active,
    createdAt: r.created_at as number,
  };
}
export type ReaderDto = ReturnType<typeof readerDto>;

export function graceMs(ctx: AppContext): number {
  return ctx.getSetting<number>('graceMinutes', 0) * 60_000;
}
export function lockPolicy(ctx: AppContext) {
  return { lockOverdueDays: ctx.getSetting<number>('lockOverdueDays', 0), lockDebtMinor: ctx.getSetting<number>('lockDebtMinor', 0) };
}

export function searchReaders(ctx: AppContext, q: string, opts: { onlyDebt?: boolean; status?: string; tierId?: string; expiringDays?: number; limit?: number; offset?: number } = {}) {
  const where = ['c.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  if (q.trim()) {
    const phone = q.replace(/\D/g, '');
    where.push('(c.search_text LIKE ? OR c.phone_normalized LIKE ? OR c.code = ? OR c.id_no = ?)');
    params.push(`%${normalizeSearch(q)}%`, phone.length >= 3 ? `%${phone}%` : '__none__', q.trim().toUpperCase(), q.trim());
  }
  if (opts.onlyDebt) where.push('c.debt_balance_minor <> 0');
  if (opts.tierId) {
    where.push('c.tier_id = ?');
    params.push(opts.tierId);
  }
  if (opts.expiringDays !== undefined) {
    where.push('c.card_expires_at >= ? AND c.card_expires_at < ?');
    params.push(ctx.now(), ctx.now() + opts.expiringDays * 86_400_000);
  }
  let items = ctx.db.all<Row>(`${READER_SELECT} WHERE ${where.join(' AND ')} ORDER BY c.active DESC, c.name LIMIT 5000`, ...params).map((r) => readerDto(ctx, r));
  if (opts.status) items = items.filter((x) => x.cardStatus === opts.status);
  const total = items.length;
  const off = opts.offset ?? 0;
  return { items: items.slice(off, off + Math.min(opts.limit ?? 50, 500)), total };
}

export function getReader(ctx: AppContext, id: string): ReaderDto {
  const r = ctx.db.get<Row>(`${READER_SELECT} WHERE c.id = ? AND c.store_id = ?`, id, ctx.storeId());
  if (!r) throw notFound('Bạn đọc');
  return readerDto(ctx, r);
}

/** Tìm bạn đọc theo mã thẻ quét / số điện thoại chính xác. */
export function findReaderByCard(ctx: AppContext, code: string): ReaderDto {
  const phone = normalizePhone(code);
  const r = ctx.db.get<Row>(`${READER_SELECT} WHERE c.store_id = ? AND (c.code = ? OR (? IS NOT NULL AND c.phone_normalized = ?))`, ctx.storeId(), code.trim().toUpperCase(), phone, phone);
  if (!r) throw notFound(`Thẻ bạn đọc ${code}`);
  return readerDto(ctx, r);
}

export function saveReader(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof ReaderInput>): string {
  const phoneNorm = normalizePhone(input.phone);
  if (input.phone && !phoneNorm) throw badRequest('Số điện thoại không hợp lệ');
  const now = ctx.now();
  return ctx.db.tx(() => {
    if (input.idNo) {
      const dupId = ctx.db.get<Row>('SELECT name FROM customers WHERE store_id = ? AND id_no = ? AND id <> ?', ctx.storeId(), input.idNo, id ?? '');
      if (dupId) throw conflict('DUPLICATE_ID_NO', `Số giấy tờ đã dùng cho bạn đọc "${dupId.name}"`);
    }
    if (phoneNorm) {
      const dup = ctx.db.get<Row>('SELECT name FROM customers WHERE store_id = ? AND phone_normalized = ? AND id <> ?', ctx.storeId(), phoneNorm, id ?? '');
      if (dup) throw conflict('DUPLICATE_PHONE', `Số điện thoại đã dùng cho bạn đọc "${dup.name}"`);
    }
    const search = normalizeSearch(`${input.name} ${phoneNorm ?? ''} ${input.idNo ?? ''} ${input.organization ?? ''}`);
    const vals = [input.name, search, input.phone ?? null, phoneNorm, input.email ?? null, input.idNo ?? null, input.birthYear ?? null, input.address ?? null, input.organization ?? null, input.note ?? null, input.active, now];
    if (!id) {
      id = uuidv7();
      const code = `BD${String(ctx.nextCounter('BD')).padStart(5, '0')}`;
      ctx.db.run(
        `INSERT INTO customers(name, search_text, phone, phone_normalized, email, id_no, birth_year, address, organization, note, active, updated_at, id, store_id, code, debt_balance_minor, locked, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,0,?)`,
        ...vals,
        id,
        ctx.storeId(),
        code,
        now,
      );
      if (input.openingDebtMinor && input.openingDebtMinor > 0) addLedger(ctx, actor, id, 'opening', 'customer', id, input.openingDebtMinor, null, 'Nợ đầu kỳ');
      ctx.audit(actor, 'reader.create', 'customer', id, { name: input.name, code });
    } else {
      const r = ctx.db.run(
        `UPDATE customers SET name = ?, search_text = ?, phone = ?, phone_normalized = ?, email = ?, id_no = ?, birth_year = ?, address = ?, organization = ?, note = ?, active = ?, updated_at = ?
         WHERE id = ? AND store_id = ?`,
        ...vals,
        id,
        ctx.storeId(),
      );
      if (!r.changes) throw notFound('Bạn đọc');
      ctx.audit(actor, 'reader.update', 'customer', id, { name: input.name });
    }
    ctx.outbox('customer', id, 'reader.saved', { customerId: id });
    return id;
  });
}

/**
 * BR-03: cấp thẻ (chưa có hạng), gia hạn (cùng hạng: hạn mới tính tiếp từ hạn cũ nếu còn) hoặc đổi hạng (tính lại từ hôm nay).
 * Thu phí thường niên của hạng vào ca đang mở.
 */
export function issueCard(ctx: AppContext, actor: Actor, readerId: string, input: z.infer<typeof CardIssueInput>) {
  return idem(ctx, 'card.issue', input.idempotencyKey, () => {
    const c = getReader(ctx, readerId);
    if (!c.active) throw conflict('READER_INACTIVE', 'Bạn đọc đã ngừng hoạt động');
    const tier = getTier(ctx, input.tierId);
    if (!tier.active) throw conflict('TIER_INACTIVE', `Hạng thẻ ${tier.name} đã ngừng`);
    const kind: CardFeeKind = !c.tierId ? 'issue' : c.tierId === tier.id ? 'renew' : 'change';
    const now = ctx.now();
    const expiresAt = nextCardExpiry(kind === 'renew' ? c.cardExpiresAt : null, now, tier.cardMonths, ctx.tz());
    let shiftId: string | null = null;
    if (tier.annualFeeMinor > 0) {
      if (!actor.permissions.has('payments.collect')) throw conflict('FORBIDDEN', 'Bạn không có quyền thu tiền');
      shiftId = requireOpenShift(ctx).id;
    }
    const id = uuidv7();
    const docNo = ctx.nextDocNo('PT');
    ctx.db.run(
      `INSERT INTO card_fees(id, store_id, customer_id, tier_id, doc_no, shift_id, kind, method, amount_minor, expires_from, expires_to, created_by, created_at, idempotency_key)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      ctx.storeId(),
      readerId,
      tier.id,
      docNo,
      shiftId,
      kind,
      input.method,
      tier.annualFeeMinor,
      c.cardExpiresAt,
      expiresAt,
      actor.userId,
      now,
      input.idempotencyKey,
    );
    ctx.db.run(
      'UPDATE customers SET tier_id = ?, card_issued_at = COALESCE(card_issued_at, ?), card_expires_at = ?, updated_at = ? WHERE id = ?',
      tier.id,
      now,
      expiresAt,
      now,
      readerId,
    );
    ctx.touchTxnTime(now);
    ctx.audit(actor, `card.${kind}`, 'customer', readerId, { tierId: tier.id, feeMinor: tier.annualFeeMinor, method: input.method, expiresAt, docNo });
    return { feeId: id, docNo, kind, expiresAt, feeMinor: tier.annualFeeMinor };
  });
}

export function cardFees(ctx: AppContext, readerId: string) {
  return ctx.db
    .all<Row>('SELECT f.*, t.name AS tier_name, u.full_name AS by_name FROM card_fees f JOIN card_tiers t ON t.id = f.tier_id JOIN users u ON u.id = f.created_by WHERE f.customer_id = ? ORDER BY f.created_at DESC', readerId)
    .map((f) => ({
      id: f.id as string,
      docNo: f.doc_no as string,
      kind: f.kind as CardFeeKind,
      tierName: f.tier_name as string,
      method: f.method as string,
      amountMinor: f.amount_minor as number,
      expiresTo: f.expires_to as number,
      createdBy: f.by_name as string,
      createdAt: f.created_at as number,
    }));
}

/** BR-04: khóa / mở khóa thẻ bằng tay, bắt buộc lý do, lưu người và thời điểm. */
export function setReaderLock(ctx: AppContext, actor: Actor, readerId: string, locked: boolean, reason: string): ReaderDto {
  ctx.db.tx(() => {
    const c = getReader(ctx, readerId);
    if (c.locked === locked) return;
    ctx.db.run(
      'UPDATE customers SET locked = ?, lock_reason = ?, locked_at = ?, locked_by = ?, updated_at = ? WHERE id = ?',
      locked ? 1 : 0,
      locked ? reason : null,
      locked ? ctx.now() : null,
      locked ? actor.userId : null,
      ctx.now(),
      readerId,
    );
    ctx.audit(actor, locked ? 'card.lock' : 'card.unlock', 'customer', readerId, { reason });
  });
  return getReader(ctx, readerId);
}

export function readerBlocks(ctx: AppContext, readerId: string): CardBlock[] {
  return getReader(ctx, readerId).blocks;
}

// ---------------- Sổ công nợ
/** Ghi sổ nợ + cập nhật số dư trong cùng transaction. amount > 0 tăng nợ, < 0 giảm nợ. */
export function addLedger(
  ctx: AppContext,
  actor: Actor,
  customerId: string,
  type: 'opening' | 'loan_debt' | 'debt_payment' | 'adjust',
  sourceType: string,
  sourceId: string,
  amountMinor: number,
  shiftId: string | null,
  note: string | null,
): number {
  if (!ctx.db.inTransaction) throw new Error('addLedger phải chạy trong transaction');
  ctx.db.run(
    'INSERT INTO customer_ledger_entries(id, store_id, customer_id, entry_type, source_type, source_id, amount_minor, shift_id, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    ctx.storeId(),
    customerId,
    type,
    sourceType,
    sourceId,
    amountMinor,
    shiftId,
    note,
    actor.userId,
    ctx.now(),
  );
  ctx.db.run('UPDATE customers SET debt_balance_minor = debt_balance_minor + ?, updated_at = ? WHERE id = ?', amountMinor, ctx.now(), customerId);
  return ctx.db.get<Row>('SELECT debt_balance_minor FROM customers WHERE id = ?', customerId)!.debt_balance_minor as number;
}

export function readerLedger(ctx: AppContext, customerId: string) {
  getReader(ctx, customerId);
  const rows = ctx.db.all<Row>(
    `SELECT e.*, u.full_name AS created_by_name,
       CASE e.source_type WHEN 'loan' THEN (SELECT code FROM loans WHERE id = e.source_id)
                          WHEN 'debt_payment' THEN (SELECT doc_no FROM debt_payments WHERE id = e.source_id) END AS doc_no
     FROM customer_ledger_entries e JOIN users u ON u.id = e.created_by WHERE e.customer_id = ? ORDER BY e.created_at, e.id`,
    customerId,
  );
  let bal = 0;
  return rows.map((r) => {
    bal += r.amount_minor;
    return {
      id: r.id as string,
      type: r.entry_type as string,
      sourceType: r.source_type as string,
      sourceId: r.source_id as string,
      docNo: r.doc_no as string | null,
      amountMinor: r.amount_minor as number,
      balanceMinor: bal,
      note: r.note as string | null,
      createdBy: r.created_by_name as string,
      createdAt: r.created_at as number,
    };
  });
}

export function collectDebt(
  ctx: AppContext,
  actor: Actor,
  customerId: string,
  input: { amountMinor: number; method: 'cash' | 'bank_transfer'; note?: string | null },
  idempotencyKey: string,
): { id: string; docNo: string; balanceMinor: number } {
  return idem(ctx, 'debt_payment', idempotencyKey, () => {
    const shift = requireOpenShift(ctx);
    const c = getReader(ctx, customerId);
    if (input.amountMinor > c.debtBalanceMinor) throw badRequest(`Số tiền thu lớn hơn số nợ hiện tại (${c.debtBalanceMinor})`);
    const id = uuidv7();
    const docNo = ctx.nextDocNo('TN');
    ctx.db.run(
      'INSERT INTO debt_payments(id, store_id, customer_id, doc_no, shift_id, method, amount_minor, note, paid_at, created_by, idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id,
      ctx.storeId(),
      customerId,
      docNo,
      shift.id,
      input.method,
      input.amountMinor,
      input.note ?? null,
      ctx.now(),
      actor.userId,
      idempotencyKey,
    );
    const balance = addLedger(ctx, actor, customerId, 'debt_payment', 'debt_payment', id, -input.amountMinor, shift.id, input.note ?? null);
    ctx.audit(actor, 'debt.collect', 'customer', customerId, { amount: input.amountMinor, method: input.method, docNo });
    ctx.touchTxnTime(ctx.now());
    return { id, docNo, balanceMinor: balance };
  });
}

export function getDebtPayment(ctx: AppContext, id: string) {
  const r = ctx.db.get<Row>(
    `SELECT d.*, c.name AS customer_name, c.code AS customer_code, c.debt_balance_minor, u.full_name AS cashier_name FROM debt_payments d
     JOIN customers c ON c.id = d.customer_id JOIN users u ON u.id = d.created_by WHERE d.id = ? AND d.store_id = ?`,
    id,
    ctx.storeId(),
  );
  if (!r) throw notFound('Phiếu thu');
  return {
    id: r.id as string,
    docNo: r.doc_no as string,
    customerName: r.customer_name as string,
    customerCode: r.customer_code as string,
    amountMinor: r.amount_minor as number,
    method: r.method as string,
    note: r.note as string | null,
    paidAt: r.paid_at as number,
    cashierName: r.cashier_name as string,
    balanceAfterMinor: r.debt_balance_minor as number,
  };
}
