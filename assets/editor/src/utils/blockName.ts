import { normalizeContactRow } from '@/core/blocks/contact-row/normalize';
import { getBlockDefinition } from '@/core/blocks/registry';
import { iconTitle } from '@/core/blocks/social-icons/iconSet';
import { normalizeSocialIcons } from '@/core/blocks/social-icons/normalize';
import type { Block, ContainerBlock } from '@/core/schema/blocks';
import { childLists, columnsOf } from '@/core/schema/tree';
import { resolveBlockVariables } from '@/editor/canvas/liveData';
import { __ } from '@/i18n/helpers';

/** How blocks are called in the Layers list, by screen readers and in the block bar. */

/** "Text", "Contact details"… */
export function blockTypeName(block: Pick<Block, 'type'>): string {
  const definition = getBlockDefinition(block.type);
  // i18n-dynamic: registry labels are listed in i18n/dynamic-strings.ts.
  return definition ? __(definition.label) : block.type;
}

interface NameOptions {
  /** Longest text, in characters. */
  max?: number;
  /** Values for `{{fields}}`. Without them, or while they are blank, the field names show. */
  variables?: Record<string, string>;
}

/**
 * The first characters of what the block shows, or nothing when its type
 * has no obvious text.
 */
export function blockSummary(block: Block, { max = 30, variables }: NameOptions = {}): string {
  const text =
    (variables && textOf(resolveBlockVariables(block, variables, { children: 'keep' }))) ||
    textOf(block);
  return text.length > max ? `${text.slice(0, max - 2)}…` : text;
}

/** "Text: Ana López" — tells one block from the others of its type. */
export function blockName(block: Block, { max = 60, variables }: NameOptions = {}): string {
  const summary = blockSummary(block, { max, variables });
  return summary ? `${blockTypeName(block)}: ${summary}` : blockTypeName(block);
}

function textOf(block: Block): string {
  switch (block.type) {
    case 'text':
    case 'heading':
    case 'disclaimer':
      return stripHtml((block as { content: string }).content);
    case 'image':
    case 'avatar':
      return (block as { alt?: string }).alt ?? '';
    case 'button_cta':
      return (block as { label: string }).label;
    case 'social_icons':
      // v1 (`networks`) and v2 (`items`) alike, via the block's normaliser.
      return normalizeSocialIcons(block)
        .items.map((i) => iconTitle(i.network))
        .join(', ');
    case 'contact_row':
      return normalizeContactRow(block)
        .items.map((i) => i.value)
        .filter(Boolean)
        .join(' · ');
    case 'container': {
      const container = block as ContainerBlock;
      const total = childLists(container).reduce((sum, children) => sum + children.length, 0);
      const count = String(columnsOf(container).length);
      return total === 1
        ? __('%s-col, 1 item', count)
        : __('%s-col, %s items', count, String(total));
    }
    default:
      return '';
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<(?:br|\/p)[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
