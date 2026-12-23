import { parseUtc } from '@shared/relativeTime';

/** Days before the daily cleanup deletes a trashed row for good (`VersionHistory::TRASH_DAYS`). */
const TRASH_DAYS = 30;

/** Days until the row is deleted for good (at least 1: the cleanup runs once a day). */
export function daysLeft(deletedAt: string | null | undefined, now: Date = new Date()): number {
  const date = parseUtc(deletedAt);
  if (!date) return TRASH_DAYS;
  const passed = Math.floor((now.getTime() - date.getTime()) / 86_400_000);
  return Math.min(TRASH_DAYS, Math.max(1, TRASH_DAYS - passed));
}
