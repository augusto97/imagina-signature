#!/usr/bin/env node
/**
 * `npm run docs:check` — exits 1 when the help shipped in `docs/`:
 *
 *   1. isn't what the pages in `scripts/docs/pages/` produce (→ `npm run docs:build`);
 *   2. has a link, an anchor or an image that leads nowhere, an image without
 *      alternative text, or an image that no page shows;
 *   3. loads anything from another site;
 *   4. names a button the plugin doesn't have: every `<b class="ui">` must be a
 *      text of the .pot in English, and of the es_ES .po in Spanish;
 *   5. is too heavy: 120 KB each screenshot, 1.5 MB all of them.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { LANG_DIR, POT_PATH, readCatalogue } from '../i18n/lib/catalog.mjs';
import { DOCS, pages, strays } from './build.mjs';
import { LANGS } from './site.mjs';

const MAX_SHOT = 120 * 1024;
const MAX_SHOTS = 1.5 * 1024 * 1024;

const problems = [];
const fail = (where, message) => problems.push(`✗ ${where}: ${message}`);

const files = pages();
for (const [name, html] of Object.entries(files)) {
  const file = join(DOCS, name);
  if (!existsSync(file) || readFileSync(file, 'utf8') !== html) fail(`docs/${name}`, 'out of date, run `npm run docs:build`');
}
for (const name of strays(files)) fail(`docs/${name}`, 'no page writes it, run `npm run docs:build`');

// ---------------------------------------------------------- Links and images.

const decode = (text) => text.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
const used = new Set();

for (const [name, html] of Object.entries(files)) {
  const where = `docs/${name}`;
  const own = ids(html);
  for (const id of new Set(own.filter((value, index) => own.indexOf(value) !== index))) fail(where, `the id "${id}" is repeated`);
  for (const [tag, kind] of html.matchAll(/<(\w+)\b[^>]*>/g)) {
    const url = tag.match(/\s(?:href|src)="([^"]*)"/)?.[1];
    if (kind === 'img' && !/\salt="[^"]+"/.test(tag)) fail(where, `image without alternative text: ${url}`);
    if (kind === 'img' && !/\swidth="\d+" height="\d+"/.test(tag)) fail(where, `image without size: ${url}`);
    if (url === undefined) continue;
    if (/^[a-z]+:|^\/\//i.test(url)) {
      if (kind !== 'a') fail(where, `loads something from outside: ${url}`);
      else if (!url.startsWith('https://')) fail(where, `not an https link: ${url}`);
      continue;
    }
    const [path, id] = url.split('#');
    const target = path === '' ? name : normalize(join(dirname(name), path));
    used.add(target);
    if (!(target in files) && !existsSync(join(DOCS, target))) fail(where, `leads nowhere: ${url}`);
    else if (id && !ids(files[target] ?? '').includes(id)) fail(where, `there is no "#${id}" in ${target}`);
  }
}

const css = readFileSync(join(DOCS, 'assets', 'help.css'), 'utf8');
if (/@import|url\(/.test(css)) fail('docs/assets/help.css', 'loads another file');

// ---------------------------------------------------------------- Labels.

const entries = {
  en: readCatalogue(POT_PATH).entries.flatMap((entry) => [entry.msgid, entry.msgidPlural]),
  es: readCatalogue(join(LANG_DIR, 'imagina-signatures-es_ES.po')).entries.filter((entry) => !entry.obsolete).flatMap((entry) => entry.msgstr),
};
for (const lang of LANGS) {
  const labels = new Set(entries[lang].filter(Boolean));
  // "Open %s settings" is on screen as "Open Gmail settings".
  const patterns = [...labels].filter((label) => /%(\d\$)?[sd]/.test(label) && label.replace(/%(\d\$)?[sd]/g, '').trim().length > 12).map((label) => new RegExp(`^${label.split(/%(?:\d\$)?[sd]/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`));
  for (const [name, html] of Object.entries(files).filter(([file]) => file.startsWith(`${lang}/`))) {
    for (const [, label] of html.matchAll(/<b class="ui">(.*?)<\/b>/g)) {
      if (!labels.has(decode(label)) && !patterns.some((pattern) => pattern.test(decode(label)))) fail(`scripts/docs/pages/${name.replace('.html', '.md')}`, `the plugin has no "${decode(label)}"`);
    }
  }
}

// ----------------------------------------------------------- Screenshots.

let total = 0;
for (const lang of LANGS) {
  const folder = join(DOCS, 'assets', lang);
  for (const file of existsSync(folder) ? readdirSync(folder) : []) {
    const { size } = statSync(join(folder, file));
    total += size;
    if (size > MAX_SHOT) fail(`docs/assets/${lang}/${file}`, `${Math.round(size / 1024)} KB, the limit is ${MAX_SHOT / 1024}`);
    if (!used.has(join('assets', lang, file))) fail(`docs/assets/${lang}/${file}`, 'no page shows it');
  }
}
if (total > MAX_SHOTS) fail('docs/assets', `the screenshots take ${Math.round(total / 1024)} KB, the limit is ${MAX_SHOTS / 1024}`);

if (problems.length) {
  console.log(problems.join('\n'));
  console.log(`\n${problems.length} problem${problems.length === 1 ? '' : 's'} in the help.`);
  process.exit(1);
}
console.log(`✓ ${Object.keys(files).length} pages, screenshots ${Math.round(total / 1024)} KB.`);
