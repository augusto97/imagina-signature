import { replaceVariables } from './variables';

/**
 * Right-to-left signatures (Arabic, Hebrew, Persian…).
 *
 * `dir="rtl"` on the shell table already does most of the work: columns
 * run right to left, tables and images start at the right edge. What is
 * left is what a client cannot infer:
 *
 *  - the stored default alignment is `left`, which means "at the start
 *    of the line" — {@link alignToStart};
 *  - gaps between columns / icons sit on the side of the next item —
 *    the compile functions ask {@link endSide};
 *  - phone numbers, addresses and URLs read left to right in every
 *    language, and a bare "+34 910…" would show its plus sign on the
 *    wrong end — {@link ltrText}, {@link isolateLtrVariables}.
 *
 * `right` and `center` are explicit choices and stay as they are, and
 * so do paddings and borders the user set.
 */
export type Direction = 'ltr' | 'rtl';

/** Physical side where the next item of a row is. */
export function endSide(dir: Direction | undefined): 'left' | 'right' {
  return dir === 'rtl' ? 'left' : 'right';
}

/** Physical side where a row starts. */
export function startSide(dir: Direction | undefined): 'left' | 'right' {
  return dir === 'rtl' ? 'right' : 'left';
}

/** Turns the default `left` alignment of compiled markup into `right`. */
export function alignToStart(html: string): string {
  return html.replace(/text-align:left/g, 'text-align:right').replace(/ align="left"/g, ' align="right"');
}

/**
 * Keeps left-to-right text (already-escaped HTML) in its own order
 * inside a right-to-left line. The `dir` attribute isolates it and is
 * kept by Gmail, Outlook and Apple Mail (`<bdi>` is not).
 */
export function ltrText(html: string, dir: Direction | undefined): string {
  return dir === 'rtl' ? `<span dir="ltr">${html}</span>` : html;
}

/** Whether a value is a phone number, an email address or a URL. */
export function readsLeftToRight(value: string): boolean {
  const v = value.trim();
  if (/^\+?[0-9(][0-9\s()./+-]*$/.test(v) && /[0-9]{2}/.test(v)) return true;
  if (/^[^\s@]+@[^\s@]+$/.test(v)) return true;
  return /^(?:https?:\/\/|www\.)\S+$/i.test(v);
}

/** Wraps the `{{tokens}}` of a rich text that hold such a value. */
export function isolateLtrVariables(html: string, variables: Record<string, string>): string {
  return html.replace(/<[^>]*>|\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/g, (match) => {
    if (match.startsWith('<')) return match;
    return readsLeftToRight(replaceVariables(match, variables).text) ? ltrText(match, 'rtl') : match;
  });
}
