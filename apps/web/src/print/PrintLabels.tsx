// SPDX-License-Identifier: GPL-3.0-or-later
// Nhãn dán gáy / bìa sách: mã vạch Code 128 của bản sách (quét khi mượn, trả, kiểm kê), tên sách, kệ.
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../lib/api.ts';
import { autoPrint } from '../lib/print.ts';
import { Barcode } from '../components/Barcode.tsx';

export default function PrintLabels() {
  const ids = (new URLSearchParams(location.search).get('ids') ?? '').split(',').filter(Boolean).slice(0, 500);
  const q = useQuery({ queryKey: ['labels', ids.join(',')], queryFn: () => Promise.all(ids.map((id) => api.get<any>(`/copies/${id}`))) });
  const store = useQuery({ queryKey: ['settings'], queryFn: () => api.get<any>('/settings') });
  useEffect(() => {
    if (q.data && store.data) autoPrint();
  }, [q.data, store.data]);
  if (!q.data || !store.data) return null;
  return (
    <div className="labels">
      <style>{`
        @page { size: A4; margin: 8mm; }
        html, body, #root { height: auto; background: #fff; }
        .labels { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; font-family: Arial, sans-serif; color: #000; }
        .label { border: 1px dashed #999; padding: 2mm; break-inside: avoid; font-size: 9px; text-align: center; }
        .label b { font-size: 11px; letter-spacing: 1px; }
        .label .t { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      `}</style>
      {q.data.map((c) => (
        <div key={c.id} className="label">
          <div className="t">{store.data.name}</div>
          <Barcode text={c.code} height={34} />
          <div>
            <b>{c.code}</b>
            {c.shelf ? ` · ${c.shelf}` : ''}
          </div>
          <div className="t">{c.titleName}</div>
        </div>
      ))}
    </div>
  );
}
