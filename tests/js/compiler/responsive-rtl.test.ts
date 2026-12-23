import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { compileSignature } from '@/core/compiler/compile';
import { NARROW_VIEWPORT } from '@/core/blocks/registry';
import { setAssetsBaseUrl } from '@/core/compiler/assets';
import { readsLeftToRight } from '@/core/compiler/direction';
import { wrapRow } from '@/core/compiler/wrap-row';
import { createEmptySchema } from '@/core/schema/signature';
import type { Block, ContactRowBlock, SocialIconsBlock } from '@/core/schema/blocks';
import { container, text } from '../fixtures/containers';
import { appliedTemplate, installMockSite, templateSlugs } from '../fixtures/templateLibrary';
import '@/core/blocks';

const config = (globalThis as unknown as { IMGSIG_EDITOR_CONFIG: { locale: string } })
  .IMGSIG_EDITOR_CONFIG;
const initialLocale = config.locale;

beforeEach(() => setAssetsBaseUrl('https://acme.example/wp-content/plugins/imagina-signatures'));
afterEach(() => {
  setAssetsBaseUrl(null);
  config.locale = initialLocale;
});

function compile(blocks: Block[], variables: Record<string, string> = {}) {
  const schema = createEmptySchema();
  schema.blocks = blocks;
  schema.variables = variables;
  const result = compileSignature(schema);
  return { ...result, doc: new DOMParser().parseFromString(result.fragment, 'text/html') };
}

const styleOf = (el: Element | null | undefined): string => el?.getAttribute('style') ?? '';

const contact: ContactRowBlock = {
  id: 'c',
  type: 'contact_row',
  items: [
    { id: 'p', type: 'phone', value: '+34 910 555 210' },
    { id: 'e', type: 'email', value: 'ana@acme.example' },
  ],
  layout: 'inline',
  separator: '  ',
  style: { font_size: 13, font_weight: 400, color: '#111111' },
};

const social = (count: number): SocialIconsBlock => ({
  id: 's',
  type: 'social_icons',
  size: 40,
  spacing: 20,
  items: Array.from({ length: count }, (_, i) => ({
    id: String(i),
    network: 'linkedin',
    url: `https://linkedin.com/in/${i}`,
  })),
});

describe('fluid output', () => {
  it('lets an icon row wrap only when it does not fit a phone', () => {
    // 4 × 40 + 3 × 20 = 220 px fits; 8 × 40 + 7 × 20 = 460 px does not.
    expect(compile([social(4)]).doc.querySelectorAll('div')).toHaveLength(0);
    const { doc } = compile([social(8)]);
    expect(doc.querySelectorAll('div[style^="display:inline-block"]')).toHaveLength(8);
  });

  it('lets a fixed-width box shrink on a phone', () => {
    const box = (width: number): Block => ({
      ...text('t', 'x'),
      box: { background_color: '#eeeeee', width },
    });
    const boxTable = (width: number) => compile([box(width)]).doc.querySelector('td[bgcolor="#eeeeee"]')!
      .closest('table')!;
    expect(styleOf(boxTable(200))).not.toContain('max-width');
    expect(styleOf(boxTable(480))).toContain('width:480px;max-width:100%');
  });

  it('wrapRow() pairs every inline-block with an Outlook ghost cell', () => {
    expect(wrapRow([{ html: 'A', gap: 8 }, { html: 'B' }])).toBe(
      '<!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
        '<td valign="middle" style="padding-right:8px"><![endif]-->' +
        '<div style="display:inline-block;vertical-align:middle;padding-right:8px">A</div>' +
        '<!--[if mso]></td><td valign="middle"><![endif]-->' +
        '<div style="display:inline-block;vertical-align:middle">B</div>' +
        '<!--[if mso]></td></tr></table><![endif]-->',
    );
  });
});

describe('icons', () => {
  it('carry readable alt text although their cell has no font size', () => {
    const { doc } = compile([contact, social(2)]);
    for (const img of Array.from(doc.querySelectorAll('img'))) {
      expect(styleOf(img.closest('td'))).toContain('font-size:0');
      expect(styleOf(img)).toMatch(/font-size:10px;line-height:\d+px;color:#[0-9a-f]{6}/);
      expect(styleOf(img)).not.toContain('mso-line-height-rule');
      expect(styleOf(img.closest('td'))).not.toContain('mso-line-height-rule');
    }
  });
});

describe('right-to-left signatures', () => {
  beforeEach(() => {
    config.locale = 'ar';
  });

  it('starts text on the right; centred and right-aligned text stays', () => {
    const align = (value: 'left' | 'center' | 'right', id: string): Block => {
      const block = text(id);
      return { ...block, style: { ...block.style, text_align: value } };
    };
    const { doc } = compile([align('left', 'aa'), align('center', 'bb'), align('right', 'cc')]);
    const cell = (id: string) =>
      Array.from(doc.querySelectorAll('td')).find(
        (td) => td.textContent === id && !td.querySelector('td'),
      );
    expect(styleOf(cell('aa'))).toContain('text-align:right');
    expect(styleOf(cell('bb'))).toContain('text-align:center');
    expect(styleOf(cell('cc'))).toContain('text-align:right');
  });

  it('keeps numbers, addresses and URLs in their own order', () => {
    const { doc } = compile([contact, text('t', '<p>هاتف {{phone}} – {{job_title}}</p>')], {
      phone: '+34 910 555 210',
      job_title: 'مدير',
    });
    for (const a of Array.from(doc.querySelectorAll('a'))) {
      expect(a.getAttribute('dir')).toBe('ltr');
    }
    const spans = Array.from(doc.querySelectorAll('span[dir="ltr"]')).map((s) => s.textContent);
    expect(spans).toEqual(['+34 910 555 210']);
  });

  it('puts gaps and dividers on the side of the next item', () => {
    const { doc } = compile([
      contact,
      social(2),
      container('row', [[text('x')], [text('y')]], {
        gap: 20,
        divider: { width: 1, style: 'solid', color: '#cccccc' },
      }),
    ]);
    expect(styleOf(doc.querySelector('div'))).toContain('padding-left:12px');
    const icons = Array.from(doc.querySelectorAll('img[alt="LinkedIn"]')).map((i) =>
      styleOf(i.closest('td')),
    );
    expect(icons[0]).toContain('padding-left:20px');
    const [first, second] = Array.from(doc.querySelectorAll('td[width="300"]')).map(styleOf);
    expect(first).toContain('padding-left:10px');
    expect(second).toContain('border-right:1px solid #cccccc');
    expect(second).toContain('padding-right:10px');
  });

  it('leaves left-to-right output without any of it', () => {
    config.locale = 'es_ES';
    const { fragment } = compile([contact, text('t')]);
    expect(fragment.match(/dir="ltr"/g)).toHaveLength(1); // the shell
    expect(fragment).not.toContain('text-align:right');
  });

  it('recognises what reads left to right', () => {
    for (const v of ['+34 910 555 210', '(020) 7946-0018', 'ana@x.es', 'https://x.es/a', 'www.x.es'])
      expect(readsLeftToRight(v), v).toBe(true);
    for (const v of ['ليلى', 'Ana Ruiz', '7', '']) expect(readsLeftToRight(v), v).toBe(false);
  });
});

/**
 * Layout itself was checked in a browser at 360 px; this keeps the
 * promise from regressing: nothing in a template demands more width
 * than a phone has.
 */
describe('every shipped template fits a phone', () => {
  let restore: () => void = () => {};
  beforeAll(() => {
    restore = installMockSite();
  });
  afterAll(() => restore());

  it.each(templateSlugs)('%s', (slug) => {
    const { fragment } = compileSignature(appliedTemplate(slug));
    // What Outlook on Windows reads is allowed to be fixed.
    const visible = fragment
      .replace(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->/g, '')
      .replace(/<!--[\s\S]*?-->/g, '');
    const doc = new DOMParser().parseFromString(visible, 'text/html');
    expect(visible).not.toContain('white-space:nowrap');
    for (const el of Array.from(doc.querySelectorAll('[style]'))) {
      const style = styleOf(el).replace(/calc\([^)]*\)/g, '');
      const min = Number(/min-width:(\d+)px/.exec(style)?.[1] ?? 0);
      expect(min, styleOf(el)).toBeLessThanOrEqual(NARROW_VIEWPORT);
      const width = Number(/(?:^|;)width:(\d+)px/.exec(style)?.[1] ?? 0);
      if (width > NARROW_VIEWPORT) expect(style, slug).toContain('max-width:');
    }
  });
});
