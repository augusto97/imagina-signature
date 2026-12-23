import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FC,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '@admin/utils/cn';

export interface MenuAction {
  key: string;
  label: string;
  icon: ReactNode;
  /** A link (opens in this tab) … */
  href?: string;
  /** … or an action. */
  onSelect?: () => void;
  disabled?: boolean;
  /** Deletes something. */
  destructive?: boolean;
}

interface Props {
  /** Accessible name of the button: "Actions for Ana". */
  label: string;
  items: MenuAction[];
  /** Text button instead of the three dots. */
  children?: ReactNode;
  className?: string;
}

const GAP = 4;
const EDGE = 8;

/**
 * Button with a menu of actions. Arrow keys, Home and End move through
 * it, Escape goes back to the button, Tab leaves. It is placed against
 * the window (opening upwards when there is no room below), so a table
 * that scrolls sideways can't cut it.
 */
export const ActionMenu: FC<Props> = ({ label, items, children, className }) => {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = (focus: boolean): void => {
    setOpen(false);
    if (focus) button.current?.focus();
  };

  const options = (): HTMLElement[] =>
    Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useLayoutEffect(() => {
    const el = menu.current;
    const anchor = button.current?.getBoundingClientRect();
    if (!open || !el || !anchor) return;
    const { offsetWidth: width, offsetHeight: height } = el;
    const below = anchor.bottom + GAP + height <= window.innerHeight - EDGE;
    const top = below ? anchor.bottom + GAP : Math.max(EDGE, anchor.top - GAP - height);
    // Lined up with the button's far edge, inside the window.
    const rtl = getComputedStyle(el).direction === 'rtl';
    const left = rtl ? anchor.left : anchor.right - width;
    el.style.top = `${top}px`;
    el.style.left = `${Math.min(Math.max(EDGE, left), window.innerWidth - width - EDGE)}px`;
    options()[0]?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: PointerEvent): void => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    // It would stay behind while the page moves.
    const onScroll = (e: Event): void => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    const onResize = (): void => setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent): void => {
    const list = options();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const go = (to: number): void => {
      e.preventDefault();
      list[(to + list.length) % list.length]?.focus();
    };
    if (e.key === 'ArrowDown') go(index + 1);
    else if (e.key === 'ArrowUp') go(index - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(list.length - 1);
    else if (e.key === 'Tab') close(true);
    else if (e.key === 'Escape') {
      // The dialog behind stays open.
      e.stopPropagation();
      close(true);
    }
  };

  const itemClass =
    'flex min-h-9 w-full items-center gap-2.5 px-3 py-2 text-start text-[12.5px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-hover)] focus-visible:outline-offset-[-2px] [@media(pointer:coarse)]:min-h-11';

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' || open) return;
          e.preventDefault();
          setOpen(true);
        }}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]',
          children
            ? 'is-touch gap-1.5'
            : 'is-touch-icon h-8 w-8 text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
          className,
        )}
      >
        {children ?? <MoreHorizontal size={16} aria-hidden />}
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label={label}
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className="fixed z-[95] max-h-[calc(100vh-1rem)] w-max min-w-[13rem] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] py-1 shadow-[var(--shadow-lg)]"
        >
          {items.map((item) =>
            item.href && !item.disabled ? (
              <a
                key={item.key}
                role="menuitem"
                tabIndex={-1}
                href={item.href}
                className={itemClass}
              >
                {item.icon}
                {item.label}
              </a>
            ) : (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled || undefined}
                className={cn(
                  itemClass,
                  item.destructive && 'text-[var(--danger)]',
                  item.disabled && 'cursor-not-allowed text-[var(--text-muted)]',
                )}
                onClick={() => {
                  if (item.disabled) return;
                  close(true);
                  item.onSelect?.();
                }}
              >
                {item.icon}
                {item.label}
              </button>
            ),
          )}
        </div>
      )}
    </>
  );
};
