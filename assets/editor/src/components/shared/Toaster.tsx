import { useEffect, useState, type FC } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useToastStore, type Toast, type ToastVariant } from '@/stores/toastStore';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';

const ICONS: Record<ToastVariant, FC<{ size: number }>> = {
  success: ({ size }) => <CheckCircle2 size={size} className="shrink-0 text-green-700" />,
  error: ({ size }) => <AlertCircle size={size} className="shrink-0 text-red-600" />,
  info: ({ size }) => <Info size={size} className="shrink-0 text-[var(--accent)]" />,
};

const BG: Record<ToastVariant, string> = {
  success: 'border-green-200 bg-green-50',
  error: 'border-red-200 bg-red-50',
  info: 'border-[var(--border-default)] bg-[var(--bg-panel)]',
};

/** How long a toast takes to leave (matches `.is-toast` in globals.css). */
const LEAVE_MS = 180;

interface ShownToast extends Toast {
  leaving: boolean;
}

/** The queue, with toasts the store already dropped kept until they have faded out. */
function useShownToasts(): ShownToast[] {
  const toasts = useToastStore((s) => s.toasts);
  const [shown, setShown] = useState<ShownToast[]>([]);

  useEffect(() => {
    const current = new Set(toasts.map((t) => t.id));
    setShown((before) => [
      ...before.filter((t) => !current.has(t.id)).map((t) => ({ ...t, leaving: true })),
      ...toasts.map((t) => ({ ...t, leaving: false })),
    ]);
    const timer = window.setTimeout(
      () => setShown((now) => (now.some((t) => t.leaving) ? now.filter((t) => !t.leaving) : now)),
      LEAVE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [toasts]);

  return shown;
}

/**
 * Renders the queue from {@link useToastStore}: stacked in the
 * bottom-right corner, or under the top bar on phones and tablets, where
 * the bottom of the screen belongs to the panels.
 */
export const Toaster: FC = () => {
  const toasts = useShownToasts();
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-16 z-[60] flex flex-col items-center gap-2 lg:inset-x-auto lg:bottom-4 lg:right-4 lg:top-auto lg:max-w-[380px] lg:items-stretch"
    >
      {toasts.map((toast) => {
        const Icon = ICONS[toast.variant];
        return (
          <div
            key={toast.id}
            className={cn(
              'is-toast flex w-full min-w-[240px] max-w-[420px] items-start gap-2 rounded border px-3 py-2 text-xs shadow-md',
              toast.leaving ? 'is-toast-leaving' : 'pointer-events-auto',
              BG[toast.variant],
            )}
          >
            <Icon size={16} />
            <span className="flex-1">{toast.message}</span>
            <button
              type="button"
              className="is-tap -my-1 -mr-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-black/5"
              onClick={() => dismiss(toast.id)}
              aria-label={__('Dismiss')}
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
