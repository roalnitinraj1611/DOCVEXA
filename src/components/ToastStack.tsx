import { X, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { ToastMessage } from '../types/docvexa';

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-20 right-4 left-4 z-50 flex flex-col items-end gap-2 sm:left-auto sm:bottom-6 sm:right-6 sm:w-96"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex w-full items-start gap-3 rounded-xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] px-4 py-3 shadow-xl"
        >
          {t.tone === 'success' && (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dv-accent)]" />
          )}
          {t.tone === 'error' && (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          )}
          {t.tone === 'info' && (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dv-gold)]" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[var(--dv-text)]">{t.title}</p>
            {t.detail && (
              <p className="mt-0.5 text-xs text-[var(--dv-text-muted)]">{t.detail}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded-md p-1 text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
