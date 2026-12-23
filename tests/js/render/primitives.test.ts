import { describe, it } from 'vitest';
import {
  attr,
  bgcolorAttr,
  borderStyle,
  cssValue,
  fontStack,
  fontWeight,
  inlineStyle,
  intPx,
  paddingCss,
  px,
  safeColor,
  textAlign,
} from '@/core/compiler/css';
import { minifyHtml } from '@/core/compiler/minify';
import { normalizeLineHeights } from '@/core/compiler/outlook-fixes';
import { sanitizeEmailHtml } from '@/core/compiler/sanitize';
import { enforceSafeUrls } from '@/core/compiler/urls';
import { expectFixture } from './fixtures';

const VALUES: unknown[] = [
  null,
  '',
  ' ',
  0,
  -0.004,
  12,
  12.345,
  12.005,
  '14px',
  ' 7.5 ',
  '.5',
  '-3',
  '1e2',
  'abc',
  5000,
  true,
  '#FFF',
  '#abcd',
  '#A1b2C3',
  '#12345678',
  '#12345',
  'rgb( 1, 2 ,3 )',
  'rgba(1,2,3,.5)',
  'rgba(1,2,3,2)',
  'RGB(10%,20%,30%)',
  ' Navy ',
  'transparent',
  'hotpink',
  'red;color:blue',
  'url(javascript:alert(1))',
  '"Trebuchet MS", Arial, sans-serif',
  "'Courier New',Courier,MONOSPACE",
  'Bad{font}, "Café Sans" ,, système-ui',
  'a & b < c > "d" \'e\' \\ /* x */ {y}',
  'bold',
  '700',
  '750',
  ' Center ',
  'justify',
  'dashed',
  'groove',
  'Ünïcode – ñandú 👋',
];

const RICH_TEXT = [
  '<p>Hola <strong>Peña</strong> &amp; <em>Co.</em></p>',
  '<p>a&nbsp;b\u00a0c &copy; &lt;b&gt; &#39;x&#39; "y"</p>',
  '<p style="color: rgb(10, 20, 30); margin: 9px; font-weight: 700">x</p>',
  '<span style="font-size:14.50px;letter-spacing:-0.5px;text-transform:uppercase;color:#ABC !important">S</span>',
  '<span style="font-size:5px;letter-spacing:30px;color:url(x);background:red">S</span>',
  '<span style="text-decoration-line:underline line-through blink;font-style:italic">d</span>',
  '<span style="color:rgba(300,0,0,1)">x</span><span style="color:rgba(3,0,0,0.5)">y</span>',
  '<a href="https://example.com/?a=1&amp;b=2" target="_blank" rel="noopener nofollow x noopener" title="T&quot;">l</a>',
  '<a href="javascript:alert(1)">bad</a> <a href="jav&#9;ascript:alert(1)">bad</a>',
  '<a href="{{website}}">v</a> <a href="  mailto:a@b.co ">m</a> <a href="ftp://x">f</a> <a>n</a>',
  '<section><img src=x onerror=alert(1)><b onclick="x">ok</b></section>',
  '<script>alert("<b>")</script>after<style>p{}</style><svg><a href="https://x.y">s</a></svg>end',
  '<h2>Title</h2><ul><li>one</li><li>two</li></ul>',
  'line<br>two<br/>three<!-- note --><br />',
  'plain text with <3 & "quotes"',
  '<p>unclosed <strong>bold <em>both',
  '<p>one<p>two',
  '<u>{{name}}</u> · <i>{{title}}</i>',
  '<p></p><p><br></p>',
];

const DOCUMENTS = [
  '<table style="font-size:14px;line-height:1.4"><tr><td><span style="font-size:20px">A</span><b style="color:red">b</b></td></tr></table>',
  '<td style="font-size:0;line-height:0"><img src="https://x.y/a.png" style="font-size:10px;line-height:18px" alt=""></td>',
  '<p style="line-height:1.4">unknown size</p><p style="mso-line-height-rule:exactly;line-height:22px">x</p>',
  '<div style="font-size:12pt;line-height:1.5 !important"><i style="font-size:150%">e</i><i style="font-size:0.5em">e</i><i style="font-size:1rem">e</i></div>',
  '<div style="font-size:16px;line-height:1.25"><p style="font-size:12px;line-height:18px"><u style="font-size:10px">z</u></p><a style="font-family:&#39;A;B&#39;, x;font-size:11px">q</a></div>',
  '<!--[if mso]><table><tr><td style="line-height:1.2;font-size:10px"><![endif]--><p style="font-size:13px;line-height:1.55">x</p><!--[if mso]></td></tr></table><![endif]-->',
  '<table>\n  <tr>\n <td> <strong>Jane</strong> <em>Doe</em> </td>\n</tr>\n</table>\n<!-- gone --> text  here\t<br> next',
  '<!--[if !mso]><!--> <div> a </div> <!--<![endif]--> <!--[if mso]> keep   this <![endif]--> <p>x</p>',
  '<img src="data:image/png;base64,AAA" alt="x"><img src="" alt=""><img src="blob:https://x" alt=""><img alt="ok" src="http://a.b/c.png">',
  '<a href="{{x}}">a</a><a href="">b</a><a href="#">c</a><a href="JaVa&#115;cript:x">d</a><a href="tel:+34 1">e</a><a href="vbscript:x">f</a>',
  '<td background="javascript:x" bgcolor="#fff"><form action="https://x.y"><v:roundrect href="data:x" style="height:36px"></td>',
  '<img src="https://x.y/a.png" data-imgsig-src="image:b1" width="10"><a data-imgsig-src="a:b" href="https://x.y">k</a>',
];

const STYLES: Array<Record<string, string | number | null>> = [
  { 'font-size': '14px', color: '#fff', 'line-height': 0, margin: null, padding: '' },
  { font_family: "'A', b", 'mso-table-lspace': '0pt', '9bad': 'x', width: 12.5 },
];

describe('render parity: building blocks', () => {
  it('values, text and markup passes', () => {
    expectFixture('primitives', {
      css_value: VALUES.map((v) => [v, cssValue(v)]),
      color: VALUES.map((v) => [v, safeColor(v, 'none')]),
      bgcolor: VALUES.map((v) => [v, bgcolorAttr(v)]),
      font_stack: VALUES.map((v) => [v, fontStack(v)]),
      attr: VALUES.map((v) => [v, attr(v)]),
      px: VALUES.map((v) => [v, String(px(v, 0, 400, 7))]),
      int_px: VALUES.map((v) => [v, String(intPx(v, 1, 400, 7))]),
      font_weight: VALUES.map((v) => [v, fontWeight(v)]),
      text_align: VALUES.map((v) => [v, textAlign(v)]),
      border_style: VALUES.map((v) => [v, borderStyle(v)]),
      padding: [
        [null, paddingCss(null)],
        [
          { top: 1.234, right: 500, bottom: -4, left: 0 },
          paddingCss({ top: 1.234, right: 500, bottom: -4, left: 0 }),
        ],
      ],
      style: STYLES.map((s) => [s, inlineStyle(s)]),
      rich_text: RICH_TEXT.map((h) => [h, sanitizeEmailHtml(h)]),
      rich_text_links: RICH_TEXT.map((h) => [h, sanitizeEmailHtml(h, { linkColor: '#0A5' })]),
      line_heights: DOCUMENTS.map((h) => [h, normalizeLineHeights(h)]),
      minify: DOCUMENTS.map((h) => [h, minifyHtml(h)]),
      urls: DOCUMENTS.map((h) => [h, enforceSafeUrls(h, { issues: [] })]),
    });
  });
});
