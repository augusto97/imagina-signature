import { describe, expect, it } from 'vitest';
import { mergeVersions, readSchema, sameContent } from '@/services/reconcile';
import { createEmptySchema, type SignatureSchema } from '@/core/schema/signature';
import type { Block, TextBlock } from '@/core/schema/blocks';

const text = (id: string, content: string, extra: Partial<TextBlock> = {}): TextBlock =>
  ({ id, type: 'text', content, style: {}, ...extra }) as TextBlock;

function schema(updates: Partial<SignatureSchema> = {}): SignatureSchema {
  const base = createEmptySchema();
  base.blocks = [text('a', '<p>Company</p>', { locked: true }), text('b', '<p>Hello</p>')];
  base.variables = { name: 'Ana', phone: '1' };
  return { ...base, ...updates };
}

const merged = (result: ReturnType<typeof mergeVersions>): SignatureSchema => {
  expect(result).not.toBeNull();
  return result!.schema;
};

describe('mergeVersions', () => {
  it('ignores timestamps when it compares versions', () => {
    const a = schema();
    const b = schema({ meta: { ...a.meta, updated_at: '2030-01-01T00:00:00Z' } });
    expect(sameContent(a, b)).toBe(true);
  });

  it('takes the server version when nothing changed here', () => {
    const theirs = schema({ blocks: [text('z', 'New')] });
    const result = mergeVersions(schema(), schema(), theirs, false);
    expect(result).toEqual({ schema: theirs, addsMine: false, addsTheirs: true });
  });

  it('does not count a generated QR image as the user’s work', () => {
    const qr = (updates: object): Block =>
      ({ id: 'q', type: 'qr_code', data: 'https://a.test', ...updates }) as unknown as Block;
    const base = schema({ blocks: [qr({})] });
    const mine = schema({ blocks: [qr({ image_url: 'https://a.test/1.png', image_hash: 'x' })] });
    const theirs = schema({ blocks: [qr({ size: 90 })] });
    expect(merged(mergeVersions(base, mine, theirs, false))).toBe(theirs);
  });

  it('takes the server version when both tabs made the same change', () => {
    const change = { variables: { name: 'Eva', phone: '1' } };
    const theirs = schema(change);
    expect(mergeVersions(schema(), schema(change), theirs, false)).toEqual({
      schema: theirs,
      addsMine: false,
      addsTheirs: false,
    });
  });

  it('asks when a free signature changed on both sides', () => {
    const mine = schema({ variables: { name: 'Eva', phone: '1' } });
    const theirs = schema({ variables: { name: 'Ana', phone: '2' } });
    expect(mergeVersions(schema(), mine, theirs, false)).toBeNull();
  });

  it('asks when it does not know what the page started from', () => {
    expect(mergeVersions(null, schema(), schema({ blocks: [] }), true)).toBeNull();
  });

  describe('a signature that follows a template', () => {
    // The template was redesigned: new first block, same text block "b".
    const redesigned = (updates: Partial<SignatureSchema> = {}): SignatureSchema =>
      schema({
        blocks: [text('new', '<p>Rebrand</p>', { locked: true }), text('b', '<p>Hello</p>')],
        ...updates,
      });

    it('keeps the user’s details and texts on the new design', () => {
      const mine = schema({
        blocks: [text('a', '<p>Company</p>', { locked: true }), text('b', '<p>Mine</p>')],
        overrides: { b: { content: '<p>Mine</p>' } },
        variables: { name: 'Eva', phone: '1' },
      });
      const result = mergeVersions(schema(), mine, redesigned(), true);
      expect(result?.addsMine).toBe(true);
      const out = merged(result);
      expect(out.blocks.map((b) => b.id)).toEqual(['new', 'b']);
      expect((out.blocks[1] as TextBlock).content).toBe('<p>Mine</p>');
      expect(out.overrides).toEqual({ b: { content: '<p>Mine</p>' } });
      expect(out.variables).toEqual({ name: 'Eva', phone: '1' });
    });

    it('joins details changed in two places', () => {
      const mine = schema({ variables: { name: 'Eva', phone: '1' } });
      const theirs = redesigned({ variables: { name: 'Ana', phone: '2', city: 'Cali' } });
      expect(merged(mergeVersions(schema(), mine, theirs, true)).variables).toEqual({
        name: 'Eva',
        phone: '2',
        city: 'Cali',
      });
    });

    it('asks when both sides changed the same detail', () => {
      const mine = schema({ variables: { name: 'Eva', phone: '1' } });
      const theirs = redesigned({ variables: { name: 'Luz', phone: '1' } });
      expect(mergeVersions(schema(), mine, theirs, true)).toBeNull();
    });

    it('asks when the user changed the design', () => {
      const mine = schema({ blocks: [text('b', '<p>Hello</p>')] });
      expect(mergeVersions(schema(), mine, redesigned(), true)).toBeNull();
    });

    it('asks when the new design has no place for a changed text', () => {
      const mine = schema({
        blocks: [text('a', '<p>Company</p>', { locked: true }), text('b', '<p>Mine</p>')],
        overrides: { b: { content: '<p>Mine</p>' } },
      });
      const theirs = schema({ blocks: [text('new', '<p>Rebrand</p>')] });
      expect(mergeVersions(schema(), mine, theirs, true)).toBeNull();
    });
  });
});

describe('readSchema', () => {
  it('accepts only something with blocks', () => {
    expect(readSchema([])).toBeNull();
    expect(readSchema(null)).toBeNull();
    expect(readSchema({ schema_version: '1.1' })).toBeNull();
    const current = schema();
    expect(readSchema(current)).toBe(current);
  });
});
