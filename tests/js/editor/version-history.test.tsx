import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VersionHistoryModal } from '@/editor/modals/VersionHistoryModal';
import { Topbar } from '@/editor/topbar/Topbar';
import { persistence } from '@/services/persistence';
import { useEditorStore } from '@/stores/editorStore';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { useToastStore } from '@/stores/toastStore';
import { createEmptySchema, type SignatureSchema } from '@/core/schema/signature';
import type { TextBlock } from '@/core/schema/blocks';
import '@/core/blocks';

const design = (content: string): SignatureSchema => ({
  ...createEmptySchema(),
  blocks: [{ id: 'a', type: 'text', content, style: {} } as TextBlock],
});

const ago = (minutes: number): string =>
  new Date(Date.now() - minutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');

const versions = [
  {
    id: 12,
    author: { id: 1, name: 'Me', is_you: true },
    name: 'Mine',
    revision: 0,
    unsaved: true,
    created_at: ago(5),
  },
  {
    id: 11,
    author: { id: 2, name: 'Luz', is_you: false },
    name: 'Mine',
    revision: 3,
    unsaved: false,
    created_at: ago(120),
  },
];

let requests: string[];
let partial: boolean;
let listFails: boolean;

beforeEach(() => {
  requests = [];
  partial = false;
  listFails = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = String(url).replace(/^.*\/v1/, '');
      requests.push(`${init.method ?? 'GET'} ${path}`);
      const answer = (status: number, body: unknown): Response =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      if (path === '/signatures/7/revisions') {
        return listFails ? answer(500, { message: 'No connection' }) : answer(200, versions);
      }
      if (path.endsWith('/restore') || init.method === 'PATCH') {
        return answer(200, {
          id: 7,
          name: 'Mine',
          status: 'draft',
          revision: 5,
          json_content: design('<p>Before Luz</p>'),
        });
      }
      return answer(200, { ...versions[1], json_content: design('<p>Before Luz</p>'), partial });
    }),
  );
  (persistence as unknown as { signatureId: number }).signatureId = 7;
  (persistence as unknown as { initialized: boolean }).initialized = true;
  useSchemaStore.getState().setSchema(design('<p>Now</p>'));
  usePersistenceStore.setState({ isLoaded: true, isDirty: false, signatureName: 'Mine' });
  useToastStore.setState({ toasts: [] });
  useEditorStore.setState({ modal: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useEditorStore.setState({ modal: null });
  (persistence as unknown as { signatureId: number }).signatureId = 0;
});

const preview = (): string =>
  screen.getByTitle('Preview of the selected version').getAttribute('srcdoc') ?? '';

describe('version history', () => {
  it('opens from the topbar with the current version selected', async () => {
    render(
      <>
        <Topbar />
        <VersionHistoryModal />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Version history' }));
    await screen.findByRole('dialog', { name: 'Version history' });
    expect(screen.getByRole('radio', { name: /Current version/ })).toHaveFocus();
    expect(preview()).toContain('Now');
    expect(screen.getByRole('button', { name: 'Restore this version' })).toBeDisabled();
    expect(await screen.findByRole('radio', { name: /5 minutes ago.*Your unsaved changes/ }));
    expect(screen.getByRole('radio', { name: /2 hours ago.*Before changes by Luz/ }));
  });

  it('needs a stored signature', () => {
    (persistence as unknown as { signatureId: number }).signatureId = 0;
    render(<Topbar />);
    expect(
      screen.getByRole('button', { name: 'Version history (save the signature first)' }),
    ).toBeDisabled();
  });

  it('previews a version and restores it', async () => {
    useEditorStore.setState({ modal: 'history' });
    render(<VersionHistoryModal />);
    fireEvent.click(await screen.findByRole('radio', { name: /Before changes by Luz/ }));
    await waitFor(() => expect(preview()).toContain('Before Luz'));
    fireEvent.click(screen.getByRole('button', { name: 'Restore this version' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests).toContain('POST /signatures/7/revisions/11/restore');
    expect((useSchemaStore.getState().schema.blocks[0] as TextBlock).content).toContain(
      'Before Luz',
    );
    expect(useToastStore.getState().toasts.at(-1)?.message).toContain('Version restored.');
  });

  it('says when the company design stays', async () => {
    partial = true;
    useEditorStore.setState({ modal: 'history' });
    render(<VersionHistoryModal />);
    fireEvent.click(await screen.findByRole('radio', { name: /Before changes by Luz/ }));
    expect(await screen.findByText(/only your details and texts are restored/)).toBeInTheDocument();
  });

  it('can try again when the list does not load', async () => {
    listFails = true;
    useEditorStore.setState({ modal: 'history' });
    render(<VersionHistoryModal />);
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    listFails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('radio', { name: /Before changes by Luz/ })).toBeInTheDocument();
  });
});
