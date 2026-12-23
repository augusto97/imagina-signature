import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SignaturesPage } from '@admin/pages/SignaturesPage';
import { TemplatesPage } from '@admin/pages/TemplatesPage';
import { saveTemplate } from '@admin/pages/templates/saveTemplate';
import { daysLeft } from '@admin/utils/trash';
import type { TemplateRow } from '@admin/types';
import { createEmptySchema } from '@/core/schema/signature';

/** Lists, trash, undo and permanent deletion, against a small in-memory server. */

interface Item {
  id: number;
  name: string;
  deleted_at: string | null;
  [key: string]: unknown;
}

const NOW = '2026-05-10 10:00:00';
let items: Item[];
let requests: string[];
let refuse: Record<string, string>;

const signature = (id: number, name: string, extra: Partial<Item> = {}): Item => ({
  id,
  name,
  status: 'ready',
  updated_at: NOW,
  template_id: null,
  is_primary: false,
  deleted_at: null,
  ...extra,
});

const template = (id: number, name: string, extra: Partial<Item> = {}): Item => ({
  id,
  slug: `t-${id}`,
  name,
  category: 'general',
  description: null,
  preview_url: null,
  json_content: {
    ...createEmptySchema(),
    blocks: [{ id: 'a', type: 'text', content: '<p>Company</p>', style: {} }],
  },
  is_system: false,
  visible_to_roles: [],
  revision: 3,
  deleted_at: null,
  ...extra,
});

const answer = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'signatures',
    userId: 1,
    capabilities: { use: true, manage_templates: true, manage_storage: true },
    apiBase: 'http://localhost/wp-json/imagina-signatures/v1',
    restNonce: 'n',
    locale: 'en_US',
    pluginUrl: 'http://localhost/plugin',
    wpAdminUrl: 'http://localhost/wp-admin/',
    urls: { signatures: '', templates: '', settings: '', editor: '' },
  };
  requests = [];
  refuse = {};
  vi.stubGlobal('confirm', vi.fn());
  vi.stubGlobal('alert', vi.fn());
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const path = String(url).replace(/^.*\/v1/, '');
      requests.push(`${method} ${path}`);
      const refusal = refuse[`${method} ${path}`];
      if (refusal) return answer({ code: 'x', message: refusal }, 400);
      const id = Number(/^\/\w+\/(\d+)/.exec(path)?.[1] ?? 0);
      const item = items.find((row) => row.id === id);
      if (method === 'GET' && id === 0) {
        const trash = path.includes('trash=1');
        return answer(items.filter((row) => (row.deleted_at !== null) === trash));
      }
      if (path.endsWith(`/${id}/restore`) && item) item.deleted_at = null;
      if (method === 'DELETE' && item) {
        if (path.includes('force=true')) items = items.filter((row) => row !== item);
        else item.deleted_at = new Date().toISOString().slice(0, 19).replace('T', ' ');
      }
      return answer(item ?? {});
    }),
  );
});

afterEach(() => {
  expect(window.confirm).not.toHaveBeenCalled();
  expect(window.alert).not.toHaveBeenCalled();
  cleanup();
  vi.unstubAllGlobals();
});

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

describe('signatures', () => {
  beforeEach(() => {
    items = [signature(1, 'Sales'), signature(2, 'Support'), signature(3, 'Personal')];
  });

  it('deletes to the trash and undoes it', async () => {
    render(<SignaturesPage />);
    await screen.findByText('Sales');
    press('Delete Sales');
    expect(await screen.findByText('“Sales” was moved to the trash.')).toBeInTheDocument();
    expect(screen.queryByText('Sales')).not.toBeInTheDocument();

    press('Undo');
    expect(await screen.findByText('Sales')).toBeInTheDocument();
    expect(await screen.findByText('The signature is back.')).toBeInTheDocument();
    expect(requests).toContain('POST /signatures/1/restore');
  });

  it('says why something could not be deleted and undoes only what was', async () => {
    refuse['DELETE /signatures/2'] = 'Your company manages it.';
    render(<SignaturesPage />);
    await screen.findByText('Sales');
    screen.getAllByRole('checkbox').forEach((box, i) => {
      if (i === 1 || i === 2) fireEvent.click(box);
    });
    press(/^Delete selected/);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Moved 1 of 2 to the trash. The rest could not be deleted: Your company manages it.',
    );
    press('Undo');
    await waitFor(() =>
      expect(requests.filter((r) => r.endsWith('/restore'))).toEqual([
        'POST /signatures/1/restore',
      ]),
    );
  });

  it('restores from the trash, and asks before deleting for good', async () => {
    items = [
      signature(1, 'Sales'),
      signature(2, 'Old', { deleted_at: NOW }),
      signature(3, 'Older', { deleted_at: NOW }),
    ];
    render(<SignaturesPage />);
    await screen.findByText('Sales');
    press('Trash');
    expect(await screen.findByText('Old')).toBeInTheDocument();
    expect(screen.queryByText('Sales')).not.toBeInTheDocument();

    press('Restore Old');
    await waitFor(() => expect(screen.queryByText('Old')).not.toBeInTheDocument());

    press('Delete Older permanently');
    const dialog = screen.getByRole('alertdialog', { name: 'Delete “Older” permanently?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('DELETE'))).toBe(false);

    press('Delete Older permanently');
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete permanently' }),
    );
    expect(await screen.findByText('The trash is empty')).toBeInTheDocument();
    expect(requests).toContain('DELETE /signatures/3?force=true');
  });
});

describe('templates', () => {
  beforeEach(() => {
    items = [template(4, 'Corporate'), template(5, 'Built in', { is_system: true })];
  });

  it('deletes and undoes, but never the ones the plugin ships', async () => {
    render(<TemplatesPage />);
    await screen.findByText('Corporate');
    expect(screen.queryByRole('button', { name: 'Delete Built in' })).not.toBeInTheDocument();
    press('Delete Corporate');
    expect(await screen.findByText(/“Corporate” was moved to the trash/)).toBeInTheDocument();
    press('Undo');
    expect(await screen.findByRole('button', { name: 'Delete Corporate' })).toBeInTheDocument();
  });

  it('shows the version history of a template', async () => {
    render(<TemplatesPage />);
    await screen.findByText('Corporate');
    press('Version history of Corporate');
    const dialog = await screen.findByRole('dialog', { name: 'Version history of “Corporate”' });
    expect(within(dialog).getByRole('radio', { name: /Current version/ })).toHaveFocus();
    expect(
      await within(dialog).findByTitle('Preview of the selected version', {}, { timeout: 15_000 }),
    ).toHaveAttribute('srcdoc', expect.stringContaining('Company'));
    expect(requests).toContain('GET /templates/4/revisions');
    // The preview loads the whole block library on demand.
  }, 20_000);
});

describe('changing the employee mode of a template somebody just redesigned', () => {
  it('is applied to the new design', async () => {
    const row = template(4, 'Corporate') as unknown as TemplateRow;
    const theirs = {
      ...row,
      revision: 9,
      json_content: { schema_version: '1.1', blocks: [{ id: 'new' }], settings: {} },
    };
    const sent: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit = {}) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        sent.push(body);
        return body.expected_revision === 9
          ? answer(theirs)
          : answer({ code: 'imgsig_conflict', message: 'x', data: { current: theirs } }, 409);
      }),
    );
    await saveTemplate(row, { name: 'Corporate' }, 'fields_only');
    expect(sent.map((b) => b.expected_revision)).toEqual([3, 9]);
    expect(sent[1]!.json_content).toMatchObject({
      blocks: [{ id: 'new' }],
      settings: { employee_mode: 'fields_only' },
    });
  });
});

describe('daysLeft', () => {
  it('counts down from 30 and never says 0', () => {
    const now = new Date('2026-05-10T12:00:00Z');
    expect(daysLeft('2026-05-10 11:00:00', now)).toBe(30);
    expect(daysLeft('2026-05-01 11:00:00', now)).toBe(21);
    expect(daysLeft('2026-01-01 00:00:00', now)).toBe(1);
  });
});
