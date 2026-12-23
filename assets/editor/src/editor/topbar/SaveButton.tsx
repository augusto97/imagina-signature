import type { FC, ReactNode } from 'react';
import { AlertTriangle, Check, Loader2, Save } from 'lucide-react';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';
import { formatTime, saveHint, useSave } from './useSave';

/**
 * Manual save button. Visual states, picked in priority order:
 *   1. Saving — spinner, disabled.
 *   2. Conflict — amber, "Choose a version" (reopens the dialog, 1.4.0).
 *   3. Error — red, "Retry save".
 *   4. Dirty — accent blue, "Save".
 *   5. Saved with timestamp — subtle, "Saved · 14:32".
 *   6. Idle (never saved yet) — outline, "Save".
 *
 * Click in every state runs `persistence.saveNow()`. Cmd/Ctrl + S calls
 * the same path via the keyboard shortcut hook — this button is the
 * visible counterpart so the user always has a clear "I'm done" lever.
 */
export const SaveButton: FC = () => {
  const { state, lastSavedAt, save } = useSave();

  let label = __('Save');
  let icon: ReactNode = <Save size={14} />;
  let tone =
    'border-[var(--border-default)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]';

  if (state === 'saving') {
    label = __('Saving…');
    icon = <Loader2 size={14} className="animate-spin" />;
    tone = 'border-[var(--accent)]/30 bg-[var(--bg-selected)] text-[var(--accent-hover)] cursor-wait';
  } else if (state === 'conflict') {
    label = __('Choose a version');
    icon = <AlertTriangle size={14} />;
    tone = 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100';
  } else if (state === 'error') {
    label = __('Retry save');
    icon = <AlertTriangle size={14} />;
    tone = 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100';
  } else if (state === 'dirty') {
    tone =
      'border-transparent bg-[var(--accent)] text-white shadow-[var(--shadow-xs)] hover:bg-[var(--accent-hover)]';
  } else if (lastSavedAt) {
    label = __('Saved · %s', formatTime(lastSavedAt));
    icon = <Check size={14} />;
    tone = 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100';
  }

  return (
    <button
      type="button"
      onClick={() => void save()}
      disabled={state === 'saving'}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed',
        tone,
      )}
      title={saveHint(state)}
    >
      {icon}
      {label}
    </button>
  );
};
