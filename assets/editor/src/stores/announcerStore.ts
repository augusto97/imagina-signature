import { create } from 'zustand';

/**
 * What screen readers are told after an action whose result is only
 * visible on the canvas ("Text added, 3 of 5"). Rendered by `Announcer`.
 */
interface AnnouncerState {
  message: string;
  /** Changes with every message, so the same text twice is read twice. */
  serial: number;
}

export const useAnnouncerStore = create<AnnouncerState>(() => ({ message: '', serial: 0 }));

export function announce(message: string): void {
  useAnnouncerStore.setState((s) => ({ message, serial: s.serial + 1 }));
}
