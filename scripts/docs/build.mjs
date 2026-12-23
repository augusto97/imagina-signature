#!/usr/bin/env node
/**
 * `npm run docs:build` — writes `docs/` from `scripts/docs/pages/`.
 *
 * The result is plain HTML that loads nothing but `docs/assets/`, so it also
 * works from the plugin folder without a server. Edit the pages in
 * `scripts/docs/pages/{es,en}/`, the look in `docs/assets/help.css`, and take
 * the screenshots with `scripts/docs-screenshots.cjs`.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONS } from './icons.mjs';
import { LANGS, SECTIONS, TEXT } from './site.mjs';
import { frontMatter, render, webpSize } from './text.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..');
export const DOCS = join(ROOT, 'docs');

const icon = (name, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const ORDER = Object.entries(SECTIONS).flatMap(([section, pages]) => pages.map(([name, mark]) => ({ section, name, mark })));

const shell = ({ lang, title, body, depth = '../', head = '' }) => `<!doctype html>
<!-- Written by scripts/docs/build.mjs from scripts/docs/pages/. Don't edit this file. -->
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>${title}</title>
<link rel="icon" href="${depth}assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${depth}assets/help.css">
${head}</head>
<body>
${body}
</body>
</html>
`;

const brand = (text) => `<span class="logo">${icon('file-pen-line', 18)}</span><span class="name">Imagina Signatures <span>${text.name}</span></span>`;

function language(lang) {
  const text = TEXT[lang];
  const folder = join(HERE, 'pages', lang);
  const sources = Object.fromEntries(['index', ...ORDER.map((page) => page.name)].map((name) => [name, frontMatter(readFileSync(join(folder, `${name}.md`), 'utf8'))]));
  const context = {
    text,
    title: (name) => sources[name].title,
    image: (name) => {
      const file = join(DOCS, 'assets', lang, `${name}.webp`);
      // Not taken yet: `docs:check` says so.
      const [width, height] = existsSync(file) ? webpSize(readFileSync(file)) : [0, 0];
      return { src: `../assets/${lang}/${name}.webp`, width, height };
    },
  };

  const menu = (current) => `<nav id="menu" class="menu" popover aria-label="${text.pages}">
<button class="close" type="button" popovertarget="menu" popovertargetaction="hide">${icon('x')}<span class="sr">${text.close}</span></button>
${Object.entries(SECTIONS)
  .map(
    ([section, pages]) => `<p id="menu-${section}">${text[section]}</p>
<ul aria-labelledby="menu-${section}">
${pages.map(([name]) => `<li><a href="${name}.html"${name === current ? ' aria-current="page"' : ''}>${sources[name].menu}</a></li>`).join('\n')}
</ul>`,
  )
  .join('\n')}
</nav>`;

  const cards = (section) =>
    `<ul class="cards">${SECTIONS[section].map(([name, mark]) => `<li><a href="${name}.html">${icon(mark)}<strong>${sources[name].title}</strong><span>${sources[name].summary}</span></a></li>`).join('\n')}</ul>`;

  /** The first page: its picture goes next to the title. */
  const home = (page, html) => {
    const [figure] = html.match(/<figure>.*?<\/figure>/s);
    return `<div class="hero"><div><h1>${page.title}</h1>\n<p class="lead">${page.lead}</p></div>\n${figure}</div>\n${html.replace(figure, '')}`;
  };

  const files = {};
  for (const [name, page] of Object.entries(sources)) {
    const at = ORDER.findIndex((entry) => entry.name === name);
    const html = render(page.body.replace(/^\{\{cards (\w+)\}\}$/gm, (_, section) => cards(section)), context);
    const sections = [...html.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)];
    const toc =
      at >= 0 && sections.length > 3
        ? `<nav class="toc" aria-labelledby="toc"><p id="toc">${text.toc}</p><ul>${sections.map(([, id, label]) => `<li><a href="#${id}">${label.replace(/<\/?b[^>]*>/g, '')}</a></li>`).join('')}</ul></nav>\n`
        : '';
    const link = (entry, rel, label) =>
      entry ? `<a class="${rel}" rel="${rel}" href="${entry.name}.html">${rel === 'prev' ? icon('arrow-left') : ''}<span><small>${label}</small>${sources[entry.name].menu}</span>${rel === 'next' ? icon('arrow-right') : ''}</a>` : '';
    const intro = at >= 0 ? `<p class="for">${text[ORDER[at].section]}</p>\n` : '';
    const pager = at >= 0 ? `\n<nav class="pager" aria-label="${text.pager}">${link(ORDER[at - 1], 'prev', text.previous)}${link(ORDER[at + 1], 'next', text.next)}</nav>` : '';
    files[`${lang}/${name}.html`] = shell({
      lang,
      title: at >= 0 ? `${page.title} · ${text.name} Imagina Signatures` : page.title,
      head: `<link rel="alternate" hreflang="${text.other.lang}" href="../${text.other.lang}/${name}.html">\n`,
      body: `<a class="skip" href="#main">${text.skip}</a>
<header class="top">
<button class="open" type="button" popovertarget="menu">${icon('menu')}<span>${text.menu}</span></button>
<a class="brand" href="index.html"${at < 0 ? ' aria-current="page"' : ''}>${brand(text)}</a>
<a class="lang" href="../${text.other.lang}/${name}.html" hreflang="${text.other.lang}" lang="${text.other.lang}">${icon('languages', 18)}${text.other.label}</a>
</header>
<div class="page${at < 0 ? ' home' : ''}">
${menu(name)}
<main id="main" tabindex="-1">
${at < 0 ? home(page, html) : `${intro}<h1>${page.title}</h1>\n<p class="lead">${page.lead}</p>\n${toc}${html}${pager}`}
</main>
</div>
<footer class="foot"><p>${text.footer}</p></footer>`,
    });
  }
  return files;
}

/** Every file the pages produce: name in `docs/` → content. */
export function pages() {
  const files = Object.assign({}, ...LANGS.map(language));
  // The way in without a language: Spanish or English, whichever the browser asks for first.
  files['index.html'] = shell({
    lang: 'es',
    title: 'Imagina Signatures · Ayuda / Help',
    depth: '',
    head: `<script>
(function () {
  var wanted = (navigator.languages || [navigator.language || '']).map(function (tag) { return tag.slice(0, 2).toLowerCase(); });
  var known = wanted.filter(function (tag) { return tag === 'es' || tag === 'en'; })[0];
  var close = ['ca', 'gl', 'eu', 'pt'].indexOf(wanted[0]) >= 0 ? 'es' : 'en';
  location.replace((known || close) + '/index.html');
})();
</script>
`,
    body: `<main id="main" class="choose">
<h1><span class="logo">${icon('file-pen-line', 22)}</span>Imagina Signatures</h1>
<ul class="cards"><li><a href="es/index.html" hreflang="es"><strong>Ayuda en español</strong></a></li><li lang="en"><a href="en/index.html" hreflang="en"><strong>Help in English</strong></a></li></ul>
</main>`,
  });
  return files;
}

/** Pages in `docs/` that no source writes. */
export const strays = (files) =>
  ['', ...LANGS]
    .filter((folder) => existsSync(join(DOCS, folder)))
    .flatMap((folder) => readdirSync(join(DOCS, folder)).filter((name) => name.endsWith('.html')).map((name) => join(folder, name)))
    .filter((name) => !(name in files));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = pages();
  for (const name of strays(files)) rmSync(join(DOCS, name));
  for (const [name, html] of Object.entries(files)) {
    mkdirSync(dirname(join(DOCS, name)), { recursive: true });
    writeFileSync(join(DOCS, name), html);
  }
  console.log(`${Object.keys(files).length} pages in ${relative(process.cwd(), DOCS) || 'docs'}/`);
}
