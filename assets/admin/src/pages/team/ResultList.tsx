import { useState, type FC } from 'react';
import { Button } from '@admin/components/Button';
import { __ } from '@admin/i18n';
import { cn } from '@admin/utils/cn';
import { formatNumber } from '@admin/utils/format';

export interface ResultRow {
  id: number;
  name: string;
  status: string;
  /** Why, when it didn't work. */
  message: string;
  tone: 'success' | 'warning' | 'danger';
}

const PAGE = 50;
const ORDER = { danger: 0, warning: 1, success: 2 };
const TONES = {
  danger: 'text-[var(--danger)]',
  warning: 'text-[var(--warning)]',
  success: 'text-[var(--success)]',
};

/** What happened with each person, the failures first. */
export const ResultList: FC<{ rows: ResultRow[] }> = ({ rows }) => {
  const [shown, setShown] = useState(PAGE);
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => ORDER[a.tone] - ORDER[b.tone]);

  return (
    <div
      role="region"
      aria-label={__('Results')}
      tabIndex={0}
      className="max-h-72 overflow-auto rounded-md border border-[var(--border-default)]"
    >
      <ul className="divide-y divide-[var(--border-default)]">
        {sorted.slice(0, shown).map((row) => (
          <li key={row.id} className="px-3 py-2 text-[12.5px]">
            <p className="flex flex-wrap justify-between gap-x-3">
              <span className="min-w-0 font-medium text-[var(--text-primary)] [overflow-wrap:anywhere]">
                {row.name}
              </span>
              <span className={cn('font-medium', TONES[row.tone])}>{row.status}</span>
            </p>
            {row.tone !== 'success' && row.message && (
              <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">{row.message}</p>
            )}
          </li>
        ))}
      </ul>
      {sorted.length > shown && (
        <div className="border-t border-[var(--border-default)] p-2">
          <Button size="sm" type="button" onClick={() => setShown((n) => n + PAGE)}>
            {__('Show %s more', formatNumber(Math.min(PAGE, sorted.length - shown)))}
          </Button>
        </div>
      )}
    </div>
  );
};
