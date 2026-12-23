import { useEffect, type FC, type ReactNode } from 'react';
import { BlockLibrary } from '@/editor/sidebar-left/BlockLibrary';
import { LayersPanel } from '@/editor/sidebar-left/LayersPanel';
import { SettingsPanel } from '@/editor/sidebar-right/SettingsPanel';
import { __ } from '@/i18n/helpers';
import { useEditorStore, type EditorSheet } from '@/stores/editorStore';
import { useEditPolicy } from '@/stores/linkStore';
import { findBlockByIdDeep, useSchemaStore } from '@/stores/schemaStore';
import { useSelectionStore } from '@/stores/selectionStore';
import { blockTypeName } from '@/utils/blockName';
import { BlockBar, ToolsBar } from './BottomBar';
import { MoreSheet } from './MoreSheet';
import { Sheet } from './Sheet';

/**
 * Phones and tablets (under 1024 px): the signature takes the whole
 * width, and what the sidebars hold on a desktop opens as a sheet from
 * the bar at the bottom. With a block selected the bar turns into that
 * block's actions.
 */
export const CompactWorkspace: FC<{ children: ReactNode }> = ({ children }) => {
  const sheet = useEditorStore((s) => s.sheet);
  const closeSheet = useEditorStore((s) => s.closeSheet);
  const { fieldsOnly } = useEditPolicy();
  const selectedId = useSelectionStore((s) => s.selectedBlockId);
  const block = useSchemaStore((s) =>
    selectedId ? findBlockByIdDeep(s.schema.blocks, selectedId) : undefined,
  );

  // The block the sheet was about is gone (undone, deleted).
  useEffect(() => {
    if (sheet === 'properties' && !block) closeSheet();
  }, [sheet, block, closeSheet]);
  // Leaving the small-screen layout (turning a tablet) starts clean.
  useEffect(() => closeSheet, [closeSheet]);

  const content = sheetContent(sheet, block);

  return (
    <div className="is-workspace">
      {children}
      {content ? (
        <Sheet key={sheet} title={content.title} name={content.title} onClose={closeSheet}>
          {content.body}
        </Sheet>
      ) : fieldsOnly ? null : block ? (
        <BlockBar block={block} />
      ) : (
        <ToolsBar />
      )}
    </div>
  );
};

function sheetContent(
  sheet: EditorSheet,
  block: ReturnType<typeof findBlockByIdDeep>,
): { title: string; body: ReactNode } | null {
  switch (sheet) {
    case 'blocks':
      return { title: __('Add a block'), body: <BlockLibrary /> };
    case 'layers':
      return { title: __('Layers'), body: <LayersPanel /> };
    case 'canvas':
      return { title: __('Font, colors and width'), body: <SettingsPanel /> };
    case 'more':
      return { title: __('Options'), body: <MoreSheet /> };
    case 'properties':
      return block ? { title: blockTypeName(block), body: <SettingsPanel block={block} /> } : null;
    default:
      return null;
  }
}
