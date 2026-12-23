import { describe, expect, it } from 'vitest';
import {
  cleanBlankFields,
  cleanBlankText,
  isBlankUrl,
  isBrokenLink,
  showsFilledVariable,
} from '@/core/compiler/blank-fields';
import { replaceVariables } from '@/core/compiler/variables';

/**
 * The blank-field rule (core/compiler/blank-fields.ts). These tables are
 * the specification for the PHP port: `[source, expected]`, where `a`,
 * `b`, `c` hold values and `x`, `y`, `z` are blank.
 */
const VARS: Record<string, string> = {
  a: 'Alpha',
  b: 'Beta',
  c: 'Gamma',
  site: 'https://acme.com',
  imgsig_assets_url: 'https://site.test/assets',
  x: '',
  y: '   ',
  z: '',
};

const text = (source: string): string =>
  replaceVariables(cleanBlankText(source, VARS), VARS).text;
const html = (source: string): string =>
  replaceVariables(cleanBlankFields(source, VARS, 'html').text, VARS).text;

describe('blank fields — separators', () => {
  it.each([
    ['{{a}} · {{x}}', 'Alpha'],
    ['{{x}} · {{a}}', 'Alpha'],
    ['{{a}} · {{x}} · {{b}}', 'Alpha · Beta'],
    ['{{a}} | {{x}}', 'Alpha'],
    ['{{a}}, {{x}}', 'Alpha'],
    ['{{x}}, {{a}}', 'Alpha'],
    ['{{a}} - {{x}}', 'Alpha'],
    ['{{x}} – {{a}}', 'Alpha'],
    ['{{a}} — {{x}}', 'Alpha'],
    ['{{x}} / {{a}}', 'Alpha'],
    ['{{x}}/{{a}}', 'Alpha'],
    ['{{a}} • {{x}} • {{y}} • {{b}}', 'Alpha • Beta'],
    ['{{x}} | {{y}} | {{a}}', 'Alpha'],
    // The weaker separator goes: the comma, not the dot.
    ['{{a}}, {{x}} · {{b}}', 'Alpha · Beta'],
    ['{{a}} · {{x}}, {{b}}', 'Alpha · Beta'],
    // A leading bullet stays with what is left.
    ['• {{x}} • {{a}}', '• Alpha'],
    ['{{a}} | {{x}} |', 'Alpha |'],
  ])('%s', (source, expected) => {
    expect(text(source)).toBe(expected);
  });

  it('everything blank leaves nothing', () => {
    for (const source of [
      '{{x}}',
      ' {{x}} ',
      '{{x}} · {{y}}',
      '• {{x}}',
      '{{x}}, {{y}} – {{z}}',
      '({{x}})',
      '{{x}} & {{y}}',
      '"{{x}}"',
    ]) {
      expect(text(source), source).toBe('');
    }
  });

  it('only separators that separate count', () => {
    expect(text('24/7 {{x}}')).toBe('24/7');
    expect(text('Co-founder {{x}} · {{a}}')).toBe('Co-founder · Alpha');
    expect(text('1,000 clients {{x}}')).toBe('1,000 clients');
  });
});

describe('blank fields — connector words', () => {
  it.each([
    ['{{a}} en {{x}}', 'Alpha'],
    ['{{x}} en {{a}}', 'Alpha'],
    ['{{x}} at {{a}}', 'Alpha'],
    ['{{a}} @ {{x}}', 'Alpha'],
    ['{{a}} & {{x}}', 'Alpha'],
    ['{{a}} bei {{x}} · {{b}}', 'Alpha · Beta'],
    ['{{a}} at {{x}} in {{b}}', 'Alpha in Beta'],
    ['{{a}} y {{b}}', 'Alpha y Beta'],
  ])('%s', (source, expected) => {
    expect(text(source)).toBe(expected);
  });

  it('a phrase is the author’s own text and stays', () => {
    expect(text('{{a}} en el equipo de {{x}}')).toBe('Alpha en el equipo de');
  });
});

describe('blank fields — labels, brackets and quotes', () => {
  it.each([
    ['Tel: {{x}} · {{a}}', 'Alpha'],
    ['Phone: {{x}}', ''],
    ['Tel. {{x}} | Ext. {{a}}', 'Ext. Alpha'],
    ['Phone: {{a}} ext. {{x}}', 'Phone: Alpha'],
    ['We are open. Phone: {{x}}', 'We are open.'],
    ['{{a}} ({{x}})', 'Alpha'],
    ['{{a}} ({{x}}, {{b}})', 'Alpha (Beta)'],
    ['({{x}}) {{a}}', 'Alpha'],
    ['“{{x}}” {{a}}', 'Alpha'],
    ['{{a}} "{{x}}"', 'Alpha'],
    ['{{a}} «{{x}}» · {{b}}', 'Alpha · Beta'],
    ['Hello {{x}}!', 'Hello!'],
    ['{{a}} {{x}} {{b}}', 'Alpha Beta'],
    ['{{x}} {{a}}', 'Alpha'],
    // Apostrophes are not quotes.
    ["L'équipe d'{{a}} · {{x}}", "L'équipe d'Alpha"],
  ])('%s', (source, expected) => {
    expect(text(source)).toBe(expected);
  });
});

describe('blank fields — lines and markup', () => {
  it('a line left blank goes with its line break', () => {
    expect(html('{{x}}<br>{{a}}')).toBe('Alpha');
    expect(html('{{a}}<br>{{x}}')).toBe('Alpha');
    expect(html('{{a}}<br>{{x}}<br>{{b}}')).toBe('Alpha<br>Beta');
    expect(text('{{a}}\n{{x}} · {{y}}\n{{b}}')).toBe('Alpha\nBeta');
  });

  it('a paragraph left blank goes too', () => {
    expect(
      html('<p style="margin:0">{{x}}</p><p style="margin:0">{{a}} · {{y}}</p>'),
    ).toBe('<p style="margin:0">Alpha</p>');
    expect(html('<p>{{a}}<br>{{x}}</p>')).toBe('<p>Alpha</p>');
  });

  it('formatting tags are transparent and removed when empty', () => {
    expect(html('<strong>{{a}}</strong> · <em>{{x}}</em>')).toBe('<strong>Alpha</strong>');
    expect(html('<strong>{{x}}</strong><span style="color:#999"> | </span>{{a}}')).toBe('Alpha');
    expect(html('<strong>{{x}}<br>{{a}}</strong>')).toBe('<strong>Alpha</strong>');
  });

  it('knows non-breaking spaces and character references', () => {
    expect(html('{{a}}&nbsp;&middot;&nbsp;{{x}}')).toBe('Alpha');
    expect(html('{{a}}\u00a0|\u00a0{{x}}')).toBe('Alpha');
    expect(html('{{a}} &amp; {{x}}')).toBe('Alpha');
  });

  it('everything blank empties the block', () => {
    expect(html('<p>{{x}}</p>')).toBe('');
    expect(html('<p><strong>{{x}}</strong> · {{y}}<br>{{z}}</p>')).toBe('');
  });
});

describe('blank fields — links in rich text', () => {
  it('a link whose variable is blank goes like a blank variable', () => {
    expect(html('{{a}} · <a href="{{x}}">Book a call</a>')).toBe('Alpha');
    expect(html('<a href="https://wa.me/{{x}}">WhatsApp</a> | {{a}}')).toBe('Alpha');
    expect(html('<p><a href="mailto:{{x}}">Write to me</a></p>')).toBe('');
  });

  it('data shown by the link stays, unlinked', () => {
    expect(html('<a href="{{x}}">{{a}}</a> · {{b}}')).toBe('Alpha · Beta');
  });

  it('a link typed without an address keeps its text only', () => {
    const result = cleanBlankFields('See <a href="#">our work</a> · {{a}}', VARS, 'html');
    expect(result.text).toBe('See our work · {{a}}');
    expect(result.deadLinks).toBe(1);
    expect(html('<a href="https://">Web</a>')).toBe('Web');
  });

  it('working links are left alone', () => {
    const source = '<a href="{{site}}">Web</a> · <a href="https://x.com/{{a}}">X</a>';
    expect(cleanBlankFields(source, VARS, 'html').text).toBe(source);
  });
});

describe('blank fields — literal text is never altered', () => {
  it.each([
    'Hello  ·  world  ( ) "" , –',
    'Phone:  | Mobile: ',
    '{{a}}  ·  {{b}} ()',
    '<p></p><p> · </p>',
    '{{unknown}} · {{also_unknown}}',
    '100 % — «»',
  ])('%s', (source) => {
    expect(cleanBlankFields(source, VARS, 'text').text).toBe(source);
    expect(cleanBlankFields(source, VARS, 'html').text).toBe(source);
  });

  it('an unknown variable counts as text, not as blank', () => {
    expect(text('{{unknown}} · {{x}}')).toBe('{{unknown}}');
  });
});

describe('blank URLs', () => {
  it.each([
    ['', true],
    ['#', true],
    ['https://', true],
    ['mailto:', true],
    ['tel:', true],
    ['{{x}}', true],
    ['mailto:{{x}}', true],
    ['mailto:{{x}}?subject=Hi', true],
    ['https://{{x}}', true],
    ['https://wa.me/{{x}}', true],
    ['https://www.linkedin.com/in/{{x}}/', true],
    ['https://acme.com', false],
    ['{{site}}', false],
    ['{{site}}/{{a}}', false],
    ['https://acme.com/?team={{x}}', false],
    ['{{unknown}}', false],
  ])('%s → %s', (url, expected) => {
    expect(isBlankUrl(url, VARS)).toBe(expected);
  });

  it('no link at all is not a broken link', () => {
    expect(isBrokenLink('', VARS)).toBe(false);
    expect(isBrokenLink('{{x}}', VARS)).toBe(true);
  });

  it('tells data from plugin assets', () => {
    expect(showsFilledVariable('{{a}}', VARS)).toBe(true);
    expect(showsFilledVariable('{{imgsig_assets_url}}/x.png', VARS)).toBe(false);
    expect(showsFilledVariable('{{x}}', VARS)).toBe(false);
    expect(showsFilledVariable('Logo', VARS)).toBe(false);
  });
});
