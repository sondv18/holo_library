// SPDX-License-Identifier: GPL-3.0-or-later
// Quầy mượn trả: quét thẻ bạn đọc + quét sách để cho mượn (BR-04…06); quét sách để trả / gia hạn (BR-07, BR-09…11).
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CalendarPlus, Trash2, Undo2 } from 'lucide-react';
import { api, errMsg, newIdemKey } from '../lib/api.ts';
import { dt, money } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Alert, Badge, Button, Card, Checkbox, Field, Input, MoneyInput, PageHeader, Select, Tabs } from '../components/ui.tsx';
import { CopyStateBadge, ReaderCard, ReaderPicker, ScanInput } from '../components/library.tsx';
import { CardIssue } from './Readers.tsx';

export default function Circulation() {
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as 'lend' | 'return') ?? 'lend';
  return (
    <div>
      <PageHeader title={t('Quầy mượn trả')}>{t('Quét thẻ bạn đọc và mã vạch sách bằng máy quét hoặc gõ tay rồi Enter')}</PageHeader>
      <Tabs
        tour="circulation-tabs"
        value={tab}
        onChange={(v) => setSp({ tab: v })}
        items={[
          { value: 'lend', label: t('Cho mượn') },
          { value: 'return', label: t('Trả / gia hạn') },
        ]}
      />
      {tab === 'lend' ? <Lend /> : <Return />}
    </div>
  );
}

function Lend() {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [reader, setReader] = useState<any | null>(null);
  const [copies, setCopies] = useState<any[]>([]);
  const [scanErr, setScanErr] = useState<string | null>(null);
  const [discount, setDiscount] = useState<number | null>(0);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [payNow, setPayNow] = useState(true);
  const [method, setMethod] = useState<'cash' | 'bank_transfer' | 'card'>('cash');
  const [printSlip, setPrintSlip] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [key, setKey] = useState(newIdemKey());
  const [issuing, setIssuing] = useState(false);

  // Mở quầy từ trang bạn đọc: ?reader=<id>
  useEffect(() => {
    const id = sp.get('reader');
    if (id) void api.get(`/readers/${id}`).then(setReader);
  }, [sp]);

  const ids = copies.map((c) => c.id);
  const preview = useQuery({
    queryKey: ['loan-preview', reader?.id, ids.join(',')],
    queryFn: () => api.post<any>('/loans/preview', { customerId: reader.id, copyIds: ids }),
    enabled: !!reader?.tierId && ids.length > 0,
  });
  const p = preview.data;

  const scan = async (code: string) => {
    setScanErr(null);
    try {
      const c = await api.get<any>(`/copies/by-code/${encodeURIComponent(code)}`);
      if (copies.some((x) => x.id === c.id)) return setScanErr(t('Bản {code} đã có trong danh sách', { code: c.code }));
      setCopies((l) => [...l, c]);
    } catch (e) {
      setScanErr(errMsg(e));
    }
  };

  const reset = () => {
    setReader(null);
    setCopies([]);
    setDiscount(0);
    setReason('');
    setNote('');
    setErr(null);
    setKey(newIdemKey());
  };

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const loan = await api.post<any>('/loans', {
        customerId: reader.id,
        copyIds: ids,
        discountMinor: discount ?? 0,
        discountReason: reason || null,
        note: note || null,
        pay: payNow && can('payments.collect') ? { method } : null,
        clientKey: key,
      });
      toast(t('Đã cho mượn {n} cuốn, phiếu {code}', { n: ids.length, code: loan.code }));
      for (const k of ['dashboard', 'loans', 'shift-current', 'copies', 'titles']) void qc.invalidateQueries({ queryKey: [k] });
      if (printSlip) void printUrl(`/print/loan/${loan.id}`);
      reset();
      nav(`/loans/${loan.id}`);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const due = (p?.rentMinor ?? 0) - (discount ?? 0) + (payNow ? (p?.depositMinor ?? 0) : 0);

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-3">
        <Card tour="circ-reader" title={t('1. Bạn đọc')}>
          {reader ? (
            <div className="space-y-2">
              <ReaderCard r={reader} />
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={reset}>
                  {t('Đổi bạn đọc')}
                </Button>
                {can('readers.write') && (
                  <Button variant="outline" size="sm" onClick={() => setIssuing(true)}>
                    {reader.tierId ? t('Gia hạn / đổi hạng thẻ') : t('Cấp thẻ')}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <ReaderPicker autoFocus onPick={setReader} />
          )}
        </Card>
        <Card tour="circ-scan" title={t('2. Quét sách cho mượn')}>
          {!reader ? (
            <div className="text-sm text-slate-400">{t('Chọn bạn đọc trước')}</div>
          ) : !reader.tierId ? (
            <Alert kind="warn">{t('Bạn đọc chưa có thẻ. Cấp thẻ trước khi cho mượn.')}</Alert>
          ) : (
            <div className="space-y-3">
              <ScanInput onScan={scan} placeholder={t('Quét mã vạch sách')} />
              {scanErr && <Alert kind="error">{scanErr}</Alert>}
              <ul className="divide-y divide-slate-100 text-sm">
                {copies.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="font-mono font-semibold">{c.code}</span> · {c.titleName}
                      <span className="block text-xs text-slate-500">
                        {c.author ?? ''} {c.shelf ? `· ${t('Kệ {shelf}', { shelf: c.shelf })}` : ''}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {c.state !== 'available' && <CopyStateBadge state={c.state} />}
                      <button className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={t('Bỏ')} onClick={() => setCopies((l) => l.filter((x) => x.id !== c.id))}>
                        <Trash2 size={16} />
                      </button>
                    </span>
                  </li>
                ))}
                {copies.length === 0 && <li className="py-4 text-center text-slate-400">{t('Chưa quét cuốn nào')}</li>}
              </ul>
            </div>
          )}
        </Card>
      </div>
      <div className="space-y-4 lg:col-span-2">
        <Card tour="circ-confirm" title={t('3. Xác nhận')}>
          {!p ? (
            <div className="text-sm text-slate-400">{preview.isFetching ? t('Đang kiểm tra…') : preview.error ? errMsg(preview.error) : t('Quét sách để xem hạn trả và phí')}</div>
          ) : (
            <div className="space-y-3 text-sm">
              {p.hard.length > 0 && (
                <Alert kind="error">
                  <div className="font-semibold">{t('Không cho mượn được')}</div>
                  <ul className="list-disc pl-5">
                    {p.hard.map((m: string) => (
                      <li key={m}>{tMsg(m)}</li>
                    ))}
                  </ul>
                </Alert>
              )}
              {p.soft.length > 0 && (
                <Alert kind="warn">
                  <div className="font-semibold">{t('Cần quản lý duyệt bằng PIN')}</div>
                  <ul className="list-disc pl-5">
                    {p.soft.map((m: string) => (
                      <li key={m}>{tMsg(m)}</li>
                    ))}
                  </ul>
                </Alert>
              )}
              <div className="flex justify-between">
                <span>{t('Hạn trả')}</span>
                <b>{dt(p.dueAt)}</b>
              </div>
              <div className="flex justify-between">
                <span>{t('Số cuốn sau khi mượn')}</span>
                <b>
                  {p.onLoan + ids.length} / {p.maxLoans}
                </b>
              </div>
              <div className="flex justify-between">
                <span>{t('Phí thuê')}</span>
                <b className="tabular">{money(p.rentMinor)}</b>
              </div>
              {p.depositMinor > 0 && (
                <div className="flex justify-between">
                  <span>{t('Tiền cọc')}</span>
                  <b className="tabular">{money(p.depositMinor)}</b>
                </div>
              )}
              {can('loans.create') && p.rentMinor > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label={t('Giảm giá')}>
                    <MoneyInput value={discount} onChange={setDiscount} />
                  </Field>
                  <Field label={t('Lý do giảm')}>
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} />
                  </Field>
                </div>
              )}
              <Field label={t('Ghi chú')}>
                <Input value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              {can('payments.collect') && (
                <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                  <Checkbox checked={payNow} onChange={setPayNow} label={t('Thu tiền ngay (cọc + phí thuê)')} />
                  {payNow && (
                    <div className="flex items-center gap-2">
                      <Select value={method} onChange={(e) => setMethod(e.target.value as any)}>
                        <option value="cash">{t('Tiền mặt')}</option>
                        <option value="bank_transfer">{t('Chuyển khoản')}</option>
                        <option value="card">{t('Thẻ')}</option>
                      </Select>
                      <span className="whitespace-nowrap text-lg font-bold tabular">{money(Math.max(0, due))}</span>
                    </div>
                  )}
                </div>
              )}
              <Checkbox checked={printSlip} onChange={setPrintSlip} label={t('In phiếu mượn')} />
              {err && <Alert kind="error">{err}</Alert>}
              <Button size="lg" className="w-full" loading={busy} disabled={p.hard.length > 0 || !ids.length || ((discount ?? 0) > 0 && !reason.trim())} onClick={() => void submit()}>
                <BookOpen size={18} /> {t('Cho mượn {n} cuốn', { n: ids.length })}
              </Button>
            </div>
          )}
        </Card>
      </div>
      {issuing && reader && (
        <CardIssue
          reader={reader}
          onClose={() => setIssuing(false)}
          onDone={(r) => {
            setReader(r);
            setIssuing(false);
          }}
        />
      )}
    </div>
  );
}

interface ReturnLine {
  itemId: string;
  condition: 'ok' | 'damaged' | 'lost';
  feeMinor: number | null;
  note: string;
}

function Return() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [loan, setLoan] = useState<any | null>(null);
  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [scanErr, setScanErr] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<any | null>(null);

  const scan = async (code: string) => {
    setScanErr(null);
    setDone(null);
    try {
      const r = await api.get<any>(`/loans/by-copy/${encodeURIComponent(code)}`);
      if (!loan || loan.id !== r.loan.id) {
        setLoan(r.loan);
        setLines([{ itemId: r.item.id, condition: 'ok', feeMinor: null, note: '' }]);
        setConfirmed(false);
      } else if (!lines.some((l) => l.itemId === r.item.id)) {
        setLines((l) => [...l, { itemId: r.item.id, condition: 'ok', feeMinor: null, note: '' }]);
      }
    } catch (e) {
      setScanErr(errMsg(e));
    }
  };

  const items = useMemo(() => new Map<string, any>((loan?.items ?? []).map((i: any) => [i.id, i])), [loan]);
  const lateTotal = lines.reduce((a, l) => a + (items.get(l.itemId)?.lateFeeNowMinor ?? 0), 0);
  const compTotal = lines.reduce((a, l) => a + (l.condition === 'lost' ? (l.feeMinor ?? items.get(l.itemId)?.replacementMinor ?? 0) : l.condition === 'damaged' ? (l.feeMinor ?? 0) : 0), 0);

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<any>(`/loans/${loan.id}/return`, {
        items: lines.map((l) => ({ itemId: l.itemId, condition: l.condition, feeMinor: l.condition === 'ok' ? undefined : (l.feeMinor ?? undefined), note: l.note || null })),
        customerConfirmed: confirmed,
        clientKey: newIdemKey(),
      });
      toast(t('Đã nhận lại {n} cuốn', { n: lines.length }));
      for (const k of ['dashboard', 'loans', 'loan', 'copies', 'reservations']) void qc.invalidateQueries({ queryKey: [k] });
      setDone(r);
      setLoan(null);
      setLines([]);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const renew = async (itemId: string) => {
    setErr(null);
    try {
      const r = await api.post<any>(`/loans/${loan.id}/renew`, { itemIds: [itemId] });
      toast(t('Đã gia hạn, hạn mới {date}', { date: dt(r.items.find((i: any) => i.id === itemId)?.dueAt) }));
      setLoan(r);
      setLines((l) => l.filter((x) => x.itemId !== itemId));
      void qc.invalidateQueries({ queryKey: ['loans'] });
    } catch (e) {
      setErr(errMsg(e));
    }
  };

  const set = (i: number, patch: Partial<ReturnLine>) => setLines((l) => l.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  return (
    <div className="space-y-4">
      <Card tour="return-scan">
        <ScanInput onScan={scan} placeholder={t('Quét mã vạch sách trả hoặc gia hạn')} />
        {scanErr && (
          <div className="mt-2">
            <Alert kind="error">{scanErr}</Alert>
          </div>
        )}
      </Card>
      {done && (
        <Alert kind={done.status === 'closed' ? 'ok' : 'info'}>
          {t('Phiếu {code}', { code: done.code })}: {done.status === 'closed' ? t('đã trả đủ và tự đóng phiếu.') : done.status === 'returned' ? t('đã trả đủ sách, còn khoản cần quyết toán.') : t('còn {n} cuốn đang mượn.', { n: done.outCount })}{' '}
          <button className="font-semibold underline" onClick={() => nav(`/loans/${done.id}`)}>
            {done.status === 'returned' ? t('Quyết toán') : t('Xem phiếu')}
          </button>
        </Alert>
      )}
      {loan && (
        <Card
          title={
            <span>
              {t('Phiếu {code}', { code: loan.code })} · {loan.reader.name} <span className="font-mono text-xs text-slate-500">{loan.reader.code}</span>
            </span>
          }
          actions={
            <Button size="sm" variant="outline" onClick={() => nav(`/loans/${loan.id}`)}>
              {t('Mở phiếu')}
            </Button>
          }
        >
          <div className="space-y-3">
            {lines.map((l, i) => {
              const it = items.get(l.itemId);
              if (!it) return null;
              return (
                <div key={l.itemId} className="rounded-lg border border-slate-200 p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold">{it.copyCode}</span> · {it.titleName}
                      <div className="text-xs text-slate-500">
                        {t('Hạn trả {date}', { date: dt(it.dueAt) })}
                        {it.overdueDays > 0 && <span className="font-semibold text-red-600"> · {t('Quá hạn {n} ngày, phí {fee}', { n: it.overdueDays, fee: money(it.lateFeeNowMinor) })}</span>}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" disabled={!!it.renewBlock} title={it.renewBlock ? tMsg(it.renewBlock) : undefined} onClick={() => void renew(it.id)}>
                        <CalendarPlus size={14} /> {t('Gia hạn')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setLines((x) => x.filter((_, k) => k !== i))}>
                        {t('Bỏ')}
                      </Button>
                    </div>
                  </div>
                  {it.renewBlock && <div className="mt-1 text-xs text-slate-500">{t('Không gia hạn được: {reason}', { reason: tMsg(it.renewBlock) })}</div>}
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <Select value={l.condition} onChange={(e) => set(i, { condition: e.target.value as any, feeMinor: null })}>
                      <option value="ok">{t('Bình thường')}</option>
                      <option value="damaged">{t('Hư hỏng')}</option>
                      <option value="lost">{t('Mất')}</option>
                    </Select>
                    {l.condition !== 'ok' && (
                      <>
                        <MoneyInput value={l.condition === 'lost' ? (l.feeMinor ?? it.replacementMinor) : l.feeMinor} onChange={(v) => set(i, { feeMinor: v })} placeholder={t('Phí bồi thường')} />
                        <Input value={l.note} placeholder={t('Mô tả hư hỏng')} onChange={(e) => set(i, { note: e.target.value })} />
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            {lines.length === 0 && <div className="text-sm text-slate-400">{t('Quét cuốn cần trả')}</div>}
            {loan.items.filter((i: any) => i.status === 'out' && !lines.some((l) => l.itemId === i.id)).length > 0 && (
              <div className="text-xs text-slate-500">
                {t('Còn trong phiếu:')}{' '}
                {loan.items
                  .filter((i: any) => i.status === 'out' && !lines.some((l) => l.itemId === i.id))
                  .map((i: any) => (
                    <button key={i.id} className="mr-2 font-mono underline" onClick={() => setLines((x) => [...x, { itemId: i.id, condition: 'ok', feeMinor: null, note: '' }])}>
                      {i.copyCode}
                    </button>
                  ))}
              </div>
            )}
            {lines.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-3 text-sm">
                <div className="flex justify-between">
                  <span>{t('Phí quá hạn')}</span>
                  <b className="tabular">{money(lateTotal)}</b>
                </div>
                {compTotal > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>{t('Bồi thường hư hỏng / mất')}</span>
                      <b className="tabular">{money(compTotal)}</b>
                    </div>
                    <Checkbox checked={confirmed} onChange={setConfirmed} label={t('Bạn đọc đã đồng ý mức bồi thường')} />
                  </>
                )}
                {err && <Alert kind="error">{err}</Alert>}
                <Button size="lg" className="w-full" loading={busy} disabled={compTotal > 0 && !confirmed} onClick={() => void submit()}>
                  <Undo2 size={18} /> {t('Nhận lại {n} cuốn', { n: lines.length })}
                </Button>
                {loan.overdue && <Badge color="red">{t('Phiếu có sách quá hạn')}</Badge>}
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
