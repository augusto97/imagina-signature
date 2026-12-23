import type { FC, ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from '@shared/useDialogFocus';
import { __ } from '@/i18n/helpers';
import { onTop } from './onTop';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}

/**
 * Dialog: a centred panel, or a sheet over the full width of a phone.
 * The title bar stays put while the content scrolls. Focus handling and Escape come from {@link useDialogFocus}.
 */
export const Modal: FC<Props> = ({ open, title, onClose, children, width = 560 }) => {
  const panel = useDialogFocus(open, onClose);

  if (!open) return null;

  return onTop(
    <div className="is-modal-overlay z-50 bg-black/40" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="is-modal"
        style={{ width }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] py-1.5 pl-4 pr-2">
          <h2 className="min-w-0 text-sm font-semibold text-[var(--text-primary)] max-sm:text-[16px]">
            {title}
          </h2>
          <button
            type="button"
            className="is-tap inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            onClick={onClose}
            aria-label={__('Close')}
            title={__('Close')}
          >
            <X size={16} />
          </button>
        </div>
        <div className="is-modal-body">{children}</div>
      </div>
    </div>,
  );
};
