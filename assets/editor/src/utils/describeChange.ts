import type { SaveConflict } from '@/stores/persistenceStore';
import { __ } from '@/i18n/helpers';
import { relativeTime } from '@shared/relativeTime';

/** Who saved the newer version and when, as a sentence. */
export function describeChange(
  change: Pick<SaveConflict, 'changedBy' | 'changedAt'>,
  locale?: string,
): string {
  const when = relativeTime(change.changedAt, locale);
  if (change.changedBy?.is_you) {
    return __('You saved it in another window or device (%s).', when);
  }
  return change.changedBy
    ? __('%1$s saved it (%2$s).', change.changedBy.name, when)
    : __('It was saved somewhere else (%s).', when);
}
