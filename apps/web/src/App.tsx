// SPDX-License-Identifier: GPL-3.0-or-later
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import type { MeDto } from '@library/shared';
import { api, ApiError, setCsrf, setUnauthorizedHandler } from './lib/api.ts';
import { useApp } from './lib/store.ts';
import { GlobalDialogs } from './components/dialogs.tsx';
import { Layout } from './components/Layout.tsx';
import { OnboardingProvider } from './onboarding/index.ts';
import { Loading } from './components/ui.tsx';
import { Toasts } from './components/Toasts.tsx';
import { t } from './lib/i18n.ts';
import { LoginPage } from './pages/Login.tsx';
import { SetupPage } from './pages/Setup.tsx';
// Tổng quan là màn mở đầu: tải cùng gói chính (không lazy) để màn có ngay khi vào, kể cả khi bấm ❓ / tour Chào mừng tự hiện.
import Dashboard from './pages/Dashboard.tsx';

const Circulation = lazy(() => import('./pages/Circulation.tsx'));
const Loans = lazy(() => import('./pages/Loans.tsx'));
const LoanDetail = lazy(() => import('./pages/LoanDetail.tsx'));
const Reservations = lazy(() => import('./pages/Reservations.tsx'));
const Reminders = lazy(() => import('./pages/Reminders.tsx'));
const Readers = lazy(() => import('./pages/Readers.tsx'));
const Tiers = lazy(() => import('./pages/Tiers.tsx'));
const Titles = lazy(() => import('./pages/Titles.tsx'));
const Copies = lazy(() => import('./pages/Copies.tsx'));
const Inventory = lazy(() => import('./pages/Inventory.tsx'));
const Branches = lazy(() => import('./pages/Branches.tsx'));
const Shifts = lazy(() => import('./pages/Shifts.tsx'));
const Reports = lazy(() => import('./pages/Reports.tsx'));
const Users = lazy(() => import('./pages/Users.tsx'));
const Settings = lazy(() => import('./pages/Settings.tsx'));
const Backup = lazy(() => import('./pages/Backup.tsx'));
const About = lazy(() => import('./pages/About.tsx'));
const Guide = lazy(() => import('./onboarding/components.tsx'));
const PrintLoan = lazy(() => import('./print/PrintLoan.tsx'));
const PrintCardFee = lazy(() => import('./print/PrintCardFee.tsx'));
const PrintShift = lazy(() => import('./print/PrintShift.tsx'));
const PrintDebt = lazy(() => import('./print/PrintDebt.tsx'));
const PrintLabels = lazy(() => import('./print/PrintLabels.tsx'));

type Boot = 'loading' | 'setup' | 'login' | 'ready' | 'offline';

export function App() {
  const [boot, setBoot] = useState<Boot>('loading');
  const setMe = useApp((s) => s.setMe);
  const setMode = useApp((s) => s.setMode);
  const me = useApp((s) => s.me);
  const nav = useNavigate();
  const loc = useLocation();

  const load = async () => {
    try {
      const st = await api.get<{ setup: boolean; mode?: 'desktop' | 'server' }>('/setup/status');
      setMode(st.mode ?? 'desktop');
      if (!st.setup) return setBoot('setup');
      try {
        const m = await api.get<MeDto>('/auth/me');
        setCsrf(m.csrfToken);
        setMe(m);
        setBoot('ready');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) setBoot('login');
        else throw e;
      }
    } catch {
      setBoot('offline');
    }
  };

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setMe(null);
      setBoot('login');
    });
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (boot === 'loading') return <Loading />;
  if (boot === 'offline')
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div>
          <div className="text-lg font-semibold">{t('Không kết nối được máy chủ HOLO Library')}</div>
          <div className="mt-2 text-slate-500">{t('Hãy mở lại ứng dụng từ biểu tượng trên màn hình.')}</div>
          <button className="mt-4 rounded bg-brand-600 px-4 py-2 text-white" onClick={() => void load()}>
            {t('Thử lại')}
          </button>
        </div>
      </div>
    );
  if (boot === 'setup') return <SetupPage onDone={() => setBoot('login')} />;
  if (boot === 'login' || !me)
    return (
      <>
        <LoginPage
          onLogin={async () => {
            await load();
            if (loc.pathname === '/login') nav('/');
          }}
        />
        <Toasts />
      </>
    );

  const isPrint = loc.pathname.startsWith('/print/');
  const routes = (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/print/loan/:id" element={<PrintLoan />} />
        <Route path="/print/card-fee/:id" element={<PrintCardFee />} />
        <Route path="/print/shift/:id" element={<PrintShift />} />
        <Route path="/print/debt/:id" element={<PrintDebt />} />
        <Route path="/print/labels" element={<PrintLabels />} />
        <Route path="/" element={<Dashboard />} />
        <Route path="/circulation" element={<Circulation />} />
        <Route path="/loans" element={<Loans />} />
        <Route path="/loans/:id" element={<LoanDetail />} />
        <Route path="/reservations" element={<Reservations />} />
        <Route path="/reminders" element={<Reminders />} />
        <Route path="/readers" element={<Readers />} />
        <Route path="/tiers" element={<Tiers />} />
        <Route path="/titles" element={<Titles />} />
        <Route path="/copies" element={<Copies />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/branches" element={<Branches />} />
        <Route path="/shifts" element={<Shifts />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/users" element={<Users />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/backup" element={<Backup />} />
        <Route path="/about" element={<About />} />
        <Route path="/guide" element={<Guide />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
  if (isPrint) return <OnboardingProvider>{routes}</OnboardingProvider>;
  return (
    <OnboardingProvider>
      <Layout>{routes}</Layout>
      <GlobalDialogs />
      <Toasts />
    </OnboardingProvider>
  );
}
