// SPDX-License-Identifier: GPL-3.0-or-later
// Chi nhánh, đầu sách (ISBN, tác giả, thể loại, NXB, giá), bản sách (mã vạch, vị trí kệ), chuyển vị trí, thanh lý.
import {
  COPY_GONE_STATES,
  isValidIsbn,
  normalizeCode,
  normalizeIsbn,
  normalizeSearch,
  type BranchInput,
  type CopyBulkInput,
  type CopyInput,
  type CopyMoveInput,
  type CopySaleInput,
  type CopyState,
  type CopyStateInput,
  type TitleInput,
} from '@library/shared';
import type { z } from 'zod';
import type { Row } from '../db/database.ts';
import { requireBranch, type Actor, type AppContext } from '../core/context.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { copyEvent, idem, inList } from './common.ts';
import { assignQueue } from './reservations.ts';
import { requireOpenShift } from './shifts.ts';

// ---------------- Chi nhánh
export function listBranches(ctx: AppContext) {
  return ctx.db
    .all<Row>('SELECT * FROM branches WHERE store_id = ? ORDER BY code', ctx.storeId())
    .map((r) => ({ id: r.id as string, code: r.code as string, name: r.name as string, address: r.address as string | null, phone: r.phone as string | null, active: !!r.active }));
}

export function saveBranch(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof BranchInput>): string {
  return ctx.db.tx(() => {
    if (!id) {
      id = uuidv7();
      const code = `CN${String(ctx.db.get<Row>('SELECT COUNT(*) AS n FROM branches WHERE store_id = ?', ctx.storeId())!.n + 1).padStart(2, '0')}`;
      ctx.db.run('INSERT INTO branches(id, store_id, code, name, address, phone, active, created_at) VALUES (?,?,?,?,?,?,?,?)', id, ctx.storeId(), code, input.name, input.address ?? null, input.phone ?? null, input.active, ctx.now());
    } else {
      const r = ctx.db.run('UPDATE branches SET name = ?, address = ?, phone = ?, active = ? WHERE id = ? AND store_id = ?', input.name, input.address ?? null, input.phone ?? null, input.active, id, ctx.storeId());
      if (!r.changes) throw notFound('Chi nhánh');
    }
    ctx.audit(actor, 'branch.save', 'branch', id, input);
    return id;
  });
}

// ---------------- Đầu sách
function titleDto(r: Row) {
  return {
    id: r.id as string,
    code: r.code as string,
    isbn: r.isbn as string | null,
    name: r.name as string,
    author: r.author as string | null,
    category: r.category as string | null,
    publisher: r.publisher as string | null,
    publishYear: r.publish_year as number | null,
    language: r.language as string | null,
    description: r.description as string | null,
    priceMinor: r.price_minor as number,
    rentFeeMinor: r.rent_fee_minor as number,
    depositMinor: r.deposit_minor as number,
    active: !!r.active,
    copies: (r.copies ?? 0) as number,
    available: (r.available ?? 0) as number,
    onLoan: (r.on_loan ?? 0) as number,
    waiting: (r.waiting ?? 0) as number,
    loanCount: (r.loan_count ?? 0) as number,
  };
}
export type TitleDto = ReturnType<typeof titleDto>;

const TITLE_SELECT = (branchSql: string) => `SELECT t.*,
   (SELECT COUNT(*) FROM copies c WHERE c.title_id = t.id AND c.state NOT IN ('lost','retired','sold')${branchSql}) AS copies,
   (SELECT COUNT(*) FROM copies c WHERE c.title_id = t.id AND c.state = 'available'${branchSql}) AS available,
   (SELECT COUNT(*) FROM copies c WHERE c.title_id = t.id AND c.state = 'on_loan'${branchSql}) AS on_loan,
   (SELECT COUNT(*) FROM reservations v WHERE v.title_id = t.id AND v.status = 'waiting'${branchSql.replace(/c\./g, 'v.')}) AS waiting,
   (SELECT COUNT(*) FROM loan_items i WHERE i.title_id = t.id) AS loan_count
   FROM titles t`;

export function listTitles(ctx: AppContext, actor: Actor | null, f: { q?: string; category?: string; branchId?: string; active?: string; limit?: number; offset?: number } = {}) {
  const branch = actor?.branchId ?? f.branchId;
  const bsql = branch ? ' AND c.branch_id = ?' : '';
  const bparams = branch ? [branch, branch, branch, branch] : [];
  const where = ['t.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  if (f.q?.trim()) {
    const isbn = normalizeIsbn(f.q);
    where.push('(t.search_text LIKE ? OR t.code = ? OR (t.isbn IS NOT NULL AND t.isbn = ?))');
    params.push(`%${normalizeSearch(f.q)}%`, f.q.trim().toUpperCase(), isbn || '__none__');
  }
  if (f.category) {
    where.push('t.category = ?');
    params.push(f.category);
  }
  if (f.active === '1') where.push('t.active = 1');
  const total = ctx.db.get<Row>(`SELECT COUNT(*) AS n FROM titles t WHERE ${where.join(' AND ')}`, ...params)!.n as number;
  const rows = ctx.db.all<Row>(`${TITLE_SELECT(bsql)} WHERE ${where.join(' AND ')} ORDER BY t.active DESC, t.name LIMIT ? OFFSET ?`, ...bparams, ...params, Math.min(f.limit ?? 500, 5000), f.offset ?? 0);
  return { total, items: rows.map(titleDto) };
}

export function getTitle(ctx: AppContext, id: string): TitleDto {
  const r = ctx.db.get<Row>(`${TITLE_SELECT('')} WHERE t.id = ? AND t.store_id = ?`, id, ctx.storeId());
  if (!r) throw notFound('Đầu sách');
  return titleDto(r);
}

export function categories(ctx: AppContext): string[] {
  return ctx.db.all<Row>("SELECT DISTINCT category FROM titles WHERE store_id = ? AND category IS NOT NULL AND category <> '' ORDER BY category", ctx.storeId()).map((r) => r.category as string);
}

/** BR-01: ISBN chuẩn hóa, đúng chữ số kiểm tra, không trùng; mã đầu sách tự sinh. */
export function saveTitle(ctx: AppContext, actor: Actor, id: string | null, input: TitleInput): string {
  return ctx.db.tx(() => {
    let isbn: string | null = null;
    if (input.isbn?.trim()) {
      isbn = normalizeIsbn(input.isbn);
      if (!isValidIsbn(isbn)) throw badRequest(`ISBN ${input.isbn} không hợp lệ (sai chữ số kiểm tra)`);
      const dup = ctx.db.get<Row>('SELECT name FROM titles WHERE store_id = ? AND isbn = ? AND id <> ?', ctx.storeId(), isbn, id ?? '');
      if (dup) throw conflict('DUPLICATE_ISBN', `ISBN đã có ở đầu sách "${dup.name}"`);
    }
    const search = normalizeSearch(`${input.name} ${input.author ?? ''} ${input.publisher ?? ''} ${input.category ?? ''} ${isbn ?? ''}`);
    const now = ctx.now();
    const vals = [
      isbn,
      input.name,
      input.author ?? null,
      input.category ?? null,
      input.publisher ?? null,
      input.publishYear ?? null,
      input.language ?? null,
      input.description ?? null,
      input.priceMinor,
      input.rentFeeMinor,
      input.depositMinor,
      search,
      input.active,
      now,
    ];
    if (!id) {
      id = uuidv7();
      let code = input.code?.trim() ? normalizeCode(input.code) : `S${String(ctx.nextCounter('S')).padStart(5, '0')}`;
      while (ctx.db.get('SELECT 1 FROM titles WHERE store_id = ? AND code = ?', ctx.storeId(), code)) {
        if (input.code?.trim()) throw conflict('DUPLICATE_CODE', `Mã đầu sách ${code} đã tồn tại`);
        code = `S${String(ctx.nextCounter('S')).padStart(5, '0')}`;
      }
      ctx.db.run(
        `INSERT INTO titles(isbn, name, author, category, publisher, publish_year, language, description, price_minor, rent_fee_minor, deposit_minor, search_text, active, updated_at, id, store_id, code, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ...vals,
        id,
        ctx.storeId(),
        code,
        now,
      );
      ctx.audit(actor, 'title.create', 'title', id, { code, name: input.name, isbn });
    } else {
      const r = ctx.db.run(
        `UPDATE titles SET isbn = ?, name = ?, author = ?, category = ?, publisher = ?, publish_year = ?, language = ?, description = ?, price_minor = ?, rent_fee_minor = ?,
           deposit_minor = ?, search_text = ?, active = ?, updated_at = ? WHERE id = ? AND store_id = ?`,
        ...vals,
        id,
        ctx.storeId(),
      );
      if (!r.changes) throw notFound('Đầu sách');
      ctx.audit(actor, 'title.update', 'title', id, { name: input.name, isbn, priceMinor: input.priceMinor, rentFeeMinor: input.rentFeeMinor });
    }
    return id;
  });
}

// ---------------- Bản sách
function copyDto(r: Row) {
  return {
    id: r.id as string,
    code: r.code as string,
    titleId: r.title_id as string,
    titleCode: r.title_code as string,
    titleName: r.title_name as string,
    author: r.author as string | null,
    isbn: r.isbn as string | null,
    category: r.category as string | null,
    branchId: r.branch_id as string,
    branchName: r.branch_name as string,
    shelf: r.shelf as string | null,
    condition: r.condition as 'new' | 'good' | 'fair' | 'worn',
    state: r.state as CopyState,
    purchaseCostMinor: r.purchase_cost_minor as number | null,
    priceMinor: r.price_minor as number,
    loanCount: r.loan_count as number,
    note: r.note as string | null,
    holdFor: (r.hold_for ?? null) as string | null,
    createdAt: r.created_at as number,
  };
}
export type CopyDto = ReturnType<typeof copyDto>;

const COPY_SELECT = `SELECT c.*, t.code AS title_code, t.name AS title_name, t.author, t.isbn, t.category, t.price_minor, b.name AS branch_name,
   (SELECT cu.name FROM reservations v JOIN customers cu ON cu.id = v.customer_id WHERE v.copy_id = c.id AND v.status = 'ready') AS hold_for
   FROM copies c JOIN titles t ON t.id = c.title_id JOIN branches b ON b.id = c.branch_id`;

export function listCopies(ctx: AppContext, actor: Actor, f: { q?: string; branchId?: string; titleId?: string; state?: string; shelf?: string; limit?: number }) {
  const where = ['c.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  const branch = actor.branchId ?? f.branchId;
  if (branch) {
    where.push('c.branch_id = ?');
    params.push(branch);
  }
  if (f.titleId) {
    where.push('c.title_id = ?');
    params.push(f.titleId);
  }
  if (f.state) {
    const st = f.state.split(',').filter(Boolean);
    where.push(`c.state IN (${inList(st)})`);
    params.push(...st);
  }
  if (f.shelf?.trim()) {
    where.push('UPPER(c.shelf) LIKE ?');
    params.push(`${f.shelf.trim().toUpperCase()}%`);
  }
  if (f.q?.trim()) {
    where.push('(c.code_normalized LIKE ? OR t.search_text LIKE ? OR t.isbn = ?)');
    params.push(`%${normalizeCode(f.q)}%`, `%${normalizeSearch(f.q)}%`, normalizeIsbn(f.q) || '__none__');
  }
  return ctx.db.all<Row>(`${COPY_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.name, c.code LIMIT ?`, ...params, Math.min(f.limit ?? 2000, 10000)).map(copyDto);
}

export function getCopy(ctx: AppContext, actor: Actor | null, id: string) {
  const r = ctx.db.get<Row>(`${COPY_SELECT} WHERE c.id = ? AND c.store_id = ?`, id, ctx.storeId());
  if (!r) throw notFound('Bản sách');
  if (actor) requireBranch(actor, r.branch_id);
  return copyDto(r);
}

export function copyHistory(ctx: AppContext, actor: Actor, id: string) {
  getCopy(ctx, actor, id);
  return ctx.db
    .all<Row>('SELECT e.*, u.full_name AS by_name FROM copy_events e LEFT JOIN users u ON u.id = e.created_by WHERE e.copy_id = ? ORDER BY e.created_at DESC, e.id DESC LIMIT 200', id)
    .map((e) => ({ id: e.id as string, kind: e.kind as string, message: e.message as string, createdBy: e.by_name as string | null, createdAt: e.created_at as number }));
}

/** BR-02: tìm bản sách theo mã vạch quét (không phân biệt hoa thường, khoảng trắng). */
export function findCopyByCode(ctx: AppContext, actor: Actor, code: string) {
  const r = ctx.db.get<Row>(`${COPY_SELECT} WHERE c.store_id = ? AND c.code_normalized = ?`, ctx.storeId(), normalizeCode(code));
  if (!r) throw notFound(`Bản sách mã ${code}`);
  requireBranch(actor, r.branch_id);
  return copyDto(r);
}

function nextCopyCode(ctx: AppContext, titleCode: string): string {
  const prefix = `${titleCode}-`;
  const rows = ctx.db.all<Row>('SELECT code_normalized FROM copies WHERE store_id = ? AND code_normalized LIKE ?', ctx.storeId(), `${prefix}%`);
  let max = 0;
  for (const r of rows) {
    const n = Number(String(r.code_normalized).slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(2, '0')}`;
}

function loadTitleRow(ctx: AppContext, titleId: string): Row {
  const t = ctx.db.get<Row>('SELECT * FROM titles WHERE id = ? AND store_id = ?', titleId, ctx.storeId());
  if (!t) throw notFound('Đầu sách');
  return t;
}

function insertCopy(ctx: AppContext, actor: Actor, t: Row, branchId: string, code: string | null, shelf: string | null, condition: string, cost: number | null, note: string | null): string {
  const c = code?.trim() ? normalizeCode(code) : nextCopyCode(ctx, t.code);
  if (ctx.db.get('SELECT 1 FROM copies WHERE store_id = ? AND code_normalized = ?', ctx.storeId(), c)) throw conflict('DUPLICATE_CODE', `Mã bản sách ${c} đã tồn tại`);
  const id = uuidv7();
  const now = ctx.now();
  ctx.db.run(
    `INSERT INTO copies(id, store_id, branch_id, title_id, code, code_normalized, shelf, condition, state, purchase_cost_minor, loan_count, note, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,'available',?,0,?,?,?)`,
    id,
    ctx.storeId(),
    branchId,
    t.id,
    code?.trim() || c,
    c,
    shelf?.trim().toUpperCase() || null,
    condition,
    cost,
    note,
    now,
    now,
  );
  copyEvent(ctx, actor, id, 'create', `Nhập bản sách ${c}${shelf ? `, kệ ${shelf.toUpperCase()}` : ''}`);
  return id;
}

function requireActiveBranch(ctx: AppContext, actor: Actor, branchId: string): void {
  requireBranch(actor, branchId);
  const b = ctx.db.get<Row>('SELECT active FROM branches WHERE id = ? AND store_id = ?', branchId, ctx.storeId());
  if (!b) throw notFound('Chi nhánh');
}

export function saveCopy(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof CopyInput>): string {
  return ctx.db.tx(() => {
    const t = loadTitleRow(ctx, input.titleId);
    requireActiveBranch(ctx, actor, input.branchId);
    if (!id) {
      const nid = insertCopy(ctx, actor, t, input.branchId, input.code ?? null, input.shelf ?? null, input.condition, input.purchaseCostMinor ?? null, input.note ?? null);
      ctx.audit(actor, 'copy.create', 'copy', nid, { titleId: t.id });
      // Bản mới lên kệ: nếu đầu sách có người chờ thì giữ ngay cho người đầu hàng (BR-08).
      assignQueue(ctx, actor, nid);
      return nid;
    }
    const cur = getCopy(ctx, actor, id);
    if (cur.titleId !== input.titleId) throw badRequest('Không đổi được đầu sách của bản sách đã nhập');
    if (cur.branchId !== input.branchId) throw badRequest('Đổi chi nhánh: dùng chức năng Chuyển vị trí');
    const code = input.code?.trim() ? normalizeCode(input.code) : cur.code;
    if (ctx.db.get('SELECT 1 FROM copies WHERE store_id = ? AND code_normalized = ? AND id <> ?', ctx.storeId(), normalizeCode(code), id)) throw conflict('DUPLICATE_CODE', `Mã bản sách ${code} đã tồn tại`);
    const shelf = input.shelf?.trim().toUpperCase() || null;
    ctx.db.run(
      'UPDATE copies SET code = ?, code_normalized = ?, shelf = ?, condition = ?, purchase_cost_minor = ?, note = ?, updated_at = ? WHERE id = ?',
      input.code?.trim() || cur.code,
      normalizeCode(code),
      shelf,
      input.condition,
      input.purchaseCostMinor ?? null,
      input.note ?? null,
      ctx.now(),
      id,
    );
    if ((cur.shelf ?? null) !== shelf) copyEvent(ctx, actor, id, 'move', `Đổi kệ ${cur.shelf ?? '-'} → ${shelf ?? '-'}`);
    ctx.audit(actor, 'copy.update', 'copy', id, { code, shelf, condition: input.condition });
    return id;
  });
}

/** BR-02: thêm nhanh nhiều bản cùng đầu sách, mã tự sinh nối tiếp. */
export function bulkCreateCopies(ctx: AppContext, actor: Actor, input: z.infer<typeof CopyBulkInput>): string[] {
  return ctx.db.tx(() => {
    const t = loadTitleRow(ctx, input.titleId);
    requireActiveBranch(ctx, actor, input.branchId);
    const ids: string[] = [];
    for (let k = 0; k < input.quantity; k++) ids.push(insertCopy(ctx, actor, t, input.branchId, null, input.shelf ?? null, input.condition, input.purchaseCostMinor ?? null, null));
    for (const id of ids) assignQueue(ctx, actor, id);
    ctx.audit(actor, 'copy.bulk_create', 'title', t.id, { count: ids.length, branchId: input.branchId });
    return ids;
  });
}

/**
 * BR-17: đổi trạng thái bản sách bằng tay (có lý do): đưa đi sửa, sửa xong lên kệ, ngừng lưu hành, tìm thấy bản đã mất.
 * Bản đang cho mượn / đang giữ cho bạn đọc thì không đổi ở đây.
 */
export function setCopyState(ctx: AppContext, actor: Actor, id: string, input: z.infer<typeof CopyStateInput>): void {
  ctx.db.tx(() => {
    const c = getCopy(ctx, actor, id);
    if (c.state === 'on_loan') throw conflict('COPY_ON_LOAN', `Bản ${c.code} đang cho mượn, hãy trả sách trước`);
    if (c.state === 'on_hold') throw conflict('COPY_ON_HOLD', `Bản ${c.code} đang giữ cho bạn đọc đặt trước, hãy hủy đặt giữ trước`);
    if (c.state === 'sold') throw conflict('COPY_SOLD', `Bản ${c.code} đã thanh lý`);
    if (c.state === input.state) return;
    ctx.db.run('UPDATE copies SET state = ?, updated_at = ? WHERE id = ?', input.state, ctx.now(), id);
    copyEvent(ctx, actor, id, 'state', `${c.state} → ${input.state}: ${input.reason}`);
    ctx.audit(actor, 'copy.state', 'copy', id, { from: c.state, to: input.state, reason: input.reason });
    if (input.state === 'available') assignQueue(ctx, actor, id);
  });
}

/** BR-17: chuyển vị trí kệ (mọi trạng thái) và / hoặc chi nhánh (chỉ bản đang trên kệ), ghi lịch sử. */
export function moveCopies(ctx: AppContext, actor: Actor, input: z.infer<typeof CopyMoveInput>) {
  return ctx.db.tx(() => {
    if (!input.shelf?.trim() && !input.branchId) throw badRequest('Chọn kệ mới hoặc chi nhánh mới');
    if (input.branchId) requireActiveBranch(ctx, actor, input.branchId);
    const shelf = input.shelf?.trim().toUpperCase() || null;
    let moved = 0;
    for (const id of new Set(input.copyIds)) {
      const c = getCopy(ctx, actor, id);
      if (COPY_GONE_STATES.includes(c.state)) throw conflict('COPY_GONE', `Bản ${c.code} không còn lưu hành`);
      const toBranch = input.branchId && input.branchId !== c.branchId ? input.branchId : null;
      if (toBranch && c.state !== 'available') throw conflict('COPY_BUSY', `Bản ${c.code} không ở trên kệ, chưa chuyển chi nhánh được`);
      ctx.db.run('UPDATE copies SET shelf = COALESCE(?, shelf), branch_id = COALESCE(?, branch_id), updated_at = ? WHERE id = ?', shelf, toBranch, ctx.now(), id);
      const parts = [shelf ? `kệ ${c.shelf ?? '-'} → ${shelf}` : null, toBranch ? `chi nhánh ${c.branchName} → ${listBranches(ctx).find((b) => b.id === toBranch)?.name ?? ''}` : null].filter(Boolean);
      copyEvent(ctx, actor, id, 'move', `Chuyển ${parts.join(', ')}: ${input.reason}`);
      if (toBranch) assignQueue(ctx, actor, id);
      moved++;
    }
    ctx.audit(actor, 'copy.move', 'copy', null, { copyIds: input.copyIds, shelf, branchId: input.branchId ?? null, reason: input.reason });
    return { moved };
  });
}

/** BR-18: thanh lý bản sách (không đang cho mượn / giữ); tiền vào ca. */
export function sellCopy(ctx: AppContext, actor: Actor, id: string, input: z.infer<typeof CopySaleInput>) {
  return idem(ctx, 'copy.sell', input.idempotencyKey, () => {
    const c = getCopy(ctx, actor, id);
    if (c.state === 'on_loan') throw conflict('COPY_ON_LOAN', `Bản ${c.code} đang cho mượn`);
    if (c.state === 'on_hold') throw conflict('COPY_ON_HOLD', `Bản ${c.code} đang giữ cho bạn đọc đặt trước`);
    if (c.state === 'sold') throw conflict('COPY_SOLD', `Bản ${c.code} đã thanh lý`);
    const shift = requireOpenShift(ctx);
    const saleId = uuidv7();
    const docNo = ctx.nextDocNo('TL');
    ctx.db.run(
      'INSERT INTO copy_sales(id, store_id, copy_id, doc_no, shift_id, method, price_minor, buyer, reason, created_by, created_at, idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      saleId,
      ctx.storeId(),
      id,
      docNo,
      shift.id,
      input.method,
      input.priceMinor,
      input.buyer ?? null,
      input.reason,
      actor.userId,
      ctx.now(),
      input.idempotencyKey,
    );
    ctx.db.run("UPDATE copies SET state = 'sold', updated_at = ? WHERE id = ?", ctx.now(), id);
    copyEvent(ctx, actor, id, 'sell', `Thanh lý ${docNo}: ${input.reason}`);
    ctx.touchTxnTime(ctx.now());
    ctx.audit(actor, 'copy.sell', 'copy', id, { docNo, priceMinor: input.priceMinor, method: input.method, reason: input.reason });
    return { saleId, docNo };
  });
}

/** Đối chiếu trạng thái bản sách với dòng mượn đang mở (kiểm tra toàn vẹn định kỳ). */
export function reconcileCopies(ctx: AppContext): { copyId: string; code: string; state: string; out: number }[] {
  return ctx.db.all<{ copyId: string; code: string; state: string; out: number }>(
    `SELECT c.id AS copyId, c.code, c.state,
            (SELECT COUNT(*) FROM loan_items i WHERE i.copy_id = c.id AND i.status = 'out') AS out
       FROM copies c
      WHERE (c.state = 'on_loan') <> ((SELECT COUNT(*) FROM loan_items i WHERE i.copy_id = c.id AND i.status = 'out') > 0)`,
  );
}
