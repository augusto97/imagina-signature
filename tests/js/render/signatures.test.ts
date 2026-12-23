import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { compileSignature } from '@/core/compiler/compile';
import { qrContentHash } from '@/core/blocks/qr-code/definition';
import { buildVCardString, resolveVCardFields } from '@/core/blocks/vcard/definition';
import { resolvedVariables } from '@/core/compiler/variables';
import type { Block, VCardBlock } from '@/core/schema/blocks';
import type { SignatureSchema } from '@/core/schema/signature';
import '@/core/blocks';
import { expectFixture } from './fixtures';
import { DESIGNS } from './designs';

/**
 * Whole signatures: every shipped template and a set of hand-made
 * designs, for several people. `SignatureTest.php` renders the same
 * designs with the same inputs.
 */

const FILES = 'https://files.test';

const COMPANY = {
  company_name: 'Acme & Söhne',
  company_website: 'https://acme.test',
  company_phone: '+34 910 555 210',
  company_address: '12 Main St, Suite 4, Madrid',
  company_logo: 'https://acme.test/logo.png',
  brand_name: 'Acme & Söhne',
  imgsig_assets_url: 'https://acme.test/wp-content/plugins/imagina-signatures/assets',
};

const FULL = {
  ...COMPANY,
  wp_display_name: 'Lucía Fernández',
  wp_first_name: 'Lucía',
  wp_last_name: 'Fernández',
  wp_email: 'lucia@acme.test',
  job_title: 'Head of "Growth" <Sales>',
  department: 'Sales',
  phone: '+34 (0)910 555 210 ext. 12',
  mobile: '600 111 222',
  photo_url: 'https://acme.test/uploads/lucia.jpg',
  linkedin_url: 'https://linkedin.com/in/lucia',
  calendar_url: 'https://cal.test/lucia?a=1&b=2',
  website_url: 'https://lucia.test/',
  address_line: "Calle Ñandú 5, 3º (B) – l'Eixample",
  pronouns: 'she/her',
};

const PEOPLE: Record<string, Record<string, unknown>> = {
  full: { signatureLocale: 'en_US', systemVariables: FULL },
  sparse: {
    signatureLocale: 'es_ES',
    systemVariables: { ...COMPANY, wp_display_name: 'Ana', wp_first_name: 'Ana', wp_last_name: '', wp_email: 'ana@acme.test', job_title: 'CTO', company_phone: '' },
    complianceFooter: { enabled: true, html: '<p>{{company_name}} · {{company_phone}} · <a href="{{company_website}}">Legal</a></p><p><img src="https://acme.test/eu.png" width="40"></p>' },
    bannerCampaigns: [{ id: 7, name: 'Spring "sale"', image_url: 'https://acme.test/b.png?x=1&y=2', link_url: 'https://acme.test/sale', width: 900 }],
  },
  empty: { signatureLocale: 'ckb', systemVariables: { imgsig_assets_url: COMPANY.imgsig_assets_url, wp_display_name: '', wp_email: '' } },
  rtl: { signatureLocale: 'ar', systemVariables: { ...FULL, wp_display_name: 'ليلى حداد', address_line: 'شارع 5' } },
};

const holder = globalThis as unknown as { IMGSIG_EDITOR_CONFIG: Record<string, unknown> };
let original: Record<string, unknown>;
beforeAll(() => {
  original = holder.IMGSIG_EDITOR_CONFIG;
});
afterAll(() => {
  holder.IMGSIG_EDITOR_CONFIG = original;
});

/** The design as if its QR codes and contact cards were already uploaded. */
function hosted(design: SignatureSchema): SignatureSchema {
  const copy = structuredClone(design);
  const variables = resolvedVariables(copy.variables ?? {});
  const walk = (blocks: Block[]): void => {
    for (const block of blocks) {
      if (block?.type === 'qr_code') {
        block.image_url = `${FILES}/qr.png`;
        block.image_hash = qrContentHash(block, variables);
      } else if (block?.type === 'vcard') {
        block.vcf_url = `${FILES}/card.vcf`;
      } else if (block?.type === 'container' && Array.isArray(block.columns)) {
        block.columns.forEach((c) => walk(c?.children ?? []));
      }
    }
  };
  walk(copy.blocks);
  return copy;
}

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

function render(design: SignatureSchema, person: string): { fragment: string; text: string } {
  holder.IMGSIG_EDITOR_CONFIG = {
    ...original,
    pluginUrl: 'https://acme.test/wp-content/plugins/imagina-signatures/',
    ...PEOPLE[person],
  };
  const { fragment, text } = compileSignature(hosted(design));
  return { fragment, text };
}

describe('render parity: signatures', () => {
  it('shipped templates', () => {
    const dir = resolve(__dirname, '../../../templates');
    const debug: Record<string, unknown> = {};
    const templates = readdirSync(dir)
      .filter((file) => file.endsWith('.json'))
      .sort()
      .flatMap((file) => {
        const slug = file.replace(/\.json$/, '');
        const raw = JSON.parse(readFileSync(resolve(dir, file), 'utf8')) as { json_content?: SignatureSchema } & SignatureSchema;
        return Object.keys(PEOPLE).map((person) => {
          const out = render(raw.json_content ?? raw, person);
          debug[`${slug} ${person}`] = out;
          return [slug, person, sha(out.fragment), sha(out.text)];
        });
      });
    // Hashes only, to keep the repository small; the full text for a diff:
    if (process.env.RENDER_DEBUG) writeFileSync(process.env.RENDER_DEBUG, JSON.stringify(debug));
    expectFixture('templates', { people: PEOPLE, templates });
  });

  it('hand-made designs', () => {
    expectFixture('designs', {
      people: PEOPLE,
      designs: Object.entries(DESIGNS).flatMap(([name, design]) =>
        Object.keys(PEOPLE).map((person) => {
          const out = render(design, person);
          return { name, person, design, html: out.fragment, text: out.text };
        }),
      ),
    });
  });

  it('contact cards', () => {
    const cards: Array<Partial<VCardBlock>> = [
      { full_name: 'Lucía Fernández Peña', organization: 'Acme, Inc; "x"', title: 'CTO', email: 'l@a.test', phone: '+34 1', website: 'https://a.test/?a=1,2' },
      { full_name: 'Madonna' },
      { organization: 'Back\\slash\nline' },
      { full_name: '  Ana  María  ' },
    ];
    expectFixture('cards', cards.map((card) => {
      const block = { full_name: '', organization: '', title: '', email: '', phone: '', website: '', ...card } as VCardBlock;
      return [block, buildVCardString(resolveVCardFields(block, {}))];
    }));
  });
});
