// SPDX-License-Identifier: GPL-3.0-or-later
// Phiếu thu phí thẻ bạn đọc (cấp / gia hạn / đổi hạng).
import { useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.ts';
import { cardFeeKindLabel, d, dt, methodLabel, money } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { Line, PrintShell } from './PrintShell.tsx';

export default function PrintCardFee() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const readerId = sp.get('reader') ?? '';
  const reader = useQuery({ queryKey: ['print-reader', readerId], queryFn: () => api.get<any>(`/readers/${readerId}`) });
  const fees = useQuery({ queryKey: ['print-card-fees', readerId], queryFn: () => api.get<any[]>(`/readers/${readerId}/card-fees`) });
  const f = fees.data?.find((x) => x.id === id);
  const r = reader.data;
  return (
    <PrintShell ready={!!f && !!r}>
      {() =>
        f &&
        r && (
          <>
            <div className="c big">{t('PHIẾU THU PHÍ THẺ')}</div>
            <div className="c">{t('Số: {no}', { no: f.docNo })}</div>
            <div className="c">{dt(f.createdAt)}</div>
            <hr />
            <div>{t('Bạn đọc: {name}', { name: r.name })}</div>
            <div>{t('Mã thẻ: {code}', { code: r.code })}</div>
            <div>
              {cardFeeKindLabel(f.kind)} · {f.tierName}
            </div>
            <div>{t('Hạn thẻ mới: {date}', { date: d(f.expiresTo) })}</div>
            <div>{t('Hình thức: {method}', { method: methodLabel(f.method) })}</div>
            <hr />
            <Line l={t('Số tiền thu')} r={money(f.amountMinor)} b />
            <hr />
            <div>{t('Người thu: {name}', { name: f.createdBy })}</div>
            <div className="row" style={{ marginTop: 16 }}>
              <span>{t('Bạn đọc ký')}</span>
              <span>{t('Người thu ký')}</span>
            </div>
            <div style={{ height: 40 }} />
          </>
        )
      }
    </PrintShell>
  );
}
