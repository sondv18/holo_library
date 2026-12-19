// SPDX-License-Identifier: GPL-3.0-or-later
// Bản sách (BR-02, BR-17, BR-18): mã vạch, vị trí kệ, trạng thái; in nhãn, chuyển kệ / chi nhánh, sửa, ngừng, thanh lý.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Download, MoveRight, Printer, Search } from 'lucide-react';
import { api, download, errMsg, newIdemKey } from '../lib/api.ts';
import { conditionLabel, dt, money } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Alert, Button, Field, Input, Modal, MoneyInput, PageHeader, Select, Table } from '../components/ui.tsx';
import { BranchSelect, CopyStateBadge } from '../components/library.tsx';

export default function Copies() {
  const can = useApp((s) => s.can);
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const [state, setState] = useState('');
  const [shelf, setShelf] = useState('');
  const [branchId, setBranchId] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [moving, setMoving] = useState(false);
  const view = sp.get('id');
  const qs = `q=${encodeURIComponent(q)}&state=${state}&shelf=${encodeURIComponent(shelf)}&branchId=${branchId}`;
  const list = useQuery({ queryKey: ['copies', qs], queryFn: () => api.get<any[]>(`/copies?${qs}`) });
  const rows = list.data ?? [];
  const allPicked = rows.length > 0 && rows.every((r) => picked.includes(r.id));
  return (
    <div>
      <PageHeader
        title={t('Bản sách & kệ')}
        actions={
          <>
            <Button variant="outline" onClick={() => void download(`/copies?${qs}&format=xlsx`, 'ban-sach.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
              <Download size={16} /> {t('Xuất Excel')}
            </Button>
            <Button data-tour="copies-labels" variant="outline" disabled={!picked.length} onClick={() => void printUrl(`/print/labels?ids=${picked.join(',')}`)}>
              <Printer size={16} /> {t('In nhãn ({n})', { n: picked.length })}
            </Button>
            {can('catalog.write') && (
              <Button disabled={!picked.length} onClick={() => setMoving(true)}>
                <MoveRight size={16} /> {t('Chuyển vị trí ({n})', { n: picked.length })}
              </Button>
            )}
          </>
        }
      >
        {t('Đầu sách mới và số bản thêm ở trang Đầu sách')}
      </PageHeader>
      <div data-tour="copies-filter" className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="w-72 pl-9" placeholder={t('Mã vạch, tên sách…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Input className="w-28" placeholder={t('Kệ')} value={shelf} onChange={(e) => setShelf(e.target.value.toUpperCase())} />
        <Select className="w-auto" value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">{t('Mọi trạng thái')}</option>
          <option value="available">{t('Trên kệ')}</option>
          <option value="on_loan">{t('Đang cho mượn')}</option>
          <option value="on_hold">{t('Giữ chờ bạn đọc')}</option>
          <option value="repair">{t('Đang sửa')}</option>
          <option value="lost">{t('Đã mất')}</option>
          <option value="retired">{t('Ngừng lưu hành')}</option>
          <option value="sold">{t('Đã thanh lý')}</option>
        </Select>
        <BranchSelect value={branchId} onChange={setBranchId} />
      </div>
      <Table
        tour="copies-list"
        rows={rows}
        rowKey={(r) => r.id}
        onRow={(r) => setSp({ id: r.id })}
        columns={[
          {
            key: 'x',
            header: <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={allPicked} onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.id) : [])} />,
            render: (r) => (
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-600"
                checked={picked.includes(r.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))}
              />
            ),
          },
          { key: 'c', header: t('Mã vạch'), render: (r) => <span className="font-mono font-semibold">{r.code}</span> },
          { key: 'n', header: t('Tên sách'), primary: true, render: (r) => <span>{r.titleName}</span> },
          { key: 'b', header: t('Chi nhánh'), render: (r) => r.branchName },
          { key: 's', header: t('Kệ'), render: (r) => r.shelf ?? '' },
          { key: 'd', header: t('Tình trạng'), render: (r) => conditionLabel(r.condition) },
          { key: 'l', header: t('Lượt mượn'), align: 'right', render: (r) => r.loanCount },
          { key: 't', header: t('Trạng thái'), render: (r) => <CopyStateBadge state={r.state} /> },
        ]}
      />
      {moving && (
        <MoveDialog
          ids={picked}
          onClose={() => setMoving(false)}
          onDone={() => {
            setMoving(false);
            setPicked([]);
          }}
        />
      )}
      {view && <CopyDetail id={view} onClose={() => setSp({})} />}
    </div>
  );
}

function MoveDialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const me = useApp((s) => s.me)!;
  const [shelf, setShelf] = useState('');
  const [branchId, setBranchId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post('/copies/move', { copyIds: ids, shelf: shelf || null, branchId: branchId || null, reason });
      toast(t('Đã chuyển {n} bản sách', { n: ids.length }));
      void qc.invalidateQueries({ queryKey: ['copies'] });
      onDone();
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
      title={t('Chuyển vị trí {n} bản sách', { n: ids.length })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={(!shelf.trim() && !branchId) || reason.trim().length < 3}>
          {t('Chuyển')}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label={t('Kệ mới')}>
          <Input autoFocus value={shelf} placeholder="B2" onChange={(e) => setShelf(e.target.value.toUpperCase())} />
        </Field>
        {!me.user.branchId && (
          <Field label={t('Chuyển sang chi nhánh')} hint={t('Chỉ bản đang trên kệ mới chuyển chi nhánh được')}>
            <BranchSelect value={branchId} onChange={setBranchId} />
          </Field>
        )}
        <Field label={t('Lý do *')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

function CopyDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['copy', id], queryFn: () => api.get<any>(`/copies/${id}`) });
  const hist = useQuery({ queryKey: ['copy-history', id], queryFn: () => api.get<any[]>(`/copies/${id}/history`) });
  const [mode, setMode] = useState<null | 'edit' | 'state' | 'sell'>(null);
  const c = q.data;
  const refresh = () => {
    setMode(null);
    for (const k of ['copy', 'copy-history', 'copies', 'titles', 'title']) void qc.invalidateQueries({ queryKey: [k] });
  };
  const gone = c && ['lost', 'retired', 'sold'].includes(c.state);
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={c ? `${c.code} · ${c.titleName}` : t('Bản sách')}
      footer={
        c && (
          <>
            <Button variant="outline" onClick={() => void printUrl(`/print/labels?ids=${c.id}`)}>
              <Printer size={16} /> {t('In nhãn')}
            </Button>
            {can('catalog.write') && c.state !== 'sold' && (
              <>
                <Button variant="outline" onClick={() => setMode('edit')}>
                  {t('Sửa')}
                </Button>
                {!['on_loan', 'on_hold'].includes(c.state) && (
                  <Button variant="outline" onClick={() => setMode('state')}>
                    {t('Đổi trạng thái')}
                  </Button>
                )}
                {can('payments.collect') && !['on_loan', 'on_hold'].includes(c.state) && (
                  <Button variant="danger" onClick={() => setMode('sell')}>
                    {t('Thanh lý')}
                  </Button>
                )}
              </>
            )}
          </>
        )
      }
    >
      {c && (
        <div className="space-y-4">
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <span className="text-slate-500">{t('Trạng thái')}:</span> <CopyStateBadge state={c.state} />
            </div>
            <div>
              <span className="text-slate-500">{t('Chi nhánh')}:</span> {c.branchName}
            </div>
            <div>
              <span className="text-slate-500">{t('Kệ')}:</span> {c.shelf ?? '—'}
            </div>
            <div>
              <span className="text-slate-500">{t('Tình trạng')}:</span> {conditionLabel(c.condition)}
            </div>
            <div>
              <span className="text-slate-500">{t('Giá nhập')}:</span> {money(c.purchaseCostMinor)}
            </div>
            <div>
              <span className="text-slate-500">{t('Lượt mượn')}:</span> {c.loanCount}
            </div>
            {c.holdFor && (
              <div className="sm:col-span-3">
                <Alert kind="warn">{t('Đang giữ cho bạn đọc đặt trước: {name}', { name: c.holdFor })}</Alert>
              </div>
            )}
            {gone && (
              <div className="sm:col-span-3">
                <Alert kind="info">{t('Bản sách không còn lưu hành')}</Alert>
              </div>
            )}
          </div>
          <div>
            <div className="mb-2 font-semibold">{t('Lịch sử bản sách')}</div>
            <ul className="max-h-72 space-y-1 overflow-y-auto text-sm">
              {hist.data?.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="w-36 shrink-0 text-xs text-slate-500">{dt(e.createdAt)}</span>
                  <span>
                    {tMsg(e.message)} {e.createdBy && <span className="text-xs text-slate-500">· {e.createdBy}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {mode === 'edit' && c && <EditCopy c={c} onClose={() => setMode(null)} onDone={refresh} />}
      {mode === 'state' && c && <StateDialog c={c} onClose={() => setMode(null)} onDone={refresh} />}
      {mode === 'sell' && c && <SellDialog c={c} onClose={() => setMode(null)} onDone={refresh} />}
    </Modal>
  );
}

function EditCopy({ c, onClose, onDone }: { c: any; onClose: () => void; onDone: () => void }) {
  const [code, setCode] = useState(c.code);
  const [shelf, setShelf] = useState(c.shelf ?? '');
  const [condition, setCondition] = useState(c.condition);
  const [cost, setCost] = useState<number | null>(c.purchaseCostMinor);
  const [note, setNote] = useState(c.note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.put(`/copies/${c.id}`, { titleId: c.titleId, branchId: c.branchId, code, shelf: shelf || null, condition, purchaseCostMinor: cost, note: note || null });
      toast(t('Đã lưu bản sách'));
      onDone();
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
      title={t('Sửa bản sách {code}', { code: c.code })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={!code.trim()}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label={t('Mã vạch')} hint={t('Dùng khi dán lại nhãn có sẵn của thư viện')}>
          <Input className="font-mono" value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
        <Field label={t('Kệ')}>
          <Input value={shelf} onChange={(e) => setShelf(e.target.value.toUpperCase())} />
        </Field>
        <Field label={t('Tình trạng')}>
          <Select value={condition} onChange={(e) => setCondition(e.target.value)}>
            <option value="new">{t('Mới')}</option>
            <option value="good">{t('Tốt')}</option>
            <option value="fair">{t('Khá')}</option>
            <option value="worn">{t('Cũ')}</option>
          </Select>
        </Field>
        <Field label={t('Giá nhập')}>
          <MoneyInput value={cost} onChange={setCost} />
        </Field>
        <Field label={t('Ghi chú')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

function StateDialog({ c, onClose, onDone }: { c: any; onClose: () => void; onDone: () => void }) {
  const [state, setState] = useState(c.state === 'available' ? 'repair' : 'available');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post(`/copies/${c.id}/state`, { state, reason });
      toast(t('Đã cập nhật trạng thái'));
      onDone();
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
      title={t('Đổi trạng thái {code}', { code: c.code })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={reason.trim().length < 3}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label={t('Trạng thái mới')}>
          <Select value={state} onChange={(e) => setState(e.target.value)}>
            <option value="available">{t('Trên kệ')}</option>
            <option value="repair">{t('Đang sửa')}</option>
            <option value="retired">{t('Ngừng lưu hành')}</option>
          </Select>
        </Field>
        <Field label={t('Lý do *')}>
          <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

function SellDialog({ c, onClose, onDone }: { c: any; onClose: () => void; onDone: () => void }) {
  const [price, setPrice] = useState<number | null>(null);
  const [method, setMethod] = useState<'cash' | 'bank_transfer' | 'card'>('cash');
  const [buyer, setBuyer] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [key] = useState(newIdemKey);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<any>(`/copies/${c.id}/sell`, { priceMinor: price ?? 0, method, buyer: buyer || null, reason, idempotencyKey: key });
      toast(t('Đã thanh lý, phiếu {code}', { code: r.docNo }));
      onDone();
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
      title={t('Thanh lý {code}', { code: c.code })}
      footer={
        <Button variant="danger" onClick={() => void submit()} loading={busy} disabled={price === null || reason.trim().length < 3}>
          {t('Thanh lý')}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label={t('Giá bán')}>
          <MoneyInput autoFocus value={price} onChange={setPrice} />
        </Field>
        <Field label={t('Hình thức')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as any)}>
            <option value="cash">{t('Tiền mặt')}</option>
            <option value="bank_transfer">{t('Chuyển khoản')}</option>
            <option value="card">{t('Thẻ')}</option>
          </Select>
        </Field>
        <Field label={t('Người mua')}>
          <Input value={buyer} onChange={(e) => setBuyer(e.target.value)} />
        </Field>
        <Field label={t('Lý do *')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <div className="text-xs text-slate-500">{t('Cần có ca đang mở. Tiền thanh lý được cộng vào ca.')}</div>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}
