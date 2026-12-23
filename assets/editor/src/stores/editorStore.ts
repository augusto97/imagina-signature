import { create } from 'zustand';

/**
 * UI-only editor state — active tab, open sheet, modal flags.
 * Decoupled from the schema so opening / closing a panel never marks
 * the document dirty.
 */
type LeftSidebarTab = 'blocks' | 'layers';
export type EditorModal =
  | 'preview'
  | 'export'
  | 'template-picker'
  | 'save-as-template'
  | 'onboarding'
  | 'your-details'
  | 'history'
  | null;

/** Panels that slide over the bottom of the screen on phones and tablets (`editor/compact/`). */
export type EditorSheet = 'blocks' | 'layers' | 'properties' | 'canvas' | 'more' | null;

/** A column of a container. */
export interface ColumnTarget {
  containerId: string;
  columnId: string;
}

interface EditorState {
  leftSidebarTab: LeftSidebarTab;
  modal: EditorModal;
  sheet: EditorSheet;
  /** Where the `blocks` sheet puts what is picked in it; null = the end of the signature. */
  addTo: ColumnTarget | null;

  setLeftSidebarTab: (tab: LeftSidebarTab) => void;
  openModal: (modal: EditorModal) => void;
  closeModal: () => void;
  openSheet: (sheet: EditorSheet, addTo?: ColumnTarget) => void;
  closeSheet: () => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  leftSidebarTab: 'blocks',
  modal: null,
  sheet: null,
  addTo: null,

  setLeftSidebarTab: (tab) => set({ leftSidebarTab: tab }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  openSheet: (sheet, addTo) => set({ sheet, addTo: addTo ?? null }),
  closeSheet: () => set({ sheet: null, addTo: null }),
}));
