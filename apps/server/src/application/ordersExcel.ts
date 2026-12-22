// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất Excel danh sách đơn hằng ngày, cất cạnh bản sao lưu (tùy chọn trong Sao lưu, mặc định bật).
// File Excel đọc được bằng Excel/Google Sheets mà không cần phần mềm: phòng khi máy hỏng hoặc cần đối chiếu nhanh.
//
// KHUÔN CHUNG cho các app HOLO: phần riêng của từng ngành chỉ là hàm dailyOrderSheets() bên dưới
// (đơn là gì, cột nào). Phần còn lại (lịch xuất, tên file, giữ 5 bản, chép ra thư mục ngoài, tải về) giữ nguyên.
import fs from 'node:fs';
import path from 'node:path';
import {
  businessDate,
  CARD_FEE_KIND_LABELS,
  CHARGE_KIND_LABELS,
  METHOD_LABELS,
  PAYMENT_KIND_LABELS,
  RETURN_CONDITION_LABELS,
  zonedDateToEpoch,
  type CardFeeKind,
  type ChargeKind,
  type PaymentKind,
  type ReturnCondition,
} from '@library/shared';
import type { AppContext } from '../core/context.ts';
import { badRequest, notFound } from '../core/errors.ts';
import type { Row } from '../db/database.ts';
import { backupDir, externalBackupDir } from './backup.ts';
import { sheetToXlsx } from './io.ts';
import type { Sheet } from './reports.ts';

/** Số file Excel giữ lại (mỗi nơi lưu). */
export const ORDERS_EXCEL_KEEP = 5;
/** Khi máy tắt nhiều ngày, lúc bật lại xuất bù tối đa từng này ngày gần nhất. */
const CATCH_UP_DAYS = ORDERS_EXCEL_KEEP;
const PREFIX = 'DonHang_';
const NAME_RE = /^DonHang_\d{4}-\d{2}-\d{2}\.xlsx$/;

export function ordersExcelEnabled(ctx: AppContext): boolean {
  return ctx.getSetting<boolean>('backupOrdersExcel', true);
}

export function ordersExcelDir(ctx: AppContext): string {
  const d = path.join(backupDir(ctx), 'excel');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const dashed = (day: string) => `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
const fileName = (day: string) => `${PREFIX}${dashed(day)}.xlsx`;

/** Ngày kinh doanh (YYYYMMDD) cách hôm nay `back` ngày, theo múi giờ cửa hàng. */
function dayBefore(ctx: AppContext, back: number): string {
  const tz = ctx.tz();
  const today = zonedDateToEpoch(businessDate(ctx.now(), tz), tz);
  // Lùi từng ngày theo giờ cửa hàng (an toàn với giờ mùa hè): lấy giữa trưa ngày trước rồi tính lại ngày.
  return businessDate(today - back * 86400_000 + 12 * 3600_000, tz);
}

/** Ngày (YYYYMMDD) liền sau `day`. */
function nextDay(day: string): string {
  const d = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8)) + 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

/**
 * PHẦN RIÊNG TỪNG APP: các trang tính cho một ngày (theo giờ cửa hàng).
 * HOLO Library (thư viện không bán hàng): trang Lượt mượn trả (mỗi cuốn mượn ra / trả về / báo mất trong ngày một dòng)
 * + trang Phí phạt (phí quá hạn, bồi thường lập trong ngày, cả phí đã hủy) + trang Phiếu thu chi (thu cọc, thu tiền,
 * hoàn, cấn trừ của phiếu mượn và phí làm / gia hạn thẻ).
 */
export function dailyOrderSheets(ctx: AppContext, day: string): Sheet[] {
  const sid = ctx.storeId();
  const from = zonedDateToEpoch(day, ctx.tz());
  const to = zonedDateToEpoch(nextDay(day), ctx.tz());
  const moves = ctx.db.all<Row>(
    `SELECT * FROM (
       SELECT 'out' AS move, i.borrowed_at AS at, l.code, c.name AS reader, c.code AS card, cp.code AS copy_code, t.name AS title,
              i.due_at, i.rent_fee_minor, i.deposit_minor, NULL AS cond, NULL AS note, u.full_name AS staff
       FROM loan_items i JOIN loans l ON l.id = i.loan_id JOIN customers c ON c.id = l.customer_id
       JOIN copies cp ON cp.id = i.copy_id JOIN titles t ON t.id = i.title_id JOIN users u ON u.id = l.created_by
       WHERE l.store_id = ? AND i.borrowed_at >= ? AND i.borrowed_at < ?
       UNION ALL
       SELECT 'in' AS move, i.returned_at AS at, l.code, c.name, c.code, cp.code, t.name, i.due_at, NULL, NULL, i.return_condition, i.return_note, NULL
       FROM loan_items i JOIN loans l ON l.id = i.loan_id JOIN customers c ON c.id = l.customer_id
       JOIN copies cp ON cp.id = i.copy_id JOIN titles t ON t.id = i.title_id
       WHERE l.store_id = ? AND i.returned_at >= ? AND i.returned_at < ?
     ) ORDER BY at, code, copy_code`,
    sid,
    from,
    to,
    sid,
    from,
    to,
  );
  const charges = ctx.db.all<Row>(
    `SELECT l.code, ch.created_at, c.name AS reader, ch.kind, ch.description, ch.amount_minor, ch.reason, ch.voided_at, ch.void_reason, u.full_name AS staff
     FROM loan_charges ch JOIN loans l ON l.id = ch.loan_id JOIN customers c ON c.id = l.customer_id JOIN users u ON u.id = ch.created_by
     WHERE l.store_id = ? AND ch.created_at >= ? AND ch.created_at < ? ORDER BY ch.created_at, l.code`,
    sid,
    from,
    to,
  );
  const pays = ctx.db.all<Row>(
    `SELECT * FROM (
       SELECT p.doc_no, p.created_at AS at, l.code, c.name AS reader, p.kind, p.method, p.amount_minor, u.full_name AS staff, p.note, 'loan' AS src
       FROM loan_payments p JOIN loans l ON l.id = p.loan_id JOIN customers c ON c.id = l.customer_id JOIN users u ON u.id = p.created_by
       WHERE p.store_id = ? AND p.created_at >= ? AND p.created_at < ?
       UNION ALL
       SELECT f.doc_no, f.created_at, '', c.name, f.kind, f.method, f.amount_minor, u.full_name, NULL, 'card'
       FROM card_fees f JOIN customers c ON c.id = f.customer_id JOIN users u ON u.id = f.created_by
       WHERE f.store_id = ? AND f.created_at >= ? AND f.created_at < ?
     ) ORDER BY at, doc_no`,
    sid,
    from,
    to,
    sid,
    from,
    to,
  );
  return [
    {
      title: 'Lượt mượn trả',
      columns: [
        { key: 'code', header: 'Số phiếu' },
        { key: 'at', header: 'Lúc', type: 'datetime' },
        { key: 'move', header: 'Loại' },
        { key: 'reader', header: 'Bạn đọc' },
        { key: 'card', header: 'Mã thẻ' },
        { key: 'copy', header: 'Mã bản sách' },
        { key: 'title', header: 'Tên sách' },
        { key: 'due', header: 'Hạn trả', type: 'datetime' },
        { key: 'rent', header: 'Phí thuê', type: 'money' },
        { key: 'deposit', header: 'Tiền cọc', type: 'money' },
        { key: 'cond', header: 'Tình trạng khi trả' },
        { key: 'staff', header: 'Người lập' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: moves.map((m) => ({
        code: m.code,
        at: m.at,
        move: m.move === 'out' ? 'Mượn' : m.cond === 'lost' ? 'Báo mất' : 'Trả',
        reader: m.reader,
        card: m.card,
        copy: m.copy_code,
        title: m.title,
        due: m.due_at,
        rent: m.rent_fee_minor,
        deposit: m.deposit_minor,
        cond: m.cond ? RETURN_CONDITION_LABELS[m.cond as ReturnCondition] ?? m.cond : '',
        staff: m.staff ?? '',
        note: m.note ?? '',
      })),
    },
    {
      title: 'Phí phạt',
      columns: [
        { key: 'code', header: 'Số phiếu' },
        { key: 'at', header: 'Lúc', type: 'datetime' },
        { key: 'reader', header: 'Bạn đọc' },
        { key: 'kind', header: 'Loại phí' },
        { key: 'description', header: 'Nội dung' },
        { key: 'amount', header: 'Số tiền', type: 'money' },
        { key: 'status', header: 'Trạng thái' },
        { key: 'staff', header: 'Người lập' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: charges.map((c) => ({
        code: c.code,
        at: c.created_at,
        reader: c.reader,
        kind: CHARGE_KIND_LABELS[c.kind as ChargeKind] ?? c.kind,
        description: c.description,
        amount: c.amount_minor,
        status: c.voided_at ? 'Đã hủy' : 'Hiệu lực',
        staff: c.staff,
        note: c.voided_at ? c.void_reason ?? '' : c.reason ?? '',
      })),
    },
    {
      title: 'Phiếu thu chi',
      columns: [
        { key: 'docNo', header: 'Số chứng từ' },
        { key: 'at', header: 'Lúc', type: 'datetime' },
        { key: 'code', header: 'Số phiếu mượn' },
        { key: 'reader', header: 'Bạn đọc' },
        { key: 'kind', header: 'Loại' },
        { key: 'method', header: 'Hình thức' },
        { key: 'amount', header: 'Số tiền', type: 'money' },
        { key: 'staff', header: 'Người lập' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: pays.map((p) => ({
        docNo: p.doc_no,
        at: p.at,
        code: p.code,
        reader: p.reader,
        kind: p.src === 'card' ? CARD_FEE_KIND_LABELS[p.kind as CardFeeKind] ?? p.kind : PAYMENT_KIND_LABELS[p.kind as PaymentKind] ?? p.kind,
        method: METHOD_LABELS[p.method] ?? p.method,
        amount: p.amount_minor,
        staff: p.staff,
        note: p.note ?? '',
      })),
    },
  ];
}

function prune(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(ORDERS_EXCEL_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

/** Ghi file Excel của một ngày (ghi đè nếu đã có). Ngày không có đơn thì không tạo file. Trả tên file hoặc null. */
export async function exportOrdersExcel(ctx: AppContext, day: string): Promise<string | null> {
  const sheets = dailyOrderSheets(ctx, day);
  if (sheets.every((s) => s.rows.length === 0)) return null;
  const name = fileName(day);
  const buf = await sheetToXlsx(ctx, sheets);
  const dir = ordersExcelDir(ctx);
  fs.writeFileSync(path.join(dir, name), buf);
  prune(dir);
  const ext = externalBackupDir(ctx);
  if (ext) {
    try {
      const extDir = path.join(ext, 'excel');
      fs.mkdirSync(extDir, { recursive: true });
      fs.copyFileSync(path.join(dir, name), path.join(extDir, name));
      prune(extDir);
    } catch (e) {
      ctx.setMeta('last_orders_excel_error', (e as Error).message);
    }
  }
  return name;
}

/**
 * Gọi định kỳ (cùng nhịp sao lưu hằng ngày). Xuất các ngày đã kết thúc chưa xuất, tối đa CATCH_UP_DAYS ngày gần nhất.
 * Ngày hôm nay chưa xuất vì còn đang bán.
 */
export async function runDailyOrdersExcel(ctx: AppContext): Promise<string[]> {
  if (!ordersExcelEnabled(ctx)) return [];
  const yesterday = dayBefore(ctx, 1);
  const last = ctx.getMeta('orders_excel_last_day') ?? '';
  if (last >= yesterday) return [];
  const done: string[] = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const day = dayBefore(ctx, back);
    if (day <= last) continue;
    const name = await exportOrdersExcel(ctx, day);
    if (name) done.push(name);
  }
  ctx.setMeta('orders_excel_last_day', yesterday);
  return done;
}

export function listOrdersExcel(ctx: AppContext) {
  const dir = ordersExcelDir(ctx);
  return fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, createdAt: st.mtimeMs };
    });
}

export function readOrdersExcel(ctx: AppContext, name: string): Buffer {
  if (!NAME_RE.test(name)) throw badRequest('Tên file không hợp lệ');
  const f = path.join(ordersExcelDir(ctx), name);
  if (!fs.existsSync(f)) throw notFound('File');
  return fs.readFileSync(f);
}
