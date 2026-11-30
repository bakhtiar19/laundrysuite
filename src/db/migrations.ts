import type { SqlParam, SqlRow } from './types';

export interface Migration {
  version: number;
  name: string;
  up: string[];
}

export const CURRENT_SCHEMA_VERSION = 1;

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    up: [
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        address TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        loyalty_points INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS services (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('kiloan', 'satuan', 'mandiri')),
        unit TEXT NOT NULL,
        price INTEGER NOT NULL,
        duration_hours INTEGER NOT NULL DEFAULT 48,
        active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0
      );`,
      `CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        invoice_no TEXT NOT NULL UNIQUE,
        customer_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('baru', 'diproses', 'selesai', 'diambil')),
        express INTEGER NOT NULL DEFAULT 0,
        subtotal INTEGER NOT NULL,
        discount INTEGER NOT NULL DEFAULT 0,
        delivery_fee INTEGER NOT NULL DEFAULT 0,
        total INTEGER NOT NULL,
        paid_amount INTEGER NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL DEFAULT 'tunai',
        payment_status TEXT NOT NULL CHECK (payment_status IN ('lunas', 'dp', 'belum_bayar')),
        due_at INTEGER NOT NULL,
        picked_up_at INTEGER,
        notes TEXT NOT NULL DEFAULT '',
        cashier_name TEXT NOT NULL DEFAULT 'Kasir',
        created_at INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS order_items (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        service_id TEXT NOT NULL,
        name_snapshot TEXT NOT NULL,
        qty REAL NOT NULL,
        unit TEXT NOT NULL,
        price INTEGER NOT NULL,
        subtotal INTEGER NOT NULL,
        machine_no TEXT NOT NULL DEFAULT ''
      );`,
      `CREATE TABLE IF NOT EXISTS deliveries (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('jemput', 'antar')),
        address TEXT NOT NULL,
        scheduled_at INTEGER NOT NULL,
        fee INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL CHECK (status IN ('menunggu', 'dalam_perjalanan', 'selesai'))
      );`,
      `CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        order_id TEXT,
        customer_id TEXT NOT NULL,
        type TEXT NOT NULL,
        sent_at INTEGER,
        status TEXT NOT NULL DEFAULT 'pending',
        UNIQUE(order_id, type)
      );`,
      `CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        amount INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS license (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);`,
      `CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);`,
      `CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);`,
      `CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);`,
      `CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);`,
      `CREATE INDEX IF NOT EXISTS idx_deliveries_scheduled ON deliveries(scheduled_at);`,
    ],
  },
];

export interface RawSqlRunner {
  exec(sql: string, params?: SqlParam[]): Promise<void>;
  query<T = SqlRow>(sql: string, params?: SqlParam[]): Promise<T[]>;
}

export async function runMigrations(runner: RawSqlRunner): Promise<number> {
  await runner.exec(
    `CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  );
  const rows = await runner.query<{ value: string }>(
    `SELECT value FROM app_meta WHERE key = 'schema_version'`,
  );
  let currentVersion = rows.length > 0 ? Number(rows[0].value) || 0 : 0;

  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      await runner.exec('BEGIN IMMEDIATE;');
      try {
        for (const stmt of migration.up) {
          await runner.exec(stmt);
        }
        await runner.exec(
          `INSERT INTO app_meta (key, value) VALUES ('schema_version', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
          [String(migration.version)],
        );
        await runner.exec('COMMIT;');
        currentVersion = migration.version;
      } catch (err) {
        await runner.exec('ROLLBACK;');
        throw err;
      }
    }
  }
  return currentVersion;
}
