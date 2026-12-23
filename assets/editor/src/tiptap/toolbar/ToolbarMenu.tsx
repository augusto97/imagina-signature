import { useEffect, useId, useLayoutEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/utils/cn';

interface Props {
  /** Accessible name / tooltip (translated). */
  label: string;
  /** Trigger content (icon, current value…). */
  trigger: ReactNode;
  active?: boolean;
  /** Panel width in px (kept narrow: the sidebar is 288px). */
  width?: number;
  /** Which trigger edge the panel lines up with (use 'end' near the right edge). */
  align?: 'start' | 'end';
  /** Hide the small arrow (the button is an action rather than a list). */
  plain?: boolean;
  /** Panel contents; call `close()` after applying a choice. */
  children: (close: () => void) => ReactNode;
}

/**
 * Small dropdown used by the rich-text toolbar (link, colour, size,
 * insert field). Self-contained — no portal — so it scrolls with the
 * sidebar, and it slides sideways to stay inside the text editor's frame.
 *
 * The trigger and every control inside the panel prevent the default
 * `mousedown`, so the editor keeps focus and its selection while the
 * user picks a value. Closes on outside clicks, and on Escape (the
 * focus goes back to the trigger if it was inside).
 */
export const ToolbarMenu: FC<Props> = ({
  label,
  trigger,
  active,
  width = 208,
  align = 'start',
  plain,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the menu closes, not the sheet or the selection behind it.
      e.stopPropagation();
      e.preventDefault();
      if (panelRef.current?.contains(document.activeElement)) triggerRef.current?.focus();
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const frame = panel?.closest('.is-rich')?.getBoundingClientRect();
    if (!open || !panel || !frame) return;
    const box = panel.getBoundingClientRect();
    const shift =
      box.right > frame.right ? frame.right - box.right : Math.max(0, frame.left - box.left);
    panel.style.translate = `${Math.round(shift)}px 0`;
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'is-tap flex h-6 items-center justify-center gap-0.5 rounded px-1',
          active || open
            ? 'bg-[var(--bg-selected)] text-[var(--accent-hover)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-panel)]',
        )}
      >
        {trigger}
        {!plain && <ChevronDown size={10} className="opacity-60" />}
      </button>
      {open && (
        <div
          ref={panelRef}
          id={id}
          role="group"
          aria-label={label}
          style={{ width }}
          className={cn(
            'absolute top-full z-30 mt-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] p-2 text-[11px] shadow-lg',
            align === 'end' ? 'right-0' : 'left-0',
          )}
          onMouseDown={(e) => {
            // Keep the editor selection — except for native inputs
            // (the custom colour picker, the link) that need focus to work.
            if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
          }}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
};
