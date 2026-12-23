import { getBlockDefinition } from '@/core/blocks/registry';
import type { Block } from '@/core/schema/blocks';
import { collectBlockIds, findBlock, locateBlock } from '@/core/schema/tree';
import { isCompactNow } from '@/hooks/useMediaQuery';
import { __ } from '@/i18n/helpers';
import { announce } from '@/stores/announcerStore';
import { useEditorStore, type ColumnTarget } from '@/stores/editorStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { getSiblingPosition } from '@/stores/schemaUtils';
import { useSelectionStore } from '@/stores/selectionStore';
import { blockTypeName } from '@/utils/blockName';
import { shownBlockName } from './shownBlock';

/**
 * What the library, the block toolbars and the keyboard do to a block:
 * the change itself plus what surrounds it — selection, focus, and
 * telling screen readers where the block ended up. (The schema store
 * explains by itself why it refuses a change.)
 */

const blocksNow = (): Block[] => useSchemaStore.getState().schema.blocks;

/** The block's element on the canvas. */
export function blockElement(id: string): HTMLElement | null {
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id;
  return document.querySelector<HTMLElement>(`[data-imgsig-block-id="${escaped}"]`);
}

export function scrollBlockIntoView(id: string): void {
  const element = blockElement(id);
  if (element && typeof element.scrollIntoView === 'function') {
    element.scrollIntoView({ block: 'nearest' });
  }
}

/** Once React has drawn the change. */
function afterRender(run: () => void): void {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 0);
}

export function focusBlock(id: string): void {
  const element = blockElement(id);
  if (!element) return;
  element.focus({ preventScroll: true });
  scrollBlockIntoView(id);
}

/**
 * Keyboard and screen reader users go on from the canvas (or the block
 * they were on) when what had the focus is gone and there is no button
 * to return it to.
 */
export function focusCanvas(): void {
  const active = document.activeElement;
  if (active && active !== document.body) return;
  const { selectedBlockId } = useSelectionStore.getState();
  if (selectedBlockId && blockElement(selectedBlockId)) {
    focusBlock(selectedBlockId);
    return;
  }
  document
    .querySelector('.is-canvas-root')
    ?.closest<HTMLElement>('main')
    ?.focus({ preventScroll: true });
}

/** "block 2 of 5", for announcements. */
function position(id: string): [string, string] {
  const found = getSiblingPosition(blocksNow(), id);
  return [String((found?.index ?? 0) + 1), String(found?.count ?? 1)];
}

/** Adds a new block at the end of the signature, or of `column`, and selects it. */
export function addBlockOfType(type: string, column?: ColumnTarget | null): string | null {
  const definition = getBlockDefinition(type);
  if (!definition) return null;
  const block = definition.create() as Block;
  const store = useSchemaStore.getState();
  const added = column
    ? store.addChildToColumn(column.containerId, column.columnId, block)
    : store.addBlock(block);
  if (!added) return null;
  useSelectionStore.getState().select(block.id);
  announceAdded(block);
  afterRender(() => scrollBlockIntoView(block.id));
  return block.id;
}

export function announceAdded(block: Block): void {
  announce(__('%1$s added: block %2$s of %3$s.', blockTypeName(block), ...position(block.id)));
}

export function announceMoved(id: string): void {
  const block = findBlock(blocksNow(), id);
  if (block) announce(__('%1$s moved: block %2$s of %3$s.', shownBlockName(block), ...position(id)));
}

export function stepBlock(id: string, direction: 'up' | 'down'): void {
  const store = useSchemaStore.getState();
  const before = store.schema.blocks;
  if (direction === 'up') store.moveBlockUp(id);
  else store.moveBlockDown(id);
  const block = findBlock(before, id);
  if (!block) return;
  if (blocksNow() === before) {
    announce(
      direction === 'up'
        ? __('%s is already the first block.', shownBlockName(block))
        : __('%s is already the last block.', shownBlockName(block)),
    );
    return;
  }
  announceMoved(id);
  afterRender(() => scrollBlockIntoView(id));
}

/**
 * Deletes a block. Keyboard users who were on it (or on its buttons)
 * continue on the block that takes its place.
 */
export function removeBlock(id: string): boolean {
  const before = blocksNow();
  const place = locateBlock(before, id);
  if (!place) return false;
  const block = place.list[place.index];
  const next =
    place.list[place.index + 1]?.id ?? place.list[place.index - 1]?.id ?? place.container?.id;
  const active = document.activeElement;
  const wasHere =
    active !== null && active.closest('[data-imgsig-block-id], [data-imgsig-block-bar]') !== null;

  if (!useSchemaStore.getState().deleteBlock(id)) return false;
  useSelectionStore.getState().clearSelection();
  if (block) announce(__('%s deleted.', shownBlockName(block)));
  if (wasHere) {
    afterRender(() => {
      if (next) focusBlock(next);
      else document.querySelector<HTMLElement>('[data-imgsig-canvas] button')?.focus();
    });
  }
  return true;
}

export function copyBlockBelow(id: string): void {
  const before = blocksNow();
  const block = findBlock(before, id);
  if (!block) return;
  useSchemaStore.getState().duplicateBlock(id);
  if (blocksNow() !== before) announce(__('%s duplicated.', shownBlockName(block)));
}

export function undoChange(): void {
  if (useSchemaStore.getState().undo()) {
    dropStaleSelection();
    announce(__('Last change undone.'));
  }
}

export function redoChange(): void {
  if (useSchemaStore.getState().redo()) {
    dropStaleSelection();
    announce(__('Change redone.'));
  }
}

/** Undoing "add" takes the selected block away. */
function dropStaleSelection(): void {
  const { selectedBlockId, clearSelection } = useSelectionStore.getState();
  if (selectedBlockId && !collectBlockIds(blocksNow()).includes(selectedBlockId)) clearSelection();
}

/** Goes to the settings of the selected block: the right panel, or its sheet on small screens. */
export function editSelectedBlock(): void {
  if (isCompactNow()) useEditorStore.getState().openSheet('properties');
  afterRender(() => {
    document.querySelector<HTMLElement>('[data-imgsig-properties]')?.focus({ preventScroll: true });
  });
}
