type Listener = (message: string) => void;

const listeners = new Set<Listener>();

/**
 * Says something to screen readers without moving the focus: results of
 * a search, progress, "saved". Texts that appear on screen with
 * `role="alert"` don't need it.
 */
export function announce(message: string): void {
  listeners.forEach((listener) => listener(message));
}

/** Used by the page's live region; returns the way to stop listening. */
export function onAnnounce(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
