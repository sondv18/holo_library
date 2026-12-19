// SPDX-License-Identifier: GPL-3.0-or-later
// Bạn đọc: hồ sơ, thẻ (cấp / gia hạn / đổi hạng, thu phí thường niên — BR-03), khóa thẻ (BR-04), công nợ.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { BookOpen, Download, HandCoins, IdCard, Lock, Plus, Printer, Unlock } from 'lucide-react';
import { api, download, errMsg, newIdemKey } from '../lib/api.ts';
import { cardFeeKindLabel, d, dt, methodLabel, money } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Alert, Button, Checkbox, Field, Input, Modal, MoneyInput, PageHeader, Pager, Select, Table, Tabs, Textarea } from '../components/ui.tsx';
import { CardBadge, LoanStatusBadge, ReaderCard, ReservationBadge } from '../components/library.tsx';

const LIMIT = 50;

export default function Readers() {
  const can = useApp((s) => s.can);
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [tierId, setTierId] = useState('');
  const [onlyDebt, setOnlyDebt] = useState(false);
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState<any | 'new' | null>(null);
  const view = sp.get('id');
  const tiers = useQuery({ queryKey: ['tiers'], queryFn: () => api.get<any[]>('/tiers') });
  const qs = `q=${encodeURIComponent(q)}&${status === 'expiring' ? 'expiringDays=30' : `status=${status}`}&tierId=${tierId}&onlyDebt=${onlyDebt ? 1 : 0}`;
  const list = useQuery({
    queryKey: ['readers', qs, offset],
    queryFn: () => api.get<{ items: any[]; total: number }>(`/readers?${qs}&limit=${LIMIT}&offset=${offset}`),
  });
  return (
    <div>
      <PageHeader
        title={t('Bạn đọc & thẻ')}
        actions={
          <>
            <Button variant="outline" onClick={() => void download(`/readers?${qs}&format=xlsx`, 'ban-doc.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
              <Download size={16} /> {t('Xuất Excel')}
            </Button>
            {can('readers.write') && (
              <Button data-tour="readers-add" onClick={() => setEdit('new')}>
                <Plus size={16} /> {t('Thêm bạn đọc')}
              </Button>
            )}
          </>
        }
      />
      <div data-tour="readers-filter" className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          className="w-72"
          placeholder={t('Mã thẻ, tên, SĐT, giấy tờ…')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('Mọi trạng thái thẻ')}</option>
          <option value="active">{t('Đang hiệu lực')}</option>
          <option value="expired">{t('Hết hạn')}</option>
          <option value="locked">{t('Đang khóa')}</option>
          <option value="none">{t('Chưa có thẻ')}</option>
          <option value="expiring">{t('Sắp hết hạn (30 ngày)')}</option>
        </Select>
        <Select className="w-auto" value={tierId} onChange={(e) => setTierId(e.target.value)}>
          <option value="">{t('Mọi hạng thẻ')}</option>
          {tiers.data?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
        <Checkbox checked={onlyDebt} onChange={setOnlyDebt} label={t('Chỉ bạn đọc đang nợ')} />
      </div>
      <Table
        tour="readers-list"
        rows={list.data?.items ?? []}
        rowKey={(r) => r.id}
        onRow={(r) => setSp({ id: r.id })}
        columns={[
          { key: 'c', header: t('Mã thẻ'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
          { key: 'n', header: t('Bạn đọc'), primary: true, render: (r) => <span className="font-medium">{r.name}</span> },
          { key: 'p', header: t('SĐT'), render: (r) => r.phone ?? '' },
          { key: 'o', header: t('Trường / cơ quan'), render: (r) => r.organization ?? '' },
          { key: 't', header: t('Hạng thẻ'), render: (r) => r.tierName ?? '—' },
          { key: 'e', header: t('Hạn thẻ'), render: (r) => d(r.cardExpiresAt) },
          { key: 's', header: t('Trạng thái'), render: (r) => <CardBadge status={r.cardStatus} /> },
          { key: 'l', header: t('Đang mượn'), align: 'right', render: (r) => r.onLoan },
          { key: 'd', header: t('Đang nợ'), align: 'right', render: (r) => <span className={r.debtBalanceMinor > 0 ? 'font-bold text-red-600' : ''}>{money(r.debtBalanceMinor)}</span> },
        ]}
      />
      <Pager total={list.data?.total ?? 0} limit={LIMIT} offset={offset} onChange={setOffset} />
      {edit && <ReaderForm reader={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={(r) => edit === 'new' && setSp({ id: r.id })} />}
      {view && (
        <ReaderDetail
          id={view}
          onClose={() => setSp({})}
          onEdit={(r) => {
            setSp({});
            setEdit(r);
          }}
        />
      )}
    </div>
  );
}

export function ReaderForm({ reader, onClose, onSaved }: { reader: any | null; onClose: () => void; onSaved?: (r: any) => void }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const [f, setF] = useState({
    name: reader?.name ?? '',
    phone: reader?.phone ?? '',
    email: reader?.email ?? '',
    idNo: reader?.idNo ?? '',
    address: reader?.address ?? '',
    organization: reader?.organization ?? '',
    note: reader?.note ?? '',
    active: reader?.active ?? true,
  });
  const [birthYear, setBirthYear] = useState<string>(reader?.birthYear ? String(reader.birthYear) : '');
  const [opening, setOpening] = useState<number | null>(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const body: any = {
        ...f,
        phone: f.phone || null,
        email: f.email || null,
        idNo: f.idNo || null,
        address: f.address || null,
        organization: f.organization || null,
        note: f.note || null,
        birthYear: /^\d{4}$/.test(birthYear) ? Number(birthYear) : null,
      };
      if (!reader && opening && can('debt.sell')) body.openingDebtMinor = opening;
      const saved = reader ? await api.put(`/readers/${reader.id}`, body) : await api.post('/readers', body);
      toast(t('Đã lưu bạn đọc'));
      onSaved?.(saved);
      void qc.invalidateQueries({ queryKey: ['readers'] });
      void qc.invalidateQueries({ queryKey: ['reader'] });
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal
      tour="reader-form"
      open
      onClose={onClose}
      title={reader ? t('Sửa bạn đọc: {name}', { name: reader.name }) : t('Thêm bạn đọc')}
      footer={
        <Button onClick={() => void save()} loading={busy} disabled={!f.name.trim()}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Họ tên *')} className="sm:col-span-2">
          <Input autoFocus value={f.name} onChange={set('name')} />
        </Field>
        <Field label={t('Số điện thoại')}>
          <Input value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label={t('Email')}>
          <Input type="email" value={f.email} onChange={set('email')} />
        </Field>
        <Field label={t('Năm sinh')}>
          <Input value={birthYear} inputMode="numeric" maxLength={4} onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label={t('Số CCCD / thẻ học sinh')}>
          <Input value={f.idNo} onChange={set('idNo')} />
        </Field>
        <Field label={t('Trường / lớp / cơ quan')} className="sm:col-span-2">
          <Input value={f.organization} onChange={set('organization')} />
        </Field>
        <Field label={t('Địa chỉ')} className="sm:col-span-2">
          <Input value={f.address} onChange={set('address')} />
        </Field>
        {!reader && can('debt.sell') && (
          <Field label={t('Nợ đầu kỳ (nếu bạn đọc đang nợ từ trước)')} className="sm:col-span-2">
            <MoneyInput value={opening} onChange={setOpening} />
          </Field>
        )}
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Textarea rows={2} value={f.note} onChange={set('note')} />
        </Field>
        {reader && <Checkbox checked={f.active} onChange={(v) => setF({ ...f, active: v })} label={t('Đang hoạt động')} />}
        {err && (
          <div className="sm:col-span-2">
            <Alert kind="error">{err}</Alert>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** BR-03: cấp / gia hạn / đổi hạng thẻ, thu phí thường niên vào ca. */
export function CardIssue({ reader, onClose, onDone }: { reader: any; onClose: () => void; onDone?: (r: any) => void }) {
  const qc = useQueryClient();
  const tiers = useQuery({ queryKey: ['tiers'], queryFn: () => api.get<any[]>('/tiers') });
  const active = (tiers.data ?? []).filter((x) => x.active);
  const [tierId, setTierId] = useState<string>(reader.tierId ?? '');
  const [method, setMethod] = useState<'cash' | 'bank_transfer' | 'card'>('cash');
  const [print, setPrint] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [key] = useState(newIdemKey());
  const tier = active.find((x) => x.id === tierId) ?? null;
  const kind = !reader.tierId ? 'issue' : reader.tierId === tierId ? 'renew' : 'change';
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<any>(`/readers/${reader.id}/card`, { tierId, method, idempotencyKey: key });
      toast(t('{kind}: hạn thẻ mới {date}', { kind: cardFeeKindLabel(r.kind), date: d(r.expiresAt) }));
      for (const k of ['reader', 'readers', 'reader-fees', 'shift-current']) void qc.invalidateQueries({ queryKey: [k] });
      if (print && r.feeMinor > 0) void printUrl(`/print/card-fee/${r.feeId}?reader=${reader.id}`);
      onDone?.(r.reader);
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={t('Thẻ bạn đọc: {name}', { name: reader.name })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={!tier}>
          {cardFeeKindLabel(kind)}
        </Button>
      }
    >
      <div className="space-y-3 text-sm">
        {reader.tierId && <div>{t('Hạng hiện tại {tier}, hạn thẻ {date}', { tier: reader.tierName, date: d(reader.cardExpiresAt) })}</div>}
        <Field label={t('Hạng thẻ')}>
          <Select value={tierId} onChange={(e) => setTierId(e.target.value)}>
            <option value="">{t('Chọn hạng thẻ')}</option>
            {active.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {money(x.annualFeeMinor)} / {t('{n} tháng', { n: x.cardMonths })}
              </option>
            ))}
          </Select>
        </Field>
        {tier && (
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            {t('Mượn tối đa {n} cuốn, {days} ngày mỗi lượt, gia hạn {r} lần, phí quá hạn {fee} / cuốn / ngày', {
              n: tier.maxLoans,
              days: tier.loanDays,
              r: tier.maxRenewals,
              fee: money(tier.lateDayFeeMinor),
            })}
            {tier.depositRequired ? ` · ${t('Thu cọc khi mượn')}` : ''}
          </div>
        )}
        {tier && tier.annualFeeMinor > 0 && (
          <>
            <Field label={t('Hình thức thu {amount}', { amount: money(tier.annualFeeMinor) })}>
              <Select value={method} onChange={(e) => setMethod(e.target.value as any)}>
                <option value="cash">{t('Tiền mặt')}</option>
                <option value="bank_transfer">{t('Chuyển khoản')}</option>
                <option value="card">{t('Thẻ')}</option>
              </Select>
            </Field>
            <Checkbox checked={print} onChange={setPrint} label={t('In phiếu thu')} />
            <div className="text-xs text-slate-500">{t('Cần có ca đang mở để thu phí thẻ.')}</div>
          </>
        )}
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

const LEDGER_TYPE: Record<string, string> = { loan_debt: 'Ghi nợ phiếu mượn', debt_payment: 'Thu nợ', opening: 'Nợ đầu kỳ', adjust: 'Điều chỉnh' };

function ReaderDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (r: any) => void }) {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [tab, setTab] = useState<'loans' | 'reservations' | 'fees' | 'ledger'>('loans');
  const [paying, setPaying] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [locking, setLocking] = useState(false);
  const r = useQuery({ queryKey: ['reader', id], queryFn: () => api.get<any>(`/readers/${id}`) });
  const loans = useQuery({ queryKey: ['loans', 'reader', id], queryFn: () => api.get<{ items: any[] }>(`/loans?customerId=${id}&limit=200`), enabled: tab === 'loans' && can('loans.read') });
  const resv = useQuery({ queryKey: ['reservations', 'reader', id], queryFn: () => api.get<any[]>(`/reservations?customerId=${id}`), enabled: tab === 'reservations' });
  const fees = useQuery({ queryKey: ['reader-fees', id], queryFn: () => api.get<any[]>(`/readers/${id}/card-fees`), enabled: tab === 'fees' });
  const ledger = useQuery({ queryKey: ['reader-ledger', id], queryFn: () => api.get<any[]>(`/readers/${id}/ledger`), enabled: tab === 'ledger' });
  const x = r.data;
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={x ? `${x.name} (${x.code})` : t('Bạn đọc')}
      footer={
        x && (
          <div className="flex flex-wrap justify-end gap-2">
            {can('readers.write') && (
              <Button variant="outline" onClick={() => onEdit(x)}>
                {t('Sửa thông tin')}
              </Button>
            )}
            {can('readers.lock') && (
              <Button variant="outline" onClick={() => setLocking(true)}>
                {x.locked ? <Unlock size={16} /> : <Lock size={16} />} {x.locked ? t('Mở khóa thẻ') : t('Khóa thẻ')}
              </Button>
            )}
            {can('readers.write') && (
              <Button variant="outline" onClick={() => setIssuing(true)}>
                <IdCard size={16} /> {x.tierId ? t('Gia hạn / đổi hạng thẻ') : t('Cấp thẻ')}
              </Button>
            )}
            {can('debt.collect') && x.debtBalanceMinor > 0 && (
              <Button variant="outline" onClick={() => setPaying(true)}>
                <HandCoins size={16} /> {t('Thu nợ')}
              </Button>
            )}
            {can('loans.create') && x.tierId && (
              <Button onClick={() => nav(`/circulation?reader=${x.id}`)}>
                <BookOpen size={16} /> {t('Cho mượn')}
              </Button>
            )}
          </div>
        )
      }
    >
      {x && (
        <>
          <ReaderCard r={x} className="mb-3" />
          <div className="mb-4 grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <span className="text-slate-500">{t('SĐT')}:</span> {x.phone ?? '—'}
            </div>
            <div>
              <span className="text-slate-500">{t('Email')}:</span> {x.email ?? '—'}
            </div>
            <div>
              <span className="text-slate-500">{t('Trường / cơ quan')}:</span> {x.organization ?? '—'}
            </div>
            {x.locked && (
              <div className="sm:col-span-3">
                <Alert kind="error">{t('Thẻ bị khóa lúc {at}: {reason}', { at: dt(x.lockedAt), reason: x.lockReason ?? '' })}</Alert>
              </div>
            )}
          </div>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'loans', label: t('Phiếu mượn') },
              { value: 'reservations', label: t('Đặt giữ') },
              { value: 'fees', label: t('Phí thẻ') },
              { value: 'ledger', label: t('Sổ công nợ') },
            ]}
          />
          {tab === 'loans' && (
            <Table
              rows={loans.data?.items ?? []}
              rowKey={(l) => l.id}
              onRow={(l) => nav(`/loans/${l.id}`)}
              columns={[
                { key: 'c', header: t('Số phiếu'), render: (l) => <span className="font-mono">{l.code}</span> },
                { key: 't', header: t('Sách'), render: (l) => <span className="text-xs">{l.titles}</span> },
                { key: 'b', header: t('Ngày mượn'), render: (l) => dt(l.createdAt) },
                { key: 'd', header: t('Hạn trả'), render: (l) => (l.dueAt ? dt(l.dueAt) : '—') },
                { key: 'm', header: t('Còn lại'), align: 'right', render: (l) => money(l.balanceMinor) },
                { key: 's', header: '', render: (l) => <LoanStatusBadge status={l.status} overdue={l.overdue} /> },
              ]}
            />
          )}
          {tab === 'reservations' && (
            <Table
              rows={resv.data ?? []}
              rowKey={(v) => v.id}
              columns={[
                { key: 't', header: t('Đầu sách'), render: (v) => v.titleName },
                { key: 'c', header: t('Ngày đặt'), render: (v) => dt(v.createdAt) },
                { key: 'p', header: t('Thứ tự chờ'), align: 'right', render: (v) => v.position ?? '' },
                { key: 'e', header: t('Giữ đến'), render: (v) => (v.expiresAt ? dt(v.expiresAt) : '') },
                { key: 's', header: '', render: (v) => <ReservationBadge status={v.status} /> },
              ]}
            />
          )}
          {tab === 'fees' && (
            <Table
              rows={fees.data ?? []}
              rowKey={(f) => f.id}
              columns={[
                { key: 'd', header: t('Số phiếu'), render: (f) => <span className="font-mono text-xs">{f.docNo}</span> },
                { key: 'a', header: t('Thời gian'), render: (f) => dt(f.createdAt) },
                { key: 'k', header: t('Loại'), render: (f) => cardFeeKindLabel(f.kind) },
                { key: 't', header: t('Hạng thẻ'), render: (f) => f.tierName },
                { key: 'm', header: t('Hình thức'), render: (f) => methodLabel(f.method) },
                { key: 'v', header: t('Số tiền'), align: 'right', render: (f) => money(f.amountMinor) },
                { key: 'e', header: t('Hạn thẻ mới'), render: (f) => d(f.expiresTo) },
                {
                  key: 'p',
                  header: '',
                  render: (f) =>
                    f.amountMinor > 0 ? (
                      <button className="text-slate-500 hover:text-brand-700" title={t('In phiếu thu')} onClick={() => void printUrl(`/print/card-fee/${f.id}?reader=${id}`)}>
                        <Printer size={14} />
                      </button>
                    ) : null,
                },
              ]}
            />
          )}
          {tab === 'ledger' && (
            <Table
              rows={ledger.data ?? []}
              rowKey={(e) => e.id}
              columns={[
                { key: 't', header: t('Thời gian'), render: (e) => dt(e.createdAt) },
                { key: 'k', header: t('Loại'), render: (e) => t(LEDGER_TYPE[e.type] ?? e.type) },
                { key: 'd', header: t('Chứng từ'), render: (e) => <span className="font-mono text-xs">{e.docNo}</span> },
                { key: 'a', header: t('Phát sinh'), align: 'right', render: (e) => <span className={e.amountMinor > 0 ? 'text-red-600' : 'text-emerald-600'}>{(e.amountMinor > 0 ? '+' : '') + money(e.amountMinor)}</span> },
                { key: 'b', header: t('Dư nợ'), align: 'right', render: (e) => <b>{money(e.balanceMinor)}</b> },
                { key: 'n', header: t('Ghi chú'), render: (e) => <span className="text-xs">{e.note ?? ''}</span> },
                {
                  key: 'p',
                  header: '',
                  render: (e) =>
                    e.sourceType === 'debt_payment' ? (
                      <button className="text-slate-500 hover:text-brand-700" title={t('In phiếu thu')} onClick={() => void printUrl(`/print/debt/${e.sourceId}`)}>
                        <Printer size={14} />
                      </button>
                    ) : null,
                },
              ]}
            />
          )}
        </>
      )}
      {paying && x && <DebtPayment reader={x} onClose={() => setPaying(false)} />}
      {issuing && x && <CardIssue reader={x} onClose={() => setIssuing(false)} />}
      {locking && x && <LockCard reader={x} onClose={() => setLocking(false)} />}
    </Modal>
  );
}

function LockCard({ reader, onClose }: { reader: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post(`/readers/${reader.id}/lock`, { locked: !reader.locked, reason });
      toast(reader.locked ? t('Đã mở khóa thẻ') : t('Đã khóa thẻ'));
      void qc.invalidateQueries({ queryKey: ['reader'] });
      void qc.invalidateQueries({ queryKey: ['readers'] });
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={reader.locked ? t('Mở khóa thẻ') : t('Khóa thẻ')}
      footer={
        <Button variant={reader.locked ? 'primary' : 'danger'} onClick={() => void submit()} loading={busy} disabled={reason.trim().length < 3}>
          {t('Xác nhận')}
        </Button>
      }
    >
      <div className="space-y-3">
        {!reader.locked && <div className="text-sm text-slate-600">{t('Thẻ bị khóa không mượn, gia hạn, đặt giữ được, kể cả khi quản lý duyệt.')}</div>}
        <Field label={t('Lý do *')}>
          <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

function DebtPayment({ reader, onClose }: { reader: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState<number | null>(reader.debtBalanceMinor);
  const [method, setMethod] = useState<'cash' | 'bank_transfer'>('cash');
  const [note, setNote] = useState('');
  const [print, setPrint] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [key] = useState(newIdemKey());
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<any>(`/readers/${reader.id}/debt-payments`, { amountMinor: amount, method, note: note || null }, { headers: { 'Idempotency-Key': key } });
      toast(t('Đã thu {amount} · còn nợ {balance}', { amount: money(amount), balance: money(r.balanceMinor) }));
      for (const k of ['reader', 'reader-ledger', 'readers', 'shift-current']) void qc.invalidateQueries({ queryKey: [k] });
      if (print) void printUrl(`/print/debt/${r.id}`);
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={t('Thu nợ: {name}', { name: reader.name })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={!amount || amount > reader.debtBalanceMinor}>
          {t('Xác nhận thu')}
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="text-sm">
          {t('Đang nợ:')} <b className="text-red-600">{money(reader.debtBalanceMinor)}</b>
        </div>
        <Field label={t('Số tiền thu')}>
          <MoneyInput autoFocus value={amount} onChange={setAmount} className="h-12 text-xl" />
        </Field>
        <Field label={t('Hình thức')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as any)}>
            <option value="cash">{t('Tiền mặt')}</option>
            <option value="bank_transfer">{t('Chuyển khoản')}</option>
          </Select>
        </Field>
        <Field label={t('Ghi chú')}>
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Checkbox checked={print} onChange={setPrint} label={t('In phiếu thu')} />
        <div className="text-xs text-slate-500">{t('Cần có ca đang mở. Tiền mặt thu nợ được cộng vào két của ca.')}</div>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}
