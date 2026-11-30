import { useState } from 'react';
import { Lock, Delete } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { haptic } from '../lib/format';

export function PinLockScreen() {
  const { settings, unlockPin } = useAppStore();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const handleDigit = (d: string) => {
    haptic(10);
    setError(false);
    const next = pin + d;
    if (next.length <= 4) {
      setPin(next);
      if (next.length === 4) {
        if (next === settings.pin_code) {
          haptic(25);
          unlockPin();
        } else {
          haptic(50);
          setError(true);
          setTimeout(() => setPin(''), 350);
        }
      }
    }
  };

  const handleBackspace = () => {
    haptic(8);
    setPin((p) => p.slice(0, -1));
    setError(false);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center px-6 safe-top safe-bottom">
      <div className="w-full max-w-xs space-y-8 text-center">
        <div className="space-y-2">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-sky-600 flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold">{settings.business_name || 'LaundrySuite'}</h2>
          <p className="text-sm text-slate-400">Masukkan PIN Kasir 4 digit</p>
        </div>

        <div className="flex justify-center gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`w-4 h-4 rounded-full border-2 transition ${
                error
                  ? 'border-red-500 bg-red-500'
                  : i < pin.length
                    ? 'border-sky-400 bg-sky-400'
                    : 'border-slate-600'
              }`}
            />
          ))}
        </div>

        {error && <p className="text-sm text-red-400 font-medium">PIN salah, coba lagi</p>}

        <div className="grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-16 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-2xl font-bold transition"
            >
              {d}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-16 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-2xl font-bold transition"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="h-16 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-95 flex items-center justify-center transition"
            aria-label="Hapus"
          >
            <Delete className="w-6 h-6" />
          </button>
        </div>
      </div>
    </div>
  );
}
