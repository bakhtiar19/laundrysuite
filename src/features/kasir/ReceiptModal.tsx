import type { CSSProperties } from 'react';
import { Printer, Share2, MessageCircle, X, Plus } from 'lucide-react';
import type { BusinessSettings, Customer, Order, OrderItem } from '../../db/types';
import { buildWaLink, formatDateTime, formatRupiah, haptic } from '../../lib/format';
import { buildReceiptText } from './receiptUtils';

interface ReceiptModalProps {
  order: Order;
  items: OrderItem[];
  customer: Customer;
  settings: BusinessSettings;
  isNewOrderSuccess?: boolean;
  onNewOrder?: () => void;
  onClose: () => void;
}

export function ReceiptModal({
  order,
  items,
  customer,
  settings,
  isNewOrderSuccess = false,
  onNewOrder,
  onClose,
}: ReceiptModalProps) {
  const remaining = Math.max(0, order.total - order.paid_amount);
  const receiptText = buildReceiptText(order, items, customer, settings);

  const handlePrint = () => {
    haptic(15);
    window.print();
  };

  const handleWa = () => {
    haptic(15);
    window.open(buildWaLink(customer.phone, receiptText), '_blank', 'noopener');
  };

  const handleWebShare = async () => {
    haptic(15);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Struk ${order.invoice_no}`,
          text: receiptText,
        });
      } catch {
        // cancelled
      }
    } else {
      await navigator.clipboard?.writeText(receiptText);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-4 pb-6 safe-bottom shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">
              {isNewOrderSuccess ? 'Order Berhasil Disimpan!' : `Struk ${order.invoice_no}`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isNewOrderSuccess ? 'Siap dicetak atau dikirim ke pelanggan' : formatDateTime(order.created_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thermal Receipt Preview */}
        <div className="bg-slate-100 dark:bg-slate-950 p-3 rounded-2xl flex justify-center overflow-x-auto">
          <div
            id="thermal-receipt"
            style={{ '--receipt-width': settings.receipt_size || '58mm' } as CSSProperties}
            className="bg-white text-slate-900 p-3 rounded-lg shadow-sm font-mono text-[11px] leading-snug w-[230px] border border-slate-200"
          >
            <div className="text-center space-y-0.5 pb-2 border-b border-dashed border-slate-400">
              {settings.business_logo && (
                <img
                  src={settings.business_logo}
                  alt="Logo"
                  className="w-10 h-10 object-contain mx-auto mb-1"
                />
              )}
              <div className="font-bold text-xs uppercase">{settings.business_name}</div>
              <div>{settings.business_address}</div>
              <div>WA: {settings.business_phone}</div>
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5">
              <div className="flex justify-between">
                <span>Nota</span>
                <span className="font-bold">{order.invoice_no}</span>
              </div>
              <div className="flex justify-between">
                <span>Tgl</span>
                <span>{formatDateTime(order.created_at)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kasir</span>
                <span>{order.cashier_name}</span>
              </div>
              <div className="flex justify-between">
                <span>Plg</span>
                <span className="font-bold">{customer.name}</span>
              </div>
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-1">
              {items.map((it) => (
                <div key={it.id}>
                  <div className="font-semibold">
                    {it.name_snapshot}
                    {it.machine_no ? ` (${it.machine_no})` : ''}
                  </div>
                  <div className="flex justify-between">
                    <span>
                      {it.qty} {it.unit} x {formatRupiah(it.price)}
                    </span>
                    <span>{formatRupiah(it.subtotal)}</span>
                  </div>
                </div>
              ))}
              {order.express === 1 && (
                <div className="flex justify-between font-semibold">
                  <span>Layanan Express</span>
                  <span>Ya</span>
                </div>
              )}
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatRupiah(order.subtotal)}</span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between">
                  <span>Diskon</span>
                  <span>-{formatRupiah(order.discount)}</span>
                </div>
              )}
              {order.delivery_fee > 0 && (
                <div className="flex justify-between">
                  <span>Ongkir</span>
                  <span>{formatRupiah(order.delivery_fee)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-xs pt-1">
                <span>TOTAL</span>
                <span>Rp {formatRupiah(order.total)}</span>
              </div>
              <div className="flex justify-between">
                <span>Bayar ({order.payment_method.toUpperCase()})</span>
                <span>{formatRupiah(order.paid_amount)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>{remaining > 0 ? 'Sisa Tagihan' : 'Status'}</span>
                <span>{remaining > 0 ? `Rp ${formatRupiah(remaining)}` : 'LUNAS'}</span>
              </div>
            </div>

            <div className="pt-2 text-center space-y-1">
              <div>Estimasi Selesai:</div>
              <div className="font-bold">{formatDateTime(order.due_at)}</div>
              {order.notes && <div className="italic">Cat: {order.notes}</div>}
              {settings.receipt_footer && (
                <div className="pt-1 text-[10px] text-slate-600">{settings.receipt_footer}</div>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className={customer.phone ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-1'}>
          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[50px] rounded-2xl bg-slate-900 dark:bg-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Printer className="w-5 h-5" />
            Cetak Struk
          </button>
          {customer.phone && (
            <button
              type="button"
              onClick={handleWa}
              className="min-h-[50px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5" />
              Kirim WA
            </button>
          )}
        </div>

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={handleWebShare}
            className="flex-1 min-h-[46px] rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            Bagikan Teks
          </button>
          {isNewOrderSuccess && onNewOrder && (
            <button
              type="button"
              onClick={onNewOrder}
              className="flex-1 min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              Order Baru
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
