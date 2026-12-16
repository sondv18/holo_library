// SPDX-License-Identifier: GPL-3.0-or-later
// Migration SQL viết tay, nhúng thẳng vào bundle. KHÔNG sửa migration đã phát hành; chỉ thêm migration mới.

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '0001_init',
    sql: /* sql */ `
CREATE TABLE stores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  tax_code TEXT,
  timezone TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE branches (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  UNIQUE (store_id, code)
);

CREATE TABLE roles (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL);
CREATE TABLE permissions (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE);
CREATE TABLE role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id),
  permission_id TEXT NOT NULL REFERENCES permissions(id),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  pin_hash TEXT,
  role_id TEXT NOT NULL REFERENCES roles(id),
  branch_id TEXT REFERENCES branches(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE INDEX idx_users_store ON users(store_id);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- BẠN ĐỌC (mã thẻ = code), hạng thẻ, hạn thẻ, khóa thẻ (BR-03, BR-04)
CREATE TABLE card_tiers (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  annual_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (annual_fee_minor >= 0),
  card_months INTEGER NOT NULL DEFAULT 12 CHECK (card_months > 0),
  max_loans INTEGER NOT NULL CHECK (max_loans > 0),
  loan_days INTEGER NOT NULL CHECK (loan_days > 0),
  max_renewals INTEGER NOT NULL DEFAULT 0 CHECK (max_renewals >= 0),
  deposit_required INTEGER NOT NULL DEFAULT 0,
  rent_discount_bp INTEGER NOT NULL DEFAULT 0 CHECK (rent_discount_bp BETWEEN 0 AND 10000),
  late_day_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (late_day_fee_minor >= 0),
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (store_id, code)
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  search_text TEXT NOT NULL,
  phone TEXT,
  phone_normalized TEXT,
  email TEXT,
  id_no TEXT,
  birth_year INTEGER,
  address TEXT,
  organization TEXT,
  note TEXT,
  tier_id TEXT REFERENCES card_tiers(id),
  card_issued_at INTEGER,
  card_expires_at INTEGER,
  locked INTEGER NOT NULL DEFAULT 0,
  lock_reason TEXT,
  locked_at INTEGER,
  locked_by TEXT REFERENCES users(id),
  debt_balance_minor INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (store_id, code)
);
CREATE INDEX idx_customers_phone ON customers(store_id, phone_normalized);
CREATE INDEX idx_customers_idno ON customers(store_id, id_no);

-- ĐẦU SÁCH (BR-01): ISBN chuẩn hóa không trùng, giá bìa (bồi thường mất), phí thuê mỗi lượt, cọc mỗi cuốn
CREATE TABLE titles (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  code TEXT NOT NULL,
  isbn TEXT,
  name TEXT NOT NULL,
  author TEXT,
  category TEXT,
  publisher TEXT,
  publish_year INTEGER,
  language TEXT,
  description TEXT,
  price_minor INTEGER NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  rent_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (rent_fee_minor >= 0),
  deposit_minor INTEGER NOT NULL DEFAULT 0 CHECK (deposit_minor >= 0),
  search_text TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (store_id, code)
);
CREATE UNIQUE INDEX uq_titles_isbn ON titles(store_id, isbn) WHERE isbn IS NOT NULL;

-- BẢN SÁCH (BR-02): mỗi cuốn một mã vạch, vị trí kệ, tình trạng, trạng thái lưu hành
CREATE TABLE copies (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  title_id TEXT NOT NULL REFERENCES titles(id),
  code TEXT NOT NULL,
  code_normalized TEXT NOT NULL,
  shelf TEXT,
  condition TEXT NOT NULL DEFAULT 'good' CHECK (condition IN ('new','good','fair','worn')),
  state TEXT NOT NULL CHECK (state IN ('available','on_loan','on_hold','repair','lost','retired','sold')),
  purchase_cost_minor INTEGER,
  loan_count INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (store_id, code_normalized)
);
CREATE INDEX idx_copies_title ON copies(title_id, branch_id, state);
CREATE INDEX idx_copies_branch ON copies(store_id, branch_id, state);

CREATE TABLE copy_events (
  id TEXT PRIMARY KEY,
  copy_id TEXT NOT NULL REFERENCES copies(id),
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  data_json TEXT,
  created_by TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_copy_events ON copy_events(copy_id, created_at);

CREATE TABLE shifts (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  cashier_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('open','closed')),
  opened_at INTEGER NOT NULL,
  opening_cash_minor INTEGER NOT NULL,
  closed_at INTEGER,
  expected_cash_minor INTEGER,
  counted_cash_minor INTEGER,
  diff_minor INTEGER,
  note TEXT
);
CREATE INDEX idx_shifts_status ON shifts(store_id, status);
CREATE UNIQUE INDEX uq_shifts_one_open ON shifts(store_id) WHERE status = 'open';

-- Phí thẻ: cấp / gia hạn / đổi hạng (BR-03), thu vào ca
CREATE TABLE card_fees (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  tier_id TEXT NOT NULL REFERENCES card_tiers(id),
  doc_no TEXT NOT NULL,
  shift_id TEXT REFERENCES shifts(id),
  kind TEXT NOT NULL CHECK (kind IN ('issue','renew','change')),
  method TEXT NOT NULL CHECK (method IN ('cash','bank_transfer','card')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  expires_from INTEGER,
  expires_to INTEGER NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE
);
CREATE INDEX idx_card_fees_customer ON card_fees(customer_id);
CREATE INDEX idx_card_fees_shift ON card_fees(shift_id);

CREATE TABLE customer_ledger_entries (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('opening','loan_debt','debt_payment','adjust')),
  source_type TEXT,
  source_id TEXT,
  amount_minor INTEGER NOT NULL,
  shift_id TEXT REFERENCES shifts(id),
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_ledger_customer ON customer_ledger_entries(customer_id, created_at);

CREATE TABLE debt_payments (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  doc_no TEXT NOT NULL,
  shift_id TEXT NOT NULL REFERENCES shifts(id),
  method TEXT NOT NULL CHECK (method IN ('cash','bank_transfer')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  note TEXT,
  paid_at INTEGER NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  idempotency_key TEXT NOT NULL UNIQUE
);
CREATE INDEX idx_debt_payments_shift ON debt_payments(shift_id);

-- PHIẾU MƯỢN: mượn ngay khi tạo; trả đủ → returned; quyết toán → closed (BR-06…BR-12)
CREATE TABLE loans (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  code TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','returned','closed')),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  tier_id TEXT NOT NULL REFERENCES card_tiers(id),
  base_minor INTEGER NOT NULL,
  discount_minor INTEGER NOT NULL DEFAULT 0,
  discount_reason TEXT,
  discount_by TEXT REFERENCES users(id),
  deposit_required_minor INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  reminded_at INTEGER,
  returned_at INTEGER,
  closed_at INTEGER,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (store_id, code)
);
CREATE INDEX idx_loans_status ON loans(store_id, status, created_at);
CREATE INDEX idx_loans_customer ON loans(customer_id);

-- Từng CUỐN của phiếu: hạn trả, số lần gia hạn, phí thuê / cọc / phí quá hạn / giá bồi thường chốt khi mượn
CREATE TABLE loan_items (
  id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL REFERENCES loans(id),
  copy_id TEXT NOT NULL REFERENCES copies(id),
  title_id TEXT NOT NULL REFERENCES titles(id),
  status TEXT NOT NULL CHECK (status IN ('out','returned','lost')),
  borrowed_at INTEGER NOT NULL,
  due_at INTEGER NOT NULL,
  loan_days INTEGER NOT NULL,
  renew_count INTEGER NOT NULL DEFAULT 0,
  max_renewals INTEGER NOT NULL,
  rent_fee_minor INTEGER NOT NULL,
  base_minor INTEGER NOT NULL,
  deposit_minor INTEGER NOT NULL,
  late_day_fee_minor INTEGER NOT NULL,
  replacement_minor INTEGER NOT NULL,
  returned_at INTEGER,
  return_condition TEXT CHECK (return_condition IN ('ok','damaged','lost')),
  return_note TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_items_loan ON loan_items(loan_id);
CREATE INDEX idx_items_copy ON loan_items(copy_id, status);
CREATE INDEX idx_items_due ON loan_items(status, due_at);
CREATE UNIQUE INDEX uq_items_copy_out ON loan_items(copy_id) WHERE status = 'out';

-- Phụ phí / bồi thường / điều chỉnh. Không xóa: hủy bằng voided_* (BR-14). Sau quyết toán chỉ thêm dòng điều chỉnh (BR-15).
CREATE TABLE loan_charges (
  id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL REFERENCES loans(id),
  item_id TEXT REFERENCES loan_items(id),
  kind TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  auto INTEGER NOT NULL DEFAULT 0,
  reason TEXT,
  confirmed_by_customer INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  voided_at INTEGER,
  voided_by TEXT REFERENCES users(id),
  void_reason TEXT
);
CREATE INDEX idx_charges_loan ON loan_charges(loan_id);

CREATE TABLE loan_payments (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  loan_id TEXT NOT NULL REFERENCES loans(id),
  doc_no TEXT NOT NULL,
  shift_id TEXT REFERENCES shifts(id),
  kind TEXT NOT NULL CHECK (kind IN ('deposit','deposit_refund','payment','refund','deposit_apply','to_debt')),
  method TEXT NOT NULL CHECK (method IN ('cash','bank_transfer','card','internal')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE
);
CREATE INDEX idx_lpay_loan ON loan_payments(loan_id);
CREATE INDEX idx_lpay_shift ON loan_payments(shift_id);

CREATE TABLE loan_events (
  id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL REFERENCES loans(id),
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  data_json TEXT,
  created_by TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_events_loan ON loan_events(loan_id, created_at);

-- ĐẶT GIỮ: hàng chờ theo đầu sách + chi nhánh (BR-08)
CREATE TABLE reservations (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  title_id TEXT NOT NULL REFERENCES titles(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL CHECK (status IN ('waiting','ready','fulfilled','cancelled','expired')),
  copy_id TEXT REFERENCES copies(id),
  ready_at INTEGER,
  expires_at INTEGER,
  closed_at INTEGER,
  fulfilled_loan_id TEXT REFERENCES loans(id),
  cancel_reason TEXT,
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_resv_queue ON reservations(title_id, branch_id, status, created_at);
CREATE INDEX idx_resv_customer ON reservations(customer_id, status);
CREATE UNIQUE INDEX uq_resv_copy_ready ON reservations(copy_id) WHERE status = 'ready';

-- KIỂM KÊ (BR-16)
CREATE TABLE inventory_counts (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  code TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','closed','cancelled')),
  shelf_prefix TEXT,
  note TEXT,
  started_by TEXT NOT NULL REFERENCES users(id),
  started_at INTEGER NOT NULL,
  closed_by TEXT REFERENCES users(id),
  closed_at INTEGER,
  close_note TEXT,
  result_json TEXT
);
CREATE UNIQUE INDEX uq_count_open ON inventory_counts(branch_id) WHERE status = 'open';

CREATE TABLE inventory_scans (
  id TEXT PRIMARY KEY,
  count_id TEXT NOT NULL REFERENCES inventory_counts(id),
  copy_id TEXT NOT NULL REFERENCES copies(id),
  shelf_seen TEXT,
  scanned_by TEXT NOT NULL REFERENCES users(id),
  scanned_at INTEGER NOT NULL,
  UNIQUE (count_id, copy_id)
);

-- Thanh lý bản sách (BR-18)
CREATE TABLE copy_sales (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  copy_id TEXT NOT NULL REFERENCES copies(id),
  doc_no TEXT NOT NULL,
  shift_id TEXT REFERENCES shifts(id),
  method TEXT NOT NULL CHECK (method IN ('cash','bank_transfer','card')),
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  buyer TEXT,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE
);
CREATE INDEX idx_sales_shift ON copy_sales(shift_id);

CREATE TABLE invoice_sequences (
  store_id TEXT NOT NULL REFERENCES stores(id),
  doc_type TEXT NOT NULL,
  business_date TEXT NOT NULL,
  last_number INTEGER NOT NULL,
  PRIMARY KEY (store_id, doc_type, business_date)
);

CREATE TABLE settings (
  store_id TEXT NOT NULL REFERENCES stores(id),
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (store_id, key)
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  actor_id TEXT,
  approver_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  metadata_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_created ON audit_logs(store_id, created_at);

CREATE TABLE outbox_events (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  synced_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_outbox_pending ON outbox_events(synced_at, created_at);

CREATE TABLE idempotency_keys (
  key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`,
  },
];
