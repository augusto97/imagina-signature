import type { FC } from 'react';
import { useDraggable } from '@dnd-kit/core';
import type { LucideIcon } from 'lucide-react';
import { addBlockOfType } from '@/editor/blockActions';
import { useIsCompact } from '@/hooks/useMediaQuery';
import { __ } from '@/i18n/helpers';
import { useEditorStore } from '@/stores/editorStore';

interface Props {
  type: string;
  label: string;
  /** Registry description, shown as the card's tooltip. */
  description?: string;
  icon: LucideIcon;
}

/**
 * One library card.
 *
 * Click, Enter or Space → append the block at the end (low-friction
 *          default) and select it. On phones and tablets it goes to the
 *          column the sheet was opened from, if any, and the sheet
 *          closes so the block shows.
 * Drag   → drop onto a precise position via dnd-kit; the data payload
 *          carries `{ source: 'library', blockType }` so the shared
 *          drag handler in {@link useDragAndDrop} knows how to route
 *          the drop.
 */
export const BlockCard: FC<Props> = ({ type, label, description, icon: Icon }) => {
  // The sheet covers the canvas: dragging would only get in the way of scrolling.
  const compact = useIsCompact();
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: `library-${type}`,
    data: { source: 'library', blockType: type },
    disabled: compact,
  });

  const handleClick = () => {
    if (!compact) {
      addBlockOfType(type);
      return;
    }
    const { addTo, closeSheet } = useEditorStore.getState();
    if (addBlockOfType(type, addTo)) closeSheet();
  };

  return (
    <button
      ref={setNodeRef}
      type="button"
      className="is-block-card group flex aspect-[4/3] cursor-pointer lg:cursor-grab flex-col items-center justify-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] px-2 py-3 text-[11px] font-medium text-[var(--text-secondary)] transition-all duration-150 hover:-translate-y-px hover:border-[var(--accent)] hover:bg-[var(--bg-selected)] hover:text-[var(--accent)] hover:shadow-sm lg:active:cursor-grabbing"
      // i18n-dynamic: registry descriptions are listed in i18n/dynamic-strings.ts.
      title={description ? __(description) : undefined}
      style={{ opacity: isDragging ? 0.4 : 1 }}
      onClick={handleClick}
      // Pointer only: with dnd-kit's key handler (and its `attributes`)
      // Enter would pick the card up instead of adding the block.
      onPointerDown={listeners?.onPointerDown as React.PointerEventHandler | undefined}
    >
      <Icon size={20} strokeWidth={1.6} aria-hidden="true" className="text-[var(--text-secondary)] transition-colors group-hover:text-[var(--accent)]" />
      {/* i18n-dynamic: registry labels are listed in i18n/dynamic-strings.ts. */}
      <span className="text-[11px] leading-tight max-lg:text-[12.5px]">{__(label)}</span>
    </button>
  );
};
