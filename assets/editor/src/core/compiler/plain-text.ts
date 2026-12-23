import type {
  BannerBlock,
  Block,
  ContactRowBlock,
  ImageBlock,
  QrCodeBlock,
  SocialIconsBlock,
} from '@/core/schema/blocks';
import type { SignatureSchema } from '@/core/schema/signature';
import { childLists } from '@/core/schema/tree';
import { __ } from '@/i18n/helpers';
import {
  contactHref,
  normalizeContactRow,
  shippedItem,
  type ContactType,
} from '@/core/blocks/contact-row/normalize';
import { iconTitle } from '@/core/blocks/social-icons/iconSet';
import { normalizeSocialIcons, socialHref } from '@/core/blocks/social-icons/normalize';
import { resolveVCardFields, vcardHasDetails } from '@/core/blocks/vcard/definition';
import { cleanBlankFields, cleanBlankText, isBlankUrl } from './blank-fields';
import { sanitizeEmailHtml } from './sanitize';
import { replaceVariables, substituteVariables } from './variables';

/**
 * Plain-text rendition of a signature, generated from the SCHEMA (not
 * by stripping the compiled HTML, which used to produce "96Email
 * Signature…" from the <head> and spelled out the social icons' letter
 * glyphs).
 *
 * - Headings / text / disclaimers → their text, one block per line.
 * - Links → the visible label followed by the URL when they differ.
 * - Contact rows → "Email: jane@acme.com", "Web: https://acme.com".
 * - Social icons → "LinkedIn: https://…" per network.
 * - Buttons, linked images / banners, QR codes (URL payloads) and
 *   vCards → "label: URL".
 * - Variables are filled in FIRST, following the blank-field rule
 *   (`blank-fields.ts`), so every "is there anything to say?" check
 *   sees the text the recipient would: no "Phone: " without a number.
 */
export function schemaToPlainText(
  schema: SignatureSchema,
  variables: Record<string, string>,
  extraLines: string[] = [],
): string {
  return [...blockLines(schema.blocks, variables), ...extraLines]
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

type Variables = Record<string, string>;

function blockLines(blocks: Block[], vars: Variables): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    if (block.visible === false) continue;
    out.push(...linesFor(block, vars));
  }
  return out;
}

function linesFor(block: Block, vars: Variables): string[] {
  switch (block.type) {
    case 'heading':
    case 'disclaimer':
      return nonEmpty(plain(block.content, vars).split(/\r?\n/));
    case 'text':
      return nonEmpty(richText(block.content, vars).split('\n'));
    case 'contact_row':
      return contactLines(block, vars);
    case 'social_icons':
      return socialLines(block, vars);
    case 'button_cta':
      return linkLines(block.label, block.href, vars);
    case 'image':
    case 'banner':
      return pictureLines(block, vars);
    case 'qr_code':
      return qrLines(block, vars);
    case 'vcard':
      // Left out of the HTML, too.
      if (!vcardHasDetails(resolveVCardFields(block, vars))) return [];
      return linkLines(block.label || __('Save my contact'), block.vcf_url ?? '', vars);
    case 'divider':
      return [''];
    case 'container':
      return childLists(block).flatMap((children) => blockLines(children, vars));
    default:
      return [];
  }
}

/** A stored string as it reads: blank fields cleaned, variables filled in. */
function plain(value: unknown, vars: Variables): string {
  return resolve(cleanBlankText(String(value ?? ''), vars), vars);
}

function resolve(value: string, vars: Variables): string {
  return replaceVariables(value, vars).text;
}

/** Rich text as it reads, links resolved before they are spelled out. */
function richText(html: unknown, vars: Variables): string {
  const { text } = cleanBlankFields(sanitizeEmailHtml(String(html ?? '')), vars, 'html');
  return htmlToPlainText(substituteVariables(text, vars).html);
}

function contactLines(block: ContactRowBlock, vars: Variables): string[] {
  // v1 rows and v2 items alike — the block's normaliser converts v1.
  const kindLabel: Record<ContactType, string> = {
    email: __('Email'),
    phone: __('Phone'),
    mobile: __('Mobile'),
    website: __('Web'),
    address: __('Address'),
    whatsapp: 'WhatsApp', // i18n-ignore
    calendar: __('Booking link'),
    custom: '',
  };
  const contact = normalizeContactRow(block);
  const lines: string[] = [];
  for (const stored of contact.items) {
    const item = shippedItem(stored, vars);
    if (!item) continue;
    const text = resolve(item.value, vars).trim();
    // An address reads better without its Maps search URL, a number
    // without the digits it dials.
    const href = SELF_EXPLANATORY.has(item.type) ? '' : resolve(contactHref(item, vars), vars);
    const value = linkText(text, href);
    if (value === '') continue;
    // "mail:" (a label written with its colon) must not read "mail::".
    const custom =
      contact.label_mode === 'custom' ? plain(item.label, vars).trim().replace(/\s*:$/, '') : '';
    // Values like "Reception: +1 555…" already carry their own prefix.
    const prefix = custom || (/:\s/.test(text) ? '' : kindLabel[item.type]);
    lines.push(prefix ? `${prefix}: ${value}` : value);
  }
  return lines;
}

const SELF_EXPLANATORY: ReadonlySet<ContactType> = new Set(['address', 'phone', 'mobile']);

function socialLines(block: SocialIconsBlock, vars: Variables): string[] {
  const lines: string[] = [];
  for (const item of normalizeSocialIcons(block).items) {
    const href = socialHref(item.network, item.url);
    if (isBlankUrl(href, vars)) continue;
    lines.push(`${iconTitle(item.network)}: ${resolve(href, vars).replace(/^mailto:/i, '')}`);
  }
  return lines;
}

/** "label: URL" of a button or card — nothing when either is missing, as in the HTML. */
function linkLines(label: string, url: string, vars: Variables): string[] {
  if (isBlankUrl(url, vars)) return [];
  const text = plain(label || __('Link'), vars).trim();
  return text === '' ? [] : [labelled(text, resolve(url, vars))];
}

/** A linked picture reads as its description and link; others say nothing. */
function pictureLines(block: ImageBlock | BannerBlock, vars: Variables): string[] {
  const link = block.link ?? '';
  if (isBlankUrl(link, vars) || resolve(block.src ?? '', vars).trim() === '') return [];
  return [labelled(plain(block.alt, vars).trim() || __('Link'), resolve(link, vars))];
}

function qrLines(block: QrCodeBlock, vars: Variables): string[] {
  const data = String(block.data ?? '').trim();
  if (isBlankUrl(data, vars) || !/^https?:\/\//i.test(resolve(data, vars))) return [];
  return [labelled(plain(block.caption, vars).trim() || __('QR code'), resolve(data, vars))];
}

/** "Label: url" — or just the URL when the label adds nothing. */
function labelled(label: string, url: string): string {
  const l = label.trim();
  const u = url.trim();
  if (!l || sameTarget(l, u)) return u;
  return `${l}: ${u}`;
}

/** Inline link rendition: the label, plus the URL when it differs. */
function linkText(label: string, href: string): string {
  const l = label.trim();
  const h = href.trim();
  if (!h || h === '#') return l;
  // A printed number needs no second copy of the digits it dials.
  if (/^tel:/i.test(h) && l.replace(/[^0-9]/g, '').length >= 5) return l;
  const address = h.replace(/^(?:mailto|tel):/i, '').split('?')[0] ?? '';
  if (/^(?:mailto|tel):/i.test(h)) {
    if (!l) return address;
    return l.replace(/\s/g, '').includes(address.replace(/\s/g, '')) ? l : `${l} (${address})`;
  }
  if (!l) return h;
  return sameTarget(l, h) ? h : `${l} (${h})`;
}

function sameTarget(label: string, url: string): boolean {
  const strip = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/^(?:https?:\/\/|mailto:|tel:)/, '')
      .replace(/^www\./, '')
      .replace(/\/+$/, '');
  return strip(label) === strip(url);
}

/**
 * Converts (sanitised) rich text to plain text: `<br>` and paragraph
 * ends become newlines, links become "label (url)".
 */
export function htmlToPlainText(html: string): string {
  const safe = sanitizeEmailHtml(html ?? '');
  if (typeof DOMParser === 'undefined') {
    return decodeBasicEntities(
      safe
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, ''),
    ).trim();
  }
  const doc = new DOMParser().parseFromString(`<body>${safe}</body>`, 'text/html');
  return walkText(doc.body)
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function walkText(node: Node): string {
  let out = '';
  node.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      out += child.nodeValue ?? '';
      return;
    }
    if (child.nodeType !== 1) return;
    const el = child as Element;
    const tag = el.localName;
    if (tag === 'br') {
      out += '\n';
    } else if (tag === 'p') {
      out += `${walkText(el)}\n`;
    } else if (tag === 'a') {
      out += linkText(walkText(el), el.getAttribute('href') ?? '');
    } else {
      out += walkText(el);
    }
  });
  return out;
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function nonEmpty(lines: string[]): string[] {
  return lines.map((l) => l.trim()).filter((l) => l.length > 0);
}

/** Plain-text version of the admin's footer HTML, its blank fields cleaned. */
export function footerHtmlToText(html: string, variables: Record<string, string> = {}): string {
  const { text } = cleanBlankFields(html, variables, 'html');
  return htmlToPlainText(substituteVariables(text, variables).html);
}
