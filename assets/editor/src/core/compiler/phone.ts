/**
 * What a phone number typed by a person dials.
 *
 * People write numbers the way they print them: "+34 910 555 210 ext.
 * 12", "+44 (0)20 7946 0018", "910 555 210 / 655 210 480". The visible
 * text always stays as typed; these helpers only derive the number
 * behind the `tel:` / `wa.me` link.
 *
 * Portable by design (ported to PHP): ASCII digits, a fixed list of
 * extension words, no lookbehind.
 */

/**
 * Extension marker followed by its digits. The marker must come after a
 * space, a digit or punctuation, so "Max 12" or "Fax: 910…" never match.
 */
const EXTENSION =
  /(^|[\s\d.,;:()-])(?:extension|extensión|ext|x|interno|int|anexo|anx|ramal|poste|durchwahl|dw|#)\.?:?\s*\d/iu;

/** Text between two numbers: "/", ",", ";", "|", "·" or a word. */
const NUMBER_SEPARATOR = /\s*(?:[/,;|·•]|\s(?:o|or|ou|oder|y|e|and|und|et)\s)\s*/iu;

/** Fewer digits than this is part of a number ("089 / 123 456"), not one of its own. */
const MIN_NUMBER_DIGITS = 7;

function digitCount(text: string): number {
  return text.replace(/[^0-9]/g, '').length;
}

/**
 * The first number in `value`, without its extension, as typed.
 *
 * - **Extension** ("ext. 12", "x12", "int. 12", "anexo 12") is dropped
 *   from the number that is dialled. RFC 3966 has `;ext=12`, but iOS
 *   dials the digits after it as part of the number and Android's
 *   dialler turns the letters into keypad digits ("ext" → 398), so the
 *   standard form calls a wrong number. Without it the call reaches the
 *   switchboard and the recipient reads the extension in the signature.
 * - **Two numbers** ("910 555 210 / 655 210 480"): the first one.
 */
export function firstNumber(value: string): string {
  let text = value;
  const ext = EXTENSION.exec(text);
  if (ext) {
    const start = ext.index + (ext[1] ?? '').length;
    text = text.slice(0, start);
  }
  if (digitCount(text) === 0) return '';

  let first = '';
  for (const part of text.split(NUMBER_SEPARATOR)) {
    first += `${first === '' ? '' : ' '}${part}`;
    if (digitCount(first) >= MIN_NUMBER_DIGITS) return first;
  }
  return first;
}

/** Whether the number starts with a country code: `+34…` or `0034…`. */
export function hasCountryCode(number: string): boolean {
  const compact = number.replace(/[^0-9+]/g, '');
  return compact.startsWith('+') || compact.startsWith('00');
}

/**
 * Digits to dial for the first number of `value`, with its leading `+`:
 * "+44 (0)20 7946 0018 x3" → `+442079460018`. The "(0)" trunk prefix is
 * only dialled inside the country, so it is dropped after a country
 * code. '' when there is no number.
 */
export function dialDigits(value: string): string {
  let number = firstNumber(value);
  if (number === '') return '';
  if (hasCountryCode(number)) number = number.replace(/\(\s*0\s*\)/g, ' ');
  const compact = number.replace(/[^0-9+]/g, '');
  const digits = compact.replace(/\+/g, '');
  return compact.startsWith('+') ? `+${digits}` : digits;
}

/** Digits for `https://wa.me/<digits>`: no `+`, no `00` prefix. */
export function whatsappDigits(value: string): string {
  return dialDigits(value).replace(/^\+/, '').replace(/^00/, '');
}

/**
 * Whether a WhatsApp number can be opened from anywhere. wa.me only
 * understands international numbers; without a `+` / `00` a number of
 * 11 or more digits that does not start with 0 is taken as one (a
 * country code typed without its plus sign).
 */
export function isInternationalNumber(value: string): boolean {
  const number = firstNumber(value);
  if (number === '' || hasCountryCode(number)) return true;
  const digits = dialDigits(value);
  return digits.length >= 11 && !digits.startsWith('0');
}
