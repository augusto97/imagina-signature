import type { FC, ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  Layers,
  LayoutTemplate,
  Lock,
  Plus,
  SlidersHorizontal,
  Trash2,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { Block } from '@/core/schema/blocks';
import { canRestructureBlock, editableFields, lockedBlockIds } from '@/core/schema/locks';
import { copyBlockBelow, removeBlock, stepBlock } from '@/editor/blockActions';
import {
  PreviewDialog,
  TemplatePickerDialog,
  YourDetailsDialog,
} from '@/editor/modals/lazyDialogs';
import { useShownVariables } from '@/editor/shownBlock';
import { __ } from '@/i18n/helpers';
import { onBehalfOf } from '@/services/onBehalf';
import { useEditorStore } from '@/stores/editorStore';
import { useEditPolicy } from '@/stores/linkStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { getSiblingPosition } from '@/stores/schemaUtils';
import { useSelectionStore } from '@/stores/selectionStore';
import { cn } from '@/utils/cn';
import { blockSummary, blockTypeName } from '@/utils/blockName';

interface ItemProps {
  icon: LucideIcon;
  label: ReactNode;
  onClick: () => void;
  onPointerDown?: () => void;
  disabled?: boolean;
  tone?: 'accent' | 'danger';
}

const Item: FC<ItemProps> = ({ icon: Icon, label, onClick, onPointerDown, disabled, tone }) => (
  <button
    type="button"
    onClick={onClick}
    onPointerDown={onPointerDown}
    disabled={disabled}
    className={cn(
      'is-bar-item',
      tone === 'accent' && 'text-[var(--accent)]',
      tone === 'danger' && 'text-red-700',
    )}
  >
    <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
    <span>{label}</span>
  </button>
);

/** Bottom bar on phones and tablets: what can be added or opened. */
export const ToolsBar: FC = () => {
  const openSheet = useEditorStore((s) => s.openSheet);
  const openModal = useEditorStore((s) => s.openModal);
  const policy = useEditPolicy();

  return (
    <nav aria-label={__('Tools')} className="is-bar">
      <div className="is-bar-items">
        {!policy.structureLocked && (
          <Item
            icon={Plus}
            label={__('Add')}
            onClick={() => openSheet('blocks')}
            tone="accent"
          />
        )}
        <Item icon={Layers} label={__('Layers')} onClick={() => openSheet('layers')} />
        {!policy.enforced && (
          <Item
            icon={LayoutTemplate}
            label={__('Templates')}
            onClick={() => openModal('template-picker')}
            onPointerDown={() => void TemplatePickerDialog.preload()}
          />
        )}
        <Item
          icon={UserRound}
          label={onBehalfOf() ? __('Their details') : __('Your details')}
          onClick={() => openModal('your-details')}
          onPointerDown={() => void YourDetailsDialog.preload()}
        />
        <Item
          icon={Eye}
          label={__('Preview')}
          onClick={() => openModal('preview')}
          onPointerDown={() => void PreviewDialog.preload()}
        />
      </div>
    </nav>
  );
};

/** Takes the place of {@link ToolsBar} while a block is selected: what can be done with it. */
export const BlockBar: FC<{ block: Block }> = ({ block }) => {
  const openSheet = useEditorStore((s) => s.openSheet);
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const blocks = useSchemaStore((s) => s.schema.blocks);
  const policy = useEditPolicy();
  const locked = lockedBlockIds(blocks).has(block.id);
  const fields = editableFields(policy, block, locked);
  const canEdit = fields === 'all' || fields.length > 0;
  const canMove = canRestructureBlock(policy, locked);
  const place = getSiblingPosition(blocks, block.id);
  const summary = blockSummary(block, { max: 60, variables: useShownVariables() });

  return (
    <section aria-label={__('Block actions')} className="is-bar" data-imgsig-block-bar="">
      <div className="is-bar-title">
        <p className="min-w-0 flex-1 truncate text-[13px] text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--text-primary)]">{blockTypeName(block)}</span>
          {summary && <span className="ml-1.5">{summary}</span>}
        </p>
        <button
          type="button"
          onClick={clearSelection}
          aria-label={__('Deselect block')}
          className="is-icon-btn -mr-2"
        >
          <X size={18} />
        </button>
      </div>
      <div className="is-bar-items">
        {canEdit && (
          <Item
            icon={SlidersHorizontal}
            label={__('Edit')}
            onClick={() => openSheet('properties')}
            tone="accent"
          />
        )}
        {canMove ? (
          <>
            <Item
              icon={ArrowUp}
              label={__('Move up')}
              disabled={!place || place.index === 0}
              onClick={() => stepBlock(block.id, 'up')}
            />
            <Item
              icon={ArrowDown}
              label={__('Move down')}
              disabled={!place || place.index >= place.count - 1}
              onClick={() => stepBlock(block.id, 'down')}
            />
            <Item
              icon={Copy}
              label={__('Duplicate')}
              onClick={() => copyBlockBelow(block.id)}
            />
            <Item
              icon={Trash2}
              label={__('Delete')}
              onClick={() => removeBlock(block.id)}
              tone="danger"
            />
          </>
        ) : (
          <p className="flex flex-[4] items-center justify-center gap-2 px-3 text-[12.5px] leading-snug text-[var(--text-secondary)]">
            <Lock size={14} className="shrink-0" aria-hidden="true" />
            {locked
              ? __('This block is locked')
              : __('Managed by your company template')}
          </p>
        )}
      </div>
    </section>
  );
};
