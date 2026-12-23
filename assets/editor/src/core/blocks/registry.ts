import type { FC } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Block, BlockBase } from '@/core/schema/blocks';
import type { CanvasConfig } from '@/core/schema/signature';
import type { CompileIssue } from '@/core/compiler/issues';

/**
 * Block category surfaces the block in the left-sidebar library.
 */
export type BlockCategory = 'content' | 'layout' | 'social';

/**
 * Compile context handed to each block's `compile()` function
 * (CLAUDE.md §9.2).
 */
export interface CompileContext {
  /** Variables available for substitution (system `wp_*` + user-defined). */
  variables: Record<string, string>;
  /**
   * Free-form warning strings. Still honoured for back-compat — they
   * are surfaced as warning-level issues. New code should push to
   * {@link CompileContext.issues} via `report()` from
   * `@/core/compiler/issues`.
   */
  warnings: string[];
  /** Structured, leveled diagnostics (errors + warnings). */
  issues: CompileIssue[];
  /** Canvas config of the signature being compiled (link colour, fonts…). */
  canvas: CanvasConfig;
  /**
   * Pixel width available to the block being compiled. The root value
   * is `canvas.width`; a container compiles each column's children with
   * that column's inner width, and `compileBlock()` subtracts a block's
   * box padding / borders before calling its `compile()`. Image-like
   * blocks clamp their `width` attribute to it (minus their own
   * horizontal padding).
   */
  availableWidth: number;
  /**
   * When true, `compileBlock()` wraps each block's markup in block
   * boundary comments (`<!--imgsig-block:type:id-->` … see
   * `core/compiler/issues.ts`) so document-level passes — contrast,
   * alt text, image collection — can attribute findings to the block.
   * Set by `compileSignature()`, which strips the markers again; block
   * compile functions never need to read it. Absent → no markers.
   */
  markBlocks?: boolean;
  /**
   * Pixel width the block gets on a phone ({@link NARROW_VIEWPORT}).
   * Containers and boxes narrow it the way they narrow
   * `availableWidth`; rows that would not fit in it are compiled so
   * that they can wrap. Read it through {@link narrowWidth}.
   */
  narrowWidth?: number;
  /** Writing direction of the signature (absent → `ltr`). */
  dir?: 'ltr' | 'rtl';
  /**
   * Template previews only: keep the plugin's sample photos
   * ({@link isSamplePhoto}), which are never part of a real export.
   */
  samples?: boolean;
}

/** Width a signature really has on a phone: 360 px minus the client's margins. */
export const NARROW_VIEWPORT = 320;

/** Width the block has on a phone — see {@link CompileContext.narrowWidth}. */
export function narrowWidth(ctx: Pick<CompileContext, 'availableWidth' | 'narrowWidth'>): number {
  return Math.min(ctx.availableWidth, ctx.narrowWidth ?? NARROW_VIEWPORT);
}

/**
 * Block definition contract (CLAUDE.md §10.1).
 */
export interface BlockDefinition<T extends BlockBase = BlockBase> {
  type: string;
  label: string;
  description: string;
  icon: LucideIcon;
  category: BlockCategory;

  /** Creates a fresh block with sensible defaults. */
  create: () => T;

  /** Canvas renderer — must produce email-safe markup (tables + inline). */
  Renderer: FC<{ block: T; isPreview?: boolean }>;

  /** Sidebar property panel renderer. */
  PropertiesPanel: FC<{ block: T; onChange: (updates: Partial<T>) => void }>;

  /** Pure JSON → email-safe HTML compile function. */
  compile: (block: T, ctx: CompileContext) => string;

  /** Optional sanity checks; returns a list of warning strings. */
  validate?: (block: T) => string[];

  /** Whether this block can host other blocks (containers). */
  acceptsChildren?: boolean;

  /**
   * When `false`, the right-sidebar PropertyPanel renders the block's
   * `PropertiesPanel` directly without wrapping it in a default
   * "Properties" {@link PropertySection}. Blocks that already use
   * `PropertySection` internally (Text) set this to `false` to avoid
   * a double-section render.
   *
   * Defaults to `true`.
   */
  wrap_in_section?: boolean;
}

const registry = new Map<string, BlockDefinition>();

export function registerBlock<T extends BlockBase>(definition: BlockDefinition<T>): void {
  // The registry stores type-erased definitions. We cast through
  // `unknown` because BlockDefinition<T> is invariant in T (the
  // Renderer accepts T, not BlockBase) — the registry consumer
  // narrows back via the discriminated union when looking up.
  registry.set(definition.type, definition as unknown as BlockDefinition);
}

export function getBlockDefinition(type: string): BlockDefinition | undefined {
  return registry.get(type);
}

export function getRegisteredBlocks(): BlockDefinition[] {
  return Array.from(registry.values());
}

export function getBlocksByCategory(category: BlockCategory): BlockDefinition[] {
  return getRegisteredBlocks().filter((d) => d.category === category);
}

/**
 * Type-erasing helper used by the canvas renderer where the union
 * shape can't easily flow through generics.
 */
export function rendererForBlock(block: Block): BlockDefinition | undefined {
  return registry.get(block.type);
}
