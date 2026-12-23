/**
 * Persistence engine.
 *
 * One save = one round trip:
 *   1. POST /signatures (new) or PATCH /signatures/:id (existing).
 *   2. The backend sanitises, writes, re-reads and hash-verifies the
 *      row, then returns the canonical stored state.
 *   3. If the server removed something (it reports
 *      `sanitization_notes`), the editor adopts the server's copy so
 *      what the user sees is what is stored, and says what changed.
 *
 * Every PATCH says which version it was based on (`expected_revision`,
 * 1.4.0). When the server has a newer one it answers 409 and nothing is
 * written: the two are combined when that loses nothing
 * (`services/reconcile.ts`), otherwise saving stops — with the user's
 * work still on the canvas — until they choose in the conflict dialog.
 *
 * Autosave is a debounced call to the same path. It is silent on
 * success (the Save button shows "Saved · HH:MM"); only manual saves
 * toast. A 429 from the rate limiter pauses autosave until the
 * server's Retry-After window passes instead of reporting a failure.
 */

import { apiCall, ApiError, getConfig } from '@/bridge/apiClient';
import { useSchemaStore } from '@/stores/schemaStore';
import { useSelectionStore } from '@/stores/selectionStore';
import { useLinkStore } from '@/stores/linkStore';
import {
  usePersistenceStore,
  type SaveConflict,
  type SignatureStatus,
} from '@/stores/persistenceStore';
import { useToastStore } from '@/stores/toastStore';
import { createEmptySchema, type SignatureSchema } from '@/core/schema/signature';
import { findBlock } from '@/core/schema/tree';
import { compileSignature } from '@/core/compiler/compile';
import { mergeVersions, readSchema, sameContent } from '@/services/reconcile';
import { __ } from '@/i18n/helpers';

export { sameJson } from '@/utils/sameJson';

/** Delay between the last edit and the autosave. */
const AUTOSAVE_DEBOUNCE_MS = 1500;

/** Fallback pause when a 429 carries no usable retry_after. */
const DEFAULT_RETRY_AFTER_S = 60;

/** Combining with a newer version this many times in one save means the row won't sit still: ask. */
const MAX_MERGES = 3;

/** Looking for a newer version when the window gets the focus: at most this often. */
const REFRESH_EVERY_MS = 10_000;

interface SaveOptions {
  /** Autosave: no success toast, 429 schedules a retry instead of erroring. */
  silent?: boolean;
}

interface SanitizationNote {
  path: string;
  message: string;
}

/** The signature row every endpoint that reads or saves one answers with. */
export interface SignatureRow {
  id: number;
  json_content?: unknown;
  name?: string;
  status?: SignatureStatus;
  revision?: number;
  link_mode?: 'linked' | 'detached';
  template_id?: number | null;
  deleted_at?: string | null;
  sanitization_notes?: SanitizationNote[];
}

/**
 * A schema without the record of the user's own texts: the server keeps
 * it for signatures that follow a template, it isn't content.
 */
function withoutOverrides(schema: SignatureSchema): SignatureSchema {
  const { overrides: _overrides, ...rest } = schema;
  return rest;
}

/** `data.current` of a 409 `imgsig_conflict`. */
interface ConflictRow extends SignatureRow {
  changed_by?: SaveConflict['changedBy'];
  changed_at?: string | null;
}

/** What one save sent, and the row it became. */
interface Sent {
  row: SignatureRow;
  schema: SignatureSchema;
  name: string;
  status: SignatureStatus;
}

/** The newer row a refused save came back with; null for any other error. */
export function conflictingRow(error: unknown): ConflictRow | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const current = (error.data as { current?: unknown } | null | undefined)?.current;
  return current !== null && typeof current === 'object' ? (current as ConflictRow) : null;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Fragment + plain text for the server copy, or null if compiling threw. */
export function compileForServer(schema: SignatureSchema): { html: string; text: string } | null {
  try {
    const result = compileSignature(schema);
    return { html: result.fragment, text: result.text };
  } catch {
    return null;
  }
}

/** The name as it is stored. */
function currentName(): string {
  return usePersistenceStore.getState().signatureName.trim() || __('Untitled');
}

/** Follow the row's link state: the template it follows may have been changed or detached elsewhere. */
function syncLink(row: SignatureRow, schema: SignatureSchema): void {
  if (row.link_mode === undefined) return;
  const link = useLinkStore.getState();
  const templateId = typeof row.template_id === 'number' ? row.template_id : null;
  const mode = row.link_mode === 'linked' && templateId !== null ? 'linked' : 'detached';
  const sameTemplate = templateId === link.templateId;
  link.setLink({
    mode,
    templateId,
    // A linked signature carries its template's settings.
    employeeMode:
      (mode === 'linked' ? schema.settings?.employee_mode : undefined) ??
      (sameTemplate ? link.employeeMode : 'free'),
    templateName: sameTemplate ? link.templateName : '',
  });
}

class Persistence {
  private signatureId = 0;
  private initialized = false;
  /** Shared by concurrent saveNow() calls so they never double-POST. */
  private inFlight: Promise<number> | null = null;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Epoch ms until which autosave is paused after a 429. */
  private pausedUntil = 0;

  // What this page and the server last agreed on. Revision 0 = the
  // server hasn't told (or there is no row yet).
  private revision = 0;
  private base: SignatureSchema | null = null;
  private savedName: string | null = null;
  private savedStatus: SignatureStatus | null = null;

  private lastRefresh = 0;

  /** Id of the row being edited (0 until the first save of a new signature). */
  currentId(): number {
    this.initialize();
    return this.signatureId;
  }

  /** Revision of the version the canvas is based on. */
  currentRevision(): number {
    return this.revision;
  }

  /** Bind to the bootstrap config. Idempotent. */
  initialize(): void {
    if (this.initialized) return;
    this.signatureId = getConfig().signatureId;
    this.initialized = true;
  }

  /**
   * Drop the in-memory signature id so the next save POSTs a fresh
   * row. Called from `useLoadSignature` when `?id=N` 404s.
   */
  resetToNew(): void {
    this.signatureId = 0;
    this.initialized = true;
    this.confirm({ id: 0, revision: 0 }, null);
    this.savedName = null;
    this.savedStatus = null;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('id');
      window.history.replaceState(null, '', url.toString());
    } catch {
      // history API unavailable — non-fatal.
    }
  }

  /**
   * Shows `row` — just loaded, restored or detached — as the current
   * version, replacing the canvas. False when it has no readable
   * content (the canvas stays as it is).
   */
  open(row: SignatureRow): boolean {
    const schema = readSchema(row.json_content);
    if (schema) this.show(row, schema);
    this.confirm(row, schema);
    usePersistenceStore.getState().hydrateRowMeta({
      name: row.name || __('Untitled'),
      status: row.status ?? 'draft',
    });
    return schema !== null;
  }

  private show(row: SignatureRow, schema: SignatureSchema): void {
    useSchemaStore.getState().setSchema(schema);
    const selection = useSelectionStore.getState();
    if (selection.selectedBlockId && !findBlock(schema.blocks, selection.selectedBlockId)) {
      selection.clearSelection();
    }
    // On the first load the bootstrap config already knows the link state.
    if (this.revision > 0) syncLink(row, schema);
  }

  /** Remember `row` as the version the server has; `schema` is its content. */
  private confirm(row: SignatureRow, schema: SignatureSchema | null): void {
    this.revision = typeof row.revision === 'number' ? row.revision : this.revision;
    this.base = schema;
    this.savedName = row.name ?? this.savedName;
    this.savedStatus = row.status ?? this.savedStatus;
  }

  /** Debounced autosave; each call restarts the timer. */
  scheduleSave(): void {
    this.cancelScheduledSave();
    if (usePersistenceStore.getState().conflict) return;
    const wait = Math.max(AUTOSAVE_DEBOUNCE_MS, this.pausedUntil - Date.now());
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      void this.saveNow({ silent: true });
    }, wait);
  }

  /** Cancel any pending autosave. */
  cancelScheduledSave(): void {
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
  }

  /** True iff a save is currently in flight or queued. */
  hasPending(): boolean {
    return this.inFlight !== null || this.autosaveTimer !== null;
  }

  /**
   * Save now. Called by the Save button, Cmd/Ctrl+S (loud) and the
   * autosave timer (silent). Returns the signature id on success, 0
   * when nothing was stored.
   */
  async saveNow(options: SaveOptions = {}): Promise<number> {
    this.cancelScheduledSave();
    if (this.inFlight) {
      const id = await this.inFlight;
      // What changed while that request was on its way still has to go.
      const missed = id > 0 && usePersistenceStore.getState().isDirty;
      return missed ? this.saveNow(options) : id;
    }

    this.inFlight = this.runSave(options);
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  /**
   * Stores whatever isn't stored yet, before something replaces the
   * canvas or the page goes away. False when it could not; a conflict
   * is on screen by then.
   */
  async flush(): Promise<boolean> {
    const store = usePersistenceStore.getState;
    while (!store().conflict && (this.hasPending() || store().isDirty)) {
      if ((await this.saveNow({ silent: true })) === 0) break;
    }
    if (store().conflict) {
      store().setConflictOpen(true);
      return false;
    }
    return !store().isDirty;
  }

  private async runSave(options: SaveOptions): Promise<number> {
    const silent = options.silent === true;
    const persistence = usePersistenceStore.getState();
    const showToast = useToastStore.getState().show;

    // Saving is stopped until the user chooses a version, or until the
    // signature could be opened at all.
    if (persistence.conflict) {
      if (!silent) persistence.setConflictOpen(true);
      return 0;
    }
    if (persistence.loadError !== null) return 0;

    // Never create an empty row: the listing would show a phantom
    // signature. PATCHing an existing one to empty is allowed.
    if (this.signatureId === 0 && useSchemaStore.getState().schema.blocks.length === 0) {
      if (!silent) {
        showToast(
          __('Add at least one block before saving — empty signatures are not stored.'),
          'info',
        );
      }
      return 0;
    }

    persistence.markSaving();

    try {
      const sent = await this.sendOrMerge();
      if (sent === null) return 0;
      this.finish(sent);
      if (!silent) showToast(__('Saved.'), 'success');
      return this.signatureId;
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        return this.handleRateLimit(e, silent, showToast);
      }
      const message =
        e instanceof ApiError ? `${e.message} [${e.code}, ${e.status}]` : errorMessage(e);
      persistence.setError(message);
      showToast(__('Save failed: %s', message), 'error');
      return 0;
    }
  }

  /** Sends the canvas, combining it with newer versions on the way. Null when the user has to choose. */
  private async sendOrMerge(): Promise<Sent | null> {
    for (let merges = 0; ; merges++) {
      try {
        return await this.send();
      } catch (e) {
        const row = conflictingRow(e);
        if (!row) throw e;
        if (merges >= MAX_MERGES || !this.mergeWith(row)) {
          this.askUser(row);
          return null;
        }
      }
    }
  }

  private async send(options: { expected?: number; overwrite?: boolean } = {}): Promise<Sent> {
    const schema = useSchemaStore.getState().schema;
    const name = currentName();
    const status = usePersistenceStore.getState().signatureStatus;
    const isNew = this.signatureId === 0;
    const expected = options.expected ?? this.revision;

    // The server keeps the compiled signature so it can deploy it on its
    // own (Gmail, Outlook add-in, install links). A compile failure must
    // never block saving the design itself.
    const compiled = compileForServer(schema);
    // 1.3.0: the fingerprint of the inputs this page compiled with — when
    // the owner's details or the company settings changed since the page
    // loaded, the server stores this HTML as outdated instead of fresh.
    const inputsHash = getConfig().inputsHash;
    const body = {
      // Only what the user changed: this page may not know about a rename.
      ...(isNew || name !== this.savedName ? { name } : {}),
      ...(isNew || status !== this.savedStatus ? { status } : {}),
      json_content: schema,
      ...(!isNew && expected > 0 ? { expected_revision: expected } : {}),
      ...(options.overwrite ? { overwrite: true } : {}),
      ...(compiled
        ? {
            html: compiled.html,
            text: compiled.text,
            ...(typeof inputsHash === 'string' && inputsHash !== ''
              ? { inputs_hash: inputsHash }
              : {}),
          }
        : {}),
    };

    if (!isNew) {
      const row = await apiCall<SignatureRow>(`/signatures/${this.signatureId}`, {
        method: 'PATCH',
        body,
      });
      return { row, schema, name, status };
    }

    const row = await apiCall<SignatureRow>('/signatures', { method: 'POST', body });
    if (typeof row?.id !== 'number' || row.id <= 0) {
      throw new Error(__('The server returned no signature id.'));
    }
    this.signatureId = row.id;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('id', String(row.id));
      window.history.replaceState(null, '', url.toString());
    } catch {
      // history API unavailable — non-fatal.
    }
    return { row, schema, name, status };
  }

  /** Bookkeeping after the server stored `sent`. */
  private finish(sent: Sent): void {
    const store = usePersistenceStore.getState();
    this.pausedUntil = 0;

    const stored = readSchema(sent.row.json_content);
    const adjusted =
      stored !== null && !sameContent(withoutOverrides(sent.schema), withoutOverrides(stored));
    const becameOwnCopy = this.followLink(sent.row);
    const adopted =
      stored !== null && (adjusted || becameOwnCopy) && this.adopt(sent, stored, becameOwnCopy);
    this.savedName = sent.name;
    this.savedStatus = sent.status;
    this.followRowMeta(sent.row);
    this.confirm(
      { ...sent.row, name: sent.row.name ?? sent.name, status: sent.row.status ?? sent.status },
      adjusted || becameOwnCopy ? stored : sent.schema,
    );

    const editedMeanwhile = !adopted && useSchemaStore.getState().schema !== sent.schema;
    const { signatureStatus } = usePersistenceStore.getState();
    store.markSaved(
      editedMeanwhile || currentName() !== this.savedName || signatureStatus !== this.savedStatus,
    );
  }

  /** Renamed (or marked ready…) somewhere else: show that, unless the user is changing it here. */
  private followRowMeta(row: SignatureRow): void {
    const store = usePersistenceStore.getState();
    if (row.name && row.name !== this.savedName && currentName() === this.savedName) {
      store.setSignatureName(row.name);
    }
    if (row.status && store.signatureStatus === this.savedStatus) {
      store.setSignatureStatus(row.status);
    }
  }

  /**
   * The owner redesigned a signature that followed a template: the server
   * made it their own copy, so updates of the template can't undo it.
   */
  private followLink(row: SignatureRow): boolean {
    const link = useLinkStore.getState();
    if (row.link_mode !== 'detached' || link.mode !== 'linked') return false;
    link.setLink({ mode: 'detached' });
    return true;
  }

  /**
   * The server stored something else than what we sent. When it removed
   * content for safety, adopt its copy (keeping undo history) and tell
   * the user what changed instead of a vague "differs" note.
   */
  private adopt(sent: Sent, stored: SignatureSchema, becameOwnCopy: boolean): boolean {
    const showToast = useToastStore.getState().show;
    const notes = Array.isArray(sent.row.sanitization_notes) ? sent.row.sanitization_notes : [];

    // Only adopt when the user hasn't edited further while the request
    // was in flight; otherwise the next save carries their newer edits.
    const adopt = useSchemaStore.getState().schema === sent.schema;
    if (adopt) useSchemaStore.getState().replaceSchemaForHistory(stored);

    if (notes.length > 0) {
      showToast(
        __('Some content was removed for security: %s', notes.map((n) => n.message).join('; ')),
        'info',
      );
    } else if (becameOwnCopy) {
      showToast(
        __(
          'You changed the design, so this signature is now your own copy. Future changes to the company template will not affect it.',
        ),
        'info',
      );
    } else {
      showToast(
        __('Saved, but the server adjusted some content. The editor now shows the stored version.'),
        'info',
      );
    }
    return adopt;
  }

  /**
   * Continues on top of the newer version `row` when that loses nothing
   * the user did. False when only the user can decide.
   */
  private mergeWith(row: ConflictRow): boolean {
    const theirs = readSchema(row.json_content);
    if (theirs === null || row.deleted_at) return false;

    const link = useLinkStore.getState();
    const linked =
      row.link_mode === 'linked' && link.mode === 'linked' && row.template_id === link.templateId;
    const merged = mergeVersions(this.base, useSchemaStore.getState().schema, theirs, linked);
    if (merged === null) return false;

    this.followRowMeta(row);
    this.confirm(row, theirs);
    if (merged.addsTheirs) {
      this.show(row, merged.schema);
      useToastStore
        .getState()
        .show(
          merged.addsMine
            ? __('This signature was updated meanwhile. Your changes are still here.')
            : newerVersionMessage(),
          'info',
        );
    }
    return true;
  }

  /** Stop saving and let the user choose between the canvas and `row`. */
  private askUser(row: ConflictRow): void {
    this.cancelScheduledSave();
    usePersistenceStore.getState().setConflict({
      revision: row.revision ?? 0,
      name: row.name || __('Untitled'),
      status: row.status ?? 'draft',
      schema: readSchema(row.json_content) ?? createEmptySchema(),
      linkMode: row.link_mode,
      templateId: row.template_id ?? null,
      changedBy: row.changed_by ?? null,
      changedAt: row.deleted_at ?? row.changed_at ?? null,
      trashed: Boolean(row.deleted_at),
    });
  }

  /**
   * Conflict: the canvas replaces the other version, which stays in the
   * version history. Resolves to null when done, or to what went wrong.
   */
  async keepMine(): Promise<string | null> {
    const store = usePersistenceStore.getState();
    const conflict = store.conflict;
    if (!conflict) return null;

    let revision = conflict.revision;
    try {
      if (conflict.trashed) {
        const row = await apiCall<SignatureRow>(`/signatures/${this.signatureId}/restore`, {
          method: 'POST',
        });
        revision = row.revision ?? revision;
        store.setConflict({ ...conflict, revision, trashed: false });
      }
      const sent = await this.send({ expected: revision, overwrite: true });
      store.setConflict(null);
      this.finish(sent);
      if (usePersistenceStore.getState().isDirty) this.scheduleSave();
      return null;
    } catch (e) {
      const row = conflictingRow(e);
      if (!row) return errorMessage(e);
      this.askUser(row);
      return __('It was changed again just now. Look at the new version before you choose.');
    }
  }

  /**
   * Conflict: the other version replaces the canvas, once the canvas is
   * in the version history. When it can't be put there, nothing happens
   * and the reason is returned; `discard` goes ahead without it.
   */
  async takeTheirs(options: { discard?: boolean } = {}): Promise<string | null> {
    const store = usePersistenceStore.getState();
    const conflict = store.conflict;
    if (!conflict) return null;

    if (!options.discard) {
      try {
        await apiCall(`/signatures/${this.signatureId}/revisions`, {
          method: 'POST',
          body: { name: currentName(), json_content: useSchemaStore.getState().schema },
        });
      } catch (e) {
        return errorMessage(e);
      }
    }
    store.setConflict(null);
    this.open({
      id: this.signatureId,
      json_content: conflict.schema,
      name: conflict.name,
      status: conflict.status,
      revision: conflict.revision,
      link_mode: conflict.linkMode,
      template_id: conflict.templateId,
    });
    store.markSaved();
    return null;
  }

  /**
   * Puts an earlier version back. What is on the canvas is saved first,
   * so it stays in the version history. Resolves to null when done, or
   * to what went wrong (nothing is restored then).
   */
  async restoreVersion(versionId: number): Promise<string | null> {
    if (!(await this.flush())) {
      return __('Your latest changes could not be saved, so nothing was restored. Try again.');
    }
    try {
      const row = await apiCall<SignatureRow>(
        `/signatures/${this.signatureId}/revisions/${versionId}/restore`,
        { method: 'POST' },
      );
      this.open(row);
      usePersistenceStore.getState().markSaved();
    } catch (e) {
      return errorMessage(e);
    }
    // The server needs the HTML of the version it just put back.
    await this.saveNow({ silent: true });
    return null;
  }

  /** Conflict with a deleted signature: leave it in the trash and forget the canvas. */
  abandon(): void {
    this.cancelScheduledSave();
    usePersistenceStore.getState().setConflict(null);
    usePersistenceStore.getState().markSaved();
  }

  /**
   * The user came back to this window: when the signature was changed
   * somewhere else and there is nothing unsaved here, show the newer
   * version right away instead of a conflict after their next edit.
   */
  async refresh(): Promise<void> {
    const idle = (): boolean => {
      const { isLoaded, isDirty, conflict } = usePersistenceStore.getState();
      return this.signatureId > 0 && isLoaded && !isDirty && !conflict && !this.hasPending();
    };
    if (!idle() || Date.now() - this.lastRefresh < REFRESH_EVERY_MS) return;
    this.lastRefresh = Date.now();

    const shown = useSchemaStore.getState().schema;
    let row: SignatureRow;
    try {
      row = await apiCall<SignatureRow>(`/signatures/${this.signatureId}`);
    } catch {
      return; // The next save reports whatever is wrong.
    }
    if (!idle() || useSchemaStore.getState().schema !== shown) return;
    const theirs = readSchema(row.json_content);
    if (theirs === null || (row.revision ?? 0) < this.revision) return;

    if (sameContent(shown, theirs)) {
      this.followRowMeta(row);
      this.confirm(row, theirs);
    } else {
      this.open(row);
      useToastStore.getState().show(newerVersionMessage(), 'info');
    }
  }

  private handleRateLimit(
    e: ApiError,
    silent: boolean,
    showToast: (message: string, kind: 'success' | 'error' | 'info') => void,
  ): number {
    const data = (e.data ?? {}) as { retry_after?: unknown };
    const retryAfter = Number(data.retry_after);
    const seconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : DEFAULT_RETRY_AFTER_S;
    this.pausedUntil = Date.now() + seconds * 1000;

    // Keep the document dirty and try again once the window passes.
    usePersistenceStore.getState().markDirty();
    this.scheduleSave();

    showToast(
      silent
        ? __('Autosave paused for %s seconds (too many saves). Your changes are kept.', String(Math.ceil(seconds)))
        : __('Too many saves in a short time. Retrying in %s seconds.', String(Math.ceil(seconds))),
      'info',
    );
    return 0;
  }
}

function newerVersionMessage(): string {
  return __('This signature was updated meanwhile. You are now seeing the latest version.');
}

export const persistence = new Persistence();

/** Leaves the editor for the listing once everything is stored; stays when the user has to choose first. */
export async function leaveEditor(): Promise<void> {
  await persistence.flush();
  // Anything else that couldn't be stored: the browser asks before leaving (useAutosave).
  if (!usePersistenceStore.getState().conflict) window.location.href = getConfig().signaturesUrl;
}
