import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Truck,
  ArrowRight,
  Printer,
  MessageCircle,
  Wallet,
  Zap,
  CheckCircle2,
} from 'lucide-react';
import { db } from '../../db/client';
import type { Customer, Order, OrderItem, OrderStatus, PaymentMethod } from '../../db/types';
import { useAppStore } from '../../store/appStore';
import {
  buildWaLink,
  endOfTodayMs,
  formatDateTime,
  formatRp,
  formatRupiah,
  haptic,
  startOfTodayMs,
} from '../../lib/format';
import { ReceiptModal } from '../kasir/ReceiptModal';

type FilterChip = 'all' | 'today' | 'unfinished' | 'unpaid' | 'ready' | 'delivery';

interface OrderRow extends Order {
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  has_delivery: number;
}

const NEXT_STATUS: Record<OrderStatus, OrderStatus | null> = {
  baru: 'diproses',
  diproses: 'selesai',
  selesai: 'diambil',
  diambil: null,
};

const STATUS_BADGE: Record<OrderStatus, { label: string; cls: string }> = {
  baru: { label: 'Baru', cls: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100' },
  diproses: { label: 'Diproses', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
  selesai: { label: 'Selesai', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  diambil: { label: 'Diambil', cls: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300' },
};

const PAGE_SIZE = 30;

export function OrdersPage() {
  const { settings, refreshBadges, showToast } = useAppStore();
  const [filter, setFilter] = useState<FilterChip>('all');
  const [search, setSearch] = useState('');
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [hasMore, setHasMore] = useState(false);

  // Modals
  const [receiptData, setReceiptData] = useState<{
    order: Order;
    items: OrderItem[];
    customer: Customer;
  } | null>(null);
  const [waReadyPrompt, setWaReadyPrompt] = useState<OrderRow | null>(null);
  const [payModalOrder, setPayModalOrder] = useState<OrderRow | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('tunai');

  const loadOrders = useCallback(async () => {
    const where: string[] = ['1=1'];
    const params: Array<string | number> = [];

    if (filter === 'today') {
      where.push('o.created_at BETWEEN ? AND ?');
      params.push(startOfTodayMs(), endOfTodayMs());
    } else if (filter === 'unfinished') {
      where.push(`o.status IN ('baru', 'diproses')`);
    } else if (filter === 'unpaid') {
      where.push(`o.payment_status != 'lunas'`);
    } else if (filter === 'ready') {
      where.push(`o.status = 'selesai'`);
    } else if (filter === 'delivery') {
      where.push(`EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id)`);
    }

    const q = search.trim();
    if (q) {
      where.push('(o.invoice_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const sql = `
      SELECT o.*, c.name as customer_name, c.phone as customer_phone, c.address as customer_address,
        (SELECT COUNT(*) FROM deliveries d WHERE d.order_id = o.id) as has_delivery
      FROM orders o
      JOIN customers c ON c.id = o.customer_id
      WHERE ${where.join(' AND ')}
      ORDER BY o.created_at DESC
      LIMIT ?
    `;
    const rows = await db.query<OrderRow>(sql, [...params, limit + 1]);
    setHasMore(rows.length > limit);
    setOrders(rows.slice(0, limit));
  }, [filter, search, limit]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleAdvanceStatus = async (order: OrderRow) => {
    const next = NEXT_STATUS[order.status];
    if (!next) return;
    haptic(15);
    const prevStatus = order.status;
    const pickedUpAt = next === 'diambil' ? Date.now() : null;

    await db.exec(
      `UPDATE orders SET status = ?, picked_up_at = COALESCE(?, picked_up_at) WHERE id = ?`,
      [next, pickedUpAt, order.id],
    );
    await refreshBadges();
    await loadOrders();

    if (next === 'selesai' && order.customer_phone) {
      setWaReadyPrompt({ ...order, status: 'selesai' });
    } else {
      showToast(`Status ${order.invoice_no} → ${STATUS_BADGE[next].label}`, 'success', {
        label: 'Undo',
        onUndo: async () => {
          await db.exec(`UPDATE orders SET status = ?, picked_up_at = NULL WHERE id = ?`, [
            prevStatus,
            order.id,
          ]);
          await refreshBadges();
          void loadOrders();
        },
      });
    }
  };

  const buildReadyWaUrl = (o: OrderRow) => {
    const remaining = Math.max(0, o.total - o.paid_amount);
    const msg = (settings.wa_template_ready || '')
      .replace(/\{nama\}/g, o.customer_name)
      .replace(/\{nota\}/g, o.invoice_no)
      .replace(/\{nama_usaha\}/g, settings.business_name)
      .replace(/\{alamat\}/g, settings.business_address)
      .replace(/\{total\}/g, formatRupiah(o.total))
      .replace(/\{sisa\}/g, formatRupiah(remaining))
      .replace(/\{estimasi\}/g, formatDateTime(o.due_at));
    return buildWaLink(o.customer_phone, msg);
  };

  const handleOpenReceipt = async (o: OrderRow) => {
    const [items, customer] = await Promise.all([
      db.query<OrderItem>('SELECT * FROM order_items WHERE order_id = ?', [o.id]),
      db.queryOne<Customer>('SELECT * FROM customers WHERE id = ?', [o.customer_id]),
    ]);
    if (!customer) return;
    setReceiptData({ order: o, items, customer });
  };

  const handleSettlePayment = async () => {
    if (!payModalOrder) return;
    haptic(20);
    await db.exec(
      `UPDATE orders SET paid_amount = total, payment_status = 'lunas', payment_method = ? WHERE id = ?`,
      [payMethod, payModalOrder.id],
    );
    showToast(`Order ${payModalOrder.invoice_no} ditandai LUNAS`, 'success');
    setPayModalOrder(null);
    await refreshBadges();
    void loadOrders();
  };

  const chips: Array<{ id: FilterChip; label: string }> = [
    { id: 'all', label: 'Semua' },
    { id: 'today', label: 'Hari ini' },
    { id: 'unfinished', label: 'Belum selesai' },
    { id: 'unpaid', label: 'Belum bayar' },
    { id: 'ready', label: 'Siap diambil' },
    { id: 'delivery', label: 'Antar jemput' },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">Daftar Order</h2>
        <Link
          to="/deliveries"
          className="min-h-[40px] px-3 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center gap-1.5"
        >
          <Truck className="w-4 h-4" />
          Antar Jemput Hari Ini
        </Link>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nota, nama, atau HP..."
          className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        />
      </div>

      {/* Filter Chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setFilter(c.id);
              setLimit(PAGE_SIZE);
            }}
            className={`shrink-0 px-3 py-1.5 min-h-[38px] rounded-full text-xs font-semibold border transition ${
              filter === c.id
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Orders List */}
      {orders.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          Tidak ada order ditemukan.
        </div>
      ) : (
        <div className="space-y-2.5">
          {orders.map((o) => {
            const badge = STATUS_BADGE[o.status];
            const nextStatus = NEXT_STATUS[o.status];
            const remaining = Math.max(0, o.total - o.paid_amount);

            return (
              <div
                key={o.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-xs text-slate-500">
                        {o.invoice_no}
                      </span>
                      {o.express === 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[10px] font-bold inline-flex items-center gap-0.5">
                          <Zap className="w-3 h-3" /> Express
                        </span>
                      )}
                      {o.has_delivery > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[10px] font-bold inline-flex items-center gap-0.5">
                          <Truck className="w-3 h-3" /> Antar/Jemput
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-base text-slate-900 dark:text-white truncate">
                      {o.customer_name}
                    </div>
                    <div className="text-xs text-slate-500">{formatDateTime(o.created_at)}</div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <div className="font-extrabold text-sm">{formatRp(o.total)}</div>
                    {remaining > 0 ? (
                      <div className="text-[11px] font-bold text-red-500">
                        Sisa {formatRp(remaining)}
                      </div>
                    ) : (
                      <div className="text-[11px] font-semibold text-emerald-600">Lunas</div>
                    )}
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {nextStatus && (
                    <button
                      type="button"
                      onClick={() => handleAdvanceStatus(o)}
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <span>{STATUS_BADGE[nextStatus].label}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  {remaining > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayMethod(o.payment_method);
                        setPayModalOrder(o);
                      }}
                      className="min-h-[42px] px-3 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-800 text-xs font-bold flex items-center gap-1"
                    >
                      <Wallet className="w-4 h-4" />
                      Lunasi
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenReceipt(o)}
                    className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1"
                  >
                    <Printer className="w-4 h-4" />
                    Struk
                  </button>
                  {o.status === 'selesai' && o.customer_phone && (
                    <a
                      href={buildReadyWaUrl(o)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <MessageCircle className="w-4 h-4" />
                      WA Siap
                    </a>
                  )}
                </div>
              </div>
            );
          })}

          {hasMore && (
            <button
              type="button"
              onClick={() => setLimit((l) => l + PAGE_SIZE)}
              className="w-full min-h-[46px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-bold text-sm text-sky-600"
            >
              Muat Lebih Banyak
            </button>
          )}
        </div>
      )}

      {/* WA Siap Prompt after marking Selesai */}
      {waReadyPrompt && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-7 safe-bottom space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <h3 className="font-bold text-base">Cucian Selesai!</h3>
              <p className="text-sm text-slate-500 mt-1">
                Kirim notifikasi WhatsApp ke <strong>{waReadyPrompt.customer_name}</strong> bahwa
                nota {waReadyPrompt.invoice_no} sudah siap diambil?
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setWaReadyPrompt(null)}
                className="flex-1 min-h-[48px] rounded-2xl border border-slate-300 dark:border-slate-700 font-semibold text-sm"
              >
                Nanti Saja
              </button>
              <a
                href={buildReadyWaUrl(waReadyPrompt)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setWaReadyPrompt(null)}
                className="flex-1 min-h-[48px] rounded-2xl bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-5 h-5" />
                Kirim WA
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Settle Payment Modal */}
      {payModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-7 safe-bottom space-y-4">
            <div>
              <h3 className="font-bold text-base">Pelunasan {payModalOrder.invoice_no}</h3>
              <p className="text-sm text-slate-500">
                Sisa tagihan: <strong>{formatRp(payModalOrder.total - payModalOrder.paid_amount)}</strong>
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['tunai', 'qris', 'transfer'] as const).map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setPayMethod(pm)}
                  className={`min-h-[44px] rounded-xl text-xs font-bold uppercase border ${
                    payMethod === pm
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPayModalOrder(null)}
                className="flex-1 min-h-[48px] rounded-2xl border border-slate-300 dark:border-slate-700 font-semibold text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSettlePayment}
                className="flex-1 min-h-[48px] rounded-2xl bg-emerald-600 text-white font-bold text-sm"
              >
                Tandai Lunas
              </button>
            </div>
          </div>
        </div>
      )}

      {receiptData && (
        <ReceiptModal
          order={receiptData.order}
          items={receiptData.items}
          customer={receiptData.customer}
          settings={settings}
          onClose={() => setReceiptData(null)}
        />
      )}
    </div>
  );
}
