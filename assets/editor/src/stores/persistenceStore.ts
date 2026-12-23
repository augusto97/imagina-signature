import { getConfig } from '@/bridge/apiClient';
import { create } from 'zustand';
import type { SignatureSchema } from '@/core/schema/signature';
import { __ } from '@/i18n/helpers';

export type SignatureStatus = 'draft' | 'ready' | 'archived';

/**
 * Somebody (or another tab of the same person) saved a newer version of
 * the signature, and combining it with the changes made here would lose
 * something: the user has to choose (1.4.0).
 */
export interface SaveConflict {
  /** Revision of the other version. */
  revision: number;
  name: string;
  status: SignatureStatus;
  /** The other version. */
  schema: SignatureSchema;
  linkMode?: 'linked' | 'detached';
  templateId: number | null;
  /** Who saved it; null when unknown. */
  changedBy: { id: number; name: string; is_you: boolean } | null;
  /** UTC, `Y-m-d H:i:s`. */
  changedAt: string | null;
  /** The signature was moved to the trash meanwhile. */
  trashed: boolean;
}

/**
 * Tracks signature-row metadata (id, name, status) + the explicit
 * Save state surfaced in the topbar.
 *
 * The id, name, and status live alongside the schema but aren't part
 * of `json_content` — they're columns on the signature row. The
 * editor needs Topbar inputs for the user-facing ones (name +
 * status), so we track them here.
 *
 * 1.0.26 deleted the autosave engine. State transitions now match
 * the manual-save model:
 *
 *   markLoaded()  — bootstrap complete (gate against premature dirty).
 *   markDirty()   — user changed something; Save button lights up.
 *   markSaving()  — POST/PATCH in flight.
 *   markSaved()   — server confirmed the row hash; clear dirty + stamp lastSavedAt.
 *                   `true` = the user kept editing while it was being saved.
 *   setError(msg) — server reported a failure; clear isSaving + store msg.
 *
 * 1.4.0: `conflict` holds a newer version the user has to choose about.
 * Nothing is saved while it is set; `conflictOpen` is whether its dialog
 * is showing (it can be closed to look at the canvas first).
 */
interface PersistenceState {
  /**
   * Whether the editor has finished bootstrapping (either no signature
   * to load, or fetched + setSchema'd successfully). The dirty-tracker
   * gates on this so loading doesn't flip `isDirty` immediately.
   */
  isLoaded: boolean;
  isDirty: boolean;
  isSaving: boolean;
  lastSavedAt: string | null;
  lastError: string | null;
  /** Why the signature could not be opened; nothing is saved until it is. */
  loadError: string | null;
  conflict: SaveConflict | null;
  conflictOpen: boolean;

  /**
   * Display name of the signature. Defaults to "Untitled" for new
   * rows; populated from the loaded row by `useLoadSignature`.
   * Editing this field via the Topbar input calls `markDirty()` to
   * flag unsaved changes — no network round-trip happens until the
   * user explicitly clicks Save / hits Cmd-S.
   */
  signatureName: string;
  /** Only `ready` signatures are sent to Gmail, Outlook and install links. */
  signatureStatus: SignatureStatus;

  markLoaded: () => void;
  markDirty: () => void;
  markSaving: () => void;
  markSaved: (stillDirty?: boolean) => void;
  setError: (message: string | null) => void;
  setLoadError: (message: string | null) => void;
  setConflict: (conflict: SaveConflict | null) => void;
  setConflictOpen: (open: boolean) => void;

  setSignatureName: (name: string) => void;
  setSignatureStatus: (status: SignatureStatus) => void;
  /**
   * A brand-new signature started from a template (or the welcome
   * wizard) is usable from its first save; a blank one starts as a
   * draft. No-op once the signature exists (1.4.0).
   */
  markNewSignatureReady: () => void;
  /** Bulk set used by `useLoadSignature` after fetching the row. */
  hydrateRowMeta: (meta: { name: string; status: SignatureStatus }) => void;
}

export const usePersistenceStore = create<PersistenceState>((set) => ({
  isLoaded: false,
  isDirty: false,
  isSaving: false,
  lastSavedAt: null,
  lastError: null,
  loadError: null,
  conflict: null,
  conflictOpen: false,
  // Translated: the bootstrap config (with `translations`) is in place before the bundle runs.
  signatureName: __('Untitled'),
  signatureStatus: 'draft',

  markLoaded: () => set({ isLoaded: true, loadError: null }),
  markDirty: () => set({ isDirty: true, lastError: null }),
  markSaving: () => set({ isSaving: true }),
  markSaved: (stillDirty = false) =>
    set({
      isDirty: stillDirty,
      isSaving: false,
      lastSavedAt: new Date().toISOString(),
      lastError: null,
    }),
  setError: (message) => set({ lastError: message, isSaving: false }),
  setLoadError: (loadError) => set({ loadError }),
  setConflict: (conflict) =>
    set({ conflict, conflictOpen: conflict !== null, isSaving: false }),
  setConflictOpen: (conflictOpen) => set({ conflictOpen }),

  setSignatureName: (signatureName) => set({ signatureName }),
  setSignatureStatus: (signatureStatus) => set({ signatureStatus }),
  markNewSignatureReady: () =>
    set((state) =>
      state.lastSavedAt === null && getConfig().signatureId <= 0 ? { signatureStatus: 'ready' } : {},
    ),
  hydrateRowMeta: ({ name, status }) =>
    set({ signatureName: name, signatureStatus: status }),
}));
