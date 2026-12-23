/** Review before a deployment: `POST /admin/readiness`. */

import { useEffect, useState } from 'react';
import { apiCall } from '@admin/api';
import { runBatches } from '@admin/utils/batch';
import { targetBody, type Target } from './target';

export interface ReadinessIssue {
  code: string;
  level: 'error' | 'warning';
  message: string;
  /** Where it is fixed. */
  fix: 'profile' | 'signature' | 'brand_kit' | 'address' | 'user';
  field?: string;
}

export interface ReadinessPerson {
  user_id: number;
  name: string;
  email: string;
  signature_id: number;
  issues: ReadinessIssue[];
}

/** `POST /admin/readiness`: one page of people. */
export interface ReadinessPage {
  people: ReadinessPerson[];
  ready: number;
  warnings: number;
  errors: number;
  processed: number;
  total: number;
  next_offset: number | null;
}

export interface Readiness {
  /** People with something to fix; those with errors first. */
  people: ReadinessPerson[];
  ready: number;
  warnings: number;
  errors: number;
}

/** What nobody can decide to send anyway: there is nothing to send, or nowhere to send it. */
const NEVER_SENT = new Set([
  'no_email',
  'no_signature',
  'not_drawn',
  'address_held',
  'draft',
  'archived',
  'domain_not_allowed',
  'too_long',
]);

export function hasErrors(person: ReadinessPerson): boolean {
  return person.issues.some((issue) => issue.level === 'error');
}

/** People with errors the admin may still choose to send to. */
export function optionalPeople(review: Readiness): number {
  return review.people.filter(
    (p) => hasErrors(p) && !p.issues.some((i) => i.level === 'error' && NEVER_SENT.has(i.code)),
  ).length;
}

/**
 * Reviews the people of `target` before a deployment, 100 per request.
 * `review` is null while it runs or after an error; `checked` says how
 * many it has seen.
 */
export function useReadiness(
  target: Target | null,
  channel: 'gmail' | 'install',
): { review: Readiness | null; error: string | null; checked: number } {
  const [review, setReview] = useState<Readiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(0);

  useEffect(() => {
    setReview(null);
    setError(null);
    setChecked(0);
    if (!target) return undefined;
    let alive = true;
    const sum: Readiness = { people: [], ready: 0, warnings: 0, errors: 0 };

    void runBatches<ReadinessPage>({
      shouldStop: () => !alive,
      request: (offset) =>
        apiCall<ReadinessPage>('/admin/readiness', {
          method: 'POST',
          body: { ...targetBody(target), channel, offset },
        }),
      onPage: (page) => {
        sum.people.push(...page.people);
        sum.ready += page.ready;
        sum.warnings += page.warnings;
        sum.errors += page.errors;
        if (alive) setChecked((n) => n + page.processed);
      },
    }).then((end) => {
      if (!alive) return;
      if (end.error) {
        setError(end.error.message);
        return;
      }
      sum.people.sort((a, b) => Number(hasErrors(b)) - Number(hasErrors(a)));
      setReview(sum);
    });

    return () => {
      alive = false;
    };
  }, [target, channel]);

  return { review, error, checked };
}

/** The most common problems and how many people have each, most first. */
export function commonIssues(
  people: ReadinessPerson[],
  level: ReadinessIssue['level'],
): Array<{ message: string; people: number }> {
  const count = new Map<string, number>();
  for (const person of people) {
    for (const message of new Set(
      person.issues.filter((i) => i.level === level).map((i) => i.message),
    )) {
      count.set(message, (count.get(message) ?? 0) + 1);
    }
  }
  return Array.from(count, ([message, n]) => ({ message, people: n })).sort(
    (a, b) => b.people - a.people,
  );
}
