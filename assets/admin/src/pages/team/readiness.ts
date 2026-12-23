/** Review before a deployment: `POST /admin/readiness`. */

import { useEffect, useState } from 'react';
import { apiCall } from '@admin/api';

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
  'not_compiled',
  'address_held',
  'draft',
  'archived',
  'domain_not_allowed',
  'outdated',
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
 * Reviews `userIds` before a deployment (100 per request).
 * `review` is null while it runs or after an error.
 */
export function useReadiness(
  userIds: number[] | null,
  channel: 'gmail' | 'install',
): { review: Readiness | null; error: string | null } {
  const [review, setReview] = useState<Readiness | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReview(null);
    setError(null);
    if (!userIds) return undefined;
    let alive = true;

    void (async () => {
      const sum: Readiness = { people: [], ready: 0, warnings: 0, errors: 0 };
      try {
        let offset: number | null = 0;
        while (offset !== null) {
          const page: ReadinessPage = await apiCall<ReadinessPage>('/admin/readiness', {
            method: 'POST',
            body: { user_ids: userIds, channel, offset },
          });
          if (!alive) return;
          sum.people.push(...page.people);
          sum.ready += page.ready;
          sum.warnings += page.warnings;
          sum.errors += page.errors;
          offset = page.next_offset;
        }
        sum.people.sort((a, b) => Number(hasErrors(b)) - Number(hasErrors(a)));
        setReview(sum);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      alive = false;
    };
  }, [userIds, channel]);

  return { review, error };
}
