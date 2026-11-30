import { useState } from 'react';
import { z } from 'zod';
import { Sparkles, Store, MapPin, Phone, FileText, Printer, Upload, Smartphone } from 'lucide-react';
import { saveSettings, seedDefaultServicesIfEmpty } from '../../db/seed';
import { startTrialIfNeeded } from '../lisensi/licenseService';
import { useAppStore } from '../../store/appStore';
import { haptic, normalizePhone } from '../../lib/format';

const SetupSchema = z.object({
  business_name: z.string().trim().min(2, 'Nama usaha minimal 2 karakter'),
  business_address: z.string().trim().min(3, 'Alamat usaha wajib diisi'),
  business_phone: z.string().trim().min(8, 'Nomor WhatsApp tidak valid'),
});

function isIosNonStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    ('standalone' in window.navigator && (window.navigator as { standalone?: boolean }).standalone) ||
    window.matchMedia('(display-mode: standalone)').matches;
  return isIos && !isStandalone;
}

export function OnboardingPage() {
  const { refreshSettings, refreshLicense, refreshBadges, showToast } = useAppStore();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [footer, setFooter] = useState('Barang tidak diambil >30 hari bukan tanggung jawab kami.');
  const [receiptSize, setReceiptSize] = useState<'58mm' | '80mm'>('58mm');
  const [logo, setLogo] = useState('');
  const [showOptional, setShowOptional] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const showIosHint = isIosNonStandalone();

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 200;
        const scale = Math.min(1, maxW / img.width);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setLogo(canvas.toDataURL('image/png', 0.85));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const normalizedPhone = normalizePhone(phone);
    const parsed = SetupSchema.safeParse({
      business_name: name,
      business_address: address,
      business_phone: normalizedPhone,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Periksa kembali isian Anda.');
      return;
    }

    setSaving(true);
    haptic(20);
    try {
      await seedDefaultServicesIfEmpty();
      await saveSettings({
        business_name: parsed.data.business_name,
        business_address: parsed.data.business_address,
        business_phone: parsed.data.business_phone,
        business_logo: logo,
        receipt_footer: footer.trim(),
        receipt_size: receiptSize,
        setup_completed: '1',
      });
      await startTrialIfNeeded();
      await refreshSettings();
      await refreshLicense();
      await refreshBadges();
      showToast('Usaha siap! Trial gratis 3 hari dimulai.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 px-4 py-6 safe-top safe-bottom flex flex-col items-center">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-500 to-teal-500 flex items-center justify-center text-white shadow-lg shadow-sky-500/25">
            <Sparkles className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Selamat Datang di LaundrySuite
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Isi profil usaha Anda sekali saja. Semua data tersimpan aman 100% offline di perangkat ini.
          </p>
        </div>

        {showIosHint && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 flex gap-3 items-start">
            <Smartphone className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <strong className="font-semibold">Pengguna iPhone:</strong> Ketuk ikon{' '}
              <span className="font-semibold">Bagikan (Share)</span> lalu pilih{' '}
              <span className="font-semibold">"Tambahkan ke Layar Utama"</span> agar data tidak terhapus oleh Safari.
            </div>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 space-y-4"
        >
          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Nama Usaha <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Store className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Berkah Laundry"
                className="w-full min-h-[46px] pl-11 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Alamat Usaha <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <MapPin className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. Merdeka No. 10, Bandung"
                className="w-full min-h-[46px] pl-11 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Nomor WhatsApp Usaha <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Phone className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="081234567890"
                className="w-full min-h-[46px] pl-11 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            {phone && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Format WA: <span className="font-mono font-medium">{normalizePhone(phone)}</span>
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <button
              type="button"
              onClick={() => setShowOptional((v) => !v)}
              className="w-full text-left text-xs font-bold text-sky-600 dark:text-sky-400 flex items-center justify-between py-1"
            >
              <span>+ Pengaturan Tambahan (Logo, Struk)</span>
              <span>{showOptional ? 'Tutup' : 'Opsional'}</span>
            </button>

            {showOptional && (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Upload className="w-4 h-4" />
                    <span>{logo ? 'Ganti Logo' : 'Upload Logo'}</span>
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                  {logo && (
                    <img src={logo} alt="Logo" className="w-11 h-11 rounded-lg object-contain border border-slate-200 dark:border-slate-700 bg-white" />
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Ukuran Kertas Struk
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['58mm', '80mm'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setReceiptSize(sz)}
                        className={`min-h-[44px] rounded-xl border font-semibold text-sm flex items-center justify-center gap-2 transition ${
                          receiptSize === sz
                            ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Printer className="w-4 h-4" />
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Kaki Struk
                  </label>
                  <div className="relative">
                    <FileText className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      value={footer}
                      onChange={(e) => setFooter(e.target.value)}
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[52px] rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white font-bold text-base shadow-md shadow-sky-600/25 transition disabled:opacity-60"
          >
            {saving ? 'Menyimpan...' : 'Mulai Pakai (Gratis 3 Hari)'}
          </button>
        </form>
      </div>
    </div>
  );
}
