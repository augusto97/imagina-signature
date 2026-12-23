/**
 * What each screenshot of the help shows. `scripts/docs-screenshots.cjs`
 * seeds the site and calls every entry of `list` once per language.
 *
 * Buttons are found by the text a person reads, taken from the plugin's own
 * translations: `t( 'Save as template' )` is "Guardar como plantilla" in
 * Spanish. When a label or a flow changes, only its line here changes. A
 * screenshot that fails keeps the previous image.
 */
'use strict';

const HOST = 'miralba.example';
const ADMIN = '/wp-admin/admin.php?page=imagina-signatures';
const DIALOG = '[role=dialog]:visible, [role=alertdialog]:visible';

/** One browser context per person and device. */
exports.start = async ({ browser, site, lang, url, translate }) => {
  const contexts = new Map();
  let last;

  const newPage = async (who, { phone, width, height }) => {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      locale: lang === 'es' ? 'es-ES' : 'en-US',
      timezoneId: 'Europe/Madrid',
      viewport: phone ? { width: 390, height: height || 760 } : { width: width || 1180, height: height || 760 },
      deviceScaleFactor: phone ? 2 : 1.5,
      isMobile: Boolean(phone),
      hasTouch: Boolean(phone),
      reducedMotion: 'reduce',
    });
    context.setDefaultTimeout(8000);
    const cookies = site.cookies[who] || [];
    await context.addCookies(cookies.map(([name, value, path]) => ({ name, value, path, domain: HOST, secure: true, httpOnly: true })));
    const page = await context.newPage();
    page.on('dialog', (dialog) => dialog.accept());
    return page;
  };

  const run = {
    site,
    lang,
    t: translate,
    /** Opens a page of the site as `who` and waits until it stops moving. */
    async open(who, path, options = {}) {
      const key = JSON.stringify([who, options]);
      if (!contexts.has(key)) contexts.set(key, await newPage(who, options));
      last = contexts.get(key);
      await last.goto(path.startsWith('http') ? path : url + path);
      await run.settle();
      return last;
    },
    async settle() {
      await last.waitForLoadState('networkidle');
      // A lazy image outside the window never finishes: a second is enough.
      await last.evaluate(() => {
        const ready = [document.fonts.ready, ...[...document.images].map((image) => image.decode().catch(() => null))];
        return Promise.race([Promise.all(ready), new Promise((resolve) => setTimeout(resolve, 1000))]);
      });
      await last.waitForTimeout(250);
    },
    /** Switches the Outlook add-in on or off, like the box in Settings. */
    enable: (on) =>
      last.evaluate(async (enabled) => {
        const config = window.IMGSIG_ADMIN_CONFIG;
        await fetch(`${config.apiBase}/admin/outlook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': config.restNonce }, body: JSON.stringify({ enabled }) });
      }, on),
    button: (label, scope = last) => scope.getByRole('button', { name: translate(label), exact: true }).first(),
    dialog: () => last.locator(DIALOG).last(),
    /** The open dialog, with square corners: nothing of the page shows behind them. */
    async shootDialog() {
      await last.addStyleTag({ content: '[role=dialog], [role=alertdialog] { border-radius: 0 !important; box-shadow: none !important; }' }).catch(() => null);
      // Whole pixels only: a dialog centred on half a pixel would show a line
      // of what's behind it.
      const box = await run.dialog().boundingBox();
      const x = Math.ceil(box.x);
      const y = Math.ceil(box.y);
      return last.screenshot({ clip: { x, y, width: Math.floor(box.x + box.width) - x, height: Math.floor(box.y + box.height) - y } });
    },
    /** The window without the plugin's side navigation. */
    async main({ top = 0, height } = {}) {
      const box = await last.locator('main').first().boundingBox().catch(() => null);
      const view = last.viewportSize();
      const x = box ? Math.max(0, box.x) : 0;
      return last.screenshot({ clip: { x, y: top, width: view.width - x, height: Math.min(height || view.height, view.height - top) } });
    },
    dump: async (file) => last && last.screenshot({ path: file }),
  };
  return run;
};

const editor = (site, who) => (who === 'lucia' ? `${ADMIN}-editor&id=${site.primary.lucia}` : `/signatures/editor/${site.primary[who]}/`);

/** Taken after the others: they leave a trace in the team list and in the activity log. */
exports.changesSite = ['outlook'];

exports.list = {
  // ------------------------------------------------------------ Employees.

  /** The finished signature, alone. */
  signature: async (r) => {
    const page = await r.open('visitor', r.site.links.carla, { width: 700, height: 900 });
    const card = page.frameLocator('iframe').first().locator('body > table, body > div').first();
    const target = (await page.locator('iframe').count()) ? card : page.locator('img[alt="Carla Ríos"]').first().locator('xpath=ancestor::table[last()]');
    return target.screenshot();
  },

  install: async (r) => {
    const page = await r.open('visitor', r.site.links.carla, { width: 860, height: 1010 });
    return page.screenshot();
  },

  'install-phone': async (r) => (await r.open('visitor', r.site.links.carla, { phone: true })).screenshot(),

  'profile-phone': async (r) => (await r.open('carla', '/signatures/?view=profile', { phone: true })).screenshot(),

  gallery: async (r) => {
    const page = await r.open('bruno', '/signatures/editor/0/', { width: 1100, height: 720 });
    await page.locator(DIALOG).first().waitFor();
    await page.waitForTimeout(600);
    return r.shootDialog();
  },

  editor: async (r) => {
    const page = await r.open('lucia', editor(r.site, 'lucia'), { width: 1440, height: 760 });
    await page.locator('.is-canvas-root').getByText('Lucía Ferrer').first().click();
    await page.waitForTimeout(400);
    return page.screenshot();
  },

  'editor-phone': async (r) => {
    const page = await r.open('andres', editor(r.site, 'andres'), { phone: true });
    await page.waitForTimeout(600);
    return page.screenshot();
  },

  // ------------------------------------------------------- Administrators.

  brand: async (r) => {
    await r.open('lucia', `${ADMIN}-settings&tab=branding`, { height: 860 });
    return r.main({ height: 690 });
  },

  'save-template': async (r) => {
    const page = await r.open('lucia', editor(r.site, 'lucia'), { width: 1440, height: 760 });
    await r.button('Save as template').click();
    await r.dialog().waitFor();
    await r.dialog().getByRole('radio', { name: r.t('New template') }).or(r.dialog().getByRole('button', { name: r.t('New template') })).or(r.dialog().getByRole('tab', { name: r.t('New template') })).first().click();
    await r.dialog().getByRole('textbox').first().fill(r.lang === 'es' ? 'Firma de Miralba' : 'Miralba signature');
    const mode = r.dialog().getByLabel(r.t('Employee mode'));
    await mode.selectOption({ label: r.t('Fields only') });
    await page.waitForTimeout(250);
    return r.shootDialog();
  },

  import: async (r) => {
    const page = await r.open('lucia', `${ADMIN}-groups`, { height: 980 });
    await page.getByText(r.t('Import profiles (CSV)')).first().click();
    const es = r.lang === 'es';
    const rows = [
      es ? 'Correo;Nombre completo;Cargo;Teléfono;Grupo' : 'Email,Full name,Job title,Phone,Group',
      ...[
        ['bruno.lara@miralba.example', 'Bruno Lara', es ? 'Montador' : 'Fitter', '+34 910 000 108', es ? 'Taller' : 'Workshop'],
        ['nadia.costa@miralba.example', 'Nadia Costa', es ? 'Aprendiz' : 'Apprentice', '+34 910 000 109', es ? 'Taller' : 'Workshop'],
      ].map((row) => row.join(es ? ';' : ',')),
    ];
    await page.locator('input[type=file]').first().setInputFiles({ name: es ? 'equipo.csv' : 'team.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) });
    await page.waitForTimeout(500);
    return r.main({ top: 125, height: 770 });
  },

  assign: async (r) => {
    const page = await r.open('lucia', `${ADMIN}-templates`);
    await page.getByRole('button', { name: new RegExp(`^${r.t('Apply')} `) }).first().click();
    await r.dialog().waitFor();
    await page.waitForTimeout(250);
    return r.shootDialog();
  },

  team: async (r) => {
    await r.open('lucia', `${ADMIN}-team`, { width: 1440, height: 860 });
    return r.main();
  },

  gmail: async (r) => {
    await r.open('lucia', `${ADMIN}-settings&tab=google`, { height: 900 });
    return r.main({ height: 680 });
  },

  'gmail-review': async (r) => {
    const page = await r.open('lucia', `${ADMIN}-team`, { height: 900 });
    await page.getByRole('checkbox').first().check();
    await page.getByRole('button', { name: new RegExp(`^${r.t('Push to Gmail')}`) }).first().click();
    await r.dialog().waitFor();
    await r.settle();
    await page.waitForTimeout(500);
    return r.shootDialog();
  },

  invitations: async (r) => {
    await r.open('lucia', `${ADMIN}-settings&tab=invitations`, { height: 800 });
    return r.main();
  },

  campaign: async (r) => {
    await r.open('lucia', `${ADMIN}-settings&tab=campaigns`, { height: 860 });
    return r.main();
  },

  address: async (r) => {
    const page = await r.open('lucia', `${ADMIN}-team&state=address_held`, { width: 1440, height: 900 });
    // From the notice at the top to the person it's about.
    const notice = await page.getByText(r.t('Why they need attention')).first().boundingBox();
    const person = await page.locator('main').getByText('ines@miralba.example').last().boundingBox();
    const top = Math.max(0, Math.round(notice.y) - 27);
    return r.main({ top, height: Math.round(person.y + 120) - top });
  },

  status: async (r) => {
    await r.open('lucia', `${ADMIN}-status`, { height: 720 });
    return r.main();
  },

  versions: async (r) => {
    const page = await r.open('lucia', `${ADMIN}-templates`);
    await page.getByRole('button', { name: new RegExp(`^${r.t('Version history')}`) }).first().click();
    await r.dialog().waitFor();
    await r.settle();
    await r.dialog().locator('label:has(input[type=radio])').nth(1).click();
    await r.settle();
    return r.shootDialog();
  },

  outlook: async (r) => {
    const page = await r.open('lucia', `${ADMIN}-settings&tab=microsoft365`, { height: 900 });
    await r.enable(true);
    await page.reload();
    await r.settle();
    const image = await r.main({ height: 790 });
    await r.enable(false);
    return image;
  },
};
