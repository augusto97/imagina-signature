/**
 * What is ticked in the people list. Pure.
 *
 * - `some`: people ticked one by one, on any page of the same filter.
 * - `all`: every result of the filter, minus the ones unticked since.
 */

import type { TeamRow } from './types';

export type Selection =
  | { mode: 'some'; people: ReadonlyMap<number, TeamRow> }
  | { mode: 'all'; except: ReadonlySet<number> };

export const NOBODY: Selection = { mode: 'some', people: new Map() };

export function isSelected(selection: Selection, id: number): boolean {
  return selection.mode === 'all' ? !selection.except.has(id) : selection.people.has(id);
}

/** How many are ticked; `total` = results of the filter. */
export function selectedCount(selection: Selection, total: number): number {
  return selection.mode === 'all'
    ? Math.max(0, total - selection.except.size)
    : selection.people.size;
}

export function toggle(selection: Selection, row: TeamRow): Selection {
  return setMany(selection, [row], !isSelected(selection, row.id));
}

/** Ticks or unticks a page. */
export function setMany(selection: Selection, rows: TeamRow[], selected: boolean): Selection {
  if (selection.mode === 'all') {
    const except = new Set(selection.except);
    rows.forEach((row) => (selected ? except.delete(row.id) : except.add(row.id)));
    return { mode: 'all', except };
  }
  const people = new Map(selection.people);
  rows.forEach((row) => (selected ? people.set(row.id, row) : people.delete(row.id)));
  return { mode: 'some', people };
}

/** State of the "select everyone on this page" box. */
export function pageState(selection: Selection, rows: TeamRow[]): 'none' | 'some' | 'all' {
  const count = rows.filter((row) => isSelected(selection, row.id)).length;
  if (count === 0) return 'none';
  return count === rows.length ? 'all' : 'some';
}

/** The ticked people with what they look like now, after the list was loaded again. */
export function refreshPeople(selection: Selection, rows: TeamRow[]): Selection {
  if (selection.mode === 'all' || !rows.some((row) => selection.people.has(row.id))) {
    return selection;
  }
  const people = new Map(selection.people);
  rows.forEach((row) => people.has(row.id) && people.set(row.id, row));
  return { mode: 'some', people };
}
