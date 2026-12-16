// SPDX-License-Identifier: GPL-3.0-or-later
// Thành phần dùng chung của nghiệp vụ thư viện: nhãn trạng thái, chọn chi nhánh, ô quét mã, chọn bạn đọc.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScanLine, Search } from 'lucide-react';
import { api } from '../lib/api.ts';
import { cardStatusLabel, copyStateLabel, d, money, reservationLabel, statusLabel } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { Badge, Input, Select, cx } from './ui.tsx';

type Color = 'slate' | 'green' | 'red' | 'amber' | 'blue';

const LOAN_COLOR: Record<string, Color> = { active: 'blue', returned: 'amber', closed: 'green' };
export function LoanStatusBadge({ status, overdue }: { status: string; overdue?: boolean }) {
  if (overdue && status === 'active') return <Badge color="red">{t('Quá hạn trả')}</Badge>;
  return <Badge color={LOAN_COLOR[status] ?? 'slate'}>{statusLabel(status)}</Badge>;
}

const COPY_COLOR: Record<string, Color> = { available: 'green', on_loan: 'blue', on_hold: 'amber', repair: 'amber', lost: 'red', retired: 'slate', sold: 'slate' };
export function CopyStateBadge({ state }: { state: string }) {
  return <Badge color={COPY_COLOR[state] ?? 'slate'}>{copyStateLabel(state)}</Badge>;
}

const CARD_COLOR: Record<string, Color> = { none: 'slate', active: 'green', expired: 'amber', locked: 'red', blocked: 'red' };
export function CardBadge({ status }: { status: string }) {
  return <Badge color={CARD_COLOR[status] ?? 'slate'}>{cardStatusLabel(status)}</Badge>;
}

const RESV_COLOR: Record<string, Color> = { waiting: 'blue', ready: 'green', fulfilled: 'slate', cancelled: 'slate', expired: 'red' };
export function ReservationBadge({ status }: { status: string }) {
  return <Badge color={RESV_COLOR[status] ?? 'slate'}>{reservationLabel(status)}</Badge>;
}

export function BranchSelect({ value, onChange, all = true }: { value: string; onChange: (v: string) => void; all?: boolean }) {
  const me = useApp((s) => s.me)!;
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api.get<any[]>('/branches') });
  if (me.user.branchId) return null;
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className="w-auto">
      {all && <option value="">{t('Tất cả chi nhánh')}</option>}
      {branches.data
        ?.filter((b) => b.active || b.id === value)
        .map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
    </Select>
  );
}

/** Ô quét mã (máy quét mã vạch gõ mã rồi Enter). Gọi onScan với mã đã cắt khoảng trắng, rồi xóa ô. */
export function ScanInput({ onScan, placeholder, autoFocus = true, busy }: { onScan: (code: string) => void | Promise<void>; placeholder?: string; autoFocus?: boolean; busy?: boolean }) {
  const [v, setV] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!busy && autoFocus) ref.current?.focus();
  }, [busy, autoFocus]);
  return (
    <div className="relative">
      <ScanLine size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <Input
        ref={ref}
        autoFocus={autoFocus}
        className="h-12 pl-10 font-mono text-base"
        placeholder={placeholder ?? t('Quét hoặc gõ mã rồi Enter')}
        value={v}
        disabled={busy}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && v.trim()) {
            const code = v.trim();
            setV('');
            void onScan(code);
          }
        }}
      />
    </div>
  );
}

/** Tìm và chọn bạn đọc theo mã thẻ, tên, SĐT. */
export function ReaderPicker({ onPick, autoFocus }: { onPick: (r: any) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState('');
  const list = useQuery({
    queryKey: ['reader-search', q],
    queryFn: () => api.get<{ items: any[] }>(`/readers?q=${encodeURIComponent(q)}&limit=8`),
    enabled: q.trim().length >= 1,
  });
  const items = list.data?.items ?? [];
  return (
    <div className="relative">
      <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <Input
        autoFocus={autoFocus}
        className="h-12 pl-10 text-base"
        placeholder={t('Quét thẻ hoặc gõ mã thẻ, tên, SĐT bạn đọc')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={async (e) => {
          if (e.key !== 'Enter' || !q.trim()) return;
          try {
            const r = await api.get<any>(`/readers/by-card/${encodeURIComponent(q.trim())}`);
            setQ('');
            onPick(r);
          } catch {
            if (items.length === 1) {
              setQ('');
              onPick(items[0]);
            }
          }
        }}
      />
      {q.trim() && items.length > 0 && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          {items.map((r) => (
            <button
              key={r.id}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-brand-50"
              onClick={() => {
                setQ('');
                onPick(r);
              }}
            >
              <span>
                <span className="font-semibold">{r.name}</span> <span className="font-mono text-xs text-slate-500">{r.code}</span>
                <span className="block text-xs text-slate-500">
                  {r.phone ?? ''} {r.tierName ? `· ${r.tierName}` : ''}
                </span>
              </span>
              <CardBadge status={r.cardStatus} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Thẻ tóm tắt bạn đọc ở quầy. */
export function ReaderCard({ r, className }: { r: any; className?: string }) {
  return (
    <div className={cx('rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-base font-semibold">{r.name}</span> <span className="font-mono text-xs text-slate-500">{r.code}</span>
        </div>
        <CardBadge status={r.cardStatus} />
      </div>
      <div className="mt-1 text-slate-600">
        {r.tierName ? t('Hạng {tier} · hạn thẻ {date}', { tier: r.tierName, date: d(r.cardExpiresAt) }) : t('Chưa cấp thẻ')}
        {' · '}
        {t('Đang mượn {n} cuốn', { n: r.onLoan })}
        {r.debtBalanceMinor + r.unsettledMinor > 0 && <span className="font-semibold text-red-600"> · {t('Còn nợ {amount}', { amount: money(r.debtBalanceMinor + r.unsettledMinor) })}</span>}
      </div>
      {r.blocks?.length > 0 && (
        <ul className="mt-1 list-disc pl-5 text-xs text-red-700">
          {r.blocks.map((b: any) => (
            <li key={b.code}>{tMsg(b.message)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
