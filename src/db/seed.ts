import { db } from './client';
import { runMigrations } from './migrations';
import type { BusinessSettings, Service } from './types';
import { generateId } from '../lib/format';

export const DEFAULT_WA_TEMPLATES = {
  wa_template_ready:
    'Halo {nama}, cucian Anda dengan nota *{nota}* di *{nama_usaha}* sudah SELESAI dan siap diambil. Total: Rp {total}. Sisa bayar: Rp {sisa}. Terima kasih!',
  wa_template_unpaid:
    'Halo {nama}, pengingat tagihan nota *{nota}* di *{nama_usaha}* sebesar Rp {total} (sisa Rp {sisa}). Mohon konfirmasinya ya. Terima kasih!',
  wa_template_unpicked:
    'Halo {nama}, cucian nota *{nota}* di *{nama_usaha}* sudah selesai dan menunggu diambil. Alamat: {alamat}. Kami tunggu ya!',
  wa_template_delivery:
    'Halo {nama}, kurir *{nama_usaha}* siap mengantar/menjemput cucian Anda (nota *{nota}*). Mohon pastikan ada di lokasi ya!',
  wa_template_inactive:
    'Halo {nama}, kami kangen cucian Anda di *{nama_usaha}*! Yuk cuci lagi hari ini, ada promo spesial {diskon} untuk pelanggan setia.',
  wa_template_receipt:
    '*{nama_usaha}*\n{alamat}\n\nNota: *{nota}*\nPelanggan: {nama}\n{rincian}\nTotal: Rp {total}\nBayar: Rp {bayar}\nSisa: Rp {sisa}\nEstimasi selesai: {estimasi}\n\nTerima kasih!',
};

export const DEFAULT_SETTINGS: BusinessSettings = {
  business_name: '',
  business_address: '',
  business_phone: '',
  business_logo: '',
  receipt_footer: 'Barang tidak diambil >30 hari bukan tanggung jawab kami.',
  receipt_size: '58mm',
  invoice_prefix: 'INV',
  express_type: 'percent',
  express_value: 50,
  default_delivery_fee: 5000,
  unpicked_reminder_days: 3,
  inactive_customer_days: 30,
  inactive_discount_text: 'diskon 10%',
  loyalty_target_orders: 10,
  cashier_name: 'Kasir',
  pin_code: '',
  ...DEFAULT_WA_TEMPLATES,
  setup_completed: '0',
};

export const WALKIN_CUSTOMER_ID = 'walkin';

export const DEFAULT_SERVICES: Array<Omit<Service, 'id'>> = [
  { name: 'Cuci + Setrika Kiloan', type: 'kiloan', unit: 'kg', price: 7000, duration_hours: 48, active: 1, sort_order: 1 },
  { name: 'Laundry Satuan', type: 'satuan', unit: 'pcs', price: 20000, duration_hours: 48, active: 1, sort_order: 2 },
  { name: 'Laundry Mandiri', type: 'mandiri', unit: 'siklus', price: 12000, duration_hours: 1, active: 1, sort_order: 3 },
];

export async function ensureWalkinCustomer(): Promise<void> {
  await db.exec(
    `INSERT OR IGNORE INTO customers (id, name, phone, address, notes, loyalty_points, created_at)
     VALUES (?, 'Pelanggan Umum', '', '', '', 0, 0)`,
    [WALKIN_CUSTOMER_ID],
  );
}

export async function seedDefaultServicesIfEmpty(): Promise<void> {
  await ensureWalkinCustomer();
  const countRow = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM services');
  if (countRow && countRow.cnt > 0) return;

  await db.transaction(async () => {
    for (const s of DEFAULT_SERVICES) {
      await db.exec(
        `INSERT INTO services (id, name, type, unit, price, duration_hours, active, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [generateId(), s.name, s.type, s.unit, s.price, s.duration_hours, s.active, s.sort_order],
      );
    }
  });
}

export async function loadAllSettings(): Promise<BusinessSettings> {
  const rows = await db.query<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    business_name: map.get('business_name') ?? DEFAULT_SETTINGS.business_name,
    business_address: map.get('business_address') ?? DEFAULT_SETTINGS.business_address,
    business_phone: map.get('business_phone') ?? DEFAULT_SETTINGS.business_phone,
    business_logo: map.get('business_logo') ?? DEFAULT_SETTINGS.business_logo,
    receipt_footer: map.get('receipt_footer') ?? DEFAULT_SETTINGS.receipt_footer,
    receipt_size: (map.get('receipt_size') as BusinessSettings['receipt_size']) ?? DEFAULT_SETTINGS.receipt_size,
    invoice_prefix: map.get('invoice_prefix') ?? DEFAULT_SETTINGS.invoice_prefix,
    express_type: (map.get('express_type') as BusinessSettings['express_type']) ?? DEFAULT_SETTINGS.express_type,
    express_value: Number(map.get('express_value') ?? DEFAULT_SETTINGS.express_value),
    default_delivery_fee: Number(map.get('default_delivery_fee') ?? DEFAULT_SETTINGS.default_delivery_fee),
    unpicked_reminder_days: Number(map.get('unpicked_reminder_days') ?? DEFAULT_SETTINGS.unpicked_reminder_days),
    inactive_customer_days: Number(map.get('inactive_customer_days') ?? DEFAULT_SETTINGS.inactive_customer_days),
    inactive_discount_text: map.get('inactive_discount_text') ?? DEFAULT_SETTINGS.inactive_discount_text,
    loyalty_target_orders: Number(map.get('loyalty_target_orders') ?? DEFAULT_SETTINGS.loyalty_target_orders),
    cashier_name: map.get('cashier_name') ?? DEFAULT_SETTINGS.cashier_name,
    pin_code: map.get('pin_code') ?? DEFAULT_SETTINGS.pin_code,
    wa_template_ready: map.get('wa_template_ready') ?? DEFAULT_SETTINGS.wa_template_ready,
    wa_template_unpaid: map.get('wa_template_unpaid') ?? DEFAULT_SETTINGS.wa_template_unpaid,
    wa_template_unpicked: map.get('wa_template_unpicked') ?? DEFAULT_SETTINGS.wa_template_unpicked,
    wa_template_delivery: map.get('wa_template_delivery') ?? DEFAULT_SETTINGS.wa_template_delivery,
    wa_template_inactive: map.get('wa_template_inactive') ?? DEFAULT_SETTINGS.wa_template_inactive,
    wa_template_receipt: map.get('wa_template_receipt') ?? DEFAULT_SETTINGS.wa_template_receipt,
    setup_completed: map.get('setup_completed') ?? DEFAULT_SETTINGS.setup_completed,
  };
}

export async function saveSettings(partial: Partial<BusinessSettings>): Promise<void> {
  await db.transaction(async () => {
    for (const [k, v] of Object.entries(partial)) {
      if (v === undefined) continue;
      await db.exec(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [k, String(v)],
      );
    }
  });
}

export async function seedDemoData(): Promise<void> {
  await runMigrations({
    exec: (s, p) => db.exec(s, p),
    query: (s, p) => db.query(s, p),
  });
  await seedDefaultServicesIfEmpty();
  const services = await db.query<Service>('SELECT * FROM services WHERE active = 1 ORDER BY sort_order ASC');
  if (services.length === 0) return;

  const now = Date.now();
  const hour = 3600 * 1000;
  const day = 24 * hour;

  const demoCustomers = [
    { id: generateId(), name: 'Ibu Sari', phone: '6281234567801', address: 'Jl. Melati No. 12', notes: 'Pewangi lavender', loyalty_points: 4 },
    { id: generateId(), name: 'Pak Budi', phone: '6281234567802', address: 'Komp. Griya Asri B4', notes: '', loyalty_points: 2 },
    { id: generateId(), name: 'Mbak Rina', phone: '6281234567803', address: 'Jl. Kenanga No. 5', notes: 'Pisah baju putih', loyalty_points: 9 },
    { id: generateId(), name: 'Mas Andi', phone: '6281234567804', address: 'Kos Putra Melati', notes: '', loyalty_points: 1 },
  ];

  await db.transaction(async () => {
    for (const c of demoCustomers) {
      await db.exec(
        `INSERT INTO customers (id, name, phone, address, notes, loyalty_points, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [c.id, c.name, c.phone, c.address, c.notes, c.loyalty_points, now - 40 * day],
      );
    }

    const demoOrders = [
      {
        id: generateId(),
        invoice_no: 'INV-DEMO-001',
        customer_id: demoCustomers[0].id,
        status: 'selesai',
        express: 0,
        subtotal: 21000,
        discount: 0,
        delivery_fee: 0,
        total: 21000,
        paid_amount: 21000,
        payment_method: 'tunai',
        payment_status: 'lunas',
        due_at: now + 6 * hour,
        picked_up_at: null,
        notes: '',
        created_at: now - 4 * day,
        service: services[0],
        qty: 3,
      },
      {
        id: generateId(),
        invoice_no: 'INV-DEMO-002',
        customer_id: demoCustomers[1].id,
        status: 'diproses',
        express: 1,
        subtotal: 37500,
        discount: 0,
        delivery_fee: 5000,
        total: 42500,
        paid_amount: 20000,
        payment_method: 'qris',
        payment_status: 'dp',
        due_at: now + 12 * hour,
        picked_up_at: null,
        notes: 'Antar sore jam 5',
        created_at: now - 2 * hour,
        service: services[3] ?? services[0],
        qty: 1,
      },
      {
        id: generateId(),
        invoice_no: 'INV-DEMO-003',
        customer_id: demoCustomers[2].id,
        status: 'baru',
        express: 0,
        subtotal: 28000,
        discount: 0,
        delivery_fee: 0,
        total: 28000,
        paid_amount: 0,
        payment_method: 'tunai',
        payment_status: 'belum_bayar',
        due_at: now + 48 * hour,
        picked_up_at: null,
        notes: 'Pisah baju putih',
        created_at: now - 1 * hour,
        service: services[0],
        qty: 4,
      },
    ];

    for (const o of demoOrders) {
      await db.exec(
        `INSERT INTO orders (id, invoice_no, customer_id, status, express, subtotal, discount, delivery_fee, total, paid_amount, payment_method, payment_status, due_at, picked_up_at, notes, cashier_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Kasir', ?)`,
        [
          o.id,
          o.invoice_no,
          o.customer_id,
          o.status,
          o.express,
          o.subtotal,
          o.discount,
          o.delivery_fee,
          o.total,
          o.paid_amount,
          o.payment_method,
          o.payment_status,
          o.due_at,
          o.picked_up_at,
          o.notes,
          o.created_at,
        ],
      );
      await db.exec(
        `INSERT INTO order_items (id, order_id, service_id, name_snapshot, qty, unit, price, subtotal, machine_no)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '')`,
        [
          generateId(),
          o.id,
          o.service.id,
          o.service.name,
          o.qty,
          o.service.unit,
          o.service.price,
          o.subtotal,
        ],
      );
    }

    await db.exec(
      `INSERT INTO deliveries (id, order_id, type, address, scheduled_at, fee, status)
       VALUES (?, ?, 'antar', ?, ?, 5000, 'menunggu')`,
      [generateId(), demoOrders[1].id, demoCustomers[1].address, now + 5 * hour],
    );

    await db.exec(
      `INSERT INTO expenses (id, category, amount, note, created_at)
       VALUES (?, 'Deterjen & Pewangi', 45000, 'Stok mingguan', ?)`,
      [generateId(), now - 1 * day],
    );
  });
}
