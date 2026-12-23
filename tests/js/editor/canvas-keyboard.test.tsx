import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DndContext } from '@dnd-kit/core';
import { Announcer } from '@/components/shared/Announcer';
import { Canvas } from '@/editor/canvas/Canvas';
import { BlockLibrary } from '@/editor/sidebar-left/BlockLibrary';
import { useSchemaStore, endHistoryBurst } from '@/stores/schemaStore';
import { useAnnouncerStore } from '@/stores/announcerStore';
import { useHistoryStore } from '@/stores/historyStore';
import { useLinkStore } from '@/stores/linkStore';
import { useSelectionStore } from '@/stores/selectionStore';
import { createEmptySchema } from '@/core/schema/signature';
import type { Block } from '@/core/schema/blocks';
import { container, text } from '../fixtures/containers';
import '@/core/blocks';

const order = (): string[] => useSchemaStore.getState().schema.blocks.map((b) => b.id);
const block = (id: string): HTMLElement =>
  document.querySelector<HTMLElement>(`[data-imgsig-block-id="${id}"]`)!;
const said = (): string => document.querySelector('[data-imgsig-announcer]')!.textContent ?? '';
const press = (id: string, key: string, more = {}): void => {
  fireEvent.keyDown(block(id), { key, ...more });
};

function open(...blocks: Block[]): void {
  const schema = createEmptySchema();
  schema.blocks.push(...blocks);
  useSchemaStore.setState({ schema, hasUserEdited: false });
  render(
    <DndContext>
      <BlockLibrary />
      <Canvas />
      <Announcer />
    </DndContext>,
  );
}

beforeEach(() => {
  useHistoryStore.setState({ past: [], future: [] });
  useSelectionStore.setState({ selectedBlockId: null, hoveredBlockId: null, tabStopId: null });
  useAnnouncerStore.setState({ message: '', serial: 0 });
  useLinkStore.getState().reset();
  endHistoryBurst();
});

describe('canvas by keyboard', () => {
  it('is a tree with a single Tab stop, whose items say what they show', () => {
    open(text('a', 'Ana'), text('b', 'CTO'));
    expect(screen.getByRole('tree', { name: 'Signature' })).toBeInTheDocument();
    expect(screen.getByRole('treeitem', { name: 'Text: Ana' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('treeitem', { name: 'Text: CTO' })).toHaveAttribute('tabindex', '-1');
  });

  it('goes from block to block and in and out of a container', () => {
    open(text('a'), container('c', [[text('d')], [text('e')]]), text('b'));
    act(() => block('a').focus());
    press('a', 'ArrowDown');
    expect(block('c')).toHaveFocus();
    expect(useSelectionStore.getState().selectedBlockId).toBe('c');
    press('c', 'ArrowRight');
    expect(block('d')).toHaveFocus();
    press('d', 'ArrowLeft');
    expect(block('c')).toHaveFocus();
    press('c', 'End');
    expect(block('b')).toHaveFocus();
    expect(block('b')).toHaveAttribute('tabindex', '0');
  });

  it('moves a block with Alt + arrows and says where it is', () => {
    open(text('a', 'Ana'), text('b', 'CTO'));
    press('a', 'ArrowDown', { altKey: true });
    expect(order()).toEqual(['b', 'a']);
    expect(said()).toBe('Text: Ana moved: block 2 of 2.');
    press('a', 'ArrowDown', { altKey: true });
    expect(order()).toEqual(['b', 'a']);
    expect(said()).toBe('Text: Ana is already the last block.');
  });

  it('deletes a block and goes on with the one that takes its place', async () => {
    open(text('a', 'Ana'), text('b', 'CTO'));
    act(() => block('a').focus());
    press('a', 'Delete');
    expect(order()).toEqual(['b']);
    expect(said()).toBe('Text: Ana deleted.');
    await waitFor(() => expect(block('b')).toHaveFocus());
  });

  it('leaves the keys of a block’s own buttons alone', () => {
    open(text('a'), text('b'));
    act(() => useSelectionStore.getState().select('a'));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Duplicate' }), { key: 'ArrowDown' });
    expect(useSelectionStore.getState().selectedBlockId).toBe('a');
  });
});

describe('block library', () => {
  it('adds a block with one press and announces it by name', () => {
    open(text('a'));
    fireEvent.click(screen.getByRole('button', { name: 'Heading' }));
    expect(order()).toHaveLength(2);
    expect(useSelectionStore.getState().selectedBlockId).toBe(order()[1]);
    expect(said()).toBe('Heading added: block 2 of 2.');
  });
});

describe('padlocks', () => {
  const locked = { ...text('a', 'Ana'), locked: true } as Block;

  it('marks locked blocks beside them, for screen readers in the name', () => {
    open(locked, text('b'));
    expect(screen.getByRole('treeitem', { name: 'Text: Ana (locked)' })).toBeInTheDocument();
    expect(document.querySelectorAll('.is-lock-badge')).toHaveLength(1);
  });

  it('has no toolbar or label over a block the company manages', () => {
    useLinkStore.setState({
      mode: 'linked',
      templateId: 4,
      employeeMode: 'locked_design',
      canBypassLocks: false,
      canManageLocks: false,
      templateName: 'Corporate',
    });
    open(text('a'), text('b'));
    act(() => useSelectionStore.getState().select('a'));
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(block('a').querySelector('.is-lock-badge')).not.toBeNull();
    expect(block('b').querySelector('.is-lock-badge')).toBeNull();
  });
});
