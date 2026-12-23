/**
 * Shorter version of the compiler's HTML for Exchange, which rejects
 * disclaimers over 5,000 characters. Only repetition goes: the same
 * value written as an attribute and as a style, resets that restate the
 * default, and the drawn copy of each button for Outlook on Windows,
 * which then shows the HTML button with square corners.
 *
 * It rewrites tags, not structure, and expects the compiler's own output
 * (double-quoted, escaped attributes).
 */
export function compactHtml(html: string): string {
  return withoutVmlButtons(html).replace(
    /<([a-z][a-z0-9]*)((?:\s+[a-z-]+="[^"]*")+)\s*(\/?)>/gi,
    (_tag, name: string, attrs: string) => {
      const map = new Map<string, string>();
      for (const [, key, value] of attrs.matchAll(/([a-z-]+)="([^"]*)"/gi)) {
        map.set(key!.toLowerCase(), value!);
      }
      const style = map.get('style');
      if (style !== undefined) {
        const short = compactStyle(style, name.toLowerCase(), map);
        if (short === '') map.delete('style');
        else map.set('style', short);
      }
      return `<${name}${Array.from(map, ([key, value]) => ` ${key}="${value}"`).join('')}>`;
    },
  );
}

/** Drops `[if mso]` VML buttons and shows their HTML twin to everyone. */
function withoutVmlButtons(html: string): string {
  return html.replace(
    /<!--\[if mso\]>\s*<v:roundrect[\s\S]*?<!\[endif\]-->\s*<!--\[if !mso\]><!-- -->([\s\S]*?)<!--<!\[endif\]-->/g,
    '$1',
  );
}

function compactStyle(style: string, tag: string, attrs: ReadonlyMap<string, string>): string {
  const declarations = style
    .split(';')
    .map((declaration) => {
      const colon = declaration.indexOf(':');
      return [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()] as const;
    })
    .filter(([property, value]) => property !== '' && value !== '');
  const values = new Map(declarations);

  return declarations
    .filter(([property, value]) => !isRedundant(property, value, tag, attrs, values))
    .map(([property, value]) => `${property}:${shortValue(property, value)}`)
    .join(';');
}

/** Whether the element renders the same without this declaration. */
function isRedundant(
  property: string,
  value: string,
  tag: string,
  attrs: ReadonlyMap<string, string>,
  values: ReadonlyMap<string, string>,
): boolean {
  switch (property) {
    case 'mso-table-lspace':
    case 'mso-table-rspace':
    case 'outline':
      return true;
    case 'text-decoration':
      return tag === 'img';
    // Every table carries cellspacing="0" / cellpadding="0".
    case 'border-collapse':
      return value === 'collapse';
    case 'border-spacing':
      return true;
    case 'padding':
      return tag === 'td' && /^(?:0(?:px)?\s*)+$/.test(value);
    case 'font-weight':
      return tag === 'td' && value === '400';
    case 'background-color':
      return attrs.get('bgcolor') === value;
    case 'text-align':
      return attrs.get('align') === value;
    case 'vertical-align':
      return attrs.get('valign') === value;
    case 'width':
    case 'height':
      // `width:N;width:calc(…)` pairs (stacking columns) sit on divs, without the attribute.
      return attrs.get(property) === value.replace(/px$/, '');
    case 'mso-line-height-rule':
      // Outlook takes a line height as a minimum, and text needs about 1.15 × its size.
      return px(values.get('line-height')) >= px(values.get('font-size')) * 1.2;
    default:
      return false;
  }
}

function px(value: string | undefined): number {
  return value !== undefined && /^\d+(?:\.\d+)?px$/.test(value) ? parseFloat(value) : NaN;
}

function shortValue(property: string, value: string): string {
  if (!/^(?:padding|margin|border-spacing)/.test(property)) return value;
  const sides = value.split(/\s+/).map((side) => (side === '0px' ? '0' : side));
  if (sides.length === 4 && sides[3] === sides[1]) sides.pop();
  if (sides.length === 3 && sides[2] === sides[0]) sides.pop();
  if (sides.length === 2 && sides[1] === sides[0]) sides.pop();
  return sides.join(' ');
}
