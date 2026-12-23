import { describe, expect, it } from 'vitest';
import {
  dialDigits,
  firstNumber,
  hasCountryCode,
  isInternationalNumber,
  whatsappDigits,
} from '@/core/compiler/phone';
import { contactHref, isLocalWhatsapp, type ContactItem } from '@/core/blocks/contact-row/normalize';
import { compileSignature } from '@/core/compiler/compile';
import { createEmptySchema } from '@/core/schema/signature';
import '@/core/blocks';

describe('dialled number', () => {
  it.each([
    // Extensions: the switchboard is dialled, the text keeps the rest.
    ['+34 910 555 210 ext. 12', '+34910555210'],
    ['+34 910 555 210 ext 12', '+34910555210'],
    ['+34910555210x12', '+34910555210'],
    ['+34 910 555 210, int. 7', '+34910555210'],
    ['+34 910 555 210 anexo 301', '+34910555210'],
    ['+1 (555) 100-2000 #45', '+15551002000'],
    ['+49 89 1234567 Durchwahl 12', '+49891234567'],
    // Trunk prefix.
    ['+44 (0)20 7946 0018', '+442079460018'],
    ['+44 (0) 20 7946 0018', '+442079460018'],
    ['0044 (0)20 7946 0018', '00442079460018'],
    ['(0)20 7946 0018', '02079460018'],
    // Two numbers: the first.
    ['910 555 210 / 655 210 480', '910555210'],
    ['+34 910 555 210, +34 655 210 480', '+34910555210'],
    ['+34 910 555 210 o 655 210 480', '+34910555210'],
    ['910555210/11', '910555210'],
    // One number written with a separator.
    ['089 / 123 456', '089123456'],
    ['+1 555.100.2000', '+15551002000'],
    ['No phone', ''],
  ])('%s → %s', (value, digits) => {
    expect(dialDigits(value)).toBe(digits);
  });

  it('keeps the first number as typed', () => {
    expect(firstNumber('910 555 210 / 655 210 480')).toBe('910 555 210');
  });

  it('links the item to it and leaves the visible text alone', () => {
    const value = '+44 (0)20 7946 0018 ext. 3 / +44 7700 900123';
    const schema = createEmptySchema();
    schema.blocks = [
      {
        id: 'c',
        type: 'contact_row',
        items: [{ id: 'p', type: 'phone', value }],
        show_icons: false,
        style: { font_size: 13, font_weight: 400, color: '#111111' },
      },
    ];
    const { fragment, text } = compileSignature(schema);
    const a = new DOMParser().parseFromString(fragment, 'text/html').querySelector('a')!;
    expect(a.getAttribute('href')).toBe('tel:+442079460018');
    expect(a.textContent).toBe(value);
    expect(text).toBe(`Phone: ${value}`);
  });
});

describe('WhatsApp', () => {
  const item = (value: string, href?: string): ContactItem => ({
    id: 'w',
    type: 'whatsapp',
    value,
    ...(href ? { href } : {}),
  });

  it('uses international digits only', () => {
    expect(whatsappDigits('+34 600 000 100')).toBe('34600000100');
    expect(whatsappDigits('0034 600 000 100')).toBe('34600000100');
    expect(contactHref(item('+44 (0)7700 900123 / +44 7700 900456'))).toBe(
      'https://wa.me/447700900123',
    );
  });

  it('knows when the country code is missing', () => {
    expect(hasCountryCode('+34 600')).toBe(true);
    expect(hasCountryCode('0034 600')).toBe(true);
    expect(isInternationalNumber('34 600 000 100')).toBe(true); // 11 digits, no plus
    expect(isInternationalNumber('600 000 100')).toBe(false);
    expect(isInternationalNumber('07700 900123')).toBe(false);
    expect(isLocalWhatsapp(item('600 000 100'))).toBe(true);
    expect(isLocalWhatsapp(item('Chat', 'https://wa.me/34600000100'))).toBe(false);
  });

  it('warns — never an error — and still links', () => {
    const schema = createEmptySchema();
    schema.blocks = [
      {
        id: 'c',
        type: 'contact_row',
        items: [{ id: 'w', type: 'whatsapp', value: '600 000 100' }],
        show_icons: false,
        style: { font_size: 13, font_weight: 400, color: '#111111' },
      },
      {
        id: 's',
        type: 'social_icons',
        items: [{ id: 'w2', network: 'whatsapp', url: '600000100' }],
      },
    ];
    const { issues, errors, fragment } = compileSignature(schema);
    const found = issues.filter((i) => i.code === 'whatsapp-country-code');
    expect(found.map((i) => [i.level, i.blockId])).toEqual([
      ['warning', 'c'],
      ['warning', 's'],
    ]);
    expect(errors).toEqual([]);
    expect(fragment).toContain('https://wa.me/600000100');
  });
});
