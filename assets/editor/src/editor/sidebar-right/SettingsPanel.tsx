import type { FC } from 'react';
import type { Block } from '@/core/schema/blocks';
import { editableFields, lockedBlockIds } from '@/core/schema/locks';
import { useEditPolicy } from '@/stores/linkStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { CanvasProperties } from './CanvasProperties';
import { ContentOnlyPanel, LockedCanvasPanel, LockedNotice } from './LockedBlockPanel';
import { PropertyPanel } from './PropertyPanel';

/**
 * Settings of a block, or of the whole signature without one: the body
 * of the right sidebar and of the sheets that replace it on small
 * screens.
 *
 * Locks (1.3.0): when the lock policy applies, a locked block shows a
 * notice instead of its properties, a `locked_design` template exposes
 * only the text of unlocked text-like blocks, and a fixed canvas shows
 * only the signature's variables.
 */
export const SettingsPanel: FC<{ block?: Block }> = ({ block }) => {
  const policy = useEditPolicy();
  const isLocked = useSchemaStore((s) =>
    block ? lockedBlockIds(s.schema.blocks).has(block.id) : false,
  );

  if (!block) return policy.canvasLocked ? <LockedCanvasPanel /> : <CanvasProperties />;

  // Keyed by block id so moving the selection from one block to another
  // (or to a block of the same type) mounts a fresh panel. Without the
  // key React reused the previous block's panel instance — its Tiptap
  // editor kept block A's text and typing then wrote that text into
  // block B.
  const fields = editableFields(policy, block, isLocked);
  if (fields === 'all') return <PropertyPanel key={block.id} block={block} />;
  if (fields.length > 0) return <ContentOnlyPanel key={block.id} block={block} />;
  return <LockedNotice reason={isLocked ? 'locked' : 'design'} />;
};
