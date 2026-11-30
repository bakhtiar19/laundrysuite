import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  ClipboardList,
  Bell,
  BarChart3,
  Settings,
  ShieldAlert,
  DatabaseBackup,
  Smartphone,
  X,
  Undo2,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';

function isIosNonStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    ('standalone' in window.navigator && (window.navigator as { standalone?: boolean }).standalone) ||
    window.matchMedia('(display-mode: standalone)').matches;
  return isIos && !isStandalone;
}

export function Layout() {
  const navigate = useNavigate();
  const { settings, license, pendingReminderCount, lastBackupAt, toast, clearToast } = useAppStore();
  const [iosDismissed, setIosDismissed] = useState(false);

  const showBackupWarning =
    lastBackupAt === null
      ? false
      : Date.now() - lastBackupAt > 7 * 86400_000;

  const showIosHint = isIosNonStandalone() && !iosDismissed;

  const navItems = [
    { to: '/', label: 'Kasir', icon: ShoppingBag, end: true },
    { to: '/orders', label: 'Order', icon: ClipboardList },
    { to: '/reminders', label: 'Pengingat', icon: Bell, badge: pendingReminderCount },
    { to: '/reports', label: 'Laporan', icon: BarChart3 },
    { to: '/settings', label: 'Pengaturan', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 safe-top">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-bold text-base truncate text-slate-900 dark:text-white">
              {settings.business_name || 'LaundrySuite'}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Kasir: {settings.cashier_name || 'Kasir'}
            </p>
          </div>

          {license && (
            <button
              type="button"
              onClick={() => navigate('/subscription')}
              className={`shrink-0 px-2.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition ${
                license.isLocked
                  ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                  : license.mode === 'trial'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
              }`}
            >
              {license.isLocked ? (
                <>
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Terkunci</span>
                </>
              ) : license.plan === 'lifetime' ? (
                <span>Pro Lifetime</span>
              ) : license.mode === 'trial' ? (
                <span>Trial {license.daysLeft} hari</span>
              ) : (
                <span>Aktif {license.daysLeft} hr</span>
              )}
            </button>
          )}
        </div>

        {/* Banners */}
        {license?.isLocked && (
          <div className="bg-red-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-between gap-2">
            <span>
              {license.clockTampered
                ? 'Jam perangkat terdeteksi mundur. Perbaiki jam atau hubungi admin.'
                : 'Masa trial/langganan habis. Order baru dinonaktifkan, data tetap aman.'}
            </span>
            <button
              type="button"
              onClick={() => navigate('/subscription')}
              className="shrink-0 bg-white text-red-700 font-bold px-2.5 py-1 rounded-lg"
            >
              Aktifkan
            </button>
          </div>
        )}

        {license && !license.isLocked && license.plan !== 'lifetime' && license.daysLeft <= 2 && (
          <div className="bg-amber-500 text-white px-4 py-2 text-xs font-medium flex items-center justify-between gap-2">
            <span>
              {license.mode === 'trial'
                ? `Masa uji coba akan habis (${license.daysLeft} hari lagi).`
                : `Masa aktif langganan sisa ${license.daysLeft} hari lagi.`}{' '}
              Aktifkan token agar transaksi tidak terkunci.
            </span>
            <button
              type="button"
              onClick={() => navigate('/subscription')}
              className="shrink-0 bg-white text-amber-800 font-bold px-2.5 py-1 rounded-lg"
            >
              Aktifkan
            </button>
          </div>
        )}

        {showBackupWarning && (
          <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <DatabaseBackup className="w-4 h-4 shrink-0" />
              Sudah &gt;7 hari belum backup database.
            </span>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="font-bold underline shrink-0"
            >
              Backup
            </button>
          </div>
        )}

        {showIosHint && (
          <div className="bg-sky-50 dark:bg-sky-950/60 border-b border-sky-200 dark:border-sky-800 px-4 py-2 text-xs text-sky-900 dark:text-sky-200 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 shrink-0" />
              Tambahkan ke Layar Utama (Share → Add to Home Screen) agar data aman di iPhone.
            </span>
            <button
              type="button"
              onClick={() => setIosDismissed(true)}
              aria-label="Tutup petunjuk"
              className="p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-4 pt-3 pb-24">
        <Outlet />
      </main>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-md">
          <div
            className={`rounded-2xl px-4 py-3 shadow-xl flex items-center justify-between gap-3 text-sm font-medium text-white ${
              toast.type === 'error'
                ? 'bg-red-600'
                : toast.type === 'success'
                  ? 'bg-emerald-600'
                  : 'bg-slate-800 dark:bg-slate-700'
            }`}
          >
            <span className="flex-1">{toast.message}</span>
            {toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  toast.onUndo?.();
                  clearToast();
                }}
                className="shrink-0 bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1"
              >
                <Undo2 className="w-3.5 h-3.5" />
                {toast.undoLabel || 'Undo'}
              </button>
            )}
            <button type="button" onClick={clearToast} className="p-1 opacity-80">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom 5-Tab Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 safe-bottom">
        <div className="max-w-3xl mx-auto grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium transition ${
                    isActive
                      ? 'text-sky-600 dark:text-sky-400 font-bold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`
                }
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
