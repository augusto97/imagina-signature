import type { ContainerBlock, ContainerColumn } from '@/core/schema/blocks';
import { narrowWidth, type CompileContext } from '@/core/blocks/registry';
import { compileBlocks } from '@/core/compiler/compile-block';
import { bgcolorAttr, inlineStyle, parseColor } from '@/core/compiler/css';
import { boxAlign } from '@/core/compiler/box';
import { resolveBorderSides } from '@/core/schema/box';
import {
  columnCellDeclarations,
  containerGeometry,
  hasRoundedColumns,
  type ColumnGeometry,
} from './geometry';

const TABLE_ATTRS = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/**
 * Container v2 → email HTML.
 *
 * Every child goes through `compileBlocks()` (hidden / unknown skipped,
 * child boxes applied) with its column's INNER pixel width as
 * `availableWidth`, so images clamp to the space they really get.
 *
 * Default layout — one row, N cells:
 *
 *   <table … width="100%" style="…;table-layout:fixed;mso-table-lspace:0pt;mso-table-rspace:0pt">
 *     <tr><td width="<px>" valign="top" [bgcolor] style="vertical-align:top;width:<%>;padding-right:<gap/2>px…">…</td>…</tr>
 *   </table>
 *
 * `table-layout:fixed` makes clients honour the widths instead of
 * sizing cells by content (a QR code would otherwise squeeze the text
 * column); the pixel `width` attribute is what Outlook on Windows
 * reads, the `%` style what everyone else does.
 *
 * `stack_on_mobile` — the hybrid / "spongy" technique, no media
 * queries: every column is an inline-block
 * `<div style="display:inline-block;vertical-align:top;width:100%;max-width:<px>px">`,
 * so the columns sit side by side while there is room and wrap below
 * each other on narrow screens. Outlook desktop (no inline-block, no
 * max-width) gets ghost table cells inside `<!--[if mso]>` comments.
 * Between two columns sits a 1 px spacer ({@link stackSpacer}) that
 * turns into an empty line when they stack, and a column narrower than
 * a phone then takes the whole line ({@link stackedColumnStyle}), so a
 * centred logo is centred on the screen.
 *
 * Columns whose blocks all turned out blank (an avatar without a photo,
 * a phone nobody filled in) are removed and the others share the width.
 * A column that was designed without content — empty, or only a spacer
 * or divider — is part of the layout and stays; without any content
 * left the container is left out altogether.
 */
export function compileContainer(block: ContainerBlock, ctx: CompileContext): string {
  const all = Array.isArray(block.columns) ? block.columns : [];
  if (all.length === 0) return '';

  let compiled = compileColumns(block, all, ctx);
  const survivors = compiled.filter((c) => !c.blank).map((c) => c.geo.column);
  if (survivors.length < all.length) {
    if (!survivors.some(hasContentBlocks)) {
      keepIssues(compiled, ctx);
      return '';
    }
    // The blank columns' warnings stand; the others are compiled again
    // at their new width.
    keepIssues(
      compiled.filter((c) => c.blank),
      ctx,
    );
    compiled = compileColumns(block, survivors, ctx);
  }
  keepIssues(compiled, ctx);

  return block.stack_on_mobile === true && compiled.length > 1
    ? compileStacked(block, compiled, ctx)
    : compileFixed(block, compiled, ctx);
}

/** Blocks that only make room around content. */
const LAYOUT_BLOCKS: ReadonlySet<string> = new Set(['spacer', 'divider']);

function hasContentBlocks(column: ContainerColumn): boolean {
  return (column.children ?? []).some(
    (child) => child && child.visible !== false && !LAYOUT_BLOCKS.has(child.type),
  );
}

function compileColumns(
  block: ContainerBlock,
  columns: ContainerColumn[],
  ctx: CompileContext,
): CompiledCell[] {
  const narrow = narrowWidth(ctx);
  const stacks = block.stack_on_mobile === true && columns.length > 1;
  const phone = containerGeometry({ ...block, columns }, narrow);
  const available = ctx.availableWidth - (stacks ? columns.length - 1 + STACK_SLACK : 0);
  return containerGeometry({ ...block, columns }, available).map((geo, i) => {
    const own: CompileContext = {
      ...ctx,
      issues: [],
      warnings: [],
      availableWidth: geo.inner,
      narrowWidth: stacks
        ? Math.max(1, narrow - (geo.outer - geo.inner))
        : phone[i]!.inner,
    };
    const children = geo.column.children ?? [];
    const html = compileBlocks(children, own);
    const content = children.filter((child) => child && !LAYOUT_BLOCKS.has(child.type));
    const blank =
      hasContentBlocks(geo.column) &&
      (html === '' || compileBlocks(content, { ...own, issues: [], warnings: [] }) === '');
    return { geo, html: html || '&nbsp;', blank, issues: own.issues, warnings: own.warnings };
  });
}

function keepIssues(cells: readonly CompiledCell[], ctx: CompileContext): void {
  for (const cell of cells) {
    ctx.issues.push(...cell.issues);
    ctx.warnings.push(...cell.warnings);
  }
}

interface CompiledCell {
  geo: ColumnGeometry;
  html: string;
  /** Every content block of the column compiled to nothing. */
  blank: boolean;
  issues: CompileContext['issues'];
  warnings: string[];
}

function cellAttrs(geo: ColumnGeometry): string {
  const valign = geo.column.valign ?? 'top';
  const align = boxAlign(geo.column.box);
  return (
    ` valign="${valign}"` +
    bgcolorAttr(geo.column.box?.background_color) +
    (align !== 'left' ? ` align="${align}"` : '')
  );
}

function compileFixed(
  block: ContainerBlock,
  cells: CompiledCell[],
  ctx: CompileContext,
): string {
  const tableStyle = inlineStyle({
    'border-collapse': hasRoundedColumns(block) ? 'separate' : 'collapse',
    'border-spacing': hasRoundedColumns(block) ? 0 : undefined,
    width: '100%',
    'table-layout': 'fixed',
    'mso-table-lspace': '0pt',
    'mso-table-rspace': '0pt',
  });
  const tds = cells
    .map(
      ({ geo, html }) =>
        `<td width="${geo.outer}"${cellAttrs(geo)} style="${inlineStyle(columnCellDeclarations(geo, { dir: ctx.dir }))}">${html}</td>`,
    )
    .join('');
  return `<table ${TABLE_ATTRS} width="100%" style="${tableStyle}"><tr>${tds}</tr></table>`;
}

/** Space between two stacked columns, in px. */
const STACK_GAP = 8;

/**
 * Px kept free next to the columns: a nested container can turn out up
 * to 2 px narrower than computed (percentages round), which must not
 * make the columns wrap on a desktop.
 */
const STACK_SLACK = 2;

/**
 * A width that switches: ≤ 0 (so `min-width` applies) while the parent
 * is at least `width` px wide, thousands of px (so `max-width` applies)
 * as soon as it is narrower. Written without a multiplication, which
 * Outlook.com does not accept inside `calc()`.
 */
function stackedWidth(width: number): string {
  return `calc(${width * 1000}px - 100000%)`;
}

/**
 * Inline style of one column. A column that is wider than a phone is
 * `width:100%;max-width:Npx`; a narrower one is N px while the columns
 * are side by side and 100% once they stack. The first `width` serves
 * clients without `calc()`: they stack too, at the column's own width.
 */
function stackedColumnStyle(outer: number, valign: string, width: number, narrow: number): string {
  const base = { display: 'inline-block', 'vertical-align': valign };
  if (outer > narrow) {
    return inlineStyle({ ...base, width: '100%', 'max-width': `${outer}px` });
  }
  return `${inlineStyle({
    ...base,
    'min-width': `${outer}px`,
    'max-width': '100%',
    width: `${outer}px`,
  })};width:${stackedWidth(width)}`;
}

/** Whether a column paints something at its edges (tint, border). */
function paints(geo: ColumnGeometry): boolean {
  const box = geo.column.box;
  if (geo.divider || parseColor(box?.background_color)) return true;
  const sides = resolveBorderSides(box);
  return Boolean(sides.top || sides.right || sides.bottom || sides.left);
}

/**
 * Moves the gap half of an unpainted column to the end of the column
 * before it. Nothing moves on a desktop; once stacked, the column
 * starts at the same edge as the ones above instead of half a gap in.
 */
function withLeadingGaps(cells: readonly CompiledCell[]): CompiledCell[] {
  const out = cells.map((cell) => ({ ...cell, geo: { ...cell.geo } }));
  for (let i = 1; i < out.length; i++) {
    const before = out[i - 1]!.geo;
    const geo = out[i]!.geo;
    if (paints(before) || paints(geo)) continue;
    const moved = Math.floor(geo.gapLeft);
    before.outer += moved;
    before.gapRight += moved;
    geo.outer -= moved;
    geo.gapLeft -= moved;
  }
  return out;
}

/**
 * 1 px wide while the columns fit side by side, an empty line once they
 * don't. Without `calc()` it stays 1 px wide and the columns stack
 * without the space. Hidden from Outlook desktop, which never stacks.
 */
function stackSpacer(width: number): string {
  const style = inlineStyle({
    display: 'inline-block',
    'vertical-align': 'top',
    width: stackedWidth(width),
    'min-width': '1px',
    'max-width': '100%',
    height: `${STACK_GAP}px`,
    'font-size': 0,
    'line-height': 0,
  });
  return `<!--[if !mso]><!--><div style="${style}">&nbsp;</div><!--<![endif]-->`;
}

function compileStacked(
  block: ContainerBlock,
  cells: CompiledCell[],
  ctx: CompileContext,
): string {
  const innerTableStyle = inlineStyle({
    'border-collapse': hasRoundedColumns(block) ? 'separate' : 'collapse',
    'border-spacing': hasRoundedColumns(block) ? 0 : undefined,
    width: '100%',
    'mso-table-lspace': '0pt',
    'mso-table-rspace': '0pt',
  });

  const parts: string[] = [];
  const width = Math.max(1, Math.round(ctx.availableWidth) - STACK_SLACK);
  const spacer = stackSpacer(width);
  withLeadingGaps(cells).forEach(({ geo, html }, i) => {
    const valign = geo.column.valign ?? 'top';
    if (i > 0) parts.push(spacer);
    parts.push(
      i === 0
        ? `<!--[if mso]><table ${TABLE_ATTRS} width="100%"><tr><td width="${geo.outer}" valign="${valign}"><![endif]-->`
        : `<!--[if mso]></td><td width="${geo.outer}" valign="${valign}"><![endif]-->`,
    );
    const divStyle = stackedColumnStyle(geo.outer, valign, width, narrowWidth(ctx));
    const tdStyle = inlineStyle(columnCellDeclarations(geo, { includeWidth: false, dir: ctx.dir }));
    parts.push(
      `<div style="${divStyle}"><table ${TABLE_ATTRS} width="100%" style="${innerTableStyle}"><tr><td${cellAttrs(geo)} style="${tdStyle}">${html}</td></tr></table></div>`,
    );
  });
  parts.push('<!--[if mso]></td></tr></table><![endif]-->');

  const outerStyle = inlineStyle({
    'border-collapse': 'collapse',
    width: '100%',
    'mso-table-lspace': '0pt',
    'mso-table-rspace': '0pt',
  });
  return `<table ${TABLE_ATTRS} width="100%" style="${outerStyle}"><tr><td>${parts.join('')}</td></tr></table>`;
}
