// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm kê kho sách: mở phiên theo chi nhánh (tùy chọn theo dãy kệ) → quét mã từng bản → so với sổ → chốt (sửa vị trí, báo mất, tìm thấy).
import { compareInventory, normalizeCode, type InventoryCloseInput, type InventoryStartInput, type InventoryStatus } from '@library/shared';
import type { z } from 'zod';
import type { Row } from '../db/database.ts';
import { requireBranch, type Actor, type AppContext } from '../core/context.ts';
import { conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { copyEvent } from './common.ts';
import { assignQueue } from './reservations.ts';

/** Bản lẽ ra có mặt ở kho khi kiểm: trên kệ, giữ chờ bạn đọc, đang sửa (tại thư viện). */
const EXPECTED_STATES = ['available', 'on_hold', 'repair'];

function loadCount(ctx: AppContext, actor: Actor, id: string): Row {
  const r = ctx.db.get<Row>('SELECT k.*, b.name AS branch_name FROM inventory_counts k JOIN branches b ON b.id = k.branch_id WHERE k.id = ? AND k.store_id = ?', id, ctx.storeId());
  if (!r) throw notFound('Phiên kiểm kê');
  requireBranch(actor, r.branch_id);
  return r;
}

function expectedCopies(ctx: AppContext, k: Row): Row[] {
  return ctx.db.all<Row>(
    `SELECT c.id, c.code, c.shelf, c.state, t.name AS title_name FROM copies c JOIN titles t ON t.id = c.title_id
     WHERE c.branch_id = ? AND c.state IN ('available','on_hold','repair')${k.shelf_prefix ? ' AND UPPER(COALESCE(c.shelf,\'\')) LIKE ?' : ''} ORDER BY c.shelf, c.code`,
    k.branch_id,
    ...(k.shelf_prefix ? [`${String(k.shelf_prefix).toUpperCase()}%`] : []),
  );
}

export function listCounts(ctx: AppContext, actor: Actor) {
  return ctx.db
    .all<Row>(
      `SELECT k.*, b.name AS branch_name, u.full_name AS by_name, (SELECT COUNT(*) FROM inventory_scans s WHERE s.count_id = k.id) AS scanned
       FROM inventory_counts k JOIN branches b ON b.id = k.branch_id JOIN users u ON u.id = k.started_by
       WHERE k.store_id = ?${actor.branchId ? ' AND k.branch_id = ?' : ''} ORDER BY k.started_at DESC LIMIT 200`,
      ctx.storeId(),
      ...(actor.branchId ? [actor.branchId] : []),
    )
    .map((k) => ({
      id: k.id as string,
      code: k.code as string,
      status: k.status as InventoryStatus,
      branchName: k.branch_name as string,
      shelfPrefix: k.shelf_prefix as string | null,
      scanned: k.scanned as number,
      startedBy: k.by_name as string,
      startedAt: k.started_at as number,
      closedAt: k.closed_at as number | null,
      result: k.result_json ? (JSON.parse(k.result_json) as { found: number; misplaced: number; missing: number; unexpected: number }) : null,
    }));
}

/** BR-16: mỗi chi nhánh chỉ một phiên kiểm kê đang mở. */
export function startCount(ctx: AppContext, actor: Actor, input: z.infer<typeof InventoryStartInput>): string {
  return ctx.db.tx(() => {
    requireBranch(actor, input.branchId);
    if (ctx.db.get("SELECT 1 FROM inventory_counts WHERE branch_id = ? AND status = 'open'", input.branchId)) throw conflict('COUNT_OPEN', 'Chi nhánh đang có phiên kiểm kê chưa chốt');
    const id = uuidv7();
    ctx.db.run(
      "INSERT INTO inventory_counts(id, store_id, branch_id, code, status, shelf_prefix, note, started_by, started_at) VALUES (?,?,?,?,'open',?,?,?,?)",
      id,
      ctx.storeId(),
      input.branchId,
      ctx.nextDocNo('KK'),
      input.shelfPrefix?.trim().toUpperCase() || null,
      input.note ?? null,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'inventory.start', 'inventory', id, input);
    return id;
  });
}

export type ScanResult = 'ok' | 'misplaced' | 'duplicate' | 'on_loan' | 'other_branch' | 'gone' | 'out_of_scope';

/** BR-16: quét một bản. Quét trùng bỏ qua; báo ngay bản đang cho mượn / khác chi nhánh / đã mất / sai kệ. */
export function scan(ctx: AppContext, actor: Actor, id: string, code: string, shelf: string | null | undefined) {
  return ctx.db.tx(() => {
    const k = loadCount(ctx, actor, id);
    if (k.status !== 'open') throw conflict('COUNT_CLOSED', 'Phiên kiểm kê đã kết thúc');
    const c = ctx.db.get<Row>('SELECT c.*, t.name AS title_name FROM copies c JOIN titles t ON t.id = c.title_id WHERE c.store_id = ? AND c.code_normalized = ?', ctx.storeId(), normalizeCode(code));
    if (!c) throw notFound(`Bản sách mã ${code}`);
    const seenShelf = shelf?.trim().toUpperCase() || null;
    const copy = { id: c.id as string, code: c.code as string, titleName: c.title_name as string, shelf: c.shelf as string | null, state: c.state as string };
    if (ctx.db.get('SELECT 1 FROM inventory_scans WHERE count_id = ? AND copy_id = ?', id, c.id)) return { result: 'duplicate' as ScanResult, copy };
    ctx.db.run('INSERT INTO inventory_scans(id, count_id, copy_id, shelf_seen, scanned_by, scanned_at) VALUES (?,?,?,?,?,?)', uuidv7(), id, c.id, seenShelf, actor.userId, ctx.now());
    let result: ScanResult = 'ok';
    if (c.branch_id !== k.branch_id) result = 'other_branch';
    else if (c.state === 'on_loan') result = 'on_loan';
    else if (!EXPECTED_STATES.includes(c.state)) result = 'gone';
    else if (k.shelf_prefix && !String(c.shelf ?? '').toUpperCase().startsWith(k.shelf_prefix)) result = 'out_of_scope';
    else if (seenShelf && (c.shelf ?? '').toUpperCase() !== seenShelf) result = 'misplaced';
    return { result, copy };
  });
}

export function getCount(ctx: AppContext, actor: Actor, id: string) {
  const k = loadCount(ctx, actor, id);
  const expected = expectedCopies(ctx, k);
  const scans = ctx.db.all<Row>(
    `SELECT s.copy_id, s.shelf_seen, s.scanned_at, c.code, c.shelf, c.state, c.branch_id, t.name AS title_name FROM inventory_scans s
     JOIN copies c ON c.id = s.copy_id JOIN titles t ON t.id = c.title_id WHERE s.count_id = ? ORDER BY s.scanned_at DESC`,
    id,
  );
  const cmp = compareInventory(new Map(expected.map((c) => [c.id as string, c.shelf as string | null])), new Map(scans.map((s) => [s.copy_id as string, s.shelf_seen as string | null])));
  const byId = new Map<string, Row>([...expected.map((c) => [c.id as string, c] as const), ...scans.map((s) => [s.copy_id as string, { ...s, id: s.copy_id }] as const)]);
  const seen = new Map(scans.map((s) => [s.copy_id as string, s.shelf_seen as string | null]));
  const line = (cid: string) => {
    const c = byId.get(cid)!;
    return { copyId: cid, code: c.code as string, titleName: c.title_name as string, shelf: c.shelf as string | null, shelfSeen: seen.get(cid) ?? null, state: c.state as string };
  };
  return {
    id: k.id as string,
    code: k.code as string,
    status: k.status as InventoryStatus,
    branchId: k.branch_id as string,
    branchName: k.branch_name as string,
    shelfPrefix: k.shelf_prefix as string | null,
    note: k.note as string | null,
    startedAt: k.started_at as number,
    closedAt: k.closed_at as number | null,
    closeNote: k.close_note as string | null,
    expectedCount: expected.length,
    scannedCount: scans.length,
    found: cmp.found.length,
    misplaced: cmp.misplaced.map(line),
    missing: cmp.missing.map(line),
    unexpected: cmp.unexpected.map(line),
    recent: scans.slice(0, 30).map((s) => line(s.copy_id as string)),
  };
}

/**
 * BR-16: chốt kiểm kê. Tùy chọn: cập nhật kệ cho bản sai vị trí; đánh dấu "đã mất" bản thiếu (trừ bản đang giữ cho bạn đọc);
 * bản đã mất mà quét được thì đưa lại lên kệ. Bắt buộc lý do; lưu kết quả để xem lại.
 */
export function closeCount(ctx: AppContext, actor: Actor, id: string, input: z.infer<typeof InventoryCloseInput>) {
  ctx.db.tx(() => {
    const k = loadCount(ctx, actor, id);
    if (k.status !== 'open') throw conflict('COUNT_CLOSED', 'Phiên kiểm kê đã kết thúc');
    const res = getCount(ctx, actor, id);
    const now = ctx.now();
    let fixed = 0;
    let markedLost = 0;
    let recovered = 0;
    if (input.fixShelves) {
      for (const m of res.misplaced) {
        ctx.db.run('UPDATE copies SET shelf = ?, updated_at = ? WHERE id = ?', m.shelfSeen, now, m.copyId);
        copyEvent(ctx, actor, m.copyId, 'move', `Kiểm kê ${k.code}: kệ ${m.shelf ?? '-'} → ${m.shelfSeen}`);
        fixed++;
      }
    }
    if (input.markMissingLost) {
      for (const m of res.missing) {
        if (m.state === 'on_hold') continue;
        ctx.db.run("UPDATE copies SET state = 'lost', updated_at = ? WHERE id = ?", now, m.copyId);
        copyEvent(ctx, actor, m.copyId, 'lost', `Kiểm kê ${k.code}: không tìm thấy, ${input.reason}`);
        markedLost++;
      }
    }
    for (const u of res.unexpected) {
      const c = ctx.db.get<Row>('SELECT state, branch_id FROM copies WHERE id = ?', u.copyId)!;
      if (c.state === 'lost' && c.branch_id === k.branch_id) {
        ctx.db.run("UPDATE copies SET state = 'available', shelf = COALESCE(?, shelf), updated_at = ? WHERE id = ?", u.shelfSeen, now, u.copyId);
        copyEvent(ctx, actor, u.copyId, 'found', `Kiểm kê ${k.code}: tìm thấy bản đã báo mất`);
        assignQueue(ctx, actor, u.copyId);
        recovered++;
      }
    }
    const result = { found: res.found, misplaced: res.misplaced.length, missing: res.missing.length, unexpected: res.unexpected.length, fixed, markedLost, recovered };
    ctx.db.run("UPDATE inventory_counts SET status = 'closed', closed_at = ?, closed_by = ?, close_note = ?, result_json = ? WHERE id = ?", now, actor.userId, input.reason, JSON.stringify(result), id);
    ctx.audit(actor, 'inventory.close', 'inventory', id, { ...result, reason: input.reason });
  });
  return getCount(ctx, actor, id);
}

export function cancelCount(ctx: AppContext, actor: Actor, id: string, reason: string) {
  ctx.db.tx(() => {
    const k = loadCount(ctx, actor, id);
    if (k.status !== 'open') throw conflict('COUNT_CLOSED', 'Phiên kiểm kê đã kết thúc');
    ctx.db.run("UPDATE inventory_counts SET status = 'cancelled', closed_at = ?, closed_by = ?, close_note = ? WHERE id = ?", ctx.now(), actor.userId, reason, id);
    ctx.audit(actor, 'inventory.cancel', 'inventory', id, { reason });
  });
  return getCount(ctx, actor, id);
}
