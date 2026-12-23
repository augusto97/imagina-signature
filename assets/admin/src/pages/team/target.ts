import { apiCall } from '@admin/api';
import type { TeamSelectionResponse } from './types';

/** Who a bulk action is for. */
export type Target =
  /** People picked one by one. */
  | { kind: 'people'; ids: number[] }
  /**
   * Everyone a filter found: the server keeps the list
   * (`POST /admin/team/selection`), so it can't change halfway.
   */
  | { kind: 'selection'; selection: string; total: number };

/** The part of the request body that says who. */
export function targetBody(target: Target): { user_ids: number[] } | { selection: string } {
  return target.kind === 'people' ? { user_ids: target.ids } : { selection: target.selection };
}

export function targetSize(target: Target): number {
  return target.kind === 'people' ? target.ids.length : target.total;
}

/** Everyone who can use signatures, listed by the server right now. */
export async function everyone(): Promise<Target> {
  const { selection, total } = await apiCall<TeamSelectionResponse>('/admin/team/selection', {
    method: 'POST',
    body: { search: '', group: 0, state: 'all', exclude: [] },
  });
  return { kind: 'selection', selection, total };
}
