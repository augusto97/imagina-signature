import { useId, useLayoutEffect, useRef, type FC, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from '@shared/useDialogFocus';
import { __ } from '@admin/i18n';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Width in px — default 480. Never wider than the screen. */
  width?: number;
  /** `alertdialog`: a question that needs an answer; its text is read on opening. */
  role?: 'dialog' | 'alertdialog';
}

/**
 * Lightweight modal — backdrop + centred panel + header. Closes on
 * Esc and on backdrop click; the dialog itself swallows clicks so
 * only chrome dismisses it. Focus handling: {@link useDialogFocus}.
 *
 * Intentionally small (no animation library, no portal): wp-admin
 * has no other Imagina overlays competing for the same z-index, and
 * `position: fixed` from `#imagina-admin-root` already establishes
 * a stacking context.
 */
export const Modal: FC<Props> = ({
  open,
  title,
  onClose,
  children,
  footer,
  width = 480,
  role = 'dialog',
}) => {
  const panel = useDialogFocus(open, onClose);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();

  // Text longer than the screen can be scrolled with the keyboard too,
  // even when there is nothing to focus inside it.
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    if (el.scrollHeight > el.clientHeight) el.tabIndex = 0;
    else el.removeAttribute('tabindex');
  });

  if (!open) return null;

  return (
    <div
      className="!m-0 fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/30 px-3 py-4 sm:px-4 sm:py-8"
      onClick={onClose}
    >
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={role === 'alertdialog' ? bodyId : undefined}
        tabIndex={-1}
        className="flex max-h-full min-w-0 flex-col overflow-hidden rounded-xl bg-[var(--bg-panel)] shadow-[var(--shadow-lg)] outline-none ring-1 ring-black/5"
        style={{ width }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] py-2.5 pe-3 ps-4 sm:ps-5">
          <h2
            id={titleId}
            className="min-w-0 text-[14px] font-semibold text-[var(--text-primary)] [overflow-wrap:anywhere]"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={__('Close')}
            className="is-touch-icon inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X size={15} aria-hidden />
          </button>
        </header>
        <div
          ref={body}
          id={bodyId}
          className="relative min-h-0 flex-1 overflow-auto px-4 py-4 focus-visible:outline-offset-[-2px] sm:px-5"
        >
          {children}
        </div>
        {footer && (
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--border-default)] bg-[var(--bg-panel-soft)] px-4 py-3 sm:px-5">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
};
