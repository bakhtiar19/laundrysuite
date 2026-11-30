export type SqlParam = string | number | null | Uint8Array;
export type SqlRow = Record<string, unknown>;

export type ServiceType = 'kiloan' | 'satuan' | 'mandiri';
export type OrderStatus = 'baru' | 'diproses' | 'selesai' | 'diambil';
export type PaymentMethod = 'tunai' | 'qris' | 'transfer';
export type PaymentStatus = 'lunas' | 'dp' | 'belum_bayar';
export type DeliveryType = 'jemput' | 'antar' | 'keduanya';
export type DeliveryStatus = 'menunggu' | 'dalam_perjalanan' | 'selesai';
export type ReceiptSize = '58mm' | '80mm';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  loyalty_points: number;
  created_at: number;
}

export interface Service {
  id: string;
  name: string;
  type: ServiceType;
  unit: string;
  price: number;
  duration_hours: number;
  active: number;
  sort_order: number;
}

export interface Order {
  id: string;
  invoice_no: string;
  customer_id: string;
  status: OrderStatus;
  express: number;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  total: number;
  paid_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  due_at: number;
  picked_up_at: number | null;
  notes: string;
  cashier_name: string;
  created_at: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  service_id: string;
  name_snapshot: string;
  qty: number;
  unit: string;
  price: number;
  subtotal: number;
  machine_no: string;
}

export interface Delivery {
  id: string;
  order_id: string;
  type: 'jemput' | 'antar';
  address: string;
  scheduled_at: number;
  fee: number;
  status: DeliveryStatus;
}

export interface ReminderRecord {
  id: string;
  order_id: string | null;
  customer_id: string;
  type: string;
  sent_at: number | null;
  status: 'pending' | 'sent' | 'dismissed';
}

export interface Expense {
  id: string;
  category: string;
  amount: number;
  note: string;
  created_at: number;
}

export interface BusinessSettings {
  business_name: string;
  business_address: string;
  business_phone: string;
  business_logo: string;
  receipt_footer: string;
  receipt_size: ReceiptSize;
  invoice_prefix: string;
  express_type: 'percent' | 'fixed';
  express_value: number;
  default_delivery_fee: number;
  unpicked_reminder_days: number;
  inactive_customer_days: number;
  inactive_discount_text: string;
  loyalty_target_orders: number;
  cashier_name: string;
  pin_code: string;
  wa_template_ready: string;
  wa_template_unpaid: string;
  wa_template_unpicked: string;
  wa_template_delivery: string;
  wa_template_inactive: string;
  wa_template_receipt: string;
  setup_completed: string;
}

export interface DbEngineInfo {
  backend: 'opfs-sahpool' | 'opfs' | 'wa-sqlite-idb' | 'memory';
  persisted: boolean;
}

export interface DbDriver {
  init(): Promise<DbEngineInfo>;
  exec(sql: string, params?: SqlParam[]): Promise<void>;
  query<T = SqlRow>(sql: string, params?: SqlParam[]): Promise<T[]>;
  queryOne<T = SqlRow>(sql: string, params?: SqlParam[]): Promise<T | null>;
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  exportDb(): Promise<Uint8Array>;
  importDb(bytes: Uint8Array): Promise<void>;
}
