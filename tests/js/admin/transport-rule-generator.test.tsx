import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { emptyBrandKit } from '@shared/brandKit';
import { TransportRuleGenerator } from '@admin/pages/settings/microsoft365/TransportRuleGenerator';

const API = 'http://localhost/wp-json/imagina-signatures/v1';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** `agency-studio` (three columns) plus the value a custom field shows in previews. */
function template(): unknown {
  const schema = JSON.parse(
    readFileSync(resolve(process.cwd(), 'templates/agency-studio.json'), 'utf8'),
  );
  schema.blocks.push({ id: 'txt_x', type: 'text', content: 'Badge {{employee_id}}' });
  schema.variables.employee_id = 'E-001';
  return { id: 7, slug: 'agency-studio', name: 'Agency studio', json_content: schema };
}

function brandKit(): unknown {
  const kit = emptyBrandKit();
  kit.company.website = 'https://www.acme.example';
  kit.company.logo_url = 'https://www.acme.example/logo.png';
  kit.social.linkedin = 'https://www.linkedin.com/company/acme';
  return kit;
}

beforeEach(() => {
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'settings',
    userId: 1,
    capabilities: { use: true, manage_templates: true, manage_storage: true, manage_team: true },
    apiBase: API,
    restNonce: 'n',
    locale: 'en_US',
    wpAdminUrl: '',
    pluginUrl: 'https://acme.example/wp-content/plugins/imagina-signatures',
    profileKeys: ['job_title', 'employee_id'],
    urls: { signatures: '', templates: '', settings: '', editor: '' },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      json(String(url).includes('/templates') ? [template()] : { brand_kit: brandKit() }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as unknown as { IMGSIG_ADMIN_CONFIG?: unknown }).IMGSIG_ADMIN_CONFIG;
});

async function generate(): Promise<string> {
  fireEvent.click(screen.getByRole('button', { name: /Generate PowerShell script/ }));
  const output = await screen.findByLabelText('PowerShell script', {}, { timeout: 5000 });
  return (output as HTMLTextAreaElement).value;
}

describe('TransportRuleGenerator', () => {
  it('uses this site’s images and never a custom field’s example', async () => {
    render(<TransportRuleGenerator />);
    await screen.findByRole('option', { name: 'Agency studio' });
    const script = await generate();

    expect(script).toContain(
      'https://acme.example/wp-content/plugins/imagina-signatures/assets/icons/',
    );
    expect(script).not.toContain('E-001');
    expect(screen.getByText(/left empty: .*\{\{employee_id\}\}/)).toBeInTheDocument();
  });

  it('shortens the HTML by default and says when a design still does not fit', async () => {
    render(<TransportRuleGenerator />);
    await screen.findByRole('option', { name: 'Agency studio' });
    const checkbox = screen.getByLabelText(/Shorten the HTML/);
    expect(checkbox).toBeChecked();
    const short = await generate();
    expect(screen.queryByText(/Tick “Shorten the HTML/)).toBeNull();

    fireEvent.click(checkbox);
    await waitFor(() => expect(screen.queryByLabelText('PowerShell script')).toBeNull());
    const full = await generate();

    expect(short.length).toBeLessThan(full.length);
    expect(screen.getByText(/will reject the rule/)).toBeInTheDocument();
    expect(screen.getByText(/Tick “Shorten the HTML/)).toBeInTheDocument();
  });
});
