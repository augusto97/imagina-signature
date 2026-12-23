import type { KeyboardEvent } from 'react';

/**
 * Arrow keys for a group with a single Tab stop (radio buttons, tabs,
 * menu items): put it on the group's `onKeyDown` and give the current
 * item `tabIndex={0}`, the others `-1`. Radios and tabs change as the
 * focus moves, menus only move the focus.
 */
export function onGroupKeyDown(event: KeyboardEvent<HTMLElement>): void {
  const active = (event.target as HTMLElement).closest<HTMLElement>(
    '[role="radio"], [role="tab"], [role="menuitem"], [role="menuitemradio"]',
  );
  const role = active?.getAttribute('role');
  if (!active || !role) return;
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(`[role="${role}"]:not([disabled])`),
  );
  const index = items.indexOf(active);
  const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';

  let next: HTMLElement | undefined;
  switch (event.key) {
    case 'ArrowDown':
      next = items[(index + 1) % items.length];
      break;
    case 'ArrowUp':
      next = items[(index - 1 + items.length) % items.length];
      break;
    case 'ArrowRight':
      next = items[(index + (rtl ? -1 : 1) + items.length) % items.length];
      break;
    case 'ArrowLeft':
      next = items[(index + (rtl ? 1 : -1) + items.length) % items.length];
      break;
    case 'Home':
      next = items[0];
      break;
    case 'End':
      next = items[items.length - 1];
      break;
    default:
      return;
  }
  event.preventDefault();
  if (!next || next === active) return;
  next.focus();
  if (!role.startsWith('menuitem')) next.click();
}
