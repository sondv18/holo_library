// SPDX-License-Identifier: GPL-3.0-or-later
// Zod schemas cho input API (dùng chung server validate + web form) và kiểu DTO trả về.
import { z } from 'zod';
import type { Permission, RoleCode, DiscountLimits } from './permissions.ts';

const id = z.string().min(1).max(64);
const money = z.number().int().min(0).max(1e13);
const text = (max = 255) => z.string().trim().max(max);
const optText = (max = 255) => z.string().trim().max(max).optional().nullable();

// ---------------- Auth / setup
export const SetupInput = z.object({
  storeName: text(120).min(1),
  storePhone: optText(30),
  storeAddress: optText(255),
  adminUsername: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.]+$/),
  adminFullName: text(80).min(1),
  adminPassword: z.string().min(8).max(128),
  adminPin: z.string().regex(/^\d{4,6}$/),
  sampleData: z.boolean().default(false),
  /** Chỉ chế độ máy chủ: mã khởi tạo in ra trong nhật ký máy chủ lần chạy đầu. */
  setupToken: z.string().trim().max(64).optional(),
});
export type SetupInput = z.infer<typeof SetupInput>;

export const LoginInput = z.object({ username: z.string().trim().min(1).max(40), password: z.string().min(1).max(128) });
export const ApproveInput = z.object({ username: z.string().trim().min(1).max(40), pin: z.string().regex(/^\d{4,6}$/), permission: z.string().max(60) });
export const ChangePasswordInput = z.object({ oldPassword: z.string().min(1), newPassword: z.string().min(8).max(128) });

export const UserInput = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.]+$/),
  fullName: text(80).min(1),
  role: z.enum(['admin', 'manager', 'librarian', 'stocker']),
  branchId: id.nullable().optional(),
  password: z.string().min(8).max(128).optional(),
  pin: z.string().regex(/^\d{4,6}$/).optional().nullable(),
  active: z.boolean().default(true),
});

// ---------------- Chi nhánh
export const BranchInput = z.object({ name: text(120).min(1), address: optText(255), phone: optText(30), active: z.boolean().default(true) });

// ---------------- Hạng thẻ & bạn đọc
export const TierInput = z.object({
  name: text(80).min(1),
  /** Phí thường niên (cấp / gia hạn thẻ). */
  annualFeeMinor: money.max(1e11),
  /** Thời hạn thẻ (tháng) mỗi lần cấp / gia hạn. */
  cardMonths: z.number().int().min(1).max(120).default(12),
  /** Số sách tối đa đang mượn cùng lúc (cũng là số đặt giữ tối đa). */
  maxLoans: z.number().int().min(1).max(100),
  /** Số ngày mượn mỗi lượt (và mỗi lần gia hạn). */
  loanDays: z.number().int().min(1).max(365),
  maxRenewals: z.number().int().min(0).max(20),
  /** Thu cọc theo giá cọc của đầu sách khi mượn. */
  depositRequired: z.boolean().default(false),
  /** Giảm phí thuê (phần vạn, 10000 = miễn phí thuê). */
  rentDiscountBp: z.number().int().min(0).max(10000).default(0),
  /** Phí quá hạn mỗi cuốn mỗi ngày. */
  lateDayFeeMinor: money.max(1e10),
  active: z.boolean().default(true),
});

export const ReaderInput = z.object({
  name: text(120).min(1),
  phone: optText(30),
  email: z.string().trim().max(120).email().optional().nullable().or(z.literal('')),
  idNo: optText(30),
  birthYear: z.number().int().min(1900).max(2100).nullable().optional(),
  address: optText(255),
  /** Trường / lớp / cơ quan. */
  organization: optText(120),
  note: optText(500),
  openingDebtMinor: z.number().int().min(0).max(1e13).optional(),
  active: z.boolean().default(true),
});
export type ReaderInput = z.infer<typeof ReaderInput>;
/** BR-03: cấp / gia hạn / đổi hạng thẻ, thu phí thường niên. */
export const CardIssueInput = z.object({
  tierId: id,
  method: z.enum(['cash', 'bank_transfer', 'card']).default('cash'),
  idempotencyKey: z.string().min(8).max(64),
});
export const ReaderLockInput = z.object({ locked: z.boolean(), reason: text(255).min(3) });

// ---------------- Đầu sách & bản sách
const fee = money.max(1e11);
export const TitleInput = z.object({
  code: z.string().trim().max(30).optional().nullable(),
  isbn: z.string().trim().max(20).optional().nullable(),
  name: text(255).min(1),
  author: optText(255),
  category: optText(80),
  publisher: optText(120),
  publishYear: z.number().int().min(1400).max(2100).nullable().optional(),
  language: optText(40),
  description: optText(2000),
  /** Giá bìa: mặc định bồi thường khi mất, trần phí quá hạn / hư hỏng. */
  priceMinor: fee,
  /** Phí thuê mỗi lượt mượn / gia hạn (0 = thư viện cho mượn miễn phí). */
  rentFeeMinor: fee,
  /** Cọc mỗi cuốn (thu khi hạng thẻ yêu cầu cọc). */
  depositMinor: fee,
  active: z.boolean().default(true),
});
export type TitleInput = z.infer<typeof TitleInput>;

const condition = z.enum(['new', 'good', 'fair', 'worn']);
export const CopyInput = z.object({
  titleId: id,
  branchId: id,
  code: z.string().trim().max(40).optional().nullable(),
  shelf: optText(40),
  condition: condition.default('good'),
  purchaseCostMinor: money.nullable().optional(),
  note: optText(500),
});
/** BR-02: thêm nhanh nhiều bản cùng đầu sách. */
export const CopyBulkInput = z.object({
  titleId: id,
  branchId: id,
  quantity: z.number().int().min(1).max(200),
  shelf: optText(40),
  condition: condition.default('new'),
  purchaseCostMinor: money.nullable().optional(),
});
export const CopyStateInput = z.object({ state: z.enum(['available', 'repair', 'retired']), reason: text(255).min(3) });
export const CopyMoveInput = z.object({
  copyIds: z.array(id).min(1).max(500),
  shelf: optText(40),
  branchId: id.optional().nullable(),
  reason: text(255).min(3),
});
/** BR-18: thanh lý bản sách. */
export const CopySaleInput = z.object({
  priceMinor: money,
  method: z.enum(['cash', 'bank_transfer', 'card']),
  buyer: optText(120),
  reason: text(255).min(3),
  idempotencyKey: z.string().min(8).max(64),
});

// ---------------- Mượn / trả
export const PaymentMethod = z.enum(['cash', 'bank_transfer', 'card']);
export type PaymentMethod = z.infer<typeof PaymentMethod>;
export const LoanCreateInput = z
  .object({
    customerId: id,
    copyIds: z.array(id).min(1).max(30),
    discountMinor: money.default(0),
    discountReason: optText(255),
    note: optText(500),
    /** Thu ngay cọc + phí thuê khi mượn. null = chưa thu (cọc thiếu cần duyệt). */
    pay: z.object({ method: PaymentMethod }).nullable().optional(),
    clientKey: z.string().min(8).max(64),
  })
  .refine((v) => new Set(v.copyIds).size === v.copyIds.length, 'Một bản sách chỉ quét một lần');
export const LoanPreviewInput = z.object({ customerId: id, copyIds: z.array(id).max(30) });
export const RenewInput = z.object({ itemIds: z.array(id).min(1).max(30) });
export const ReasonInput = z.object({ reason: text(255).min(3) });

export const ReturnItemInput = z.object({
  itemId: id,
  condition: z.enum(['ok', 'damaged', 'lost']),
  /** Phí hư hỏng / bồi thường mất (mất mặc định giá bìa). */
  feeMinor: money.optional(),
  note: optText(500),
});
export const ReturnInput = z.object({
  items: z.array(ReturnItemInput).min(1).max(30),
  /** Bạn đọc đã xác nhận mức bồi thường (BR-11). */
  customerConfirmed: z.boolean().default(false),
  clientKey: z.string().min(8).max(64),
});

export const ChargeInput = z.object({
  kind: z.enum(['damage', 'loss', 'other', 'adjust']),
  description: text(255).min(1),
  amountMinor: z.number().int().min(-1e11).max(1e11).refine((v) => v !== 0, 'Số tiền phải khác 0'),
  reason: optText(255),
});

export const LoanPaymentInput = z.object({
  kind: z.enum(['deposit', 'deposit_refund', 'payment', 'refund']),
  method: PaymentMethod,
  amountMinor: money.refine((v) => v > 0, 'Số tiền phải lớn hơn 0'),
  note: optText(255),
  idempotencyKey: z.string().min(8).max(64),
});
export const SettleInput = z.object({
  collectMethod: z.union([PaymentMethod, z.literal('debt')]).default('cash'),
  refundMethod: PaymentMethod.default('cash'),
  idempotencyKey: z.string().min(8).max(64),
});
export const RemindInput = z.object({ loanIds: z.array(id).min(1).max(500), channel: z.enum(['phone', 'sms', 'zalo', 'email', 'other']).default('phone') });

// ---------------- Đặt giữ
export const ReservationInput = z.object({
  titleId: id,
  customerId: id,
  branchId: id.optional().nullable(),
  note: optText(255),
  clientKey: z.string().min(8).max(64),
});

// ---------------- Kiểm kê
export const InventoryStartInput = z.object({ branchId: id, shelfPrefix: optText(40), note: optText(255) });
export const InventoryScanInput = z.object({ code: z.string().trim().min(1).max(60), shelf: optText(40) });
export const InventoryCloseInput = z.object({
  /** Đánh dấu đã mất các bản thiếu. */
  markMissingLost: z.boolean().default(false),
  /** Cập nhật kệ theo vị trí quét được cho bản sai vị trí. */
  fixShelves: z.boolean().default(true),
  reason: text(255).min(3),
});

// ---------------- Ca
export const ShiftOpenInput = z.object({ openingCashMinor: money });
export const ShiftCloseInput = z.object({ countedCashMinor: money, note: optText(500) });
export const DebtPaymentInput = z.object({ amountMinor: money.refine((v) => v > 0), method: z.enum(['cash', 'bank_transfer']), note: optText(500) });

// ---------------- Settings
export const StoreSettingsInput = z.object({
  name: text(120).min(1),
  phone: optText(30),
  address: optText(255),
  taxCode: optText(20),
  receiptFooter: optText(300),
  /** Nội quy mượn sách in trên phiếu mượn. */
  contractTerms: optText(5000),
  paperWidth: z.enum(['58', '80', 'A4']),
  kioskPrinting: z.boolean(),
  graceMinutes: z.number().int().min(0).max(24 * 60),
  /** Số ngày giữ sách đặt trước chờ bạn đọc đến lấy (BR-08). */
  holdDays: z.number().int().min(1).max(30),
  /** Khóa mượn khi có sách quá hạn hơn số ngày này (BR-04). */
  lockOverdueDays: z.number().int().min(0).max(365),
  /** Khóa mượn khi nợ lớn hơn mức này (BR-04). */
  lockDebtMinor: money,
  /** Nhắc hạn trước bao nhiêu ngày (BR-19). */
  remindDays: z.number().int().min(0).max(30),
  /** Phí quá hạn không vượt giá bìa (BR-09). */
  lateFeeCapToPrice: z.boolean(),
  bankBin: z.string().regex(/^\d{6}$/).nullable().optional(),
  bankAccountNo: z.string().regex(/^[0-9A-Za-z]{1,19}$/).nullable().optional(),
  bankAccountName: optText(80),
  showQrOnReceipt: z.boolean(),
  backupExternalDir: optText(400),
  backupPasswordEnabled: z.boolean().optional(),
  backupOrdersExcel: z.boolean().optional(),
  updateCheckEnabled: z.boolean(),
  sessionIdleHours: z.number().int().min(1).max(72),
});
export type StoreSettingsInput = z.infer<typeof StoreSettingsInput>;

// ---------------- DTOs
export interface MeDto {
  user: { id: string; username: string; fullName: string; role: RoleCode; branchId: string | null; branchName: string | null };
  permissions: Permission[];
  csrfToken: string;
  store: { id: string; name: string; timezone: string };
}

export interface DiscountLimitsDto {
  limits: DiscountLimits;
}

export interface ApiErrorDto {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}
