// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết phiếu mượn: từng cuốn (hạn trả, gia hạn, trả), phụ phí, thu chi, quyết toán (BR-07…15).
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bell, CalendarPlus, HandCoins, Plus, Printer, Undo2, X } from 'lucide-react';
import { api, errMsg, newIdemKey } from '../lib/api.ts';
import { chargeLabel, dt, itemStatusLabel, methodLabel, money, paymentKindLabel, returnConditionLabel } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Loading, Modal, MoneyInput, PageHeader, Select, Table } from '../components/ui.tsx';
import { LoanStatusBadge, ReaderCard } from '../components/library.tsx';
import { QrImage } from '../components/QrImage.tsx';
import { requestReason } from '../components/dialogs.tsx';

type Dlg = null | 'return' | 'charge' | 'settle' | 'deposit' | 'payment' | 'deposit_refund' | 'refund';
interface DlgProps {
  r: any;
  onClose: () => void;
  onDone: () => void;
}

export default function LoanDetail() {
  const { id } = useParams();
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['loan', id], queryFn: () => api.get<any>(`/loans/${id}`) });
  const [dlg, setDlg] = useState<Dlg>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const r = q.data;
  if (!r) return <Loading />;
  const refresh = () => {
    setDlg(null);
    setPicked([]);
    for (const k of ['loan', 'loans', 'dashboard', 'shift-current', 'copies', 'reader']) void qc.invalidateQueries({ queryKey: [k] });
  };
  const m = r.money;
  const out = r.items.filter((i: any) => i.status === 'out');
  const sel = picked.length ? picked : out.map((i: any) => i.id);

  const renew = async () => {
    try {
      await api.post(`/loans/${r.id}/renew`, { itemIds: sel });
      toast(t('Đã gia hạn {n} cuốn', { n: sel.length }));
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const voidCharge = async (c: any) => {
    const reason = await requestReason(t('Hủy phụ phí: {name}', { name: c.description }));
    if (!reason) return;
    try {
      await api.post(`/loans/${r.id}/charges/${c.id}/void`, { reason });
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const remind = async () => {
    try {
      await api.post('/reminders/mark', { loanIds: [r.id], channel: 'phone' });
      toast(t('Đã ghi nhận nhắc hạn'));
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title={t('Phiếu mượn {code}', { code: r.code })}
        actions={
          <>
            <Button variant="outline" onClick={() => nav(-1)}>
              <ArrowLeft size={16} /> {t('Quay lại')}
            </Button>
            <Button variant="outline" onClick={() => void printUrl(`/print/loan/${r.id}`)}>
              <Printer size={16} /> {t('In phiếu')}
            </Button>
          </>
        }
      >
        <span className="mr-2">
          <LoanStatusBadge status={r.status} overdue={r.overdue} />
        </span>
        {r.branch.name} · {t('Lập lúc {at} bởi {by}', { at: dt(r.createdAt), by: r.createdBy ?? '' })}
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <ReaderCard r={r.reader} />
          <Card
            tour="loan-items"
            title={t('Sách trong phiếu')}
            actions={
              r.status === 'active' && (
                <>
                  {can('loans.create') && (
                    <Button size="sm" variant="outline" onClick={() => void renew()}>
                      <CalendarPlus size={14} /> {picked.length ? t('Gia hạn {n} cuốn đã chọn', { n: picked.length }) : t('Gia hạn tất cả')}
                    </Button>
                  )}
                  {can('loans.return') && (
                    <Button size="sm" onClick={() => setDlg('return')}>
                      <Undo2 size={14} /> {picked.length ? t('Trả {n} cuốn đã chọn', { n: picked.length }) : t('Trả sách')}
                    </Button>
                  )}
                </>
              )
            }
          >
            <Table
              rows={r.items}
              rowKey={(i: any) => i.id}
              columns={[
                {
                  key: 'x',
                  header: '',
                  render: (i: any) =>
                    i.status === 'out' ? (
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-brand-600"
                        checked={picked.includes(i.id)}
                        onChange={(e) => setPicked((p) => (e.target.checked ? [...p, i.id] : p.filter((x) => x !== i.id)))}
                      />
                    ) : null,
                },
                {
                  key: 'c',
                  header: t('Sách'),
                  primary: true,
                  render: (i: any) => (
                    <span>
                      <span className="font-mono font-semibold">{i.copyCode}</span> · {i.titleName}
                      {i.author && <span className="block text-xs text-slate-500">{i.author}</span>}
                    </span>
                  ),
                },
                {
                  key: 'd',
                  header: t('Hạn trả'),
                  render: (i: any) => (
                    <span className={i.overdueDays > 0 ? 'font-semibold text-red-600' : ''}>
                      {dt(i.dueAt)}
                      {i.overdueDays > 0 && <span className="block text-xs">{t('Quá hạn {n} ngày, phí {fee}', { n: i.overdueDays, fee: money(i.lateFeeNowMinor) })}</span>}
                    </span>
                  ),
                },
                { key: 'r', header: t('Gia hạn'), align: 'center', render: (i: any) => `${i.renewCount}/${i.maxRenewals}` },
                { key: 'f', header: t('Phí thuê'), align: 'right', render: (i: any) => money(i.baseMinor) },
                {
                  key: 's',
                  header: t('Trạng thái'),
                  render: (i: any) =>
                    i.status === 'out' ? (
                      <span>
                        <Badge color="blue">{itemStatusLabel(i.status)}</Badge>
                        {i.renewBlock && <span className="block text-xs text-slate-500">{tMsg(i.renewBlock)}</span>}
                      </span>
                    ) : (
                      <span className="text-xs">
                        <Badge color={i.status === 'lost' ? 'red' : 'green'}>{itemStatusLabel(i.status)}</Badge>
                        <span className="block text-slate-500">
                          {dt(i.returnedAt)} · {returnConditionLabel(i.returnCondition)}
                          {i.returnNote ? ` · ${i.returnNote}` : ''}
                        </span>
                      </span>
                    ),
                },
              ]}
            />
          </Card>
          <Card
            tour="loan-charges"
            title={t('Phụ phí, bồi thường')}
            actions={
              can('loans.return') && (
                <Button size="sm" variant="outline" onClick={() => setDlg('charge')}>
                  <Plus size={14} /> {r.status === 'closed' ? t('Điều chỉnh') : t('Thêm phụ phí')}
                </Button>
              )
            }
          >
            <Table
              rows={r.charges}
              rowKey={(c: any) => c.id}
              empty={t('Chưa có phụ phí')}
              columns={[
                { key: 'k', header: t('Loại'), render: (c: any) => chargeLabel(c.kind) },
                { key: 'd', header: t('Nội dung'), render: (c: any) => <span className={c.voidedAt ? 'line-through text-slate-400' : ''}>{c.description}</span> },
                { key: 'a', header: t('Số tiền'), align: 'right', render: (c: any) => <span className={c.voidedAt ? 'line-through text-slate-400' : ''}>{money(c.amountMinor)}</span> },
                { key: 'b', header: t('Người lập'), render: (c: any) => <span className="text-xs">{c.createdBy} · {dt(c.createdAt)}{c.reason ? ` · ${c.reason}` : ''}{c.voidReason ? ` · ${t('Đã hủy: {reason}', { reason: c.voidReason })}` : ''}</span> },
                {
                  key: 'x',
                  header: '',
                  render: (c: any) =>
                    !c.voidedAt && r.status !== 'closed' && can('loans.return') ? (
                      <button className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title={t('Hủy phụ phí')} onClick={() => void voidCharge(c)}>
                        <X size={14} />
                      </button>
                    ) : null,
                },
              ]}
            />
          </Card>
          <Card title={t('Thu chi')}>
            <Table
              rows={r.payments}
              rowKey={(p: any) => p.id}
              empty={t('Chưa có phiếu thu chi')}
              columns={[
                { key: 'n', header: t('Số phiếu'), render: (p: any) => <span className="font-mono text-xs">{p.docNo}</span> },
                { key: 'k', header: t('Loại'), render: (p: any) => paymentKindLabel(p.kind) },
                { key: 'm', header: t('Hình thức'), render: (p: any) => methodLabel(p.method) },
                { key: 'a', header: t('Số tiền'), align: 'right', render: (p: any) => money(p.amountMinor) },
                { key: 'b', header: t('Người lập'), render: (p: any) => <span className="text-xs">{p.createdBy} · {dt(p.createdAt)}</span> },
              ]}
            />
          </Card>
          <Card title={t('Lịch sử')}>
            <ul className="space-y-1 text-sm">
              {r.events.map((e: any) => (
                <li key={e.id} className="flex gap-3">
                  <span className="w-36 shrink-0 text-xs text-slate-500">{dt(e.createdAt)}</span>
                  <span>
                    {tMsg(e.message)} {e.createdBy && <span className="text-xs text-slate-500">· {e.createdBy}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="space-y-4">
          <Card tour="loan-money" title={t('Tiền')}>
            <div className="space-y-1 text-sm">
              <Row label={t('Phí thuê')} value={m.baseMinor} />
              <Row label={t('Phụ phí, bồi thường')} value={m.chargesMinor} />
              {m.discountMinor > 0 && <Row label={t('Giảm giá')} value={-m.discountMinor} sub={r.discountReason} />}
              <Row label={t('Tổng')} value={m.totalMinor} bold />
              <Row label={t('Đã thanh toán')} value={m.paidMinor} />
              <Row label={t('Còn phải thu')} value={m.balanceMinor} bold red={m.balanceMinor > 0} />
              <Row label={t('Cọc đang giữ')} value={m.depositHeldMinor} />
              {r.depositRequiredMinor > 0 && <Row label={t('Cọc phải thu')} value={r.depositRequiredMinor} />}
            </div>
            <div className="mt-3 grid gap-2">
              {r.status === 'returned' && can('loans.return') && (
                <Button onClick={() => setDlg('settle')}>
                  <HandCoins size={16} /> {t('Quyết toán & đóng phiếu')}
                </Button>
              )}
              {r.status !== 'closed' && can('payments.collect') && m.balanceMinor > 0 && (
                <Button variant="outline" onClick={() => setDlg('payment')}>
                  {t('Thu tiền')}
                </Button>
              )}
              {r.status === 'active' && can('payments.collect') && r.depositRequiredMinor > m.depositHeldMinor && (
                <Button variant="outline" onClick={() => setDlg('deposit')}>
                  {t('Thu cọc')}
                </Button>
              )}
              {r.status === 'returned' && can('payments.refund') && m.depositHeldMinor > 0 && (
                <Button variant="outline" onClick={() => setDlg('deposit_refund')}>
                  {t('Hoàn cọc')}
                </Button>
              )}
              {r.status !== 'closed' && can('payments.refund') && m.balanceMinor < 0 && (
                <Button variant="outline" onClick={() => setDlg('refund')}>
                  {t('Hoàn tiền thừa')}
                </Button>
              )}
              {r.status === 'active' && can('loans.create') && (
                <Button variant="ghost" onClick={() => void remind()}>
                  <Bell size={16} /> {r.remindedAt ? t('Đã nhắc lúc {at}', { at: dt(r.remindedAt) }) : t('Ghi nhận đã nhắc hạn')}
                </Button>
              )}
            </div>
          </Card>
          {r.note && (
            <Card title={t('Ghi chú')}>
              <div className="text-sm">{r.note}</div>
            </Card>
          )}
        </div>
      </div>
      {dlg === 'return' && <ReturnDialog r={r} itemIds={sel} onClose={() => setDlg(null)} onDone={refresh} />}
      {dlg === 'charge' && <ChargeDialog r={r} onClose={() => setDlg(null)} onDone={refresh} />}
      {dlg === 'settle' && <SettleDialog r={r} onClose={() => setDlg(null)} onDone={refresh} />}
      {(dlg === 'deposit' || dlg === 'payment' || dlg === 'deposit_refund' || dlg === 'refund') && <PaymentDialog r={r} kind={dlg} onClose={() => setDlg(null)} onDone={refresh} />}
    </div>
  );
}

function Row({ label, value, bold, red, sub }: { label: string; value: number; bold?: boolean; red?: boolean; sub?: string | null }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? 'font-semibold' : ''} ${red ? 'text-red-600' : ''}`}>
      <span>
        {label}
        {sub && <span className="block text-xs font-normal text-slate-500">{sub}</span>}
      </span>
      <span className="tabular">{money(value)}</span>
    </div>
  );
}

/** Khung hộp thoại thao tác: nút xác nhận + hiển thị lỗi. */
function ActionModal({ title, onClose, onSubmit, okText, children, size = 'md', disabled }: { title: string; onClose: () => void; onSubmit: () => Promise<void>; okText: string; children: ReactNode; size?: 'md' | 'lg' | 'xl'; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      await onSubmit();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size={size}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy} disabled={disabled} onClick={() => void run()}>
            {okText}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {children}
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

function ReturnDialog({ r, itemIds, onClose, onDone }: DlgProps & { itemIds: string[] }) {
  const its: any[] = r.items.filter((i: any) => itemIds.includes(i.id));
  type RLine = { itemId: string; condition: 'ok' | 'damaged' | 'lost'; feeMinor: number | null; note: string };
  const [lines, setLines] = useState<RLine[]>(its.map((i: any) => ({ itemId: i.id, condition: 'ok' as 'ok' | 'damaged' | 'lost', feeMinor: null as number | null, note: '' })));
  const [confirmed, setConfirmed] = useState(false);
  const [key] = useState(newIdemKey);
  const comp = lines.reduce((a, l, k) => a + (l.condition === 'lost' ? (l.feeMinor ?? its[k].replacementMinor) : l.condition === 'damaged' ? (l.feeMinor ?? 0) : 0), 0);
  const late = its.reduce((a: number, i: any) => a + i.lateFeeNowMinor, 0);
  const set = (k: number, p: Partial<(typeof lines)[number]>) => setLines((x) => x.map((l, j) => (j === k ? { ...l, ...p } : l)));
  return (
    <ActionModal
      size="lg"
      title={t('Trả sách phiếu {code}', { code: r.code })}
      okText={t('Nhận lại {n} cuốn', { n: lines.length })}
      onClose={onClose}
      disabled={comp > 0 && !confirmed}
      onSubmit={async () => {
        await api.post(`/loans/${r.id}/return`, {
          items: lines.map((l) => ({ itemId: l.itemId, condition: l.condition, feeMinor: l.condition === 'ok' ? undefined : (l.feeMinor ?? undefined), note: l.note || null })),
          customerConfirmed: confirmed,
          clientKey: key,
        });
        onDone();
      }}
    >
      {its.map((i: any, k: number) => (
        <div key={i.id} className="rounded-lg border border-slate-200 p-3 text-sm">
          <div>
            <span className="font-mono font-semibold">{i.copyCode}</span> · {i.titleName}
            {i.overdueDays > 0 && <span className="ml-2 text-xs font-semibold text-red-600">{t('Quá hạn {n} ngày, phí {fee}', { n: i.overdueDays, fee: money(i.lateFeeNowMinor) })}</span>}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <Select value={lines[k]!.condition} onChange={(e) => set(k, { condition: e.target.value as any, feeMinor: null })}>
              <option value="ok">{t('Bình thường')}</option>
              <option value="damaged">{t('Hư hỏng')}</option>
              <option value="lost">{t('Mất')}</option>
            </Select>
            {lines[k]!.condition !== 'ok' && (
              <>
                <MoneyInput value={lines[k]!.condition === 'lost' ? (lines[k]!.feeMinor ?? i.replacementMinor) : lines[k]!.feeMinor} onChange={(v) => set(k, { feeMinor: v })} placeholder={t('Phí bồi thường')} />
                <Input value={lines[k]!.note} placeholder={t('Mô tả hư hỏng')} onChange={(e) => set(k, { note: e.target.value })} />
              </>
            )}
          </div>
        </div>
      ))}
      <div className="text-sm">
        {t('Phí quá hạn')}: <b>{money(late)}</b>
        {comp > 0 && (
          <>
            {' · '}
            {t('Bồi thường hư hỏng / mất')}: <b>{money(comp)}</b>
          </>
        )}
      </div>
      {comp > 0 && <Checkbox checked={confirmed} onChange={setConfirmed} label={t('Bạn đọc đã đồng ý mức bồi thường')} />}
    </ActionModal>
  );
}

function ChargeDialog({ r, onClose, onDone }: DlgProps) {
  const closed = r.status === 'closed';
  const [kind, setKind] = useState(closed ? 'adjust' : 'damage');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [negative, setNegative] = useState(false);
  const [reason, setReason] = useState('');
  const kinds = closed ? ['adjust'] : ['damage', 'loss', 'other', 'adjust'];
  return (
    <ActionModal
      title={closed ? t('Điều chỉnh sau quyết toán') : t('Thêm phụ phí')}
      okText={t('Lưu')}
      onClose={onClose}
      disabled={!amount || !description.trim() || (kind === 'adjust' && reason.trim().length < 3)}
      onSubmit={async () => {
        await api.post(`/loans/${r.id}/charges`, { kind, description, amountMinor: negative && kind === 'adjust' ? -(amount ?? 0) : (amount ?? 0), reason: reason || null });
        onDone();
      }}
    >
      {closed && <Alert kind="info">{t('Phiếu đã quyết toán: chỉ điều chỉnh qua chứng từ liên kết. Phiếu sẽ mở lại ở trạng thái Đã trả sách để thu / hoàn phần chênh.')}</Alert>}
      <Field label={t('Loại')}>
        <Select value={kind} onChange={(e) => setKind(e.target.value)}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {chargeLabel(k)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('Nội dung')}>
        <Input value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label={t('Số tiền')}>
        <MoneyInput value={amount} onChange={setAmount} />
      </Field>
      {kind === 'adjust' && <Checkbox checked={negative} onChange={setNegative} label={t('Giảm trừ cho bạn đọc (số âm)')} />}
      <Field label={kind === 'adjust' ? t('Lý do (bắt buộc)') : t('Lý do')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function PaymentDialog({ r, kind, onClose, onDone }: DlgProps & { kind: 'deposit' | 'payment' | 'deposit_refund' | 'refund' }) {
  const m = r.money;
  const suggested = kind === 'deposit' ? Math.max(0, r.depositRequiredMinor - m.depositHeldMinor) : kind === 'payment' ? Math.max(0, m.balanceMinor) : kind === 'deposit_refund' ? m.depositHeldMinor : Math.max(0, -m.balanceMinor);
  const [amount, setAmount] = useState<number | null>(suggested || null);
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [key] = useState(newIdemKey);
  const qr = useQuery({
    queryKey: ['vietqr', r.id, amount],
    queryFn: () => api.get<{ payload: string }>(`/loans/${r.id}/vietqr?amount=${amount}`),
    enabled: method === 'bank_transfer' && ['deposit', 'payment'].includes(kind) && !!amount && amount > 0,
    retry: false,
  });
  const title = { deposit: t('Thu tiền cọc'), payment: t('Thu tiền'), deposit_refund: t('Hoàn cọc cho bạn đọc'), refund: t('Hoàn tiền thừa') }[kind];
  return (
    <ActionModal
      title={title}
      okText={t('Lập phiếu')}
      onClose={onClose}
      disabled={!amount || amount <= 0}
      onSubmit={async () => {
        await api.post(`/loans/${r.id}/payments`, { kind, method, amountMinor: amount, note: note || null, idempotencyKey: key });
        onDone();
      }}
    >
      <Field label={t('Số tiền')}>
        <MoneyInput autoFocus value={amount} onChange={setAmount} />
      </Field>
      <Field label={t('Hình thức')}>
        <Select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="cash">{methodLabel('cash')}</option>
          <option value="bank_transfer">{methodLabel('bank_transfer')}</option>
          <option value="card">{methodLabel('card')}</option>
        </Select>
      </Field>
      {qr.data && (
        <div className="flex justify-center">
          <QrImage text={qr.data.payload} size={200} />
        </div>
      )}
      <Field label={t('Ghi chú')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function SettleDialog({ r, onClose, onDone }: DlgProps) {
  const can = useApp((s) => s.can);
  const m = r.money;
  const apply = Math.min(m.depositHeldMinor, Math.max(0, m.balanceMinor));
  const refundDeposit = m.depositHeldMinor - apply;
  const collect = m.balanceMinor - apply;
  const [collectMethod, setCollectMethod] = useState('cash');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [key] = useState(newIdemKey);
  return (
    <ActionModal
      title={t('Quyết toán phiếu {code}', { code: r.code })}
      okText={t('Quyết toán & đóng phiếu')}
      onClose={onClose}
      onSubmit={async () => {
        await api.post(`/loans/${r.id}/settle`, { collectMethod, refundMethod, idempotencyKey: key });
        onDone();
      }}
    >
      <div className="space-y-1 rounded-lg border border-slate-200 p-3 text-sm">
        <Row label={t('Tổng tiền phiếu')} value={m.totalMinor} />
        <Row label={t('Đã thanh toán')} value={m.paidMinor} />
        <Row label={t('Cọc đang giữ')} value={m.depositHeldMinor} />
        <Row label={t('Cấn trừ từ cọc')} value={apply} />
        {refundDeposit > 0 && <Row label={t('Hoàn cọc cho bạn đọc')} value={refundDeposit} bold />}
        {collect > 0 && <Row label={t('Bạn đọc cần trả thêm')} value={collect} bold red />}
        {collect < 0 && <Row label={t('Hoàn tiền thừa cho bạn đọc')} value={-collect} bold />}
      </div>
      {collect > 0 && (
        <Field label={t('Thu phần còn thiếu bằng')}>
          <Select value={collectMethod} onChange={(e) => setCollectMethod(e.target.value)}>
            <option value="cash">{methodLabel('cash')}</option>
            <option value="bank_transfer">{methodLabel('bank_transfer')}</option>
            <option value="card">{methodLabel('card')}</option>
            {can('debt.sell') && <option value="debt">{t('Ghi công nợ bạn đọc')}</option>}
          </Select>
        </Field>
      )}
      {(refundDeposit > 0 || collect < 0) && (
        <Field label={t('Hoàn tiền bằng')}>
          <Select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
            <option value="cash">{methodLabel('cash')}</option>
            <option value="bank_transfer">{methodLabel('bank_transfer')}</option>
          </Select>
        </Field>
      )}
    </ActionModal>
  );
}
