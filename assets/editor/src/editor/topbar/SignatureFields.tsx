import type { FC } from 'react';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';

interface FieldProps {
  /** Given when a `<label>` names the field; otherwise it names itself. */
  id?: string;
  /** Replaces the top bar's look. */
  className?: string;
}

/**
 * Inline-editable signature name.
 *
 * Edits write through to `persistenceStore.signatureName` and flip
 * `isDirty` so the topbar Save button switches to its accent state.
 * No network call here — the user commits via the Save button or
 * Cmd-S, which is the one path that goes to the server.
 */
export const SignatureNameInput: FC<FieldProps> = ({ id, className }) => {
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
      id={id}
      className={
        className ??
        '!h-7 min-w-[120px] max-w-[260px] flex-1 truncate !border-transparent !bg-transparent !px-1.5 text-[13px] font-semibold text-[var(--text-primary)] hover:!bg-[var(--bg-hover)] focus:!border-[var(--accent)] focus:!bg-[var(--bg-panel)]'
      }
      aria-label={id ? undefined : __('Signature name')}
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
export const SignatureStatusSelect: FC<FieldProps> = ({ id, className }) => {
  const status = usePersistenceStore((s) => s.signatureStatus);
  const setSignatureStatus = usePersistenceStore((s) => s.setSignatureStatus);
  const markDirty = usePersistenceStore((s) => s.markDirty);

  const onChange = (value: 'draft' | 'ready' | 'archived'): void => {
    setSignatureStatus(value);
    markDirty();
  };

  const tone =
    status === 'ready'
      ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
      : status === 'archived'
        ? 'bg-slate-100 text-slate-600 ring-slate-200'
        : 'bg-amber-50 text-amber-800 ring-amber-200';

  return (
    <select
      value={status}
      onChange={(e) => onChange(e.target.value as 'draft' | 'ready' | 'archived')}
      id={id}
      className={
        className ??
        cn(
          '!h-7 !w-auto shrink-0 cursor-pointer rounded-full !border-0 !py-0 !pl-2.5 !pr-6 text-[10.5px] font-semibold uppercase tracking-wide ring-1 ring-inset transition-colors',
          tone,
        )
      }
      aria-label={id ? undefined : __('Signature status')}
      title={__('Only signatures marked Ready are sent to Gmail, Outlook and install links.')}
    >
      <option value="draft">{__('Draft')}</option>
      <option value="ready">{__('Ready')}</option>
      <option value="archived">{__('Archived')}</option>
    </select>
  );
};
