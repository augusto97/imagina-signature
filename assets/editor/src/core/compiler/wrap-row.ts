import { inlineStyle } from './css';
import { endSide, type Direction } from './direction';

/** One item of a {@link wrapRow}. */
export interface RowItem {
  html: string;
  /** Space to the next item, in px (0 for the last one). */
  gap?: number;
}

/**
 * A row of items that sits on one line while there is room and wraps
 * on a phone — without media queries, which most signature hosts drop.
 *
 * Every item is a `<div style="display:inline-block">`; Outlook on
 * Windows, which has no inline-block, gets one ghost table cell per
 * item inside `<!--[if mso]>` comments. The returned markup goes inside
 * a cell with `font-size:0;line-height:0` ({@link WRAP_CELL_STYLE}), so
 * no stray gap appears between the items.
 */
export function wrapRow(items: readonly RowItem[], dir?: Direction): string {
  const side = `padding-${endSide(dir)}`;
  const cell = (gap: number | undefined): string => {
    const style = gap ? ` style="${side}:${gap}px"` : '';
    return `<td valign="middle"${style}>`;
  };
  const parts = items.map((item, i) => {
    const open =
      i === 0
        ? `<!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${cell(item.gap)}<![endif]-->`
        : `<!--[if mso]></td>${cell(item.gap)}<![endif]-->`;
    const style = inlineStyle({
      display: 'inline-block',
      'vertical-align': 'middle',
      [side]: item.gap ? `${item.gap}px` : undefined,
    });
    return `${open}<div style="${style}">${item.html}</div>`;
  });
  return `${parts.join('')}<!--[if mso]></td></tr></table><![endif]-->`;
}

/** Style of the cell a {@link wrapRow} sits in. */
export const WRAP_CELL_STYLE = { 'font-size': 0, 'line-height': 0 } as const;
