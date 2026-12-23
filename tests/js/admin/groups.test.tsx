import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { GroupsPage } from '@admin/pages/GroupsPage';
import type { GroupRow } from '@admin/directoryTypes';

interface Call {
  method: string;
  url: string;
  body: Record<string, unknown> | undefined;
}

let calls: Call[] = [];
let groups: GroupRow[] = [];
/** What the server answers in `people`. */
let people = 0;

const group = (extra: Partial<GroupRow> = {}): GroupRow => ({
  id: 7,
  name: 'Sales',
  slug: 'sales',
  description: '',
  color: '#2563eb',
  template_id: 4,
  compliance_footer_override: { enabled: false, html: '' },
  member_count: 2,
  ...extra,
});

const person = (id: number, name: string) => ({
  id,
  display_name: name,
  email: `p${id}@acme.test`,
  avatar_url: '',
  roles: [],
  groups: [],
});

const json = (data: unknown): Response =>
  new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  calls = [];
  people = 0;
  groups = [group()];
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'groups',
    userId: 1,
    capabilities: { use: true, manage_templates: true, manage_storage: true, manage_team: true },
    apiBase: 'http://localhost/api',
    restNonce: 'n',
    locale: 'en_US',
    urls: { signatures: '/s', templates: '/t', settings: '/x', team: '/team', editor: '/e' },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      calls.push({
        method,
        url: String(url),
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      const path = String(url).replace('http://localhost/api', '');
      if (path.startsWith('/templates')) {
        return json([
          { id: 4, name: 'Corporate' },
          { id: 5, name: 'Dark' },
        ]);
      }
      if (path.startsWith('/admin/users')) {
        return json([person(2, 'Ana Souza'), person(3, 'Bruno Díaz')]);
      }
      if (path === '/admin/groups' && method === 'GET') return json(groups);
      return json({ ...group(), people });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open(): Promise<HTMLElement> {
  render(<GroupsPage />);
  fireEvent.click(await screen.findByRole('button', { name: /Edit.*Sales/ }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByRole('option', { name: 'Dark' });
  await waitFor(() =>
    expect(within(dialog).getByRole('button', { name: 'Save group' })).toBeEnabled(),
  );
  return dialog;
}

const give = (dialog: HTMLElement): HTMLElement =>
  within(dialog).getByRole('checkbox', { name: 'Also give it to the current members' });
const choose = (dialog: HTMLElement, value: string): void => {
  fireEvent.change(within(dialog).getByRole('combobox', { name: /Assigned template/ }), {
    target: { value },
  });
};
const save = (dialog: HTMLElement): void => {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save group' }));
};
const patch = (): Call | undefined => calls.find((c) => c.method === 'PATCH');

describe('the template of a group', () => {
  it('is not given again when only something else changed', async () => {
    const dialog = await open();
    expect(give(dialog)).not.toBeChecked();
    save(dialog);
    expect(await screen.findByText('Group saved.')).toBeInTheDocument();
    expect(patch()?.body).toMatchObject({ template_id: 4, give_template: false });
  });

  it('goes to the current members when it changes, and says how many', async () => {
    people = 2;
    const dialog = await open();
    choose(dialog, '5');
    expect(give(dialog)).toBeChecked();
    // Back to the one it had: nothing changed any more.
    choose(dialog, '4');
    expect(give(dialog)).not.toBeChecked();
    choose(dialog, '5');
    save(dialog);
    expect(
      await screen.findByText('Group saved. 2 people will get its template, in the background.'),
    ).toBeInTheDocument();
    expect(patch()?.body).toMatchObject({ template_id: 5, give_template: true });
  });

  it('can be kept for new members only, or given without changing it', async () => {
    const dialog = await open();
    choose(dialog, '5');
    fireEvent.click(give(dialog));
    save(dialog);
    await waitFor(() => expect(patch()?.body).toMatchObject({ give_template: false }));

    cleanup();
    calls = [];
    const again = await open();
    fireEvent.click(give(again));
    save(again);
    await waitFor(() =>
      expect(patch()?.body).toMatchObject({ template_id: 4, give_template: true }),
    );
  });

  it('counts who joins and who leaves in the same save', async () => {
    people = 2;
    const dialog = await open();
    choose(dialog, '5');
    fireEvent.click(within(dialog).getByRole('button', { name: /Remove.*Bruno/ }));
    save(dialog);
    expect(
      await screen.findByText('Group saved. 1 person will get its template, in the background.'),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ user_ids: [2] });
  });

  it('asks nothing when there is no template or nobody to give it to', async () => {
    const dialog = await open();
    choose(dialog, '');
    expect(within(dialog).queryByRole('checkbox', { name: /current members/ })).toBeNull();
    cleanup();

    groups = [group({ member_count: 0 })];
    render(<GroupsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Edit.*Sales/ }));
    const empty = await screen.findByRole('dialog');
    expect(within(empty).queryByRole('checkbox', { name: /current members/ })).toBeNull();
    cleanup();

    render(<GroupsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'New group' }));
    const fresh = await screen.findByRole('dialog');
    await within(fresh).findByRole('option', { name: 'Dark' });
    choose(fresh, '5');
    expect(within(fresh).queryByRole('checkbox', { name: /current members/ })).toBeNull();
  });
});
