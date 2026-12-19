// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm kê kho sách (BR-16): mở phiên theo chi nhánh / dãy kệ, quét từng bản, so khớp đủ / thiếu / sai kệ / ngoài danh sách, chốt.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { ClipboardCheck, Download, Plus } from 'lucide-react';
import { api, download, errMsg } from '../lib/api.ts';
import { copyStateLabel, dt, inventoryStatusLabel } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Loading, Modal, PageHeader, Stat, Table, Tabs } from '../components/ui.tsx';
import { BranchSelect, ScanInput } from '../components/library.tsx';
import { requestReason } from '../components/dialogs.tsx';

const RESULT: Record<string, { label: string; color: 'green' | 'amber' | 'red' | 'slate' | 'blue' }> = {
  ok: { label: 'Đúng vị trí', color: 'green' },
  misplaced: { label: 'Sai kệ', color: 'amber' },
  duplicate: { label: 'Đã quét rồi', color: 'slate' },
  on_loan: { label: 'Đang cho mượn, chưa trả', color: 'red' },
  other_branch: { label: 'Thuộc chi nhánh khác', color: 'red' },
  gone: { label: 'Bản đã mất / ngừng / thanh lý', color: 'red' },
  out_of_scope: { label: 'Ngoài dãy kệ đang kiểm', color: 'blue' },
};

export default function Inventory() {
  const [sp, setSp] = useSearchParams();
  const id = sp.get('id');
  return id ? <CountView id={id} onBack={() => setSp({})} /> : <CountList onOpen={(x) => setSp({ id: x })} />;
}

function CountList({ onOpen }: { onOpen: (id: string) => void }) {
  const can = useApp((s) => s.can);
  const [starting, setStarting] = useState(false);
  const list = useQuery({ queryKey: ['inventory'], queryFn: () => api.get<any[]>('/inventory') });
  return (
    <div>
      <PageHeader
        title={t('Kiểm kê kho sách')}
        actions={
          can('inventory.run') && (
            <Button data-tour="inventory-start" onClick={() => setStarting(true)}>
              <Plus size={16} /> {t('Mở phiên kiểm kê')}
            </Button>
          )
        }
      >
        {t('Quét mã vạch từng bản trên kệ; phần mềm so với sổ để tìm sách thiếu, sai kệ')}
      </PageHeader>
      <Table
        tour="inventory-list"
        rows={list.data ?? []}
        rowKey={(k) => k.id}
        onRow={(k) => onOpen(k.id)}
        columns={[
          { key: 'c', header: t('Số phiếu'), render: (k) => <span className="font-mono">{k.code}</span> },
          { key: 'b', header: t('Chi nhánh'), primary: true, render: (k) => `${k.branchName}${k.shelfPrefix ? ` · ${t('kệ {s}*', { s: k.shelfPrefix })}` : ''}` },
          { key: 's', header: t('Bắt đầu'), render: (k) => `${dt(k.startedAt)} · ${k.startedBy}` },
          { key: 'n', header: t('Đã quét'), align: 'right', render: (k) => k.scanned },
          { key: 'r', header: t('Kết quả'), render: (k) => (k.result ? t('Đủ {a} · thiếu {b} · sai kệ {c} · ngoài DS {d}', { a: k.result.found, b: k.result.missing, c: k.result.misplaced, d: k.result.unexpected }) : '') },
          { key: 't', header: t('Trạng thái'), render: (k) => <Badge color={k.status === 'open' ? 'blue' : k.status === 'closed' ? 'green' : 'slate'}>{inventoryStatusLabel(k.status)}</Badge> },
        ]}
      />
      {starting && <StartDialog onClose={() => setStarting(false)} onStarted={onOpen} />}
    </div>
  );
}

function StartDialog({ onClose, onStarted }: { onClose: () => void; onStarted: (id: string) => void }) {
  const me = useApp((s) => s.me)!;
  const qc = useQueryClient();
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api.get<any[]>('/branches') });
  const [branchId, setBranchId] = useState(me.user.branchId ?? '');
  const [prefix, setPrefix] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const bid = branchId || branches.data?.[0]?.id || '';
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const k = await api.post<any>('/inventory', { branchId: bid, shelfPrefix: prefix || null, note: note || null });
      void qc.invalidateQueries({ queryKey: ['inventory'] });
      onStarted(k.id);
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
      title={t('Mở phiên kiểm kê')}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={!bid}>
          {t('Bắt đầu')}
        </Button>
      }
    >
      <div className="space-y-3">
        {!me.user.branchId && (
          <Field label={t('Chi nhánh')}>
            <BranchSelect value={bid} onChange={setBranchId} all={false} />
          </Field>
        )}
        <Field label={t('Chỉ kiểm dãy kệ bắt đầu bằng')} hint={t('Để trống để kiểm toàn bộ chi nhánh')}>
          <Input value={prefix} placeholder="A" onChange={(e) => setPrefix(e.target.value.toUpperCase())} />
        </Field>
        <Field label={t('Ghi chú')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

function CountView({ id, onBack }: { id: string; onBack: () => void }) {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['inventory', id], queryFn: () => api.get<any>(`/inventory/${id}`) });
  const [shelf, setShelf] = useState('');
  const [last, setLast] = useState<any | null>(null);
  const [scanErr, setScanErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'missing' | 'misplaced' | 'unexpected' | 'recent'>('missing');
  const [closing, setClosing] = useState(false);
  const k = q.data;
  if (!k) return <Loading />;
  const open = k.status === 'open' && can('inventory.run');
  const scan = async (code: string) => {
    setScanErr(null);
    try {
      const r = await api.post<any>(`/inventory/${id}/scan`, { code, shelf: shelf || null });
      setLast(r);
      void qc.invalidateQueries({ queryKey: ['inventory', id] });
    } catch (e) {
      setScanErr(errMsg(e));
      setLast(null);
    }
  };
  const cancel = async () => {
    const reason = await requestReason(t('Hủy phiên kiểm kê {code}', { code: k.code }));
    if (!reason) return;
    try {
      await api.post(`/inventory/${id}/cancel`, { reason });
      void qc.invalidateQueries({ queryKey: ['inventory'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const rows = tab === 'recent' ? k.recent : k[tab];
  return (
    <div>
      <PageHeader
        title={t('Kiểm kê {code}', { code: k.code })}
        actions={
          <>
            <Button variant="outline" onClick={onBack}>
              {t('Quay lại')}
            </Button>
            <Button variant="outline" onClick={() => void download(`/inventory/${id}?format=xlsx`, 'kiem-ke.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
              <Download size={16} /> {t('Xuất Excel')}
            </Button>
            {open && (
              <>
                <Button variant="ghost" onClick={() => void cancel()}>
                  {t('Hủy phiên')}
                </Button>
                <Button onClick={() => setClosing(true)}>
                  <ClipboardCheck size={16} /> {t('Chốt kiểm kê')}
                </Button>
              </>
            )}
          </>
        }
      >
        {k.branchName}
        {k.shelfPrefix ? ` · ${t('kệ {s}*', { s: k.shelfPrefix })}` : ''} · {inventoryStatusLabel(k.status)} · {t('Bắt đầu {at}', { at: dt(k.startedAt) })}
      </PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label={t('Theo sổ')} value={k.expectedCount} />
        <Stat label={t('Đã quét')} value={k.scannedCount} />
        <Stat label={t('Đủ')} value={k.found} tone="green" />
        <Stat label={t('Thiếu')} value={k.missing.length} tone={k.missing.length ? 'red' : undefined} />
        <Stat label={t('Sai kệ / ngoài DS')} value={`${k.misplaced.length} / ${k.unexpected.length}`} />
      </div>
      {open && (
        <Card className="mb-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label={t('Kệ đang quét')} hint={t('Nhập kệ để phát hiện sách sai vị trí')}>
              <Input value={shelf} placeholder="A1" onChange={(e) => setShelf(e.target.value.toUpperCase())} />
            </Field>
            <div className="sm:col-span-3">
              <Field label={t('Mã vạch')}>
                <ScanInput onScan={scan} placeholder={t('Quét lần lượt từng bản trên kệ')} />
              </Field>
            </div>
          </div>
          {scanErr && (
            <div className="mt-2">
              <Alert kind="error">{scanErr}</Alert>
            </div>
          )}
          {last && (
            <div className="mt-2 flex items-center gap-2 text-sm">
              <Badge color={RESULT[last.result]?.color ?? 'slate'}>{t(RESULT[last.result]?.label ?? last.result)}</Badge>
              <span className="font-mono font-semibold">{last.copy.code}</span> · {last.copy.titleName}
              {last.copy.shelf && <span className="text-slate-500">· {t('Kệ theo sổ {s}', { s: last.copy.shelf })}</span>}
            </div>
          )}
        </Card>
      )}
      {k.closeNote && (
        <div className="mb-3">
          <Alert kind="info">{k.closeNote}</Alert>
        </div>
      )}
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'missing', label: `${t('Thiếu')} (${k.missing.length})` },
          { value: 'misplaced', label: `${t('Sai kệ')} (${k.misplaced.length})` },
          { value: 'unexpected', label: `${t('Ngoài danh sách')} (${k.unexpected.length})` },
          { value: 'recent', label: t('Vừa quét') },
        ]}
      />
      <Table
        rows={rows}
        rowKey={(l: any) => l.copyId}
        columns={[
          { key: 'c', header: t('Mã vạch'), render: (l: any) => <span className="font-mono">{l.code}</span> },
          { key: 'n', header: t('Tên sách'), primary: true, render: (l: any) => l.titleName },
          { key: 's', header: t('Kệ theo sổ'), render: (l: any) => l.shelf ?? '' },
          { key: 'v', header: t('Kệ khi quét'), render: (l: any) => l.shelfSeen ?? '' },
          { key: 't', header: t('Trạng thái'), render: (l: any) => copyStateLabel(l.state) },
        ]}
      />
      {closing && <CloseDialog k={k} onClose={() => setClosing(false)} />}
    </div>
  );
}

function CloseDialog({ k, onClose }: { k: any; onClose: () => void }) {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const [fix, setFix] = useState(true);
  const [lost, setLost] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post(`/inventory/${k.id}/close`, { fixShelves: fix, markMissingLost: lost, reason });
      toast(t('Đã chốt kiểm kê'));
      for (const x of ['inventory', 'copies', 'titles']) void qc.invalidateQueries({ queryKey: [x] });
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
      title={t('Chốt kiểm kê {code}', { code: k.code })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={reason.trim().length < 3}>
          {t('Chốt')}
        </Button>
      }
    >
      <div className="space-y-3 text-sm">
        <div>{t('Đủ {a} · thiếu {b} · sai kệ {c} · ngoài DS {d}', { a: k.found, b: k.missing.length, c: k.misplaced.length, d: k.unexpected.length })}</div>
        <Checkbox checked={fix} onChange={setFix} label={t('Cập nhật kệ theo vị trí quét được cho bản sai kệ')} />
        <Checkbox checked={lost} disabled={!can('catalog.write')} onChange={setLost} label={t('Đánh dấu đã mất các bản thiếu')} />
        <div className="text-xs text-slate-500">{t('Bản đã báo mất mà quét thấy sẽ tự chuyển lại lên kệ.')}</div>
        <Field label={t('Ghi chú / lý do *')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}
