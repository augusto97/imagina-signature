/**
 * Takes the screenshots of the help (`docs/assets/{es,en}/*.webp`) again.
 *
 *   IMGSIG_DOCS_URL=http://localhost:8080 \
 *   IMGSIG_DOCS_WP="wp --path=/path/to/site" \
 *   IMGSIG_DOCS_RESET=1 \
 *   node scripts/docs-screenshots.cjs [es|en] [shot …]
 *
 * It needs a throwaway WordPress on this machine that runs the plugin from
 * this folder, Playwright, ImageMagick (`convert`, with WebP) and openssl.
 *
 * WARNING: it deletes every user but the first administrator, and all the
 * plugin's data, then fills the site with a fictional company
 * (scripts/docs/seed.php). That's why the first run on a site asks for
 * IMGSIG_DOCS_RESET=1; the site remembers it afterwards.
 *
 * The site is photographed as https://miralba.example: a small HTTPS proxy
 * on this machine answers for that name, and a temporary mu-plugin
 * (scripts/docs/site-stubs.php) plays Google and keeps every request and
 * every email inside the machine. Both, and the site's address, are put
 * back at the end, also when something fails.
 */
'use strict';

const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const art = require('./docs/portraits.cjs');
const shots = require('./docs/shots.cjs');

const LOCAL = (process.env.IMGSIG_DOCS_URL || '').replace(/\/$/, '');
const WP = process.env.IMGSIG_DOCS_WP || 'wp';
const HOST = 'miralba.example';
const PUBLIC = `https://${HOST}`;
const OUT = path.join(__dirname, '..', 'docs', 'assets');
const MAX_BYTES = 120 * 1024;
/** Widest image, for computers and for phones: about twice what a page shows. */
const MAX_WIDTH = { computer: 1160, phone: 600 };
/** Pages open at the same time. */
const AT_ONCE = 3;

const wp = (command) => execSync(`${WP} ${command}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).trim();
const quote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

const args = process.argv.slice(2);
const langs = ['es', 'en'].filter((lang) => !args.some((a) => a === 'es' || a === 'en') || args.includes(lang));
const only = args.filter((a) => a !== 'es' && a !== 'en');

/** HTTPS in front of the local site, answering for the fictional name. */
const startProxy = async (dir) => {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${HOST}`, '-keyout', `${dir}/key.pem`, '-out', `${dir}/cert.pem`], { stdio: 'ignore' });
  const target = new URL(LOCAL);
  const agent = new http.Agent({ keepAlive: false, maxSockets: 6 });
  const server = https.createServer({ key: fs.readFileSync(`${dir}/key.pem`), cert: fs.readFileSync(`${dir}/cert.pem`) }, (req, res) => {
    const headers = { ...req.headers, host: HOST, 'x-forwarded-proto': 'https' };
    delete headers['accept-encoding'];
    const up = http.request({ host: target.hostname, port: target.port || 80, path: req.url, method: req.method, headers, agent }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    up.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(up);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
};

/** The drawings the site uploads, as PNG. */
const drawMedia = async (browser, dir, lang) => {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const banner = lang === 'es' ? ['Visita el taller', 'Jornada de puertas abiertas · Reserva tu plaza'] : ['Visit the workshop', 'Open day · Save your place'];
  const files = { logo: art.logo(), banner: art.banner(...banner) };
  for (const name of art.names) files[name] = art.portrait(name);
  for (const [name, svg] of Object.entries(files)) {
    await page.setContent(`<body style="margin:0;width:max-content">${svg.replace('<svg ', '<svg style="display:block" ')}</body>`);
    await page.locator('svg').screenshot({ path: `${dir}/${name}.png`, omitBackground: true });
  }
  await page.close();
};

/** What a label says in the plugin in that language. */
const translator = async (lang) => {
  if (lang === 'en') return (text) => text;
  const { readCatalogue, LANG_DIR } = await import('./i18n/lib/catalog.mjs');
  const labels = new Map(readCatalogue(path.join(LANG_DIR, 'imagina-signatures-es_ES.po')).entries.map((entry) => [entry.msgid, entry.msgstr[0]]));
  return (text) => {
    if (!labels.get(text)) throw new Error(`"${text}" has no translation; is it still a label of the plugin?`);
    return labels.get(text);
  };
};

const save = (png, lang, name) => {
  const file = path.join(OUT, lang, `${name}.webp`);
  const width = name.endsWith('-phone') ? MAX_WIDTH.phone : MAX_WIDTH.computer;
  let quality = 72;
  do {
    execFileSync('convert', ['png:-', '-strip', '-resize', `${width}x>`, '-define', 'webp:method=6', '-quality', String(quality), file], { input: png });
    quality -= 10;
  } while (fs.statSync(file).size > MAX_BYTES && quality > 40);
  return fs.statSync(file).size;
};

const main = async () => {
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(LOCAL)) {
    throw new Error('IMGSIG_DOCS_URL must be a site on this machine, like http://localhost:8080');
  }
  const known = wp(`eval 'echo (int) get_option( "docs_shots_site" );'`).slice(-1) === '1';
  if (!known && process.env.IMGSIG_DOCS_RESET !== '1') {
    throw new Error('This deletes the users and signatures of that site. Set IMGSIG_DOCS_RESET=1 if it is a throwaway one.');
  }

  const started = Date.now();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'imgsig-docs-'));
  const stub = `${wp(`eval 'echo "\n", WPMU_PLUGIN_DIR;'`).split('\n').pop()}/imgsig-docs-stubs.php`;
  let server;
  let browser;
  let failed = 0;
  const restore = () => {
    fs.rmSync(stub, { force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
    wp(`eval ${quote(`update_option( 'home', '${LOCAL}' ); update_option( 'siteurl', '${LOCAL}' );`)}`);
  };
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      restore();
      process.exit(1);
    });
  }
  try {
    fs.mkdirSync(path.dirname(stub), { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'docs', 'site-stubs.php'), stub);
    wp(`eval ${quote(`update_option( 'docs_shots_site', 1, false ); update_option( 'docs_shots_backend', '${LOCAL}', false ); update_option( 'home', '${PUBLIC}' ); update_option( 'siteurl', '${PUBLIC}' );`)}`);

    server = await startProxy(tmp);
    // The browser only knows our own site, and no proxy of this machine gets in between.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/_proxy$/i.test(name)));
    const rules = `MAP ${HOST} 127.0.0.1:${server.address().port}, MAP * ~NOTFOUND`;
    for (const lang of langs) {
      // The language of the browser decides how it writes dates in a form.
      const locale = lang === 'es' ? 'es_ES' : 'en_US';
      browser = await chromium.launch({
        env: { ...env, LANGUAGE: locale, LANG: `${locale}.UTF-8` },
        args: [`--host-resolver-rules=${rules}`, '--force-color-profile=srgb', `--lang=${locale.replace('_', '-')}`],
      });
      fs.mkdirSync(path.join(OUT, lang), { recursive: true });
      await drawMedia(browser, tmp, lang);
      const out = wp(`eval-file ${quote(path.join(__dirname, 'docs', 'seed.php'))} ${lang} ${quote(tmp)}`);
      const site = JSON.parse(out.slice(out.lastIndexOf('\nDOCS') + 5));
      const translate = await translator(lang);
      const take = async (run, name) => {
        try {
          const size = save(await shots.list[name](run), lang, name);
          console.log(`${lang}/${name}.webp  ${Math.round(size / 1024)} KB`);
        } catch (error) {
          failed += 1;
          console.error(`${lang}/${name}: ${error.message.split('\n').slice(0, 4).join(' | ')}`);
          if (process.env.IMGSIG_DOCS_DEBUG) await run.dump(`${process.env.IMGSIG_DOCS_DEBUG}/${lang}-${name}.png`);
        }
      };
      const start = () => shots.start({ browser, site, lang, url: PUBLIC, translate });
      const queue = Object.keys(shots.list).filter((name) => !only.length || only.includes(name));
      const last = queue.filter((name) => shots.changesSite.includes(name));
      const first = queue.filter((name) => !last.includes(name));
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          const run = await start();
          while (first.length) await take(run, first.shift());
        }),
      );
      const run = await start();
      for (const name of last) await take(run, name);
      await browser.close();
      browser = undefined;
    }
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    restore();
  }
  // The pages carry the size of every image.
  execFileSync(process.execPath, [path.join(__dirname, 'docs', 'build.mjs')], { stdio: 'inherit' });
  console.log(`${failed ? `${failed} screenshots failed` : 'Done'} in ${Math.round((Date.now() - started) / 1000)} s`);
  process.exitCode = failed ? 1 : 0;
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
