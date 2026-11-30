import { describe, expect, it } from 'vitest';
import {
  calculateOrderTotals,
  calculatePayment,
  formatInvoiceNumber,
} from '../features/kasir/kasirCalc';
import { formatRupiah, normalizePhone } from '../lib/format';

describe('kasirCalc & format helpers', () => {
  it('calculates order totals with express percent, discount, and delivery fee', () => {
    const out = calculateOrderTotals({
      items: [
        { serviceId: '1', name: 'Cuci Setrika', qty: 3.5, unit: 'kg', price: 7000, durationHours: 48 },
      ],
      express: true,
      expressType: 'percent',
      expressValue: 50,
      discountType: 'fixed',
      discountValue: 2000,
      deliveryFee: 5000,
    });
    expect(out.baseSubtotal).toBe(24500);
    expect(out.expressFee).toBe(12250);
    expect(out.subtotal).toBe(36750);
    expect(out.discountAmount).toBe(2000);
    expect(out.total).toBe(39750);
  });

  it('clamps percent discount to subtotal', () => {
    const out = calculateOrderTotals({
      items: [{ serviceId: '1', name: 'Jaket', qty: 1, unit: 'pcs', price: 20000, durationHours: 24 }],
      express: false,
      expressType: 'fixed',
      expressValue: 5000,
      discountType: 'percent',
      discountValue: 120,
      deliveryFee: 0,
    });
    expect(out.discountAmount).toBe(20000);
    expect(out.total).toBe(0);
  });

  it('calculates payment for lunas, dp, and belum_bayar', () => {
    const lunas = calculatePayment({ total: 35000, mode: 'lunas', cashTendered: 50000 });
    expect(lunas.paidAmount).toBe(35000);
    expect(lunas.change).toBe(15000);
    expect(lunas.remaining).toBe(0);
    expect(lunas.paymentStatus).toBe('lunas');

    const dp = calculatePayment({ total: 35000, mode: 'dp', cashTendered: 15000 });
    expect(dp.paidAmount).toBe(15000);
    expect(dp.remaining).toBe(20000);
    expect(dp.paymentStatus).toBe('dp');

    const unpaid = calculatePayment({ total: 35000, mode: 'belum_bayar', cashTendered: 0 });
    expect(unpaid.paidAmount).toBe(0);
    expect(unpaid.remaining).toBe(35000);
    expect(unpaid.paymentStatus).toBe('belum_bayar');
  });

  it('formats invoice numbers and normalizes Indonesian phone numbers', () => {
    expect(formatInvoiceNumber('inv', '261130', 1)).toBe('INV-261130-001');
    expect(formatInvoiceNumber('LS', '261130', 42)).toBe('LS-261130-042');
    expect(normalizePhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizePhone('+62 812 9999 0000')).toBe('6281299990000');
    expect(formatRupiah(12500)).toBe('12.500');
  });
});
