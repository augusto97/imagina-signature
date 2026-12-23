import type { AvatarBlock, Block, ContactRowBlock } from '@/core/schema/blocks';
import type { CanvasConfig } from '@/core/schema/signature';
import { columnsOf, isContainer, mapChildren } from '@/core/schema/tree';
import { hasPhoto, resolveAvatar } from '@/core/blocks/avatar/model';
import { shippedItem } from '@/core/blocks/contact-row/normalize';
import { resolveRichContent, richTextToPlain } from '@/core/blocks/text/richText';
import { cleanBlankFields, cleanBlankText, hasBlankVariables } from '@/core/compiler/blank-fields';
import { compileBlock } from '@/core/compiler/compile-block';
import { replaceVariables, substituteVariables } from '@/core/compiler/variables';

/**
 * Canvas "Show data" mode: render blocks with their `{{variables}}`
 * resolved, the way the recipient will see them.
 *
 * {@link resolveBlockVariables} returns a deep copy of a block whose
 * string fields have every known `{{key}}` replaced — through the
 * compiler's own {@link replaceVariables} / {@link substituteVariables}
 * with the same merged map (`resolvedVariables()`), so the canvas and
 * the export always agree. Unknown keys stay as `{{key}}`, exactly like
 * the export. The input is never mutated (store state stays raw, so
 * the sidebar keeps editing tokens and autosave stores tokens).
 *
 * Field rules:
 *  - Variables without a value take their separators and labels with
 *    them, by the same rule as the export (`compiler/blank-fields.ts`).
 *  - HTML fields ({@link HTML_FIELDS}, rendered with
 *    `dangerouslySetInnerHTML`) get HTML-escaped values, as in the
 *    compiled HTML; every other string gets the raw value (React
 *    escapes it when rendering). Headings and disclaimers are resolved
 *    in their rich form, with the plain mirror derived from it.
 *  - Contact items that would not ship are left out; an avatar showing
 *    a template's sample portrait shows the "no photo" placeholder.
 *  - Structural keys (`id`, `type`, `*_hash`) are copied verbatim.
 *  - {@link EXPORT_LITERAL_FIELDS} are copied verbatim too: the block
 *    resolves them itself when it renders its hosted file (the QR
 *    block's `qrData()` — preview and uploaded PNG alike), so the
 *    resolution happens in exactly one place.
 */

/** Per block type, top-level string fields that hold HTML. */
const HTML_FIELDS: Readonly<Record<string, ReadonlySet<string>>> = {
  text: new Set(['content']),
};

/** Blocks stored as `content` + `content_html` (`text/richText.ts`). */
const RICH_CONTENT: ReadonlySet<string> = new Set(['heading', 'disclaimer']);

/** Per block type, fields the block resolves on its own (see the module doc). */
const EXPORT_LITERAL_FIELDS: Readonly<Record<string, ReadonlySet<string>>> = {
  qr_code: new Set(['data']),
};

export interface ResolveBlockOptions {
  /**
   * What to do with a container's nested blocks:
   *  - `resolve` (default): deep-resolve the whole sub-tree;
   *  - `keep`: copy the container's own fields but keep the original
   *    children arrays — for the canvas, where every nested block goes
   *    through its own `BlockRenderer` (and so is resolved there, once).
   */
  children?: 'resolve' | 'keep';
}

/**
 * Deep copy of `block` with `{{key}}` tokens in its string fields
 * replaced by `variables` (see the module doc for the field rules).
 */
export function resolveBlockVariables<T extends Block>(
  block: T,
  variables: Record<string, string>,
  options: ResolveBlockOptions = {},
): T {
  const html = HTML_FIELDS[block.type];
  const literal = EXPORT_LITERAL_FIELDS[block.type];
  const copy: Record<string, unknown> = {};

  const source = block.type === 'contact_row' ? withShippedItems(block, variables) : block;

  for (const [key, value] of Object.entries(source)) {
    if (key === 'columns' && isContainer(block) && Array.isArray(value)) continue;
    if (isStructuralKey(key) || literal?.has(key)) {
      copy[key] = cloneValue(value);
    } else if (typeof value === 'string' && html?.has(key)) {
      copy[key] = resolveHtml(value, variables);
    } else {
      copy[key] = resolveValue(value, variables);
    }
  }

  if (RICH_CONTENT.has(block.type)) {
    const rich = resolveHtml(resolveRichContent(block as { content: string }), variables);
    copy.content_html = rich;
    copy.content = richTextToPlain(rich);
  } else if (block.type === 'avatar') {
    if (!hasPhoto(resolveAvatar(copy as unknown as AvatarBlock), {})) copy.src = '';
  }

  if (!isContainer(block) || !Array.isArray(block.columns)) return copy as T;

  // Column fields (width, valign, box…) are resolved like any other
  // value; the children lists are mapped through the tree helper.
  copy.columns = columnsOf(block).map((column) => {
    const { children, ...rest } = column;
    return { ...(resolveValue(rest, variables) as typeof rest), children };
  });
  const keep = options.children === 'keep';
  return mapChildren(copy as T, (children) =>
    keep ? children : children.map((child) => resolveBlockVariables(child, variables, options)),
  );
}

function resolveHtml(html: string, variables: Record<string, string>): string {
  const { text } = cleanBlankFields(html, variables, 'html');
  return substituteVariables(text, variables).html;
}

function withShippedItems(
  block: ContactRowBlock,
  variables: Record<string, string>,
): ContactRowBlock {
  if (!Array.isArray(block.items)) return block;
  const items = block.items.map((item) =>
    // An item without a value yet keeps its place while it is being typed.
    hasBlankVariables(JSON.stringify(item), variables) ? shippedItem(item, variables) : item,
  );
  return { ...block, items: items.filter((item) => item !== null) };
}

/**
 * Whether the export leaves `block` out because its variables have no
 * value yet. The compiler answers, so the canvas cannot disagree with
 * it. Blocks that miss something else (an image that was never chosen,
 * a button without a link) keep their own placeholder or look.
 */
export function isLeftOut(
  block: Block,
  variables: Record<string, string>,
  canvas: CanvasConfig,
): boolean {
  if (isContainer(block) || block.type === 'avatar') return false;
  if (!hasBlankVariables(JSON.stringify(block), variables)) return false;
  return (
    compileBlock(block, {
      variables,
      canvas,
      issues: [],
      warnings: [],
      availableWidth: canvas.width,
    }) === ''
  );
}

function isStructuralKey(key: string): boolean {
  return key === 'id' || key === 'type' || key.endsWith('_hash');
}

/** `https://…`, `mailto:…` — but not "Tel: {{phone}}". */
const IS_URL = /^\s*[a-z][a-z0-9+.-]*:\S/i;

/** Deep copy of a JSON-ish value with tokens in every string resolved. */
function resolveValue(value: unknown, variables: Record<string, string>): unknown {
  if (typeof value === 'string') {
    const text = IS_URL.test(value) ? value : cleanBlankText(value, variables);
    return replaceVariables(text, variables).text;
  }
  if (Array.isArray(value)) return value.map((item) => resolveValue(item, variables));
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = isStructuralKey(key) ? cloneValue(item) : resolveValue(item, variables);
    }
    return out;
  }
  return value;
}

/** Deep copy without substitution. */
function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = cloneValue(item);
    return out;
  }
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
