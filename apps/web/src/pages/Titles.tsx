// SPDX-License-Identifier: GPL-3.0-or-later
// Danh mục đầu sách (BR-01): ISBN, tác giả, thể loại, NXB, giá bìa, phí thuê, cọc; số bản, đang mượn, người chờ.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { BookmarkPlus, Download, Plus } from 'lucide-react';
import { CATEGORY_SUGGESTIONS } from '@library/shared';
import { api, download, errMsg, newIdemKey } from '../lib/api.ts';
import { dt, money } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Alert, Badge, Button, Checkbox, Field, Input, Modal, MoneyInput, PageHeader, Pager, Select, Table, Textarea } from '../components/ui.tsx';
import { BranchSelect, CopyStateBadge, ReaderPicker, ReservationBadge } from '../components/library.tsx';

const LIMIT = 50;

export default function Titles() {
  const can = useApp((s) => s.can);
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [active, setActive] = useState('1');
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState<any | 'new' | null>(null);
  const view = sp.get('id');
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api.get<string[]>('/titles/categories') });
  const qs = `q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&active=${active}`;
  const list = useQuery({ queryKey: ['titles', qs, offset], queryFn: () => api.get<{ items: any[]; total: number }>(`/titles?${qs}&limit=${LIMIT}&offset=${offset}`) });
  return (
    <div>
      <PageHeader
        title={t('Đầu sách')}
        actions={
          <>
            <Button variant="outline" onClick={() => void download(`/titles?${qs}&format=xlsx`, 'dau-sach.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
              <Download size={16} /> {t('Xuất Excel')}
            </Button>
            {can('catalog.write') && (
              <Button data-tour="titles-add" onClick={() => setEdit('new')}>
                <Plus size={16} /> {t('Thêm đầu sách')}
              </Button>
            )}
          </>
        }
      />
      <div data-tour="titles-filter" className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          className="w-72"
          placeholder={t('Tên sách, tác giả, ISBN, mã…')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
        <Select className="w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{t('Mọi thể loại')}</option>
          {cats.data?.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Select className="w-auto" value={active} onChange={(e) => setActive(e.target.value)}>
          <option value="1">{t('Đang cho mượn')}</option>
          <option value="0">{t('Ngừng cho mượn')}</option>
          <option value="">{t('Tất cả')}</option>
        </Select>
      </div>
      <Table
        tour="titles-list"
        rows={list.data?.items ?? []}
        rowKey={(r) => r.id}
        onRow={(r) => setSp({ id: r.id })}
        columns={[
          { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
          {
            key: 'n',
            header: t('Tên sách'),
            primary: true,
            render: (r) => (
              <span>
                <span className="font-medium">{r.name}</span>
                <span className="block text-xs text-slate-500">{[r.author, r.publisher, r.publishYear].filter(Boolean).join(' · ')}</span>
              </span>
            ),
          },
          { key: 'i', header: t('ISBN'), render: (r) => <span className="font-mono text-xs">{r.isbn ?? ''}</span> },
          { key: 'g', header: t('Thể loại'), render: (r) => r.category ?? '' },
          { key: 'f', header: t('Phí thuê'), align: 'right', render: (r) => money(r.rentFeeMinor) },
          { key: 'a', header: t('Trên kệ'), align: 'right', render: (r) => <span className={r.available ? 'font-semibold text-emerald-700' : 'text-slate-400'}>{r.available}</span> },
          { key: 'o', header: t('Đang mượn'), align: 'right', render: (r) => r.onLoan },
          { key: 'w', header: t('Người chờ'), align: 'right', render: (r) => (r.waiting ? <Badge color="amber">{r.waiting}</Badge> : '') },
          { key: 's', header: t('Số bản'), align: 'right', render: (r) => r.copies },
        ]}
      />
      <Pager total={list.data?.total ?? 0} limit={LIMIT} offset={offset} onChange={setOffset} />
      {edit && <TitleForm title={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={(x) => edit === 'new' && setSp({ id: x.id })} />}
      {view && (
        <TitleDetail
          id={view}
          onClose={() => setSp({})}
          onEdit={(x) => {
            setSp({});
            setEdit(x);
          }}
        />
      )}
    </div>
  );
}

function TitleForm({ title, onClose, onSaved }: { title: any | null; onClose: () => void; onSaved?: (x: any) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    code: title?.code ?? '',
    isbn: title?.isbn ?? '',
    name: title?.name ?? '',
    author: title?.author ?? '',
    category: title?.category ?? '',
    publisher: title?.publisher ?? '',
    language: title?.language ?? '',
    description: title?.description ?? '',
  });
  const [year, setYear] = useState<string>(title?.publishYear ? String(title.publishYear) : '');
  const [price, setPrice] = useState<number | null>(title?.priceMinor ?? 0);
  const [rent, setRent] = useState<number | null>(title?.rentFeeMinor ?? 0);
  const [deposit, setDeposit] = useState<number | null>(title?.depositMinor ?? 0);
  const [active, setActive] = useState<boolean>(title?.active ?? true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const body = {
        code: f.code.trim() || null,
        isbn: f.isbn.trim() || null,
        name: f.name,
        author: f.author || null,
        category: f.category || null,
        publisher: f.publisher || null,
        language: f.language || null,
        description: f.description || null,
        publishYear: /^\d{4}$/.test(year) ? Number(year) : null,
        priceMinor: price ?? 0,
        rentFeeMinor: rent ?? 0,
        depositMinor: deposit ?? 0,
        active,
      };
      const saved = title ? await api.put(`/titles/${title.id}`, body) : await api.post('/titles', body);
      toast(t('Đã lưu đầu sách'));
      for (const k of ['titles', 'title', 'categories']) void qc.invalidateQueries({ queryKey: [k] });
      onSaved?.(saved);
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      tour="title-form"
      open
      size="lg"
      onClose={onClose}
      title={title ? t('Sửa đầu sách: {name}', { name: title.name }) : t('Thêm đầu sách')}
      footer={
        <Button onClick={() => void save()} loading={busy} disabled={!f.name.trim()}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Tên sách *')} className="sm:col-span-3">
          <Input autoFocus value={f.name} onChange={set('name')} />
        </Field>
        <Field label={t('ISBN')} hint={t('10 hoặc 13 số, có thể quét mã vạch trên bìa')}>
          <Input value={f.isbn} onChange={set('isbn')} className="font-mono" />
        </Field>
        <Field label={t('Mã đầu sách')} hint={t('Để trống để tự sinh')}>
          <Input value={f.code} onChange={set('code')} className="font-mono" />
        </Field>
        <Field label={t('Thể loại')}>
          <Input list="cat-suggest" value={f.category} onChange={set('category')} />
          <datalist id="cat-suggest">
            {CATEGORY_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label={t('Tác giả')} className="sm:col-span-2">
          <Input value={f.author} onChange={set('author')} />
        </Field>
        <Field label={t('Ngôn ngữ')}>
          <Input value={f.language} onChange={set('language')} />
        </Field>
        <Field label={t('Nhà xuất bản')} className="sm:col-span-2">
          <Input value={f.publisher} onChange={set('publisher')} />
        </Field>
        <Field label={t('Năm xuất bản')}>
          <Input value={year} inputMode="numeric" maxLength={4} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label={t('Giá bìa')} hint={t('Mức bồi thường khi mất, trần phí quá hạn')}>
          <MoneyInput value={price} onChange={setPrice} />
        </Field>
        <Field label={t('Phí thuê mỗi lượt')} hint={t('0 = cho mượn miễn phí')}>
          <MoneyInput value={rent} onChange={setRent} />
        </Field>
        <Field label={t('Cọc mỗi cuốn')} hint={t('Thu khi hạng thẻ yêu cầu cọc')}>
          <MoneyInput value={deposit} onChange={setDeposit} />
        </Field>
        <Field label={t('Mô tả')} className="sm:col-span-3">
          <Textarea rows={2} value={f.description} onChange={set('description')} />
        </Field>
        <Checkbox checked={active} onChange={setActive} label={t('Đang cho mượn')} />
        {err && (
          <div className="sm:col-span-3">
            <Alert kind="error">{err}</Alert>
          </div>
        )}
      </div>
    </Modal>
  );
}

function TitleDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (x: any) => void }) {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [adding, setAdding] = useState(false);
  const [reserving, setReserving] = useState(false);
  const q = useQuery({ queryKey: ['title', id], queryFn: () => api.get<any>(`/titles/${id}`) });
  const copies = useQuery({ queryKey: ['copies', 'title', id], queryFn: () => api.get<any[]>(`/copies?titleId=${id}`) });
  const resv = useQuery({ queryKey: ['reservations', 'title', id], queryFn: () => api.get<any[]>(`/reservations?titleId=${id}&status=waiting,ready`) });
  const x = q.data;
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={x ? `${x.name} (${x.code})` : t('Đầu sách')}
      footer={
        x && (
          <>
            {can('catalog.write') && (
              <Button variant="outline" onClick={() => onEdit(x)}>
                {t('Sửa thông tin')}
              </Button>
            )}
            {can('loans.create') && x.available === 0 && (
              <Button variant="outline" onClick={() => setReserving(true)}>
                <BookmarkPlus size={16} /> {t('Đặt giữ cho bạn đọc')}
              </Button>
            )}
            {can('catalog.write') && (
              <Button onClick={() => setAdding(true)}>
                <Plus size={16} /> {t('Thêm bản sách')}
              </Button>
            )}
          </>
        )
      }
    >
      {x && (
        <div className="space-y-4">
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <span className="text-slate-500">{t('Tác giả')}:</span> {x.author ?? '—'}
            </div>
            <div>
              <span className="text-slate-500">{t('ISBN')}:</span> <span className="font-mono">{x.isbn ?? '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">{t('Thể loại')}:</span> {x.category ?? '—'}
            </div>
            <div>
              <span className="text-slate-500">{t('Nhà xuất bản')}:</span> {[x.publisher, x.publishYear].filter(Boolean).join(', ') || '—'}
            </div>
            <div>
              <span className="text-slate-500">{t('Giá bìa')}:</span> {money(x.priceMinor)}
            </div>
            <div>
              <span className="text-slate-500">{t('Phí thuê / cọc')}:</span> {money(x.rentFeeMinor)} / {money(x.depositMinor)}
            </div>
            <div>
              <span className="text-slate-500">{t('Lượt mượn')}:</span> {x.loanCount}
            </div>
            {!x.active && (
              <div>
                <Badge color="slate">{t('Ngừng cho mượn')}</Badge>
              </div>
            )}
          </div>
          {x.description && <div className="text-sm text-slate-600">{x.description}</div>}
          <div>
            <div className="mb-2 font-semibold">{t('Bản sách ({n})', { n: copies.data?.length ?? 0 })}</div>
            <Table
              rows={copies.data ?? []}
              rowKey={(c) => c.id}
              onRow={(c) => nav(`/copies?id=${c.id}`)}
              columns={[
                { key: 'c', header: t('Mã vạch'), render: (c) => <span className="font-mono">{c.code}</span> },
                { key: 'b', header: t('Chi nhánh'), render: (c) => c.branchName },
                { key: 's', header: t('Kệ'), render: (c) => c.shelf ?? '' },
                { key: 'n', header: t('Lượt mượn'), align: 'right', render: (c) => c.loanCount },
                { key: 't', header: t('Trạng thái'), render: (c) => <CopyStateBadge state={c.state} /> },
              ]}
            />
          </div>
          <div>
            <div className="mb-2 font-semibold">{t('Hàng chờ đặt giữ ({n})', { n: resv.data?.length ?? 0 })}</div>
            <Table
              rows={resv.data ?? []}
              rowKey={(v) => v.id}
              empty={t('Không có người chờ')}
              columns={[
                { key: 'p', header: '#', render: (v) => v.position ?? '' },
                { key: 'n', header: t('Bạn đọc'), render: (v) => `${v.customerName} (${v.cardCode})` },
                { key: 'c', header: t('Ngày đặt'), render: (v) => dt(v.createdAt) },
                { key: 'e', header: t('Giữ đến'), render: (v) => (v.expiresAt ? dt(v.expiresAt) : '') },
                { key: 's', header: '', render: (v) => <ReservationBadge status={v.status} /> },
              ]}
            />
          </div>
        </div>
      )}
      {adding && x && <AddCopies title={x} onClose={() => setAdding(false)} />}
      {reserving && x && <ReserveDialog title={x} onClose={() => setReserving(false)} />}
    </Modal>
  );
}

function AddCopies({ title, onClose }: { title: any; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useApp((s) => s.me)!;
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api.get<any[]>('/branches') });
  const [branchId, setBranchId] = useState(me.user.branchId ?? '');
  const [qty, setQty] = useState('1');
  const [shelf, setShelf] = useState('');
  const [condition, setCondition] = useState('new');
  const [cost, setCost] = useState<number | null>(null);
  const [printLabels, setPrintLabels] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const bid = branchId || branches.data?.[0]?.id || '';
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ ids: string[] }>('/copies/bulk', { titleId: title.id, branchId: bid, quantity: Number(qty), shelf: shelf || null, condition, purchaseCostMinor: cost });
      toast(t('Đã thêm {n} bản sách', { n: r.ids.length }));
      for (const k of ['copies', 'title', 'titles']) void qc.invalidateQueries({ queryKey: [k] });
      if (printLabels) void printUrl(`/print/labels?ids=${r.ids.join(',')}`);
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
      title={t('Thêm bản sách: {name}', { name: title.name })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={!bid || !(Number(qty) >= 1)}>
          {t('Thêm')}
        </Button>
      }
    >
      <div className="space-y-3">
        {!me.user.branchId && (
          <Field label={t('Chi nhánh')}>
            <Select value={bid} onChange={(e) => setBranchId(e.target.value)}>
              {branches.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Số bản')}>
            <Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label={t('Kệ')}>
            <Input value={shelf} placeholder="A1" onChange={(e) => setShelf(e.target.value.toUpperCase())} />
          </Field>
          <Field label={t('Tình trạng')}>
            <Select value={condition} onChange={(e) => setCondition(e.target.value)}>
              <option value="new">{t('Mới')}</option>
              <option value="good">{t('Tốt')}</option>
              <option value="fair">{t('Khá')}</option>
              <option value="worn">{t('Cũ')}</option>
            </Select>
          </Field>
          <Field label={t('Giá nhập / bản')}>
            <MoneyInput value={cost} onChange={setCost} />
          </Field>
        </div>
        <Checkbox checked={printLabels} onChange={setPrintLabels} label={t('In nhãn mã vạch sau khi thêm')} />
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

/** BR-08: đặt giữ đầu sách đang hết bản trên kệ. */
export function ReserveDialog({ title, onClose }: { title: any; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useApp((s) => s.me)!;
  const [reader, setReader] = useState<any | null>(null);
  const [branchId, setBranchId] = useState(me.user.branchId ?? '');
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api.get<any[]>('/branches') });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [key] = useState(newIdemKey);
  const bid = branchId || branches.data?.[0]?.id || '';
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post('/reservations', { titleId: title.id, customerId: reader.id, branchId: bid, clientKey: key });
      toast(t('Đã đặt giữ cho {name}', { name: reader.name }));
      for (const k of ['reservations', 'title', 'titles']) void qc.invalidateQueries({ queryKey: [k] });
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
      onClose={onClose}
      title={t('Đặt giữ: {name}', { name: title.name })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={!reader || !bid}>
          {t('Đặt giữ')}
        </Button>
      }
    >
      <div className="space-y-3">
        {reader ? (
          <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 text-sm">
            <span>
              <b>{reader.name}</b> <span className="font-mono text-xs">{reader.code}</span>
            </span>
            <Button size="sm" variant="ghost" onClick={() => setReader(null)}>
              {t('Đổi')}
            </Button>
          </div>
        ) : (
          <ReaderPicker autoFocus onPick={setReader} />
        )}
        {!me.user.branchId && (
          <Field label={t('Nhận sách tại chi nhánh')}>
            <BranchSelect value={bid} onChange={setBranchId} all={false} />
          </Field>
        )}
        <div className="text-xs text-slate-500">{t('Khi có bản được trả, sách được giữ cho người đầu hàng chờ trong số ngày cài đặt; quá hạn lấy thì chuyển cho người kế tiếp.')}</div>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}
