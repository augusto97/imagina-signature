import { useState, type FC } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { Spinner } from '@admin/components/Spinner';
import { getConfig } from '@admin/api';
import { Button } from '@admin/components/Button';
import { __, _n } from '@admin/i18n';
import { formatNumber } from '@admin/utils/format';
import {
  commonIssues,
  optionalPeople,
  type Readiness,
  type ReadinessIssue,
  type ReadinessPerson,
} from './readiness';

/** Where each kind of problem is fixed; null when this person can't get there. */
function fixLink(
  issue: ReadinessIssue,
  person: ReadinessPerson,
): { url: string; label: string } | null {
  const { urls, wpAdminUrl, capabilities } = getConfig();
  const page = (base: string | undefined, query: string): string | null =>
    base ? `${base}${base.includes('?') ? '&' : '?'}${query}` : null;
  const link = (url: string | null, label: string) => (url ? { url, label } : null);

  switch (issue.fix) {
    case 'profile':
      return link(page(urls.team, `profile=${person.user_id}`), __('Complete their details'));
    case 'signature':
      return person.signature_id > 0
        ? link(urls.editor.replace('__ID__', String(person.signature_id)), __('Open the signature'))
        : null;
    case 'brand_kit':
      return capabilities.manage_storage
        ? link(page(urls.settings, 'tab=branding'), __('Open the brand kit'))
        : null;
    case 'address':
      return link(page(urls.team, 'state=address_held'), __('Review the address'));
    case 'user':
      return link(
        `${wpAdminUrl}user-edit.php?user_id=${person.user_id}`,
        __('Open their WordPress account'),
      );
  }
}

/** The same company setting is empty for everyone: said once, not once per person. */
function sharedIssues(review: Readiness): Array<{ issue: ReadinessIssue; people: number }> {
  const byMessage = new Map<string, { issue: ReadinessIssue; people: number }>();
  for (const person of review.people) {
    for (const issue of person.issues) {
      if (issue.fix !== 'brand_kit') continue;
      const seen = byMessage.get(issue.message);
      if (seen) seen.people += 1;
      else byMessage.set(issue.message, { issue, people: 1 });
    }
  }
  return Array.from(byMessage.values());
}

const FixLink: FC<{ link: { url: string; label: string } }> = ({ link }) => (
  <a
    href={link.url}
    target="_blank"
    rel="noopener noreferrer"
    className="whitespace-nowrap font-medium text-[var(--accent)] underline"
  >
    {link.label}
    <span className="sr-only"> ({__('opens in a new tab')})</span>
  </a>
);

const Person: FC<{ person: ReadinessPerson }> = ({ person }) => {
  const shown = new Set<string>();
  return (
    <li className="px-3 py-2.5">
      <p className="text-[12.5px] font-medium text-[var(--text-primary)]">
        {person.name || person.email}
        {person.name && person.email && (
          <span className="font-normal text-[var(--text-secondary)]"> · {person.email}</span>
        )}
      </p>
      <ul className="mt-1 space-y-1">
        {person.issues.map((issue, index) => {
          const isError = issue.level === 'error';
          const link = fixLink(issue, person);
          // One link per place: five empty details are fixed on one screen.
          const first = link !== null && !shown.has(link.url);
          if (link) shown.add(link.url);
          return (
            <li key={index} className="flex gap-2 text-[12px] text-[var(--text-secondary)]">
              {isError ? (
                <XCircle size={14} aria-hidden className="mt-px shrink-0 text-[var(--danger)]" />
              ) : (
                <AlertTriangle
                  size={14}
                  aria-hidden
                  className="mt-px shrink-0 text-[var(--warning)]"
                />
              )}
              <span className="min-w-0 break-words">
                <span className="sr-only">{isError ? __('Problem') : __('Warning')}: </span>
                {issue.message} {first && <FixLink link={link} />}
              </span>
            </li>
          );
        })}
      </ul>
    </li>
  );
};

/** "103 · They have no signature yet." — what to solve first when there are many. */
const Common: FC<{ people: ReadinessPerson[] }> = ({ people }) => {
  const errors = commonIssues(people, 'error');
  const issues = errors.length > 0 ? errors : commonIssues(people, 'warning');
  return (
    <ul className="space-y-1 text-[12.5px] text-[var(--text-secondary)]">
      {issues.slice(0, 5).map((issue) => (
        <li key={issue.message} className="flex gap-2">
          <strong className="shrink-0 font-semibold tabular-nums text-[var(--text-primary)]">
            {formatNumber(issue.people)}
          </strong>
          <span className="min-w-0">{issue.message}</span>
        </li>
      ))}
    </ul>
  );
};

/** People listed at a time: 2,000 at once would freeze a phone. */
const PAGE = 50;
/** From this many people on, the problems are also counted. */
const MANY = 10;

interface Props {
  review: Readiness | null;
  error: string | null;
  /** People reviewed so far, and in all: shown while it runs. */
  checked: number;
  total: number;
  /** Send to the people with problems too. */
  include: boolean;
  onInclude: (include: boolean) => void;
  disabled?: boolean;
}

/** "12 ready · 3 with problems", what is wrong with each and where to fix it. */
export const ReadinessReview: FC<Props> = ({
  review,
  error,
  checked,
  total,
  include,
  onInclude,
  disabled,
}) => {
  const [shown, setShown] = useState(PAGE);

  if (error) {
    return (
      <p
        role="alert"
        className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800"
      >
        {__('The signatures couldn’t be reviewed: %s', error)}
      </p>
    );
  }
  if (!review) {
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-[12.5px] text-[var(--text-secondary)]"
      >
        <Spinner size={13} />
        {total > 100
          ? __('Reviewing %1$s of %2$s signatures…', formatNumber(checked), formatNumber(total))
          : __('Reviewing the signatures…')}
      </p>
    );
  }

  const optional = optionalPeople(review);
  const shared = sharedIssues(review);
  const people = review.people
    .map((p) => ({ ...p, issues: p.issues.filter((issue) => issue.fix !== 'brand_kit') }))
    .filter((p) => p.issues.length > 0);
  const parts = [
    review.ready > 0 || review.warnings === 0
      ? _n('%s ready', '%s ready', review.ready, formatNumber(review.ready))
      : '',
    review.warnings > 0
      ? _n(
          '%s ready with a warning',
          '%s ready with warnings',
          review.warnings,
          formatNumber(review.warnings),
        )
      : '',
    review.errors > 0
      ? _n('%s with problems', '%s with problems', review.errors, formatNumber(review.errors))
      : '',
  ].filter(Boolean);

  return (
    <div className="space-y-2">
      <p
        role="status"
        className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]"
      >
        {review.errors > 0 ? (
          <AlertTriangle size={15} aria-hidden className="text-[var(--warning)]" />
        ) : (
          <CheckCircle2 size={15} aria-hidden className="text-emerald-700" />
        )}
        {parts.join(' · ')}
      </p>
      {shared.map(({ issue, people: affected }) => {
        const link = fixLink(issue, review.people[0]!);
        return (
          <p
            key={issue.message}
            className="flex gap-2 rounded-md bg-amber-50 px-3 py-2 text-[12px] text-amber-900"
          >
            <AlertTriangle size={14} aria-hidden className="mt-px shrink-0" />
            <span className="min-w-0">
              {issue.message}{' '}
              {_n(
                'It affects %s person.',
                'It affects %s people.',
                affected,
                formatNumber(affected),
              )}{' '}
              {link && <FixLink link={link} />}
            </span>
          </p>
        );
      })}
      {people.length > MANY && <Common people={people} />}
      {people.length > 0 && (
        <div
          role="region"
          aria-label={__('What to fix')}
          tabIndex={0}
          className="max-h-64 overflow-auto rounded-md border border-[var(--border-default)]"
        >
          <ul className="divide-y divide-[var(--border-default)]">
            {people.slice(0, shown).map((person) => (
              <Person key={person.user_id} person={person} />
            ))}
          </ul>
          {people.length > shown && (
            <div className="border-t border-[var(--border-default)] p-2">
              <Button size="sm" type="button" onClick={() => setShown((n) => n + PAGE)}>
                {__('Show %s more', formatNumber(Math.min(PAGE, people.length - shown)))}
              </Button>
            </div>
          )}
        </div>
      )}
      {review.errors > 0 && (
        <p className="text-[12.5px] text-[var(--text-secondary)]">
          {_n(
            'The person with problems is left out. Fix it and send again whenever you want.',
            'The people with problems are left out. Fix them and send again whenever you want.',
            review.errors,
          )}
        </p>
      )}
      {optional > 0 && (
        <label className="flex items-start gap-2 text-[12.5px] text-[var(--text-primary)]">
          <input
            type="checkbox"
            className="!mt-0.5"
            checked={include}
            disabled={disabled}
            onChange={(e) => onInclude(e.target.checked)}
          />
          <span>
            {_n(
              'Send it anyway to %s of them, as it is now',
              'Send it anyway to %s of them, as it is now',
              optional,
              formatNumber(optional),
            )}
          </span>
        </label>
      )}
    </div>
  );
};
