import type { FC, ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from '@shared/useDialogFocus';
import { __ } from '@/i18n/helpers';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}

/**
 * Lightweight modal — overlay + centred panel. Focus handling and
 * Escape come from {@link useDialogFocus}.
 */
export const Modal: FC<Props> = ({ open, title, onClose, children, width = 560 }) => {
  const panel = useDialogFocus(open, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative max-h-[90vh] max-w-[96vw] overflow-auto rounded-lg bg-[var(--bg-panel)] shadow-xl outline-none"
        style={{ width }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-[var(--border-default)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
          <button
            type="button"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            onClick={onClose}
            aria-label={__('Close')}
            title={__('Close')}
          >
            <X size={16} />
          </button>
        </header>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
};
