// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách phiếu mượn: lọc trạng thái, quá hạn, sắp đến hạn, chi nhánh, khoảng ngày; xuất Excel.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Download } from 'lucide-react';
import { api, download, errMsg } from '../lib/api.ts';
import { dt, money } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Button, Input, PageHeader, Pager, Select, Table } from '../components/ui.tsx';
import { BranchSelect, LoanStatusBadge } from '../components/library.tsx';

const LIMIT = 50;

export default function Loans() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const status = sp.get('status') ?? '';
  const view = sp.get('view') ?? '';
  const [branchId, setBranchId] = useState('');
  const [offset, setOffset] = useState(0);
  const qs = `q=${encodeURIComponent(q)}&status=${status}&view=${view}&branchId=${branchId}`;
  const list = useQuery({ queryKey: ['loans', qs, offset], queryFn: () => api.get<{ items: any[]; total: number }>(`/loans?${qs}&limit=${LIMIT}&offset=${offset}`) });
  const setFilter = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v);
    else n.delete(k);
    setSp(n);
    setOffset(0);
  };
  return (
    <div>
      <PageHeader
        title={t('Phiếu mượn')}
        actions={
          <>
            <Button variant="outline" onClick={() => void download(`/loans?${qs}&format=xlsx`, 'phieu-muon.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
              <Download size={16} /> {t('Xuất Excel')}
            </Button>
            {can('loans.create') && (
              <Button onClick={() => nav('/circulation')}>
                <BookOpen size={16} /> {t('Quầy mượn trả')}
              </Button>
            )}
          </>
        }
      />
      <div data-tour="loans-filter" className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          className="w-72"
          placeholder={t('Số phiếu, mã thẻ, tên bạn đọc, mã vạch, tên sách…')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
        <Select className="w-auto" value={status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">{t('Mọi trạng thái')}</option>
          <option value="active">{t('Đang mượn')}</option>
          <option value="returned">{t('Đã trả sách, chờ quyết toán')}</option>
          <option value="closed">{t('Đã quyết toán')}</option>
        </Select>
        <Select className="w-auto" value={view} onChange={(e) => setFilter('view', e.target.value)}>
          <option value="">{t('Tất cả')}</option>
          <option value="overdue">{t('Có sách quá hạn')}</option>
          <option value="due_soon">{t('Sắp đến hạn')}</option>
        </Select>
        <BranchSelect value={branchId} onChange={setBranchId} />
      </div>
      <Table
        tour="loans-list"
        rows={list.data?.items ?? []}
        rowKey={(r) => r.id}
        onRow={(r) => nav(`/loans/${r.id}`)}
        columns={[
          { key: 'c', header: t('Số phiếu'), render: (r) => <span className="font-mono font-semibold">{r.code}</span> },
          {
            key: 'n',
            header: t('Bạn đọc'),
            primary: true,
            render: (r) => (
              <span>
                {r.customerName} <span className="font-mono text-xs text-slate-500">{r.cardCode}</span>
              </span>
            ),
          },
          { key: 't', header: t('Sách'), render: (r) => <span className="line-clamp-2 text-xs">{r.titles}</span> },
          { key: 'i', header: t('Chưa trả'), align: 'right', render: (r) => `${r.outCount}/${r.itemCount}` },
          { key: 'b', header: t('Ngày mượn'), render: (r) => dt(r.createdAt) },
          { key: 'd', header: t('Hạn trả'), render: (r) => (r.dueAt ? <span className={r.overdue ? 'font-semibold text-red-600' : ''}>{dt(r.dueAt)}</span> : '—') },
          { key: 'm', header: t('Còn lại'), align: 'right', render: (r) => <span className={r.balanceMinor > 0 ? 'font-semibold text-red-600' : ''}>{money(r.balanceMinor)}</span> },
          { key: 'p', header: t('Cọc giữ'), align: 'right', render: (r) => money(r.depositHeldMinor) },
          { key: 's', header: '', render: (r) => <LoanStatusBadge status={r.status} overdue={r.overdue} /> },
        ]}
      />
      <Pager total={list.data?.total ?? 0} limit={LIMIT} offset={offset} onChange={setOffset} />
    </div>
  );
}
