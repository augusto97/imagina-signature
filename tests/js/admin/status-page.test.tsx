import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StatusPage } from '@admin/pages/StatusPage';
import { activityNote, activitySentence } from '@admin/pages/status/activityText';
import { relativeTime } from '@admin/utils/relativeTime';
import type { ActivityEntry } from '@admin/pages/status/types';

let calls: Array<{ path: string; method: string }> = [];

const entry = (extra: Partial<ActivityEntry>): ActivityEntry => ({
  id: 1,
  action: 'gmail.pushed',
  created_at: '2026-12-01T10:00:00Z',
  actor: { id: 1, name: 'Ana' },
  subject: null,
  object: { type: 'gmail', id: 0 },
  context: {},
  ...extra,
});

const status = {
  checks: [
    { id: 'cron', status: 'error', label: 'Scheduled tasks aren’t running', detail: 'Fix it.' },
    { id: 'rest', status: 'ok', label: 'The connection works', detail: '' },
    {
      id: 'database',
      status: 'warning',
      label: 'The database update failed',
      detail: 'Try again.',
      technical: 'ALTER command denied',
      action: { label: 'Try again now', run: 'retry_upgrade' },
    },
  ],
  checked_at: 0,
  cron: {
    state: 'stopped',
    last_run: 0,
    late_since: 0,
    commands: { schedule: '*/5 * * * *', url: 'curl https://acme.co/wp-cron.php', php: 'php x' },
  },
};

beforeEach(() => {
  calls = [];
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'status',
    capabilities: { use: true, manage_team: true, manage_storage: true },
    apiBase: 'http://localhost/api',
    restNonce: 'n',
    locale: 'en_US',
    urls: {},
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = String(url).replace('http://localhost/api', '');
      calls.push({ path, method: init.method ?? 'GET' });
      if (path.startsWith('/admin/status')) return new Response(JSON.stringify(status));
      if (path.startsWith('/admin/users')) {
        return new Response(
          JSON.stringify([{ id: 7, display_name: 'Bea Ruiz', email: 'b@acme.co' }]),
        );
      }
      const page = Number(new URL(`http://x${path}`).searchParams.get('page'));
      return new Response(
        JSON.stringify([
          entry({ id: 10 - page, context: { pushed: page, failed: 0, skipped: 0 } }),
        ]),
        { headers: { 'X-WP-Total': '2' } },
      );
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('StatusPage', () => {
  it('shows problems first with what to do, and folds the rest away', async () => {
    render(<StatusPage />);
    expect(await screen.findByText('2 things need your attention')).toBeInTheDocument();
    expect(screen.getByText('curl https://acme.co/wp-cron.php')).toBeInTheDocument();
    expect(screen.getByText('ALTER command denied')).toBeInTheDocument();
    expect(screen.getByText('1 more check').closest('details')).not.toHaveAttribute('open');

    fireEvent.click(screen.getByRole('button', { name: 'Try again now' }));
    await waitFor(() =>
      expect(calls).toContainEqual({ path: '/admin/status/retry-upgrade', method: 'POST' }),
    );
  });

  it('filters the activity by kind and person and loads older entries', async () => {
    render(<StatusPage />);
    expect(await screen.findByText('Ana sent 1 signature to Gmail')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Show older' }));
    expect(await screen.findByText('Ana sent 2 signatures to Gmail')).toBeInTheDocument();
    expect(screen.getByText('Ana sent 1 signature to Gmail')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'gmail.' } });
    fireEvent.change(screen.getByLabelText('Person'), { target: { value: 'bea' } });
    const list = await screen.findByRole('list', { name: 'People found' });
    fireEvent.click(within(list).getByRole('button', { name: /Bea Ruiz/ }));
    await waitFor(() =>
      expect(calls.at(-1)?.path).toBe(
        '/admin/activity?page=1&per_page=25&action=gmail.&person_id=7',
      ),
    );
  });
});

describe('activity sentences', () => {
  it('names the people, also deleted and erased ones', () => {
    const edited = entry({
      action: 'signature.edited_on_behalf',
      subject: { id: 9, name: '' },
      context: {},
    });
    expect(activitySentence(edited)).toBe('Ana edited A deleted account (#9)’s signature');
    expect(
      activitySentence(
        entry({ action: 'gmail.connected', actor: null, context: { actor_erased: true } }),
      ),
    ).toBe('Someone whose data was erased connected Gmail');
    expect(activitySentence(entry({ actor: null, context: { pushed: 3 } }))).toBe(
      'The plugin sent 3 signatures to Gmail',
    );
  });

  it('names every kind of background work', () => {
    const failed = (task: string): string =>
      activitySentence(entry({ action: 'background.failed', actor: null, context: { task } }));
    expect(failed('group_templates')).toBe(
      'Something failed while giving the template of a group to its members',
    );
    for (const task of ['gmail_push', 'gmail_sync', 'invitations', 'template_propagation']) {
      expect(failed(task)).not.toBe(`Something failed while ${task}`);
    }
    expect(failed('html_refresh')).not.toContain('html_refresh');
    expect(failed('maintenance')).toBe('Something failed while doing the daily maintenance');
  });

  it('explains what was left out', () => {
    const pushed = entry({
      context: {
        pushed: 0,
        failed: 1,
        skipped: 2,
        reasons: { not_ready: 1, address_held: 1, x: 1 },
      },
    });
    expect(activitySentence(pushed)).toBe('Ana couldn’t send the signatures to Gmail');
    expect(activityNote(pushed)).toBe(
      'Failed for 1 person · 2 people left out · Reasons: the signature has something to fix; address waiting for approval',
    );
  });

  it('writes relative times', () => {
    const now = Date.parse('2026-12-01T12:00:00Z');
    expect(relativeTime('2026-12-01T11:55:00Z', now)).toBe('5 minutes ago');
    expect(relativeTime('2026-11-30T11:00:00Z', now)).toBe('yesterday');
  });
});
