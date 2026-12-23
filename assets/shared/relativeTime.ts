/**
 * Dates of the REST API ("Y-m-d H:i:s", UTC) as text people read:
 * "5 minutes ago", "yesterday", in the user's WordPress language.
 */

/** Largest unit first; a value is shown in the first unit it fills. */
const UNITS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** The date behind an API timestamp (always UTC), or null when it isn't one. */
export function parseUtc(value: string | null | undefined): Date | null {
  if (typeof value !== 'string' || value === '') return null;
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(' ', 'T')}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** BCP 47 tag of a WordPress locale (`es_ES`, `de_DE_formal`); undefined = the browser's. */
export function localeTag(wpLocale: string | undefined): string | undefined {
  const match = /^([a-z]{2,3})(?:[_-]([A-Za-z]{2}))?(?:[_-]|$)/.exec(wpLocale ?? '');
  if (!match) return undefined;
  return match[2] ? `${match[1]}-${match[2].toUpperCase()}` : match[1];
}

/** "5 minutes ago". Clocks that disagree never produce "in 3 seconds". */
export function relativeTime(
  value: string | null | undefined,
  wpLocale?: string,
  now: Date = new Date(),
): string {
  const date = parseUtc(value);
  if (!date) return '';
  const format = new Intl.RelativeTimeFormat(localeTag(wpLocale), { numeric: 'auto' });
  const seconds = Math.max(0, Math.round((now.getTime() - date.getTime()) / 1000));
  for (const [unit, size] of UNITS) {
    if (seconds >= size) return format.format(-Math.floor(seconds / size), unit);
  }
  return format.format(0, 'second');
}

/** Full date and time in the user's time zone. */
export function absoluteTime(value: string | null | undefined, wpLocale?: string): string {
  const date = parseUtc(value);
  return date
    ? date.toLocaleString(localeTag(wpLocale), { dateStyle: 'medium', timeStyle: 'short' })
    : '';
}
