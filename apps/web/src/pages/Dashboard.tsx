// SPDX-License-Identifier: GPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../lib/api.ts';
import { dt, money } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { Alert, Card, Loading, PageHeader, Stat } from '../components/ui.tsx';
import { UpdateButton, type UpdateCheck } from '../components/UpdateButton.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';

export default function Dashboard() {
  const can = useApp((s) => s.can);
  const me = useApp((s) => s.me)!;
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get('/reports/dashboard'), refetchInterval: 60_000 });
  const info = useQuery({ queryKey: ['system-info'], queryFn: () => api.get('/system/info') });
  const upd = useQuery({ queryKey: ['update-check'], queryFn: () => api.get<UpdateCheck>('/system/update-check'), staleTime: 6 * 3600_000 });
  const d = q.data;
  const st = (k: string) => d?.copyStates?.[k] ?? 0;

  return (
    <div>
      <PageHeader title={t('Xin chào, {name}', { name: me.user.fullName })}>{t('Tổng quan hoạt động thư viện hôm nay')}</PageHeader>
      <OnboardingChecklist />
      <div className="mb-4 space-y-2">
        {info.data?.backup?.externalWarning && can('backup.create') && (
          <Alert kind="warn">
            {t('Đã lâu chưa có bản sao lưu ra ổ ngoài/USB. Vào')}{' '}
            <Link className="font-semibold underline" to="/backup">
              {t('Sao lưu')}
            </Link>{' '}
            {t('để cấu hình thư mục sao lưu ngoài.')}
          </Alert>
        )}
        {info.data?.backup?.lastExternalError && can('backup.create') && <Alert kind="error">{t('Sao lưu ra thư mục ngoài lỗi: {error}', { error: tMsg(info.data.backup.lastExternalError) })}</Alert>}
        {upd.data?.newer && (
          <Alert kind="info">
            {t('Có phiên bản mới {version}.', { version: upd.data.latest ?? '' })}{' '}
            <a className="font-semibold underline" href={upd.data.url} target="_blank" rel="noreferrer">
              {t('Xem chi tiết')}
            </a>
            <UpdateButton info={upd.data} />
          </Alert>
        )}
      </div>
      {q.isLoading || !d ? (
        <div className="space-y-4">
          {/* Khung số liệu có ngay từ lúc vào màn (module Hướng dẫn chỉ vào đây cả khi đang tải) */}
          <div data-tour="dashboard-stats" className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-4">
            <div className="col-span-2 h-24 rounded-xl border border-slate-200 bg-white lg:col-span-4" />
          </div>
          <Loading />
        </div>
      ) : (
        <div className="space-y-4">
          <div data-tour="dashboard-stats" className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-4">
            <Stat label={t('Sách đang cho mượn')} value={d.outItems} sub={t('Mượn hôm nay {a} · trả hôm nay {b}', { a: d.borrowedToday, b: d.returnedToday })} />
            <Stat label={t('Bản sách trên kệ')} value={st('available')} tone="green" sub={t('{a} giữ chờ · {b} đang sửa', { a: st('on_hold'), b: st('repair') })} />
            <Stat label={t('Sách quá hạn')} value={d.overdueItems} tone={d.overdueItems ? 'red' : undefined} sub={t('{n} cuốn đến hạn hôm nay', { n: d.dueToday })} />
            {d.today ? (
              <Stat label={t('Doanh thu ghi nhận hôm nay')} value={money(d.today.totalMinor)} sub={t('Phí thẻ {a} · thanh lý {b}', { a: money(d.today.cardFeeMinor), b: money(d.today.salesMinor) })} />
            ) : (
              <Stat label={t('Phiếu chờ quyết toán')} value={d.toSettle} />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-4">
            <Link to="/loans?status=returned">
              <Stat label={t('Phiếu chờ quyết toán')} value={d.toSettle} />
            </Link>
            <Link to="/reservations">
              <Stat label={t('Người đang chờ đặt giữ')} value={d.waiting} sub={t('{n} sách đã về chờ lấy', { n: d.ready.length })} />
            </Link>
            <Link to="/readers">
              <Stat label={t('Thẻ sắp hết hạn (30 ngày)')} value={d.expiringCards} sub={t('{n} thẻ đang khóa', { n: d.lockedCards })} />
            </Link>
            <Link to="/inventory">
              <Stat label={t('Phiên kiểm kê đang mở')} value={d.openCounts} />
            </Link>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card
              title={`${t('Sách quá hạn')} (${d.overdueItems})`}
              actions={
                <Link className="text-sm text-brand-700 hover:underline" to="/reminders">
                  {t('Nhắc hạn')}
                </Link>
              }
            >
              {d.overdue.length === 0 ? (
                <div className="text-sm text-slate-400">{t('Không có sách quá hạn')}</div>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {d.overdue.map((r: any) => (
                    <li key={r.itemId}>
                      <Link to={`/loans/${r.loanId}`} className="flex items-center justify-between gap-2 py-1.5 hover:bg-slate-50">
                        <span>
                          <span className="font-semibold">{r.customerName}</span> · {r.phone ?? ''}
                          <span className="block text-xs text-slate-500">
                            {r.copyCode} · {r.titleName}
                          </span>
                        </span>
                        <span className="text-right font-semibold text-red-600">
                          {t('{n} ngày', { n: r.overdueDays })}
                          <span className="block text-xs font-normal text-slate-500">{dt(r.dueAt)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title={`${t('Sách đặt giữ đã về, chờ bạn đọc lấy')} (${d.ready.length})`}>
              {d.ready.length === 0 ? (
                <div className="text-sm text-slate-400">{t('Không có sách chờ lấy')}</div>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {d.ready.map((v: any) => (
                    <li key={v.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span>
                        <span className="font-semibold">{v.customerName}</span> · {v.phone ?? ''}
                        <span className="block text-xs text-slate-500">
                          {v.copyCode} · {v.titleName}
                        </span>
                      </span>
                      <span className="text-xs text-slate-600">{t('Giữ đến {at}', { at: dt(v.expiresAt) })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
