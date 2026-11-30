import type { BusinessSettings, Customer, Order, OrderItem } from '../../db/types';
import { formatDateTime, formatRupiah } from '../../lib/format';

export function buildReceiptText(
  order: Order,
  items: OrderItem[],
  customer: Customer,
  settings: BusinessSettings,
): string {
  const lines = items
    .map(
      (it) =>
        `- ${it.name_snapshot}${it.machine_no ? ` (${it.machine_no})` : ''}: ${it.qty} ${it.unit} x ${formatRupiah(it.price)} = Rp ${formatRupiah(it.subtotal)}`,
    )
    .join('\n');

  const remaining = Math.max(0, order.total - order.paid_amount);

  return (settings.wa_template_receipt || '')
    .replace(/\{nama_usaha\}/g, settings.business_name)
    .replace(/\{alamat\}/g, settings.business_address)
    .replace(/\{nota\}/g, order.invoice_no)
    .replace(/\{nama\}/g, customer.name)
    .replace(/\{rincian\}/g, lines)
    .replace(/\{total\}/g, formatRupiah(order.total))
    .replace(/\{bayar\}/g, formatRupiah(order.paid_amount))
    .replace(/\{sisa\}/g, formatRupiah(remaining))
    .replace(/\{estimasi\}/g, formatDateTime(order.due_at));
}
