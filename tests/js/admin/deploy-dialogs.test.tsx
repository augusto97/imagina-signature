import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { GmailPushDialog, InviteDialog } from '@admin/pages/team/DeployDialogs';
import type { Target } from '@admin/pages/team/target';
import type { ReadinessPage, ReadinessPerson } from '@admin/pages/team/readiness';

type Body = Record<string, unknown>;
let calls: Array<{ path: string; body: Body }> = [];
let pages: ReadinessPage[] = [];

const person = (id: number, name: string, issues: ReadinessPerson['issues']): ReadinessPerson => ({
  user_id: id,
  name,
  email: `u${id}@acme.co`,
  signature_id: id * 10,
  issues,
});

const page = (extra: Partial<ReadinessPage>): ReadinessPage => ({
  people: [],
  ready: 0,
  warnings: 0,
  errors: 0,
  processed: 0,
  total: 0,
  next_offset: null,
  ...extra,
});

const sample = {
  code: 'sample_data',
  level: 'error',
  message: 'It still shows a sample phone.',
  fix: 'profile',
} as const;
const insecure = {
  code: 'insecure_image',
  level: 'warning',
  message: 'An image uses http.',
  fix: 'signature',
} as const;
const held = {
  code: 'address_held',
  level: 'error',
  message: 'Their address isn’t approved.',
  fix: 'address',
} as const;

beforeEach(() => {
  calls = [];
  pages = [];
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'team',
    userId: 1,
    capabilities: { use: true, manage_templates: true, manage_storage: true, manage_team: true },
    apiBase: 'http://localhost/api',
    restNonce: 'n',
    locale: 'en_US',
    wpAdminUrl: 'http://localhost/wp-admin/',
    urls: {
      signatures: '',
      templates: '',
      settings: '/set?page=s',
      editor: '/ed?id=__ID__',
      team: '/team?page=t',
    },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = String(url).replace('http://localhost/api', '');
      const body = JSON.parse(String(init.body ?? '{}')) as Body;
      calls.push({ path, body });
      let payload: unknown = { total: 1 };
      if (path === '/admin/readiness') payload = pages[Number(body.offset) / 100];
      if (path === '/admin/deploy/gmail/push') {
        payload = { results: [], next_offset: null, total: 2, processed: 2 };
      }
      return new Response(JSON.stringify(payload), { status: 200 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Picked one by one; the same object while the dialog is open. */
const people = (ids: number[]): Target => ({ kind: 'people', ids });
const pushes = () => calls.filter((c) => c.path === '/admin/deploy/gmail/push');

describe('GmailPushDialog', () => {
  it('starts by itself when there is nothing to review', async () => {
    pages = [page({ ready: 2, processed: 2, total: 2 })];
    render(<GmailPushDialog target={people([1, 2])} onClose={() => {}} />);
    await waitFor(() => expect(pushes()).toHaveLength(1));
    expect(pushes()[0]!.body).toMatchObject({ user_ids: [1, 2], include_problems: false });
  });

  it('adds up every page, puts errors first and links to the fix', async () => {
    pages = [
      page({ ready: 98, warnings: 1, people: [person(3, 'Ana', [insecure])], next_offset: 100 }),
      page({ ready: 1, errors: 2, people: [person(4, 'Bea', [sample]), person(5, 'Cai', [held])] }),
    ];
    render(<GmailPushDialog target={people([3, 4, 5])} onClose={() => {}} />);

    expect(
      await screen.findByText('99 ready · 1 ready with a warning · 2 with problems'),
    ).toBeVisible();
    expect(pushes()).toHaveLength(0);
    const names = within(screen.getByRole('region', { name: 'What to fix' }))
      .getAllByText(/^(Ana|Bea|Cai)$/)
      .map((n) => n.textContent);
    // The address tells apart two people with the same name.
    expect(names).toEqual(['Bea · u4@acme.co', 'Cai · u5@acme.co', 'Ana · u3@acme.co']);
    expect(screen.getByRole('link', { name: /Complete their details/ })).toHaveAttribute(
      'href',
      '/team?page=t&profile=4',
    );
    expect(screen.getByRole('link', { name: /Open the signature/ })).toHaveAttribute(
      'href',
      '/ed?id=30',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Send to 100 people' }));
    await waitFor(() => expect(pushes()).toHaveLength(1));
    expect(pushes()[0]!.body.include_problems).toBe(false);
  });

  it('can include people with problems, except those nobody may send to', async () => {
    pages = [page({ errors: 2, people: [person(4, 'Bea', [sample]), person(5, 'Cai', [held])] })];
    render(<GmailPushDialog target={people([4, 5])} onClose={() => {}} />);

    expect(await screen.findByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Send it anyway to 1 of them, as it is now' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send to 1 person' }));
    await waitFor(() => expect(pushes()).toHaveLength(1));
    expect(pushes()[0]!.body.include_problems).toBe(true);
  });
});

describe('InviteDialog', () => {
  it('offers no way to send when only blocked people are left', async () => {
    pages = [page({ errors: 1, people: [person(5, 'Cai', [held])] })];
    render(<InviteDialog target={people([5])} onClose={() => {}} onQueued={() => {}} />);
    expect(await screen.findByText('0 ready · 1 with problems')).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(calls[0]!.body).toMatchObject({ channel: 'install' });
  });
});
