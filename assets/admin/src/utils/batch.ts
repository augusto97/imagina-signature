import { ApiError } from '@admin/api';

/** What every batched endpoint answers. */
export interface BatchPage {
  /** Where the next batch starts; null when nobody is left. */
  next_offset: number | null;
}

/** How a run ended. `offset` is where to continue; null = it finished. */
export interface BatchEnd {
  offset: number | null;
  error: Error | null;
}

interface BatchOptions<P extends BatchPage> {
  /** Sends one batch. Must be safe to repeat: a lost answer is asked again. */
  request: (offset: number) => Promise<P>;
  onPage: (page: P) => void;
  /** Checked between batches. */
  shouldStop: () => boolean;
  /** Where to start: the offset an earlier run ended at. */
  from?: number;
  /** Waiting to try again (seconds), or trying now (null). */
  onWait?: (seconds: number | null) => void;
  sleep?: (ms: number) => Promise<void>;
}

/** Seconds before each new try of a batch that failed by chance. */
const RETRY_AFTER = [2, 5, 15];
/** A server that asks to wait longer than this gets the admin instead of a hidden wait. */
const MAX_WAIT = 60;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * Seconds to wait before repeating a request that failed, or null when
 * repeating it can't help: the connection dropped, the server took too
 * long or asked to slow down — not "you may not" or "that is wrong".
 */
export function retryDelay(error: unknown, attempt: number): number | null {
  const delay = RETRY_AFTER[attempt];
  if (delay === undefined) return null;
  if (!(error instanceof ApiError)) return delay;
  if (error.status === 429) {
    const asked = Number((error.data as { retry_after?: unknown } | null)?.retry_after) || delay;
    return asked <= MAX_WAIT ? asked : null;
  }
  return error.status === 408 || error.status >= 500 ? delay : null;
}

/**
 * Sends batch after batch until nobody is left, somebody presses "Stop"
 * or a batch keeps failing. What was done stays done, and the end says
 * where to continue.
 */
export async function runBatches<P extends BatchPage>({
  request,
  onPage,
  shouldStop,
  from = 0,
  onWait,
  sleep = wait,
}: BatchOptions<P>): Promise<BatchEnd> {
  let offset: number | null = from;
  let attempt = 0;

  while (offset !== null) {
    if (shouldStop()) return { offset, error: null };
    try {
      const page: P = await request(offset);
      attempt = 0;
      onPage(page);
      offset = page.next_offset;
    } catch (e) {
      const seconds = retryDelay(e, attempt);
      if (seconds === null) return { offset, error: e instanceof Error ? e : new Error(String(e)) };
      attempt += 1;
      onWait?.(seconds);
      // In steps of a second, so "Stop" doesn't have to wait.
      for (let left = seconds; left > 0 && !shouldStop(); left -= 1) await sleep(1000);
      onWait?.(null);
    }
  }
  return { offset: null, error: null };
}
