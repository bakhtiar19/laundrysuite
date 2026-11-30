import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  UserPlus,
  Zap,
  Truck,
  Tag,
  StickyNote,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  WashingMachine,
  Scale,
  Shirt,
  Users,
  Clock,
  Lock,
  ChevronDown,
  ChevronUp,
  User,
} from 'lucide-react';
import { db } from '../../db/client';
import { ensureWalkinCustomer, WALKIN_CUSTOMER_ID } from '../../db/seed';
import type {
  Customer,
  DeliveryType,
  Order,
  OrderItem,
  PaymentMethod,
  PaymentStatus,
  Service,
  ServiceType,
} from '../../db/types';
import { useAppStore } from '../../store/appStore';
import { formatRp, formatRupiah, generateId, haptic, normalizePhone } from '../../lib/format';
import { NumpadModal } from '../../components/NumpadModal';
import {
  calculateOrderTotals,
  calculatePayment,
  generateNextInvoiceNo,
  type CartItemInput,
} from './kasirCalc';
import { ReceiptModal } from './ReceiptModal';

const MACHINES = ['Mesin 1', 'Mesin 2', 'Mesin 3', 'Mesin 4', 'Dryer 1', 'Dryer 2'];

const TYPE_STYLE: Record<ServiceType, { bg: string; iconBg: string; badge: string }> = {
  kiloan: {
    bg: 'border-sky-200/80 dark:border-sky-900/60',
    iconBg: 'bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-400',
    badge: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60',
  },
  satuan: {
    bg: 'border-teal-200/80 dark:border-teal-900/60',
    iconBg: 'bg-teal-100 text-teal-600 dark:bg-teal-950 dark:text-teal-400',
    badge: 'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60',
  },
  mandiri: {
    bg: 'border-indigo-200/80 dark:border-indigo-900/60',
    iconBg: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400',
    badge: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60',
  },
};

export function KasirPage() {
  const { settings, license, refreshBadges, showToast } = useAppStore();

  const [services, setServices] = useState<Service[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [busyMachines, setBusyMachines] = useState<Set<string>>(new Set());

  // Optional customer selection
  const [showCustomerPicker, setShowCustomerPicker] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');

  // Service filter & cart
  const [serviceTab, setServiceTab] = useState<'all' | ServiceType>('all');
  const [cart, setCart] = useState<CartItemInput[]>([]);

  // Modals for numpad & machine picker
  const [kiloanModal, setKiloanModal] = useState<Service | null>(null);
  const [mandiriModal, setMandiriModal] = useState<Service | null>(null);
  const [selectedMachine, setSelectedMachine] = useState(MACHINES[0]);
  const [mandiriCycles, setMandiriCycles] = useState(1);

  // Order options
  const [express, setExpress] = useState(false);
  const [showDiscount, setShowDiscount] = useState(false);
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [discountValue, setDiscountValue] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [notes, setNotes] = useState('');

  // Delivery options
  const [enableDelivery, setEnableDelivery] = useState(false);
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('antar');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFee, setDeliveryFee] = useState(settings.default_delivery_fee || 5000);
  const [deliverySchedule, setDeliverySchedule] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600_000);
    d.setMinutes(0, 0, 0);
    return d.toISOString().slice(0, 16);
  });

  // Payment
  const [paymentMode, setPaymentMode] = useState<PaymentStatus>('lunas');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('tunai');
  const [cashTendered, setCashTendered] = useState(0);
  const [cashNumpadOpen, setCashNumpadOpen] = useState(false);
  const [discountNumpadOpen, setDiscountNumpadOpen] = useState(false);

  // Due date override
  const [customDueAt, setCustomDueAt] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Success receipt modal
  const [completedOrder, setCompletedOrder] = useState<{
    order: Order;
    items: OrderItem[];
    customer: Customer;
  } | null>(null);

  const loadData = async () => {
    await ensureWalkinCustomer();
    const [svcRows, custRows, busyRows] = await Promise.all([
      db.query<Service>('SELECT * FROM services WHERE active = 1 ORDER BY sort_order ASC, name ASC'),
      db.query<Customer>(
        `SELECT * FROM customers WHERE id != ? ORDER BY created_at DESC LIMIT 200`,
        [WALKIN_CUSTOMER_ID],
      ),
      db.query<{ machine_no: string }>(
        `SELECT oi.machine_no FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.machine_no != '' AND o.status IN ('baru', 'diproses')`,
      ),
    ]);
    setServices(svcRows);
    setCustomers(custRows);
    setBusyMachines(new Set(busyRows.map((r) => r.machine_no)));
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    setDeliveryFee(settings.default_delivery_fee || 0);
  }, [settings.default_delivery_fee]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 5);
    return customers
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 8);
  }, [customers, customerSearch]);

  const filteredServices = useMemo(() => {
    if (serviceTab === 'all') return services;
    return services.filter((s) => s.type === serviceTab);
  }, [services, serviceTab]);

  const totals = useMemo(
    () =>
      calculateOrderTotals({
        items: cart,
        express,
        expressType: settings.express_type,
        expressValue: settings.express_value,
        discountType,
        discountValue,
        deliveryFee: enableDelivery ? deliveryFee : 0,
      }),
    [cart, express, settings.express_type, settings.express_value, discountType, discountValue, enableDelivery, deliveryFee],
  );

  const payment = useMemo(
    () =>
      calculatePayment({
        total: totals.total,
        mode: paymentMode,
        cashTendered: paymentMethod === 'tunai' ? cashTendered : totals.total,
      }),
    [totals.total, paymentMode, paymentMethod, cashTendered],
  );

  const estimatedDueMs = useMemo(() => {
    if (customDueAt) {
      const parsed = new Date(customDueAt).getTime();
      if (Number.isFinite(parsed)) return parsed;
    }
    const maxHours = cart.reduce((m, it) => Math.max(m, it.durationHours), 24);
    const hours = express ? Math.max(1, Math.round(maxHours / 2)) : maxHours;
    return Date.now() + hours * 3600_000;
  }, [cart, express, customDueAt]);

  const handleSelectCustomer = (c: Customer) => {
    haptic(10);
    setSelectedCustomer(c);
    setCustomerSearch('');
    setShowCustomerPicker(false);
    if (c.address && !deliveryAddress) {
      setDeliveryAddress(c.address);
    }
  };

  const handleCreateInlineCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCustName.trim();
    const cleanPhone = normalizePhone(newCustPhone);
    if (!cleanName || cleanPhone.length < 8) {
      showToast('Isi nama dan nomor HP yang valid.', 'error');
      return;
    }
    const cust: Customer = {
      id: generateId(),
      name: cleanName,
      phone: cleanPhone,
      address: newCustAddress.trim(),
      notes: '',
      loyalty_points: 0,
      created_at: Date.now(),
    };
    await db.exec(
      `INSERT INTO customers (id, name, phone, address, notes, loyalty_points, created_at)
       VALUES (?, ?, ?, ?, '', 0, ?)`,
      [cust.id, cust.name, cust.phone, cust.address, cust.created_at],
    );
    haptic(15);
    setCustomers((prev) => [cust, ...prev]);
    setSelectedCustomer(cust);
    if (cust.address) setDeliveryAddress(cust.address);
    setShowNewCustomer(false);
    setShowCustomerPicker(false);
    setNewCustName('');
    setNewCustPhone('');
    setNewCustAddress('');
    showToast(`Pelanggan ${cust.name} ditambahkan`, 'success');
  };

  const handleServiceTap = (svc: Service) => {
    haptic(10);
    if (svc.type === 'kiloan') {
      setKiloanModal(svc);
      return;
    }
    if (svc.type === 'mandiri') {
      const firstFree = MACHINES.find((m) => !busyMachines.has(m)) || MACHINES[0];
      setSelectedMachine(firstFree);
      setMandiriCycles(1);
      setMandiriModal(svc);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.serviceId === svc.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          serviceId: svc.id,
          name: svc.name,
          qty: 1,
          unit: svc.unit,
          price: svc.price,
          durationHours: svc.duration_hours,
        },
      ];
    });
  };

  const updateSatuanQty = (serviceId: string, delta: number) => {
    haptic(8);
    setCart((prev) =>
      prev
        .map((it) => (it.serviceId === serviceId ? { ...it, qty: Math.max(0, it.qty + delta) } : it))
        .filter((it) => it.qty > 0),
    );
  };

  const resetOrderForm = () => {
    setSelectedCustomer(null);
    setShowCustomerPicker(false);
    setCart([]);
    setExpress(false);
    setShowDiscount(false);
    setDiscountValue(0);
    setShowNotes(false);
    setNotes('');
    setEnableDelivery(false);
    setDeliveryAddress('');
    setDeliveryFee(settings.default_delivery_fee || 0);
    setPaymentMode('lunas');
    setPaymentMethod('tunai');
    setCashTendered(0);
    setCustomDueAt('');
    setCompletedOrder(null);
    void loadData();
  };

  const handleSaveOrder = async () => {
    if (license?.isLocked) {
      showToast('Lisensi berakhir. Aktifkan token di menu Langganan.', 'error');
      return;
    }
    if (cart.length === 0) {
      showToast('Pilih minimal 1 layanan terlebih dahulu.', 'error');
      return;
    }

    setSaving(true);
    haptic(25);
    try {
      await ensureWalkinCustomer();
      const customerToUse: Customer = selectedCustomer ?? {
        id: WALKIN_CUSTOMER_ID,
        name: 'Pelanggan Umum',
        phone: '',
        address: '',
        notes: '',
        loyalty_points: 0,
        created_at: 0,
      };

      const now = Date.now();
      const invoiceNo = await generateNextInvoiceNo(settings.invoice_prefix, now);
      const orderId = generateId();
      const actualDeliveryFee = enableDelivery ? deliveryFee : 0;

      const order: Order = {
        id: orderId,
        invoice_no: invoiceNo,
        customer_id: customerToUse.id,
        status: 'baru',
        express: express ? 1 : 0,
        subtotal: totals.subtotal,
        discount: totals.discountAmount,
        delivery_fee: actualDeliveryFee,
        total: totals.total,
        paid_amount: payment.paidAmount,
        payment_method: paymentMethod,
        payment_status: payment.paymentStatus,
        due_at: estimatedDueMs,
        picked_up_at: null,
        notes: notes.trim(),
        cashier_name: settings.cashier_name || 'Kasir',
        created_at: now,
      };

      const orderItems: OrderItem[] = cart.map((c) => ({
        id: generateId(),
        order_id: orderId,
        service_id: c.serviceId,
        name_snapshot: c.name,
        qty: c.qty,
        unit: c.unit,
        price: c.price,
        subtotal: Math.round(c.qty * c.price),
        machine_no: c.machineNo || '',
      }));

      await db.transaction(async () => {
        await db.exec(
          `INSERT INTO orders (id, invoice_no, customer_id, status, express, subtotal, discount, delivery_fee, total, paid_amount, payment_method, payment_status, due_at, picked_up_at, notes, cashier_name, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
          [
            order.id,
            order.invoice_no,
            order.customer_id,
            order.status,
            order.express,
            order.subtotal,
            order.discount,
            order.delivery_fee,
            order.total,
            order.paid_amount,
            order.payment_method,
            order.payment_status,
            order.due_at,
            order.notes,
            order.cashier_name,
            order.created_at,
          ],
        );

        for (const it of orderItems) {
          await db.exec(
            `INSERT INTO order_items (id, order_id, service_id, name_snapshot, qty, unit, price, subtotal, machine_no)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [it.id, it.order_id, it.service_id, it.name_snapshot, it.qty, it.unit, it.price, it.subtotal, it.machine_no],
          );
        }

        if (enableDelivery) {
          const schedMs = new Date(deliverySchedule).getTime() || now + 2 * 3600_000;
          const types: Array<'jemput' | 'antar'> =
            deliveryType === 'keduanya' ? ['jemput', 'antar'] : [deliveryType];
          for (const t of types) {
            await db.exec(
              `INSERT INTO deliveries (id, order_id, type, address, scheduled_at, fee, status)
               VALUES (?, ?, ?, ?, ?, ?, 'menunggu')`,
              [
                generateId(),
                orderId,
                t,
                deliveryAddress.trim() || customerToUse.address || '-',
                schedMs,
                types.length === 2 ? Math.round(actualDeliveryFee / 2) : actualDeliveryFee,
              ],
            );
          }
        }

        if (selectedCustomer) {
          await db.exec(
            `UPDATE customers SET loyalty_points = loyalty_points + 1 WHERE id = ?`,
            [selectedCustomer.id],
          );
        }
      });

      await refreshBadges();
      setCompletedOrder({
        order,
        items: orderItems,
        customer: customerToUse,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan order.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Optional Customer Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowCustomerPicker((v) => !v)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left min-h-[38px]"
          >
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {selectedCustomer ? selectedCustomer.name : 'Pelanggan Umum (Opsional)'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {selectedCustomer
                  ? `${selectedCustomer.phone} • Poin ${selectedCustomer.loyalty_points}`
                  : 'Ketuk untuk pilih / tambah pelanggan'}
              </div>
            </div>
            {showCustomerPicker ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {selectedCustomer && (
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold"
              >
                Reset
              </button>
            )}
            <Link
              to="/customers"
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
              title="Daftar Pelanggan"
            >
              <Users className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {showCustomerPicker && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Cari nama atau nomor HP..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowNewCustomer((v) => !v)}
                className="min-h-[42px] px-3 rounded-xl bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                {showNewCustomer ? 'Tutup' : 'Baru'}
              </button>
            </div>

            {showNewCustomer ? (
              <form onSubmit={handleCreateInlineCustomer} className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Nama pelanggan *"
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    type="tel"
                    required
                    placeholder="No WA (08xx) *"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Alamat (opsional)"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="w-full min-h-[42px] rounded-xl bg-sky-600 text-white font-bold text-xs"
                >
                  Simpan & Pilih
                </button>
              </form>
            ) : (
              filteredCustomers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {filteredCustomers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectCustomer(c)}
                      className="px-3 py-1.5 min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/50 border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <span className="font-bold">{c.name}</span>
                      <span className="text-slate-500 ml-1">{c.phone.slice(-4)}</span>
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Services Filter & Grid */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'kiloan', label: 'Kiloan' },
                { id: 'satuan', label: 'Satuan' },
                { id: 'mandiri', label: 'Mandiri' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setServiceTab(t.id)}
                className={`px-3.5 py-1.5 min-h-[36px] rounded-full text-xs font-bold transition ${
                  serviceTab === t.id
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {cart.length > 0 && (
            <button
              type="button"
              onClick={resetOrderForm}
              className="text-xs font-semibold text-slate-500 hover:text-red-500 px-2 py-1"
            >
              Reset
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {filteredServices.map((svc) => {
            const satuanItem = svc.type === 'satuan' ? cart.find((c) => c.serviceId === svc.id) : null;
            const style = TYPE_STYLE[svc.type];
            const Icon =
              svc.type === 'kiloan' ? Scale : svc.type === 'mandiri' ? WashingMachine : Shirt;

            return (
              <div
                key={svc.id}
                className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition shadow-xs ${
                  satuanItem
                    ? 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-400 dark:border-teal-700'
                    : `bg-white dark:bg-slate-900 ${style.bg}`
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleServiceTap(svc)}
                  className="text-left space-y-2 w-full active:scale-[0.98] transition"
                >
                  <div className="flex items-center justify-between">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${style.iconBg}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${style.badge}`}>
                      {svc.type}
                    </span>
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                      {svc.name}
                    </div>
                    <div className="text-xs font-extrabold text-sky-600 dark:text-sky-400 mt-0.5">
                      {formatRp(svc.price)} <span className="font-normal text-slate-400">/ {svc.unit}</span>
                    </div>
                  </div>
                </button>

                {svc.type === 'satuan' && satuanItem && (
                  <div className="flex items-center justify-between pt-1.5 border-t border-teal-200 dark:border-teal-800">
                    <button
                      type="button"
                      onClick={() => updateSatuanQty(svc.id, -1)}
                      className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="font-extrabold text-sm">{satuanItem.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateSatuanQty(svc.id, 1)}
                      className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Cart Items */}
      {cart.length > 0 && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Keranjang ({cart.length} item)
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {cart.map((it, idx) => (
              <div key={`${it.serviceId}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate">
                    {it.name} {it.machineNo ? `(${it.machineNo})` : ''}
                  </div>
                  <div className="text-xs text-slate-500">
                    {it.qty} {it.unit} x {formatRp(it.price)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-extrabold text-sm">
                    {formatRp(Math.round(it.qty * it.price))}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
                    aria-label="Hapus item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quick Options */}
      <section className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={() => {
            haptic(10);
            setExpress((v) => !v);
          }}
          className={`min-h-[44px] px-2 rounded-xl border font-bold text-[11px] flex flex-col items-center justify-center gap-0.5 transition ${
            express
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 text-amber-800 dark:text-amber-300'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Zap className="w-4 h-4" />
          <span>Express</span>
        </button>

        <button
          type="button"
          onClick={() => {
            haptic(10);
            setEnableDelivery((v) => !v);
          }}
          className={`min-h-[44px] px-2 rounded-xl border font-bold text-[11px] flex flex-col items-center justify-center gap-0.5 transition ${
            enableDelivery
              ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-400 text-sky-700 dark:text-sky-300'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Antar</span>
        </button>

        <button
          type="button"
          onClick={() => setShowDiscount((v) => !v)}
          className={`min-h-[44px] px-2 rounded-xl border font-bold text-[11px] flex flex-col items-center justify-center gap-0.5 transition ${
            discountValue > 0 || showDiscount
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 text-emerald-700 dark:text-emerald-300'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Tag className="w-4 h-4" />
          <span>Diskon</span>
        </button>

        <button
          type="button"
          onClick={() => setShowNotes((v) => !v)}
          className={`min-h-[44px] px-2 rounded-xl border font-bold text-[11px] flex flex-col items-center justify-center gap-0.5 transition ${
            notes || showNotes
              ? 'bg-slate-100 dark:bg-slate-800 border-slate-400 text-slate-900 dark:text-white'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <StickyNote className="w-4 h-4" />
          <span>Catatan</span>
        </button>
      </section>

      {/* Expandable Delivery Panel */}
      {enableDelivery && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-sky-200 dark:border-sky-800 p-3.5 space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            {(['jemput', 'antar', 'keduanya'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDeliveryType(t)}
                className={`min-h-[38px] rounded-xl text-xs font-bold capitalize border ${
                  deliveryType === t
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder="Alamat antar/jemput"
            value={deliveryAddress}
            onChange={(e) => setDeliveryAddress(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Jadwal</label>
              <input
                type="datetime-local"
                value={deliverySchedule}
                onChange={(e) => setDeliverySchedule(e.target.value)}
                className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Ongkir (Rp)</label>
              <input
                type="number"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
          </div>
        </div>
      )}

      {/* Expandable Discount */}
      {showDiscount && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 dark:border-emerald-800 p-3 flex items-center gap-2">
          <div className="flex rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setDiscountType('fixed')}
              className={`px-3 min-h-[40px] text-xs font-bold ${
                discountType === 'fixed' ? 'bg-emerald-600 text-white' : 'bg-slate-50 dark:bg-slate-800'
              }`}
            >
              Rp
            </button>
            <button
              type="button"
              onClick={() => setDiscountType('percent')}
              className={`px-3 min-h-[40px] text-xs font-bold ${
                discountType === 'percent' ? 'bg-emerald-600 text-white' : 'bg-slate-50 dark:bg-slate-800'
              }`}
            >
              %
            </button>
          </div>
          <button
            type="button"
            onClick={() => setDiscountNumpadOpen(true)}
            className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-left font-bold text-sm"
          >
            {discountType === 'percent' ? `${discountValue}%` : formatRp(discountValue)}
          </button>
        </div>
      )}

      {/* Expandable Notes */}
      {showNotes && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
          <input
            type="text"
            placeholder="Catatan khusus (mis. pisah luntur, tanpa pewangi)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
        </div>
      )}

      {/* Payment & Checkout Card */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            Estimasi Selesai:
          </span>
          <input
            type="datetime-local"
            value={customDueAt || new Date(estimatedDueMs - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
            onChange={(e) => setCustomDueAt(e.target.value)}
            className="text-xs font-semibold bg-transparent border-b border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'lunas', label: 'Lunas' },
              { id: 'dp', label: 'DP' },
              { id: 'belum_bayar', label: 'Bayar Nanti' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                haptic(10);
                setPaymentMode(m.id);
                if (m.id === 'lunas') setCashTendered(totals.total);
                if (m.id === 'dp') setCashNumpadOpen(true);
              }}
              className={`min-h-[42px] rounded-xl font-bold text-xs border transition ${
                paymentMode === m.id
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {paymentMode !== 'belum_bayar' && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {(['tunai', 'qris', 'transfer'] as const).map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setPaymentMethod(pm)}
                  className={`min-h-[38px] rounded-xl text-xs font-bold uppercase border ${
                    paymentMethod === pm
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>

            {paymentMethod === 'tunai' && (
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCashTendered(totals.total)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold border border-emerald-200 dark:border-emerald-800"
                  >
                    Pas
                  </button>
                  {[20000, 50000, 100000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashTendered(amt)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                    >
                      {formatRupiah(amt)}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCashNumpadOpen(true)}
                  className="px-3 py-1.5 min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-xs"
                >
                  Bayar: {formatRp(cashTendered || (paymentMode === 'lunas' ? totals.total : 0))}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Totals Summary */}
        {(totals.expressFee > 0 || totals.discountAmount > 0 || totals.deliveryFee > 0 || payment.change > 0 || payment.remaining > 0) && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
            {totals.expressFee > 0 && (
              <div className="flex justify-between text-amber-600">
                <span>Express</span>
                <span>+{formatRp(totals.expressFee)}</span>
              </div>
            )}
            {totals.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Diskon</span>
                <span>-{formatRp(totals.discountAmount)}</span>
              </div>
            )}
            {totals.deliveryFee > 0 && (
              <div className="flex justify-between text-sky-600">
                <span>Ongkir</span>
                <span>+{formatRp(totals.deliveryFee)}</span>
              </div>
            )}
            {payment.change > 0 && (
              <div className="flex justify-between font-bold text-emerald-600">
                <span>Kembalian</span>
                <span>{formatRp(payment.change)}</span>
              </div>
            )}
            {payment.remaining > 0 && (
              <div className="flex justify-between font-bold text-red-500">
                <span>Sisa Tagihan</span>
                <span>{formatRp(payment.remaining)}</span>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          disabled={saving || license?.isLocked || cart.length === 0}
          onClick={handleSaveOrder}
          className="w-full min-h-[54px] rounded-2xl bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-700 hover:to-teal-700 active:scale-[0.99] text-white font-extrabold text-base shadow-lg shadow-sky-600/25 flex items-center justify-between px-5 disabled:opacity-45 transition"
        >
          {license?.isLocked ? (
            <span className="flex items-center gap-2 mx-auto">
              <Lock className="w-5 h-5" />
              Lisensi Terkunci
            </span>
          ) : (
            <>
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5" />
                {saving ? 'Menyimpan...' : 'Simpan Order'}
              </span>
              <span className="font-mono text-lg">{formatRp(totals.total)}</span>
            </>
          )}
        </button>
      </section>

      {/* Kiloan Weight Numpad */}
      {kiloanModal && (
        <NumpadModal
          title={kiloanModal.name}
          subtitle={`${formatRp(kiloanModal.price)} / ${kiloanModal.unit}`}
          allowDecimal
          unitLabel={kiloanModal.unit}
          presets={[
            { label: '1 kg', value: 1 },
            { label: '2 kg', value: 2 },
            { label: '3 kg', value: 3 },
            { label: '5 kg', value: 5 },
          ]}
          onClose={() => setKiloanModal(null)}
          onConfirm={(val) => {
            if (val <= 0) {
              setKiloanModal(null);
              return;
            }
            setCart((prev) => [
              ...prev,
              {
                serviceId: kiloanModal.id,
                name: kiloanModal.name,
                qty: val,
                unit: kiloanModal.unit,
                price: kiloanModal.price,
                durationHours: kiloanModal.duration_hours,
              },
            ]);
            setKiloanModal(null);
          }}
        />
      )}

      {/* Mandiri Machine Picker Modal */}
      {mandiriModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-4 pb-6 safe-bottom space-y-4">
            <h3 className="font-bold text-base">{mandiriModal.name}</h3>
            <div className="grid grid-cols-2 gap-2">
              {MACHINES.map((m) => {
                const isBusy = busyMachines.has(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedMachine(m)}
                    className={`min-h-[46px] rounded-xl border px-3 text-xs font-bold flex items-center justify-between ${
                      selectedMachine === m
                        ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span>{m}</span>
                    <span className={isBusy ? 'text-red-500' : 'text-emerald-600'}>
                      {isBusy ? 'Terpakai' : 'Kosong'}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Jumlah Siklus</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMandiriCycles((c) => Math.max(1, c - 1))}
                  className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="font-bold text-lg">{mandiriCycles}</span>
                <button
                  type="button"
                  onClick={() => setMandiriCycles((c) => c + 1)}
                  className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMandiriModal(null)}
                className="flex-1 min-h-[48px] rounded-2xl border border-slate-300 dark:border-slate-700 font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setCart((prev) => [
                    ...prev,
                    {
                      serviceId: mandiriModal.id,
                      name: mandiriModal.name,
                      qty: mandiriCycles,
                      unit: mandiriModal.unit,
                      price: mandiriModal.price,
                      durationHours: mandiriModal.duration_hours * mandiriCycles,
                      machineNo: selectedMachine,
                    },
                  ]);
                  setMandiriModal(null);
                }}
                className="flex-1 min-h-[48px] rounded-2xl bg-sky-600 text-white font-bold"
              >
                Tambahkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cash Numpad */}
      {cashNumpadOpen && (
        <NumpadModal
          title={paymentMode === 'dp' ? 'Nominal DP' : 'Uang Diterima'}
          subtitle={`Total Tagihan: ${formatRp(totals.total)}`}
          initialValue={cashTendered}
          presets={[
            { label: 'Pas', value: totals.total },
            { label: '20rb', value: 20000 },
            { label: '50rb', value: 50000 },
            { label: '100rb', value: 100000 },
          ]}
          onClose={() => setCashNumpadOpen(false)}
          onConfirm={(v) => {
            setCashTendered(v);
            setCashNumpadOpen(false);
          }}
        />
      )}

      {/* Discount Numpad */}
      {discountNumpadOpen && (
        <NumpadModal
          title={`Diskon (${discountType === 'percent' ? '%' : 'Rp'})`}
          initialValue={discountValue}
          onClose={() => setDiscountNumpadOpen(false)}
          onConfirm={(v) => {
            setDiscountValue(discountType === 'percent' ? Math.min(100, v) : v);
            setDiscountNumpadOpen(false);
          }}
        />
      )}

      {/* Order Success & Receipt Modal */}
      {completedOrder && (
        <ReceiptModal
          order={completedOrder.order}
          items={completedOrder.items}
          customer={completedOrder.customer}
          settings={settings}
          isNewOrderSuccess
          onNewOrder={resetOrderForm}
          onClose={resetOrderForm}
        />
      )}
    </div>
  );
}
