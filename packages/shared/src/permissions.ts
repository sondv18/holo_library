// SPDX-License-Identifier: GPL-3.0-or-later

export const PERMISSIONS = [
  'catalog.read',
  'catalog.write',
  'loans.read',
  'loans.create',
  'loans.return',
  'loans.discount',
  'loans.waive',
  'loans.adjust',
  'payments.collect',
  'payments.refund',
  'readers.read',
  'readers.write',
  'readers.lock',
  'debt.sell',
  'debt.collect',
  'inventory.run',
  'shifts.open_close',
  'shifts.view_all',
  'reports.view',
  'users.manage',
  'settings.manage',
  'backup.create',
  'backup.restore',
] as const;

export type Permission = (typeof PERMISSIONS)[number];
export type RoleCode = 'admin' | 'manager' | 'librarian' | 'stocker';
export const ROLE_CODES: RoleCode[] = ['admin', 'manager', 'librarian', 'stocker'];

export const ROLE_NAMES: Record<RoleCode, string> = {
  admin: 'Chủ thư viện',
  manager: 'Quản lý',
  librarian: 'Thủ thư',
  stocker: 'Nhân viên kho sách',
};

const MANAGER_DENY: Permission[] = ['users.manage', 'backup.restore', 'settings.manage'];

export const ROLE_PERMISSIONS: Record<RoleCode, Permission[]> = {
  admin: [...PERMISSIONS],
  manager: PERMISSIONS.filter((p) => !MANAGER_DENY.includes(p)),
  librarian: [
    'catalog.read',
    'loans.read',
    'loans.create',
    'loans.return',
    'payments.collect',
    'payments.refund',
    'readers.read',
    'readers.write',
    'debt.collect',
    'shifts.open_close',
  ],
  stocker: ['catalog.read', 'catalog.write', 'loans.read', 'loans.return', 'readers.read', 'inventory.run'],
};

export const PERMISSION_LABELS: Partial<Record<Permission, string>> = {
  'loans.discount': 'Giảm giá, hủy phụ phí',
  'loans.waive': 'Cho mượn khi thẻ chưa đủ điều kiện',
  'loans.adjust': 'Điều chỉnh phiếu đã quyết toán',
  'readers.lock': 'Khóa, mở khóa thẻ bạn đọc',
  'debt.sell': 'Ghi công nợ',
  'users.manage': 'Quản lý tài khoản',
};

/** Hạn mức giảm giá theo vai trò (phần vạn trên phí thuê). null = không giới hạn. */
export interface DiscountLimit {
  lineBp: number | null;
  orderBp: number | null;
  maxOrderMinor: number | null;
}
export type DiscountLimits = Record<RoleCode, DiscountLimit>;

export const DEFAULT_DISCOUNT_LIMITS: DiscountLimits = {
  stocker: { lineBp: 0, orderBp: 0, maxOrderMinor: 0 },
  librarian: { lineBp: 1000, orderBp: 1000, maxOrderMinor: null },
  manager: { lineBp: null, orderBp: null, maxOrderMinor: null },
  admin: { lineBp: null, orderBp: null, maxOrderMinor: null },
};
