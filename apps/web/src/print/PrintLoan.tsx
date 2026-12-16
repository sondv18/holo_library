// SPDX-License-Identifier: GPL-3.0-or-later
// Phiếu mượn sách: bạn đọc, từng cuốn và hạn trả, phí, cọc, nội quy mượn; khổ phiếu nhiệt hoặc A4 theo cài đặt.
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.ts';
import { d, dt, money } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { QrImage } from '../components/QrImage.tsx';
import { Line, PrintShell } from './PrintShell.tsx';

/** Nội quy mẫu khi thư viện chưa tự soạn. Thư viện cần tự rà soát cho phù hợp. */
export const DEFAULT_RULES = [
  'Bạn đọc kiểm tra tình trạng sách khi nhận; sách hư hỏng sẵn cần báo ngay cho thủ thư.',
  'Trả sách đúng hạn ghi trên phiếu. Quá hạn tính phí theo ngày cho từng cuốn.',
  'Có thể gia hạn khi sách chưa quá hạn và không có bạn đọc khác đang chờ.',
  'Sách hư hỏng bồi thường theo mức sửa chữa; mất sách bồi thường theo giá bìa hoặc mức thư viện niêm yết.',
  'Tiền cọc (nếu có) được cấn trừ các khoản phát sinh và hoàn lại phần còn dư khi trả đủ sách.',
];

export default function PrintLoan() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['print-loan', id], queryFn: () => api.get<any>(`/loans/${id}`) });
  const qr = useQuery({
    queryKey: ['print-loan-qr', id],
    queryFn: () => api.get<{ payload: string }>(`/loans/${id}/vietqr`),
    enabled: !!q.data && q.data.money.balanceMinor > 0,
    retry: false,
  });
  const r = q.data;
  return (
    <PrintShell ready={!!r && (qr.isFetched || !(r.money.balanceMinor > 0))}>
      {(s) => {
        if (!r) return null;
        const own = ((s.contractTerms as string | null) ?? '')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean);
        const rules = own.length ? own : DEFAULT_RULES.map((x) => t(x));
        const m = r.money;
        return (
          <>
            <div className="c big">{t('PHIẾU MƯỢN SÁCH')}</div>
            <div className="c">{t('Số: {no}', { no: r.code })}</div>
            <div className="c">{dt(r.createdAt)}</div>
            <hr />
            <div>{t('Bạn đọc: {name}', { name: r.reader.name })}</div>
            <div>{t('Mã thẻ: {code}', { code: r.reader.code })}</div>
            {r.reader.tierName && <div>{t('Hạng thẻ: {tier} · hạn thẻ {date}', { tier: r.reader.tierName, date: d(r.reader.cardExpiresAt) })}</div>}
            <hr />
            <table>
              <tbody>
                {r.items.map((i: any, n: number) => (
                  <tr key={i.id}>
                    <td>
                      {n + 1}. {i.titleName}
                      <div>
                        {i.copyCode}
                        {i.status === 'out' ? ` · ${t('Hạn trả {date}', { date: dt(i.dueAt) })}` : ` · ${t('Đã trả {date}', { date: dt(i.returnedAt) })}`}
                      </div>
                    </td>
                    <td className="r">{money(i.baseMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <hr />
            <Line l={t('Phí thuê')} r={money(m.baseMinor)} />
            {m.chargesMinor !== 0 && <Line l={t('Phụ phí, bồi thường')} r={money(m.chargesMinor)} />}
            {m.discountMinor > 0 && <Line l={t('Giảm giá')} r={'-' + money(m.discountMinor)} />}
            <Line l={t('Tổng')} r={money(m.totalMinor)} b />
            <Line l={t('Đã thanh toán')} r={money(m.paidMinor)} />
            {m.depositHeldMinor > 0 && <Line l={t('Cọc đang giữ')} r={money(m.depositHeldMinor)} />}
            {m.balanceMinor !== 0 && <Line l={m.balanceMinor > 0 ? t('Còn phải thu') : t('Thư viện hoàn lại')} r={money(Math.abs(m.balanceMinor))} b />}
            {s.showQrOnReceipt && qr.data && (
              <div className="c" style={{ marginTop: 6 }}>
                <QrImage text={qr.data.payload} size={140} />
                <div>{t('Quét mã để chuyển khoản')}</div>
              </div>
            )}
            <hr />
            <div className="b">{t('Nội quy mượn sách')}</div>
            <ol style={{ margin: '2px 0', paddingLeft: 16 }}>
              {rules.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
            <div className="row" style={{ marginTop: 12 }}>
              <span>{t('Bạn đọc ký')}</span>
              <span>{t('Thủ thư ký')}</span>
            </div>
            <div style={{ height: 36 }} />
            {s.receiptFooter && <div className="c">{s.receiptFooter}</div>}
          </>
        );
      }}
    </PrintShell>
  );
}
