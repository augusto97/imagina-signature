import { apiCall } from '@admin/api';
import type { CronCommands } from '@admin/components/CronHelp';

/** `GET /admin/work`. */
export interface WorkOverview {
  cron: {
    state: 'ok' | 'checking' | 'stopped';
    last_run: number;
    late_since: number;
    commands?: CronCommands;
  };
  items: Array<{ kind: string; pending: number; since: number; overdue: boolean }>;
  /** There is work `POST /admin/work/run` would do right now. */
  overdue: boolean;
}

/** `POST /admin/work/run`. */
interface WorkRun extends WorkOverview {
  /** Another tab (or WP-Cron) is already on it. */
  busy: boolean;
  ran: string[];
}

export interface WorkTimings {
  /** Before the first look, so it never competes with the page's own requests. */
  first: number;
  /** Between looks while nothing is late. */
  idle: number;
  /** Between two batches. */
  next: number;
  /** After an error, or while someone else is working. */
  retry: number;
}

const TIMINGS: WorkTimings = { first: 5_000, idle: 60_000, next: 1_500, retry: 30_000 };

/**
 * Keeps queued work moving while an administrator has a page open: looks
 * once a minute and, when something is late, asks the server for one
 * short batch after another until it's done. Hidden tabs do nothing.
 *
 * Returns the function that stops it.
 */
export function startBackgroundWork(
  onChange: (work: WorkOverview, working: boolean) => void,
  timings: WorkTimings = TIMINGS,
): () => void {
  let stopped = false;
  let timer = 0;

  const later = (ms: number): void => {
    if (!stopped) timer = window.setTimeout(() => void tick(), ms);
  };

  const tick = async (): Promise<void> => {
    if (document.visibilityState === 'hidden') {
      later(timings.idle);
      return;
    }
    try {
      const work = await apiCall<WorkOverview>('/admin/work');
      if (stopped) return;
      onChange(work, work.overdue);
      if (!work.overdue) {
        later(timings.idle);
        return;
      }
      const run = await apiCall<WorkRun>('/admin/work/run', { method: 'POST' });
      if (stopped) return;
      onChange(run, run.overdue);
      if (run.busy || (run.overdue && run.ran.length === 0)) later(timings.retry);
      else later(run.overdue ? timings.next : timings.idle);
    } catch {
      // Offline, session expired, rate limited: the page itself reports
      // its own errors; this one just tries again later.
      later(timings.retry);
    }
  };

  later(timings.first);
  return () => {
    stopped = true;
    window.clearTimeout(timer);
  };
}
