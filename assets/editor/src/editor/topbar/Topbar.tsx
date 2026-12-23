import type { FC, ReactNode } from 'react';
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
  UserRound,
} from 'lucide-react';
import { useEditorStore } from '@/stores/editorStore';
import { useHistoryStore } from '@/stores/historyStore';
import { useEditPolicy } from '@/stores/linkStore';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { getConfig } from '@/bridge/apiClient';
import { redoChange, undoChange } from '@/editor/blockActions';
import {
  ExportDialog,
  PreviewDialog,
  SaveAsTemplateDialog,
  TemplatePickerDialog,
  YourDetailsDialog,
} from '@/editor/modals/lazyDialogs';
import { onBehalfOf } from '@/services/onBehalf';
import { leaveEditor, persistence } from '@/services/persistence';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';
import { CanvasDataToggle } from './CanvasDataToggle';
import { DeviceSwitcher } from './DeviceSwitcher';
import { SaveButton } from './SaveButton';
import { SignatureNameInput, SignatureStatusSelect } from './SignatureFields';
import { openHistory } from './useSave';
import { VersionPill } from './VersionPill';

/**
 * Editor topbar — three regions:
 *
 *  - Left:  back-to-dashboard link + plugin label (anchors the user).
 *  - Center: device switcher + undo / redo / version history (canvas-affecting controls).
 *  - Right: save indicator + Preview + Export.
 *
 * Below `xl` / `2xl` the less used buttons keep only their icon, so that
 * longer languages fit in one line. Phones and tablets have their own
 * bar ({@link CompactTopbar}).
 */
export const Topbar: FC<{ className?: string }> = ({ className }) => {
  const openModal = useEditorStore((s) => s.openModal);
  const canUndo = useHistoryStore((s) => s.canUndo());
  const canRedo = useHistoryStore((s) => s.canRedo());
  // A signature that follows a company template can't swap its design (1.3.0).
  const policy = useEditPolicy();
  const designLocked = policy.enforced;
  const fieldsOnly = policy.fieldsOnly;
  // A new signature gets its row with its first save.
  usePersistenceStore((s) => s.lastSavedAt);
  const hasRow = persistence.currentId() > 0;
  const backLabel = onBehalfOf() ? __('Back to Team') : __('Back to signatures');

  return (
    <header
      className={cn(
        'flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-panel)] px-4 2xl:gap-4 2xl:px-5',
        className,
      )}
    >
      <h1 className="sr-only">{__('Signature editor')}</h1>
      {/* Left: navigation back + brand */}
      <div className="flex min-w-0 flex-1 items-center gap-2 2xl:gap-3">
        <a
          href={getConfig().signaturesUrl}
          onClick={(e) => {
            // Store any pending change BEFORE the browser navigates and
            // aborts the request.
            e.preventDefault();
            void leaveEditor();
          }}
          aria-label={backLabel}
          title={backLabel}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft size={16} className="rtl:-scale-x-100" />
        </a>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            aria-hidden
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-white xl:inline-flex"
          >
            <FileSignature size={14} />
          </span>
          <SignatureNameInput />
          {!designLocked && <SignatureStatusSelect />}
          <VersionPill />
        </div>
      </div>

      {/* Center: device switcher + data/fields toggle + history controls */}
      <div className="flex shrink-0 items-center gap-2 2xl:gap-3">
        <DeviceSwitcher />
        {/* Fields-only employees fill a form beside a preview: the
            canvas-only controls and the duplicate "Your details" go. */}
        {!fieldsOnly && <CanvasDataToggle />}
        <div className="inline-flex items-center gap-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] p-0.5">
          <IconButton title={__('Undo')} onClick={undoChange} disabled={!canUndo}>
            <Undo2 size={16} />
          </IconButton>
          <IconButton title={__('Redo')} onClick={redoChange} disabled={!canRedo}>
            <Redo2 size={16} />
          </IconButton>
          <IconButton
            title={hasRow ? __('Version history') : __('Version history (save the signature first)')}
            onClick={() => void openHistory()}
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
              preload={TemplatePickerDialog.preload}
            >
              <LayoutTemplate size={16} />
            </IconButton>
            <TextButton
              icon={<UserRound size={14} />}
              label={onBehalfOf() ? __('Their details') : __('Your details')}
              title={__('Edit the details this signature shows: job title, phone, photo…')}
              onClick={() => openModal('your-details')}
              preload={YourDetailsDialog.preload}
              iconOnly="xl"
            />
          </>
        )}
      </div>

      {/* Right: save state + actions */}
      <div className="flex shrink-0 items-center gap-2">
        <SaveButton />
        {getConfig().capabilities?.manage_templates && (
          <TextButton
            icon={<Bookmark size={14} />}
            label={__('Save as template')}
            title={__('Save the current canvas as a global template')}
            onClick={() => openModal('save-as-template')}
            preload={SaveAsTemplateDialog.preload}
            iconOnly="2xl"
          />
        )}
        <TextButton
          icon={<Eye size={14} />}
          label={__('Preview')}
          onClick={() => openModal('preview')}
          preload={PreviewDialog.preload}
          iconOnly="xl"
        />
        <TextButton
          icon={<Share2 size={14} />}
          label={__('Export')}
          onClick={() => openModal('export')}
          preload={ExportDialog.preload}
          primary
        />
      </div>
    </header>
  );
};

/** Downloads what a button opens as soon as the user heads for it. */
function preloadProps(preload?: () => Promise<void>): {
  onPointerEnter?: () => void;
  onFocus?: () => void;
} {
  if (!preload) return {};
  return { onPointerEnter: () => void preload(), onFocus: () => void preload() };
}

const IconButton: FC<{
  title: string;
  onClick: () => void;
  disabled?: boolean;
  preload?: () => Promise<void>;
  children: ReactNode;
}> = ({ title, onClick, disabled, preload, children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    onClick={onClick}
    disabled={disabled}
    {...preloadProps(preload)}
    className="inline-flex h-7 w-8 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
  >
    {children}
  </button>
);

/** Buttons that show their text from a given screen width up. */
const ICON_ONLY = {
  xl: { button: 'max-xl:px-2', label: 'max-xl:sr-only' },
  '2xl': { button: 'max-2xl:px-2', label: 'max-2xl:sr-only' },
};

const TextButton: FC<{
  icon: ReactNode;
  label: string;
  title?: string;
  onClick: () => void;
  preload?: () => Promise<void>;
  primary?: boolean;
  /** Screen width under which only the icon shows. */
  iconOnly?: keyof typeof ICON_ONLY;
}> = ({ icon, label, title, onClick, preload, primary, iconOnly }) => (
  <button
    type="button"
    title={title ?? (iconOnly ? label : undefined)}
    onClick={onClick}
    {...preloadProps(preload)}
    className={cn(
      'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12.5px] font-medium transition-colors',
      primary
        ? 'bg-[var(--accent)] text-white shadow-[var(--shadow-xs)] hover:bg-[var(--accent-hover)]'
        : 'border border-[var(--border-default)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
      iconOnly && ICON_ONLY[iconOnly].button,
    )}
  >
    {icon}
    <span className={iconOnly && ICON_ONLY[iconOnly].label}>{label}</span>
  </button>
);
