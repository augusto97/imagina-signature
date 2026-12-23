import { useEffect, useState, type FC } from 'react';
import { X } from 'lucide-react';
import { apiCall } from '@admin/api';
import { __ } from '@admin/i18n';
import type { Person } from './types';

interface UserRow {
  id: number;
  display_name: string;
  email: string;
}

interface Props {
  person: Person | null;
  onChange: (person: Person | null) => void;
}

/** Finds a person by name or email (`GET /admin/users?search=`). */
export const PersonFilter: FC<Props> = ({ person, onChange }) => {
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<UserRow[] | null>(null);

  useEffect(() => {
    const query = term.trim();
    if (query.length < 2) {
      setFound(null);
      return undefined;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      apiCall<UserRow[]>(`/admin/users?search=${encodeURIComponent(query)}&per_page=8`)
        .then((rows) => alive && setFound(Array.isArray(rows) ? rows : []))
        .catch(() => alive && setFound([]));
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [term]);

  if (person) {
    return (
      <div className="flex min-w-[min(14rem,100%)] flex-1 flex-col gap-1">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">{__('Person')}</span>
        <span className="inline-flex min-h-9 w-fit max-w-full items-center gap-2 rounded-lg bg-[var(--bg-selected)] pe-1.5 ps-3 text-[13px] text-[var(--text-primary)]">
          <span className="truncate">{person.name}</span>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={__('Show everyone')}
            title={__('Show everyone')}
            className="is-touch-icon inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-[var(--bg-hover)]"
          >
            <X size={13} aria-hidden />
          </button>
        </span>
      </div>
    );
  }

  return (
    <div className="relative min-w-[min(14rem,100%)] flex-1">
      <label className="flex flex-col gap-1">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">{__('Person')}</span>
        <input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setTerm('')}
          placeholder={__('Name or email')}
        />
      </label>
      {found && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-lg)]">
          {found.length === 0 ? (
            <p role="status" className="px-3 py-2 text-[12.5px] text-[var(--text-secondary)]">
              {__('Nobody found')}
            </p>
          ) : (
            <ul aria-label={__('People found')}>
              {found.map((user) => (
                <li key={user.id}>
                  <button
                    type="button"
                    className="block w-full text-start focus-visible:outline-offset-[-2px]"
                    onClick={() => {
                      setTerm('');
                      onChange({ id: user.id, name: user.display_name });
                    }}
                  >
                    {/* The admin root's button reset beats utilities on <button>. */}
                    <span className="block px-3 py-2 text-[12.5px] hover:bg-[var(--bg-hover)]">
                      <span className="block truncate font-medium text-[var(--text-primary)]">
                        {user.display_name}
                      </span>
                      <span className="block truncate text-[var(--text-secondary)]">
                        {user.email}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
