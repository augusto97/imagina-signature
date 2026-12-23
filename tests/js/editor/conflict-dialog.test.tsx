import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConflictDialog } from '@/editor/modals/ConflictDialog';
import { LoadErrorDialog } from '@/editor/modals/LoadErrorDialog';
import { Topbar } from '@/editor/topbar/Topbar';
import { persistence } from '@/services/persistence';
import { usePersistenceStore, type SaveConflict } from '@/stores/persistenceStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { useToastStore } from '@/stores/toastStore';
import { createEmptySchema, type SignatureSchema } from '@/core/schema/signature';
import type { TextBlock } from '@/core/schema/blocks';
import '@/core/blocks';

const design = (content: string): SignatureSchema => ({
  ...createEmptySchema(),
  blocks: [{ id: 'a', type: 'text', content, style: {} } as TextBlock],
});

const conflict = (updates: Partial<SaveConflict> = {}): SaveConflict => ({
  revision: 4,
  name: 'Theirs',
  status: 'draft',
  schema: design('<p>Theirs</p>'),
  linkMode: 'detached',
  templateId: null,
  changedBy: { id: 2, name: 'Luz', is_you: false },
  changedAt: new Date(Date.now() - 5 * 60_000).toISOString().slice(0, 19).replace('T', ' '),
  trashed: false,
  ...updates,
});

type Config = Record<string, unknown>;
const globals = globalThis as unknown as { IMGSIG_EDITOR_CONFIG: Config };
let savedConfig: Config;
let answers: Array<{ status: number; body: unknown }>;
let requests: Array<{ method: string; path: string }>;

beforeEach(() => {
  savedConfig = { ...globals.IMGSIG_EDITOR_CONFIG };
  answers = [];
  requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      requests.push({ method: init.method ?? 'GET', path: String(url).replace(/^.*\/v1/, '') });
      const { status, body } = answers.shift() ?? { status: 200, body: {} };
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  (persistence as unknown as { signatureId: number }).signatureId = 7;
  (persistence as unknown as { initialized: boolean }).initialized = true;
  useSchemaStore.getState().setSchema(design('<p>Mine</p>'));
  usePersistenceStore.setState({ isLoaded: true, isDirty: true, signatureName: 'Mine' });
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  globals.IMGSIG_EDITOR_CONFIG = savedConfig;
  usePersistenceStore.setState({
    conflict: null,
    conflictOpen: false,
    loadError: null,
    isDirty: false,
    lastError: null,
  });
});

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

describe('the conflict dialog', () => {
  it('says who changed it and when, and shows both versions', () => {
    usePersistenceStore.getState().setConflict(conflict());
    render(<ConflictDialog />);
    const dialog = screen.getByRole('dialog', {
      name: 'There is a newer version of this signature',
    });
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveTextContent('Luz saved it (5 minutes ago).');
    expect(screen.getByTitle('My version (what you see here)')).toHaveAttribute(
      'srcdoc',
      expect.stringContaining('Mine'),
    );
    expect(screen.getByTitle('The other version')).toHaveAttribute(
      'srcdoc',
      expect.stringContaining('Theirs'),
    );
  });

  it('recognises another tab of the same person', () => {
    usePersistenceStore
      .getState()
      .setConflict(conflict({ changedBy: { id: 1, name: 'Me', is_you: true } }));
    render(<ConflictDialog />);
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'You saved it in another window or device',
    );
  });

  it('can be closed to look at the canvas, and the Save button brings it back', () => {
    usePersistenceStore.getState().setConflict(conflict());
    render(
      <>
        <Topbar />
        <ConflictDialog />
      </>,
    );
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(usePersistenceStore.getState().conflict).not.toBeNull();
    press('Choose a version');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it('warns before dropping work that could not be kept', async () => {
    usePersistenceStore.getState().setConflict(conflict());
    answers = [{ status: 500, body: { code: 'x', message: 'The disk is full' } }];
    render(<ConflictDialog />);
    press('Use the other version');
    expect(await screen.findByRole('alert')).toHaveTextContent('The disk is full');
    expect(screen.getByRole('alert')).toHaveTextContent('the changes you made here are lost');
    expect((useSchemaStore.getState().schema.blocks[0] as TextBlock).content).toContain('Mine');

    press('Go back');
    expect(screen.getByRole('button', { name: 'Keep my version' })).toBeEnabled();

    answers = [{ status: 500, body: { code: 'x', message: 'The disk is full' } }];
    press('Use the other version');
    await screen.findByRole('alert');
    press('Discard my changes');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect((useSchemaStore.getState().schema.blocks[0] as TextBlock).content).toContain('Theirs');
    expect(usePersistenceStore.getState().signatureName).toBe('Theirs');
  });

  it('a deleted signature: the owner restores it, somebody else can only leave', () => {
    usePersistenceStore.getState().setConflict(conflict({ trashed: true, changedBy: null }));
    const view = render(<ConflictDialog />);
    expect(screen.getByRole('button', { name: 'Restore it with my changes' })).toBeInTheDocument();
    view.unmount();

    globals.IMGSIG_EDITOR_CONFIG = {
      ...savedConfig,
      onBehalfOf: { userId: 5, displayName: 'Ana', email: 'ana@acme.test' },
    };
    render(<ConflictDialog />);
    expect(screen.getByRole('dialog')).toHaveTextContent('Only Ana can take it out of the trash.');
    expect(
      screen.queryByRole('button', { name: 'Restore it with my changes' }),
    ).not.toBeInTheDocument();
  });
});

describe('a signature that could not be opened', () => {
  it('offers to try again and then opens it', async () => {
    globals.IMGSIG_EDITOR_CONFIG = { ...savedConfig, signatureId: 7 };
    usePersistenceStore.setState({ isLoaded: false, isDirty: false, loadError: 'Server down' });
    answers = [
      { status: 200, body: { id: 7, name: 'Mine', status: 'draft', json_content: design('Hi') } },
    ];
    render(<LoadErrorDialog />);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Your signature is safe');
    press('Try again');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(usePersistenceStore.getState().isLoaded).toBe(true);
  });
});
