import { useState, type FC } from 'react';
import {
  Undo2,
  Redo2,
  History,
  LayoutTemplate,
  Share2,
  Eye,
  ArrowLeft,
  FileSignature,
  Bookmark,
  Save,
  AlertTriangle,
  Loader2,
  Check,
  UserRound,
} from 'lucide-react';
import { useEditorStore } from '@/stores/editorStore';
import { useHistoryStore } from '@/stores/historyStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { useEditPolicy } from '@/stores/linkStore';
import { getConfig } from '@/bridge/apiClient';
import { onBehalfOf } from '@/services/onBehalf';
import { leaveEditor, persistence } from '@/services/persistence';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';
import { CanvasDataToggle } from './CanvasDataToggle';
import { DeviceSwitcher } from './DeviceSwitcher';

/**
 * Compile-time version baked into the bundle by Vite (`define`
 * config reads `IMGSIG_VERSION` from the PHP main file). The runtime
 * `IMGSIG_EDITOR_CONFIG.pluginVersion` is the version PHP just
 * served with this request — they should match. When they don't,
 * the user's browser is serving a cached bundle from a previous
 * release, which is the #1 reason "your fixes aren't landing".
 */
const BUNDLE_VERSION = __BUNDLE_VERSION__;

/**
 * Editor topbar — three regions:
 *
 *  - Left:  back-to-dashboard link + plugin label (anchors the user).
 *  - Center: device switcher + undo / redo / version history (canvas-affecting controls).
 *  - Right: save indicator + Preview + Export.
 */
export const Topbar: FC<{ className?: string }> = ({ className }) => {
  const { isSaving, isDirty, lastSavedAt, lastError, conflict } = usePersistenceStore();
  const openModal = useEditorStore((s) => s.openModal);
  const canUndo = useHistoryStore((s) => s.canUndo());
  const canRedo = useHistoryStore((s) => s.canRedo());
  const undo = useHistoryStore((s) => s.undo);
  const redo = useHistoryStore((s) => s.redo);
  const schema = useSchemaStore((s) => s.schema);
  // Undo / redo MUST go through `replaceSchemaForHistory`, not
  // `setSchema`, otherwise calling setSchema clears the history stack
  // and undo collapses to single-step (one Undo wipes the redo stack).
  const replaceSchemaForHistory = useSchemaStore((s) => s.replaceSchemaForHistory);
  const [manualSaving, setManualSaving] = useState(false);
  // A signature that follows a company template can't swap its design (1.3.0).
  const policy = useEditPolicy();
  const designLocked = policy.enforced;
  const fieldsOnly = policy.fieldsOnly;
  // Re-read whenever a save finishes: a new signature gets its row then.
  const hasRow = persistence.currentId() > 0;

  const onManualSave = async (): Promise<void> => {
    if (manualSaving) return;
    setManualSaving(true);
    try {
      // The engine says how it went ("Saved.", what failed, or the
      // conflict dialog).
      await persistence.saveNow();
    } finally {
      setManualSaving(false);
    }
  };

  const onHistory = async (): Promise<void> => {
    // Pending changes first, so they are in the list too. When they
    // can't be stored the history still opens — unless there is a
    // conflict to settle, whose dialog is showing by now.
    await persistence.flush();
    if (!usePersistenceStore.getState().conflict) openModal('history');
  };

  const onUndo = () => {
    const previous = undo(schema);
    if (previous) replaceSchemaForHistory(previous);
  };
  const onRedo = () => {
    const next = redo(schema);
    if (next) replaceSchemaForHistory(next);
  };

  return (
    <header
      className={cn(
        'flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-default)] bg-[var(--bg-panel)] px-5',
        className,
      )}
    >
      {/* Left: navigation back + brand */}
      <div className="flex min-w-0 items-center gap-3">
        <a
          href={getConfig().signaturesUrl}
          onClick={(e) => {
            // Store any pending change BEFORE the browser navigates and
            // aborts the request.
            e.preventDefault();
            void leaveEditor();
          }}
          aria-label={onBehalfOf() ? __('Back to Team') : __('Back to signatures')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          title={onBehalfOf() ? __('Back to Team') : __('Back to signatures')}
        >
          <ArrowLeft size={16} />
        </a>
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-white"
          >
            <FileSignature size={14} />
          </span>
          <SignatureNameInput />
          {!designLocked && <SignatureStatusSelect />}
          <VersionPill />
        </div>
      </div>

      {/* Center: device switcher + data/fields toggle + history controls */}
      <div className="flex items-center gap-3">
        <DeviceSwitcher />
        {/* Fields-only employees fill a form beside a preview: the
            canvas-only controls and the duplicate "Your details" go. */}
        {!fieldsOnly && <CanvasDataToggle />}
        <div className="inline-flex items-center gap-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] p-0.5">
          <IconButton title={__('Undo')} onClick={onUndo} disabled={!canUndo}>
            <Undo2 size={16} />
          </IconButton>
          <IconButton title={__('Redo')} onClick={onRedo} disabled={!canRedo}>
            <Redo2 size={16} />
          </IconButton>
          <IconButton
            title={hasRow ? __('Version history') : __('Version history (save the signature first)')}
            onClick={() => void onHistory()}
            disabled={!hasRow}
          >
            <History size={16} />
          </IconButton>
        </div>
        {!fieldsOnly && (
          <>
            <IconButton
              title={
                designLocked
                  ? __('This signature follows a company template')
                  : __('Pick a template')
              }
              disabled={designLocked}
              onClick={() => openModal('template-picker')}
            >
              <LayoutTemplate size={16} />
            </IconButton>
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] px-2.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              onClick={() => openModal('your-details')}
              title={__('Edit the details this signature shows: job title, phone, photo…')}
            >
              <UserRound size={14} />
              {onBehalfOf() ? __('Their details') : __('Your details')}
            </button>
          </>
        )}
      </div>

      {/* Right: save state + actions */}
      <div className="flex items-center gap-2">
        <SaveButton
          onClick={() => void onManualSave()}
          isSaving={isSaving || manualSaving}
          isDirty={isDirty}
          hasError={Boolean(lastError)}
          hasConflict={conflict !== null}
          lastSavedAt={lastSavedAt}
        />
        {getConfig().capabilities?.manage_templates && (
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] px-3 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            onClick={() => openModal('save-as-template')}
            title={__('Save the current canvas as a global template')}
          >
            <Bookmark size={14} />
            {__('Save as template')}
          </button>
        )}
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] px-3 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          onClick={() => openModal('preview')}
        >
          <Eye size={14} />
          {__('Preview')}
        </button>
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[12.5px] font-medium text-white shadow-[var(--shadow-xs)] transition-colors hover:bg-[var(--accent-hover)]"
          onClick={() => openModal('export')}
        >
          <Share2 size={14} />
          {__('Export')}
        </button>
      </div>
    </header>
  );
};

const IconButton: FC<{
  title: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}> = ({ title, onClick, disabled, children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    onClick={onClick}
    disabled={disabled}
    className="inline-flex h-7 w-8 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
  >
    {children}
  </button>
);

interface SaveButtonProps {
  onClick: () => void;
  isSaving: boolean;
  isDirty: boolean;
  hasError: boolean;
  hasConflict: boolean;
  lastSavedAt: string | null;
}

/**
 * Manual save button. Visual states, picked in priority order:
 *   1. Saving — spinner, disabled.
 *   2. Conflict — amber, "Choose a version" (reopens the dialog, 1.4.0).
 *   3. Error — red, "Retry save".
 *   4. Dirty — accent blue, "Save".
 *   5. Saved with timestamp — subtle, "Saved · 14:32".
 *   6. Idle (never saved yet) — outline, "Save".
 *
 * Click in every state runs `persistence.saveNow()` (the
 * Topbar host wires it). Cmd/Ctrl + S calls the same path via the
 * keyboard shortcut hook — this button is the visible counterpart
 * so the user always has a clear "I'm done" lever.
 */
const SaveButton: FC<SaveButtonProps> = ({
  onClick,
  isSaving,
  isDirty,
  hasError,
  hasConflict,
  lastSavedAt,
}) => {
  let label = __('Save');
  let icon: React.ReactNode = <Save size={14} />;
  let tone =
    'border-[var(--border-default)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]';

  if (isSaving) {
    label = __('Saving…');
    icon = <Loader2 size={14} className="animate-spin" />;
    tone = 'border-[var(--accent)]/30 bg-[var(--bg-selected)] text-[var(--accent)] cursor-wait';
  } else if (hasConflict) {
    label = __('Choose a version');
    icon = <AlertTriangle size={14} />;
    tone = 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100';
  } else if (hasError) {
    label = __('Retry save');
    icon = <AlertTriangle size={14} />;
    tone = 'border-[var(--danger)]/40 bg-red-50 text-[var(--danger)] hover:bg-red-100';
  } else if (isDirty) {
    label = __('Save');
    icon = <Save size={14} />;
    tone =
      'border-transparent bg-[var(--accent)] text-white shadow-[var(--shadow-xs)] hover:bg-[var(--accent-hover)]';
  } else if (lastSavedAt) {
    label = __('Saved · %s', formatTime(lastSavedAt));
    icon = <Check size={14} />;
    tone = 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isSaving}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed',
        tone,
      )}
      title={
        hasConflict
          ? __('This signature was changed somewhere else. Choose which version to keep.')
          : __('Save now (Cmd/Ctrl + S)')
      }
    >
      {icon}
      {label}
    </button>
  );
};

function formatTime(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  } catch {
    return iso;
  }
}

/**
 * Plugin version pill. Two version sources:
 *
 *   - `BUNDLE_VERSION` — baked into the JS bundle at build time
 *     (Vite reads `IMGSIG_VERSION` from the PHP main file).
 *   - `getConfig().pluginVersion` — what PHP just served with
 *     this request.
 *
 * When they match, it's a quiet grey pill. When they don't, it
 * means the user's browser served a cached bundle from a previous
 * release while the plugin itself was upgraded — and that's the
 * #1 reason past "fixes" appeared not to land. Surface it loudly:
 * red pill with a hard-refresh CTA. Click reloads with cache
 * bypass via `window.location.reload()` after a query-string
 * cache-bust.
 */
const VersionPill: FC = () => {
  let runtimeVersion = '0.0.0';
  try {
    runtimeVersion = getConfig().pluginVersion ?? '0.0.0';
  } catch {
    // Bootstrap missing — leave as 0.0.0; the mismatch view kicks in.
  }
  const stale = runtimeVersion !== BUNDLE_VERSION;

  if (!stale) {
    return (
      <span
        className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-slate-500"
        title={__('Plugin version (PHP and JS bundle agree).')}
      >
        v{runtimeVersion}
      </span>
    );
  }

  const reload = (): void => {
    // Append a unique query string so even an aggressive CDN /
    // page-cache layer can't serve the same response we just
    // received. The browser will fetch the new HTML, which links
    // to the freshly-hashed bundle filenames.
    const url = new URL(window.location.href);
    url.searchParams.set('imgsig_cache_bust', String(Date.now()));
    window.location.href = url.toString();
  };

  return (
    <button
      type="button"
      onClick={reload}
      title={__(
        'Stale bundle detected. The plugin is on PHP %s but your browser is running JS %s. Click to hard-refresh.',
        runtimeVersion,
        BUNDLE_VERSION,
      )}
      className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--danger)] ring-1 ring-inset ring-red-200 transition-colors hover:bg-red-100"
    >
      v{BUNDLE_VERSION} → {runtimeVersion} ↻
    </button>
  );
};

/**
 * Inline-editable signature name.
 *
 * Edits write through to `persistenceStore.signatureName` and flip
 * `isDirty` so the topbar Save button switches to its accent state.
 * No network call here — the user commits via the Save button or
 * Cmd-S, which is the one path that goes to the server.
 */
const SignatureNameInput: FC = () => {
  const name = usePersistenceStore((s) => s.signatureName);
  const setSignatureName = usePersistenceStore((s) => s.setSignatureName);
  const markDirty = usePersistenceStore((s) => s.markDirty);

  const onChange = (value: string): void => {
    setSignatureName(value);
    markDirty();
  };

  return (
    <input
      type="text"
      value={name}
      onChange={(e) => onChange(e.target.value)}
      placeholder={__('Untitled signature')}
      maxLength={120}
      className="!h-7 min-w-[120px] max-w-[260px] flex-1 truncate !border-transparent !bg-transparent !px-1.5 text-[13px] font-semibold text-[var(--text-primary)] hover:!bg-[var(--bg-hover)] focus:!border-[var(--border-default)] focus:!bg-[var(--bg-panel)]"
      aria-label={__('Signature name')}
      title={__('Click to rename')}
    />
  );
};

/**
 * Status picker. Draft (blank new signatures): work in progress, never
 * sent anywhere. Ready: may be installed and deployed. Archived: kept,
 * but out of the way and never sent.
 *
 * Same write-through pattern as the name input: updates the store
 * and asks the persistence engine to schedule a save.
 */
const SignatureStatusSelect: FC = () => {
  const status = usePersistenceStore((s) => s.signatureStatus);
  const setSignatureStatus = usePersistenceStore((s) => s.setSignatureStatus);
  const markDirty = usePersistenceStore((s) => s.markDirty);

  const onChange = (value: 'draft' | 'ready' | 'archived'): void => {
    setSignatureStatus(value);
    markDirty();
  };

  const tone =
    status === 'ready'
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      : status === 'archived'
        ? 'bg-slate-100 text-slate-600 ring-slate-200'
        : 'bg-amber-50 text-amber-700 ring-amber-200';

  return (
    <select
      value={status}
      onChange={(e) => onChange(e.target.value as 'draft' | 'ready' | 'archived')}
      className={cn(
        '!h-7 !w-auto cursor-pointer rounded-full !border-0 !px-2 !py-0 text-[10.5px] font-semibold uppercase tracking-wide ring-1 ring-inset transition-colors',
        tone,
      )}
      aria-label={__('Signature status')}
      title={__('Only signatures marked Ready are sent to Gmail, Outlook and install links.')}
    >
      <option value="draft">{__('Draft')}</option>
      <option value="ready">{__('Ready')}</option>
      <option value="archived">{__('Archived')}</option>
    </select>
  );
};
