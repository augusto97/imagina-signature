/**
 * What to do when the server holds a newer version than the one this
 * page was editing (1.4.0) — pure functions, see `services/persistence.ts`
 * for the flow around them.
 *
 * `base` is the last version this page and the server agreed on, `mine`
 * what is on the canvas now and `theirs` what the server has. When
 * nothing the user did would be lost, both are combined without asking;
 * otherwise the user decides.
 */

import type { Block } from '@/core/schema/blocks';
import type { BlockOverride, SignatureSchema } from '@/core/schema/signature';
import { applicableOverrides, applyOverrides, OVERRIDE_FIELDS } from '@/core/schema/locks';
import { migrateSchema, schemaNeedsMigration } from '@/core/schema/migrate';
import { walkBlocks } from '@/core/schema/tree';
import { sameJson } from '@/utils/sameJson';

/** `value` as a signature schema in the current version, or null when it isn't one. */
export function readSchema(value: unknown): SignatureSchema | null {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !Array.isArray((value as { blocks?: unknown }).blocks)
  ) {
    return null;
  }
  const schema = value as SignatureSchema;
  return schemaNeedsMigration(schema) ? migrateSchema(schema) : schema;
}

/** Same signature, whatever its timestamps say (`meta` changes with every edit). */
export function sameContent(a: SignatureSchema, b: SignatureSchema): boolean {
  return sameJson({ ...a, meta: null }, { ...b, meta: null });
}

/**
 * Fields the editor fills in by itself (`BackgroundAssetSync` uploads
 * the file again whenever they are missing or outdated): never
 * something the user would miss.
 */
const GENERATED_FIELDS: Readonly<Record<string, readonly string[]>> = {
  qr_code: ['image_url', 'image_hash'],
  vcard: ['vcf_url', 'vcf_hash'],
};

/** {@link sameContent}, generated files aside. */
function sameWork(a: SignatureSchema, b: SignatureSchema): boolean {
  return (
    sameContent(a, b) ||
    sameContent(
      { ...a, blocks: blocksWithout(a.blocks, generatedFields) },
      { ...b, blocks: blocksWithout(b.blocks, generatedFields) },
    )
  );
}

const generatedFields = (block: Block): readonly string[] => GENERATED_FIELDS[block.type] ?? [];

/** Deep copy of `blocks` without the fields `drop` names for each block. */
function blocksWithout(blocks: Block[], drop: (block: Block) => readonly string[]): Block[] {
  const copy = JSON.parse(JSON.stringify(blocks)) as Block[];
  walkBlocks(copy, (block) => {
    for (const field of drop(block)) delete (block as unknown as Record<string, unknown>)[field];
  });
  return copy;
}

export interface MergeResult {
  schema: SignatureSchema;
  /** The result carries changes of the user that the server doesn't have yet. */
  addsMine: boolean;
  /** The result has something the canvas wasn't showing. */
  addsTheirs: boolean;
}

/**
 * The version that keeps everything the user did, or null when only the
 * user can decide.
 *
 *  - Nothing changed on the canvas, or both sides made the same change:
 *    the server's version.
 *  - `linked` (the signature follows a company template on both sides)
 *    and the user only changed their own data — details and texts: the
 *    server's design with that data. This is what a template update looks
 *    like, and nobody should be asked about it.
 */
export function mergeVersions(
  base: SignatureSchema | null,
  mine: SignatureSchema,
  theirs: SignatureSchema,
  linked: boolean,
): MergeResult | null {
  if (sameWork(mine, theirs)) return { schema: theirs, addsMine: false, addsTheirs: false };
  if (base !== null && sameWork(mine, base)) {
    return { schema: theirs, addsMine: false, addsTheirs: true };
  }
  if (base === null || !linked) return null;
  if (!sameWork(withoutOwnData(mine, base), withoutOwnData(base, mine))) return null;

  const variables = mergeChanges(base.variables, mine.variables, theirs.variables);
  const overrides = mergeChanges(base.overrides, mine.overrides, theirs.overrides);
  if (variables === null || overrides === null) return null;

  // A text whose block the new design no longer has can't be kept.
  const changed: Record<string, BlockOverride> = {};
  for (const [id, entry] of Object.entries(mine.overrides ?? {})) {
    if (!sameJson(entry, base.overrides?.[id])) changed[id] = entry;
  }
  const kept = applicableOverrides(changed, theirs.blocks);
  if (Object.keys(kept).length !== Object.keys(changed).length) return null;

  return {
    schema: {
      ...theirs,
      variables,
      overrides,
      blocks: applyOverrides(theirs.blocks, kept),
    },
    addsMine: true,
    addsTheirs: true,
  };
}

/**
 * `theirs` with the entries `mine` changed since `base`; null when both
 * sides changed the same entry to different values.
 */
function mergeChanges<T>(
  base: Record<string, T> | undefined,
  mine: Record<string, T> | undefined,
  theirs: Record<string, T> | undefined,
): Record<string, T> | null {
  const before = base ?? {};
  const local = mine ?? {};
  const remote = theirs ?? {};
  const out: Record<string, T> = { ...remote };
  for (const key of new Set([...Object.keys(before), ...Object.keys(local)])) {
    if (sameJson(local[key], before[key])) continue;
    if (!sameJson(remote[key], before[key]) && !sameJson(remote[key], local[key])) return null;
    const value = local[key];
    if (value === undefined) delete out[key];
    else out[key] = value;
  }
  return out;
}

/**
 * `schema` without the user's details and without the texts either
 * version overrides: what is left is the company's design.
 */
function withoutOwnData(schema: SignatureSchema, other: SignatureSchema): SignatureSchema {
  const own = new Set([
    ...Object.keys(schema.overrides ?? {}),
    ...Object.keys(other.overrides ?? {}),
  ]);
  const { overrides: _overrides, ...design } = schema;
  return {
    ...design,
    variables: {},
    blocks: blocksWithout(schema.blocks, (block) =>
      own.has(block.id) ? (OVERRIDE_FIELDS[block.type] ?? []) : [],
    ),
  };
}
