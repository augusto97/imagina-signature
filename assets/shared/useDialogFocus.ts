import { useEffect, useRef, type RefObject } from 'react';

/**
 * Keyboard behaviour every dialog of both apps shares: focus moves into
 * the dialog when it opens, Tab stays inside, Escape closes only the
 * dialog on top, and focus returns to where it was when it closes.
 */

interface OpenDialog {
  panel: () => HTMLElement | null;
  onEscape: () => void;
}

/** Open dialogs, the one on top last. */
const stack: OpenDialog[] = [];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/** Inside a `<details>` that is closed; its `<summary>` always shows. */
function isFolded(el: HTMLElement): boolean {
  const details = el.closest('details:not([open])');
  return details !== null && !(el.tagName === 'SUMMARY' && el.parentElement === details);
}

function focusableIn(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.tabIndex >= 0 && el.closest('[hidden], [inert]') === null && !isFolded(el),
  );
}

function onKeyDown(event: KeyboardEvent): void {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (event.key === 'Escape') {
    if (event.isComposing) return;
    top.onEscape();
    return;
  }
  if (event.key !== 'Tab') return;

  const panel = top.panel();
  if (!panel) return;
  const items = focusableIn(panel);
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (!first || !last) {
    event.preventDefault();
    panel.focus();
  } else if (!panel.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (event.shiftKey && (active === first || active === panel)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Attach the returned ref to the element with `role="dialog"` and give
 * it `tabIndex={-1}`. On open, focus goes to the element marked
 * `data-autofocus` (or the one React already focused through
 * `autoFocus`); otherwise to the dialog itself, so an Enter meant for
 * the page behind can't press one of its buttons.
 */
export function useDialogFocus(open: boolean, onEscape: () => void): RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null);
  const escape = useRef(onEscape);
  escape.current = onEscape;

  // Read while rendering: by the time effects run, `autoFocus` has
  // already moved the focus into the dialog.
  const returnTo = useRef<Element | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) returnTo.current = document.activeElement;
  wasOpen.current = open;

  useEffect(() => {
    if (!open) return;
    const entry: OpenDialog = { panel: () => ref.current, onEscape: () => escape.current() };
    stack.push(entry);
    if (stack.length === 1) document.addEventListener('keydown', onKeyDown);

    const panel = ref.current;
    if (panel && !panel.contains(document.activeElement)) {
      (panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel).focus({
        preventScroll: true,
      });
    }

    return () => {
      stack.splice(stack.indexOf(entry), 1);
      if (stack.length === 0) document.removeEventListener('keydown', onKeyDown);
      const target = returnTo.current;
      const active = document.activeElement;
      // Focus somewhere else on purpose stays there.
      const lost = active === null || active === document.body || panel?.contains(active) === true;
      if (lost && target instanceof HTMLElement && target.isConnected && target !== document.body) {
        target.focus({ preventScroll: true });
      }
    };
  }, [open]);

  return ref;
}
