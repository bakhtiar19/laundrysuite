import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAppStore } from './store/appStore';
import { OnboardingPage } from './features/onboarding/OnboardingPage';
import { Layout } from './components/Layout';
import { PinLockScreen } from './components/PinLockScreen';
import { KasirPage } from './features/kasir/KasirPage';
import { OrdersPage } from './features/order/OrdersPage';
import { DeliveriesPage } from './features/order/DeliveriesPage';
import { RemindersPage } from './features/pengingat/RemindersPage';
import { ReportsPage } from './features/laporan/ReportsPage';
import { SettingsPage } from './features/pengaturan/SettingsPage';
import { CustomersPage } from './features/pelanggan/CustomersPage';
import { SubscriptionPage } from './features/lisensi/SubscriptionPage';

export function App() {
  const { initialized, initError, settings, pinUnlocked, bootstrap } = useAppStore();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  if (!initialized) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl bg-sky-600 animate-pulse mb-3" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Menyiapkan database lokal...
        </p>
      </div>
    );
  }

  if (initError) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white dark:bg-slate-900 rounded-2xl p-6 border border-red-200 dark:border-red-800 text-center space-y-3">
          <h2 className="text-lg font-bold text-red-600">Gagal Memuat Database</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{initError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full min-h-[44px] rounded-xl bg-sky-600 text-white font-semibold"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  if (settings.setup_completed !== '1') {
    return <OnboardingPage />;
  }

  if (settings.pin_code && !pinUnlocked) {
    return <PinLockScreen />;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<KasirPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/reminders" element={<RemindersPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/deliveries" element={<DeliveriesPage />} />
          <Route path="/subscription" element={<SubscriptionPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
