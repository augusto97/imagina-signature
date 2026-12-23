import type { ContactRowBlock } from '@/core/schema/blocks';
import { __ } from '@/i18n/helpers';
import { getAssetsBaseUrl, iconUrl } from '@/core/compiler/assets';
import {
  attr,
  escapeHtml,
  fontStack,
  fontWeight,
  inlineStyle,
  num,
  paddingCss,
  px,
  safeColor,
  type StyleDeclarations,
} from '@/core/compiler/css';
import { ltrText } from '@/core/compiler/direction';
import { iconAltStyle } from '@/core/compiler/icon-alt';
import { blockLabel, checkContrast, markerAttr, report } from '@/core/compiler/issues';
import { WRAP_CELL_STYLE, wrapRow } from '@/core/compiler/wrap-row';
import type { CompileContext } from '../registry';
import {
  CONTACT_ICON,
  contactHref,
  displayValue,
  isLocalWhatsapp,
  itemPrefix,
  normalizeContactRow,
  shippedItem,
  typeLabel,
  type ContactItem,
} from './normalize';

/** Gap between an icon and its text, in px. */
export const CONTACT_ICON_GAP = 8;

type Align = 'left' | 'center' | 'right';

interface Prepared {
  item: ContactItem;
  href: string;
  prefix: string;
}

/** Everything the layout helpers need, resolved once per compile. */
interface Parts {
  items: Prepared[];
  align: Align;
  separator: string;
  showIcons: boolean;
  rowGap: number;
  dir: CompileContext['dir'];
  /** Inline style of a text cell, plus extra declarations. */
  textStyle: (extra?: StyleDeclarations) => string;
  /** Prefix + (linked) value. */
  valueHtml: (p: Prepared) => string;
  /** Fixed-width icon cell. */
  iconCell: (item: ContactItem, padTop: number) => string;
}

/**
 * Contact → email HTML.
 *
 * - `stacked`: one table row per item — a fixed-width icon cell and a
 *   text cell, both `valign="middle"`.
 * - `inline`: a single line that wraps between items where it does not
 *   fit (a phone). With icons every item is a small table (icon / text /
 *   separator cells, which Outlook aligns reliably) in a `wrapRow()`;
 *   without icons it is one text cell of inline-block items.
 *
 * A value longer than the line (a 70-character address) breaks inside:
 * the shell sets `word-break:break-word`, which every cell inherits.
 *
 * A full-width wrapper cell carries the block padding and alignment.
 * Links are derived from each value (see `contactHref`) with the
 * signature's variables resolved; every value goes through css.ts.
 */
export function compileContactRow(block: ContactRowBlock, ctx: CompileContext): string {
  const c = normalizeContactRow(block);
  const color = safeColor(c.style.color, '#374151');
  const linkColor = c.link_color === undefined ? color : safeColor(c.link_color, color);
  const fontSize = px(c.style.font_size, 6, 48, 13);
  const align: Align =
    c.style.text_align === 'center' || c.style.text_align === 'right' ? c.style.text_align : 'left';
  checkContrast(ctx, block, color, safeColor(ctx.canvas.background_color, '#ffffff'), fontSize);

  // Items whose value resolves to nothing (an employee without a mobile
  // number, a brand-kit field left blank) are left out, icon included.
  const items: Prepared[] = [];
  for (const stored of c.items) {
    const item = shippedItem(stored, ctx.variables);
    if (item === null) continue;
    if (isLocalWhatsapp(item, ctx.variables)) {
      report(
        ctx,
        'warning',
        __(
          '%s block: the WhatsApp number %s has no country code, so its link may not open the chat. Write it like +34 600 000 000.',
          blockLabel(block.type),
          displayValue(item, ctx.variables).trim(),
        ),
        block,
        'whatsapp-country-code',
      );
    }
    items.push({
      item,
      href: contactHref(item, ctx.variables),
      prefix: itemPrefix(item, c.label_mode),
    });
  }
  if (items.length === 0) return '';

  let showIcons = c.show_icons;
  if (showIcons && getAssetsBaseUrl() === '') {
    report(
      ctx,
      'warning',
      __(
        '%s block: the plugin address is unknown, so the icons were left out.',
        blockLabel(block.type),
      ),
      block,
      'icons-base-missing',
    );
    showIcons = false;
  }

  const marker = markerAttr(block);
  const linkStyle = inlineStyle({ color: linkColor, 'text-decoration': 'none' });
  const iconStyle = inlineStyle({
    display: 'block',
    border: 0,
    outline: 'none',
    'text-decoration': 'none',
    width: `${c.icon_size}px`,
    height: `${c.icon_size}px`,
    ...iconAltStyle(c.icon_size, color),
  });
  const iconWidth = c.icon_size + CONTACT_ICON_GAP;

  const parts: Parts = {
    items,
    align,
    separator: c.separator,
    showIcons,
    rowGap: c.row_gap,
    dir: ctx.dir,
    textStyle: (extra = {}) =>
      inlineStyle({
        'font-family': fontStack(c.style.font_family ?? ctx.canvas.font_family),
        'font-size': `${fontSize}px`,
        'font-weight': fontWeight(c.style.font_weight, 400),
        color,
        'line-height': num(c.style.line_height ?? 1.4, 0.8, 3, 1.4),
        ...extra,
      }),
    valueHtml: ({ item, href, prefix }) => {
      const value = escapeHtml(displayValue(item, ctx.variables));
      const ltr = isLtrValue(item);
      const linked = href
        ? `<a${marker} href="${attr(href)}"${ltr && ctx.dir === 'rtl' ? ' dir="ltr"' : ''} style="${linkStyle}">${value}</a>`
        : ltr
          ? ltrText(value, ctx.dir)
          : value;
      if (prefix === '') return linked;
      return `<span style="font-weight:bold">${escapeHtml(prefix)}</span>&nbsp;${linked}`;
    },
    iconCell: (item, padTop) => {
      const src = iconUrl(CONTACT_ICON[item.type], c.icon_shape, c.icon_tone);
      const style = inlineStyle({
        width: `${iconWidth}px`,
        'padding-top': padTop > 0 ? `${padTop}px` : undefined,
        'line-height': 0,
        'font-size': 0,
      });
      return (
        `<td width="${iconWidth}" valign="middle" style="${style}">` +
        // The icon names the row ("Email", "Phone"…) when images are
        // blocked and for screen readers; an empty alt would leave a
        // blank gap and is flagged by the validator.
        `<img${marker} src="${attr(src)}" width="${c.icon_size}" height="${c.icon_size}" alt="${attr(typeLabel(item.type))}" style="${iconStyle}">` +
        `</td>`
      );
    },
  };

  const wraps = c.layout === 'inline' && showIcons;
  const inner =
    c.layout === 'inline' ? (showIcons ? inlineItems(parts) : inlineText(parts)) : stacked(parts);

  const wrapperStyle = inlineStyle({
    padding: paddingCss(block.padding),
    'text-align': align,
    ...(wraps ? WRAP_CELL_STYLE : {}),
  });
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;width:100%">` +
    `<tr><td align="${align}" style="${wrapperStyle}">${inner}</td></tr></table>`
  );
}

/** Item types whose value reads left to right in any language. */
function isLtrValue(item: ContactItem): boolean {
  return item.type !== 'address' && item.type !== 'custom';
}

function table(align: Align, rows: string): string {
  const alignAttr = align === 'left' ? '' : ` align="${align}"`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${alignAttr} style="border-collapse:collapse">${rows}</table>`;
}

function stacked(p: Parts): string {
  const rows = p.items.map((item, i) => {
    const padTop = i > 0 ? p.rowGap : 0;
    const textStyle = p.textStyle({ 'padding-top': padTop > 0 ? `${padTop}px` : undefined });
    const icon = p.showIcons ? p.iconCell(item.item, padTop) : '';
    return `<tr>${icon}<td valign="middle" style="${textStyle}">${p.valueHtml(item)}</td></tr>`;
  });
  return table(p.align, rows.join(''));
}

/**
 * Inline separator as HTML: inner / leading spaces become
 * non-breaking (a line never starts with the separator), a trailing
 * space stays a normal space — the only wrap opportunity.
 */
export function separatorHtml(separator: string): string {
  const trailing = /\s$/.test(separator);
  const core = escapeHtml(separator.replace(/\s+$/, '')).replace(/ /g, '&nbsp;');
  return trailing ? `${core} ` : core;
}

/**
 * Items as inline-block spans, each with the separator that follows it:
 * an item only moves to the next line as a whole, and only breaks
 * inside when it is longer than the line.
 */
function inlineText(p: Parts): string {
  const separator = separatorHtml(p.separator);
  const core = separator.replace(/ $/, '');
  const space = core === separator ? '' : ' ';
  const items = p.items.map((item, i) => {
    const last = i === p.items.length - 1;
    return `<span style="display:inline-block">${p.valueHtml(item)}${last ? '' : core}</span>`;
  });
  return table(p.align, `<tr><td style="${p.textStyle()}">${items.join(space)}</td></tr>`);
}

/** Icon items side by side; the separator is the last cell of its item. */
function inlineItems(p: Parts): string {
  const sep = p.separator.trim();
  return wrapRow(
    p.items.map((item, i) => {
      const last = i === p.items.length - 1;
      const separator =
        last || sep === ''
          ? ''
          : `<td valign="middle" style="${p.textStyle({ padding: '0 8px' })}">${escapeHtml(sep)}</td>`;
      return {
        html:
          `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>` +
          `${p.iconCell(item.item, 0)}<td valign="middle" style="${p.textStyle()}">${p.valueHtml(item)}</td>${separator}` +
          `</tr></table>`,
        gap: !last && sep === '' ? 12 : 0,
      };
    }),
    p.dir,
  );
}
