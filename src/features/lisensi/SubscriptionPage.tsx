import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Copy, KeyRound, MessageCircle, ShieldCheck, ShieldAlert } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { ADMIN_WA_NUMBER, activateLicenseToken } from './licenseService';
import { buildWaLink, formatDateShort, haptic } from '../../lib/format';

const PLANS = [
  { id: 'monthly', name: 'Bulanan', duration: '30 Hari', price: 'Rp 49.000' },
  { id: 'yearly', name: 'Tahunan', duration: '365 Hari', price: 'Rp 399.000' },
  { id: 'lifetime', name: 'Lifetime', duration: 'Selamanya', price: 'Rp 899.000' },
] as const;

export function SubscriptionPage() {
  const navigate = useNavigate();
  const { license, settings, refreshLicense, showToast } = useAppStore();
  const [tokenInput, setTokenInput] = useState('');
  const [loading, setLoading] = useState(false);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setLoading(true);
    haptic(15);
    const res = await activateLicenseToken(tokenInput);
    setLoading(false);
    if (!res.ok) {
      showToast(res.error, 'error');
      return;
    }
    await refreshLicense();
    setTokenInput('');
    showToast('Lisensi berhasil diaktifkan!', 'success');
  };

  const copyDeviceId = async () => {
    if (!license) return;
    await navigator.clipboard?.writeText(license.deviceId);
    haptic(10);
    showToast('ID Perangkat disalin', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-lg font-extrabold">Langganan & Lisensi</h2>
      </div>

      {/* Status Card */}
      {license && (
        <div
          className={`rounded-2xl p-4 border space-y-2 ${
            license.isLocked
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {license.isLocked ? (
              <ShieldAlert className="w-6 h-6 text-red-600" />
            ) : (
              <ShieldCheck className="w-6 h-6 text-emerald-600" />
            )}
            <div>
              <div className="font-bold text-base">
                {license.clockTampered
                  ? 'Jam Perangkat Tidak Valid'
                  : license.isLocked
                    ? 'Masa Aktif Habis'
                    : license.plan === 'lifetime'
                      ? 'Lisensi Pro Lifetime'
                      : license.mode === 'trial'
                        ? `Trial Gratis (${license.daysLeft} hari tersisa)`
                        : `Paket ${license.plan === 'monthly' ? 'Bulanan' : 'Tahunan'} (${license.daysLeft} hari tersisa)`}
              </div>
              {license.expiresAt && (
                <div className="text-xs text-slate-500">
                  Berlaku s/d {formatDateShort(license.expiresAt)}
                </div>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span>
              ID Perangkat: <strong className="font-mono">{license.deviceId}</strong>
            </span>
            <button
              type="button"
              onClick={copyDeviceId}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              Salin
            </button>
          </div>
        </div>
      )}

      {/* Activate Token Form */}
      <form
        onSubmit={handleActivate}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 font-bold text-sm">
          <KeyRound className="w-4 h-4 text-sky-600" />
          Masukkan Token Lisensi
        </div>
        <textarea
          rows={3}
          value={tokenInput}
          onChange={(e) => setTokenInput(e.target.value)}
          placeholder="Tempel token di sini (contoh: KL-eyJw...)"
          className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs"
        />
        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[48px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm"
        >
          {loading ? 'Memverifikasi...' : 'Aktifkan Token'}
        </button>
      </form>

      {/* Buy Plans */}
      <div className="space-y-2.5">
        <h3 className="font-bold text-sm text-slate-700 dark:text-slate-300">
          Beli / Perpanjang Token
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {PLANS.map((p) => {
            const msg = `Halo Admin LaundrySuite, saya ingin membeli token paket *${p.name}* (${p.duration}).\nUsaha: ${settings.business_name}\nID Perangkat: ${license?.deviceId || '-'}`;
            return (
              <div
                key={p.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-base">{p.name}</div>
                  <div className="text-xs text-slate-500">{p.duration}</div>
                  <div className="text-lg font-extrabold text-sky-600 mt-1">{p.price}</div>
                </div>
                <a
                  href={buildWaLink(ADMIN_WA_NUMBER, msg)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  Beli via WA
                </a>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
