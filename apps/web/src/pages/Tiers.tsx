// SPDX-License-Identifier: GPL-3.0-or-later
// Hạng thẻ (BR-03…09): phí thường niên, thời hạn, số sách tối đa, số ngày mượn, gia hạn, cọc, giảm phí thuê, phí quá hạn.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api, errMsg } from '../lib/api.ts';
import { money, pct } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Alert, Badge, Button, Checkbox, Field, Input, Modal, MoneyInput, PageHeader, Table } from '../components/ui.tsx';

export default function Tiers() {
  const can = useApp((s) => s.can);
  const [edit, setEdit] = useState<any | 'new' | null>(null);
  const list = useQuery({ queryKey: ['tiers'], queryFn: () => api.get<any[]>('/tiers') });
  return (
    <div>
      <PageHeader
        title={t('Hạng thẻ')}
        actions={
          can('settings.manage') && (
            <Button data-tour="tiers-add" onClick={() => setEdit('new')}>
              <Plus size={16} /> {t('Thêm hạng thẻ')}
            </Button>
          )
        }
      >
        {t('Quy định mượn theo từng hạng thẻ bạn đọc. Sửa hạng không ảnh hưởng phiếu đã mượn.')}
      </PageHeader>
      <Table
        tour="tiers-list"
        rows={list.data ?? []}
        rowKey={(r) => r.id}
        onRow={can('settings.manage') ? (r) => setEdit(r) : undefined}
        columns={[
          {
            key: 'n',
            header: t('Hạng thẻ'),
            primary: true,
            render: (r) => (
              <span className="font-medium">
                {r.name} {!r.active && <Badge>{t('Ngừng')}</Badge>}
              </span>
            ),
          },
          { key: 'f', header: t('Phí thường niên'), align: 'right', render: (r) => money(r.annualFeeMinor) },
          { key: 'm', header: t('Thời hạn'), align: 'right', render: (r) => t('{n} tháng', { n: r.cardMonths }) },
          { key: 'l', header: t('Tối đa đang mượn'), align: 'right', render: (r) => r.maxLoans },
          { key: 'd', header: t('Ngày mượn / lượt'), align: 'right', render: (r) => r.loanDays },
          { key: 'r', header: t('Số lần gia hạn'), align: 'right', render: (r) => r.maxRenewals },
          { key: 'p', header: t('Giảm phí thuê'), align: 'right', render: (r) => pct(r.rentDiscountBp) },
          { key: 'o', header: t('Phí quá hạn / ngày'), align: 'right', render: (r) => money(r.lateDayFeeMinor) },
          { key: 'c', header: t('Cọc'), render: (r) => (r.depositRequired ? t('Có') : '') },
          { key: 'b', header: t('Bạn đọc'), align: 'right', render: (r) => r.readers },
        ]}
      />
      {edit && <TierForm tier={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function TierForm({ tier, onClose }: { tier: any | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(tier?.name ?? '');
  const [fee, setFee] = useState<number | null>(tier?.annualFeeMinor ?? 0);
  const [late, setLate] = useState<number | null>(tier?.lateDayFeeMinor ?? 0);
  const [n, setN] = useState({
    cardMonths: String(tier?.cardMonths ?? 12),
    maxLoans: String(tier?.maxLoans ?? 5),
    loanDays: String(tier?.loanDays ?? 14),
    maxRenewals: String(tier?.maxRenewals ?? 1),
    discount: String((tier?.rentDiscountBp ?? 0) / 100),
  });
  const [deposit, setDeposit] = useState<boolean>(tier?.depositRequired ?? false);
  const [active, setActive] = useState<boolean>(tier?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const num = (k: keyof typeof n) => (e: React.ChangeEvent<HTMLInputElement>) => setN({ ...n, [k]: e.target.value.replace(/[^\d.]/g, '') });
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const body = {
        name,
        annualFeeMinor: fee ?? 0,
        cardMonths: Number(n.cardMonths),
        maxLoans: Number(n.maxLoans),
        loanDays: Number(n.loanDays),
        maxRenewals: Number(n.maxRenewals),
        depositRequired: deposit,
        rentDiscountBp: Math.round(Number(n.discount) * 100),
        lateDayFeeMinor: late ?? 0,
        active,
      };
      if (tier) await api.put(`/tiers/${tier.id}`, body);
      else await api.post('/tiers', body);
      toast(t('Đã lưu hạng thẻ'));
      void qc.invalidateQueries({ queryKey: ['tiers'] });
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
      title={tier ? t('Sửa hạng thẻ: {name}', { name: tier.name }) : t('Thêm hạng thẻ')}
      footer={
        <Button onClick={() => void save()} loading={busy} disabled={!name.trim()}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên hạng *')} className="sm:col-span-2">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('Phí thường niên')}>
          <MoneyInput value={fee} onChange={setFee} />
        </Field>
        <Field label={t('Thời hạn thẻ (tháng)')}>
          <Input inputMode="numeric" value={n.cardMonths} onChange={num('cardMonths')} />
        </Field>
        <Field label={t('Số sách tối đa đang mượn')}>
          <Input inputMode="numeric" value={n.maxLoans} onChange={num('maxLoans')} />
        </Field>
        <Field label={t('Số ngày mượn mỗi lượt')}>
          <Input inputMode="numeric" value={n.loanDays} onChange={num('loanDays')} />
        </Field>
        <Field label={t('Số lần gia hạn tối đa')}>
          <Input inputMode="numeric" value={n.maxRenewals} onChange={num('maxRenewals')} />
        </Field>
        <Field label={t('Giảm phí thuê (%)')}>
          <Input inputMode="decimal" value={n.discount} onChange={num('discount')} />
        </Field>
        <Field label={t('Phí quá hạn mỗi cuốn mỗi ngày')}>
          <MoneyInput value={late} onChange={setLate} />
        </Field>
        <div className="space-y-2 pt-6">
          <Checkbox checked={deposit} onChange={setDeposit} label={t('Thu cọc khi mượn')} />
          <Checkbox checked={active} onChange={setActive} label={t('Đang áp dụng')} />
        </div>
        {err && (
          <div className="sm:col-span-2">
            <Alert kind="error">{err}</Alert>
          </div>
        )}
      </div>
    </Modal>
  );
}
