import { describe, expect, it } from 'vitest';
import { compileSignature } from '@/core/compiler/compile';
import { createEmptySchema } from '@/core/schema/signature';
import type { Block } from '@/core/schema/blocks';
import '@/core/blocks';

function text(blocks: Block[], variables: Record<string, string> = {}): string {
  const schema = createEmptySchema();
  schema.blocks = blocks;
  schema.variables = variables;
  return compileSignature(schema).text;
}

describe('plain text of v2 social / contact blocks', () => {
  it('lists contact items with their kind, custom labels and links', () => {
    expect(
      text([
        {
          id: 'c',
          type: 'contact_row',
          items: [
            { id: '1', type: 'email', value: 'jane@acme.example' },
            { id: '2', type: 'mobile', value: '+1 555 100 2000' },
            { id: '3', type: 'website', value: 'acme.example' },
            { id: '4', type: 'address', value: 'Calle Mayor 1, Madrid' },
            { id: '5', type: 'calendar', value: 'cal.example/jane' },
          ],
          style: { font_size: 13, font_weight: 400, color: '#111111' },
        },
      ]),
    ).toBe(
      [
        'Email: jane@acme.example',
        'Mobile: +1 555 100 2000',
        'Web: https://acme.example',
        'Address: Calle Mayor 1, Madrid',
        'Booking link: https://cal.example/jane',
      ].join('\n'),
    );

    expect(
      text(
        [
          {
            id: 'c',
            type: 'contact_row',
            label_mode: 'custom',
            items: [{ id: '1', type: 'phone', value: '{{phone}}', label: 'Office' }],
            style: { font_size: 13, font_weight: 400, color: '#111111' },
          },
        ],
        { phone: '+1 555' },
      ),
    ).toBe('Office: +1 555');
  });

  it('lists linked social networks by name and skips empty ones', () => {
    expect(
      text([
        {
          id: 's',
          type: 'social_icons',
          items: [
            { id: '1', network: 'x', url: 'https://x.com/jane' },
            { id: '2', network: 'bluesky', url: '' },
            { id: '3', network: 'email', url: 'jane@acme.example' },
          ],
        },
      ]),
    ).toBe('X: https://x.com/jane\nEmail: jane@acme.example');
  });

  it('fills in the variables before deciding what there is to say', () => {
    const variables = { phone: '', mobile: '+34 655 210 480', email: 'ana@x.es', company_x: '' };
    expect(
      text(
        [
          {
            id: 'c',
            type: 'contact_row',
            label_mode: 'custom',
            items: [
              { id: '1', type: 'phone', value: '{{phone}}', label: 'Office' },
              { id: '2', type: 'mobile', value: '{{mobile}} ({{phone}})' },
              { id: '3', type: 'email', value: '{{email}}', label: 'mail:' },
              { id: '4', type: 'calendar', value: 'Book a call', href: '{{phone}}' },
            ],
            style: { font_size: 13, font_weight: 400, color: '#111111' },
          },
          {
            id: 's',
            type: 'social_icons',
            items: [{ id: '1', network: 'x', url: '{{company_x}}' }],
          },
          {
            id: 't',
            type: 'text',
            content: '<p>Tel. {{phone}} | <a href="mailto:{{email}}">{{email}}</a></p>',
            style: { font_family: 'Arial', font_size: 14, font_weight: 400, color: '#000000' },
          },
        ],
        variables,
      ),
    ).toBe('Mobile: +34 655 210 480\nmail: ana@x.es\nana@x.es');
  });

  it('does not repeat the digits a printed number dials', () => {
    expect(
      text([
        {
          id: 't',
          type: 'text',
          content: '<p><a href="tel:+442079460018">+44 (0)20 7946 0018 ext. 3</a></p>',
          style: { font_family: 'Arial', font_size: 14, font_weight: 400, color: '#000000' },
        },
      ]),
    ).toBe('+44 (0)20 7946 0018 ext. 3');
  });
});
