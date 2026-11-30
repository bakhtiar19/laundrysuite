import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Store,
  ListChecks,
  DatabaseBackup,
  Upload,
  Share2,
  Moon,
  Sun,
  Lock,
  KeyRound,
  Sparkles,
  Plus,
  Edit3,
  Trash2,
  X,
  MessageSquareText,
  Users,
} from 'lucide-react';
import { db } from '../../db/client';
import { saveSettings, seedDemoData } from '../../db/seed';
import type { BusinessSettings, Service, ServiceType } from '../../db/types';
import { useAppStore } from '../../store/appStore';
import { formatDateTime, formatRp, generateId, haptic, normalizePhone } from '../../lib/format';
import { exportDatabaseBackup, restoreDatabaseBackup } from './backupService';

export function SettingsPage() {
  const {
    settings,
    dbEngine,
    darkMode,
    lastBackupAt,
    setDarkMode,
    refreshSettings,
    refreshLicense,
    refreshBadges,
    bootstrap,
    showToast,
  } = useAppStore();

  const [form, setForm] = useState<BusinessSettings>(settings);
  const [services, setServices] = useState<Service[]>([]);
  const [editingSvc, setEditingSvc] = useState<Partial<Service> | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [pinInput, setPinInput] = useState(settings.pin_code || '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm(settings);
    setPinInput(settings.pin_code || '');
  }, [settings]);

  const loadServices = async () => {
    const rows = await db.query<Service>('SELECT * FROM services ORDER BY sort_order ASC, name ASC');
    setServices(rows);
  };

  useEffect(() => {
    void loadServices();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    haptic(15);
    await saveSettings({
      ...form,
      business_phone: normalizePhone(form.business_phone),
      pin_code: pinInput.replace(/\D/g, '').slice(0, 4),
    });
    await refreshSettings();
    showToast('Pengaturan disimpan', 'success');
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSvc?.name?.trim()) return;
    const price = Math.max(0, Number(editingSvc.price) || 0);
    const duration = Math.max(1, Number(editingSvc.duration_hours) || 24);
    const type = (editingSvc.type as ServiceType) || 'kiloan';
    const unit = (editingSvc.unit || (type === 'kiloan' ? 'kg' : type === 'mandiri' ? 'siklus' : 'pcs')).trim();

    if (editingSvc.id) {
      await db.exec(
        `UPDATE services SET name = ?, type = ?, unit = ?, price = ?, duration_hours = ?, active = ? WHERE id = ?`,
        [editingSvc.name.trim(), type, unit, price, duration, editingSvc.active ?? 1, editingSvc.id],
      );
      showToast('Layanan diperbarui', 'success');
    } else {
      await db.exec(
        `INSERT INTO services (id, name, type, unit, price, duration_hours, active, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        [generateId(), editingSvc.name.trim(), type, unit, price, duration, services.length + 1],
      );
      showToast('Layanan ditambahkan', 'success');
    }
    setEditingSvc(null);
    void loadServices();
  };

  const handleDeleteService = async (s: Service) => {
    if (!window.confirm(`Hapus layanan "${s.name}"?`)) return;
    await db.exec('DELETE FROM services WHERE id = ?', [s.id]);
    void loadServices();
  };

  const handleBackup = async (preferShare: boolean) => {
    setBusy(true);
    try {
      const res = await exportDatabaseBackup(settings.business_name, preferShare);
      await bootstrap();
      showToast(
        res.shared ? 'Backup dibagikan!' : `Backup diunduh: ${res.filename}`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat backup.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (
      !window.confirm(
        'Restore akan MENIMPA seluruh data saat ini dengan isi file backup. Lanjutkan?',
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await restoreDatabaseBackup(file);
      await bootstrap();
      await refreshSettings();
      await refreshLicense();
      await refreshBadges();
      await loadServices();
      showToast('Database berhasil direstore!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal restore database.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!window.confirm('Tambahkan data demo (pelanggan, order, pengeluaran contoh)?')) return;
    await seedDemoData();
    await refreshBadges();
    showToast('Data demo ditambahkan', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold">Pengaturan</h2>
        <span className="text-[11px] font-mono px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          DB: {dbEngine?.backend || '-'}
        </span>
      </div>

      {/* Quick Links */}
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          to="/subscription"
          className="p-3.5 rounded-2xl bg-gradient-to-br from-sky-600 to-teal-600 text-white font-bold text-sm flex items-center gap-2 shadow-sm"
        >
          <KeyRound className="w-5 h-5" />
          Langganan / Token
        </Link>
        <Link
          to="/customers"
          className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-bold text-sm flex items-center gap-2"
        >
          <Users className="w-5 h-5 text-sky-600" />
          Data Pelanggan
        </Link>
      </div>

      {/* Backup & Restore */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <DatabaseBackup className="w-4 h-4 text-sky-600" />
            Backup & Restore Database
          </div>
          <span className="text-[11px] text-slate-500">
            {lastBackupAt ? `Terakhir: ${formatDateTime(lastBackupAt)}` : 'Belum pernah backup'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleBackup(false)}
            className="min-h-[44px] rounded-xl bg-sky-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <DatabaseBackup className="w-4 h-4" />
            Unduh .db
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleBackup(true)}
            className="min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-4 h-4" />
            Kirim WA/Drive
          </button>
        </div>

        <label className="w-full min-h-[44px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
          <Upload className="w-4 h-4" />
          Restore dari File .db / .sqlite
          <input type="file" accept=".db,.sqlite,.sqlite3" onChange={handleRestore} className="hidden" />
        </label>
      </section>

      {/* Theme & Security */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold">
            {darkMode ? <Moon className="w-4 h-4 text-sky-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
            Tema Tampilan
          </div>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
          >
            {darkMode ? 'Mode Gelap' : 'Mode Terang'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Lock className="w-4 h-4 text-slate-500" />
            PIN Kasir (4 digit)
          </div>
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="Kosong = nonaktif"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            className="w-36 min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center font-mono text-sm"
          />
        </div>
      </section>

      {/* Business Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 font-bold text-sm">
          <Store className="w-4 h-4 text-sky-600" />
          Profil Usaha & Operasional
        </div>

        <div className="space-y-2.5 text-sm">
          <input
            type="text"
            required
            placeholder="Nama Usaha"
            value={form.business_name}
            onChange={(e) => setForm({ ...form, business_name: e.target.value })}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <input
            type="text"
            required
            placeholder="Alamat Usaha"
            value={form.business_address}
            onChange={(e) => setForm({ ...form, business_address: e.target.value })}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="tel"
              required
              placeholder="No WA Usaha"
              value={form.business_phone}
              onChange={(e) => setForm({ ...form, business_phone: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Nama Kasir"
              value={form.cashier_name}
              onChange={(e) => setForm({ ...form, cashier_name: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] text-slate-500">Prefix Nota</label>
              <input
                type="text"
                value={form.invoice_prefix}
                onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Ukuran Struk</label>
              <select
                value={form.receipt_size}
                onChange={(e) => setForm({ ...form, receipt_size: e.target.value as '58mm' | '80mm' })}
                className="w-full min-h-[42px] px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="58mm">58mm</option>
                <option value="80mm">80mm</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Ongkir Default</label>
              <input
                type="number"
                value={form.default_delivery_fee}
                onChange={(e) => setForm({ ...form, default_delivery_fee: Number(e.target.value) || 0 })}
                className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-slate-500">Tipe Express</label>
              <select
                value={form.express_type}
                onChange={(e) => setForm({ ...form, express_type: e.target.value as 'percent' | 'fixed' })}
                className="w-full min-h-[42px] px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="percent">Persen (%)</option>
                <option value="fixed">Nominal (Rp)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Nilai Express</label>
              <input
                type="number"
                value={form.express_value}
                onChange={(e) => setForm({ ...form, express_value: Number(e.target.value) || 0 })}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <input
            type="text"
            placeholder="Catatan kaki struk"
            value={form.receipt_footer}
            onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />

          <button
            type="button"
            onClick={() => setShowTemplates((v) => !v)}
            className="w-full min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <MessageSquareText className="w-4 h-4" />
            {showTemplates ? 'Sembunyikan Template WA' : 'Edit Template Pesan WA'}
          </button>

          {showTemplates && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <p className="text-slate-500">
                Variabel: {'{nama}, {nota}, {total}, {sisa}, {nama_usaha}, {alamat}, {estimasi}'}
              </p>
              {(
                [
                  ['wa_template_ready', 'Siap Diambil'],
                  ['wa_template_unpaid', 'Tagihan Belum Lunas'],
                  ['wa_template_unpicked', 'Belum Diambil > X Hari'],
                  ['wa_template_delivery', 'Antar / Jemput'],
                  ['wa_template_inactive', 'Pelanggan Lama'],
                  ['wa_template_receipt', 'Struk WA'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">{label}</label>
                  <textarea
                    rows={2}
                    value={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                    className="w-full p-2.5 mt-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          className="w-full min-h-[48px] rounded-2xl bg-sky-600 text-white font-bold text-sm"
        >
          Simpan Pengaturan
        </button>
      </form>

      {/* Services CRUD */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <ListChecks className="w-4 h-4 text-sky-600" />
            Daftar Layanan ({services.length})
          </div>
          <button
            type="button"
            onClick={() =>
              setEditingSvc({ name: '', type: 'kiloan', unit: 'kg', price: 7000, duration_hours: 48, active: 1 })
            }
            className="px-3 py-1.5 min-h-[38px] rounded-xl bg-sky-600 text-white text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Tambah
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {services.map((s) => (
            <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">
                  {s.name} {!s.active && <span className="text-red-500 text-xs">(Nonaktif)</span>}
                </div>
                <div className="text-xs text-slate-500">
                  {s.type.toUpperCase()} • {formatRp(s.price)}/{s.unit} • {s.duration_hours} jam
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingSvc(s)}
                  className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteService(s)}
                  className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-500 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Demo Data */}
      <button
        type="button"
        onClick={handleSeedDemo}
        className="w-full min-h-[46px] rounded-2xl border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 text-slate-600 dark:text-slate-300"
      >
        <Sparkles className="w-4 h-4 text-amber-500" />
        Muat Data Demo (Pelanggan & Order Contoh)
      </button>

      {/* Service Edit Modal */}
      {editingSvc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSaveService}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-7 safe-bottom space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">
                {editingSvc.id ? 'Edit Layanan' : 'Layanan Baru'}
              </h3>
              <button type="button" onClick={() => setEditingSvc(null)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="Nama layanan"
              value={editingSvc.name || ''}
              onChange={(e) => setEditingSvc({ ...editingSvc, name: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={editingSvc.type || 'kiloan'}
                onChange={(e) => setEditingSvc({ ...editingSvc, type: e.target.value as ServiceType })}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="kiloan">Kiloan</option>
                <option value="satuan">Satuan</option>
                <option value="mandiri">Mandiri</option>
              </select>
              <input
                type="text"
                required
                placeholder="Satuan (kg/pcs/siklus)"
                value={editingSvc.unit || ''}
                onChange={(e) => setEditingSvc({ ...editingSvc, unit: e.target.value })}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                placeholder="Harga (Rp)"
                value={editingSvc.price ?? ''}
                onChange={(e) => setEditingSvc({ ...editingSvc, price: Number(e.target.value) })}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <input
                type="number"
                required
                placeholder="Durasi (jam)"
                value={editingSvc.duration_hours ?? 24}
                onChange={(e) => setEditingSvc({ ...editingSvc, duration_hours: Number(e.target.value) })}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={(editingSvc.active ?? 1) === 1}
                onChange={(e) => setEditingSvc({ ...editingSvc, active: e.target.checked ? 1 : 0 })}
                className="w-4 h-4"
              />
              Layanan Aktif
            </label>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-2xl bg-sky-600 text-white font-bold"
            >
              Simpan Layanan
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
