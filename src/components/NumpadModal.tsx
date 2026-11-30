import { useState } from 'react';
import { Delete, X, Check } from 'lucide-react';
import { formatRupiah, haptic } from '../lib/format';

interface NumpadModalProps {
  title: string;
  subtitle?: string;
  initialValue?: number;
  allowDecimal?: boolean;
  unitLabel?: string;
  presets?: Array<{ label: string; value: number }>;
  onConfirm: (val: number) => void;
  onClose: () => void;
}

export function NumpadModal({
  title,
  subtitle,
  initialValue = 0,
  allowDecimal = false,
  unitLabel,
  presets = [],
  onConfirm,
  onClose,
}: NumpadModalProps) {
  const [raw, setRaw] = useState(initialValue > 0 ? String(initialValue) : '');

  const press = (ch: string) => {
    haptic(10);
    if (ch === '.' && (!allowDecimal || raw.includes('.'))) return;
    if (ch === '.' && raw === '') {
      setRaw('0.');
      return;
    }
    if (raw === '0' && ch !== '.') {
      setRaw(ch);
      return;
    }
    if (raw.length >= 10) return;
    setRaw((prev) => prev + ch);
  };

  const backspace = () => {
    haptic(8);
    setRaw((prev) => prev.slice(0, -1));
  };

  const numericVal = Number(raw || 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-4 pb-6 safe-bottom shadow-2xl space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Display */}
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 px-4 py-3 text-right">
          <div className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white font-mono">
            {allowDecimal ? (raw || '0') : formatRupiah(numericVal)}
            {unitLabel && (
              <span className="text-base font-semibold text-slate-500 ml-1.5">{unitLabel}</span>
            )}
          </div>
        </div>

        {/* Presets */}
        {presets.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  haptic(12);
                  setRaw(String(p.value));
                }}
                className="px-3 py-2 min-h-[40px] rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-bold border border-sky-200 dark:border-sky-800"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}

        {/* Keypad */}
        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => press(d)}
              className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-xl font-bold transition"
            >
              {d}
            </button>
          ))}
          {allowDecimal ? (
            <button
              type="button"
              onClick={() => press('.')}
              className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 active:scale-95 text-2xl font-bold"
            >
              .
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                haptic(10);
                setRaw((prev) => (prev ? `${prev}000` : ''));
              }}
              className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 active:scale-95 text-base font-bold"
            >
              000
            </button>
          )}
          <button
            type="button"
            onClick={() => press('0')}
            className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 active:scale-95 text-xl font-bold"
          >
            0
          </button>
          <button
            type="button"
            onClick={backspace}
            className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 active:scale-95 flex items-center justify-center"
            aria-label="Hapus"
          >
            <Delete className="w-6 h-6" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            haptic(20);
            onConfirm(numericVal);
          }}
          className="w-full min-h-[50px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-base flex items-center justify-center gap-2 shadow-md shadow-sky-600/25"
        >
          <Check className="w-5 h-5" />
          Pakai Nilai Ini
        </button>
      </div>
    </div>
  );
}
