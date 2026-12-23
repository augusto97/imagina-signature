import { useEffect, useState, type FC } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { Button } from '@admin/components/Button';
import { announce } from '@admin/utils/announce';
import { Spinner } from '@admin/components/Spinner';
import { apiCall } from '@admin/api';
import { __, _n } from '@admin/i18n';
import { formatNumber } from '@admin/utils/format';
import type { DirectoryUser } from '@admin/directoryTypes';

interface Props {
  /** Current member list (the source of truth). */
  members: DirectoryUser[];
  onChange: (members: DirectoryUser[]) => void;
}

const SEARCH_DEBOUNCE_MS = 250;
/** Members drawn at a time: a group can be the whole company. */
const SHOWN = 40;

/**
 * Member picker: chips for the current members, a user search
 * (`GET /admin/users?search=`) whose results can be added with one
 * click. The parent saves the final list with
 * `PUT /admin/groups/{id}/members`.
 */
export const MemberPicker: FC<Props> = ({ members, onChange }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DirectoryUser[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [shown, setShown] = useState(SHOWN);

  useEffect(() => {
    const term = query.trim();
    if (term === '') {
      setResults(null);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      apiCall<DirectoryUser[]>(`/admin/users?per_page=20&search=${encodeURIComponent(term)}`)
        .then((users) => {
          if (!alive) return;
          setResults(users);
          announce(
            users.length === 0
              ? __('No users found.')
              : _n('%s person found', '%s people found', users.length, formatNumber(users.length)),
          );
        })
        .catch(() => alive && setResults([]))
        .finally(() => alive && setSearching(false));
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const memberIds = new Set(members.map((m) => m.id));

  return (
    <div className="space-y-2">
      {members.length === 0 ? (
        <p className="text-[12px] text-[var(--text-muted)]">{__('No members yet.')}</p>
      ) : (
        <ul
          aria-label={__('Members')}
          tabIndex={members.length > SHOWN ? 0 : undefined}
          className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto p-0.5"
        >
          {members.slice(0, shown).map((m) => (
            <li
              key={m.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-panel-soft)] py-0.5 pe-0.5 ps-0.5 text-[12px]"
            >
              {m.avatar ? (
                <img src={m.avatar} alt="" className="h-5 w-5 rounded-full" />
              ) : (
                <span className="h-5 w-5 rounded-full bg-[var(--bg-hover)]" />
              )}
              <span className="max-w-[160px] truncate">{m.display_name || m.email}</span>
              <button
                type="button"
                onClick={() => onChange(members.filter((x) => x.id !== m.id))}
                aria-label={__('Remove %s', m.display_name || m.email)}
                className="is-touch-icon inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-red-50 hover:text-[var(--danger)]"
              >
                <X size={13} aria-hidden />
              </button>
            </li>
          ))}
          {members.length > shown && (
            <li>
              <Button size="sm" type="button" onClick={() => setShown((n) => n + 200)}>
                {__('Show %s more', formatNumber(Math.min(200, members.length - shown)))}
              </Button>
            </li>
          )}
        </ul>
      )}

      <div className="relative">
        <Search
          size={14}
          aria-hidden
          className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={__('Search users by name or email…')}
          aria-label={__('Search people to add')}
          className="!ps-8"
        />
        {searching && <Spinner size={12} className="absolute end-2.5 top-1/2 -translate-y-1/2" />}
      </div>

      {results !== null && (
        <ul
          aria-label={__('People found')}
          className="max-h-48 overflow-y-auto rounded-md border border-[var(--border-default)]"
        >
          {results.length === 0 && (
            <li className="px-3 py-2 text-[12px] text-[var(--text-muted)]">
              {__('No users found.')}
            </li>
          )}
          {results.map((u) => {
            const added = memberIds.has(u.id);
            return (
              <li
                key={u.id}
                className="flex items-center gap-2 border-b border-[var(--border-default)] px-3 py-1.5 text-[12px] last:border-b-0"
              >
                {u.avatar && <img src={u.avatar} alt="" className="h-6 w-6 rounded-full" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-[var(--text-primary)]">
                    {u.display_name}
                  </span>
                  <span className="block truncate text-[12px] text-[var(--text-secondary)]">
                    {u.email}
                  </span>
                </span>
                <button
                  type="button"
                  // Stays focusable once added: the next Tab would start over.
                  aria-disabled={added || undefined}
                  aria-label={
                    added ? __('%s: added', u.display_name) : __('Add %s', u.display_name)
                  }
                  onClick={() => !added && onChange([...members, u])}
                  className="is-touch inline-flex min-h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--bg-hover)] aria-disabled:cursor-default aria-disabled:text-[var(--text-secondary)] aria-disabled:hover:bg-transparent"
                >
                  {added ? (
                    __('Added')
                  ) : (
                    <>
                      <Plus size={12} aria-hidden />
                      {__('Add')}
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
