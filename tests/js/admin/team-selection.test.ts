import { describe, expect, it } from 'vitest';
import { commonIssues, type ReadinessPerson } from '@admin/pages/team/readiness';
import {
  isSelected,
  NOBODY,
  pageState,
  refreshPeople,
  selectedCount,
  setMany,
  toggle,
  type Selection,
} from '@admin/pages/team/selection';
import { targetBody, targetSize } from '@admin/pages/team/target';
import type { TeamRow } from '@admin/pages/team/types';

const row = (id: number): TeamRow => ({ id }) as TeamRow;
const page = [row(1), row(2), row(3)];

describe('team selection', () => {
  it('ticks people one by one across pages', () => {
    const first = toggle(setMany(NOBODY, page, true), row(2));
    const both = toggle(first, row(60));
    expect(selectedCount(both, 2000)).toBe(3);
    expect(pageState(both, page)).toBe('some');
    expect(pageState(setMany(both, page, true), page)).toBe('all');
    expect(pageState(NOBODY, page)).toBe('none');
  });

  it('selects every result, minus the ones unticked since', () => {
    const all: Selection = { mode: 'all', except: new Set() };
    const some = toggle(all, row(2));
    expect(selectedCount(some, 2000)).toBe(1999);
    expect(isSelected(some, 2)).toBe(false);
    // Somebody on a page that was never loaded.
    expect(isSelected(some, 1500)).toBe(true);
    expect(selectedCount(toggle(some, row(2)), 2000)).toBe(2000);
  });

  it('keeps the ticked people as they are now', () => {
    const picked = toggle(NOBODY, row(1));
    const fresh = { ...row(1), status: 'up_to_date' } as TeamRow;
    const next = refreshPeople(picked, [fresh]);
    expect(next.mode === 'some' && next.people.get(1)).toBe(fresh);
    expect(refreshPeople(picked, [row(9)])).toBe(picked);
  });

  it('sends ids for people picked by hand and a reference for whole results', () => {
    expect(targetBody({ kind: 'people', ids: [4, 5] })).toEqual({ user_ids: [4, 5] });
    const all = { kind: 'selection', selection: 'abc', total: 2000 } as const;
    expect(targetBody(all)).toEqual({ selection: 'abc' });
    expect(targetSize(all)).toBe(2000);
  });
});

describe('commonIssues', () => {
  it('counts people by problem, the most common first', () => {
    const person = (id: number, ...codes: string[]): ReadinessPerson =>
      ({
        user_id: id,
        issues: codes.map((code) => ({ code, level: 'error', message: `It has ${code}` })),
      }) as unknown as ReadinessPerson;
    const issues = commonIssues([person(1, 'a'), person(2, 'a', 'b'), person(3, 'a')], 'error');
    expect(issues.map((i) => [i.message, i.people])).toEqual([
      ['It has a', 3],
      ['It has b', 1],
    ]);
    expect(commonIssues([person(1, 'a')], 'warning')).toEqual([]);
  });
});
