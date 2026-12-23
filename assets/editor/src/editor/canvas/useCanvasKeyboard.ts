import { useEffect, type FocusEvent, type KeyboardEvent, type RefObject } from 'react';
import type { Block } from '@/core/schema/blocks';
import { childLists, collectBlockIds, findBlock, locateBlock } from '@/core/schema/tree';
import { editSelectedBlock, focusBlock, removeBlock, stepBlock } from '@/editor/blockActions';
import { useSchemaStore } from '@/stores/schemaStore';
import { useSelectionStore } from '@/stores/selectionStore';

/** The block an event happened in; null for its toolbar and for the canvas itself. */
function blockIdOf(target: EventTarget | null): string | null {
  if (!(target instanceof HTMLElement)) return null;
  if (target.closest('[role="toolbar"], button, input, select, textarea')) return null;
  return (
    target.closest('[data-imgsig-block-id]')?.getAttribute('data-imgsig-block-id') ?? null
  );
}

function neighbour(blocks: Block[], id: string, key: string): string | undefined {
  const order = collectBlockIds(blocks);
  switch (key) {
    case 'ArrowDown':
      return order[order.indexOf(id) + 1];
    case 'ArrowUp':
      return order[order.indexOf(id) - 1];
    case 'Home':
      return order[0];
    case 'End':
      return order[order.length - 1];
    case 'ArrowRight': {
      const block = findBlock(blocks, id);
      return block ? childLists(block).flat()[0]?.id : undefined;
    }
    case 'ArrowLeft':
      return locateBlock(blocks, id)?.container?.id;
    default:
      return undefined;
  }
}

/**
 * Keyboard for the canvas, which is a tree of blocks with a single Tab
 * stop: arrows, Home and End go from block to block (and select it),
 * Right / Left enter and leave a container, Alt + Up / Down moves the
 * block, Enter goes to its settings, Delete removes it.
 */
export function useCanvasKeyboard(canvas: RefObject<HTMLElement>): {
  onKeyDown: (event: KeyboardEvent) => void;
  onFocus: (event: FocusEvent) => void;
} {
  const blocks = useSchemaStore((s) => s.schema.blocks);
  const selectedId = useSelectionStore((s) => s.selectedBlockId);

  // Exactly one block can be reached with Tab: the selected one, the last
  // one that had the focus, or the first.
  useEffect(() => {
    const { tabStopId, setTabStop } = useSelectionStore.getState();
    const ids = collectBlockIds(blocks);
    const kept = [selectedId, tabStopId].find((id) => id !== null && ids.includes(id));
    setTabStop(kept ?? ids[0] ?? null);
  }, [blocks, selectedId]);

  // Links are part of the picture here: they can't be followed, so Tab
  // doesn't stop at them.
  useEffect(() => {
    const root = canvas.current;
    if (!root) return undefined;
    const skipLinks = (): void => {
      root.querySelectorAll<HTMLAnchorElement>('a[href]:not([tabindex="-1"])').forEach((link) => {
        link.tabIndex = -1;
      });
    };
    skipLinks();
    const observer = new MutationObserver(skipLinks);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [canvas]);

  return {
    onFocus: (event) => {
      const id = blockIdOf(event.target);
      if (id) useSelectionStore.getState().setTabStop(id);
    },
    onKeyDown: (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
      const id = blockIdOf(event.target);
      if (!id) return;
      const { key } = event;

      if (event.altKey) {
        if (key !== 'ArrowUp' && key !== 'ArrowDown') return;
        event.preventDefault();
        stepBlock(id, key === 'ArrowUp' ? 'up' : 'down');
        return;
      }
      if (event.shiftKey) return;

      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        if (useSelectionStore.getState().selectedBlockId === id) editSelectedBlock();
        else useSelectionStore.getState().select(id);
        return;
      }
      if (key === 'Delete' || key === 'Backspace') {
        event.preventDefault();
        removeBlock(id);
        return;
      }
      if (/^(Arrow|Home$|End$)/.test(key)) {
        event.preventDefault();
        const next = neighbour(useSchemaStore.getState().schema.blocks, id, key);
        if (!next) return;
        useSelectionStore.getState().select(next);
        focusBlock(next);
      }
    },
  };
}
