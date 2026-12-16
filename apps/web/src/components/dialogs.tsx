// SPDX-License-Identifier: GPL-3.0-or-later
// Hộp thoại toàn cục: PIN quản lý (duyệt thao tác) và xác nhận.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { ShieldCheck } from 'lucide-react';
import { api, errMsg, setApprovalHandler } from '../lib/api.ts';
import { permissionLabel } from '../lib/format.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { Alert, Button, Field, Input, Modal, Select } from './ui.tsx';

interface ApprovalReq {
  permission: string;
  message: string;
  resolve: (token: string | null) => void;
}
interface ConfirmReq {
  title: string;
  body: ReactNode;
  okText: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}
interface ReasonReq {
  title: string;
  resolve: (reason: string | null) => void;
}
const useDlg = create<{ approval: ApprovalReq | null; confirm: ConfirmReq | null; reason: ReasonReq | null }>(() => ({ approval: null, confirm: null, reason: null }));

/** Hỏi lý do (tối thiểu 3 ký tự) cho thao tác hủy / sửa; null nếu bỏ qua. */
export function requestReason(title: string): Promise<string | null> {
  return new Promise((resolve) => useDlg.setState({ reason: { title, resolve } }));
}

export function requestApproval(permission: string, message: string): Promise<string | null> {
  return new Promise((resolve) => useDlg.setState({ approval: { permission, message, resolve } }));
}
setApprovalHandler(requestApproval);

export function confirmDialog(title: string, body: ReactNode, okText?: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => useDlg.setState({ confirm: { title, body, okText: okText ?? t('Đồng ý'), danger, resolve } }));
}

function ApprovalDialog() {
  const req = useDlg((s) => s.approval);
  const [approvers, setApprovers] = useState<{ username: string; fullName: string }[]>([]);
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!req) return;
    setPin('');
    setErr(null);
    api
      .get<{ username: string; fullName: string }[]>(`/auth/approvers?permission=${encodeURIComponent(req.permission)}`)
      .then((a) => {
        setApprovers(a);
        setUsername((u) => (a.some((x) => x.username === u) ? u : (a[0]?.username ?? '')));
        setTimeout(() => pinRef.current?.focus(), 50);
      })
      .catch((e) => setErr(errMsg(e)));
  }, [req]);

  if (!req) return null;
  const close = (token: string | null) => {
    req.resolve(token);
    useDlg.setState({ approval: null });
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ token: string }>('/auth/approve', { username, pin, permission: req.permission }, { noApproval: true });
      close(r.token);
    } catch (e) {
      setErr(errMsg(e));
      setPin('');
      pinRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="sm"
      onClose={() => close(null)}
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck className="text-amber-600" size={20} /> {t('Cần quản lý duyệt')}
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={() => close(null)}>
            {t('Hủy')}
          </Button>
          <Button onClick={submit} loading={busy} disabled={!username || pin.length < 4}>
            {t('Duyệt')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Alert kind="warn">
          <b>{permissionLabel(req.permission)}</b>
          <div>{tMsg(req.message)}</div>
        </Alert>
        {approvers.length === 0 ? (
          <Alert kind="error">{t('Chưa có quản lý nào được đặt mã PIN cho quyền này. Chủ thư viện cần đặt PIN trong mục Người dùng.')}</Alert>
        ) : (
          <>
            <Field label={t('Người duyệt')}>
              <Select value={username} onChange={(e) => setUsername(e.target.value)}>
                {approvers.map((a) => (
                  <option key={a.username} value={a.username}>
                    {a.fullName} ({a.username})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Mã PIN')} error={err}>
              <Input
                ref={pinRef}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                className="text-center text-2xl tracking-[0.5em]"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && pin.length >= 4 && submit()}
              />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

function ConfirmDialogView() {
  const req = useDlg((s) => s.confirm);
  if (!req) return null;
  const close = (ok: boolean) => {
    req.resolve(ok);
    useDlg.setState({ confirm: null });
  };
  return (
    <Modal
      open
      size="sm"
      onClose={() => close(false)}
      title={req.title}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>
            {t('Không')}
          </Button>
          <Button variant={req.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>
            {req.okText}
          </Button>
        </>
      }
    >
      <div className="text-sm text-slate-700">{req.body}</div>
    </Modal>
  );
}

function ReasonDialogView() {
  const req = useDlg((s) => s.reason);
  const [v, setV] = useState('');
  useEffect(() => setV(''), [req]);
  if (!req) return null;
  const close = (r: string | null) => {
    req.resolve(r);
    useDlg.setState({ reason: null });
  };
  return (
    <Modal
      open
      size="sm"
      onClose={() => close(null)}
      title={req.title}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(null)}>
            {t('Không')}
          </Button>
          <Button disabled={v.trim().length < 3} onClick={() => close(v.trim())}>
            {t('Xác nhận')}
          </Button>
        </>
      }
    >
      <Field label={t('Lý do *')}>
        <Input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && v.trim().length >= 3 && close(v.trim())} />
      </Field>
    </Modal>
  );
}

export function GlobalDialogs() {
  return (
    <>
      <ApprovalDialog />
      <ConfirmDialogView />
      <ReasonDialogView />
    </>
  );
}
