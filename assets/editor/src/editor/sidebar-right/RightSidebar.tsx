import type { FC } from 'react';
import { Settings2 } from 'lucide-react';
import { focusBlock } from '@/editor/blockActions';
import { useSchemaStore, findBlockByIdDeep } from '@/stores/schemaStore';
import { useSelectionStore } from '@/stores/selectionStore';
import { __ } from '@/i18n/helpers';
import { blockTypeName } from '@/utils/blockName';
import { SettingsPanel } from './SettingsPanel';

/**
 * Right sidebar — switches between block properties and canvas
 * properties depending on whether anything is selected. Header
 * surfaces the selected block's type as a small breadcrumb. Enter on a
 * block comes here, Escape goes back to it.
 */
export const RightSidebar: FC = () => {
  const selectedId = useSelectionStore((s) => s.selectedBlockId);
  // Walks into Container children too, so nested blocks are
  // editable from the same property panel as top-level blocks.
  const block = useSchemaStore((s) =>
    selectedId ? findBlockByIdDeep(s.schema.blocks, selectedId) : undefined,
  );

  return (
    <aside
      aria-label={__('Settings')}
      tabIndex={-1}
      data-imgsig-properties=""
      onKeyDown={(event) => {
        // The way back from Enter on a block; menus close first on their own.
        if (event.key !== 'Escape' || event.nativeEvent.isComposing || !block) return;
        event.preventDefault();
        focusBlock(block.id);
      }}
      className="flex w-72 shrink-0 flex-col border-l border-[var(--border-default)] bg-[var(--bg-panel)]"
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--border-default)] px-4">
        <Settings2 size={14} className="text-[var(--text-muted)]" aria-hidden="true" />
        <h2 className="flex min-w-0 items-center gap-1.5">
          <span className="is-section-label">{block ? __('Block') : __('Canvas')}</span>
          {block && (
            <>
              <span className="text-[10px] text-[var(--text-muted)]" aria-hidden="true">
                /
              </span>
              <span className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                {blockTypeName(block)}
              </span>
            </>
          )}
        </h2>
      </div>
      <div className="flex-1 overflow-y-auto">
        <SettingsPanel block={block} />
      </div>
    </aside>
  );
};
