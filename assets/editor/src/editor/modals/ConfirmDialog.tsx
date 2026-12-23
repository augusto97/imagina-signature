import { useId, type FC, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useDialogFocus } from '@shared/useDialogFocus';
import { onTop } from '@/components/shared/onTop';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` paints the confirm button red for destructive actions. */
  tone?: 'default' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-app confirmation dialog (replaces `window.confirm`, which is
 * blocking, unstyled and suppressed by some browsers).
 *
 * Renders as its own fixed layer above any open {@link Modal}. Escape
 * cancels THIS dialog only ({@link useDialogFocus}). The confirm button
 * is focused on open so Enter confirms.
 */
export const ConfirmDialog: FC<ConfirmDialogProps> = ({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  tone = 'default',
  onConfirm,
  onCancel,
}) => {
  const panel = useDialogFocus(open, onCancel);
  const titleId = useId();

  if (!open) return null;

  return onTop(
    <div className="is-modal-overlay z-[60] bg-black/30 p-4" onClick={onCancel}>
      <div
        ref={panel}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-sm rounded-lg bg-[var(--bg-panel)] p-4 shadow-xl outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
              tone === 'danger'
                ? 'bg-red-50 text-red-600'
                : 'bg-[var(--bg-selected)] text-[var(--accent)]',
            )}
          >
            <AlertTriangle size={16} />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2
              id={titleId}
              className="text-[13px] max-sm:text-[15px] font-semibold text-[var(--text-primary)]"
            >
              {title}
            </h2>
            <div className="text-[12px] leading-relaxed text-[var(--text-secondary)] max-sm:text-[14px]">
              {children}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} className="is-btn">
            {cancelLabel ?? __('Cancel')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={onConfirm}
            className={cn('is-btn is-btn-primary', tone === 'danger' && 'is-btn-danger')}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
  );
};
