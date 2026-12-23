import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TeamPage } from '@admin/pages/TeamPage';
import type { TeamResponse, TeamRow } from '@admin/pages/team/types';

const API = 'http://localhost/wp-json/imagina-signatures/v1';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let updating = 0;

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
      person(4, 'Bruno Díaz', { primary: null }),
    ],
    total: 2,
    page: 1,
    per_page: 25,
    total_pages: 1,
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
  it('lists people with their signature and channel states, and the counters', async () => {
    render(<TeamPage />);

    expect(await screen.findByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('Bruno Díaz')).toBeInTheDocument();
    expect(screen.getByText('Linked to Corporate')).toBeInTheDocument();
    expect(screen.getByText('No signature yet')).toBeInTheDocument();
    expect(screen.getByText('Delegation is missing.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Without a signature/ })).toHaveTextContent('1');
    expect(screen.queryByText(/being updated/)).toBeNull();

    const listing = calls.find((c) => c.url.includes('/admin/team'))!;
    expect(new URL(listing.url).searchParams.get('state')).toBe('all');
  });

  it('filters by state through the API', async () => {
    render(<TeamPage />);
    await screen.findByText('Ana Souza');

    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'gmail_failed' } });

    await waitFor(() =>
      expect(
        calls.some((c) => c.url.includes('/admin/team') && c.url.includes('state=gmail_failed')),
      ).toBe(true),
    );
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
    const toolbar = screen.getByRole('toolbar', { name: 'Selected people' });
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
