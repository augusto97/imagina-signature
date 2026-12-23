import { useEffect, useState, type FC } from 'react';
import { Button } from '@admin/components/Button';
import { Spinner } from '@admin/components/Spinner';
import { apiCallWithHeaders } from '@admin/api';
import { __ } from '@admin/i18n';
import { exactTime, relativeTime } from '@admin/utils/relativeTime';
import { activityKinds, activityNote, activitySentence } from './activityText';
import { PersonFilter } from './PersonFilter';
import type { ActivityEntry, Person } from './types';

const PER_PAGE = 25;

interface Props {
  /** Changes when the page is refreshed. */
  reload: number;
}

/** Who did what, newest first, by kind and person. */
export const ActivitySection: FC<Props> = ({ reload }) => {
  const [kind, setKind] = useState('');
  const [person, setPerson] = useState<Person | null>(null);
  const [page, setPage] = useState(1);
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), per_page: String(PER_PAGE) });
    if (kind) params.set('action', kind);
    if (person) params.set('person_id', String(person.id));
    apiCallWithHeaders<ActivityEntry[]>(`/admin/activity?${params.toString()}`)
      .then(({ data, headers }) => {
        if (!alive) return;
        setError(null);
        setTotal(Number(headers.get('X-WP-Total') ?? data.length));
        setEntries((shown) => {
          if (page === 1) return data;
          // Entries written meanwhile shift the pages: never show one twice.
          const ids = new Set(shown.map((e) => e.id));
          return [...shown, ...data.filter((e) => !ids.has(e.id))];
        });
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [kind, person, page, reload]);

  const filter = (change: () => void): void => {
    change();
    setPage(1);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] p-3">
        <label className="flex min-w-[min(14rem,100%)] flex-1 flex-col gap-1">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">{__('What')}</span>
          <select value={kind} onChange={(e) => filter(() => setKind(e.target.value))}>
            {activityKinds().map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <PersonFilter person={person} onChange={(next) => filter(() => setPerson(next))} />
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {error}
        </p>
      )}

      <div className="overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)]">
        {entries.length > 0 ? (
          <ul
            aria-busy={loading}
            aria-label={__('Recent activity')}
            className="divide-y divide-[var(--border-default)]"
          >
            {entries.map((entry) => {
              const note = activityNote(entry);
              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-x-4 gap-y-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[13px] text-[var(--text-primary)]">
                      {activitySentence(entry)}
                    </p>
                    {note && (
                      <p className="break-words text-[12px] text-[var(--text-secondary)]">{note}</p>
                    )}
                  </div>
                  <time
                    dateTime={entry.created_at}
                    title={exactTime(entry.created_at)}
                    className="shrink-0 text-[12px] text-[var(--text-secondary)]"
                  >
                    {relativeTime(entry.created_at)}
                  </time>
                </li>
              );
            })}
          </ul>
        ) : (
          <p
            role="status"
            className="px-5 py-10 text-center text-[13px] text-[var(--text-secondary)]"
          >
            {loading ? (
              <Spinner />
            ) : kind || person ? (
              __('Nothing matches this filter.')
            ) : (
              __('Nothing yet. Changes made from now on will be listed here for 180 days.')
            )}
          </p>
        )}
      </div>

      {entries.length > 0 && entries.length < total && (
        <Button size="sm" disabled={loading} onClick={() => setPage((n) => n + 1)}>
          {loading ? __('Loading…') : __('Show older')}
        </Button>
      )}
    </div>
  );
};
