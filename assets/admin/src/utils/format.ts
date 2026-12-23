import { getConfig } from '@admin/api';
import { localeTag } from '@shared/relativeTime';

/** "2,003" / "2.003", in the user's WordPress language. */
export function formatNumber(value: number): string {
  let locale: string | undefined;
  try {
    locale = localeTag(getConfig().locale);
  } catch {
    // Outside the app (tests): the browser's.
  }
  return new Intl.NumberFormat(locale, { useGrouping: true }).format(value);
}
