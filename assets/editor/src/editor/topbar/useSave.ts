import { useState } from 'react';
import { __ } from '@/i18n/helpers';
import { persistence } from '@/services/persistence';
import { useEditorStore } from '@/stores/editorStore';
import { usePersistenceStore } from '@/stores/persistenceStore';

/** How the signature's last save went, in order of what matters most. */
export type SaveState = 'saving' | 'conflict' | 'error' | 'dirty' | 'saved' | 'idle';

export function useSave(): {
  state: SaveState;
  lastSavedAt: string | null;
  save: () => Promise<void>;
} {
  const { isSaving, isDirty, lastSavedAt, lastError, conflict } = usePersistenceStore();
  const [manual, setManual] = useState(false);

  const save = async (): Promise<void> => {
    if (manual) return;
    setManual(true);
    try {
      // The engine says how it went ("Saved.", what failed, or the
      // conflict dialog).
      await persistence.saveNow();
    } finally {
      setManual(false);
    }
  };

  let state: SaveState = 'idle';
  if (isSaving || manual) state = 'saving';
  else if (conflict !== null) state = 'conflict';
  else if (lastError) state = 'error';
  else if (isDirty) state = 'dirty';
  else if (lastSavedAt) state = 'saved';

  return { state, lastSavedAt, save };
}

/** Opens the version history, with what isn't stored yet in it. */
export async function openHistory(): Promise<void> {
  // When pending changes can't be stored the history still opens —
  // unless there is a conflict to settle, whose dialog is showing by now.
  await persistence.flush();
  if (!usePersistenceStore.getState().conflict) useEditorStore.getState().openModal('history');
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  } catch {
    return iso;
  }
}

/** Tooltip shared by the save buttons. */
export function saveHint(state: SaveState): string {
  return state === 'conflict'
    ? __('This signature was changed somewhere else. Choose which version to keep.')
    : __('Save now (Cmd/Ctrl + S)');
}
