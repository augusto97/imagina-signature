import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { UninstallPanel } from '@admin/pages/settings/UninstallPanel';

let stored = false;
let broken = false;
let sent: unknown[] = [];

beforeEach(() => {
  stored = false;
  broken = false;
  sent = [];
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'settings',
    capabilities: { use: true, manage_templates: true, manage_storage: true },
    apiBase: 'http://localhost/api',
    restNonce: 'n',
    locale: 'en_US',
    urls: {},
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit = {}) => {
      if (init.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { delete_data_on_uninstall: boolean };
        sent.push(body);
        if (broken) {
          return new Response(JSON.stringify({ code: 'x', message: 'The database said no' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        stored = body.delete_data_on_uninstall;
      }
      return new Response(JSON.stringify({ delete_data_on_uninstall: stored }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const box = (): HTMLElement =>
  screen.getByRole('checkbox', { name: 'Erase everything when the plugin is deleted' });

describe('what deleting the plugin does', () => {
  it('asks before it is turned on, and Cancel leaves it off', async () => {
    render(<UninstallPanel />);
    await waitFor(() => expect(box()).toBeEnabled());
    expect(box()).not.toBeChecked();

    fireEvent.click(box());
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('those in emails already sent stop showing');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(box()).not.toBeChecked();
    expect(sent).toEqual([]);

    fireEvent.click(box());
    fireEvent.click(screen.getByRole('button', { name: 'Turn it on' }));
    expect(
      await screen.findByText('Saved. Deleting the plugin will erase everything.'),
    ).toBeInTheDocument();
    expect(box()).toBeChecked();
    expect(sent).toEqual([{ delete_data_on_uninstall: true }]);
  });

  it('is turned off without questions', async () => {
    stored = true;
    render(<UninstallPanel />);
    await waitFor(() => expect(box()).toBeChecked());
    fireEvent.click(box());
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(
      await screen.findByText('Saved. Deleting the plugin will keep everything.'),
    ).toBeInTheDocument();
    expect(box()).not.toBeChecked();
  });

  it('shows the switch as it really is when saving fails', async () => {
    broken = true;
    render(<UninstallPanel />);
    await waitFor(() => expect(box()).toBeEnabled());
    fireEvent.click(box());
    fireEvent.click(screen.getByRole('button', { name: 'Turn it on' }));
    expect(await screen.findByText('The database said no')).toBeInTheDocument();
    expect(box()).not.toBeChecked();
  });
});
