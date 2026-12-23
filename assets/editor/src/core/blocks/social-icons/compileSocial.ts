import type { SocialIconsBlock } from '@/core/schema/blocks';
import { __ } from '@/i18n/helpers';
import { getAssetsBaseUrl, iconUrl } from '@/core/compiler/assets';
import { isBlankUrl } from '@/core/compiler/blank-fields';
import { attr, horizontalPadding, inlineStyle, paddingCss, safeColor } from '@/core/compiler/css';
import { endSide } from '@/core/compiler/direction';
import { iconAltStyle } from '@/core/compiler/icon-alt';
import { blockLabel, markerAttr, report } from '@/core/compiler/issues';
import { replaceVariables } from '@/core/compiler/variables';
import { WRAP_CELL_STYLE, wrapRow } from '@/core/compiler/wrap-row';
import { narrowWidth, type CompileContext } from '../registry';
import { iconTitle } from './iconSet';
import { isLocalWhatsappUrl, normalizeSocialIcons, socialHref } from './normalize';

/**
 * Social icons → email HTML.
 *
 * A full-width wrapper cell carries the block padding and alignment;
 * inside it, a single-row table holds one cell per icon:
 * `<a href><img width height alt></a>`. A row wider than a phone is
 * compiled as a `wrapRow()` instead, so its icons can wrap. Icons are
 * hosted PNGs (`core/compiler/assets.ts`), spacing is cell padding,
 * alignment is the inner table's `align` (contained by the wrapper cell
 * so it never floats next to the following block). Items without a URL — including
 * a `{{variable}}` that resolves to nothing — are left out with a
 * warning.
 */
export function compileSocialIcons(block: SocialIconsBlock, ctx: CompileContext): string {
  const s = normalizeSocialIcons(block);
  const label = blockLabel(block.type);

  if (getAssetsBaseUrl() === '') {
    report(
      ctx,
      'error',
      __('%s block: the plugin address is unknown, so the icon images cannot be linked.', label),
      block,
      'icons-base-missing',
    );
    return '';
  }

  const links: Array<{ href: string; network: string }> = [];
  for (const item of s.items) {
    // Resolved first, so an icon whose `{{company_x}}` is blank in the
    // brand kit is left out (with a warning) instead of linking to `#`,
    // and a scheme-less variable value still gets its https://.
    const href = isBlankUrl(item.url, ctx.variables)
      ? ''
      : socialHref(item.network, replaceVariables(item.url, ctx.variables).text);
    if (href === '') {
      report(
        ctx,
        'warning',
        __(
          '%s block: the %s icon has no link yet, so it was left out.',
          label,
          iconTitle(item.network),
        ),
        block,
        'social-missing-url',
      );
      continue;
    }
    if (item.network === 'whatsapp' && isLocalWhatsappUrl(item.url, ctx.variables)) {
      report(
        ctx,
        'warning',
        __(
          '%s block: the WhatsApp number %s has no country code, so its link may not open the chat. Write it like +34 600 000 000.',
          label,
          replaceVariables(item.url, ctx.variables).text.trim(),
        ),
        block,
        'whatsapp-country-code',
      );
    }
    links.push({ href, network: item.network });
  }
  if (links.length === 0) return '';

  const rowWidth = links.length * s.size + (links.length - 1) * s.spacing;
  const available = ctx.availableWidth - horizontalPadding(block.padding);
  if (rowWidth > available) {
    report(
      ctx,
      'warning',
      __(
        '%s block is %spx wide but only %spx are available here; use fewer or smaller icons.',
        label,
        String(rowWidth),
        String(Math.max(0, Math.floor(available))),
      ),
      block,
      'social-too-wide',
    );
  }

  const marker = markerAttr(block);
  const imgStyle = inlineStyle({
    display: 'block',
    border: 0,
    outline: 'none',
    'text-decoration': 'none',
    width: `${s.size}px`,
    height: `${s.size}px`,
    ...iconAltStyle(s.size, safeColor(ctx.canvas.text_color, '#111827')),
  });
  const icons = links.map(
    ({ href, network }) =>
      `<a${marker} href="${attr(href)}" style="text-decoration:none">` +
      `<img${marker} src="${attr(iconUrl(network, s.shape, s.tone))}" width="${s.size}" height="${s.size}" alt="${attr(iconTitle(network))}" style="${imgStyle}">` +
      `</a>`,
  );
  const gapAfter = (i: number): number => (i < icons.length - 1 ? s.spacing : 0);

  const align = s.align;
  const wraps = rowWidth > narrowWidth(ctx) - horizontalPadding(block.padding);
  let row: string;
  if (wraps) {
    row = wrapRow(
      icons.map((html, i) => ({ html, gap: gapAfter(i) })),
      ctx.dir,
    );
  } else {
    const side = `padding-${endSide(ctx.dir)}`;
    const cells = icons.map((html, i) => {
      const cellStyle = inlineStyle({
        [side]: gapAfter(i) > 0 ? `${gapAfter(i)}px` : undefined,
        'line-height': 0,
        'font-size': 0,
      });
      return `<td valign="middle" style="${cellStyle}">${html}</td>`;
    });
    const innerAlign = align === 'left' ? '' : ` align="${align}"`;
    row =
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${innerAlign} style="border-collapse:collapse">` +
      `<tr>${cells.join('')}</tr></table>`;
  }

  const wrapperStyle = inlineStyle({
    padding: paddingCss(block.padding),
    'text-align': align,
    ...(wraps ? WRAP_CELL_STYLE : {}),
  });
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;width:100%">` +
    `<tr><td align="${align}" style="${wrapperStyle}">${row}</td></tr></table>`
  );
}
