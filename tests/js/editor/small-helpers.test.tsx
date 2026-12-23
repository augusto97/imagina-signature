import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { blockName, blockSummary } from '@/utils/blockName';
import { onGroupKeyDown } from '@/utils/groupKeys';
import { linkUrl } from '@/tiptap/toolbar/linkUrl';
import { container, text } from '../fixtures/containers';
import '@/core/blocks';

describe('blockName', () => {
  it('names a block by its type and what it shows', () => {
    expect(blockName(text('a', 'Ana &amp; Co'))).toBe('Text: Ana & Co');
    expect(blockName(container('c', [[text('a')], []]))).toBe('Container: 2-col, 1 item');
  });

  it('shows the value of a field, and the field while it is blank', () => {
    const block = text('a', '{{job_title}}');
    expect(blockSummary(block, { variables: { job_title: 'CTO' } })).toBe('CTO');
    expect(blockSummary(block, { variables: { job_title: '' } })).toBe('{{job_title}}');
    expect(blockSummary(block)).toBe('{{job_title}}');
  });

  it('shortens long text', () => {
    expect(blockSummary(text('a', 'x'.repeat(80)), { max: 10 })).toBe('xxxxxxxx…');
  });
});

describe('linkUrl', () => {
  it.each([
    ['acme.com', 'https://acme.com'],
    [' www.acme.com/team?a=1 ', 'https://www.acme.com/team?a=1'],
    ['http://acme.com', 'http://acme.com'],
    ['ana@acme.com', 'mailto:ana@acme.com'],
    ['+57 300 123 4567', 'tel:+573001234567'],
    ['{{website}}', '{{website}}'],
  ])('%s → %s', (typed, url) => expect(linkUrl(typed)).toBe(url));

  it.each(['', 'acme', 'javascript:alert(1)', 'two words', '12'])('refuses "%s"', (typed) =>
    expect(linkUrl(typed)).toBeNull(),
  );
});

describe('onGroupKeyDown', () => {
  const group = (role: 'tab' | 'menuitem', picked: (n: string) => void) => (
    <div onKeyDown={onGroupKeyDown}>
      {['one', 'two', 'three'].map((n) => (
        <button key={n} type="button" role={role} disabled={n === 'two'} onClick={() => picked(n)}>
          {n}
        </button>
      ))}
    </div>
  );

  it('moves between the enabled items, around the ends, and picks as it goes', () => {
    const picked = vi.fn();
    render(group('tab', picked));
    const [one, , three] = screen.getAllByRole('tab');
    one!.focus();
    fireEvent.keyDown(one!, { key: 'ArrowRight' });
    expect(three).toHaveFocus();
    expect(picked).toHaveBeenLastCalledWith('three');
    fireEvent.keyDown(three!, { key: 'ArrowRight' });
    expect(one).toHaveFocus();
    fireEvent.keyDown(one!, { key: 'End' });
    expect(three).toHaveFocus();
  });

  it('only moves the focus in a menu', () => {
    const picked = vi.fn();
    render(group('menuitem', picked));
    const [one, , three] = screen.getAllByRole('menuitem');
    one!.focus();
    fireEvent.keyDown(one!, { key: 'ArrowDown' });
    expect(three).toHaveFocus();
    expect(picked).not.toHaveBeenCalled();
  });
});
