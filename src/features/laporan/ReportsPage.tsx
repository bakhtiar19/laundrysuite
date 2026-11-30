import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  PlusCircle,
  Lock,
  MessageCircle,
  X,
  Trash2,
} from 'lucide-react';
import { db } from '../../db/client';
import type { Expense } from '../../db/types';
import { useAppStore } from '../../store/appStore';
import {
  buildWaLink,
  endOfTodayMs,
  formatDateShort,
  formatRp,
  formatRupiah,
  generateId,
  haptic,
  startOfTodayMs,
} from '../../lib/format';

type RangePreset = 'today' | 'week' | 'month' | 'custom';

interface ReportMetrics {
  omzet: number;
  orderCount: number;
  totalKg: number;
  piutang: number;
  avgOrder: number;
  byMethod: Array<{ payment_method: string; total: number; cnt: number }>;
  byService: Array<{ name: string; qty: number; unit: string; total: number }>;
  dailyTrend: Array<{ day: string; total: number }>;
  topCustomers: Array<{ name: string; orders: number; spent: number }>;
  deliverySummary: { count: number; total_fee: number };
  expenses: Expense[];
  totalExpense: number;
}

const EXPENSE_CATEGORIES = ['Deterjen & Pewangi', 'Listrik & Air', 'Gaji Karyawan', 'Plastik & Kemasan', 'Lainnya'];

export function ReportsPage() {
  const { settings, showToast } = useAppStore();
  const [preset, setPreset] = useState<RangePreset>('today');
  const [customStart, setCustomStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [metrics, setMetrics] = useState<ReportMetrics | null>(null);

  // Expense modal
  const [showExpModal, setShowExpModal] = useState(false);
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');

  // Tutup Kasir modal
  const [showTutupKasir, setShowTutupKasir] = useState(false);

  const getRange = useCallback((): [number, number] => {
    const now = Date.now();
    if (preset === 'today') return [startOfTodayMs(now), endOfTodayMs(now)];
    if (preset === 'week') {
      const d = new Date(now);
      const day = d.getDay() || 7;
      d.setDate(d.getDate() - (day - 1));
      d.setHours(0, 0, 0, 0);
      return [d.getTime(), endOfTodayMs(now)];
    }
    if (preset === 'month') {
      const d = new Date(now);
      d.setDate(1);
      d.setHours(0, 0, 0, 0);
      return [d.getTime(), endOfTodayMs(now)];
    }
    const s = new Date(`${customStart}T00:00:00`).getTime();
    const e = new Date(`${customEnd}T23:59:59`).getTime();
    return [Number.isFinite(s) ? s : startOfTodayMs(now), Number.isFinite(e) ? e : endOfTodayMs(now)];
  }, [preset, customStart, customEnd]);

  const loadMetrics = useCallback(async () => {
    const [start, end] = getRange();

    const [
      summaryRow,
      kgRow,
      methodRows,
      serviceRows,
      dailyRows,
      topCustRows,
      delivRow,
      expenseRows,
    ] = await Promise.all([
      db.queryOne<{ omzet: number; cnt: number; piutang: number }>(
        `SELECT
          COALESCE(SUM(total), 0) as omzet,
          COUNT(*) as cnt,
          COALESCE(SUM(CASE WHEN total > paid_amount THEN total - paid_amount ELSE 0 END), 0) as piutang
         FROM orders WHERE created_at BETWEEN ? AND ?`,
        [start, end],
      ),
      db.queryOne<{ total_kg: number }>(
        `SELECT COALESCE(SUM(oi.qty), 0) as total_kg
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE oi.unit = 'kg' AND o.created_at BETWEEN ? AND ?`,
        [start, end],
      ),
      db.query<{ payment_method: string; total: number; cnt: number }>(
        `SELECT payment_method, COALESCE(SUM(paid_amount), 0) as total, COUNT(*) as cnt
         FROM orders WHERE created_at BETWEEN ? AND ? AND paid_amount > 0
         GROUP BY payment_method`,
        [start, end],
      ),
      db.query<{ name: string; qty: number; unit: string; total: number }>(
        `SELECT oi.name_snapshot as name, SUM(oi.qty) as qty, oi.unit, SUM(oi.subtotal) as total
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.created_at BETWEEN ? AND ?
         GROUP BY oi.name_snapshot, oi.unit
         ORDER BY total DESC LIMIT 10`,
        [start, end],
      ),
      db.query<{ day: string; total: number }>(
        `SELECT strftime('%d/%m', created_at / 1000, 'unixepoch', 'localtime') as day,
                SUM(total) as total
         FROM orders WHERE created_at BETWEEN ? AND ?
         GROUP BY day
         ORDER BY MIN(created_at) ASC LIMIT 14`,
        [start, end],
      ),
      db.query<{ name: string; orders: number; spent: number }>(
        `SELECT c.name, COUNT(o.id) as orders, SUM(o.total) as spent
         FROM orders o JOIN customers c ON c.id = o.customer_id
         WHERE o.created_at BETWEEN ? AND ?
         GROUP BY c.id
         ORDER BY spent DESC LIMIT 5`,
        [start, end],
      ),
      db.queryOne<{ cnt: number; fee: number }>(
        `SELECT COUNT(*) as cnt, COALESCE(SUM(fee), 0) as fee
         FROM deliveries WHERE scheduled_at BETWEEN ? AND ?`,
        [start, end],
      ),
      db.query<Expense>(
        `SELECT * FROM expenses WHERE created_at BETWEEN ? AND ? ORDER BY created_at DESC`,
        [start, end],
      ),
    ]);

    const omzet = summaryRow?.omzet || 0;
    const orderCount = summaryRow?.cnt || 0;
    const totalExpense = expenseRows.reduce((s, e) => s + e.amount, 0);

    setMetrics({
      omzet,
      orderCount,
      totalKg: Number((kgRow?.total_kg || 0).toFixed(1)),
      piutang: summaryRow?.piutang || 0,
      avgOrder: orderCount > 0 ? Math.round(omzet / orderCount) : 0,
      byMethod: methodRows,
      byService: serviceRows,
      dailyTrend: dailyRows,
      topCustomers: topCustRows,
      deliverySummary: { count: delivRow?.cnt || 0, total_fee: delivRow?.fee || 0 },
      expenses: expenseRows,
      totalExpense,
    });
  }, [getRange]);

  useEffect(() => {
    void loadMetrics();
  }, [loadMetrics]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Masukkan nominal pengeluaran yang valid.', 'error');
      return;
    }
    await db.exec(
      `INSERT INTO expenses (id, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?)`,
      [generateId(), expCategory, Math.round(amt), expNote.trim(), Date.now()],
    );
    haptic(15);
    setExpAmount('');
    setExpNote('');
    setShowExpModal(false);
    showToast('Pengeluaran dicatat', 'success');
    void loadMetrics();
  };

  const handleDeleteExpense = async (id: string) => {
    await db.exec('DELETE FROM expenses WHERE id = ?', [id]);
    void loadMetrics();
  };

  const handleExportCsv = async () => {
    const [start, end] = getRange();
    const rows = await db.query<{
      invoice_no: string;
      customer_name: string;
      status: string;
      total: number;
      paid_amount: number;
      payment_method: string;
      payment_status: string;
      created_at: number;
    }>(
      `SELECT o.invoice_no, c.name as customer_name, o.status, o.total, o.paid_amount, o.payment_method, o.payment_status, o.created_at
       FROM orders o JOIN customers c ON c.id = o.customer_id
       WHERE o.created_at BETWEEN ? AND ?
       ORDER BY o.created_at DESC`,
      [start, end],
    );

    const header = 'Nota,Pelanggan,Status,Total,Dibayar,Metode,StatusBayar,Tanggal\n';
    const body = rows
      .map(
        (r) =>
          `"${r.invoice_no}","${r.customer_name.replace(/"/g, '""')}","${r.status}",${r.total},${r.paid_amount},"${r.payment_method}","${r.payment_status}","${new Date(r.created_at).toLocaleString('id-ID')}"`,
      )
      .join('\n');

    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-laundry-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File CSV berhasil diunduh', 'success');
  };

  const buildTutupKasirWa = () => {
    if (!metrics) return '';
    const methodLines = metrics.byMethod
      .map((m) => `- ${m.payment_method.toUpperCase()}: Rp ${formatRupiah(m.total)} (${m.cnt}x)`)
      .join('\n');
    const grossProfit = metrics.omzet - metrics.totalExpense;
    return `*TUTUP KASIR — ${settings.business_name}*
Tanggal: ${formatDateShort(Date.now())}
Kasir: ${settings.cashier_name}

Order: ${metrics.orderCount} (${metrics.totalKg} kg)
Omzet: Rp ${formatRupiah(metrics.omzet)}
Piutang: Rp ${formatRupiah(metrics.piutang)}
Pengeluaran: Rp ${formatRupiah(metrics.totalExpense)}
Laba Kotor: Rp ${formatRupiah(grossProfit)}

Pemasukan:
${methodLines || '- Belum ada pemasukan'}`;
  };

  const maxSvcTotal = Math.max(1, ...(metrics?.byService.map((s) => s.total) || [1]));
  const maxDayTotal = Math.max(1, ...(metrics?.dailyTrend.map((d) => d.total) || [1]));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-lg font-extrabold">Laporan</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowExpModal(true)}
            className="min-h-[40px] px-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-bold flex items-center gap-1"
          >
            <PlusCircle className="w-4 h-4" />
            Pengeluaran
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center gap-1"
          >
            <Download className="w-4 h-4" />
            CSV
          </button>
        </div>
      </div>

      {/* Period Filter */}
      <div className="flex gap-1.5 overflow-x-auto">
        {(
          [
            { id: 'today', label: 'Hari ini' },
            { id: 'week', label: 'Minggu ini' },
            { id: 'month', label: 'Bulan ini' },
            { id: 'custom', label: 'Rentang' },
          ] as const
        ).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPreset(p.id)}
            className={`px-3.5 py-1.5 min-h-[38px] rounded-full text-xs font-semibold border ${
              preset === p.id
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {preset === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          />
          <input
            type="date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
      )}

      {metrics && (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">Omzet</div>
              <div className="text-lg font-extrabold text-sky-600 dark:text-sky-400 mt-0.5">
                {formatRp(metrics.omzet)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">Order / Berat</div>
              <div className="text-lg font-extrabold mt-0.5">
                {metrics.orderCount} <span className="text-xs font-normal text-slate-500">({metrics.totalKg} kg)</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">Piutang</div>
              <div className="text-lg font-extrabold text-red-500 mt-0.5">
                {formatRp(metrics.piutang)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">Rata-rata Order</div>
              <div className="text-lg font-extrabold mt-0.5">{formatRp(metrics.avgOrder)}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">Pengeluaran</div>
              <div className="text-lg font-extrabold text-amber-600 mt-0.5">
                {formatRp(metrics.totalExpense)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">Laba Kotor</div>
              <div className="text-lg font-extrabold text-emerald-600 mt-0.5">
                {formatRp(metrics.omzet - metrics.totalExpense)}
              </div>
            </div>
          </div>

          {/* Tutup Kasir Button */}
          <button
            type="button"
            onClick={() => setShowTutupKasir(true)}
            className="w-full min-h-[48px] rounded-2xl bg-slate-900 dark:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            Tutup Kasir Harian
          </button>

          {/* Pemasukan per Metode */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h3 className="font-bold text-sm">Pemasukan per Metode Bayar</h3>
            {metrics.byMethod.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada pemasukan pada periode ini.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {metrics.byMethod.map((m) => (
                  <div key={m.payment_method} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800">
                    <div className="text-[11px] font-bold uppercase text-slate-500">
                      {m.payment_method} ({m.cnt})
                    </div>
                    <div className="font-bold text-sm mt-0.5">{formatRp(m.total)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Grafik Tren Harian (SVG) */}
          {metrics.dailyTrend.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h3 className="font-bold text-sm">Tren Omzet Harian</h3>
              <svg viewBox="0 0 320 110" className="w-full h-28 overflow-visible">
                {metrics.dailyTrend.map((d, i) => {
                  const barW = Math.max(12, Math.floor(280 / metrics.dailyTrend.length) - 6);
                  const gap = 300 / metrics.dailyTrend.length;
                  const h = Math.max(4, Math.round((d.total / maxDayTotal) * 75));
                  const x = 10 + i * gap;
                  const y = 85 - h;
                  return (
                    <g key={d.day}>
                      <rect x={x} y={y} width={barW} height={h} rx={4} className="fill-sky-500" />
                      <text
                        x={x + barW / 2}
                        y={102}
                        textAnchor="middle"
                        className="fill-slate-500 text-[9px]"
                      >
                        {d.day}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {/* Penjualan per Layanan */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <h3 className="font-bold text-sm">Penjualan per Layanan</h3>
            {metrics.byService.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada data layanan.</p>
            ) : (
              <div className="space-y-2">
                {metrics.byService.map((s) => (
                  <div key={s.name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold">
                        {s.name} ({s.qty} {s.unit})
                      </span>
                      <span className="font-bold">{formatRp(s.total)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-teal-500 rounded-full"
                        style={{ width: `${Math.round((s.total / maxSvcTotal) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Customer & Rekap Antar Jemput */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h3 className="font-bold text-sm">Top Pelanggan</h3>
              {metrics.topCustomers.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada data.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {metrics.topCustomers.map((c, idx) => (
                    <div key={c.name} className="flex justify-between">
                      <span>
                        {idx + 1}. <strong>{c.name}</strong> ({c.orders}x)
                      </span>
                      <span className="font-bold">{formatRp(c.spent)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h3 className="font-bold text-sm">Rekap Antar Jemput</h3>
              <div className="text-xs space-y-1">
                <div className="flex justify-between">
                  <span>Jumlah Tugas</span>
                  <strong>{metrics.deliverySummary.count}x</strong>
                </div>
                <div className="flex justify-between">
                  <span>Total Ongkir</span>
                  <strong>{formatRp(metrics.deliverySummary.total_fee)}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Daftar Pengeluaran */}
          {metrics.expenses.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h3 className="font-bold text-sm">Catatan Pengeluaran</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {metrics.expenses.map((ex) => (
                  <div key={ex.id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold">{ex.category}</div>
                      <div className="text-slate-500">
                        {formatDateShort(ex.created_at)} {ex.note ? `• ${ex.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-amber-600">{formatRp(ex.amount)}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(ex.id)}
                        className="p-1.5 text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Tambah Pengeluaran */}
      {showExpModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleAddExpense}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-7 safe-bottom space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Catat Pengeluaran</h3>
              <button type="button" onClick={() => setShowExpModal(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <select
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              placeholder="Nominal (Rp)"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Keterangan (opsional)"
              value={expNote}
              onChange={(e) => setExpNote(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-2xl bg-sky-600 text-white font-bold"
            >
              Simpan Pengeluaran
            </button>
          </form>
        </div>
      )}

      {/* Modal Tutup Kasir */}
      {showTutupKasir && metrics && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-7 safe-bottom space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Ringkasan Tutup Kasir</h3>
              <button type="button" onClick={() => setShowTutupKasir(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-mono whitespace-pre-wrap">
              {buildTutupKasirWa()}
            </pre>
            <a
              href={buildWaLink(settings.business_phone, buildTutupKasirWa())}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[48px] rounded-2xl bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5" />
              Kirim Ringkasan ke WA
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
