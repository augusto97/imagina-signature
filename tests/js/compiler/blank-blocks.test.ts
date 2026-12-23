import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { compileSignature } from '@/core/compiler/compile';
import { createEmptySchema } from '@/core/schema/signature';
import type { Block, ButtonCtaBlock, HeadingBlock } from '@/core/schema/blocks';
import { container, text } from '../fixtures/containers';
import {
  ASSETS_URL,
  MOCK_SYSTEM_VARIABLES,
  appliedTemplate,
  installMockSite,
  templateSlugs,
} from '../fixtures/templateLibrary';
import { profileVariableKeys } from '@/core/compiler/variables';
import '@/core/blocks';

/** What each block ships when its variables are blank (`compiler/blank-fields.ts`). */

type Config = { complianceFooter?: { enabled: boolean; html: string } };
const config = (globalThis as unknown as { IMGSIG_EDITOR_CONFIG: Config }).IMGSIG_EDITOR_CONFIG;

function compile(blocks: Block[], variables: Record<string, string> = {}) {
  const schema = createEmptySchema();
  schema.blocks = blocks;
  schema.variables = variables;
  const result = compileSignature(schema);
  const doc = new DOMParser().parseFromString(result.fragment, 'text/html');
  return { ...result, doc, codes: result.issues.map((i) => i.code) };
}

const button = (extra: Partial<ButtonCtaBlock> = {}): ButtonCtaBlock => ({
  id: 'b',
  type: 'button_cta',
  label: 'Book a call',
  href: '{{calendar_url}}',
  background_color: '#1d4ed8',
  text_color: '#ffffff',
  border_radius: 4,
  ...extra,
});

const heading = (content: string): HeadingBlock => ({
  id: 'h',
  type: 'heading',
  content,
  style: { font_family: 'Arial', font_size: 18, font_weight: 700, color: '#111111' },
});

afterEach(() => {
  delete config.complianceFooter;
});

describe('text and headings', () => {
  it('drops the separator of a blank side', () => {
    const vars = { job_title: '', department: 'Sales' };
    expect(compile([text('t', '<p>{{job_title}} · {{department}}</p>')], vars).text).toBe('Sales');
    expect(compile([heading('{{job_title}} | {{department}}')], vars).text).toBe('Sales');
  });

  it('leaves a block of blank fields out together with its spacing and box', () => {
    const blank: Block = {
      ...text('t', '<p>{{job_title}}</p>'),
      padding: { top: 10, right: 0, bottom: 10, left: 0 },
      box: { background_color: '#ffcc00', padding: { top: 5, right: 5, bottom: 5, left: 5 } },
    };
    const empty = compile([text('a', 'Ana')]).fragment;
    expect(compile([text('a', 'Ana'), blank]).fragment).toBe(empty);
  });

  it('never touches text without variables', () => {
    const literal = '<p>Sales · </p><p>“” () — at</p>';
    expect(compile([text('t', literal)]).doc.body.textContent).toContain('Sales · “” () — at');
  });

  it('keeps an unknown {{token}} visible and reports it', () => {
    const { text: out, codes } = compile([text('t', '<p>A · {{typo}}</p>')]);
    expect(out).toBe('A · {{typo}}');
    expect(codes).toContain('missing-variable');
  });

  it('cleans the compliance footer too, and drops it when nothing is left', () => {
    config.complianceFooter = {
      enabled: true,
      html: '<p>{{company_name}} · {{company_phone}}</p>',
    };
    const vars = { company_name: 'Acme', company_phone: '' };
    expect(compile([text('a', 'Ana')], vars).text).toBe('Ana\n\nAcme');
    const none = compile([text('a', 'Ana')], { company_name: '', company_phone: '' });
    expect(none.fragment).not.toContain('font-size:11px');
    expect(none.text).toBe('Ana');
  });
});

describe('buttons', () => {
  it.each(['{{calendar_url}}', '', '#', 'https://', 'https://cal.example/{{calendar_url}}'])(
    'is left out with a warning when its link is %j',
    (href) => {
      const { fragment, codes, errors, text: plain } = compile([button({ href })]);
      expect(fragment).not.toContain('Book a call');
      expect(fragment).not.toContain('href');
      expect(codes).toEqual(['missing-link']);
      expect(errors).toEqual([]);
      expect(plain).toBe('');
    },
  );

  it('ships with a link, its label cleaned', () => {
    const { doc, text: plain } = compile(
      [button({ label: 'Call {{wp_first_name}} – {{department}}' })],
      { calendar_url: 'https://cal.example/ana', wp_first_name: 'Ana', department: '' },
    );
    expect(doc.querySelector('a')!.textContent).toBe('Call Ana');
    expect(plain).toBe('Call Ana: https://cal.example/ana');
  });
});

describe('pictures', () => {
  const banner = (link: string, src = 'https://cdn.example/webinar.png'): Block => ({
    id: 'ban',
    type: 'banner',
    src,
    alt: 'Webinar',
    link,
    width: 400,
  });

  it('leaves out a banner or image whose link variable is blank', () => {
    const { fragment, codes, text: plain } = compile([banner('{{calendar_url}}')]);
    expect(fragment).not.toContain('<img');
    expect(codes).toEqual(['missing-link']);
    expect(plain).toBe('');

    const image: Block = { ...(banner('{{website_url}}') as object), type: 'image' } as Block;
    expect(compile([image]).fragment).not.toContain('<img');
  });

  it('keeps the company logo when only the website is missing', () => {
    const { doc, codes } = compile([banner('{{company_website}}', '{{company_logo}}')], {
      company_logo: 'https://cdn.example/logo.png',
      company_website: '',
    });
    expect(doc.querySelector('img')!.getAttribute('src')).toBe('https://cdn.example/logo.png');
    expect(doc.querySelector('a')).toBeNull();
    expect(codes).toEqual([]);
  });

  it('keeps the picture of a link typed without an address, and says so', () => {
    const { doc, codes } = compile([banner('https://')]);
    expect(doc.querySelector('img')).not.toBeNull();
    expect(doc.querySelector('a')).toBeNull();
    expect(codes).toEqual(['empty-link']);
  });

  it('leaves out a picture whose URL is blank, spacing included', () => {
    const { fragment, codes } = compile(
      [{ ...banner('', '{{company_logo}}'), padding: { top: 9, right: 9, bottom: 9, left: 9 } }],
      { company_logo: '' },
    );
    expect(codes).toEqual(['missing-image']);
    expect(fragment).toBe(compile([]).fragment);
  });
});

describe('avatar', () => {
  const avatar = (src: string, extra: object = {}): Block =>
    ({ id: 'av', type: 'avatar', src, alt: 'Me', size: 96, ...extra }) as Block;
  const row = (src: string) =>
    container('row', [[avatar(src)], [heading('Ana Ruiz')]], { widths: [22, 78], gap: 20 });

  it('never ships a template’s sample portrait', () => {
    const vars = { photo_url: `${ASSETS_URL}/templates/avatar-3.png` };
    for (const block of [
      avatar('{{photo_url}}'),
      avatar(`${ASSETS_URL}/templates/avatar-1.png?ver=1.3`),
      avatar('https://cdn.example/crop.png', {
        source_url: '{{photo_url}}',
        processed: {
          source_url: '{{photo_url}}',
          shape: 'circle',
          ring_width: 0,
          ring_color: '#ffffff',
          size: 96,
        },
      }),
    ]) {
      const { fragment, codes } = compile([block], vars);
      expect(fragment).not.toContain('<img');
      expect(codes).toEqual(['missing-image']);
    }
  });

  it('keeps it in previews (`samples`)', () => {
    const schema = createEmptySchema();
    schema.blocks = [avatar(`${ASSETS_URL}/templates/avatar-1.png`)];
    expect(compileSignature(schema, { samples: true }).fragment).toContain('avatar-1.png');
  });

  it('gives its column to the text beside it', () => {
    const withPhoto = compile([row('https://cdn.example/ana.jpg')]).doc;
    expect(withPhoto.querySelectorAll('td[width]')).toHaveLength(2);

    const { doc, fragment } = compile([row('{{photo_url}}')], { photo_url: '' });
    const cells = doc.querySelectorAll('td[width]');
    expect(cells).toHaveLength(1);
    expect(cells[0]!.getAttribute('width')).toBe('600');
    expect(cells[0]!.getAttribute('style')).toBe('vertical-align:top;width:100%');
    expect(fragment).toContain('Ana Ruiz');
  });
});

describe('containers', () => {
  it('disappear when every column turned out blank', () => {
    const block = container('row', [
      [text('a', '<p>{{job_title}}</p>'), { id: 's', type: 'spacer', height: 20 }],
      [button()],
    ]);
    expect(compile([block]).fragment).toBe(compile([]).fragment);
  });

  it('keep a column that was designed empty', () => {
    const block = container('row', [[], [text('a', 'Ana')]]);
    expect(compile([block]).doc.querySelectorAll('td[width]')).toHaveLength(2);
  });

  it('report a problem once although columns are compiled twice', () => {
    const block = container('row', [
      [text('a', '<p>{{job_title}}</p>')],
      [text('b', 'Ana'), button({ href: '#' })],
    ]);
    expect(compile([block]).codes).toEqual(['missing-link']);
  });
});

describe('QR and vCard', () => {
  it('are decided on the resolved data', () => {
    const qr: Block = {
      id: 'q',
      type: 'qr_code',
      data: '{{website_url}}',
      size: 100,
      color: '#000000',
      background_color: '#ffffff',
      image_url: 'https://cdn.example/qr.png',
    };
    expect(compile([qr]).fragment).not.toContain('<img');
  });
});

describe('every shipped template with an empty profile', () => {
  let restore: () => void = () => {};
  beforeAll(() => {
    restore = installMockSite();
    const host = globalThis as unknown as {
      IMGSIG_EDITOR_CONFIG: { systemVariables: Record<string, string> };
    };
    host.IMGSIG_EDITOR_CONFIG.systemVariables = { ...MOCK_SYSTEM_VARIABLES, photo_url: '' };
  });
  afterAll(() => restore());

  it.each(templateSlugs)('%s leaves no debris', (slug) => {
    const schema = appliedTemplate(slug);
    // What applying the template stores: no example value for a profile key.
    for (const key of profileVariableKeys()) delete schema.variables[key];
    const { fragment, text: plain, errors } = compileSignature(schema);

    expect(errors).toEqual([]);
    expect(plain).toContain('Lucía Fernández');
    expect(fragment).not.toMatch(/\{\{|href="(?:#|)"|avatar-\d|src=""/);
    for (const line of plain.split('\n')) {
      expect(line, slug).not.toMatch(/^\s*[·|,–—/-]|[·|,–—:/-]\s*$|\(\s*\)|::/);
    }
    const doc = new DOMParser().parseFromString(fragment, 'text/html');
    for (const cell of Array.from(doc.querySelectorAll('td'))) {
      // Punctuation left on its own in a cell.
      expect(cell.textContent!.trim(), slug).not.toMatch(/^[·|,–—:/-]+$/);
    }
  });
});
