import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptySchema, type SignatureSchema } from '@/core/schema/signature';
import type { Block, TextBlock } from '@/core/schema/blocks';

/**
 * Two editors on the same signature, against a server that behaves like
 * `SignatureService::update()`: a save based on an older revision is
 * refused with the current row, equal content isn't a new version.
 */

const text = (id: string, content: string): TextBlock =>
  ({ id, type: 'text', content, style: {} }) as TextBlock;

const design = (content: string, updates: Partial<SignatureSchema> = {}): SignatureSchema => ({
  ...createEmptySchema(),
  blocks: [text('a', content)],
  ...updates,
});

interface Row {
  id: number;
  name: string;
  status: string;
  revision: number;
  json_content: SignatureSchema;
  link_mode: 'linked' | 'detached';
  template_id: number | null;
  deleted_at: string | null;
}

interface Request {
  method: string;
  path: string;
  body: Record<string, unknown>;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Everything but the timestamps, which the server ignores too. */
const content = (schema: SignatureSchema): string => JSON.stringify({ ...schema, meta: null });

class Server {
  row: Row = {
    id: 7,
    name: 'Mine',
    status: 'draft',
    revision: 1,
    json_content: design('One'),
    link_mode: 'detached',
    template_id: null,
    deleted_at: null,
  };
  requests: Request[] = [];
  setAside: unknown[] = [];
  refuseSetAside = false;
  offline = false;

  private answer(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  private conflict(): Response {
    return this.answer(409, {
      code: 'imgsig_conflict',
      message: 'Changed meanwhile.',
      data: {
        status: 409,
        current: {
          ...this.row,
          changed_by: { id: 2, name: 'Luz', is_you: false },
          changed_at: '2026-01-01 10:00:00',
        },
      },
    });
  }

  fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const path = url.replace(/^.*\/v1/, '');
    const method = init.method ?? 'GET';
    const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
    this.requests.push({ method, path, body });
    if (this.offline) return this.answer(500, { code: 'down', message: 'Server down' });

    if (path === '/signatures/7/revisions' && method === 'POST') {
      if (this.refuseSetAside) return this.answer(429, { code: 'busy', message: 'Too many' });
      this.setAside.push(body.json_content);
      return this.answer(201, { kept: true });
    }
    if (/\/revisions\/\d+\/restore$/.test(path)) {
      this.row = { ...this.row, json_content: design('Old one'), revision: this.row.revision + 1 };
      return this.answer(200, this.row);
    }
    if (path === '/signatures/7/restore') {
      this.row.deleted_at = null;
      return this.answer(200, this.row);
    }
    if (method === 'GET') return this.answer(200, this.row);

    if (this.row.deleted_at) return this.conflict();
    const next = body.json_content as SignatureSchema;
    const changed = content(next) !== content(this.row.json_content);
    if (body.expected_revision !== this.row.revision && changed) return this.conflict();
    this.row = {
      ...this.row,
      name: (body.name as string | undefined) ?? this.row.name,
      status: (body.status as string | undefined) ?? this.row.status,
      json_content: changed ? clone(next) : this.row.json_content,
      revision: this.row.revision + (changed ? 1 : 0),
    };
    return this.answer(200, this.row);
  };

  patches(): Request[] {
    return this.requests.filter((r) => r.method === 'PATCH');
  }
}

/** One editor page: its own copy of every module, like a browser tab. */
async function openTab() {
  vi.resetModules();
  const [{ persistence }, { useSchemaStore }, { usePersistenceStore }, { useToastStore }] =
    await Promise.all([
      import('@/services/persistence'),
      import('@/stores/schemaStore'),
      import('@/stores/persistenceStore'),
      import('@/stores/toastStore'),
    ]);
  const { useLinkStore } = await import('@/stores/linkStore');
  const { loadSignature } = await import('@/services/loadSignature');
  await loadSignature();
  return {
    persistence,
    link: useLinkStore,
    state: () => usePersistenceStore.getState(),
    schema: () => useSchemaStore.getState().schema,
    text: () => (useSchemaStore.getState().schema.blocks[0] as TextBlock).content,
    toasts: () => useToastStore.getState().toasts.map((t) => t.message),
    type: (value: string) => {
      useSchemaStore.getState().updateBlock('a', { content: value } as Partial<Block>);
      usePersistenceStore.getState().markDirty();
    },
    rename: (name: string) => {
      usePersistenceStore.getState().setSignatureName(name);
      usePersistenceStore.getState().markDirty();
    },
    setVariable: (key: string, value: string) => {
      useSchemaStore.getState().setVariable(key, value);
      usePersistenceStore.getState().markDirty();
    },
  };
}

let server: Server;

const config = (): Record<string, unknown> =>
  (globalThis as unknown as { IMGSIG_EDITOR_CONFIG: Record<string, unknown> }).IMGSIG_EDITOR_CONFIG;
let savedConfig: Record<string, unknown>;

beforeEach(() => {
  savedConfig = { ...config() };
  config().signatureId = 7;
  server = new Server();
  vi.stubGlobal('fetch', vi.fn(server.fetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  (globalThis as unknown as { IMGSIG_EDITOR_CONFIG: unknown }).IMGSIG_EDITOR_CONFIG = savedConfig;
});

describe('saving from two places', () => {
  it('sends the revision it is based on and follows the answers', async () => {
    const tab = await openTab();
    tab.type('Two');
    await tab.persistence.saveNow();
    tab.type('Three');
    await tab.persistence.saveNow();
    expect(server.patches().map((r) => r.body.expected_revision)).toEqual([1, 2]);
    expect(tab.persistence.currentRevision()).toBe(3);
  });

  it('stops saving, keeps the work and says who changed it', async () => {
    const a = await openTab();
    const b = await openTab();
    a.type('From A');
    await a.persistence.saveNow();

    b.type('From B');
    expect(await b.persistence.saveNow({ silent: true })).toBe(0);
    expect(b.state().conflict).toMatchObject({
      revision: 2,
      changedBy: { name: 'Luz' },
      trashed: false,
    });
    expect(b.state().conflictOpen).toBe(true);
    expect(b.state().isDirty).toBe(true);
    expect(b.text()).toBe('From B');
    expect((server.row.json_content.blocks[0] as TextBlock).content).toBe('From A');

    // Autosave does nothing until the user chooses; Save reopens the dialog.
    const sent = server.patches().length;
    b.state().setConflictOpen(false);
    b.type('From B, still typing');
    await b.persistence.saveNow({ silent: true });
    expect(b.state().conflictOpen).toBe(false);
    await b.persistence.saveNow();
    expect(b.state().conflictOpen).toBe(true);
    expect(server.patches()).toHaveLength(sent);
  });

  it('“Keep my version” saves over the other one, with what was typed since', async () => {
    const a = await openTab();
    const b = await openTab();
    a.type('From A');
    await a.persistence.saveNow();
    b.type('From B');
    await b.persistence.saveNow();
    b.type('From B, later');

    expect(await b.persistence.keepMine()).toBeNull();
    expect(server.patches().at(-1)?.body).toMatchObject({ expected_revision: 2, overwrite: true });
    expect((server.row.json_content.blocks[0] as TextBlock).content).toBe('From B, later');
    expect(b.state()).toMatchObject({ conflict: null, conflictOpen: false, isDirty: false });
  });

  it('asks again when the signature changed while the user was choosing', async () => {
    const a = await openTab();
    const b = await openTab();
    a.type('From A');
    await a.persistence.saveNow();
    b.type('From B');
    await b.persistence.saveNow();
    a.type('From A again');
    await a.persistence.saveNow();

    expect(await b.persistence.keepMine()).toContain('changed again');
    expect(b.state().conflict?.revision).toBe(3);
    expect(await b.persistence.keepMine()).toBeNull();
    expect((server.row.json_content.blocks[0] as TextBlock).content).toBe('From B');
  });

  it('“Use the other version” keeps mine in the history and loads the other', async () => {
    const a = await openTab();
    const b = await openTab();
    a.type('From A');
    await a.persistence.saveNow();
    b.type('From B');
    await b.persistence.saveNow();

    expect(await b.persistence.takeTheirs()).toBeNull();
    expect((server.setAside[0] as SignatureSchema).blocks[0]).toMatchObject({ content: 'From B' });
    expect(b.text()).toBe('From A');
    expect(b.state()).toMatchObject({ conflict: null, isDirty: false });

    // And the next edit is based on it.
    b.type('Together');
    expect(await b.persistence.saveNow()).toBe(7);
    expect(server.row.revision).toBe(3);
  });

  it('changes nothing when mine could not be kept, unless the user drops it', async () => {
    const a = await openTab();
    const b = await openTab();
    a.type('From A');
    await a.persistence.saveNow();
    b.type('From B');
    await b.persistence.saveNow();
    server.refuseSetAside = true;

    expect(await b.persistence.takeTheirs()).toBe('Too many');
    expect(b.text()).toBe('From B');
    expect(b.state().conflict).not.toBeNull();

    expect(await b.persistence.takeTheirs({ discard: true })).toBeNull();
    expect(b.text()).toBe('From A');
  });

  it('two tabs that take turns converge without asking or looping', async () => {
    const a = await openTab();
    const b = await openTab();
    a.type('Same');
    b.type('Same');
    await a.persistence.saveNow();
    await b.persistence.saveNow();
    await a.persistence.saveNow();
    await b.persistence.saveNow();
    expect(server.row.revision).toBe(2);
    expect(a.state().conflict).toBeNull();
    expect(b.state().conflict).toBeNull();
    expect(b.toasts().filter((t) => t !== 'Saved.')).toEqual([]);
  });

  it('a rename in an outdated tab does not bring the old design back', async () => {
    const a = await openTab();
    const b = await openTab();
    a.type('From A');
    await a.persistence.saveNow();
    b.rename('New name');
    expect(await b.persistence.saveNow()).toBe(7);
    expect(server.row.name).toBe('New name');
    expect((server.row.json_content.blocks[0] as TextBlock).content).toBe('From A');
    expect(b.text()).toBe('From A');
  });

  it('a design saved from an outdated tab does not undo a rename', async () => {
    const a = await openTab();
    const b = await openTab();
    a.rename('New name');
    await a.persistence.saveNow();
    b.type('From B');
    await b.persistence.saveNow();
    expect(server.row.name).toBe('New name');
    expect(b.state().signatureName).toBe('New name');
    expect(b.state().isDirty).toBe(false);
  });

  it('saves what was typed while another save was on its way', async () => {
    const tab = await openTab();
    tab.type('Two');
    const first = tab.persistence.saveNow({ silent: true });
    tab.type('Two and more');
    const second = tab.persistence.saveNow();
    await Promise.all([first, second]);
    expect((server.row.json_content.blocks[0] as TextBlock).content).toBe('Two and more');
    expect(tab.state().isDirty).toBe(false);
  });
});

describe('a signature that follows a template', () => {
  beforeEach(() => {
    server.row = { ...server.row, link_mode: 'linked', template_id: 4 };
    config().signatureLink = {
      mode: 'linked',
      templateId: 4,
      employeeMode: 'free',
      templateName: 'Corporate',
    };
  });

  const refreshDesign = (): void => {
    server.row = {
      ...server.row,
      revision: server.row.revision + 1,
      json_content: {
        ...server.row.json_content,
        settings: { employee_mode: 'locked_design' },
        blocks: [text('new', 'Rebrand'), ...server.row.json_content.blocks],
      },
    };
  };

  it('takes a template update in without asking, keeping what the user typed', async () => {
    const tab = await openTab();
    refreshDesign();
    tab.setVariable('name', 'Eva');
    expect(await tab.persistence.saveNow({ silent: true })).toBe(7);
    expect(tab.state().conflict).toBeNull();
    expect(server.row.json_content.blocks.map((b) => b.id)).toEqual(['new', 'a']);
    expect(server.row.json_content.variables).toEqual({ name: 'Eva' });
    expect(tab.schema().variables).toEqual({ name: 'Eva' });
    expect(tab.link.getState()).toMatchObject({
      employeeMode: 'locked_design',
      templateName: 'Corporate',
    });
  });

  it('asks when somebody detached it meanwhile and both changed it', async () => {
    const tab = await openTab();
    refreshDesign();
    server.row = { ...server.row, link_mode: 'detached' };
    tab.setVariable('name', 'Eva');
    await tab.persistence.saveNow();
    expect(tab.state().conflict?.linkMode).toBe('detached');
  });
});

describe('coming back to the window', () => {
  it('shows a newer version when there is nothing unsaved here', async () => {
    const a = await openTab();
    const b = await openTab();
    a.type('From A');
    await a.persistence.saveNow();
    await b.persistence.refresh();
    expect(b.text()).toBe('From A');
    b.type('Then B');
    await b.persistence.saveNow();
    expect(server.patches().every((r) => r.body.overwrite === undefined)).toBe(true);
    expect(b.state().conflict).toBeNull();
    expect(server.row.revision).toBe(3);
  });

  it('never touches unsaved work', async () => {
    const tab = await openTab();
    server.row = { ...server.row, revision: 5, json_content: design('Theirs') };
    tab.type('Mine');
    const before = server.requests.length;
    await tab.persistence.refresh();
    expect(server.requests).toHaveLength(before);
    expect(tab.text()).toBe('Mine');
  });
});

describe('a signature moved to the trash while it was open', () => {
  it('can be taken out again with the changes made here', async () => {
    const tab = await openTab();
    server.row.deleted_at = '2026-01-01 10:00:00';
    tab.type('Mine');
    await tab.persistence.saveNow();
    expect(tab.state().conflict).toMatchObject({
      trashed: true,
      changedAt: '2026-01-01 10:00:00',
    });
    expect(await tab.persistence.keepMine()).toBeNull();
    expect(server.row.deleted_at).toBeNull();
    expect((server.row.json_content.blocks[0] as TextBlock).content).toBe('Mine');
  });
});

describe('restoring a version', () => {
  it('stores pending changes first, then shows the restored version', async () => {
    const tab = await openTab();
    tab.type('Unsaved');
    expect(await tab.persistence.restoreVersion(3)).toBeNull();
    expect(server.requests.slice(1).map((r) => `${r.method} ${r.path}`)).toEqual([
      'PATCH /signatures/7',
      'POST /signatures/7/revisions/3/restore',
      'PATCH /signatures/7',
    ]);
    expect(tab.text()).toBe('Old one');
    expect(tab.state().isDirty).toBe(false);
  });

  it('restores nothing when pending changes can’t be stored', async () => {
    const tab = await openTab();
    tab.type('Unsaved');
    server.offline = true;
    expect(await tab.persistence.restoreVersion(3)).toContain('nothing was restored');
    expect(tab.text()).toBe('Unsaved');
    expect(tab.state().isDirty).toBe(true);
  });
});

describe('a signature that can’t be loaded', () => {
  it('is never replaced by the empty canvas', async () => {
    server.offline = true;
    const tab = await openTab();
    expect(tab.state()).toMatchObject({ isLoaded: false, loadError: 'Server down' });
    server.offline = false;
    expect(await tab.persistence.saveNow()).toBe(0);
    expect(server.patches()).toEqual([]);
  });
});
