import { isInternalVariable, replaceVariables } from './variables';

/**
 * The blank-field rule: what happens around a `{{variable}}` that
 * resolves to nothing (an employee without a mobile number, a brand kit
 * without a tagline).
 *
 * One rule, used by the compiler (rich text, buttons, captions, contact
 * values, the compliance footer), the canvas "Show data" view and the
 * plain-text rendition. It is ported 1:1 to PHP, so it is written as
 * plain scans over a list of cells: the only Unicode-aware test is "is
 * this code point a letter, mark or digit" (`\p{L}\p{M}\p{N}`), every
 * other decision looks at single characters and at a one-letter class.
 *
 * **Text without a blank variable is returned byte for byte** — what a
 * user typed is never touched.
 *
 * Otherwise, in this order:
 *
 *  1. **Links** (HTML only). A link whose URL resolves to nothing (see
 *     {@link isBlankUrl}) is not shipped. If the URL came from a
 *     variable the link disappears with its text, exactly like a blank
 *     variable — unless the text itself shows a filled variable (a
 *     company name linked to a missing website), which then stays as
 *     plain text. A link typed as `#` / `https://` keeps its text and
 *     loses the link.
 *  2. **Lines.** The text is handled line by line: `<br>`, a block tag
 *     (`<p>`…) or a newline ends a line.
 *  3. **Brackets and quotes** — `() [] “” „“ «» ‹› ""` — are cleaned
 *     like a small line of their own and vanish when nothing is left
 *     inside. Apostrophes are not quotes.
 *  4. **Fields.** A line is split into fields at its separators:
 *      - `· • ∙ ‧ ◦ ● ▪ ■ ◆ | ¦ / \ - – — ― → › »` and `, ;` — only where they
 *        separate, i.e. next to a space, a variable or the end of the
 *        line (`24/7`, `co-founder` and `1,000` are text);
 *      - one connector word (`at`, `in`, `en`, `de`, `y`, `bei`… see
 *        {@link CONNECTORS}) or `& + @`, when it is ALL there is between
 *        two variables and one of the two is blank.
 *  5. In each field a blank variable is removed together with its
 *     **label**: the text right before it (since the last sentence,
 *     ≤ 40 characters) when it ends in `:`, or a short abbreviation
 *     (`Tel.`, `Ext.`). Left-over double spaces are closed.
 *  6. A field that had a blank variable and has no letter, digit or
 *     variable left is **dropped with ONE of its separators**: the
 *     weaker of the two around it (word < comma < symbol), the one
 *     before it on a tie, the one after it for the first field (also
 *     when only a bullet stands before it).
 *  7. A line left without any letter, digit or variable is dropped with
 *     its line break / paragraph. Formatting tags left empty go too.
 *  8. Nothing readable left in the whole text → `''`: the caller leaves
 *     the block out, spacing included.
 */
export type BlankFieldMode = 'html' | 'text';

/** Characters that separate two fields on a line. */
const SEPARATORS = '·•∙‧◦●▪■◆|¦/\\-–—―→›»';
const COMMAS = ',;，；،、';
const STRENGTH_WORD = 1;
const STRENGTH_COMMA = 2;
const STRENGTH_SYMBOL = 3;

/**
 * Words (lower case) and symbols that only join two values: "Director
 * **at** Acme", "Madrid **y** Lisboa". Deliberately short: a phrase
 * ("en el departamento de") is the author's own text and stays.
 */
export const CONNECTORS: ReadonlySet<string> = new Set([
  '&',
  '+',
  '@',
  // English
  'and',
  'at',
  'for',
  'from',
  'in',
  'of',
  'or',
  'with',
  // Spanish / Portuguese / Italian / French / Catalan
  'a',
  'al',
  'chez',
  'con',
  'da',
  'de',
  'del',
  'di',
  'do',
  'du',
  'e',
  'em',
  'en',
  'et',
  'i',
  'na',
  'no',
  'o',
  'ou',
  'para',
  'por',
  'pour',
  'presso',
  'u',
  'y',
  // German / Dutch
  'bei',
  'bij',
  'für',
  'im',
  'und',
  'van',
  'von',
]);

/** Longest label (in characters, `:` included) removed with its variable. */
const LABEL_MAX = 40;
/** Longest abbreviation (letters before the `.`) treated as a label. */
const ABBREVIATION_MAX = 4;

const OPENERS: Readonly<Record<string, string>> = {
  '(': ')',
  '[': ']',
  '“': '”',
  '„': '“”',
  '«': '»',
  '‹': '›',
  '"': '"',
};
/** Punctuation that sticks to the word before it. */
const CLOSING_PUNCTUATION = '.,;:!?…';
const SENTENCE_END = '.!?';

/** Tags that format text inside a line; every other tag ends the line. */
const INLINE_TAGS: ReadonlySet<string> = new Set([
  'a',
  'abbr',
  'b',
  'bdi',
  'bdo',
  'big',
  'cite',
  'code',
  'del',
  'em',
  'font',
  'i',
  'ins',
  'mark',
  'q',
  's',
  'small',
  'span',
  'strike',
  'strong',
  'sub',
  'sup',
  'u',
]);
/** Blocks removed together with the only line they hold. */
const REMOVABLE_BLOCKS: ReadonlySet<string> = new Set([
  'p',
  'div',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);

/** Character references that matter to the rule; the others are "other text". */
const ENTITIES: Readonly<Record<string, string>> = {
  '&nbsp;': ' ',
  '&#160;': ' ',
  '&middot;': '·',
  '&#183;': '·',
  '&bull;': '•',
  '&#8226;': '•',
  '&ndash;': '–',
  '&#8211;': '–',
  '&mdash;': '—',
  '&#8212;': '—',
  '&#124;': '|',
  '&amp;': '&',
  '&#038;': '&',
  '&quot;': '"',
  '&#34;': '"',
  '&ldquo;': '“',
  '&#8220;': '“',
  '&rdquo;': '”',
  '&#8221;': '”',
  '&laquo;': '«',
  '&raquo;': '»',
};

/**
 * Cell classes:
 *  `T` formatting tag · `N` line end (break, block tag, newline) ·
 *  `V` variable with a value, unknown variable, image or a bracket
 *  group with content · `B` blank variable · `L` letter / digit ·
 *  `s` space · `p` separator symbol · `c` comma · `x` anything else.
 */
type CellClass = 'T' | 'N' | 'V' | 'B' | 'L' | 's' | 'p' | 'c' | 'x';

interface Cell {
  cls: CellClass;
  /** Source text, emitted verbatim when the cell is kept. */
  src: string;
  /** The character the cell stands for ('' for tags and variables). */
  char: string;
  /** Lower-case tag name (`T` / `N` tags), or the variable name. */
  name: string;
}

const HTML_CELL = /<[^>]*>|\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}|&[a-zA-Z0-9#]+;|[\s\S]/gu;
const TEXT_CELL = /\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}|\r?\n|[\s\S]/gu;
const LETTER = /^[\p{L}\p{M}\p{N}]$/u;
const TAG_NAME = /^<\/?\s*([a-zA-Z][a-zA-Z0-9]*)/;
const TOKEN_NAME = /^\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}$/;

/** Whether variable `name` is defined but has no visible value. */
export function isBlankVariable(name: string, variables: Record<string, string>): boolean {
  if (!Object.prototype.hasOwnProperty.call(variables, name)) return false;
  return String(variables[name] ?? '').trim() === '';
}

/** Names of the variables of `text` that are blank. */
function blankTokenNames(text: string, variables: Record<string, string>): string[] {
  const names: string[] = [];
  for (const match of text.matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g)) {
    if (match[1] && isBlankVariable(match[1], variables)) names.push(match[1]);
  }
  return names;
}

/** Whether `text` contains at least one variable without a value. */
export function hasBlankVariables(text: string, variables: Record<string, string>): boolean {
  return text.includes('{{') && blankTokenNames(text, variables).length > 0;
}

/**
 * Whether a URL leads nowhere once its variables are filled in: empty,
 * `#`, only a protocol (`https://`, `mailto:`, `tel:`), or one whose
 * last part is a blank variable (`https://wa.me/{{mobile}}`,
 * `https://linkedin.com/in/{{linkedin_user}}`).
 */
export function isBlankUrl(url: string, variables: Record<string, string>): boolean {
  const raw = String(url ?? '').trim();
  const resolved = replaceVariables(raw, variables).text.trim();
  if (resolved === '' || resolved === '#') return true;
  if (/^(?:https?:)?\/*$/i.test(resolved)) return true;
  if (/^(?:mailto|tel|sms|callto):\/*(?:\?.*)?$/i.test(resolved)) return true;
  const tail = /[/:@]\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}\/?$/.exec(raw);
  return tail !== null && isBlankVariable(tail[1]!, variables);
}

/**
 * Whether a URL should be left out: {@link isBlankUrl} for a field that
 * was filled in. An absent link ('' in the schema) is simply "no link".
 */
export function isBrokenLink(url: string, variables: Record<string, string>): boolean {
  return String(url ?? '').trim() !== '' && isBlankUrl(url, variables);
}

/**
 * Whether `text` shows data of its own: a variable with a value that is
 * not one of the plugin's internal ones (`{{imgsig_assets_url}}`). Used
 * to keep content whose link is missing (a company logo without a
 * company website).
 */
export function showsFilledVariable(text: string, variables: Record<string, string>): boolean {
  for (const match of text.matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g)) {
    const name = match[1]!;
    if (!isInternalVariable(name) && !isBlankVariable(name, variables)) return true;
  }
  return false;
}

export interface CleanResult {
  /** The text without the debris of its blank variables (tokens with a value stay). */
  text: string;
  /** Links typed without an address (`#`, `https://`) that were unlinked. */
  deadLinks: number;
}

/**
 * Applies the rule (see the module docs) to `source`. Tokens that have
 * a value — and unknown ones — stay as written for the substitution
 * pass.
 */
export function cleanBlankFields(
  source: string,
  variables: Record<string, string>,
  mode: BlankFieldMode,
): CleanResult {
  const text = String(source ?? '');
  const hasLinks = mode === 'html' && /<a[\s>]/i.test(text);
  if (!hasLinks && !hasBlankVariables(text, variables)) return { text, deadLinks: 0 };

  let cells = tokenize(text, variables, mode);
  let deadLinks = 0;
  if (hasLinks) {
    const links = resolveLinks(cells, variables);
    cells = links.cells;
    deadLinks = links.deadLinks;
  }
  if (!cells.some((cell) => cell.cls === 'B')) {
    // Nothing blank: at most a dead link was unwrapped.
    return { text: join(cells), deadLinks };
  }

  const out = cleanLines(cells);
  if (!out.some(isContent)) return { text: '', deadLinks };
  return { text: mode === 'html' ? dropEmptyTags(join(out)) : join(out), deadLinks };
}

/** Single-line convenience for labels, captions and alt texts. */
export function cleanBlankText(source: string, variables: Record<string, string>): string {
  return cleanBlankFields(source, variables, 'text').text;
}

// ---------------------------------------------------------------------------
// Cells
// ---------------------------------------------------------------------------

function isContent(cell: Cell): boolean {
  return cell.cls === 'L' || cell.cls === 'V';
}

function join(cells: readonly Cell[]): string {
  return cells.map((cell) => cell.src).join('');
}

function tokenize(
  text: string,
  variables: Record<string, string>,
  mode: BlankFieldMode,
): Cell[] {
  const cells: Cell[] = [];
  for (const match of text.matchAll(mode === 'html' ? HTML_CELL : TEXT_CELL)) {
    cells.push(cellOf(match[0], variables, mode));
  }
  return cells;
}

function cellOf(src: string, variables: Record<string, string>, mode: BlankFieldMode): Cell {
  const token = TOKEN_NAME.exec(src);
  if (token) {
    const name = token[1]!;
    return { cls: isBlankVariable(name, variables) ? 'B' : 'V', src, char: '', name };
  }
  if (mode === 'html' && src.length > 1 && src.startsWith('<')) {
    const name = (TAG_NAME.exec(src)?.[1] ?? '').toLowerCase();
    if (name === 'img') return { cls: 'V', src, char: '', name };
    if (name === '' || INLINE_TAGS.has(name)) return { cls: 'T', src, char: '', name };
    return { cls: 'N', src, char: '', name };
  }
  if (mode === 'text' && (src === '\n' || src === '\r\n')) {
    return { cls: 'N', src, char: '', name: 'br' };
  }
  const char = mode === 'html' && src.length > 1 && src.startsWith('&') ? (ENTITIES[src] ?? '') : src;
  return { cls: charClass(char), src, char, name: '' };
}

function charClass(char: string): CellClass {
  if (char === '') return 'x';
  if (LETTER.test(char)) return 'L';
  if (' \t\n\r\f\u00a0'.includes(char)) return 's';
  if (SEPARATORS.includes(char)) return 'p';
  if (COMMAS.includes(char)) return 'c';
  return 'x';
}

// ---------------------------------------------------------------------------
// 1. Links
// ---------------------------------------------------------------------------

function resolveLinks(
  cells: readonly Cell[],
  variables: Record<string, string>,
): { cells: Cell[]; deadLinks: number } {
  const out: Cell[] = [];
  let deadLinks = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]!;
    if (cell.cls !== 'T' || cell.name !== 'a' || cell.src.startsWith('</')) {
      out.push(cell);
      continue;
    }
    const href = hrefOf(cell.src);
    let end = i + 1;
    while (end < cells.length && !(cells[end]!.name === 'a' && cells[end]!.src.startsWith('</'))) {
      end++;
    }
    if (href === null || end === cells.length || !isBlankUrl(href, variables)) {
      out.push(cell);
      continue;
    }
    const inner = cells.slice(i + 1, end);
    if (!href.includes('{{')) {
      deadLinks++;
      out.push(...inner);
    } else if (inner.some((c) => c.cls === 'V' && c.name !== 'img' && !isInternalVariable(c.name))) {
      out.push(...inner);
    } else {
      out.push({ cls: 'B', src: '', char: '', name: '' });
    }
    i = end;
  }
  return { cells: out, deadLinks };
}

/** Decoded `href` of an `<a …>` tag, or null when it has none. */
function hrefOf(tag: string): string | null {
  const m = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  if (!m) return null;
  return (m[1] ?? m[2] ?? '').replace(/&amp;/g, '&');
}

// ---------------------------------------------------------------------------
// 2 + 7. Lines
// ---------------------------------------------------------------------------

/** Cleans every line and removes the ones that were only blank variables. */
function cleanLines(cells: readonly Cell[]): Cell[] {
  // `ends[i]` is the line end after `lines[i]`; there is one line more.
  const lines: Cell[][] = [[]];
  const ends: Cell[] = [];
  for (const cell of cells) {
    if (cell.cls === 'N') {
      ends.push(cell);
      lines.push([]);
    } else {
      lines[lines.length - 1]!.push(cell);
    }
  }

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.some((cell) => cell.cls === 'B')) {
      i++;
      continue;
    }
    const cleaned = cleanSequence(line);
    if (cleaned.some(isContent)) {
      lines[i] = cleaned;
      i++;
      continue;
    }

    // Nothing left: only formatting tags stay (they may close later).
    const tags = cleaned.filter((cell) => cell.cls === 'T');
    const before = ends[i - 1];
    const after = ends[i];
    if (after && after.name === 'br') {
      ends.splice(i, 1);
      lines.splice(i, 2, [...tags, ...lines[i + 1]!]);
    } else if (before && before.name === 'br') {
      ends.splice(i - 1, 1);
      lines.splice(i - 1, 2, [...lines[i - 1]!, ...tags]);
    } else if (before && after && isBlockPair(before, after)) {
      ends.splice(i - 1, 2);
      lines.splice(i - 1, 3, [...lines[i - 1]!, ...tags, ...lines[i + 1]!]);
    } else {
      lines[i] = tags;
      i++;
    }
  }

  const out: Cell[] = [];
  lines.forEach((line, index) => {
    out.push(...line);
    if (index < ends.length) out.push(ends[index]!);
  });
  return out;
}

function isBlockPair(open: Cell, close: Cell): boolean {
  return (
    open.name === close.name &&
    REMOVABLE_BLOCKS.has(open.name) &&
    !open.src.startsWith('</') &&
    close.src.startsWith('</')
  );
}

// ---------------------------------------------------------------------------
// 3–6. One line
// ---------------------------------------------------------------------------

/**
 * Cleans one line (or the inside of a bracket pair). The result never
 * contains a `B` cell; formatting tags are always kept.
 */
function cleanSequence(input: readonly Cell[]): Cell[] {
  const cells = foldBrackets(input);
  if (!cells.some((cell) => cell.cls === 'B')) return cells;

  // Formatting tags are transparent: work on the other cells only.
  const seq: number[] = [];
  cells.forEach((cell, index) => {
    if (cell.cls !== 'T') seq.push(index);
  });
  const at = (k: number): Cell => cells[seq[k]!]!;
  const n = seq.length;
  const removed = new Array<boolean>(n).fill(false);

  const strength = separatorStrengths(n, at);

  // Fields and the separators between them, as [from, to) ranges.
  const fields: Array<{ from: number; to: number; blank: boolean }> = [];
  const separators: Array<{ from: number; to: number; strength: number }> = [];
  let from = 0;
  for (let k = 0; k <= n; k++) {
    if (k < n && strength[k] === 0) continue;
    fields.push({ from, to: k, blank: false });
    if (k === n) break;
    let to = k;
    let weight = 0;
    while (to < n && strength[to]! > 0) {
      weight = Math.max(weight, strength[to]!);
      to++;
    }
    separators.push({ from: k, to, strength: weight });
    from = to;
    k = to - 1;
    if (to === n) {
      fields.push({ from: n, to: n, blank: false });
      break;
    }
  }

  for (const field of fields) cleanField(field, at, removed);

  // Drop the blank fields, each with one separator.
  for (let f = 0; f < fields.length; ) {
    if (!fields[f]!.blank || fields.length === 1) {
      f++;
      continue;
    }
    const before = separators[f - 1];
    const after = separators[f];
    // Nothing but a bullet before it ("• {{x}} • {{a}}"): it counts as first.
    const first = f === 0 || (f === 1 && fields[0]!.from === fields[0]!.to);
    const dropAfter =
      !before || (after !== undefined && (first || after.strength < before.strength));
    const separator = dropAfter ? after! : before;
    for (let k = separator.from; k < separator.to; k++) removed[k] = true;
    separators.splice(dropAfter ? f : f - 1, 1);
    fields.splice(f, 1);
  }

  const keep = new Set<number>();
  for (let k = 0; k < n; k++) if (!removed[k]) keep.add(seq[k]!);
  return cells.filter((cell, index) => cell.cls === 'T' || keep.has(index));
}

/**
 * Replaces every bracket / quote pair by one cell: `B` when nothing is
 * left inside after cleaning it, otherwise `V` (opaque content). An
 * unmatched bracket is ordinary text.
 */
function foldBrackets(input: readonly Cell[]): Cell[] {
  interface Frame {
    open: Cell | null;
    closers: string;
    items: Cell[];
  }
  const stack: Frame[] = [{ open: null, closers: '', items: [] }];
  for (const cell of input) {
    const top = stack[stack.length - 1]!;
    if (cell.char !== '' && top.open && top.closers.includes(cell.char)) {
      stack.pop();
      stack[stack.length - 1]!.items.push(...foldGroup(top.open, top.items, cell));
    } else if (cell.char !== '' && OPENERS[cell.char] !== undefined) {
      stack.push({ open: cell, closers: OPENERS[cell.char]!, items: [] });
    } else {
      top.items.push(cell);
    }
  }
  while (stack.length > 1) {
    const frame = stack.pop()!;
    stack[stack.length - 1]!.items.push({ ...frame.open!, cls: 'x' }, ...frame.items);
  }
  return stack[0]!.items;
}

function foldGroup(open: Cell, items: Cell[], close: Cell): Cell[] {
  const hasBlank = items.some((cell) => cell.cls === 'B');
  const inner = hasBlank ? cleanSequence(items) : items;
  if (hasBlank && !inner.some(isContent)) {
    return [
      { cls: 'B', src: '', char: '', name: '' },
      ...inner.filter((cell) => cell.cls === 'T'),
    ];
  }
  const src = open.src + join(inner) + close.src;
  // Brackets around plain punctuation ("(!)") stay ordinary text.
  return [{ cls: inner.some(isContent) ? 'V' : 'x', src, char: '', name: '' }];
}

/** Per cell, the strength of the separator it belongs to (0 = field text). */
function separatorStrengths(n: number, at: (k: number) => Cell): number[] {
  const strength = new Array<number>(n).fill(0);
  const loose = (k: number): boolean => k < 0 || k >= n || 'sVB'.includes(at(k).cls);

  for (let k = 0; k < n; k++) {
    const cls = at(k).cls;
    if (cls === 'p' && (loose(k - 1) || loose(k + 1))) strength[k] = STRENGTH_SYMBOL;
    if (cls === 'c' && loose(k + 1)) strength[k] = STRENGTH_COMMA;
  }

  // Connector words: the only text between two variables, one blank.
  let previous = -1;
  for (let k = 0; k < n; k++) {
    if (at(k).cls !== 'V' && at(k).cls !== 'B') continue;
    if (previous >= 0 && (at(previous).cls === 'B' || at(k).cls === 'B') && k - previous > 2) {
      let word = '';
      for (let j = previous + 1; j < k; j++) word += at(j).cls === 's' ? ' ' : at(j).char;
      const spaced = word.startsWith(' ') && word.endsWith(' ');
      if (spaced && CONNECTORS.has(word.trim().toLowerCase())) {
        for (let j = previous + 1; j < k; j++) strength[j] = STRENGTH_WORD;
      }
    }
    previous = k;
  }

  // The spaces around a separator belong to it.
  for (let k = 1; k < n; k++) {
    if (at(k).cls === 's' && strength[k] === 0) strength[k] = strength[k - 1]!;
  }
  for (let k = n - 2; k >= 0; k--) {
    if (at(k).cls === 's' && strength[k] === 0) strength[k] = strength[k + 1]!;
  }
  return strength;
}

/** Steps 5 and 6 for one field: removes blank variables, flags empty fields. */
function cleanField(
  field: { from: number; to: number; blank: boolean },
  at: (k: number) => Cell,
  removed: boolean[],
): void {
  let touched = false;
  for (let k = field.from; k < field.to; k++) {
    if (at(k).cls !== 'B') continue;
    touched = true;
    removed[k] = true;
    for (let j = labelStart(field.from, k, at); j < k; j++) removed[j] = true;
  }
  if (!touched) return;

  let content = false;
  for (let k = field.from; k < field.to; k++) {
    if (!removed[k] && isContent(at(k))) content = true;
  }
  if (!content) {
    field.blank = true;
    for (let k = field.from; k < field.to; k++) removed[k] = true;
    return;
  }

  // Close the gap each removal left.
  for (let k = field.from; k < field.to; k++) {
    if (!removed[k]) continue;
    let after = k;
    while (after < field.to && removed[after]) after++;
    const before = k - 1;
    const atStart = before < field.from;
    const atEnd = after >= field.to;
    const spaceBefore = !atStart && at(before).cls === 's';
    const spaceAfter = !atEnd && at(after).cls === 's';
    const sticks = !atEnd && at(after).char !== '' && CLOSING_PUNCTUATION.includes(at(after).char);
    if (spaceAfter && (atStart || spaceBefore)) {
      for (let j = after; j < field.to && at(j).cls === 's'; j++) removed[j] = true;
    } else if (spaceBefore && (atEnd || sticks)) {
      for (let j = before; j >= field.from && at(j).cls === 's'; j--) removed[j] = true;
    }
    k = after;
  }
}

/**
 * First cell of the label right before the blank variable at `k`
 * (`k` itself when there is none): "Phone: ", "Tel. "…
 */
function labelStart(from: number, k: number, at: (k: number) => Cell): number {
  let end = k; // After the last visible character before the variable.
  while (end > from && at(end - 1).cls === 's') end--;
  if (end === from) return k;
  const last = at(end - 1).char;

  let start = end - 1;
  while (start > from && !'VB'.includes(at(start - 1).cls)) {
    // A new sentence starts here: "We are open. Phone: ".
    if (at(start).cls === 's' && SENTENCE_END.includes(at(start - 1).char || '\0')) break;
    start--;
  }
  while (start < end && at(start).cls === 's') start++;

  if (last === ':' || last === '：') return end - start <= LABEL_MAX ? start : k;
  if (last === '.') {
    let word = end - 1;
    while (word > from && at(word - 1).cls === 'L') word--;
    const letters = end - 1 - word;
    const alone = word === from || at(word - 1).cls !== 'x';
    if (letters > 0 && letters <= ABBREVIATION_MAX && alone) return word;
  }
  return k;
}

// ---------------------------------------------------------------------------
// Empty tags
// ---------------------------------------------------------------------------

const EMPTY_INLINE =
  /<(a|abbr|b|bdi|bdo|big|cite|code|del|em|font|i|ins|mark|q|s|small|span|strike|strong|sub|sup|u)(?:\s[^>]*)?><\/\1>/gi;

/** Removes formatting tags with nothing inside, innermost first. */
function dropEmptyTags(html: string): string {
  let out = html;
  for (;;) {
    const next = out.replace(EMPTY_INLINE, '');
    if (next === out) return out;
    out = next;
  }
}
