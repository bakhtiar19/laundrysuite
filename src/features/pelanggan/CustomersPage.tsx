import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  UserPlus,
  MessageCircle,
  Award,
  Edit3,
  Trash2,
  X,
  ArrowLeft,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { db } from '../../db/client';
import type { Customer, Order } from '../../db/types';
import { useAppStore } from '../../store/appStore';
import { buildWaLink, formatDateShort, formatRp, generateId, haptic, normalizePhone } from '../../lib/format';

interface CustomerWithStats extends Customer {
  order_count: number;
  total_spent: number;
  unpaid_balance: number;
}

export function CustomersPage() {
  const navigate = useNavigate();
  const { settings, showToast } = useAppStore();
  const [customers, setCustomers] = useState<CustomerWithStats[]>([]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [historyCust, setHistoryCust] = useState<CustomerWithStats | null>(null);
  const [historyOrders, setHistoryOrders] = useState<Order[]>([]);

  const load = async () => {
    const rows = await db.query<CustomerWithStats>(
      `SELECT c.*,
        COUNT(o.id) as order_count,
        COALESCE(SUM(o.total), 0) as total_spent,
        COALESCE(SUM(CASE WHEN o.total > o.paid_amount THEN o.total - o.paid_amount ELSE 0 END), 0) as unpaid_balance
       FROM customers c
       LEFT JOIN orders o ON o.customer_id = c.id
       WHERE c.id != 'walkin'
       GROUP BY c.id
       ORDER BY c.created_at DESC`,
    );
    setCustomers(rows);
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  }, [customers, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const cleanName = (editing.name || '').trim();
    const cleanPhone = normalizePhone(editing.phone || '');
    if (!cleanName || cleanPhone.length < 8) {
      showToast('Nama dan nomor HP wajib valid.', 'error');
      return;
    }

    if (editing.id) {
      await db.exec(
        `UPDATE customers SET name = ?, phone = ?, address = ?, notes = ? WHERE id = ?`,
        [cleanName, cleanPhone, (editing.address || '').trim(), (editing.notes || '').trim(), editing.id],
      );
      showToast('Pelanggan diperbarui', 'success');
    } else {
      await db.exec(
        `INSERT INTO customers (id, name, phone, address, notes, loyalty_points, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
        [generateId(), cleanName, cleanPhone, (editing.address || '').trim(), (editing.notes || '').trim(), Date.now()],
      );
      showToast('Pelanggan ditambahkan', 'success');
    }
    setEditing(null);
    void load();
  };

  const handleDelete = async (c: CustomerWithStats) => {
    if (c.order_count > 0) {
      showToast('Pelanggan yang memiliki riwayat order tidak dapat dihapus.', 'error');
      return;
    }
    if (!window.confirm(`Hapus pelanggan "${c.name}"?`)) return;
    await db.exec('DELETE FROM customers WHERE id = ?', [c.id]);
    showToast('Pelanggan dihapus', 'info');
    void load();
  };

  const openHistory = async (c: CustomerWithStats) => {
    setHistoryCust(c);
    const rows = await db.query<Order>(
      'SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 50',
      [c.id],
    );
    setHistoryOrders(rows);
  };

  const redeemPoints = async (c: CustomerWithStats) => {
    const target = settings.loyalty_target_orders || 10;
    if (c.loyalty_points < target) return;
    await db.exec('UPDATE customers SET loyalty_points = loyalty_points - ? WHERE id = ?', [
      target,
      c.id,
    ]);
    haptic(20);
    showToast(`Poin ${c.name} ditukar (${target} poin)!`, 'success');
    void load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="text-lg font-extrabold">Pelanggan ({customers.length})</h2>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ name: '', phone: '', address: '', notes: '' })}
          className="min-h-[42px] px-3.5 rounded-xl bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5"
        >
          <UserPlus className="w-4 h-4" />
          Tambah
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama atau nomor HP..."
          className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          Belum ada pelanggan yang cocok.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((c) => {
            const target = settings.loyalty_target_orders || 10;
            const canRedeem = c.loyalty_points >= target;
            return (
              <div
                key={c.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openHistory(c)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="font-bold text-base text-slate-900 dark:text-white truncate">
                      {c.name}
                    </div>
                    <div className="text-xs text-slate-500">{c.phone}</div>
                    {c.address && <div className="text-xs text-slate-400 truncate">{c.address}</div>}
                    {c.notes && (
                      <div className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                        Catatan: {c.notes}
                      </div>
                    )}
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={buildWaLink(c.phone, `Halo ${c.name}, dari ${settings.business_name}.`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center"
                      aria-label="Chat WA"
                    >
                      <MessageCircle className="w-5 h-5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setEditing(c)}
                      className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                      aria-label="Edit"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c)}
                      className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-500 flex items-center justify-center"
                      aria-label="Hapus"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div className="flex gap-3">
                    <span>
                      Order: <strong>{c.order_count}</strong>
                    </span>
                    <span>
                      Belanja: <strong>{formatRp(c.total_spent)}</strong>
                    </span>
                    {c.unpaid_balance > 0 && (
                      <span className="text-red-500 font-bold">
                        Piutang: {formatRp(c.unpaid_balance)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-semibold">
                      <Award className="w-3.5 h-3.5" />
                      {c.loyalty_points}/{target}
                    </span>
                    {canRedeem && (
                      <button
                        type="button"
                        onClick={() => redeemPoints(c)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 text-white font-bold"
                      >
                        Tukar Poin
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-7 safe-bottom space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">
                {editing.id ? 'Edit Pelanggan' : 'Pelanggan Baru'}
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="Nama pelanggan *"
              value={editing.name || ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="tel"
              required
              placeholder="Nomor WhatsApp *"
              value={editing.phone || ''}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Alamat"
              value={editing.address || ''}
              onChange={(e) => setEditing({ ...editing, address: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Catatan khusus (mis. alergi pewangi)"
              value={editing.notes || ''}
              onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-2xl bg-sky-600 text-white font-bold"
            >
              Simpan
            </button>
          </form>
        </div>
      )}

      {/* Order History Modal */}
      {historyCust && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-7 safe-bottom space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">{historyCust.name}</h3>
                <p className="text-xs text-slate-500">Riwayat Order</p>
              </div>
              <button type="button" onClick={() => setHistoryCust(null)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            {historyOrders.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">Belum ada order.</p>
            ) : (
              <div className="space-y-2">
                {historyOrders.map((o) => (
                  <div
                    key={o.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold">{o.invoice_no}</div>
                      <div className="text-slate-500">{formatDateShort(o.created_at)}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">{formatRp(o.total)}</div>
                      <div className="capitalize text-slate-500">
                        {o.status} • {o.payment_status.replace('_', ' ')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
