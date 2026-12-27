import { useState } from 'react';
import { Lock, Delete } from 'lucide-react';
import { hashPin } from '../lib/format';
import { BrandMark } from './BrandMark';

interface LockScreenProps {
  expectedHash: string;
  salt: string;
  onUnlock: () => void;
}

export function LockScreen({ expectedHash, salt, onUnlock }: LockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const attemptUnlock = async (nextPin: string) => {
    setChecking(true);
    setError('');
    try {
      const { hash } = await hashPin(nextPin, salt);
      if (hash === expectedHash) {
        onUnlock();
      } else {
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleDigit = (d: string) => {
    if (checking || pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    setError('');
    if (next.length === 4) {
      void attemptUnlock(next);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--dv-canvas)] px-6">
      <div className="w-full max-w-sm rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-8 text-center">
        <div className="mx-auto mb-5 flex w-fit items-center justify-center gap-3">
          <BrandMark size={38} />
          <span className="font-display text-2xl font-semibold tracking-tight text-[var(--dv-text)]">
            DOCVEXA
          </span>
        </div>

        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="font-display text-xl font-semibold text-[var(--dv-text)]">
          Library Locked
        </h1>
        <p className="mt-1.5 text-sm text-[var(--dv-text-muted)]">
          Enter your 4-digit local PIN to unlock your documents.
        </p>

        <div className="my-6 flex items-center justify-center gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                pin.length > i
                  ? 'border-[var(--dv-accent)] bg-[var(--dv-accent)]'
                  : 'border-[var(--dv-border-strong)] bg-transparent'
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="mb-4 text-xs font-medium text-rose-500">{error}</p>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="h-14 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] font-mono-num text-lg font-medium text-[var(--dv-text)] transition-colors hover:border-[var(--dv-accent)] hover:text-[var(--dv-accent)] active:scale-[0.98]"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPin('');
              setError('');
            }}
            className="h-14 rounded-xl text-xs font-medium text-[var(--dv-text-muted)] transition-colors hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] font-mono-num text-lg font-medium text-[var(--dv-text)] transition-colors hover:border-[var(--dv-accent)] hover:text-[var(--dv-accent)] active:scale-[0.98]"
          >
            0
          </button>
          <button
            type="button"
            aria-label="Backspace"
            onClick={() => setPin((p) => p.slice(0, -1))}
            className="flex h-14 items-center justify-center rounded-xl text-[var(--dv-text-muted)] transition-colors hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
