import { useEffect, useState, type FC, type ReactNode } from 'react';
import { Modal } from '@/components/shared/Modal';
import { SignaturePreview } from '@/components/shared/SignaturePreview';
import { getConfig } from '@/bridge/apiClient';
import { onBehalfOf } from '@/services/onBehalf';
import { leaveEditor, persistence } from '@/services/persistence';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { useToastStore } from '@/stores/toastStore';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';
import { describeChange } from '@/utils/describeChange';
import { absoluteTime, relativeTime } from '@shared/relativeTime';

/**
 * Shown when the signature was changed somewhere else while the user
 * was editing it here and the two can't be combined. Nothing is saved
 * until they choose; closing the dialog keeps everything as it is, and
 * the Save button brings it back.
 */
export const ConflictDialog: FC = () => {
  const conflict = usePersistenceStore((s) => s.conflict);
  const open = usePersistenceStore((s) => s.conflictOpen);
  const setOpen = usePersistenceStore((s) => s.setConflictOpen);
  const mine = useSchemaStore((s) => s.schema);
  const showToast = useToastStore((s) => s.show);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Why the user's version could not be put in the history; asks before dropping it. */
  const [notKept, setNotKept] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotKept(null);
  }, [open]);

  if (!conflict) return null;

  const run = async (action: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const keepMine = (): Promise<void> =>
    run(async () => {
      const problem = await persistence.keepMine();
      if (problem === null) {
        showToast(__('Your version was saved. The other one is in the version history.'), 'success');
      } else {
        setError(problem);
      }
    });

  const takeTheirs = (discard: boolean): Promise<void> =>
    run(async () => {
      const problem = await persistence.takeTheirs({ discard });
      if (problem !== null) {
        setNotKept(problem);
      } else if (!discard) {
        showToast(
          __('You are now seeing the other version. Yours is in the version history.'),
          'success',
        );
      }
    });

  const close = (): void => {
    if (!busy) setOpen(false);
  };

  const { locale } = getConfig();
  const exact = absoluteTime(conflict.changedAt, locale);

  if (conflict.trashed) {
    const owner = onBehalfOf();
    return (
      <Modal
        open={open}
        title={__('This signature was moved to the trash')}
        onClose={close}
        width={480}
      >
        <div className="flex flex-col gap-3 text-[13px] text-[var(--text-secondary)]">
          <p title={exact}>
            {__('It was deleted while you were editing it (%s).', relativeTime(conflict.changedAt, locale))}{' '}
            {owner
              ? __('Only %s can take it out of the trash.', owner.displayName || owner.email)
              : __('Your changes are still here and can be saved.')}
          </p>
          {error && <Problem>{error}</Problem>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Choice
              disabled={busy}
              onClick={() => {
                persistence.abandon();
                void leaveEditor();
              }}
            >
              {__('Discard my changes and leave')}
            </Choice>
            {!owner && (
              <Choice tone="primary" disabled={busy} onClick={() => void keepMine()}>
                {__('Restore it with my changes')}
              </Choice>
            )}
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      title={__('There is a newer version of this signature')}
      onClose={close}
      width={760}
    >
      <div className="flex flex-col gap-4 text-[13px] text-[var(--text-secondary)]">
        <p title={exact}>
          {describeChange(conflict, locale)}{' '}
          {__('You also have changes here that are not in that version. Which one do you want to use?')}
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <Version label={__('My version (what you see here)')} content={mine} />
          <Version label={__('The other version')} content={conflict.schema} />
        </div>

        {notKept === null ? (
          <>
            <p>
              {__('The one you don’t use stays in the version history, so you can get it back later.')}
            </p>
            {error && <Problem>{error}</Problem>}
            <div className="flex flex-wrap justify-end gap-2">
              <Choice disabled={busy} onClick={close}>
                {__('Decide later')}
              </Choice>
              <Choice disabled={busy} onClick={() => void takeTheirs(false)}>
                {__('Use the other version')}
              </Choice>
              <Choice tone="primary" disabled={busy} onClick={() => void keepMine()}>
                {__('Keep my version')}
              </Choice>
            </div>
          </>
        ) : (
          <>
            <Problem>
              {__('Your version could not be put in the version history: %s', notKept)}{' '}
              {__('If you use the other version now, the changes you made here are lost.')}
            </Problem>
            <div className="flex flex-wrap justify-end gap-2">
              <Choice disabled={busy} onClick={() => setNotKept(null)}>
                {__('Go back')}
              </Choice>
              <Choice tone="danger" disabled={busy} onClick={() => void takeTheirs(true)}>
                {__('Discard my changes')}
              </Choice>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

const Version: FC<{ label: string; content: unknown }> = ({ label, content }) => (
  <section className="flex min-w-0 flex-col gap-1.5">
    <h3 className="text-[12px] font-semibold text-[var(--text-primary)]">{label}</h3>
    <div className="flex min-h-[140px] flex-1 items-center overflow-hidden rounded-md border border-[var(--border-default)] bg-white p-1">
      <SignaturePreview content={content} title={label} maxHeight={260} />
    </div>
  </section>
);

const Problem: FC<{ children: ReactNode }> = ({ children }) => (
  <p
    role="alert"
    className="rounded-md border border-[var(--danger)] bg-red-50 px-3 py-2 text-[12px] text-[var(--danger)]"
  >
    {children}
  </p>
);

const Choice: FC<{
  tone?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}> = ({ tone = 'default', disabled, onClick, children }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={cn(
      'h-8 rounded-md px-3 text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60',
      tone === 'default' &&
        'border border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
      tone === 'primary' && 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]',
      tone === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
    )}
  >
    {children}
  </button>
);
