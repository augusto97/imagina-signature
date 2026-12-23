import { useCallback, useEffect, useRef, useState } from 'react';
import { runBatches, type BatchPage } from '@admin/utils/batch';

/**
 * - `paused`: a batch kept failing; `error` says why.
 * - `stopped`: somebody pressed "Stop".
 * Both can continue where they were.
 */
export type BatchStatus = 'idle' | 'running' | 'stopping' | 'paused' | 'stopped' | 'done';

interface State {
  status: BatchStatus;
  error: string | null;
  /** Seconds until the next try, while the connection is failing. */
  waiting: number | null;
}

export interface Batch<P extends BatchPage> extends State {
  /** Starts from the first person, with this request for the whole run. */
  start: (request: (offset: number) => Promise<P>) => void;
  /** Finishes the batch that is on its way and stops. */
  stop: () => void;
  /** Goes on where it stopped. */
  resume: () => void;
  reset: () => void;
}

const IDLE: State = { status: 'idle', error: null, waiting: null };

/** Whether something is being sent right now. */
export function isActive(status: BatchStatus): boolean {
  return status === 'running' || status === 'stopping';
}

/**
 * A long action in batches with "Stop" and "Continue" ({@link runBatches}).
 * `onPage` receives every answer; `onDone` runs once nobody is left.
 * Closing the tab halfway asks first.
 */
export function useBatch<P extends BatchPage>(
  onPage: (page: P) => void,
  onDone?: () => void,
): Batch<P> {
  const [state, setState] = useState<State>(IDLE);
  const run = useRef(0);
  const stopping = useRef(false);
  const request = useRef<((offset: number) => Promise<P>) | null>(null);
  const offset = useRef(0);
  const callbacks = useRef({ onPage, onDone });
  callbacks.current = { onPage, onDone };

  const go = useCallback(async (from: number): Promise<void> => {
    const send = request.current;
    if (!send) return;
    const id = ++run.current;
    const alive = (): boolean => run.current === id;
    stopping.current = false;
    setState({ status: 'running', error: null, waiting: null });

    const end = await runBatches<P>({
      request: send,
      from,
      shouldStop: () => stopping.current || !alive(),
      onPage: (page) => alive() && callbacks.current.onPage(page),
      onWait: (waiting) => alive() && setState((s) => ({ ...s, waiting })),
    });
    if (!alive()) return;
    if (end.offset === null) {
      setState({ status: 'done', error: null, waiting: null });
      callbacks.current.onDone?.();
      return;
    }
    offset.current = end.offset;
    setState({
      status: end.error ? 'paused' : 'stopped',
      error: end.error?.message ?? null,
      waiting: null,
    });
  }, []);

  const start = useCallback(
    (send: (offset: number) => Promise<P>) => {
      request.current = send;
      offset.current = 0;
      void go(0);
    },
    [go],
  );
  const resume = useCallback(() => void go(offset.current), [go]);
  const stop = useCallback(() => {
    stopping.current = true;
    setState((s) => (s.status === 'running' ? { ...s, status: 'stopping' } : s));
  }, []);
  const reset = useCallback(() => {
    run.current += 1;
    request.current = null;
    setState(IDLE);
  }, []);

  // Leaving the page (or closing the dialog) abandons the run.
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  const active = isActive(state.status);
  useEffect(() => {
    if (!active) return undefined;
    const ask = (event: BeforeUnloadEvent): void => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [active]);

  return { ...state, start, stop, resume, reset };
}
