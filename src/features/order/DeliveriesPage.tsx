import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, MapPin, MessageCircle, Truck, CheckCircle2 } from 'lucide-react';
import { db } from '../../db/client';
import type { Delivery, DeliveryStatus } from '../../db/types';
import { useAppStore } from '../../store/appStore';
import { buildWaLink, endOfTodayMs, formatDateTime, formatRp, haptic, startOfTodayMs } from '../../lib/format';

interface DeliveryRow extends Delivery {
  invoice_no: string;
  customer_name: string;
  customer_phone: string;
}

const NEXT_DELIVERY: Record<DeliveryStatus, DeliveryStatus | null> = {
  menunggu: 'dalam_perjalanan',
  dalam_perjalanan: 'selesai',
  selesai: null,
};

const DELIVERY_LABEL: Record<DeliveryStatus, { label: string; cls: string }> = {
  menunggu: { label: 'Menunggu', cls: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100' },
  dalam_perjalanan: { label: 'Dalam Perjalanan', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
  selesai: { label: 'Selesai', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
};

export function DeliveriesPage() {
  const navigate = useNavigate();
  const { settings, showToast } = useAppStore();
  const [rows, setRows] = useState<DeliveryRow[]>([]);
  const [showAll, setShowAll] = useState(false);

  const load = async () => {
    const start = startOfTodayMs();
    const end = endOfTodayMs();
    const sql = showAll
      ? `SELECT d.*, o.invoice_no, c.name as customer_name, c.phone as customer_phone
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         JOIN customers c ON c.id = o.customer_id
         ORDER BY d.scheduled_at DESC LIMIT 100`
      : `SELECT d.*, o.invoice_no, c.name as customer_name, c.phone as customer_phone
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         JOIN customers c ON c.id = o.customer_id
         WHERE (d.scheduled_at BETWEEN ? AND ?) OR d.status != 'selesai'
         ORDER BY d.scheduled_at ASC`;

    const data = await db.query<DeliveryRow>(sql, showAll ? [] : [start, end]);
    setRows(data);
  };

  useEffect(() => {
    void load();
  }, [showAll]);

  const advance = async (d: DeliveryRow) => {
    const next = NEXT_DELIVERY[d.status];
    if (!next) return;
    haptic(15);
    await db.exec('UPDATE deliveries SET status = ? WHERE id = ?', [next, d.id]);
    showToast(`Status antar/jemput → ${DELIVERY_LABEL[next].label}`, 'success');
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
          <h2 className="text-lg font-extrabold">Antar Jemput</h2>
        </div>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="px-3 min-h-[38px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
        >
          {showAll ? 'Hari Ini & Aktif' : 'Semua Riwayat'}
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          Tidak ada jadwal antar jemput hari ini.
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((d) => {
            const st = DELIVERY_LABEL[d.status];
            const next = NEXT_DELIVERY[d.status];
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.address)}`;
            const waText = (settings.wa_template_delivery || '')
              .replace(/\{nama\}/g, d.customer_name)
              .replace(/\{nama_usaha\}/g, settings.business_name)
              .replace(/\{nota\}/g, d.invoice_no);

            return (
              <div
                key={d.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[11px] font-bold uppercase">
                        {d.type}
                      </span>
                      <span className="font-mono text-xs text-slate-500">{d.invoice_no}</span>
                    </div>
                    <div className="font-bold text-base mt-1">{d.customer_name}</div>
                    <div className="text-xs text-slate-500">{d.address}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Jadwal: {formatDateTime(d.scheduled_at)} • Ongkir: {formatRp(d.fee)}
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${st.cls}`}>
                    {st.label}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {next ? (
                    <button
                      type="button"
                      onClick={() => advance(d)}
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-sky-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Truck className="w-4 h-4" />
                      {DELIVERY_LABEL[next].label}
                    </button>
                  ) : (
                    <span className="flex-1 min-h-[42px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Selesai
                    </span>
                  )}
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1"
                  >
                    <MapPin className="w-4 h-4 text-red-500" />
                    Maps
                  </a>
                  <a
                    href={buildWaLink(d.customer_phone, waText)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <MessageCircle className="w-4 h-4" />
                    WA
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
