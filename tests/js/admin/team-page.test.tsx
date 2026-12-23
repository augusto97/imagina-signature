import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TeamPage } from '@admin/pages/TeamPage';
import type { TeamResponse, TeamRow } from '@admin/pages/team/types';

const API = 'http://localhost/wp-json/imagina-signatures/v1';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let updating = 0;
/** People the filter finds, on every page. */
let total = 2;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function body(call: Call): Record<string, unknown> {
  return JSON.parse(String(call.init.body ?? '{}')) as Record<string, unknown>;
}

function person(id: number, name: string, overrides: Partial<TeamRow> = {}): TeamRow {
  return {
    id,
    display_name: name,
    email: `${name.split(' ')[0]!.toLowerCase()}@acme.test`,
    roles: ['author'],
    groups: [{ id: 4, name: 'Sales', color: '#ff0000' }],
    avatar: '',
    can_use: true,
    signature_count: 1,
    status: 'gmail_failed',
    address_hold: null,
    primary: {
      id: id * 10,
      name: 'Main',
      status: 'ready',
      template_id: 9,
      template_name: 'Corporate',
      link: 'linked',
      updated_at: '2026-11-05 10:00:00',
      marked: true,
    },
    gmail: { state: 'failed', at: null, message: 'Delegation is missing.' },
    outlook: { state: 'not_configured', at: null },
    install: {
      state: 'invited',
      invited_at: '2026-11-01 08:00:00',
      opened_at: null,
      installed_at: null,
      client: null,
      reminders: 0,
    },
    ...overrides,
  };
}

function team(): TeamResponse {
  return {
    items: [
      person(3, 'Ana Souza'),
      person(4, 'Bruno Díaz', { primary: null, status: 'no_signature' }),
    ],
    total,
    page: 1,
    per_page: 50,
    total_pages: Math.ceil(total / 50),
    summary: {
      users: 2,
      with_signature: 1,
      without_signature: 1,
      gmail_pushed: 0,
      gmail_failed: 1,
      outlook_delivered: 0,
      installed: 0,
      install_outdated: 0,
      not_installed: 1,
      address_held: 0,
      attention: 2,
      not_in_use: 0,
      up_to_date: 0,
      draft: 0,
      outdated: 0,
      updating,
    },
    channels: { gmail: { configured: true, auto_push: false }, outlook: { enabled: false } },
  };
}

beforeEach(() => {
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'team',
    userId: 1,
    capabilities: { use: true, manage_templates: true, manage_storage: true, manage_team: true },
    apiBase: API,
    restNonce: 'admin-nonce',
    locale: 'en_US',
    wpAdminUrl: 'http://localhost/wp-admin/',
    urls: {
      signatures: '',
      templates: '',
      settings: '',
      editor: 'http://localhost/wp-admin/admin.php?page=imagina-signatures-editor&id=__ID__',
      team: 'http://localhost/wp-admin/admin.php?page=imagina-signatures-team',
    },
  };
  calls = [];
  updating = 0;
  total = 2;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const call = { url: String(url), init };
      calls.push(call);
      const u = call.url;
      if (u.includes('/admin/groups')) return json([]);
      if (u.includes('/admin/readiness')) {
        return json({
          people: [],
          ready: 1,
          warnings: 0,
          errors: 0,
          processed: 1,
          total: 1,
          next_offset: null,
        });
      }
      if (u.endsWith('/admin/team/selection')) {
        return json({ selection: 'sel-1', total: 1999, with_signature: 1896, address_held: 0 });
      }
      if (u.includes('/admin/team')) return json(team());
      if (u.includes('/admin/deploy/install-links/3')) {
        return json({ user_id: 3, url: 'https://acme.test/signatures/install/abc/' });
      }
      if (u.includes('/admin/deploy/invitations')) {
        return json({ total: 1, running: true }, 202);
      }
      return json({});
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (globalThis as unknown as { IMGSIG_ADMIN_CONFIG?: unknown }).IMGSIG_ADMIN_CONFIG;
});

describe('Team page', () => {
  it('lists people with one status each, and why they need attention', async () => {
    render(<TeamPage />);

    expect(await screen.findByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('Bruno Díaz')).toBeInTheDocument();
    expect(screen.getByText('Gmail failed')).toBeInTheDocument();
    expect(screen.getByText('No signature')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Without a signature/ })).toHaveTextContent('1');
    expect(screen.getByRole('table')).toHaveAccessibleName();
    expect(screen.queryByText(/being updated/)).toBeNull();

    const listing = calls.find((c) => c.url.includes('/admin/team'))!;
    expect(new URL(listing.url).searchParams.get('state')).toBe('all');
  });

  it('filters by state through the API', async () => {
    render(<TeamPage />);
    await screen.findByText('Ana Souza');

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'gmail_failed' } });

    await waitFor(() =>
      expect(
        calls.some((c) => c.url.includes('/admin/team') && c.url.includes('state=gmail_failed')),
      ).toBe(true),
    );
  });

  it('keeps the detail of a person one click away', async () => {
    render(<TeamPage />);
    const details = await screen.findByRole('button', { name: /Details.*Ana Souza/i });
    expect(details).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Add-in off')).toBeNull();
    fireEvent.click(details);
    expect(details).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Add-in off')).toBeInTheDocument();
  });

  it('acts on every result of the filter through a list the server keeps', async () => {
    total = 2000;
    render(<TeamPage />);
    await screen.findByText('Ana Souza');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'attention' } });
    await waitFor(() => expect(calls.some((c) => c.url.includes('state=attention'))).toBe(true));
    await screen.findByText('Ana Souza');

    fireEvent.click(await screen.findByLabelText('Select everyone on this page'));
    fireEvent.click(await screen.findByRole('button', { name: 'Select all 2,000 results' }));
    // The button is gone; the focus is not.
    expect(screen.getByRole('group', { name: 'Selected people' })).toHaveFocus();
    // One of them is unticked afterwards.
    fireEvent.click(screen.getByLabelText('Select Bruno Díaz'));
    const bar = screen.getByRole('group', { name: 'Selected people' });
    expect(within(bar).getByText('1,999 people selected')).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole('button', { name: /Send invitations/ }));

    await screen.findByRole('dialog');
    const selection = body(calls.find((c) => c.url.endsWith('/admin/team/selection'))!);
    expect(selection).toEqual({ search: '', group: 0, state: 'attention', exclude: [4] });
    await waitFor(() => expect(calls.some((c) => c.url.includes('/admin/readiness'))).toBe(true));
    const review = body(calls.find((c) => c.url.includes('/admin/readiness'))!);
    expect(review).toMatchObject({ selection: 'sel-1', offset: 0 });
    expect(review).not.toHaveProperty('user_ids');
  });

  it('says when the server is still updating signatures', async () => {
    updating = 3;
    render(<TeamPage />);

    expect(
      await screen.findByText('3 signatures are being updated with the latest changes.'),
    ).toBeInTheDocument();
  });

  it('copies a person’s install link from the row menu', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<TeamPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Ana Souza' }));
    const menu = screen.getByRole('menu');
    expect(
      within(menu).getByRole('menuitem', { name: /Edit signature on their behalf/ }),
    ).toHaveAttribute(
      'href',
      'http://localhost/wp-admin/admin.php?page=imagina-signatures-editor&id=30',
    );
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Copy install link/ }));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('https://acme.test/signatures/install/abc/'),
    );
    expect(await screen.findByText(/Install link of Ana Souza copied/)).toBeInTheDocument();
  });

  it('invites the selected people who have a signature', async () => {
    render(<TeamPage />);
    await screen.findByText('Ana Souza');

    fireEvent.click(screen.getByLabelText('Select everyone on this page'));
    const toolbar = screen.getByRole('group', { name: 'Selected people' });
    expect(within(toolbar).getByText('2 people selected')).toBeInTheDocument();
    fireEvent.click(within(toolbar).getByRole('button', { name: /Send invitations/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send to 1 person' }));

    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith('/admin/deploy/invitations'))).toBe(true),
    );
    const sent = body(calls.find((c) => c.url.endsWith('/admin/deploy/invitations'))!);
    // Bruno has no signature: not invited.
    expect(sent).toMatchObject({ user_ids: [3] });
    expect(await screen.findByText(/1 invitation queued/)).toBeInTheDocument();
  });
});
