import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { BackgroundWork } from '@admin/components/BackgroundWork';
import type { WorkOverview } from '@admin/services/backgroundWork';

let left = 0;
let busy = false;
let state: WorkOverview['cron']['state'] = 'ok';
let calls: string[] = [];

function configure(extra: Record<string, unknown> = {}): void {
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'team',
    capabilities: { use: true, manage_team: true, manage_storage: true },
    apiBase: 'http://localhost/api',
    restNonce: 'n',
    locale: 'en_US',
    urls: { status: '/status' },
    ...extra,
  };
}

const overview = (): WorkOverview => ({
  cron: {
    state,
    last_run: 0,
    late_since: 0,
    ...(state === 'stopped'
      ? {
          commands: {
            schedule: '*/5 * * * *',
            url: 'curl -s https://acme.co/wp-cron.php',
            php: 'php x',
          },
        }
      : {}),
  },
  items: left > 0 ? [{ kind: 'gmail_push', pending: left, since: 1, overdue: true }] : [],
  overdue: left > 0,
});

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  calls = [];
  left = 0;
  busy = false;
  state = 'ok';
  configure();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = String(url).replace('http://localhost/api', '');
      calls.push(path);
      if (path === '/admin/work') return new Response(JSON.stringify(overview()));
      if (!busy) left -= 1;
      return new Response(JSON.stringify({ busy, ran: busy ? [] : ['gmail_push'], ...overview() }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const runs = () => calls.filter((c) => c === '/admin/work/run').length;

describe('BackgroundWork', () => {
  it('works through late batches one after another, then only looks', async () => {
    left = 3;
    render(<BackgroundWork />);
    await advance(5_000);
    expect(runs()).toBe(1);
    expect(screen.getByRole('status', { name: '' })).toBeInTheDocument();
    expect(screen.getByText(/Finishing pending work: 2 items left/)).toBeInTheDocument();
    await advance(1_500);
    await advance(1_500);
    expect(runs()).toBe(3);
    expect(screen.queryByText(/Finishing pending work/)).toBeNull();
    await advance(120_000);
    expect(runs()).toBe(3);
  });

  it('waits when another tab is on it', async () => {
    left = 3;
    busy = true;
    render(<BackgroundWork />);
    await advance(5_000);
    expect(runs()).toBe(1);
    await advance(10_000);
    expect(runs()).toBe(1);
    await advance(20_000);
    expect(runs()).toBe(2);
  });

  it('does nothing for people who do not manage the team, nor in the public page', async () => {
    configure({ capabilities: { use: true } });
    render(<BackgroundWork />);
    await advance(60_000);
    configure({ frontendContext: 'public' });
    render(<BackgroundWork />);
    await advance(60_000);
    expect(calls).toEqual([]);
  });

  it('says that cron is stopped with the command, and stays hidden for a week', async () => {
    state = 'stopped';
    const { unmount } = render(<BackgroundWork />);
    await advance(5_000);
    expect(screen.getByText('curl -s https://acme.co/wp-cron.php')).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: 'Hide this notice for a week' }).click());
    expect(screen.queryByText('curl -s https://acme.co/wp-cron.php')).toBeNull();
    unmount();
    render(<BackgroundWork />);
    await advance(5_000);
    expect(screen.queryByText('curl -s https://acme.co/wp-cron.php')).toBeNull();
  });
});
