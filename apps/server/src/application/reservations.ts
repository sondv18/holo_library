// SPDX-License-Identifier: GPL-3.0-or-later
// Đặt giữ sách đang được mượn: hàng chờ theo đầu sách + chi nhánh, giữ bản trả về cho người đầu hàng, hết hạn lấy thì chuyển người kế.
import { endOfBusinessDay, DAY_MS, type ReservationInput, type ReservationStatus } from '@library/shared';
import type { z } from 'zod';
import type { Row } from '../db/database.ts';
import { permOrApproval, requireBranch, type Actor, type AppContext } from '../core/context.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { copyEvent, idem, inList } from './common.ts';
import { getReader, getTier } from './readers.ts';

/**
 * BR-08: bản sách vừa lên kệ (trả, nhập mới, sửa xong, chuyển chi nhánh, hết hạn giữ) — nếu đầu sách có người chờ ở chi nhánh
 * thì giữ cho người đặt sớm nhất: bản "giữ chờ bạn đọc", đặt giữ "sách đã về", hạn lấy = cuối ngày + số ngày giữ (Cài đặt).
 */
export function assignQueue(ctx: AppContext, actor: Actor | null, copyId: string): string | null {
  const c = ctx.db.get<Row>('SELECT id, code, title_id, branch_id, state FROM copies WHERE id = ?', copyId);
  if (!c || c.state !== 'available') return null;
  const v = ctx.db.get<Row>(
    "SELECT v.id, cu.name FROM reservations v JOIN customers cu ON cu.id = v.customer_id WHERE v.title_id = ? AND v.branch_id = ? AND v.status = 'waiting' ORDER BY v.created_at, v.id LIMIT 1",
    c.title_id,
    c.branch_id,
  );
  if (!v) return null;
  const now = ctx.now();
  const expires = endOfBusinessDay(now + ctx.getSetting<number>('holdDays', 3) * DAY_MS, ctx.tz());
  ctx.db.run("UPDATE reservations SET status = 'ready', copy_id = ?, ready_at = ?, expires_at = ? WHERE id = ?", c.id, now, expires, v.id);
  ctx.db.run("UPDATE copies SET state = 'on_hold', updated_at = ? WHERE id = ?", now, c.id);
  copyEvent(ctx, actor, c.id, 'hold', `Giữ cho bạn đọc đặt trước: ${v.name}`);
  return v.id as string;
}

/** BR-08: đặt giữ "sách đã về" quá hạn lấy → hết hạn; bản sách giao cho người kế tiếp hoặc lên kệ. Chạy khi đọc / mượn. */
export function expireHolds(ctx: AppContext): number {
  const now = ctx.now();
  const due = ctx.db.all<Row>("SELECT id, copy_id FROM reservations WHERE store_id = ? AND status = 'ready' AND expires_at < ?", ctx.storeId(), now);
  if (!due.length) return 0;
  const run = () => {
    for (const v of due) {
      ctx.db.run("UPDATE reservations SET status = 'expired', closed_at = ? WHERE id = ? AND status = 'ready'", now, v.id);
      const c = ctx.db.get<Row>('SELECT state FROM copies WHERE id = ?', v.copy_id);
      if (c?.state === 'on_hold') {
        ctx.db.run("UPDATE copies SET state = 'available', updated_at = ? WHERE id = ?", now, v.copy_id);
        copyEvent(ctx, null, v.copy_id, 'hold_expired', 'Bạn đọc không đến lấy sách đặt giữ, hết hạn giữ');
        assignQueue(ctx, null, v.copy_id);
      }
    }
  };
  if (ctx.db.inTransaction) run();
  else ctx.db.tx(run);
  return due.length;
}

function dto(r: Row) {
  return {
    id: r.id as string,
    status: r.status as ReservationStatus,
    titleId: r.title_id as string,
    titleName: r.title_name as string,
    author: r.author as string | null,
    customerId: r.customer_id as string,
    customerName: r.customer_name as string,
    cardCode: r.card_code as string,
    phone: r.phone as string | null,
    branchId: r.branch_id as string,
    branchName: r.branch_name as string,
    copyId: r.copy_id as string | null,
    copyCode: r.copy_code as string | null,
    shelf: r.shelf as string | null,
    position: (r.position ?? null) as number | null,
    note: r.note as string | null,
    createdAt: r.created_at as number,
    readyAt: r.ready_at as number | null,
    expiresAt: r.expires_at as number | null,
    closedAt: r.closed_at as number | null,
    cancelReason: r.cancel_reason as string | null,
  };
}
export type ReservationDto = ReturnType<typeof dto>;

const SELECT = `SELECT v.*, t.name AS title_name, t.author, cu.name AS customer_name, cu.code AS card_code, cu.phone, b.name AS branch_name, cp.code AS copy_code, cp.shelf,
   CASE WHEN v.status = 'waiting' THEN (SELECT COUNT(*) FROM reservations w WHERE w.title_id = v.title_id AND w.branch_id = v.branch_id AND w.status = 'waiting'
     AND (w.created_at < v.created_at OR (w.created_at = v.created_at AND w.id <= v.id))) END AS position
   FROM reservations v JOIN titles t ON t.id = v.title_id JOIN customers cu ON cu.id = v.customer_id JOIN branches b ON b.id = v.branch_id LEFT JOIN copies cp ON cp.id = v.copy_id`;

export function listReservations(ctx: AppContext, actor: Actor, f: { status?: string; titleId?: string; customerId?: string; branchId?: string; q?: string }) {
  expireHolds(ctx);
  const where = ['v.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  const branch = actor.branchId ?? f.branchId;
  if (branch) {
    where.push('v.branch_id = ?');
    params.push(branch);
  }
  if (f.status) {
    const st = f.status.split(',').filter(Boolean);
    where.push(`v.status IN (${inList(st)})`);
    params.push(...st);
  }
  if (f.titleId) {
    where.push('v.title_id = ?');
    params.push(f.titleId);
  }
  if (f.customerId) {
    where.push('v.customer_id = ?');
    params.push(f.customerId);
  }
  return ctx.db
    .all<Row>(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY CASE v.status WHEN 'ready' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END, v.created_at LIMIT 2000`, ...params)
    .map(dto);
}

export function getReservation(ctx: AppContext, id: string): ReservationDto {
  const r = ctx.db.get<Row>(`${SELECT} WHERE v.id = ? AND v.store_id = ?`, id, ctx.storeId());
  if (!r) throw notFound('Đặt giữ');
  return dto(r);
}

/**
 * BR-08: đặt giữ đầu sách khi chi nhánh không còn bản trên kệ. Mỗi bạn đọc một đặt giữ còn hiệu lực cho một đầu sách,
 * không đặt sách mình đang mượn, tổng đặt giữ không vượt số cuốn tối đa của hạng thẻ. Thẻ khóa / chưa cấp thì không đặt được.
 */
export function createReservation(ctx: AppContext, actor: Actor, input: z.infer<typeof ReservationInput>, approval: string | null) {
  return idem(ctx, 'reservation.create', input.clientKey, () => {
    expireHolds(ctx);
    const branchId = actor.branchId ?? input.branchId;
    if (!branchId) throw badRequest('Chọn chi nhánh đặt giữ');
    requireBranch(actor, branchId);
    const t = ctx.db.get<Row>('SELECT id, name, active FROM titles WHERE id = ? AND store_id = ?', input.titleId, ctx.storeId());
    if (!t) throw notFound('Đầu sách');
    if (!t.active) throw conflict('TITLE_INACTIVE', `Đầu sách ${t.name} đang ngừng cho mượn`);
    const reader = getReader(ctx, input.customerId);
    const hard = reader.blocks.filter((b) => b.code === 'NO_CARD' || b.code === 'LOCKED');
    if (hard.length) throw conflict('CARD_BLOCKED', hard.map((b) => b.message).join('; '));
    if (ctx.db.get("SELECT 1 FROM copies WHERE title_id = ? AND branch_id = ? AND state = 'available'", t.id, branchId)) {
      throw conflict('COPY_AVAILABLE', `Còn bản "${t.name}" trên kệ, cho mượn ngay không cần đặt giữ`);
    }
    if (ctx.db.get("SELECT 1 FROM loan_items i JOIN loans l ON l.id = i.loan_id WHERE l.customer_id = ? AND i.title_id = ? AND i.status = 'out'", reader.id, t.id)) {
      throw conflict('ALREADY_BORROWING', `Bạn đọc đang mượn "${t.name}"`);
    }
    if (ctx.db.get("SELECT 1 FROM reservations WHERE customer_id = ? AND title_id = ? AND status IN ('waiting','ready')", reader.id, t.id)) {
      throw conflict('ALREADY_RESERVED', `Bạn đọc đã đặt giữ "${t.name}"`);
    }
    const tier = getTier(ctx, reader.tierId!);
    if (reader.reservations >= tier.maxLoans) throw conflict('TOO_MANY_RESERVATIONS', `Đã đặt giữ tối đa ${tier.maxLoans} đầu sách theo hạng ${tier.name}`);
    const soft = reader.blocks.filter((b) => b.code !== 'NO_CARD' && b.code !== 'LOCKED').map((b) => b.message);
    let approver: string | null = null;
    if (soft.length) approver = permOrApproval(ctx, actor, 'loans.waive', approval, `Thẻ chưa đủ điều kiện đặt giữ: ${soft.join('; ')}`) ?? actor.userId;
    const id = uuidv7();
    ctx.db.run(
      `INSERT INTO reservations(id, store_id, branch_id, title_id, customer_id, status, note, created_by, created_at) VALUES (?,?,?,?,?,'waiting',?,?,?)`,
      id,
      ctx.storeId(),
      branchId,
      t.id,
      reader.id,
      input.note ?? null,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'reservation.create', 'reservation', id, { titleId: t.id, customerId: reader.id }, approver !== actor.userId ? approver : null);
    return { id };
  });
}

/** Hủy đặt giữ (bắt buộc lý do). Đang giữ sách thì bản sách giao cho người kế tiếp hoặc lên kệ. */
export function cancelReservation(ctx: AppContext, actor: Actor, id: string, reason: string) {
  ctx.db.tx(() => {
    const v = getReservation(ctx, id);
    requireBranch(actor, v.branchId);
    if (v.status !== 'waiting' && v.status !== 'ready') throw conflict('BAD_STATUS', 'Đặt giữ đã kết thúc');
    ctx.db.run("UPDATE reservations SET status = 'cancelled', cancel_reason = ?, closed_at = ? WHERE id = ?", reason, ctx.now(), id);
    if (v.status === 'ready' && v.copyId) {
      ctx.db.run("UPDATE copies SET state = 'available', updated_at = ? WHERE id = ? AND state = 'on_hold'", ctx.now(), v.copyId);
      copyEvent(ctx, actor, v.copyId, 'hold_cancel', `Hủy giữ cho ${v.customerName}: ${reason}`);
      assignQueue(ctx, actor, v.copyId);
    }
    ctx.audit(actor, 'reservation.cancel', 'reservation', id, { reason });
  });
  return getReservation(ctx, id);
}
