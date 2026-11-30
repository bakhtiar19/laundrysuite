import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, MessageCircle, Info } from 'lucide-react';
import { db } from '../../db/client';
import { useAppStore } from '../../store/appStore';
import { buildWaLink, formatDateTime, formatRp, formatRupiah, generateId, haptic } from '../../lib/format';

interface ReminderTask {
  key: string;
  orderId: string | null;
  customerId: string;
  type: 'ready' | 'unpaid' | 'unpicked' | 'delivery' | 'inactive';
  title: string;
  subtitle: string;
  customerName: string;
  customerPhone: string;
  waText: string;
}

export function RemindersPage() {
  const { settings, refreshBadges, showToast } = useAppStore();
  const [tasks, setTasks] = useState<ReminderTask[]>([]);
  const [notifPermission, setNotifPermission] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  const loadTasks = useCallback(async () => {
    const now = Date.now();
    const unpickedCutoff = now - (settings.unpicked_reminder_days || 3) * 86400_000;
    const inactiveCutoff = now - (settings.inactive_customer_days || 30) * 86400_000;

    const fillTemplate = (
      tpl: string,
      vars: {
        nama: string;
        nota?: string;
        total?: number;
        sisa?: number;
        estimasi?: number;
      },
    ) =>
      tpl
        .replace(/\{nama\}/g, vars.nama)
        .replace(/\{nota\}/g, vars.nota || '-')
        .replace(/\{total\}/g, formatRupiah(vars.total || 0))
        .replace(/\{sisa\}/g, formatRupiah(vars.sisa || 0))
        .replace(/\{nama_usaha\}/g, settings.business_name)
        .replace(/\{alamat\}/g, settings.business_address)
        .replace(/\{estimasi\}/g, vars.estimasi ? formatDateTime(vars.estimasi) : '-')
        .replace(/\{diskon\}/g, settings.inactive_discount_text || 'diskon spesial');

    const [readyRows, unpaidRows, unpickedRows, deliveryRows, inactiveRows] = await Promise.all([
      db.query<{
        id: string;
        invoice_no: string;
        customer_id: string;
        total: number;
        paid_amount: number;
        due_at: number;
        name: string;
        phone: string;
      }>(
        `SELECT o.id, o.invoice_no, o.customer_id, o.total, o.paid_amount, o.due_at, c.name, c.phone
         FROM orders o JOIN customers c ON c.id = o.customer_id
         WHERE c.phone != '' AND o.status = 'selesai'
           AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.order_id = o.id AND r.type = 'ready' AND r.status IN ('sent','dismissed'))
         ORDER BY o.created_at DESC LIMIT 50`,
      ),
      db.query<{
        id: string;
        invoice_no: string;
        customer_id: string;
        total: number;
        paid_amount: number;
        due_at: number;
        name: string;
        phone: string;
      }>(
        `SELECT o.id, o.invoice_no, o.customer_id, o.total, o.paid_amount, o.due_at, c.name, c.phone
         FROM orders o JOIN customers c ON c.id = o.customer_id
         WHERE c.phone != '' AND o.payment_status != 'lunas' AND o.status != 'baru'
           AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.order_id = o.id AND r.type = 'unpaid' AND r.status IN ('sent','dismissed'))
         ORDER BY o.created_at DESC LIMIT 50`,
      ),
      db.query<{
        id: string;
        invoice_no: string;
        customer_id: string;
        total: number;
        paid_amount: number;
        due_at: number;
        created_at: number;
        name: string;
        phone: string;
      }>(
        `SELECT o.id, o.invoice_no, o.customer_id, o.total, o.paid_amount, o.due_at, o.created_at, c.name, c.phone
         FROM orders o JOIN customers c ON c.id = o.customer_id
         WHERE c.phone != '' AND o.status = 'selesai' AND o.created_at < ?
           AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.order_id = o.id AND r.type = 'unpicked' AND r.status IN ('sent','dismissed'))
         ORDER BY o.created_at ASC LIMIT 50`,
        [unpickedCutoff],
      ),
      db.query<{
        id: string;
        order_id: string;
        type: string;
        scheduled_at: number;
        invoice_no: string;
        customer_id: string;
        name: string;
        phone: string;
      }>(
        `SELECT d.id, d.order_id, d.type, d.scheduled_at, o.invoice_no, o.customer_id, c.name, c.phone
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         JOIN customers c ON c.id = o.customer_id
         WHERE d.status != 'selesai'
           AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.order_id = d.order_id AND r.type = 'delivery' AND r.status IN ('sent','dismissed'))
         ORDER BY d.scheduled_at ASC LIMIT 30`,
      ),
      db.query<{
        id: string;
        name: string;
        phone: string;
        last_order: number;
      }>(
        `SELECT c.id, c.name, c.phone, MAX(o.created_at) as last_order
         FROM customers c
         JOIN orders o ON o.customer_id = c.id
         WHERE c.phone != ''
         GROUP BY c.id
         HAVING last_order < ?
           AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.customer_id = c.id AND r.type = 'inactive' AND r.status IN ('sent','dismissed') AND r.sent_at > ?)
         LIMIT 30`,
        [inactiveCutoff, now - 14 * 86400_000],
      ),
    ]);

    const list: ReminderTask[] = [];

    for (const r of readyRows) {
      const sisa = Math.max(0, r.total - r.paid_amount);
      list.push({
        key: `ready-${r.id}`,
        orderId: r.id,
        customerId: r.customer_id,
        type: 'ready',
        title: `Siap Diambil • ${r.invoice_no}`,
        subtitle: `Total ${formatRp(r.total)}${sisa > 0 ? ` (Sisa ${formatRp(sisa)})` : ''}`,
        customerName: r.name,
        customerPhone: r.phone,
        waText: fillTemplate(settings.wa_template_ready, {
          nama: r.name,
          nota: r.invoice_no,
          total: r.total,
          sisa,
          estimasi: r.due_at,
        }),
      });
    }

    for (const r of unpaidRows) {
      const sisa = Math.max(0, r.total - r.paid_amount);
      list.push({
        key: `unpaid-${r.id}`,
        orderId: r.id,
        customerId: r.customer_id,
        type: 'unpaid',
        title: `Tagihan Belum Lunas • ${r.invoice_no}`,
        subtitle: `Sisa tagihan ${formatRp(sisa)}`,
        customerName: r.name,
        customerPhone: r.phone,
        waText: fillTemplate(settings.wa_template_unpaid, {
          nama: r.name,
          nota: r.invoice_no,
          total: r.total,
          sisa,
          estimasi: r.due_at,
        }),
      });
    }

    for (const r of unpickedRows) {
      const daysAgo = Math.floor((now - r.created_at) / 86400_000);
      const sisa = Math.max(0, r.total - r.paid_amount);
      list.push({
        key: `unpicked-${r.id}`,
        orderId: r.id,
        customerId: r.customer_id,
        type: 'unpicked',
        title: `Belum Diambil (${daysAgo} hari) • ${r.invoice_no}`,
        subtitle: `Sejak ${formatDateTime(r.created_at)}`,
        customerName: r.name,
        customerPhone: r.phone,
        waText: fillTemplate(settings.wa_template_unpicked, {
          nama: r.name,
          nota: r.invoice_no,
          total: r.total,
          sisa,
          estimasi: r.due_at,
        }),
      });
    }

    for (const d of deliveryRows) {
      list.push({
        key: `delivery-${d.id}`,
        orderId: d.order_id,
        customerId: d.customer_id,
        type: 'delivery',
        title: `Jadwal ${d.type.toUpperCase()} • ${d.invoice_no}`,
        subtitle: `Jadwal: ${formatDateTime(d.scheduled_at)}`,
        customerName: d.name,
        customerPhone: d.phone,
        waText: fillTemplate(settings.wa_template_delivery, {
          nama: d.name,
          nota: d.invoice_no,
        }),
      });
    }

    for (const c of inactiveRows) {
      const daysAgo = Math.floor((now - c.last_order) / 86400_000);
      list.push({
        key: `inactive-${c.id}`,
        orderId: null,
        customerId: c.id,
        type: 'inactive',
        title: `Pelanggan Lama (${daysAgo} hari tidak order)`,
        subtitle: `Kirim promo ${settings.inactive_discount_text}`,
        customerName: c.name,
        customerPhone: c.phone,
        waText: fillTemplate(settings.wa_template_inactive, {
          nama: c.name,
        }),
      });
    }

    setTasks(list);
  }, [settings]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const markSent = async (task: ReminderTask) => {
    haptic(12);
    await db.exec(
      `INSERT INTO reminders (id, order_id, customer_id, type, sent_at, status)
       VALUES (?, ?, ?, ?, ?, 'sent')
       ON CONFLICT(order_id, type) DO UPDATE SET sent_at = excluded.sent_at, status = 'sent'`,
      [generateId(), task.orderId, task.customerId, task.type, Date.now()],
    );
    await refreshBadges();
    showToast('Ditandai sudah dikirim', 'success');
    void loadTasks();
  };

  const requestLocalNotif = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Browser ini tidak mendukung Notification API.', 'info');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted' && tasks.length > 0) {
      new Notification('LaundrySuite — Pengingat', {
        body: `Ada ${tasks.length} pengingat pelanggan yang menunggu dikirim.`,
        icon: '/icons/icon-192.png',
      });
    }
  };

  const typeBadge = (type: ReminderTask['type']) => {
    switch (type) {
      case 'ready':
        return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300';
      case 'unpaid':
        return 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300';
      case 'unpicked':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
      case 'delivery':
        return 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300';
      case 'inactive':
        return 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300';
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">Pusat Pengingat ({tasks.length})</h2>
        {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
          <button
            type="button"
            onClick={requestLocalNotif}
            className="min-h-[38px] px-3 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 border border-sky-200 dark:border-sky-800"
          >
            <Bell className="w-4 h-4" />
            Aktifkan Notif
          </button>
        )}
      </div>

      <div className="rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex gap-2.5 items-start text-xs text-slate-600 dark:text-slate-400">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600" />
        <span>
          Karena aplikasi berjalan 100% offline tanpa server (dan iOS membatasi push notifikasi
          background), pengingat dikirim 1-tap langsung via WhatsApp dengan template yang bisa
          diedit di Pengaturan.
        </span>
      </div>

      {tasks.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-1">
          <p className="font-bold text-slate-700 dark:text-slate-200">Semua Beres!</p>
          <p className="text-xs text-slate-500">Tidak ada pengingat yang perlu dikirim saat ini.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {tasks.map((t) => (
            <div
              key={t.key}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${typeBadge(t.type)}`}>
                    {t.title}
                  </span>
                  <div className="font-bold text-base mt-1">{t.customerName}</div>
                  <div className="text-xs text-slate-500">{t.subtitle}</div>
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <a
                  href={buildWaLink(t.customerPhone, t.waText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void markSent(t)}
                  className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  Kirim WA
                </a>
                <button
                  type="button"
                  onClick={() => markSent(t)}
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1"
                >
                  <Check className="w-4 h-4 text-emerald-600" />
                  Sudah Dikirim
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
