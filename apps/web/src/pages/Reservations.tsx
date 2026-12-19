// SPDX-License-Identifier: GPL-3.0-or-later
// Đặt giữ (BR-08): hàng chờ theo đầu sách; sách về được giữ cho người đầu hàng trong số ngày cài đặt.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, X } from 'lucide-react';
import { api, errMsg } from '../lib/api.ts';
import { dt } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { PageHeader, Select, Table } from '../components/ui.tsx';
import { BranchSelect, ReservationBadge } from '../components/library.tsx';
import { requestReason } from '../components/dialogs.tsx';

export default function Reservations() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const qc = useQueryClient();
  const [status, setStatus] = useState('waiting,ready');
  const [branchId, setBranchId] = useState('');
  const list = useQuery({ queryKey: ['reservations', status, branchId], queryFn: () => api.get<any[]>(`/reservations?status=${status}&branchId=${branchId}`) });
  const cancel = async (v: any) => {
    const reason = await requestReason(t('Hủy đặt giữ {title} của {name}', { title: v.titleName, name: v.customerName }));
    if (!reason) return;
    try {
      await api.post(`/reservations/${v.id}/cancel`, { reason });
      toast(t('Đã hủy đặt giữ'));
      for (const k of ['reservations', 'copies', 'dashboard']) void qc.invalidateQueries({ queryKey: [k] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <div>
      <PageHeader title={t('Đặt giữ sách')}>{t('Đặt giữ từ trang Đầu sách khi hết bản trên kệ')}</PageHeader>
      <div data-tour="reservations-filter" className="mb-3 flex flex-wrap gap-2">
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="waiting,ready">{t('Đang chờ và đã giữ sách')}</option>
          <option value="ready">{t('Sách đã về, chờ lấy')}</option>
          <option value="waiting">{t('Đang chờ')}</option>
          <option value="fulfilled,cancelled,expired">{t('Đã kết thúc')}</option>
        </Select>
        <BranchSelect value={branchId} onChange={setBranchId} />
      </div>
      <Table
        tour="reservations-list"
        rows={list.data ?? []}
        rowKey={(v) => v.id}
        columns={[
          { key: 't', header: t('Đầu sách'), primary: true, render: (v) => <span className="font-medium">{v.titleName}</span> },
          {
            key: 'n',
            header: t('Bạn đọc'),
            render: (v) => (
              <span>
                {v.customerName} <span className="font-mono text-xs text-slate-500">{v.cardCode}</span>
                {v.phone && <span className="block text-xs text-slate-500">{v.phone}</span>}
              </span>
            ),
          },
          { key: 'b', header: t('Chi nhánh'), render: (v) => v.branchName },
          { key: 'p', header: t('Thứ tự chờ'), align: 'right', render: (v) => v.position ?? '' },
          { key: 'c', header: t('Ngày đặt'), render: (v) => dt(v.createdAt) },
          { key: 'k', header: t('Bản giữ'), render: (v) => (v.copyCode ? <span className="font-mono">{v.copyCode}{v.shelf ? ` · ${v.shelf}` : ''}</span> : '') },
          { key: 'e', header: t('Giữ đến'), render: (v) => (v.expiresAt ? dt(v.expiresAt) : '') },
          { key: 's', header: t('Trạng thái'), render: (v) => <ReservationBadge status={v.status} /> },
          {
            key: 'x',
            header: '',
            render: (v) =>
              v.status === 'waiting' || v.status === 'ready' ? (
                <span className="flex gap-1">
                  {v.status === 'ready' && can('loans.create') && (
                    <button className="rounded p-1 text-brand-700 hover:bg-brand-50" title={t('Cho mượn')} onClick={() => nav(`/circulation?reader=${v.customerId}`)}>
                      <BookOpen size={16} />
                    </button>
                  )}
                  {can('loans.create') && (
                    <button className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title={t('Hủy đặt giữ')} onClick={() => void cancel(v)}>
                      <X size={16} />
                    </button>
                  )}
                </span>
              ) : null,
          },
        ]}
      />
    </div>
  );
}
