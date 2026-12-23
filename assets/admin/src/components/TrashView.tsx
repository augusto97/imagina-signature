import { useCallback, useEffect, useState, type FC } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@admin/components/Button';
import { ConfirmDialog } from '@admin/components/ConfirmDialog';
import { EmptyState } from '@admin/components/EmptyState';
import { Spinner } from '@admin/components/Spinner';
import type { NoticeData } from '@admin/components/Notice';
import { apiCall, getConfig } from '@admin/api';
import { __, _n } from '@admin/i18n';
import { cn } from '@admin/utils/cn';
import { daysLeft } from '@admin/utils/trash';
import { absoluteTime, relativeTime } from '@shared/relativeTime';

interface TrashedRow {
  id: number;
  name: string;
  deleted_at?: string | null;
}

interface Props {
  endpoint: '/signatures' | '/templates';
  /** Shown before deleting for good: what else changes. */
  deleteWarning: string;
  onNotice: (notice: NoticeData) => void;
  /** A row left the trash: the caller's list is outdated. */
  onRestored: () => void;
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** What was deleted: bring it back, or delete it for good. */
export const TrashView: FC<Props> = ({ endpoint, deleteWarning, onNotice, onRestored }) => {
  const { locale } = getConfig();
  const [rows, setRows] = useState<TrashedRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<TrashedRow | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const data = await apiCall<TrashedRow[]>(`${endpoint}?trash=1&per_page=100`);
      setRows(Array.isArray(data) ? data : []);
      setError(null);
    } catch (e) {
      setError(reason(e));
    }
  }, [endpoint]);

  useEffect(() => {
    void load();
  }, [load]);

  const restore = async (row: TrashedRow): Promise<void> => {
    setBusyId(row.id);
    try {
      await apiCall(`${endpoint}/${row.id}/restore`, { method: 'POST' });
      await load();
      onRestored();
      onNotice({ message: __('“%s” is back in the list.', row.name || __('Untitled')) });
    } catch (e) {
      onNotice({ message: __('Could not restore it: %s', reason(e)), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const deleteForGood = async (row: TrashedRow): Promise<void> => {
    setBusyId(row.id);
    try {
      await apiCall(`${endpoint}/${row.id}?force=true`, { method: 'DELETE' });
      await load();
      setDeleting(null);
      onNotice({ message: __('“%s” was deleted for good.', row.name || __('Untitled')) });
    } catch (e) {
      setDeleting(null);
      onNotice({ message: __('Could not delete it: %s', reason(e)), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 p-6 text-[13px] text-[var(--danger)]">
        <p role="alert">{error}</p>
        <Button size="sm" onClick={() => void load()}>
          {__('Try again')}
        </Button>
      </div>
    );
  }
  if (rows === null) {
    return (
      <div className="flex justify-center p-10">
        <Spinner size={20} />
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<Trash2 size={32} strokeWidth={1.4} />}
          title={__('The trash is empty')}
          description={__('What you delete stays here for 30 days, in case you need it back.')}
        />
      </div>
    );
  }

  return (
    <>
      <p className="border-b border-[var(--border-default)] px-4 py-3 text-[12.5px] sm:px-5 text-[var(--text-secondary)]">
        {__('What you delete stays here for 30 days, in case you need it back.')}
      </p>
      <ul className="m-0 list-none p-0">
        {rows.map((row) => {
          const name = row.name || __('Untitled');
          const left = daysLeft(row.deleted_at);
          return (
            <li
              key={row.id}
              className="m-0 flex flex-col gap-x-3 gap-y-2 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:flex-row sm:items-center sm:px-5 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-[var(--text-primary)] [overflow-wrap:anywhere]">
                  {name}
                </p>
                <p
                  className="mt-0.5 text-[12px] text-[var(--text-secondary)]"
                  title={absoluteTime(row.deleted_at, locale)}
                >
                  {__('Moved to the trash: %s.', relativeTime(row.deleted_at, locale))}{' '}
                  {_n(
                    'It will be deleted for good in %s day.',
                    'It will be deleted for good in %s days.',
                    left,
                    String(left),
                  )}
                </p>
              </div>
              <span className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  icon={
                    busyId === row.id ? <Spinner size={12} /> : <RotateCcw size={12} aria-hidden />
                  }
                  disabled={busyId !== null}
                  onClick={() => void restore(row)}
                  aria-label={__('Restore %s', name)}
                >
                  {__('Restore')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={12} aria-hidden />}
                  disabled={busyId !== null}
                  onClick={() => setDeleting(row)}
                  aria-label={__('Delete %s permanently', name)}
                >
                  {__('Delete permanently')}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={deleting !== null}
        title={__('Delete “%s” permanently?', deleting?.name || __('Untitled'))}
        confirmLabel={__('Delete permanently')}
        busy={busyId !== null}
        onConfirm={() => {
          if (deleting) void deleteForGood(deleting);
        }}
        onCancel={() => setDeleting(null)}
      >
        <p>{deleteWarning}</p>
      </ConfirmDialog>
    </>
  );
};

interface SwitchProps {
  /** Name of the normal list, e.g. "Signatures". */
  label: string;
  trash: boolean;
  onChange: (trash: boolean) => void;
}

/** "Signatures | Trash". */
export const TrashSwitch: FC<SwitchProps> = ({ label, trash, onChange }) => {
  const option = (on: boolean, text: string) => (
    <button
      type="button"
      aria-pressed={trash === on}
      onClick={() => onChange(on)}
      className={cn(
        'is-touch inline-flex min-h-7 items-center gap-1.5 rounded px-3 text-[12.5px] font-medium transition-colors',
        trash === on
          ? 'bg-[var(--bg-selected)] text-[var(--accent-hover)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]',
      )}
    >
      {on && <Trash2 size={12} aria-hidden />}
      {text}
    </button>
  );
  return (
    <div
      role="group"
      aria-label={__('Show')}
      className="inline-flex items-center gap-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] p-0.5"
    >
      {option(false, label)}
      {option(true, __('Trash'))}
    </div>
  );
};
