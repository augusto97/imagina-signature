import type { SignatureSchema } from '@/core/schema/signature';

/** Designs that reach the corners the shipped templates don't. */

type Loose = Record<string, unknown>;

const design = (blocks: Loose[], extra: { canvas?: Loose; variables?: Loose; version?: string } = {}): SignatureSchema =>
  ({
    schema_version: extra.version ?? '1.1',
    meta: { created_at: '', updated_at: '', editor_version: '' },
    canvas: {
      width: 600,
      background_color: '#ffffff',
      font_family: 'Trebuchet MS, Verdana, sans-serif',
      font_size: 15,
      text_color: '#123',
      link_color: '#0A66C2',
      ...extra.canvas,
    },
    variables: extra.variables ?? {},
    blocks: blocks.map((b, i) => ({ id: `b${i}`, ...b })),
  }) as unknown as SignatureSchema;

const pad = (top: number, right = top, bottom = top, left = right): Loose => ({ top, right, bottom, left });

export const DESIGNS: Record<string, SignatureSchema> = {
  text: design(
    [
      { type: 'text', content: '<p>Hi <strong>{{wp_first_name}}</strong> &amp; <span style="font-size:20px;color:rgb(1,2,3)">big</span> <a href="{{website_url}}">site</a></p><p>Tel: {{phone}} | {{mobile}}</p>', style: { line_height: 1.35, letter_spacing: 0.5, text_transform: 'uppercase', font_style: 'italic', color: '#ABCDEF', font_size: 13.5 }, padding: pad(4.5, 0, 3) },
      { type: 'text', content: '<p>{{department}}</p>', style: {} },
      { type: 'text', content: '', style: { text_align: 'justify', font_weight: 800 } },
      { type: 'heading', content: 'Plain <b> & "q"\nsecond', content_html: '<p>Old</p>', style: { font_size: 22 } },
      { type: 'heading', content: 'Same text', content_html: '<p>Same <em>text</em></p>', style: { font_family: "Georgia, 'Times New Roman', serif", font_weight: 300 } },
      { type: 'disclaimer', content: 'This is {{company_name}}', style: { line_height: 2 } },
    ],
    { variables: { greeting: 'Hello {{wp_first_name}}' } },
  ),
  pictures: design([
    { type: 'image', src: 'https://x.test/a.gif', alt: 'Anim {{department}}', link: 'https://x.test/?a=1&b={{phone}}', width: 900, height: 300, natural_width: 1200, natural_height: 601, static_fallback_url: ' https://x.test/a.png ', border: { width: 2, style: 'dashed', color: '#0f0' }, border_radius: 7.5, align: 'right', padding: pad(3, 11) },
    { type: 'image', src: 'https://x.test/free.png', alt: '', width: 120, height: 80, lock_aspect: false, natural_width: 500, natural_height: 100 },
    { type: 'image', src: 'https://x.test/n.png', natural_width: 90, natural_height: 45, align: 'center', link: '#' },
    { type: 'image', src: 'https://x.test/u.png' },
    { type: 'image', src: 'https://x.test/linkonly.png', link: '{{calendar_url}}', width: 40 },
    { type: 'image', src: '{{photo_url}}', link: '{{linkedin_url}}', width: 40 },
    { type: 'image', src: '', alt: 'nothing' },
    { type: 'avatar', src: '{{photo_url}}', alt: '{{wp_display_name}}', size: 96, shape: 'rounded', ring_width: 4, ring_color: '#abc', align: 'center', link: 'https://x.test' },
    { type: 'avatar', src: 'https://x.test/p.png', size: 400, shape: 'circle', ring_width: 3, processed: { source_url: 'https://x.test/o.jpg', shape: 'circle', ring_width: 3, ring_color: '#fff', size: 400 }, source_url: 'https://x.test/o.jpg' },
    { type: 'avatar', src: 'https://x.test/assets/templates/avatar-3.png', size: 80 },
    { type: 'avatar', src: 'https://x.test/p.png', size: 10, shape: 'square', ring_width: 12, align: 'right' },
    { type: 'banner', src: 'https://x.test/b.png', width: 0, natural_width: 1200, natural_height: 300, border_radius: 4 },
    { type: 'banner', src: 'https://x.test/b.png', width: 300, link: 'https://', align: 'left', padding: pad(0, 200) },
  ]),
  buttons: design([
    { type: 'button_cta', label: 'Book {{wp_first_name}}', href: '{{calendar_url}}', preset: 'solid', background_color: '#1d4ed8', text_color: '#fff', border_radius: 8, border_width: 1.5, border_color: '#000' },
    { type: 'button_cta', label: 'Outline', href: 'https://x.test', preset: 'outline', background_color: '#a00', text_color: '', align: 'center', style: { letter_spacing: 1.25, text_transform: 'uppercase', font_size: 11, font_weight: 400 } },
    { type: 'button_cta', label: 'Pill äöü 🎉', href: 'mailto:{{wp_email}}', preset: 'pill', background_color: 'navy', full_width: true, padding: pad(2, 9) },
    { type: 'button_cta', label: 'Text', href: 'https://x.test', preset: 'text', align: 'right' },
    { type: 'button_cta', label: 'A very long label that does not fit at all in the space there is for it', href: 'https://x.test', box: { width: 160 } },
    { type: 'button_cta', label: 'No link', href: '{{calendar_url}}{{unknown}}' },
    { type: 'button_cta', label: '{{department}}', href: 'https://x.test' },
    { type: 'vcard', label: '', full_name: '{{wp_display_name}}', email: '{{wp_email}}', background_color: '#2563eb', text_color: '#ffffff', border_radius: 6, link_style: 'button' },
    { type: 'vcard', label: 'Card', organization: '{{department}}', link_style: 'text', text_color: '#111' },
  ]),
  contact: design([
    { type: 'contact_row', layout: 'stacked', show_icons: true, icon_shape: 'rounded', icon_tone: 'gray', icon_size: 20, label_mode: 'short', row_gap: 6, link_color: '#0a0', style: { font_size: 13, color: '#374151', font_weight: 500 }, items: [
      { type: 'email', value: '{{wp_email}}' }, { type: 'phone', value: '{{phone}}' }, { type: 'mobile', value: '{{mobile}}' }, { type: 'website', value: 'https://acme.test/' }, { type: 'website', value: '{{website_url}}' },
      { type: 'address', value: '{{address_line}}' }, { type: 'whatsapp', value: '{{mobile}}' }, { type: 'whatsapp', value: '+34 {{unknown}} 5' }, { type: 'calendar', value: '{{calendar_url}}' }, { type: 'custom', value: 'Fax: {{phone}}' },
      { type: 'address', value: 'Here', href: '#' }, { type: 'custom', value: 'x', href: 'https://y.test/{{mobile}}' }, { type: 'calendar', value: 'Book', href: '{{calendar_url}}' }, { type: 'weird', value: 'kept' },
    ] },
    { type: 'contact_row', layout: 'inline', show_icons: true, separator: ' · ', label_mode: 'custom', style: { text_align: 'center', line_height: 1.6 }, items: [{ type: 'email', value: 'a@b.test', label: 'Mail:' }, { type: 'phone', value: '910 / 920', label: '' }, { type: 'mobile', value: '{{mobile}}' }] },
    { type: 'contact_row', layout: 'inline', show_icons: true, separator: '  ', style: {}, items: [{ type: 'email', value: 'a@b.test' }, { type: 'phone', value: '910555210' }] },
    { type: 'contact_row', layout: 'inline', show_icons: false, separator: ' & ', style: { text_align: 'right', font_family: 'Arial' }, items: [{ type: 'email', value: 'a@b.test' }, { type: 'website', value: 'acme.test' }] },
    { type: 'contact_row', layout: 'inline', show_icons: false, separator: '\u00a0|', style: {}, items: [{ type: 'phone', value: 'tel:+34 910' }, { type: 'website', value: 'ftp://x' }] },
    { type: 'contact_row', style: { font_size: 14, color: '#222' }, padding: pad(3, 0), rows: [{ icon: 'email', label: 'a@b.test', href: 'mailto:a@b.test' }, { icon: 'web', label: 'Site', href: 'https://x.test' }, { icon: 'none', label: 'Text' }] },
  ]),
  social: design([
    { type: 'social_icons', items: [{ network: 'linkedin', url: '{{linkedin_url}}' }, { network: 'twitter', url: 'x.com/a' }, { network: 'whatsapp', url: '{{mobile}}' }, { network: 'email', url: '{{wp_email}}' }, { network: 'nope', url: '//x.test' }, { network: 'instagram', url: 'https://' }], size: 28, spacing: 10, shape: 'plain', tone: 'dark', align: 'center' },
    { type: 'social_icons', items: ['facebook', 'instagram', 'youtube', 'tiktok', 'github', 'x', 'linkedin', 'whatsapp', 'website', 'email'].map((network) => ({ network, url: 'https://x.test/a' })), size: 40, spacing: 5.4 },
    { type: 'social_icons', networks: [{ platform: 'x', url: 'https://x.com/a' }], icon_size: 30, gap: 3, color: '#777777', padding: pad(2) },
    { type: 'social_icons', items: [] },
  ]),
  layout: design([
    { type: 'divider', border: { width: 1.5, style: 'dotted', color: 'rgba(0, 0, 0, 0.5)' }, width_unit: 'px', width_px: 200, align: 'center', padding: pad(8, 0) },
    { type: 'divider', border: { width: 0 }, width_percent: 40, align: 'right' },
    { type: 'divider' },
    { type: 'spacer', height: 12.345 },
    { type: 'spacer', height: 10, visible: false },
    { type: 'text', content: '<p>boxed</p>', box: { background_color: '#F5F5F5', border: { width: 1, style: 'solid', color: '#ddd' }, border_radius: 6, padding: pad(10, 12.5), width: 250, align: 'right' } },
    { type: 'text', content: '<p>left border</p>', box: { border_left: { width: 3, style: 'solid', color: '#f00' }, border_top: { width: 1, style: 'x', color: 'nope' }, width: 5000, align: 'center' } },
    { type: 'text', content: '<p>{{department}}</p>', box: { background_color: '#000' } },
    { type: 'text', content: '<p>x</p>', box: { padding: pad(0), align: 'left', border_radius: 0 } },
    { type: 'qr_code', data: '{{website_url}}', size: 90, caption: 'Scan {{department}}', color: '#000000', background_color: '#ffffff', align: 'center' },
    { type: 'qr_code', data: 'tel:{{phone}}', size: 1200 },
    { type: 'mystery' },
  ]),
  columns: design([
    { type: 'container', gap: 15, divider: { width: 1, style: 'solid', color: '#ccc' }, columns: [
      { id: 'a', width: 33, valign: 'middle', children: [{ id: 'a1', type: 'image', src: 'https://x.test/l.png', width: 400, natural_width: 800, natural_height: 200 }] },
      { id: 'b', width: 33, children: [{ id: 'b1', type: 'text', content: '<p>Mid</p>' }], box: { padding: pad(5, 7), background_color: '#fafafa' } },
      { id: 'c', width: 34, valign: 'bottom', children: [{ id: 'c1', type: 'text', content: '<p>{{wp_email}}</p>' }], box: { border_radius: 9, align: 'right' } },
    ] },
    { type: 'container', gap: 21, stack_on_mobile: true, columns: [
      { id: 'a', width: 25, children: [{ id: 'a1', type: 'avatar', src: '{{photo_url}}', size: 120 }] },
      { id: 'b', width: 75, children: [{ id: 'b1', type: 'heading', content: '{{wp_display_name}}' }, { id: 'b2', type: 'container', gap: 8, columns: [{ id: 'x', width: 50, children: [{ id: 'x1', type: 'spacer', height: 4 }] }, { id: 'y', width: 50, children: [{ id: 'y1', type: 'text', content: '<p>deep</p>' }] }] }] },
    ] },
    { type: 'container', stack_on_mobile: true, gap: 10, divider: { width: 2, style: 'solid', color: '#eee' }, columns: [
      { id: 'a', width: 60, children: [{ id: 'a1', type: 'text', content: '<p>One</p>' }], box: { padding: pad(4) } },
      { id: 'b', width: 20, children: [{ id: 'b1', type: 'text', content: '<p>{{department}}</p>' }] },
      { id: 'c', width: 20, children: [{ id: 'c1', type: 'divider' }] },
    ] },
    { type: 'container', columns: [{ id: 'a', width: 100, children: [{ id: 'a1', type: 'text', content: '<p>{{department}}</p>' }, { id: 'a2', type: 'spacer', height: 3 }] }] },
    { type: 'container', columns: [{ id: 'a', width: 100, children: [] }] },
  ], { canvas: { width: 480 } }),
  narrow: design(
    [{ type: 'text', content: '<p>{{greeting}} — {{phone}}</p>' }, { type: 'text', content: '<p><a href="tel:{{mobile}}">Call</a></p>' }],
    { canvas: { width: 260, background_color: '#0B1220', text_color: 'white', font_size: 12, font_family: 'Comic<>;' }, variables: { greeting: 'Hello {{wp_first_name}}', phone: 'own', job_title: 'own title' } },
  ),
};
