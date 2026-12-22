// SPDX-License-Identifier: GPL-3.0-or-later
// Nhắc hạn trả (BR-19): cuốn sắp đến hạn và quá hạn, gọi / nhắn bạn đọc rồi ghi nhận đã nhắc.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Download } from 'lucide-react';
import { api, download, errMsg } from '../lib/api.ts';
import { dt } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Input, PageHeader, Select, Table } from '../components/ui.tsx';
import { BranchSelect } from '../components/library.tsx';

export default function Reminders() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const qc = useQueryClient();
  const [days, setDays] = useState('2');
  const [branchId, setBranchId] = useState('');
  const [channel, setChannel] = useState('phone');
  const [picked, setPicked] = useState<string[]>([]);
  const qs = `days=${Number(days) || 0}&branchId=${branchId}`;
  const list = useQuery({ queryKey: ['reminders', qs], queryFn: () => api.get<any[]>(`/reminders?${qs}`) });
  const rows = list.data ?? [];
  const mark = async () => {
    try {
      const loanIds = [...new Set(rows.filter((r) => picked.includes(r.itemId)).map((r) => r.loanId))];
      await api.post('/reminders/mark', { loanIds, channel });
      toast(t('Đã ghi nhận nhắc {n} phiếu', { n: loanIds.length }));
      setPicked([]);
      void qc.invalidateQueries({ queryKey: ['reminders'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <div>
      <PageHeader
        title={t('Nhắc hạn trả')}
        actions={
          <>
            <Button data-tour="reminders-export" variant="outline" onClick={() => void download(`/reminders?${qs}&format=xlsx`, 'nhac-han.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
              <Download size={16} /> {t('Xuất Excel')}
            </Button>
            {can('loans.create') && (
              <Button data-tour="reminders-mark" disabled={!picked.length} onClick={() => void mark()}>
                <Bell size={16} /> {t('Ghi nhận đã nhắc ({n})', { n: picked.length })}
              </Button>
            )}
          </>
        }
      >
        {t('Danh sách sách quá hạn và sắp đến hạn để gọi điện, nhắn tin bạn đọc')}
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm" data-tour="reminders-filter">
        <span>{t('Đến hạn trong')}</span>
        <Input className="w-20" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} />
        <span>{t('ngày tới')}</span>
        <BranchSelect value={branchId} onChange={setBranchId} />
        <Select className="w-auto" value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="phone">{t('Gọi điện')}</option>
          <option value="sms">{t('Tin nhắn SMS')}</option>
          <option value="zalo">Zalo</option>
          <option value="email">{t('Email')}</option>
          <option value="other">{t('Khác')}</option>
        </Select>
      </div>
      <Table
        tour="reminders-list"
        rows={rows}
        rowKey={(r) => r.itemId}
        onRow={(r) => nav(`/loans/${r.loanId}`)}
        columns={[
          {
            key: 'x',
            header: <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={rows.length > 0 && picked.length === rows.length} onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.itemId) : [])} />,
            render: (r) => (
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-600"
                checked={picked.includes(r.itemId)}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.itemId] : p.filter((x) => x !== r.itemId)))}
              />
            ),
          },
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
          { key: 'p', header: t('Liên hệ'), render: (r) => <span className="text-xs">{[r.phone, r.email].filter(Boolean).join(' · ')}</span> },
          { key: 'c', header: t('Sách'), render: (r) => <span>{r.copyCode} · {r.titleName}</span> },
          { key: 'l', header: t('Số phiếu'), render: (r) => <span className="font-mono text-xs">{r.loanCode}</span> },
          { key: 'd', header: t('Hạn trả'), render: (r) => <span className={r.overdueDays > 0 ? 'font-semibold text-red-600' : ''}>{dt(r.dueAt)}</span> },
          { key: 'o', header: t('Quá hạn'), align: 'right', render: (r) => (r.overdueDays > 0 ? <Badge color="red">{t('{n} ngày', { n: r.overdueDays })}</Badge> : '') },
          { key: 'r', header: t('Đã nhắc'), render: (r) => (r.remindedAt ? dt(r.remindedAt) : '') },
        ]}
      />
    </div>
  );
}
