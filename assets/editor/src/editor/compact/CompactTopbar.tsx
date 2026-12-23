import type { FC } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Loader2,
  MoreHorizontal,
  Share2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { getConfig } from '@/bridge/apiClient';
import { undoChange } from '@/editor/blockActions';
import { useSave, type SaveState } from '@/editor/topbar/useSave';
import { __ } from '@/i18n/helpers';
import { onBehalfOf } from '@/services/onBehalf';
import { leaveEditor, persistence } from '@/services/persistence';
import { useEditorStore } from '@/stores/editorStore';
import { useHistoryStore } from '@/stores/historyStore';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { cn } from '@/utils/cn';

const STATES: Record<SaveState, { text: () => string; tone: string; icon?: LucideIcon }> = {
  saving: { text: () => __('Saving…'), tone: 'text-[var(--text-secondary)]', icon: Loader2 },
  conflict: { text: () => __('Choose a version'), tone: 'text-amber-800', icon: AlertTriangle },
  error: { text: () => __('Retry save'), tone: 'text-red-700', icon: AlertTriangle },
  dirty: { text: () => __('Not saved yet'), tone: 'text-[var(--text-secondary)]' },
  saved: { text: () => __('Saved'), tone: 'text-emerald-800', icon: Check },
  idle: { text: () => __('Not saved yet'), tone: 'text-[var(--text-secondary)]' },
};

/**
 * Top bar on phones and tablets: back, name + save state, undo, "more"
 * and Export. The name opens the "more" sheet, where it can be changed;
 * when saving failed it is the way to try again.
 */
export const CompactTopbar: FC = () => {
  const name = usePersistenceStore((s) => s.signatureName);
  const sheet = useEditorStore((s) => s.sheet);
  const openSheet = useEditorStore((s) => s.openSheet);
  const openModal = useEditorStore((s) => s.openModal);
  const canUndo = useHistoryStore((s) => s.canUndo());
  const { state, save } = useSave();
  // Just opened, nothing changed: what is stored is what shows.
  const { text, tone, icon: StateIcon } =
    STATES[state === 'idle' && persistence.currentId() > 0 ? 'saved' : state];
  const needsAttention = state === 'conflict' || state === 'error';
  const toggleMore = (): void => openSheet(sheet === 'more' ? null : 'more');

  return (
    <header className="relative z-20 flex h-[54px] shrink-0 items-center gap-0.5 border-b border-[var(--border-default)] bg-[var(--bg-panel)] pl-1 pr-2">
      <h1 className="sr-only">{__('Signature editor')}</h1>
      <a
        href={getConfig().signaturesUrl}
        onClick={(event) => {
          // Store any pending change before the page goes away.
          event.preventDefault();
          void leaveEditor();
        }}
        aria-label={onBehalfOf() ? __('Back to Team') : __('Back to signatures')}
        className="is-icon-btn"
      >
        <ArrowLeft size={20} className="rtl:-scale-x-100" />
      </a>
      <button
        type="button"
        onClick={() => (needsAttention ? void save() : toggleMore())}
        aria-expanded={needsAttention ? undefined : sheet === 'more'}
        className="flex h-11 min-w-0 flex-1 flex-col justify-center rounded-md px-1.5 text-left"
      >
        <span className="w-full truncate text-[14px] font-semibold leading-[18px] text-[var(--text-primary)]">
          {name.trim() || __('Untitled signature')}
        </span>
        <span className={cn('flex items-center gap-1 text-[11.5px] leading-4', tone)}>
          {StateIcon && (
            <StateIcon
              size={12}
              strokeWidth={2.4}
              className={cn('shrink-0', state === 'saving' && 'animate-spin')}
              aria-hidden="true"
            />
          )}
          <span className="truncate">{text()}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={undoChange}
        disabled={!canUndo}
        aria-label={__('Undo')}
        className="is-icon-btn"
      >
        <Undo2 size={20} />
      </button>
      <button
        type="button"
        onClick={toggleMore}
        aria-label={__('More options')}
        aria-expanded={sheet === 'more'}
        className="is-icon-btn"
      >
        <MoreHorizontal size={20} />
      </button>
      <button
        type="button"
        onClick={() => openModal('export')}
        className="ml-1 inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--accent)] px-3 text-[13.5px] font-semibold text-white active:bg-[var(--accent-hover)]"
      >
        <Share2 size={16} aria-hidden="true" />
        {__('Export')}
      </button>
    </header>
  );
};
