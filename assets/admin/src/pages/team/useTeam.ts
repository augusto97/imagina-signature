import { useCallback, useEffect, useRef, useState } from 'react';
import { apiCall } from '@admin/api';
import { isStateFilter } from './model';
import type { TeamResponse, TeamStateFilter } from './types';

export const PER_PAGE = 50;

/** What decides who is in the list. */
export interface TeamFilter {
  search: string;
  group: number;
  state: TeamStateFilter;
}

/** Filters in the address (`&state=gmail_failed`): links from other pages, reloading and going back keep them. */
export function filterFromUrl(): TeamFilter {
  const params = new URLSearchParams(window.location.search);
  const state = params.get('state');
  return {
    search: params.get('search') ?? '',
    group: Math.max(0, Math.trunc(Number(params.get('group')) || 0)),
    state: isStateFilter(state) ? state : 'all',
  };
}

function filterToUrl(filter: TeamFilter): void {
  const url = new URL(window.location.href);
  const set = (key: string, value: string): void =>
    value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
  set('search', filter.search);
  set('group', filter.group > 0 ? String(filter.group) : '');
  set('state', filter.state === 'all' ? '' : filter.state);
  // One-off: `profile` opens a dialog.
  url.searchParams.delete('profile');
  window.history.replaceState(window.history.state, '', url);
}

/** One page of `GET /admin/team`; the last page loaded stays while the next one arrives. */
export function useTeam(
  filter: TeamFilter,
  page: number,
): {
  data: TeamResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
} {
  const [data, setData] = useState<TeamResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const first = useRef(true);
  const { search, group, state } = filter;

  useEffect(() => {
    // The address is already right on the first one.
    if (!first.current) filterToUrl({ search, group, state });
    first.current = false;
  }, [search, group, state]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(PER_PAGE),
      state,
    });
    if (search) params.set('search', search);
    if (group > 0) params.set('group', String(group));

    apiCall<TeamResponse>(`/admin/team?${params.toString()}`)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setError(null);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [search, group, state, page, reload]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);
  return { data, loading, error, refresh };
}
