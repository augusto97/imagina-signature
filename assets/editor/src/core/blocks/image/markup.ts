import { isBrokenLink, showsFilledVariable } from '@/core/compiler/blank-fields';
import { attr, inlineStyle, type StyleDeclarations } from '@/core/compiler/css';
import { blockLabel, report, type BlockRef } from '@/core/compiler/issues';
import { replaceVariables } from '@/core/compiler/variables';
import type { CompileContext } from '@/core/blocks/registry';
import { __ } from '@/i18n/helpers';
import type { ImageAlign } from './model';

/**
 * Email markup shared by the Image, Avatar and Banner compilers.
 * Every interpolated value goes through `core/compiler/css.ts`.
 */

/**
 * Margin that pushes a `display:block` image to its alignment in
 * clients that ignore the cell's legacy `align` (Outlook uses `align`,
 * everything else honours either).
 */
export function alignMargin(align: ImageAlign): string | undefined {
  if (align === 'center') return '0 auto';
  if (align === 'right') return '0 0 0 auto';
  return undefined;
}

/**
 * Whether the picture's URL resolves to nothing — a block without an
 * image yet, or a `{{company_logo}}` nobody filled in. Reported, and
 * the block is then left out with its spacing.
 */
export function hasNoPicture(block: BlockRef, src: string, ctx: CompileContext): boolean {
  if (replaceVariables(src, ctx.variables).text.trim() !== '') return false;
  report(
    ctx,
    'warning',
    __(
      '%s block has no image URL yet, so it was left out of the export.',
      blockLabel(block.type),
    ),
    block,
    'missing-image',
  );
  return true;
}

/** Reports a block that only makes sense with its link and has none. */
export function reportMissingLink(block: BlockRef, ctx: CompileContext): void {
  report(
    ctx,
    'warning',
    __(
      '%s block: it has no link yet, so it was left out of the export.',
      blockLabel(block.type),
    ),
    block,
    'missing-link',
  );
}

/**
 * The link a picture ships with, or null when the picture must not ship
 * at all. Same rule as links in text (`core/compiler/blank-fields.ts`):
 *
 *  - a link whose variable is blank takes the picture with it ("Book a
 *    call" artwork → `{{calendar_url}}`), unless the picture itself is
 *    data (`{{company_logo}}`), which stays without a link;
 *  - a link typed without an address (`#`, `https://`) is dropped and
 *    reported; the picture stays.
 */
export function pictureLink(
  block: BlockRef,
  link: string,
  src: string,
  ctx: CompileContext,
): string | null {
  if (!isBrokenLink(link, ctx.variables)) return link;
  if (!link.includes('{{')) {
    report(
      ctx,
      'warning',
      __('%s: a link has no URL.', blockLabel(block.type)),
      block,
      'empty-link',
    );
    return '';
  }
  if (showsFilledVariable(src, ctx.variables)) return '';
  reportMissingLink(block, ctx);
  return null;
}

/** Inline style of an email `<img>` (border:0 unless a border is given). */
export function imageStyle(extra: StyleDeclarations = {}, align: ImageAlign = 'left'): string {
  return inlineStyle({
    display: 'block',
    border: 0,
    outline: 'none',
    'text-decoration': 'none',
    'max-width': '100%',
    height: 'auto',
    margin: alignMargin(align),
    ...extra,
  });
}

/**
 * Full-width presentation table whose single cell aligns `inner`
 * (`align` attribute for Outlook + `text-align` for everyone else).
 *
 * The fixed layout keeps the picture's nominal width from widening the
 * page on a phone that blocks images: `max-width` alone only shrinks
 * pictures that have loaded.
 */
export function alignedBlockTable(
  inner: string,
  options: { padding: string; align: ImageAlign },
): string {
  const td = inlineStyle({ padding: options.padding, 'text-align': options.align });
  return (
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;width:100%;table-layout:fixed">' +
    `<tr><td align="${attr(options.align)}" style="${td}">${inner}</td></tr></table>`
  );
}

/**
 * Builds the `<img>` (optionally wrapped in `<a>`) with an Outlook
 * 2007–2019 fallback when `fallback` is set. Pattern:
 *
 *   <!--[if !mso]><!--><img src=ANIMATED ...><!--<![endif]-->
 *   <!--[if mso]><img src=STATIC ...><![endif]-->
 *
 * Modern clients ignore the conditional comments and render the
 * first `<img>`; Outlook desktop only renders what's inside
 * `[if mso]` so it gets the static frame.
 *
 * `styles` must already be attribute-safe ({@link imageStyle} /
 * `inlineStyle()` output).
 */
export function withOutlookFallback(
  src: string,
  fallback: string | undefined,
  alt: string,
  dimAttrs: string,
  styles: string,
  link: string | undefined,
  marker = '',
): string {
  // Strict attribute-context escaping via the central serializer —
  // user-controlled URLs / alt text must never break out of the
  // attribute and inject HTML.
  const safeSrc = attr(src);
  const safeAlt = attr(alt);
  const safeLink = link ? attr(link) : '';
  const wrap = (img: string): string => (link ? `<a${marker} href="${safeLink}">${img}</a>` : img);

  if (!fallback) {
    const img = `<img${marker} src="${safeSrc}" alt="${safeAlt}"${dimAttrs} style="${styles}" />`;
    return wrap(img);
  }

  const safeFallback = attr(fallback);
  const animated = `<img${marker} src="${safeSrc}" alt="${safeAlt}"${dimAttrs} style="${styles}" />`;
  const staticImg = `<img${marker} src="${safeFallback}" alt="${safeAlt}"${dimAttrs} style="${styles}" />`;
  return (
    `<!--[if !mso]><!-->${wrap(animated)}<!--<![endif]-->` +
    `<!--[if mso]>${wrap(staticImg)}<![endif]-->`
  );
}

/** ` width="W" height="H"` (each only when > 0). */
export function dimensionAttrs(width: number, height: number): string {
  return `${width > 0 ? ` width="${Math.round(width)}"` : ''}${height > 0 ? ` height="${Math.round(height)}"` : ''}`;
}
