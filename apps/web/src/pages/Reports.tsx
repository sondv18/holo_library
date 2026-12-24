// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo (BR-20): sách phổ biến, theo thể loại, đang mượn, quá hạn, doanh thu theo ngày, phí thẻ, thanh lý, công nợ; dòng tiền.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { api, download, errMsg } from '../lib/api.ts';
import { cardFeeKindLabel, d, dt, methodLabel, money, monthStartIso, paymentKindLabel, todayIso } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { t, viDates } from '../lib/i18n.ts';
import { DateRange, rangeQs, type Range } from '../components/DateRange.tsx';
import { Button, Card, PageHeader, Stat, Table, Tabs } from '../components/ui.tsx';
import { BranchSelect } from '../components/library.tsx';

type Kind = 'popular' | 'categories' | 'on-loan' | 'overdue' | 'revenue' | 'card-fees' | 'sales' | 'debts';

export default function Reports() {
  const [kind, setKind] = useState<Kind>('popular');
  const [range, setRange] = useState<Range>({ from: monthStartIso(), to: todayIso() });
  const [branchId, setBranchId] = useState('');
  const qs = `${rangeQs(range)}${branchId ? `&branchId=${branchId}` : ''}`;
  const summary = useQuery({ queryKey: ['report-summary', qs], queryFn: () => api.get<any>(`/reports/summary?${qs}`) });
  const data = useQuery({ queryKey: ['report', kind, qs], queryFn: () => api.get<any[]>(`/reports/${kind}?${qs}`) });
  const exp = (format: 'xlsx' | 'csv') => download(`/reports/${kind}?${qs}&format=${format}`, `bao-cao.${format}`).catch((e) => toast(errMsg(e), 'error'));
  const s = summary.data;
  const rows = data.data ?? [];
  const noRange = kind === 'on-loan' || kind === 'overdue' || kind === 'debts';

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Báo cáo')}
        actions={
          <>
            <Button data-tour="reports-export" variant="outline" onClick={() => void exp('xlsx')}>
              <FileSpreadsheet size={16} /> Excel
            </Button>
            <Button variant="outline" onClick={() => void exp('csv')}>
              <FileText size={16} /> CSV
            </Button>
          </>
        }
      >
        {t('Doanh thu phiếu mượn ghi nhận khi bạn đọc trả đủ sách: phí thuê + phí quá hạn + bồi thường − giảm giá. Phí thẻ và thanh lý ghi nhận khi thu.')}
      </PageHeader>
      <div data-tour="reports-filter" className="flex flex-wrap items-center gap-3">
        <DateRange value={range} onChange={setRange} />
        <BranchSelect value={branchId} onChange={setBranchId} />
      </div>
      {/* Khung luôn có từ lúc vào màn (module Hướng dẫn chỉ vào đây cả khi số liệu đang tải) */}
      <div data-tour="reports-stats" className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-4">
        {s ? (
          <>
            <Stat label={t('Lượt mượn')} value={s.borrows} sub={t('{n} phiếu đã trả đủ', { n: s.loans })} />
            <Stat
              label={t('Doanh thu phiếu mượn')}
              value={money(s.loanRevenueMinor)}
              sub={t('Phí thuê {a} · quá hạn {b} · bồi thường {c} · giảm {d}', { a: money(s.rentMinor), b: money(s.lateMinor), c: money(s.compensationMinor), d: money(s.discountMinor) })}
            />
            <Stat label={t('Phí thẻ · thanh lý')} value={money(s.cardFeeMinor + s.salesMinor)} sub={t('{a} thẻ · {b} bản thanh lý', { a: s.cardFeeCount, b: s.salesCount })} />
            <Stat label={t('Tổng doanh thu')} value={money(s.totalMinor)} tone="green" />
          </>
        ) : (
          <div className="col-span-2 h-24 rounded-xl border border-slate-200 bg-white lg:col-span-4" />
        )}
      </div>
      <Tabs
        tour="reports-tabs"
        value={kind}
        onChange={setKind}
        items={[
          { value: 'popular', label: t('Sách phổ biến') },
          { value: 'categories', label: t('Theo thể loại') },
          { value: 'on-loan', label: t('Đang mượn') },
          { value: 'overdue', label: t('Quá hạn') },
          { value: 'revenue', label: t('Doanh thu theo ngày') },
          { value: 'card-fees', label: t('Phí thẻ') },
          { value: 'sales', label: t('Thanh lý') },
          { value: 'debts', label: t('Công nợ') },
        ]}
      />
      {noRange && <div className="text-xs text-slate-500">{t('Số liệu hiện tại, không theo khoảng ngày')}</div>}
      {kind === 'popular' && (
        <Table
          rows={rows}
          rowKey={(r) => r.titleId}
          columns={[
            {
              key: 'n',
              header: t('Tên sách'),
              primary: true,
              render: (r) => (
                <Link to={`/titles?id=${r.titleId}`} className="hover:underline">
                  {r.name}
                  <span className="block text-xs text-slate-500">{[r.author, r.category].filter(Boolean).join(' · ')}</span>
                </Link>
              ),
            },
            { key: 'b', header: t('Lượt mượn'), align: 'right', render: (r) => <b>{r.borrows}</b> },
            { key: 'r', header: t('Số bạn đọc'), align: 'right', render: (r) => r.readers },
            { key: 'g', header: t('Lượt gia hạn'), align: 'right', render: (r) => r.renewals },
            { key: 'w', header: t('Người chờ'), align: 'right', render: (r) => r.waiting },
            { key: 'c', header: t('Số bản'), align: 'right', render: (r) => r.copies },
            { key: 'm', header: t('Phí thuê'), align: 'right', render: (r) => money(r.rentMinor) },
          ]}
        />
      )}
      {kind === 'categories' && (
        <Table
          rows={rows}
          rowKey={(r) => r.category}
          columns={[
            { key: 'c', header: t('Thể loại'), primary: true, render: (r) => r.category },
            { key: 'b', header: t('Lượt mượn'), align: 'right', render: (r) => <b>{r.borrows}</b> },
            { key: 't', header: t('Số đầu sách'), align: 'right', render: (r) => r.titles },
            { key: 'r', header: t('Số bạn đọc'), align: 'right', render: (r) => r.readers },
          ]}
        />
      )}
      {(kind === 'on-loan' || kind === 'overdue') && (
        <Table
          rows={rows}
          rowKey={(r) => r.itemId}
          columns={[
            {
              key: 'l',
              header: t('Số phiếu'),
              render: (r) => (
                <Link to={`/loans/${r.loanId}`} className="font-mono hover:underline">
                  {r.loanCode}
                </Link>
              ),
            },
            { key: 'n', header: t('Bạn đọc'), primary: true, render: (r) => `${r.customerName} (${r.cardCode})` },
            { key: 'p', header: t('SĐT'), render: (r) => r.phone ?? '' },
            { key: 'c', header: t('Sách'), render: (r) => `${r.copyCode} · ${r.titleName}` },
            { key: 'b', header: t('Ngày mượn'), render: (r) => dt(r.borrowedAt) },
            { key: 'd', header: t('Hạn trả'), render: (r) => <span className={r.overdueDays > 0 ? 'font-semibold text-red-600' : ''}>{dt(r.dueAt)}</span> },
            { key: 'o', header: t('Số ngày quá hạn'), align: 'right', render: (r) => r.overdueDays || '' },
          ]}
        />
      )}
      {kind === 'revenue' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Table
              rows={rows}
              rowKey={(r) => r.day}
              columns={[
                { key: 'd', header: t('Ngày'), render: (r) => viDates(r.day) },
                { key: 'n', header: t('Số phiếu trả'), align: 'right', render: (r) => r.loans },
                { key: 'r', header: t('Phí thuê'), align: 'right', render: (r) => money(r.rentMinor) },
                { key: 'c', header: t('Phụ phí, bồi thường'), align: 'right', render: (r) => money(r.chargesMinor) },
                { key: 'f', header: t('Phí thẻ'), align: 'right', render: (r) => money(r.cardFeeMinor) },
                { key: 's', header: t('Thanh lý'), align: 'right', render: (r) => money(r.salesMinor) },
                { key: 't', header: t('Tổng'), align: 'right', render: (r) => <b>{money(r.totalMinor)}</b> },
              ]}
            />
          </div>
          <Card title={t('Dòng tiền phiếu mượn trong kỳ')}>
            <div className="space-y-1 text-sm">
              {(s?.cashflow ?? []).map((c: any) => (
                <div key={`${c.kind}${c.method}`} className="flex justify-between">
                  <span>
                    {paymentKindLabel(c.kind)} · {methodLabel(c.method)}
                  </span>
                  <span className="tabular">{money(c.amountMinor)}</span>
                </div>
              ))}
              {!s?.cashflow?.length && <div className="text-slate-400">{t('Chưa có')}</div>}
            </div>
          </Card>
        </div>
      )}
      {kind === 'card-fees' && (
        <Table
          rows={rows}
          rowKey={(r) => r.docNo}
          columns={[
            { key: 'n', header: t('Số phiếu'), render: (r) => <span className="font-mono text-xs">{r.docNo}</span> },
            { key: 'a', header: t('Thời gian'), render: (r) => dt(r.at) },
            { key: 'c', header: t('Bạn đọc'), primary: true, render: (r) => `${r.customerName} (${r.cardCode})` },
            { key: 't', header: t('Hạng thẻ'), render: (r) => r.tierName },
            { key: 'k', header: t('Loại'), render: (r) => cardFeeKindLabel(r.kind) },
            { key: 'm', header: t('Hình thức'), render: (r) => methodLabel(r.method) },
            { key: 'v', header: t('Số tiền'), align: 'right', render: (r) => money(r.amountMinor) },
            { key: 'e', header: t('Hạn thẻ mới'), render: (r) => d(r.expiresTo) },
          ]}
        />
      )}
      {kind === 'sales' && (
        <Table
          rows={rows}
          rowKey={(r) => r.docNo}
          empty={t('Chưa có bản sách thanh lý trong kỳ')}
          columns={[
            { key: 'n', header: t('Số phiếu'), render: (r) => <span className="font-mono text-xs">{r.docNo}</span> },
            { key: 'a', header: t('Thời gian'), render: (r) => dt(r.at) },
            { key: 'c', header: t('Bản sách'), primary: true, render: (r) => `${r.code} · ${r.titleName}` },
            { key: 'b', header: t('Người mua'), render: (r) => r.buyer ?? '' },
            { key: 'm', header: t('Hình thức'), render: (r) => methodLabel(r.method) },
            { key: 'v', header: t('Giá bán'), align: 'right', render: (r) => money(r.priceMinor) },
            { key: 'r', header: t('Lý do'), render: (r) => r.reason },
          ]}
        />
      )}
      {kind === 'debts' && (
        <Table
          rows={rows}
          rowKey={(r) => r.code}
          columns={[
            { key: 'c', header: t('Mã thẻ'), render: (r) => r.code },
            { key: 'n', header: t('Bạn đọc'), primary: true, render: (r) => r.name },
            { key: 'p', header: t('SĐT'), render: (r) => r.phone ?? '' },
            { key: 'b', header: t('Dư nợ'), align: 'right', render: (r) => <b className="text-red-600">{money(r.debtBalanceMinor)}</b> },
          ]}
        />
      )}
    </div>
  );
}
