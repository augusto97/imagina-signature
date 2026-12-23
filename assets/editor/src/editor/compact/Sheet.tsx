import { useEffect, useRef, type FC, type PointerEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { focusCanvas } from '@/editor/blockActions';
import { __ } from '@/i18n/helpers';

interface Props {
  title: ReactNode;
  /** Accessible name of the panel. */
  name: string;
  onClose: () => void;
  children: ReactNode;
}

/** Dragging the header down this far closes the sheet. */
const CLOSE_DISTANCE = 70;

/**
 * A panel over the lower part of the screen. The signature stays visible
 * and usable above it (beside it when a phone is held sideways), so it is
 * not a dialog: focus moves in when it opens and back when it closes, but
 * isn't kept inside.
 */
export const Sheet: FC<Props> = ({ title, name, onClose, children }) => {
  const sheet = useRef<HTMLElement>(null);
  const startY = useRef<number | null>(null);

  useEffect(() => {
    const opener = document.activeElement;
    const node = sheet.current;
    if (node && !node.contains(opener)) node.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      const lost = active === null || active === document.body || node?.contains(active) === true;
      if (!lost) return;
      if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
        opener.focus({ preventScroll: true });
      } else {
        // The bar, and its button with it, made room for the sheet.
        requestAnimationFrame(focusCanvas);
      }
    };
  }, []);

  const pull = (event: PointerEvent): number =>
    startY.current === null ? 0 : Math.max(0, event.clientY - startY.current);

  const settle = (): void => {
    startY.current = null;
    if (sheet.current) {
      sheet.current.style.transform = '';
      sheet.current.style.transition = '';
    }
  };

  return (
    <section
      ref={sheet}
      aria-label={name}
      tabIndex={-1}
      className="is-sheet"
      data-imgsig-properties=""
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div
        className="is-sheet-head"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest('button')) return;
          startY.current = event.clientY;
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (startY.current === null || !sheet.current) return;
          sheet.current.style.transition = 'none';
          sheet.current.style.transform = `translateY(${pull(event)}px)`;
        }}
        onPointerUp={(event) => {
          const distance = pull(event);
          settle();
          if (distance > CLOSE_DISTANCE) onClose();
        }}
        onPointerCancel={settle}
      >
        <span aria-hidden="true" className="is-sheet-grip" />
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[var(--text-primary)]">
          {title}
        </h2>
        <button type="button" onClick={onClose} aria-label={__('Close')} className="is-icon-btn">
          <X size={20} />
        </button>
      </div>
      <div className="is-sheet-body">{children}</div>
    </section>
  );
};
