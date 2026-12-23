import type { FC } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { Spinner } from '@admin/components/Spinner';
import { getConfig } from '@admin/api';
import { __, _n } from '@admin/i18n';
import {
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

const Person: FC<{ person: ReadinessPerson }> = ({ person }) => {
  const shown = new Set<string>();
  return (
    <li className="px-3 py-2.5">
      <p className="text-[12.5px] font-medium text-[var(--text-primary)]">
        {person.name || person.email}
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
                <AlertTriangle size={14} aria-hidden className="mt-px shrink-0 text-amber-600" />
              )}
              <span className="min-w-0 break-words">
                <span className="sr-only">{isError ? __('Problem') : __('Warning')}: </span>
                {issue.message}{' '}
                {first && (
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="whitespace-nowrap font-medium text-[var(--accent)] underline"
                  >
                    {link.label}
                    <span className="sr-only"> ({__('opens in a new tab')})</span>
                  </a>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </li>
  );
};

interface Props {
  review: Readiness | null;
  error: string | null;
  /** Send to the people with problems too. */
  include: boolean;
  onInclude: (include: boolean) => void;
  disabled?: boolean;
}

/** "12 ready · 3 with problems", what is wrong with each and where to fix it. */
export const ReadinessReview: FC<Props> = ({ review, error, include, onInclude, disabled }) => {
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
        {__('Reviewing the signatures…')}
      </p>
    );
  }

  const optional = optionalPeople(review);
  const parts = [
    _n('%s ready', '%s ready', review.ready, String(review.ready)),
    review.warnings > 0
      ? _n(
          '%s ready with a warning',
          '%s ready with warnings',
          review.warnings,
          String(review.warnings),
        )
      : '',
    review.errors > 0
      ? _n('%s with problems', '%s with problems', review.errors, String(review.errors))
      : '',
  ].filter(Boolean);

  return (
    <div className="space-y-2">
      <p
        role="status"
        className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]"
      >
        {review.errors > 0 ? (
          <AlertTriangle size={15} aria-hidden className="text-amber-600" />
        ) : (
          <CheckCircle2 size={15} aria-hidden className="text-emerald-700" />
        )}
        {parts.join(' · ')}
      </p>
      {review.people.length > 0 && (
        <div
          role="region"
          aria-label={__('What to fix')}
          tabIndex={0}
          className="max-h-64 overflow-auto rounded-md border border-[var(--border-default)]"
        >
          <ul className="divide-y divide-[var(--border-default)]">
            {review.people.map((person) => (
              <Person key={person.user_id} person={person} />
            ))}
          </ul>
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
              String(optional),
            )}
          </span>
        </label>
      )}
    </div>
  );
};
