import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EditorShell } from '@/editor/EditorShell';
import { useCanvasDataStore } from '@/stores/canvasDataStore';
import { useDeviceStore } from '@/stores/deviceStore';
import { useEditorStore } from '@/stores/editorStore';
import { useHistoryStore } from '@/stores/historyStore';
import { useLinkStore } from '@/stores/linkStore';
import { useSchemaStore, endHistoryBurst } from '@/stores/schemaStore';
import { useSelectionStore } from '@/stores/selectionStore';
import { createEmptySchema } from '@/core/schema/signature';
import type { Block, ContainerBlock } from '@/core/schema/blocks';
import { RichTextEditor } from '@/tiptap/RichTextEditor';
import { container, text } from '../fixtures/containers';
import '@/core/blocks';

/** Answers `(max-width: …px)` as a screen this wide would. */
function screenWidth(width: number): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width <= Number(/max-width:\s*([\d.]+)px/.exec(query)?.[1] ?? 0),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const blocks = (): Block[] => useSchemaStore.getState().schema.blocks;
const onCanvas = (id: string): HTMLElement =>
  document.querySelector<HTMLElement>(`.is-canvas-root [data-imgsig-block-id="${id}"] > div`)!;
const tools = (): HTMLElement => screen.getByRole('navigation', { name: 'Tools' });
const bar = (): HTMLElement => screen.getByRole('region', { name: 'Block actions' });

function open(...seed: Block[]): void {
  const schema = createEmptySchema();
  schema.blocks.push(...seed);
  useSchemaStore.setState({ schema, hasUserEdited: false });
  render(<EditorShell />);
}

beforeAll(async () => {
  await RichTextEditor.preload();
});

beforeEach(() => {
  screenWidth(360);
  useHistoryStore.setState({ past: [], future: [] });
  useSelectionStore.setState({ selectedBlockId: null, hoveredBlockId: null, tabStopId: null });
  useEditorStore.setState({ modal: null, sheet: null, addTo: null });
  useDeviceStore.setState({ device: null });
  useCanvasDataStore.setState({ showData: true });
  useLinkStore.getState().reset();
  endHistoryBurst();
});

afterEach(() => vi.unstubAllGlobals());

describe('editor on a phone', () => {
  it('has one canvas, no sidebars, and a bar with the tools', () => {
    open(text('a', 'Ana'));
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(within(tools()).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Add',
      'Layers',
      'Templates',
      'Your details',
      'Preview',
    ]);
  });

  it('adds a block from the sheet and closes it to show the block', () => {
    open(text('a', 'Ana'));
    fireEvent.click(within(tools()).getByRole('button', { name: 'Add' }));
    const sheet = screen.getByRole('region', { name: 'Add a block' });
    expect(sheet).toHaveFocus();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Heading' }));
    expect(blocks().map((b) => b.type)).toEqual(['text', 'heading']);
    expect(screen.queryByRole('region', { name: 'Add a block' })).toBeNull();
    expect(bar()).toHaveTextContent('Heading');
  });

  it('adds into the empty column whose button was pressed', () => {
    open(container('c', [[text('a')], []]));
    fireEvent.click(screen.getByRole('button', { name: 'Add here' }));
    const sheet = screen.getByRole('region', { name: 'Add a block' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Text' }));
    expect(blocks()).toHaveLength(1);
    expect((blocks()[0] as ContainerBlock).columns[1]!.children).toHaveLength(1);
  });

  it('moves, copies and deletes the selected block with buttons, and undoes it', () => {
    open(text('a', 'Ana'), text('b', 'CTO'));
    fireEvent.click(onCanvas('a'));
    expect(bar()).toHaveTextContent('Ana');
    expect(within(bar()).getByRole('button', { name: 'Move up' })).toBeDisabled();

    fireEvent.click(within(bar()).getByRole('button', { name: 'Move down' }));
    expect(blocks().map((b) => b.id)).toEqual(['b', 'a']);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Delete' }));
    expect(blocks().map((b) => b.id)).toEqual(['b']);
    expect(tools()).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(blocks().map((b) => b.id)).toEqual(['b', 'a']);
  });

  it('opens the settings with a second tap, and Escape closes only them', () => {
    open(text('a', 'Ana'));
    fireEvent.click(onCanvas('a'));
    expect(screen.queryByRole('region', { name: 'Text' })).toBeNull();
    fireEvent.click(onCanvas('a'));
    expect(screen.getByRole('region', { name: 'Text' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Text' })).toBeNull();
    expect(useSelectionStore.getState().selectedBlockId).toBe('a');
  });

  it('closes a sheet with Escape while typing, and goes on from the block', async () => {
    open(text('a', 'Ana'));
    fireEvent.click(onCanvas('a'));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Edit' }));
    const field = within(screen.getByRole('region', { name: 'Text' })).getAllByRole('textbox')[0]!;
    act(() => field.focus());
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Text' })).toBeNull();
    await waitFor(() => expect(onCanvas('a').parentElement).toHaveFocus());
  });

  it('closes the settings of a block that is gone', () => {
    open(text('a', 'Ana'), text('b'));
    fireEvent.click(onCanvas('a'));
    fireEvent.click(onCanvas('a'));
    act(() => {
      useSchemaStore.getState().deleteBlock('a');
    });
    expect(screen.queryByRole('region', { name: 'Text' })).toBeNull();
    expect(tools()).toBeInTheDocument();
  });

  it('keeps the rest of the top bar in "More"', () => {
    open(text('a'));
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    const sheet = screen.getByRole('region', { name: 'Options' });
    expect(within(sheet).getByLabelText('Signature name')).toBeInTheDocument();
    expect(within(sheet).getByLabelText('Status')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Redo' })).toBeDisabled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Desktop' }));
    expect(useDeviceStore.getState().device).toBe('desktop');
  });

  it('says who manages a block that can only be read', () => {
    useLinkStore.setState({
      mode: 'linked',
      templateId: 4,
      employeeMode: 'locked_design',
      canBypassLocks: false,
      canManageLocks: false,
      templateName: 'Corporate',
    });
    open({ ...text('a', 'Ana'), locked: true } as Block, text('b'));
    expect(within(tools()).queryByRole('button', { name: 'Add' })).toBeNull();
    fireEvent.click(onCanvas('a'));
    expect(bar()).toHaveTextContent('This block is locked');
    expect(within(bar()).queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});

describe('editor on a desktop', () => {
  it('keeps the sidebars and has no bar at the bottom', () => {
    screenWidth(1280);
    open(text('a', 'Ana'));
    expect(screen.getAllByRole('complementary').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('navigation', { name: 'Tools' })).toBeNull();
    fireEvent.click(onCanvas('a'));
    expect(screen.getByRole('toolbar', { name: 'Block actions' })).toBeInTheDocument();
  });

  it('goes to the settings with Enter and back to the block with Escape', async () => {
    screenWidth(1280);
    open(text('a', 'Ana'));
    const block = screen.getByRole('treeitem', { name: 'Text: Ana' });
    act(() => block.focus());
    fireEvent.keyDown(block, { key: 'Enter' }); // selects it
    fireEvent.keyDown(block, { key: 'Enter' });
    const settings = screen.getByRole('complementary', { name: 'Settings' });
    await waitFor(() => expect(settings).toHaveFocus());
    const field = within(settings).getAllByRole('textbox')[0]!;
    act(() => field.focus());
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(block).toHaveFocus();
    expect(useSelectionStore.getState().selectedBlockId).toBe('a');
  });
});
