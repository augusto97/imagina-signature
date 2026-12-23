import { useEffect, useRef, type FC, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { __ } from '@admin/i18n';
import { cn } from '@admin/utils/cn';

export interface NoticeData {
  message: string;
  tone?: 'success' | 'error';
  /** One thing to do about it, e.g. "Undo". */
  action?: { label: string; onClick: () => void };
}

interface Props {
  notice: NoticeData | null;
  onDismiss: () => void;
}

/**
 * Result of the last action, in a bar at the bottom of the page (used
 * instead of `window.alert`). It stays until it is closed or replaced:
 * an "Undo" that disappears by itself is no use to somebody who reads
 * slowly.
 *
 * Deleting a row removes the button that had the focus. When that
 * happens the focus moves here, so the next Tab reaches the action.
 */
export const Notice: FC<Props> = ({ notice, onDismiss }) => {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = document.activeElement;
    if (notice && (active === null || active === document.body)) {
      box.current?.focus({ preventScroll: true });
    }
  }, [notice]);

  const error = notice?.tone === 'error';
  return (
    <div
      role={error ? 'alert' : 'status'}
      className="is-notice pointer-events-none fixed inset-x-0 bottom-4 z-[90] flex justify-center px-3 min-[900px]:bottom-6"
    >
      {notice && (
        <div
          ref={box}
          tabIndex={-1}
          className="pointer-events-auto flex max-w-xl items-center gap-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] py-2.5 pe-2 ps-4 text-[13px] text-[var(--text-primary)] shadow-[var(--shadow-lg)] outline-none"
        >
          {error ? (
            <AlertCircle size={16} className="shrink-0 text-[var(--danger)]" aria-hidden />
          ) : (
            <CheckCircle2 size={16} className="shrink-0 text-[var(--success)]" aria-hidden />
          )}
          <span className="min-w-0">{notice.message}</span>
          {notice.action && (
            <NoticeButton
              onClick={notice.action.onClick}
              className="px-2.5 font-semibold text-[var(--accent)]"
            >
              {notice.action.label}
            </NoticeButton>
          )}
          <NoticeButton
            onClick={onDismiss}
            label={__('Close')}
            className="min-w-8 text-[var(--text-muted)] [@media(pointer:coarse)]:min-w-10"
          >
            <X size={14} aria-hidden />
          </NoticeButton>
        </div>
      )}
    </div>
  );
};

const NoticeButton: FC<{
  onClick: () => void;
  label?: string;
  className: string;
  children: ReactNode;
}> = ({ onClick, label, className, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className={cn(
      'is-touch inline-flex h-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]',
      className,
    )}
  >
    {children}
  </button>
);
