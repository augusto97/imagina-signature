import { describe, it } from 'vitest';
import { cleanBlankFields, isBlankUrl, showsFilledVariable } from '@/core/compiler/blank-fields';
import { isolateLtrVariables } from '@/core/compiler/direction';
import { localeDirection, localeToLang } from '@/core/compiler/accessibility';
import { dialDigits, whatsappDigits } from '@/core/compiler/phone';
import { resolvedVariables } from '@/core/compiler/variables';
import { expectFixture } from './fixtures';

const VARIABLES: Record<string, string> = {
  name: 'Lucía Peña',
  title: 'Directora',
  company: 'Acme & Co.',
  city: 'Madrid',
  phone: '+34 910 555 210',
  email: 'lucia@acme.test',
  site: 'https://acme.test',
  mobile: '',
  dept: '  ',
  ext: '',
  fax: '',
  web: '',
  imgsig_assets_url: 'https://acme.test/assets',
};

const TEXTS = [
  'Tel. {{phone}} · Móvil: {{mobile}} · {{email}}',
  '{{mobile}} | {{phone}}',
  '• {{mobile}} • {{phone}}',
  '{{title}} at {{dept}}',
  '{{title}} en {{company}}',
  '{{dept}} de {{company}}',
  '{{dept}} FÜR {{company}}',
  '{{title}}, {{dept}}, {{company}} / {{city}}',
  '{{title}} — {{dept}} — {{company}}',
  '{{name}} ({{dept}})',
  '{{name}} ({{dept}}, {{city}}) «{{mobile}}» "{{fax}}"',
  '{{name}} (unclosed {{dept}}',
  'We are open. Phone: {{mobile}}. Visit us 24/7',
  'Phone: {{mobile}} Fax: {{fax}} Mail: {{email}}',
  'Tel.{{mobile}} Ext. {{ext}}',
  'co-founder - {{dept}}',
  '1,000 clients, {{dept}}',
  '{{mobile}}\n{{phone}}\n\n{{fax}}\nend',
  '{{mobile}} {{fax}}',
  'Nothing to do {{phone}} {{unknown}}',
  '{{unknown}} · {{mobile}}',
  'This is a very long introduction that nobody would call a label at all: {{mobile}}',
  '{{phone}} (!) {{mobile}} !',
  '田中 | {{mobile}} | {{city}}',
];

const HTML = [
  '<p>Tel. {{phone}} · <strong>Móvil:</strong> {{mobile}}</p><p>{{fax}}</p><p>{{email}}</p>',
  '<p><strong>{{mobile}}</strong> | <em>{{phone}}</em></p>',
  '<p>{{name}}<br>{{dept}}<br><span style="color:#111">{{title}}</span><br>{{fax}}</p>',
  '<p><a href="https://wa.me/{{mobile}}">WhatsApp</a> · <a href="{{site}}">{{company}}</a></p>',
  '<p><a href="{{web}}">{{company}}</a> | <a href="{{web}}">Visit us</a></p>',
  '<p><a href="#">typed</a> <a href="https://">dead</a> {{phone}}</p>',
  '<p><a href="{{web}}"><img src="{{imgsig_assets_url}}/a.png"></a></p>',
  '<p><a href="tel:{{mobile}}">{{mobile}}</a>&nbsp;&middot;&nbsp;<a href="mailto:{{email}}">{{email}}</a></p>',
  '<p>&laquo;{{dept}}&raquo; {{city}} &amp; {{mobile}}</p>',
  '<div><b><i>{{mobile}}</i></b></div><ul><li>{{fax}}</li><li>ok</li></ul>',
  '{{company}}, {{city}}. {{mobile}}<br/>{{web}}',
  '<p>{{mobile}}</p>',
];

const URLS = ['', '#', 'https://', 'mailto:', 'tel:?x', '//', '{{web}}', '{{site}}', 'https://wa.me/{{mobile}}', 'https://x.y/{{mobile}}/', 'https://x.y/{{phone}}', 'https://x.y/?m={{mobile}}', 'mailto:{{email}}'];

const PHONES = ['+34 910 555 210 ext. 12', '+44 (0)20 7946 0018 x3', '910 555 210 / 655 210 480', '0034 910 555 210', '(0) 30 123456', '089 / 123 456', '+57 300 123 4567 o +57 1 234 5678', 'int. 12', 'Max 12', '', 'n/a', '+1 (555) 010-9999 #44', '01 40 00 00 00 poste 5', '#12 555 0100'];

const LOCALES = ['es_ES', 'es', 'en_US', 'ar', 'he_IL', 'fa_IR', 'zh_Hant', 'sr_Latn_RS', 'de_DE_formal', 'pt_PT_ao90', 'ckb', '', 'x', 'es_419', 'ca@valencia'];

describe('render parity: fields', () => {
  it('blank variables, links, phones, locales and values', () => {
    const own = { name: 'Own name', phone: 'mine', greeting: 'Hi {{company}} {{nope}}', count: 3 as unknown as string };
    expectFixture('fields', {
      variables: VARIABLES,
      text: TEXTS.map((t) => [t, cleanBlankFields(t, VARIABLES, 'text').text]),
      html: HTML.map((t) => [t, cleanBlankFields(t, VARIABLES, 'html').text]),
      blank_url: URLS.map((u) => [u, isBlankUrl(u, VARIABLES)]),
      shows_filled: [...TEXTS, ...HTML].map((t) => [t, showsFilledVariable(t, VARIABLES)]),
      isolate: HTML.map((t) => [t, isolateLtrVariables(t, VARIABLES)]),
      dial: PHONES.map((p) => [p, dialDigits(p)]),
      whatsapp: PHONES.map((p) => [p, whatsappDigits(p)]),
      language: LOCALES.map((l) => [l, localeToLang(l)]),
      direction: LOCALES.map((l) => [l, localeDirection(l)]),
      resolved: [[own, resolvedVariables(own, VARIABLES, ['job_title', 'phone', 'mobile', 'custom'])]],
    });
  });
});
