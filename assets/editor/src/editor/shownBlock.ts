import type { Block } from '@/core/schema/blocks';
import { resolvedVariables } from '@/core/compiler/variables';
import { useCanvasVariables } from '@/hooks/useCanvasVariables';
import { useCanvasDataStore } from '@/stores/canvasDataStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { blockName } from '@/utils/blockName';

/**
 * Names of blocks as the canvas shows them: "Text: Ana López" while it
 * shows the data, "Text: {{name}}" while it shows the fields.
 */

/** The values to name blocks with, or undefined while the canvas shows field names. */
export function useShownVariables(): Record<string, string> | undefined {
  const showData = useCanvasDataStore((s) => s.showData);
  const variables = useCanvasVariables();
  return showData ? variables : undefined;
}

/** `blockName()` for event handlers and announcements. */
export function shownBlockName(block: Block): string {
  const variables = useCanvasDataStore.getState().showData
    ? resolvedVariables(useSchemaStore.getState().schema.variables ?? {})
    : undefined;
  return blockName(block, { variables });
}
