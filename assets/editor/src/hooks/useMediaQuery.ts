import { useSyncExternalStore } from 'react';

/** Below this width the panels become sheets (see `editor/compact/`). Matches Tailwind's `lg`. */
const COMPACT = '(max-width: 1023.98px)';
/** Phones: a signature is wider than the screen. Matches Tailwind's `sm`. */
const PHONE = '(max-width: 639.98px)';

function matches(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => matches(query),
  );
}

/** Phone or tablet layout: canvas at full width, panels as sheets. */
export function useIsCompact(): boolean {
  return useMediaQuery(COMPACT);
}

export function useIsPhone(): boolean {
  return useMediaQuery(PHONE);
}

/** {@link useIsCompact} for event handlers. */
export function isCompactNow(): boolean {
  return matches(COMPACT);
}

/** {@link useIsPhone} for event handlers. */
export function isPhoneNow(): boolean {
  return matches(PHONE);
}
