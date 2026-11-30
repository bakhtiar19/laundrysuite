import { create } from 'zustand';
import { db } from '../db/client';
import { DEFAULT_SETTINGS, loadAllSettings, seedDefaultServicesIfEmpty } from '../db/seed';
import type { BusinessSettings, DbEngineInfo } from '../db/types';
import { getLicenseStatus, type LicenseStatus } from '../features/lisensi/licenseService';

export interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
  undoLabel?: string;
  onUndo?: () => void;
}

interface AppState {
  initialized: boolean;
  initError: string | null;
  dbEngine: DbEngineInfo | null;
  settings: BusinessSettings;
  license: LicenseStatus | null;
  pendingReminderCount: number;
  lastBackupAt: number | null;
  darkMode: boolean;
  pinUnlocked: boolean;
  toast: ToastState | null;

  bootstrap: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshLicense: () => Promise<void>;
  refreshBadges: () => Promise<void>;
  setDarkMode: (dark: boolean) => void;
  unlockPin: () => void;
  lockPin: () => void;
  showToast: (
    message: string,
    type?: 'success' | 'error' | 'info',
    undo?: { label: string; onUndo: () => void },
  ) => void;
  clearToast: () => void;
}

const DARK_KEY = 'laundrysuite_dark_mode';

function applyDarkClass(dark: boolean) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', dark);
}

const initialDark = (() => {
  try {
    const saved = localStorage.getItem(DARK_KEY);
    if (saved !== null) {
      const val = saved === '1';
      applyDarkClass(val);
      return val;
    }
  } catch {
    // ignore
  }
  return false;
})();

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  initError: null,
  dbEngine: null,
  settings: DEFAULT_SETTINGS,
  license: null,
  pendingReminderCount: 0,
  lastBackupAt: null,
  darkMode: initialDark,
  pinUnlocked: false,
  toast: null,

  bootstrap: async () => {
    try {
      const engine = await db.init();
      await seedDefaultServicesIfEmpty();
      const settings = await loadAllSettings();
      const license =
        settings.setup_completed === '1' ? await getLicenseStatus() : null;
      const backupMeta = await db.queryOne<{ value: string }>(
        `SELECT value FROM app_meta WHERE key = 'last_backup_at'`,
      );
      set({
        initialized: true,
        initError: null,
        dbEngine: engine,
        settings,
        license,
        lastBackupAt: backupMeta ? Number(backupMeta.value) || null : null,
        pinUnlocked: !settings.pin_code,
      });
      await get().refreshBadges();
    } catch (err) {
      set({
        initialized: true,
        initError: err instanceof Error ? err.message : 'Gagal memuat database lokal.',
      });
    }
  },

  refreshSettings: async () => {
    const settings = await loadAllSettings();
    set({ settings });
  },

  refreshLicense: async () => {
    const license = await getLicenseStatus();
    set({ license });
  },

  refreshBadges: async () => {
    try {
      const { settings } = get();
      if (settings.setup_completed !== '1') {
        set({ pendingReminderCount: 0 });
        return;
      }
      const now = Date.now();
      const unpickedCutoff = now - (settings.unpicked_reminder_days || 3) * 86400_000;
      const inactiveCutoff = now - (settings.inactive_customer_days || 30) * 86400_000;

      // Count actionable reminders not yet marked sent/dismissed
      const readyOrUnpaid = await db.queryOne<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM orders o
         JOIN customers c ON c.id = o.customer_id
         WHERE c.phone != '' AND (
           (o.status = 'selesai' AND NOT EXISTS (
             SELECT 1 FROM reminders r WHERE r.order_id = o.id AND r.type = 'ready' AND r.status IN ('sent','dismissed')
           ))
           OR (o.payment_status != 'lunas' AND o.status != 'baru' AND NOT EXISTS (
             SELECT 1 FROM reminders r WHERE r.order_id = o.id AND r.type = 'unpaid' AND r.status IN ('sent','dismissed')
           ))
           OR (o.status = 'selesai' AND o.created_at < ? AND NOT EXISTS (
             SELECT 1 FROM reminders r WHERE r.order_id = o.id AND r.type = 'unpicked' AND r.status IN ('sent','dismissed')
           ))
         )`,
        [unpickedCutoff],
      );

      const inactive = await db.queryOne<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM customers c
         WHERE c.phone != '' AND (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = c.id) < ?
         AND NOT EXISTS (
           SELECT 1 FROM reminders r WHERE r.customer_id = c.id AND r.type = 'inactive' AND r.status IN ('sent','dismissed') AND r.sent_at > ?
         )`,
        [inactiveCutoff, now - 14 * 86400_000],
      );

      set({
        pendingReminderCount: (readyOrUnpaid?.cnt || 0) + (inactive?.cnt || 0),
      });
    } catch {
      // Ignore badge error
    }
  },

  setDarkMode: (dark: boolean) => {
    applyDarkClass(dark);
    try {
      localStorage.setItem(DARK_KEY, dark ? '1' : '0');
    } catch {
      // ignore
    }
    set({ darkMode: dark });
  },

  unlockPin: () => set({ pinUnlocked: true }),
  lockPin: () => set({ pinUnlocked: false }),

  showToast: (message, type = 'info', undo) => {
    const id = Date.now();
    set({
      toast: {
        id,
        message,
        type,
        undoLabel: undo?.label,
        onUndo: undo?.onUndo,
      },
    });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 4500);
  },

  clearToast: () => set({ toast: null }),
}));
