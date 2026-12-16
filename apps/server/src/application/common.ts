// SPDX-License-Identifier: GPL-3.0-or-later
// Tiện ích dùng chung cho các nghiệp vụ ghi: chống gửi trùng, nhật ký bản sách.
import type { Row } from '../db/database.ts';
import type { Actor, AppContext } from '../core/context.ts';
import { uuidv7 } from '../core/ids.ts';

/** BR-13: chạy fn trong một giao dịch; cùng khóa + phạm vi thì trả lại kết quả lần trước. */
export function idem<T>(ctx: AppContext, scope: string, key: string | undefined, fn: () => T): T {
  if (!key) return ctx.db.tx(fn);
  return ctx.db.tx(() => {
    const prev = ctx.db.get<Row>('SELECT result_json FROM idempotency_keys WHERE key = ? AND scope = ?', key, scope);
    if (prev) return JSON.parse(prev.result_json) as T;
    const r = fn();
    ctx.db.run('INSERT INTO idempotency_keys(key, scope, result_json, created_at) VALUES (?,?,?,?)', key, scope, JSON.stringify(r ?? null), ctx.now());
    return r;
  });
}

/** Lịch sử từng bản sách: nhập, chuyển vị trí, đổi trạng thái, mượn, trả, kiểm kê, thanh lý. */
export function copyEvent(ctx: AppContext, actor: Actor | null, copyId: string, kind: string, message: string, data?: unknown): void {
  ctx.db.run(
    'INSERT INTO copy_events(id, copy_id, kind, message, data_json, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
    uuidv7(),
    copyId,
    kind,
    message,
    data === undefined ? null : JSON.stringify(data),
    actor?.userId ?? null,
    ctx.now(),
  );
}

export const inList = (xs: readonly unknown[]) => xs.map(() => '?').join(',');
