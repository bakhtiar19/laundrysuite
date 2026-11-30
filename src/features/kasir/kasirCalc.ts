import { db } from '../../db/client';
import type { PaymentStatus } from '../../db/types';
import { toLocalDateKey } from '../../lib/format';

export interface CartItemInput {
  serviceId: string;
  name: string;
  qty: number;
  unit: string;
  price: number;
  durationHours: number;
  machineNo?: string;
}

export interface CalcOrderInput {
  items: CartItemInput[];
  express: boolean;
  expressType: 'percent' | 'fixed';
  expressValue: number;
  discountType: 'fixed' | 'percent';
  discountValue: number;
  deliveryFee: number;
}

export interface CalcOrderOutput {
  baseSubtotal: number;
  expressFee: number;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  total: number;
}

export function calculateOrderTotals(input: CalcOrderInput): CalcOrderOutput {
  const baseSubtotal = input.items.reduce(
    (sum, item) => sum + Math.round(item.qty * item.price),
    0,
  );
  const expressFee = input.express
    ? input.expressType === 'percent'
      ? Math.round((baseSubtotal * input.expressValue) / 100)
      : Math.round(input.expressValue)
    : 0;
  const subtotal = baseSubtotal + expressFee;
  const rawDiscount =
    input.discountType === 'percent'
      ? Math.round((subtotal * input.discountValue) / 100)
      : Math.round(input.discountValue);
  const discountAmount = Math.max(0, Math.min(subtotal, rawDiscount));
  const deliveryFee = Math.max(0, Math.round(input.deliveryFee));
  const total = Math.max(0, subtotal - discountAmount + deliveryFee);

  return {
    baseSubtotal,
    expressFee,
    subtotal,
    discountAmount,
    deliveryFee,
    total,
  };
}

export interface CalcPaymentInput {
  total: number;
  mode: PaymentStatus;
  cashTendered: number;
}

export interface CalcPaymentOutput {
  paidAmount: number;
  change: number;
  remaining: number;
  paymentStatus: PaymentStatus;
}

export function calculatePayment(input: CalcPaymentInput): CalcPaymentOutput {
  const total = Math.max(0, Math.round(input.total));
  if (input.mode === 'belum_bayar') {
    return {
      paidAmount: 0,
      change: 0,
      remaining: total,
      paymentStatus: 'belum_bayar',
    };
  }
  if (input.mode === 'lunas') {
    const tendered = input.cashTendered > 0 ? Math.round(input.cashTendered) : total;
    const paidAmount = Math.min(total, tendered);
    const change = Math.max(0, tendered - total);
    return {
      paidAmount: total,
      change,
      remaining: 0,
      paymentStatus: paidAmount >= total ? 'lunas' : 'lunas',
    };
  }
  // DP mode
  const dp = Math.max(0, Math.min(total, Math.round(input.cashTendered)));
  const status: PaymentStatus = dp >= total ? 'lunas' : dp > 0 ? 'dp' : 'belum_bayar';
  return {
    paidAmount: dp,
    change: 0,
    remaining: Math.max(0, total - dp),
    paymentStatus: status,
  };
}

export function formatInvoiceNumber(prefix: string, dateKey: string, seq: number): string {
  const cleanPrefix = (prefix || 'INV').trim().toUpperCase();
  return `${cleanPrefix}-${dateKey}-${String(seq).padStart(3, '0')}`;
}

export async function generateNextInvoiceNo(prefix: string, now: number = Date.now()): Promise<string> {
  const dateKey = toLocalDateKey(now);
  const cleanPrefix = (prefix || 'INV').trim().toUpperCase();
  const pattern = `${cleanPrefix}-${dateKey}-%`;

  const row = await db.queryOne<{ max_no: string | null }>(
    `SELECT MAX(invoice_no) as max_no FROM orders WHERE invoice_no LIKE ?`,
    [pattern],
  );

  let nextSeq = 1;
  if (row?.max_no) {
    const parts = row.max_no.split('-');
    const lastNum = Number(parts[parts.length - 1]);
    if (Number.isFinite(lastNum) && lastNum > 0) {
      nextSeq = lastNum + 1;
    }
  }
  return formatInvoiceNumber(cleanPrefix, dateKey, nextSeq);
}
