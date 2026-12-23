/**
 * End-to-end smoke suite for Imagina Signatures.
 *
 * Runs against a live WordPress with the plugin active. Uses the
 * `playwright` library directly (no test runner) so it works with the
 * globally installed browser:
 *
 *   IMGSIG_E2E_URL=http://localhost:8890 node tests/e2e/smoke.cjs
 *
 * Expected users (create them with wp-cli):
 *   admin / admin (administrator), maria / maria (subscriber).
 * The suite enables frontend access for subscribers through the REST
 * API as admin, so no manual setup beyond the users is needed.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');

const BASE = process.env.IMGSIG_E2E_URL || 'http://localhost:8890';
const OUT = process.env.IMGSIG_E2E_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'imgsig-e2e-'));
const API = `${BASE}/wp-json/imagina-signatures/v1`;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function login(browser, user, pass, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => {
    // WordPress core's user-profile.js throws when a subscriber leaves
    // the profile page it is redirected to after login — not ours.
    if (/user-profile(\.min)?\.js/.test(e.stack || '')) return;
    problems.push(`pageerror: ${e.message}`);
  });
  page.on('console', (m) => {
    // Failed-resource lines are covered by the response listener below
    // (which knows the URL); 403/404 are expected in isolation checks.
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) {
      problems.push(`console: ${m.text()}`);
    }
  });
  page.on('response', (r) => {
    if (r.url().includes('/imagina-signatures/v1/') && r.status() >= 500) {
      problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url()}`);
    }
  });
  await page.goto(`${BASE}/wp-login.php`);
  await page.fill('#user_login', user);
  await page.fill('#user_pass', pass);
  await Promise.all([page.waitForNavigation(), page.click('#wp-submit')]);
  return { context, page, problems };
}

/** REST call from inside the page so cookies + nonce apply. */
async function rest(page, method, route, body) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const cfg = window.IMGSIG_EDITOR_CONFIG || window.IMGSIG_ADMIN_CONFIG;
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': cfg.restNonce },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      let json = null;
      try { json = await res.json(); } catch { /* empty */ }
      return { status: res.status, json };
    },
    { method, url: `${API}${route}`, body },
  );
}

async function openEditor(page, url) {
  await page.goto(url);
  await page.waitForSelector('#imagina-editor-root header', { timeout: 20000 });
}

async function addBlock(page, label) {
  await page.locator('aside button', { hasText: new RegExp(`^${label}$`) }).first().click();
}

async function waitSaved(page) {
  await page.waitForFunction(() => /Saved/.test(document.querySelector('header')?.innerText || ''), null, { timeout: 15000 });
}

const blockIds = (page) =>
  page.$$eval('.is-canvas-root [data-imgsig-block-id]', (all) => all.map((el) => el.dataset.imgsigBlockId));

/** The id in the public editor's address: `/signatures/editor/27/`. */
const publicId = (page) => Number((/\/editor\/(\d+)\//.exec(page.url()) || [])[1] || 0);

/** Presses Tab (or Shift+Tab) until the element with the focus matches. */
async function tabTo(page, selector, key = 'Tab') {
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press(key);
    if (await page.evaluate((s) => document.activeElement.matches(s), selector)) return true;
  }
  return false;
}

(async () => {
  const browser = await chromium.launch();

  // ---------- Admin: editor create, persist, reload ----------
  const admin = await login(browser, 'admin', 'admin');
  const { page } = admin;
  await openEditor(page, `${BASE}/wp-admin/admin.php?page=imagina-signatures-editor`);
  // A new, empty signature opens the guided "Create your signature".
  const onboarding = page.locator('[role="dialog"]', { hasText: 'Create your signature' });
  await onboarding.waitFor({ timeout: 10000 }).catch(() => {});
  check('new signature opens the guided onboarding', await onboarding.isVisible().catch(() => false));
  await onboarding.locator('button', { hasText: 'Start blank' }).click();
  await addBlock(page, 'Text');
  await page.locator('.is-canvas-root [data-imgsig-block-id]').first().click();
  const editor = page.locator('.ProseMirror').first();
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Hola mundo E2E');
  await page.waitForTimeout(2500);
  await waitSaved(page).catch(() => {});
  const id = Number(new URL(page.url()).searchParams.get('id') || 0);
  check('autosave creates the signature and stamps ?id=', id > 0, `id=${id}`);
  await page.reload();
  await page.waitForSelector('#imagina-editor-root header');
  await page.waitForTimeout(800);
  const canvasText = await page.locator('.is-canvas-root').innerText();
  check('text persists after reload', canvasText.includes('Hola mundo E2E'));

  // ---------- Variables survive the PHP round trip ----------
  const got = await rest(page, 'GET', `/signatures/${id}`);
  const vars = got.json && got.json.json_content ? got.json.json_content.variables : null;
  check('empty variables come back as a JSON object', vars !== null && !Array.isArray(vars), JSON.stringify(vars));
  const schema = got.json.json_content;
  schema.variables = { company: 'ACME' };
  const patched = await rest(page, 'PATCH', `/signatures/${id}`, { json_content: schema });
  check('variables persist through PATCH', patched.json && patched.json.json_content.variables.company === 'ACME');

  // ---------- Server-side sanitisation ----------
  const xss = JSON.parse(JSON.stringify(patched.json.json_content));
  xss.blocks[0].content = '<section><img src=x onerror=alert(1)></section><a href="javascript:alert(1)">x</a>';
  const sanitized = await rest(page, 'PATCH', `/signatures/${id}`, { json_content: xss });
  const stored = JSON.stringify(sanitized.json && sanitized.json.json_content);
  check('server strips onerror and javascript: URLs', !/onerror|javascript:/i.test(stored), `status=${sanitized.status}`);

  // ---------- Template apply: confirm + undo ----------
  await page.reload();
  await page.waitForSelector('#imagina-editor-root header');
  await page.click('button[title="Pick a template"]');
  await page.locator('[role="dialog"] button', { hasText: 'Corporate Classic' }).first().click();
  const confirmVisible = await page.locator('text=Replace your current signature?').isVisible().catch(() => false);
  check('template apply asks for confirmation on a non-empty canvas', confirmVisible);
  await page.locator('button', { hasText: 'Apply template' }).click();
  await page.waitForTimeout(600);
  const afterApply = await page.locator('.is-canvas-root').innerText();
  check('template applied', !afterApply.includes('Hola mundo E2E') && afterApply.length > 20);
  await page.locator('.is-canvas-root').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  const afterUndo = await page.locator('.is-canvas-root').innerText();
  check('Ctrl+Z restores the signature replaced by the template', afterUndo.includes('Hola mundo') || afterUndo.includes('x'));
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(2500);

  // ---------- Onboarding with a template + server-held HTML ----------
  const templates = await rest(page, 'GET', '/templates?per_page=100');
  const templateCount = Array.isArray(templates.json) ? templates.json.length : (templates.json && templates.json.items || []).length;
  check('the template library is seeded (40+)', templateCount >= 40, `count=${templateCount}`);
  const onb = await admin.context.newPage();
  await openEditor(onb, `${BASE}/wp-admin/admin.php?page=imagina-signatures-editor`);
  const onbDialog = onb.locator('[role="dialog"]', { hasText: 'Create your signature' });
  await onbDialog.waitFor({ timeout: 10000 });
  await onbDialog.locator('button', { hasText: 'Corporate Classic' }).first().click();
  await onbDialog.locator('button', { hasText: 'Create signature' }).waitFor({ timeout: 10000 });
  check('picking a template asks for your details', await onbDialog.locator('text=Your details').first().isVisible());
  await onbDialog.locator('button', { hasText: 'Create signature' }).click();
  await onb.waitForTimeout(500);
  const onbCanvas = await onb.locator('.is-canvas-root').innerText();
  check('onboarding fills the canvas from the template', onbCanvas.trim().length > 20);
  await onb.waitForFunction(() => /[?&]id=\d+/.test(location.search), null, { timeout: 15000 }).catch(() => {});
  await onb.waitForTimeout(2500);
  const onbId = Number(new URL(onb.url()).searchParams.get('id') || 0);
  const held = await rest(page, 'GET', `/signatures/${onbId}`);
  const heldSig = held.json || {};
  check(
    'the server holds the HTML of the saved signature',
    onbId > 0 && !!heldSig.compiled_at && heldSig.html_stale === false && typeof heldSig.html_text === 'string' && heldSig.html_text.length > 0,
    `id=${onbId} compiled_at=${heldSig.compiled_at} stale=${heldSig.html_stale}`,
  );
  await onb.close();

  // ---------- Export modal: no data: URIs, fragment copy ----------
  await page.click('header button:has-text("Export")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'export-modal.png') });
  const modalText = await page.locator('[role="dialog"]').innerText().catch(() => '');
  check('export modal opens without errors', modalText.length > 0 && !/data: URI|embedded images/i.test(modalText));
  await page.keyboard.press('Escape');

  // ---------- QR block uploads a hosted PNG ----------
  const uploads = [];
  page.on('response', (r) => { if (/\/upload\/(direct|finalize)/.test(r.url())) uploads.push(r.status()); });
  await addBlock(page, 'QR Code');
  await page.waitForTimeout(3500);
  const qrSaved = await rest(page, 'GET', `/signatures/${id}`);
  const findQr = (blocks) => {
    for (const b of blocks || []) {
      if (b.type === 'qr_code') return b;
      const nested = findQr([...(b.children || []), ...(b.right_children || [])]);
      if (nested) return nested;
    }
    return null;
  };
  await page.waitForTimeout(2500);
  const qrAfter = await rest(page, 'GET', `/signatures/${id}`);
  const qr = findQr(qrAfter.json && qrAfter.json.json_content && qrAfter.json.json_content.blocks);
  check('QR block uploads its PNG and stores an https/http URL', !!(qr && /^https?:\/\//.test(qr.image_url || '')), `uploads=${uploads.join(',')} url=${qr && qr.image_url}`);
  void qrSaved;
  await page.screenshot({ path: path.join(OUT, 'editor-with-template.png') });

  // ---------- Enable frontend access for subscribers ----------
  await page.goto(`${BASE}/wp-admin/admin.php?page=imagina-signatures-settings`);
  await page.waitForTimeout(500);
  const fa = await page.evaluate(async (api) => {
    const cfg = window.IMGSIG_ADMIN_CONFIG;
    const res = await fetch(`${api}/admin/frontend-access`, {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': cfg.restNonce },
      body: JSON.stringify({ enabled: true, slug: 'signatures', roles: ['subscriber'] }),
    });
    return res.status;
  }, API);
  check('admin enables frontend access', fa === 200, `status=${fa}`);

  // ---------- Subscriber: public route + isolation ----------
  const sub = await login(browser, 'maria', 'maria');
  const sp = sub.page;
  const listResp = await sp.goto(`${BASE}/signatures/`);
  await sp.waitForTimeout(1500);
  check('subscriber can open /signatures/', listResp.status() === 200);
  const nav = await sp.locator('aside nav').innerText().catch(() => '');
  // English or Spanish (the subscriber may use either locale).
  check(
    'public sidebar shows the user pages only (no templates / settings / groups)',
    /My Signatures|Mis firmas/.test(nav) && !/Templates|Settings|Groups|Plantillas|Ajustes|Grupos/.test(nav),
    JSON.stringify(nav),
  );
  await sp.screenshot({ path: path.join(OUT, 'subscriber-list.png') });
  const foreign = await rest(sp, 'GET', `/signatures/${id}`);
  check("subscriber cannot read the admin's signature", foreign.status === 403 || foreign.status === 404, `status=${foreign.status}`);
  await openEditor(sp, `${BASE}/signatures/editor/`);
  check('subscriber editor loads on the public route', true);
  // Addresses from before 1.5.0, and signatures that aren't there (any more).
  const old = await sp.request.get(`${BASE}/signatures/editor/?id=99999999`, { maxRedirects: 0 });
  const gone = await sp.request.get(`${BASE}/signatures/editor/99999999/`);
  check(
    'old editor addresses redirect, and a missing signature is a 404',
    old.status() === 302 && old.headers().location.endsWith('/signatures/editor/99999999/') && gone.status() === 404,
    `old=${old.status()} gone=${gone.status()}`,
  );
  // Cloudflare Rocket Loader re-creates scripts without their CSP nonce;
  // every plugin script must carry its opt-out (data-cfasync="false").
  const optOut = () =>
    [...document.scripts]
      .filter((el) => /imagina-signatures/.test(el.src) || /IMGSIG_(ADMIN|EDITOR)_CONFIG/.test(el.textContent || ''))
      .map((el) => el.getAttribute('data-cfasync'));
  const publicTags = await sp.evaluate(optOut);
  const adminTags = await page.evaluate(optOut);
  check(
    'plugin scripts opt out of Cloudflare Rocket Loader (public route and wp-admin)',
    publicTags.length >= 2 && adminTags.length >= 2 && [...publicTags, ...adminTags].every((v) => v === 'false'),
    JSON.stringify({ publicTags, adminTags }),
  );
  const subTemplates = await rest(sp, 'GET', '/templates?per_page=100');
  check('subscriber sees the template library', Array.isArray(subTemplates.json) && subTemplates.json.length >= 40, `count=${Array.isArray(subTemplates.json) ? subTemplates.json.length : subTemplates.status}`);
  await sp.screenshot({ path: path.join(OUT, 'subscriber-editor.png') });

  // ---------- An employee with a phone (by touch, any language) ----------
  {
    const phone = await login(browser, 'maria', 'maria', {
      viewport: { width: 360, height: 740 },
      hasTouch: true,
      isMobile: true,
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const pp = phone.page;
    const bar = pp.locator('.is-bar-item');
    await openEditor(pp, `${BASE}/signatures/editor/`);
    await pp.locator('[role="dialog"] button', { hasText: /Corporate Classic|Corporativa clásica/ }).first().tap();
    await pp.locator('[role="dialog"] .is-modal-actions .is-btn-primary').tap();
    await pp.locator('.is-canvas-root [data-imgsig-block-id]').first().waitFor();
    const [first, second, ...others] = await blockIds(pp);
    await pp.locator(`[data-imgsig-block-id="${second}"]`).tap();
    await bar.nth(0).tap(); // Edit
    await pp.locator('.is-sheet .ProseMirror').tap();
    await pp.keyboard.press('Control+A');
    await pp.keyboard.type('Written on a phone');
    await pp.locator('.is-sheet-head button').tap();
    check('phone: a block is edited in a sheet', (await pp.locator('.is-canvas-root').innerText()).includes('Written on a phone'));
    await bar.nth(1).tap(); // Move up
    const moved = await blockIds(pp);
    await bar.nth(4).tap(); // Delete
    const removed = await blockIds(pp);
    await pp.locator('header button:has(svg.lucide-undo2), header button:has(svg.lucide-undo-2)').tap();
    const undone = await blockIds(pp);
    check(
      'phone: a block is moved, deleted and brought back with buttons',
      moved[0] === second && moved[1] === first && removed.length === others.length + 1 && !removed.includes(second) && undone.join() === moved.join(),
      `${moved.length} → ${removed.length} → ${undone.length}`,
    );
    await pp.screenshot({ path: path.join(OUT, 'phone-editor.png') });
    await pp.locator('header button:has(svg.lucide-share2), header button:has(svg.lucide-share-2)').tap();
    await pp.locator('[role="dialog"] button', { hasText: /Copy visual|Copiar visual|Copiar firma/ }).first().tap();
    await pp.waitForTimeout(600);
    const pasted = await pp.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      return (await item.getType('text/html')).text();
    }).catch((e) => String(e));
    check('phone: the signature is copied, formatted', pasted.includes('Written on a phone') && /<table/.test(pasted), pasted.slice(0, 80));
    await pp.screenshot({ path: path.join(OUT, 'phone-export.png') });
    const wide = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('phone: nothing scrolls sideways', wide <= 0, `overflow=${wide}`);
    await pp.waitForFunction(() => /\/editor\/\d+\//.test(window.location.pathname), null, { timeout: 15000 }).catch(() => {});
    const phoneId = publicId(pp);
    await pp.waitForTimeout(2500);
    await pp.reload();
    await pp.locator('.is-canvas-root [data-imgsig-block-id]').first().waitFor({ timeout: 15000 }).catch(() => {});
    check('phone: reloading brings the same signature back', phoneId > 0 && (await blockIds(pp)).length === undone.length, `id=${phoneId}`);
    if (phoneId) await rest(pp, 'DELETE', `/signatures/${phoneId}?force=true`);
    sub.problems.push(...phone.problems);
    await phone.context.close();
  }

  // ---------- The same with the keyboard only ----------
  {
    await openEditor(sp, `${BASE}/signatures/editor/`);
    await sp.locator('[role="dialog"] button').first().waitFor();
    await sp.waitForFunction(() => document.activeElement.closest('[role="dialog"]') !== null);
    await tabTo(sp, 'button:has(svg.lucide-plus)');
    await sp.keyboard.press('Enter'); // Start blank
    await sp.locator('[role="dialog"]').waitFor({ state: 'detached' });
    const card = (type) => `.is-block-card:has(svg.lucide-${type})`;
    await tabTo(sp, card('type'), 'Shift+Tab');
    await sp.keyboard.press('Enter');
    await tabTo(sp, card('heading'));
    await sp.keyboard.press('Space');
    const said = () => sp.locator('[data-imgsig-announcer]').textContent();
    const added = await blockIds(sp);
    check('keyboard: Enter and Space add one block each, and it is announced', added.length === 2 && /2/.test(await said()), await said());
    await tabTo(sp, '[role="treeitem"]');
    await sp.keyboard.press('Home');
    await sp.keyboard.press('Alt+ArrowDown');
    check('keyboard: Alt + arrow moves the block', (await blockIds(sp)).join() === [...added].reverse().join(), await said());
    await sp.keyboard.press('Enter');
    await sp.waitForFunction(() => document.activeElement.matches('aside[data-imgsig-properties]'), null, { timeout: 5000 }).catch(() => {});
    const inText = await tabTo(sp, '.ProseMirror');
    await sp.keyboard.press('Control+A');
    await sp.keyboard.type('Written with the keyboard');
    await sp.keyboard.press('Escape');
    const backOnBlock = await sp.evaluate((block) => document.activeElement.dataset.imgsigBlockId === block, added[0]);
    check(
      'keyboard: Enter goes to the settings, Escape back to the block',
      inText && backOnBlock && (await sp.locator('.is-canvas-root').innerText()).includes('Written with the keyboard'),
    );
    await sp.screenshot({ path: path.join(OUT, 'keyboard-editor.png') });
    await tabTo(sp, 'header button:has(svg.lucide-eye)', 'Shift+Tab');
    await sp.keyboard.press('Enter');
    await sp.locator('[role="dialog"] iframe').waitFor();
    const inside = await sp.evaluate(() => document.activeElement.closest('[role="dialog"]') !== null);
    await sp.keyboard.press('Escape');
    await sp.locator('[role="dialog"]').waitFor({ state: 'detached' });
    const returned = await sp.evaluate(() => document.activeElement.matches('header button'));
    check('keyboard: a dialog takes the focus and gives it back', inside && returned, `in=${inside} back=${returned}`);
    await sp.waitForFunction(() => /\/editor\/\d+\//.test(window.location.pathname), null, { timeout: 15000 }).catch(() => {});
    if (publicId(sp)) await rest(sp, 'DELETE', `/signatures/${publicId(sp)}?force=true`);
  }

  // ---------- Fase 2: profile, groups, install link, Outlook, Gmail ----------
  // Unique values: the suite can re-run against the same database.
  const runTag = Date.now().toString(36);
  const profile = await rest(page, 'PATCH', '/me/profile', { values: { job_title: `CTO E2E ${runTag}` } });
  check('admin saves their own profile', profile.status === 200, `status=${profile.status}`);
  const group = await rest(page, 'POST', '/admin/groups', { name: `Ventas E2E ${runTag}`, color: '#0d9488' });
  const groupId = group.json && (group.json.id || group.json.term_id);
  check('admin creates a group', (group.status === 200 || group.status === 201) && !!groupId, `status=${group.status}`);
  const groups = await rest(page, 'GET', '/admin/groups');
  check('the group is listed', JSON.stringify(groups.json || '').includes(`Ventas E2E ${runTag}`));

  const link = await rest(page, 'GET', '/me/install-link');
  const installUrl = link.json && link.json.url;
  check('install link is issued', link.status === 200 && /\/install\/[0-9a-f]{64}|imgsig_install=[0-9a-f]{64}/.test(installUrl || ''), `url=${installUrl}`);
  const anon = await browser.newContext();
  const ip = await anon.newPage();
  const installResp = await ip.goto(installUrl);
  const installHtml = await ip.content();
  check(
    'install page opens without login and shows the signature',
    installResp.status() === 200 && /srcdoc=/.test(installHtml) && !/being prepared/i.test(installHtml),
    `status=${installResp.status()}`,
  );
  const badToken = await ip.goto(installUrl.replace(/[0-9a-f]{64}/, '0'.repeat(64)));
  check('an unknown install token is a 404', badToken.status() === 404, `status=${badToken.status()}`);
  await anon.close();

  const outlook = await rest(page, 'PATCH', '/admin/outlook', { enabled: true });
  const manifestUrl = outlook.json && outlook.json.manifest_url;
  const manifest = manifestUrl ? await page.request.get(manifestUrl) : null;
  check(
    'Outlook add-in manifest is served when enabled',
    !!manifest && manifest.status() === 200 && /<OfficeApp/.test(await manifest.text()),
    `status=${outlook.status} manifest=${manifest && manifest.status()}`,
  );
  const gmail = await rest(page, 'GET', '/admin/deploy/gmail/settings');
  check('Gmail settings answer (not configured yet)', gmail.status === 200, `status=${gmail.status}`);

  const subGroups = await rest(sp, 'GET', '/admin/groups');
  const subUsers = await rest(sp, 'GET', '/admin/users');
  check('subscriber cannot read team data', subGroups.status === 403 && subUsers.status === 403, `groups=${subGroups.status} users=${subUsers.status}`);
  const subProfile = await rest(sp, 'GET', '/me/profile');
  check('subscriber reads their own profile', subProfile.status === 200, `status=${subProfile.status}`);

  // ---------- 1.4.0: the server draws every signature itself ----------
  const adminId = await page.evaluate(() => (window.IMGSIG_ADMIN_CONFIG || window.IMGSIG_EDITOR_CONFIG).userId);
  const design = (text) => ({
    schema_version: '1.1',
    meta: {},
    canvas: { width: 600, background_color: '#ffffff', font_family: 'Arial', font_size: 14, text_color: '#111111', link_color: '#1d4ed8' },
    variables: {},
    blocks: [
      { id: 'who', type: 'text', content: `<p>${text}</p>`, style: { font_family: 'Arial', font_size: 14, font_weight: 400, color: '#111111', text_align: 'left' } },
      { id: 'qr', type: 'qr_code', data: 'https://acme.example/{{job_title}}', size: 96 },
    ],
  });
  const drawn = await rest(page, 'POST', '/signatures', {
    name: `Drawn E2E ${runTag}`,
    status: 'ready',
    json_content: design('{{job_title}}'),
    html: '<p>FORGED</p>',
  });
  const drawnId = drawn.json && drawn.json.id;
  const qrOf = (html) => (String(html).match(/<img src="([^"]+)"/) || [])[1];
  const drawnHtml = String((drawn.json || {}).html_cache || '');
  check('the server draws the signature and ignores HTML it is sent', drawn.status === 201 && drawnHtml.includes(`CTO E2E ${runTag}`) && !drawnHtml.includes('FORGED'), `status=${drawn.status}`);
  const qrImage = qrOf(drawnHtml) ? await page.request.get(qrOf(drawnHtml)) : null;
  check('its QR code is a hosted image', !!qrImage && qrImage.status() === 200 && /image\/png/.test(qrImage.headers()['content-type'] || ''), qrOf(drawnHtml));

  await rest(page, 'POST', `/signatures/${drawnId}/primary`);
  await rest(page, 'PATCH', '/me/profile', { values: { job_title: `CEO E2E ${runTag}` } });
  const visitor = await browser.newContext();
  const vp = await visitor.newPage();
  await vp.goto(installUrl);
  check('a profile change reaches the installation page by itself', (await vp.content()).includes(`CEO E2E ${runTag}`));
  await visitor.close();
  const redrawn = (await rest(page, 'GET', `/signatures/${drawnId}`)).json;
  check(
    'and the QR code is made again without touching the design',
    qrOf(redrawn.html_cache) !== qrOf(drawnHtml) && redrawn.revision === drawn.json.revision && redrawn.html_stale === false,
    `revision=${redrawn.revision}`,
  );

  // ---------- 1.4.0: nobody loses work ----------
  const second = await rest(page, 'PATCH', `/signatures/${drawnId}`, { json_content: design('second'), expected_revision: drawn.json.revision });
  const late = await rest(page, 'PATCH', `/signatures/${drawnId}`, { json_content: design('late'), expected_revision: drawn.json.revision });
  check('two windows on the same signature: the late save is a conflict', second.status === 200 && late.status === 409, `second=${second.status} late=${late.status}`);
  const versions = await rest(page, 'GET', `/signatures/${drawnId}/revisions`);
  const version = ((versions.json && (versions.json.items || versions.json)) || [])[0];
  const restoredVersion = version ? await rest(page, 'POST', `/signatures/${drawnId}/revisions/${version.id}/restore`) : { status: 0 };
  check('an earlier version can be restored', restoredVersion.status === 200 && JSON.stringify(restoredVersion.json).includes('{{job_title}}'), `status=${restoredVersion.status}`);
  const trashed = await rest(page, 'DELETE', `/signatures/${drawnId}`);
  const hidden = await rest(page, 'GET', `/signatures/${drawnId}`);
  const back = await rest(page, 'POST', `/signatures/${drawnId}/restore`);
  check('a deleted signature waits in the trash and comes back', trashed.status === 200 && hidden.status === 404 && back.status === 200, `${trashed.status} ${hidden.status} ${back.status}`);

  // ---------- Team console, review before sending, activity ----------
  const team = await rest(page, 'GET', '/admin/team?per_page=100');
  const adminRow = ((team.json && team.json.items) || []).find((r) => r.id === adminId);
  check('team console lists people and their channels', team.status === 200 && !!adminRow && !!adminRow.primary && !!team.json.summary, `status=${team.status}`);
  const subTeam = await rest(sp, 'GET', '/admin/team');
  check('subscriber cannot read the team console', subTeam.status === 403, `status=${subTeam.status}`);
  await page.goto(`${BASE}/wp-admin/admin.php?page=imagina-signatures-team`);
  await page.locator('table').first().waitFor({ timeout: 20000 });
  await page.screenshot({ path: path.join(OUT, 'team.png') });
  // Acting on every result: the server resolves the filter, once.
  const everyone = await rest(page, 'POST', '/admin/team/selection', { state: 'all' });
  const reviewed = await rest(page, 'POST', '/admin/readiness', { selection: (everyone.json || {}).selection, channel: 'install' });
  check(
    'every filtered result can be selected at once',
    everyone.status === 200 && everyone.json.total === team.json.total && reviewed.status === 200,
    `status=${everyone.status} total=${everyone.json && everyone.json.total}`,
  );
  const subSelection = await rest(sp, 'POST', '/admin/team/selection', { state: 'all' });
  const borrowed = await rest(sp, 'POST', '/admin/readiness', { selection: (everyone.json || {}).selection, channel: 'install' });
  check('subscriber cannot select the team', subSelection.status === 403 && borrowed.status === 403, `status=${subSelection.status}`);
  await page.locator('[data-select-page]').first().click();
  if (team.json.total > 50) {
    // More people than one page: the whole filter is one click away.
    await page.locator('[data-select-everyone]').click();
    const chosen = await page.locator('[data-selected]').getAttribute('data-selected');
    check('"Select all results" reaches the people of every page', chosen === String(team.json.total), `selected=${chosen}`);
  } else {
    const chosen = await page.locator('[data-selected]').getAttribute('data-selected');
    check('the whole page is selected with one box', chosen === String(team.json.total), `selected=${chosen}`);
  }

  // ---------- The admin app on a phone ----------
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${BASE}/wp-admin/admin.php?page=imagina-signatures-team`);
  const menuButton = page.locator('#imagina-admin-root header button[aria-expanded]').first();
  await menuButton.waitFor({ timeout: 20000 });
  await page.locator('[data-select-page]').first().waitFor({ timeout: 20000 });
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('the team page fits a 360 px phone', sideways <= 0, `overflow=${sideways}`);
  await menuButton.click();
  const drawer = page.locator('[role="dialog"]');
  const links = await drawer.locator('nav a').count();
  const help = await drawer.locator('a[href*="/docs/"][target="_blank"]').count();
  await page.screenshot({ path: path.join(OUT, 'phone-menu.png') });
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  const focusBack = await menuButton.evaluate((el) => el === document.activeElement);
  check('the phone menu opens, has the pages and Help, and gives the focus back', links >= 5 && help === 1 && focusBack, `links=${links} help=${help} focus=${focusBack}`);
  await page.setViewportSize({ width: 1440, height: 900 });

  check('nothing has to be recompiled by hand any more', (await page.getByRole('button', { name: /Recompile|Recompilar/ }).count()) === 0);
  const readiness = await rest(page, 'POST', '/admin/readiness', { user_ids: [adminId], channel: 'install' });
  check('the review before sending answers', readiness.status === 200, `status=${readiness.status}`);
  const activity = await rest(page, 'GET', '/admin/activity');
  const subActivity = await rest(sp, 'GET', '/admin/activity');
  check('activity is recorded and only for managers', activity.status === 200 && JSON.stringify(activity.json).length > 50 && subActivity.status === 403, `admin=${activity.status} sub=${subActivity.status}`);
  const status = await rest(page, 'GET', '/admin/status');
  check('system status answers', status.status === 200, `status=${status.status}`);

  const mariaSig = await rest(sp, 'POST', '/signatures', {
    name: 'María E2E',
    json_content: { schema_version: '1.1', meta: {}, canvas: { width: 600 }, blocks: [], variables: {} },
  });
  const mariaId = mariaSig.json && mariaSig.json.id;
  const behalfRead = await rest(page, 'GET', `/signatures/${mariaId}`);
  const behalfSave = await rest(page, 'PATCH', `/signatures/${mariaId}`, { name: 'María E2E (admin)' });
  check(
    "a team manager reads and saves someone else's signature",
    behalfRead.status === 200 && behalfRead.json.on_behalf === true && behalfSave.status === 200 && behalfSave.json.user_id !== adminId,
    `read=${behalfRead.status} save=${behalfSave.status}`,
  );
  const behalfDelete = await rest(page, 'DELETE', `/signatures/${mariaId}`);
  check("deleting someone else's signature stays forbidden", behalfDelete.status === 403, `status=${behalfDelete.status}`);
  await openEditor(page, `${BASE}/wp-admin/admin.php?page=imagina-signatures-editor&id=${mariaId}`);
  const behalfBanner = await page.locator('[role="status"]', { hasText: /Editing|Editando/ }).first().isVisible().catch(() => false);
  check('the editor says whose signature it is', behalfBanner);

  // ---------- 1.3.2: company designs and deploy addresses can't be bypassed ----------
  const mariaUserId = behalfRead.json && behalfRead.json.user_id;
  const library = await rest(page, 'GET', '/templates?per_page=100');
  const baseTemplate = await rest(page, 'GET', `/templates/${(library.json || [])[0].id}`);
  const lockedTemplate = await rest(page, 'POST', '/templates', {
    name: `Locked E2E ${runTag}`,
    slug: `locked-e2e-${runTag}`,
    category: 'general',
    json_content: { ...baseTemplate.json.json_content, settings: { employee_mode: 'fields_only' } },
  });
  const lockedId = lockedTemplate.json && lockedTemplate.json.id;
  const assigned = await rest(page, 'POST', `/admin/templates/${lockedId}/assign`, {
    user_ids: [mariaUserId],
    mode: 'linked',
    make_primary: true,
  });
  const mariaList = await rest(sp, 'GET', '/signatures?per_page=100');
  const managed = (Array.isArray(mariaList.json) ? mariaList.json : []).find((r) => r.template_id === lockedId);
  check('an assigned company design is marked as managed', !!managed && managed.company_managed === true && managed.is_primary === true, `assign=${assigned.status}`);
  if (managed) {
    const own = await rest(sp, 'GET', `/signatures/${managed.id}`);
    await rest(sp, 'PATCH', `/signatures/${managed.id}`, {
      json_content: own.json.json_content,
      html: '<table><tr><td>FORGED</td></tr></table>',
    });
    const stored = await rest(page, 'GET', `/signatures/${managed.id}`);
    check("HTML sent by the employee isn't stored for a company design", !String(stored.json.html_cache || '').includes('FORGED'));
    const removal = await rest(sp, 'DELETE', `/signatures/${managed.id}`);
    const swap = await rest(sp, 'POST', `/signatures/${mariaId}/primary`);
    check('the employee cannot delete or replace it', removal.status === 400 && swap.status === 400, `delete=${removal.status} primary=${swap.status}`);
  }

  const wpRest = (p, method, route, body) =>
    p.evaluate(
      async ([m, r, b]) => {
        const c = window.IMGSIG_ADMIN_CONFIG || window.IMGSIG_EDITOR_CONFIG;
        const res = await fetch(c.apiBase.replace('/imagina-signatures/v1', '') + r, {
          method: m,
          headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': c.restNonce },
          body: b ? JSON.stringify(b) : undefined,
        });
        return { status: res.status, json: await res.json().catch(() => null) };
      },
      [method, route, body],
    );
  const originalEmail = (await wpRest(sp, 'GET', '/wp/v2/users/me?context=edit')).json.email;
  await wpRest(sp, 'POST', '/wp/v2/users/me', { email: `ceo-${runTag}@example.com` });
  const heldRow = async () => ((await rest(page, 'GET', '/admin/team?state=address_held&per_page=100')).json.items || []).find((r) => r.id === mariaUserId);
  check('an address the user changed is held for approval', !!(await heldRow()));
  const approval = await rest(page, 'POST', '/admin/team/approve-address', { user_ids: [mariaUserId] });
  check('a team manager approves it', approval.status === 200 && approval.json.approved === 1 && !(await heldRow()), `status=${approval.status}`);
  await wpRest(page, 'POST', `/wp/v2/users/${mariaUserId}`, { email: originalEmail });
  check('a change made by an administrator is not held', !(await heldRow()));
  await rest(page, 'DELETE', `/templates/${lockedId}?force=true`);

  // Leave the site as it was.
  await rest(page, 'DELETE', `/signatures/${drawnId}`);

  // ---------- Console / server problems ----------
  const problems = [...admin.problems, ...sub.problems];
  check('no page errors, console errors or 5xx responses', problems.length === 0, problems.slice(0, 5).join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots: ${OUT}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('E2E crashed:', e);
  process.exit(2);
});
