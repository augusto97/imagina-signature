# Changelog

All notable changes to Imagina Signatures are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.5.0] — 2026-12-23

### Added
- **The editor on a phone and a tablet.** Below 1024 px the canvas takes the whole width; blocks, layers and settings open as sheets from a bar at the bottom. Everything drag and drop does has a button too.
- **The editor by keyboard and with a screen reader.** The canvas has one Tab stop: arrows move between blocks, Alt + Up / Down moves a block, Enter opens its settings and Delete removes it. What happens is announced by name. The automatic checks (axe) find no problem, on desktop or phone.
- **Help, in English and Spanish.** 21 guides per language with screenshots, inside the plugin (`docs/`): set up a team, design, assign, Gmail, Outlook, other email programs, and what to do when something fails. A "Help" link in the menu opens them. They are generated from `scripts/docs/` and checked in CI against the names in the interface.
- **The template of a group reaches its members.** It could be chosen but was never applied. Now whoever joins the group gets a signature linked to it, and so do the current members when it is changed (there is a checkbox). Nobody loses the signature they made: it stays as their main one.
- **Act on every filtered result in Team**, not only on the page shown: assign a template, invite, send to Gmail or approve addresses for thousands of people, with progress, stop, continue and a retry for only those who failed.
- **A review before sending in Settings** (Gmail and invitations), like the one Team already had: who is ready, who isn't and why.
- **A setting to erase everything when the plugin is deleted** (Settings → Storage). Off by default.

### Changed
- **The editor starts sooner.** It downloads 212 KB instead of 379 before you can work; dialogs, the text editor and the image cropper arrive when they are needed. If the plugin was updated while it was open, it offers to save and reload.
- **The admin works on a phone.** A menu drawer, tables as cards and no sideways scrolling from 360 px wide.
- **Team shows one status per person**, with the reason and what to do about it. The details per channel are one click away.
- **Accessibility of the admin.** Everything works by keyboard with a visible focus, and the automatic checks (axe) went from 81 problems to none, dialogs included. Browser pop-ups are now the plugin's own dialogs.
- **Templates has thumbnails**, downloaded as they come into view.
- Assigning a template to 50 people takes 333 database queries instead of 4,338.

### Fixed
- On `/signatures/`, reloading the page after saving a new signature opened an empty editor. Its address is now `/signatures/editor/<id>/`, and the old ones redirect to it.
- Opening a deleted signature on `/signatures/` said the account had no permission to use the plugin. It now says the signature isn't there.
- In the editor: the top bar no longer wraps between 1024 and 1700 px, padlocks don't cover the text and Preview doesn't say there are no problems below an image warning.
- A signature created for someone without asking for it to be their main one no longer takes the place of the one they were using.
- Importing profiles: a "Nombre" column without another one for the last name is the full name.
- The steps for Google Workspace match its current menu and say how long Google can really take.
- The text about banners said they rotate on every export; each person always gets the same one.

## [1.4.1] — 2026-12-23

### Fixed
- **Icons and shipped images with `http://` on https sites.** When the hosting runs scheduled tasks with PHP from the command line (`php wp-cron.php`) or WP-CLI, 1.4.0 drew signatures with insecure image addresses, which some email programs block, and the next visit drew them again, so Gmail received them over and over. The address now comes from the site's own settings. Affected signatures are corrected by themselves after updating.

## [1.4.0] — 2026-12-23

Robustness: signatures keep themselves up to date, nobody loses work, and it is easy to see whether everything is running. Upgrades tested from 1.3.1 and 1.3.3, with every template and with visitors arriving during the upgrade.

### Changed — signatures are always up to date
- **The server draws every signature itself**, exactly like the editor (compared byte by byte on thousands of designs). When a profile, a group, the brand kit, the legal footer, a campaign or a template changes, everyone's signature follows at once in Gmail, Outlook and the installation page. The "Recompile" step on the Team page is gone, and nobody has to keep a page open.
- **Linked signatures always follow the current design of their template**, even if the update was interrupted. Someone's own details and texts are kept, and a signature its owner redesigned becomes their own copy instead of being replaced.
- QR codes and contact cards are generated by the server and follow the person's details.
- **Only signatures marked "Ready" are sent** to Gmail, Outlook and installation links. The ones people already use are marked ready by the upgrade.

### Added — nobody loses work
- **Two people or two windows on the same signature or template**: saving no longer overwrites silently. When both changes fit together they are combined; otherwise you choose which version to keep, and the other one stays in the history.
- **Version history** for signatures and templates: the last 20 versions with a live preview and one-click restore.
- **Trash**: deleted signatures and templates can be recovered for 30 days, with "Undo" right after deleting.
- Images used by a template, by company settings or by a colleague's signature are kept when the person who uploaded them deletes them or leaves the company.
- A signature that fails to load no longer opens as an empty canvas that could be saved over it.

### Added — know that it works
- **Activity & status** (Imagina Signatures menu): checks for the database, scheduled tasks, Gmail, Outlook, storage and the server, each with what to do, plus who changed, sent and approved what during the last 180 days. The same checks appear in WordPress' Site Health.
- **Review before sending**: the Gmail and invitation dialogs list people whose signature has something wrong (example data, an empty name, a broken link or image, too long for Gmail…). They are left out until it is fixed, also in automatic sends.
- **Sites where scheduled tasks don't run**: pending sends move forward while a plugin page is open, and a notice gives the exact command for the hosting panel.
- A database upgrade that fails is remembered, explained and tried again, instead of failing on every page. Upgrades also start by themselves after an automatic update, with the first visit that needs them, and only one runs at a time.

### Fixed
- The privacy tools also export and erase profile details, installation links and delivery status.
- Deleting a WordPress user and giving their content to someone else puts their signatures in the new owner's trash instead of mixing them with their own.
- Request limits for Outlook and installation pages count each mailbox or link, not the whole office behind one address.
- Two background runs could send the same invitation twice.
- Dialogs keep the keyboard focus inside, close with Escape and return the focus; the team and template screens can be used on a phone.

### For developers
- `src/Render/` is the PHP port of the compiler; `tests/fixtures/render/` holds the cases both must draw the same way. The filter `imgsig/signature/compiled_html` runs on every server draw.
- Removed: `GET /admin/signatures/stale`, `GET /admin/signatures/:id/render-context` and `POST /admin/signatures/:id/html`. HTML sent with a signature is ignored.
- New actions for trash, activity and settings, all listed in `src/Hooks/`. PHPStan (`composer run analyse`) runs in CI.

## [1.3.3] — 2026-12-23

### Fixed
- **Upgrading keeps the designs people changed.** 1.3.2 brought the signatures linked to one of the plugin's own templates up to date with the improved template, also when their owner had changed the design, which was lost. The upgrade now refreshes only the ones nobody touched. 1.3.2 was withdrawn within the hour; go straight from 1.3.1 to this version.

## [1.3.2] — 2026-12-23 [YANKED]

Urgent fixes from the December 2026 audit: security, example data that reached real signatures, and the email output on phones and in Outlook. Recommended for every site.

### Security
- **Nobody can receive someone else's signature by changing their own email address.** Gmail and Outlook find a mailbox by the address on the WordPress account, which every user can change. An address someone sets for themselves — or signs up with — now waits until a team manager approves it on the Team page; until then nothing is sent to it. Changes made by administrators, and those confirmed with the link WordPress sends to the new mailbox, need no approval.
- **Company-managed signatures can't be bypassed.** An employee whose signature follows a "fields only" or "locked design" template could send their own HTML with a hand-made request, delete the signature or make another one their main signature. The server now refuses all of it, and the list shows "Managed by your company".
- People who lose access to signatures stop receiving them in Gmail and Outlook.

### Fixed — example data
- Assigning a template no longer copies its example job title, phone, booking link or stock photo into people's signatures. The upgrade removes those that were copied before; anything a person really filled in stays.
- Examples are shown as placeholders in "Your details". Blank fields are left out of the signature with their separator or label ("Phone: " without a number, a stray "·", an empty link…), the same way on the canvas, in the preview and in the exported HTML.

### Fixed — email output
- **Phones**: all 48 templates fit a 360 px screen without sideways scrolling (none did); columns stack in Gmail and Apple Mail, also while images are blocked.
- Right-to-left signatures are mirrored properly in the output.
- Phone and WhatsApp links are built from the number however it is written, with a warning when the country code is missing.
- QR codes with accents or non-Latin text now scan as written.
- Icons that disappeared in dark mode in several templates.
- The copy of the signature stored on the server keeps the column structure Outlook for Windows needs.
- Profile photos are cropped to a centred square instead of being squashed.
- **Exchange mail-flow rule**: no example data, real images, and shorter HTML so 47 of the 48 designs fit in Exchange's 5,000 characters (28 before).

### Fixed — other
- Several full-screen pages loaded scripts and styles of the WordPress block editor and of other plugins (WordPress 6.9 and later); they now load only their own.

## [1.3.1] — 2026-11-05

### Fixed
- **Sites behind Cloudflare with Rocket Loader**: the public `/signatures/` route showed a blank page ("IMGSIG_ADMIN_CONFIG is missing" and a Content-Security-Policy error in the console). Rocket Loader re-creates every script without its CSP nonce, so the browser blocked the page's configuration. Every script the plugin prints — public route, install page, wp-admin pages and the Outlook add-in runtime — now carries Cloudflare's opt-out (`data-cfasync="false"`), so Rocket Loader can stay on for the rest of the site.

## [1.3.0] — 2026-11-05

Fase 2 of the November 2026 roadmap: central management and deployment. The company sets up signatures once and every employee gets theirs in Gmail, Outlook or by a personal install link. Verified with `tests/e2e/smoke.cjs` (39 checks) on an upgrade from a 1.0.39 database and on a fresh install.

### Added — deploy to every mailbox
- **Gmail / Google Workspace**: a service account with domain-wide delegation, authorised once by the Workspace administrator (no per-user sign-in). Settings → Google Workspace has a step-by-step setup guide, encrypted key upload, allowed domains and a test with any address. Signatures are pushed on demand, automatically when a primary signature changes (debounced, retried with back-off) and optionally in a daily sync.
- **Outlook / Microsoft 365**: an Outlook add-in that inserts the employee's signature in every new message, reply, forward and meeting invitation (Outlook on the web, new Outlook for Windows, Outlook for Mac, classic Outlook and, where supported, mobile). Settings → Microsoft 365 generates the manifest with a private deployment key and explains the one-time deployment in the Microsoft 365 admin center. An Exchange Online mail-flow rule generator (PowerShell) covers mail sent from any device.
- **Personal install link**: every employee has a private page with their signature, one-click copy for each email client and step-by-step instructions; they can mark it as installed. Invitations by email to everyone or selected people, with progress and optional reminders. A link becomes "outdated" when the signature changes after it was installed.

### Added — company-managed signatures
- **Linked templates**: assign a template to people, groups, a role or everyone, linked or as a copy, optionally as their primary signature. Editing a linked template updates every linked signature (in batches for large teams).
- **Block locks and employee modes**: template managers lock blocks; a template can let employees edit freely, keep the design locked (only unlocked text editable) or show only a "Your details" form beside a live preview. The server enforces the same rules on save.
- **Employee profiles**: job title, department, phones, photo, LinkedIn, booking link, website, address, pronouns and up to 10 custom fields, each from the plugin or from an existing user meta field. They fill `{{job_title}}`-style fields in every signature and win over the template's examples. "My profile" in wp-admin and on the public route, and a section on the WordPress profile screen.
- **Groups / departments** with their own compliance footer, targeted banner campaigns and an assigned template.
- **CSV import** of employee profiles with column mapping (English and Spanish headers), a dry run and optional user creation.
- **Team console** (Imagina Signatures → Team): everyone who can use signatures with their primary signature, whether its HTML is up to date and where it is deployed (Gmail, Outlook add-in, install link), with counters and filters. Row and bulk actions: assign a template, send install invitations, push to Gmail, copy an install link, edit someone's profile, and edit their signature on their behalf (saved with their details and language).
- **Signatures stay current**: changing a profile, group membership, the profile-field mapping, the brand kit's company data, the compliance footer or the campaigns marks the affected HTML as outdated, and "Recompile N outdated" rebuilds it in the browser with each owner's details — which then flows to Gmail and the install pages. Until then the install page and the Outlook add-in keep serving the last version.

### Changed
- The server keeps each signature's compiled HTML and plain text, and every user has a primary signature (introduced in 1.2.0) — the source for every deployment channel.
- Settings is a grouped side navigation (General / Team & deployment); the team sections are shown only to users who can manage the team.
- Counts read naturally ("1 person", "3 images" — "1 persona", "3 imágenes") instead of "(s)".

### Fixed
- Buttons across the admin screens (tabs, primary actions, counters) lost their background, padding and border to an over-specific CSS reset.
- Employees using the "fields only" mode get the full details form (friendly labels, photo upload, read-only profile values).
- Template onboarding shows profile fields that are already filled in as read-only instead of letting a value be typed that the signature would ignore.

## [1.2.0] — 2026-11-05

Fase 1 of the November 2026 roadmap: premium design. Verified with `tests/e2e/smoke.cjs` (21 checks) on an upgrade from a 1.0.39 database.

### Added — layout and styling
- Signature schema 1.1 (older signatures migrate on load): every block gets box styling (background, border per side, radius, padding) and the container now holds 1–4 columns with their own widths, vertical alignment, gaps, backgrounds and stacking on mobile.
- Typography: text, heading and disclaimer inherit family, size and colour from the canvas; letter spacing, case, italic, alignment; heading and disclaimer are rich text; line heights are written in px with `mso-line-height-rule` so Outlook keeps the spacing.
- Rich-text toolbar: colour, font size, an "Insert field" menu and variable chips.
- Blocks v2: image (asset library, alignment, aspect lock, border), avatar (real shapes and a ring Outlook shows), button (presets, padding, typography, border, full width), divider (style, length in % or px), banner (full or fixed width), QR and vCard (alignment, vCard as button or link).
- Social and contact blocks use real hosted PNG icons (360 icons: circle, rounded or plain, in brand, dark, grey or light tones) instead of text glyphs; contact items are typed (email, phone, mobile, website, address, WhatsApp…), hide themselves when their value is empty and carry an accessible label.

### Added — brand and content
- Company brand kit (Settings → Brand kit): logo, company data, social profiles, font and colours, with the company data available as `{{company_*}}` variables in every signature; new signatures start from the brand typography.
- The canvas shows live data instead of raw `{{tokens}}`.
- Asset library with the user's uploaded images; every upload is resized and optimised in the browser.
- 48 templates with a searchable, filterable gallery, and a guided "Create your signature" (choose a template, fill in your details) when a new signature is opened. "Your details" is also in the top bar.

### Added — output quality
- Per-client export: Gmail pre-flight (size, clipping, images), Outlook and Apple Mail documents, and step-by-step install instructions for each client.
- Realistic client previews with a dark-mode simulation and an issues panel; logos that would disappear in dark mode are detected with a one-click fix.
- Text contrast is checked against the background it really sits on; every image has alt text; `lang`/`dir` are set.

### Added — groundwork for central deployment
- The server keeps each signature's compiled HTML and plain text (new columns `html_text`, `html_hash`, `compiled_at`), sanitised on save, and every user has a primary signature (badge and "Make primary" in My Signatures).
- New capability `imgsig_manage_team`, deployment status per user and the `imgsig/deploy/primary_html_changed` action.

### Fixed
- Uploaded QR / vCard URLs no longer create undo steps.
- Social and contact links built from variables resolve before the link is created.
- On sites using the SQLite database driver, users without template management saw an empty template library (the role filter used MySQL-only SQL).
- Outlook's signatures folder follows the UI language ("Firmas" in Spanish).

## [1.1.0] — 2026-11-05

Fase 0 of the November 2026 roadmap: stabilise before adding features. Everything below was verified against a live WordPress (SQLite) with `tests/e2e/smoke.cjs`, upgrading from a 1.0.39 database.

### Fixed — signatures that broke in real email clients
- Fonts with spaces (Trebuchet MS, Times New Roman, Courier New) inserted unescaped double quotes into `style="…"`, cutting the attribute and dropping size, colour and spacing. Every value now goes through one serializer (`core/compiler/css.ts`).
- QR codes, cropped photos and vCards were embedded as `data:` URIs, which Gmail and Outlook.com don't display and which pushed signatures past Gmail's 10,000-character limit. They are now uploaded and referenced by URL. Existing signatures get a one-click "Fix embedded images" button in Export.
- The minifier joined words ("Jane Doe" → "JaneDoe") and glued disclaimer lines together.
- Paragraphs had 0 margin in the editor but ~14px in Gmail and Apple Mail; they now export with `margin:0`.
- Link colour and canvas background now reach the recipient.
- Images wider than their column overflowed into the next column; widths are now computed in pixels per cell and images are clamped.
- Dividers render as a 1px table cell (Outlook showed a tall empty paragraph); buttons size their Outlook VML from the label and fall back to a table-cell button.
- "Copy visual" copies only the signature table plus clean plain text (no `<head>`, no "96Email Signature").

### Security
- The rich-text sanitizer could be bypassed by nesting (`<section><img onerror>`); it is now recursive and allowlist-based, with a 39-vector XSS test battery. The server also sanitises every text field and URL of the whole block tree on save (kses), with limits of 256 KB, depth 4 and 200 blocks.
- `javascript:` and other unsafe URLs are rejected after variable substitution.
- S3 presigned uploads now sign the content type, check type and size on finalize and enforce a strict key pattern; per-user quota of 100 MB.
- "Send to my email" sanitises the HTML, adds a plain-text part and a site-wide cap.
- Atomic rate limiter with fixed windows and `Retry-After` (new table `imgsig_rate_limits`).
- Public route: CSP with a nonce, restricted `connect-src`, `object-src 'none'`, `nosniff`; login return URL built from `home_url`.
- Privacy: WordPress personal-data exporter and eraser, cleanup on user deletion, uninstall keeps data unless "delete data on uninstall" is enabled, upload URLs no longer expose user ids or original filenames, EXIF/GPS stripped.
- Minor leaks closed: template visibility by role, inactive campaigns, raw database errors.

### Fixed — editor reliability
- Undo now covers property edits (colours, text, sizes), grouped into sensible steps.
- Switching between two text blocks could show or write stale text.
- Duplicating a 2-column container shared ids with the original's right column.
- Applying a template asks for confirmation, can be undone and keeps your variables; template cards show live previews.
- The REST nonce refreshes itself, so long sessions no longer fail to save after 12–24 h.
- Empty `variables` came back from PHP as `[]`, so variables added later were silently dropped on save.
- Autosave is silent, compares structurally, adopts the server copy when content was sanitised, and pauses on 429 instead of erroring.
- QR and vCard files upload even when the block isn't selected (blocks added by click or by a template).
- Drag and drop: drops onto the empty canvas work, blocks land before or after depending on the pointer, a drop line shows the target, nested blocks get the full toolbar, move up/down buttons.
- Shortcuts: Ctrl/Cmd+Y redo, arrow navigation, copy/paste blocks across signatures, Escape to deselect.

### Added
- Spanish translation of the whole plugin (es_ES, used for every es_* locale) with an extraction/build/check pipeline.
- `tests/e2e/smoke.cjs`, an end-to-end suite against a live WordPress.

### Engineering
- CI runs again (composer platform pinned to PHP 7.4, `npm ci`, PHPCS errors block). PHPCS errors: 35 → 0. PHPUnit: 54 → 217 tests. Vitest: 41 → 371 tests.
- Background work: upgrade routine only on admin/authenticated requests with a lock; list endpoints no longer return full JSON; no intermediate image sizes for plugin uploads.
- CLAUDE.md updated to the real architecture (no iframe) and the roadmap scope.

## [1.0.39] — 2026-05-22

### Fixed — 2-column container collapsed under content pressure in exported HTML

User report (with screenshots) showed the editor canvas rendering the container at the configured 50/50 ratio while the **compiled HTML** — pasted into Gmail, and even rendered inside the Preview modal — collapsed the right cell into a narrow strip. "Senior Product Designer · ACME Studio" wrapped across three lines because the right column was ~140px wide instead of ~300px.

Root cause: `table-layout` defaults to `auto` in email clients. Under auto layout, browsers allocate cell widths from content min/max widths rather than the inline `width:50%` style — a wide left-cell child (QR code at 120-200px, banner at 100-150px) pushed the left cell out, and the right cell took whatever was left.

Fix is in `assets/editor/src/core/blocks/container/definition.tsx`:

- The 2-column compile now emits `table-layout:fixed` on the outer `<table>`. Fixed layout honours the percentage widths exactly regardless of what the children measure. Wide children that exceed the cell width overflow visually instead of dragging the cell open — that's correct behaviour, and the user can adjust the column-width slider or scale the offending child block.
- Each `<td>` gets the `width="N%"` **HTML attribute** in addition to inline `style="width:N%"`. Outlook on Windows has well-documented quirks where it reads the HTML attribute but skips the CSS — we belt-and-suspenders both.
- `mso-table-lspace:0pt;mso-table-rspace:0pt` added to the outer table style to zero out Outlook's invisible default padding around tables (otherwise the configured gap measured tighter on Outlook than on every other client).
- The canvas Renderer (the React component, not the compiled HTML) gets the same `tableLayout: 'fixed'` so the editor canvas matches the exported output. Previously the canvas was forgiving (browser auto-layout still hit 50/50 because the canvas root has a fixed pixel width and the children weren't excessive), which masked the bug from anyone testing in the editor alone — exactly the failure mode the user hit.

The 1-column compile only got the `width="100%"` HTML attribute added (no `table-layout:fixed` because a single-cell table has no proportional allocation to break).

## [1.0.38] — 2026-05-22

### Changed — "Export HTML" topbar button renamed to "Export"

User feedback: "ese botón de 'export html' creo que debería cambiarse el texto porque no solo exporta html". Correct — the button opens `ExportModal` which offers five paths, only one of which produces raw HTML:

- Copy visual (rich-clipboard, pastes formatted into Gmail / Outlook / Apple Mail compose).
- Copy HTML (raw markup for HTML-mode signature settings).
- Download .html (file to disk).
- Send to my email (POSTs to `/signatures/test-send` which uses `wp_mail`).
- Per-client install instructions (Gmail / Outlook Web / Outlook Desktop / Apple Mail / Thunderbird).

The label is now just "Export" (no false "HTML" claim). Icon swapped from `Code2` (very HTML-coded) to `Share2` (neutral "send this out"). The component's docblock updated to match.

### Fixed — Canvas links navigated away and dropped unsaved edits

User report: "los links no deberían ser clickeables porque por error se les da click y me saca del editor o recarga y pierdo lo que estoy haciendo". The canvas renders the signature *as it will appear in email*, including real `<a href>` elements (social icons, button-CTA, contact rows, vCard download, image links). A real navigation unmounts the React app, so an accidental click on a social-icon link took the user to e.g. linkedin.com and ate their pending edits.

`Canvas` now installs an `onClickCapture` handler on the `is-canvas-root` div: if `e.target.closest('a')` returns a link, `e.preventDefault()`. Two reasons capture phase is the right hook here:

- Native click default fires AFTER bubbling, so a regular bubble-phase listener with `preventDefault` would still navigate.
- We don't `stopPropagation`, so block-selection clicks (handled deeper in `SortableBlock`) still register normally.

The compiled HTML output is unchanged — links in the exported signature are real `<a>` tags as before, they just don't act as links *inside the editor preview*.

## [1.0.37] — 2026-05-22

### Changed — Actions column: three visible icon buttons

User feedback after 1.0.36: "no veo sentido tener el delete en un desplegable si solo es la única opción, mejor solo pon los iconos y los pones todos visibles". Agreed — a dropdown for a single option was awkward UX (1.0.36 removed Duplicate from the kebab so the kebab was left with just Delete).

- Edit / Duplicate / Delete are now square 32x32 icon-only buttons placed side-by-side in the row. New `IconAction` helper component in `SignaturesPage.tsx` consolidates the styling (hover state, disabled state, destructive variant) — replaces the earlier mix of text-labelled `Button`s + the `RowMenu` kebab + the `MenuItem` row.
- Delete gets a "destructive" visual treatment via the IconAction's `destructive` prop: red-tinted hover background (`color-mix` against `--danger`) and red icon color on hover. Resting state still uses the muted text color so the row doesn't shout at the user.
- `title` provides the hover tooltip ("Edit" / "Duplicate" / "Delete"); `aria-label` is the full sentence including the row's signature name so screen readers announce "Edit Welcome message" rather than just "Edit".
- `RowMenu` + `MenuItem` components and the `MoreHorizontal` icon import deleted — both were left over from 1.0.36 and no longer referenced.

### Internal

- Admin bundle only — editor bundle is byte-identical, hash carries over from 1.0.36.

## [1.0.36] — 2026-05-22

### Changed — Public route sidebar hides everything except "My Signatures"

User feedback after 1.0.35: "sigo viendo los otros menus en /signatures, no se si es porque soy admin, pero igual le doy click a esos otros menus y solo recarga la página, creo que es mejor simplemente quitarlos de esa vista de usuario." Right — gating Templates / Settings on caps still leaves admins seeing those entries on the public route, where the URLs all resolve to the dashboard (a "click that just reloads the page" experience). So:

- `SidebarNav` now applies a second filter on top of capability: when `frontendContext === 'public'`, only the `signatures` entry is rendered. Admins visiting `/signatures/` see exactly what a subscriber sees — they can still go to wp-admin for the admin surfaces, which is the right home for those anyway.
- Admin context (wp-admin host) is untouched.

### Fixed — Duplicate appeared twice in the actions column

The "more" kebab menu carried a Duplicate entry alongside the inline Duplicate button added in an earlier release. Visually that read as "Duplicate, Duplicate, Delete" — the user reported it as a duplication bug, and they were right.

- Duplicate removed from `RowMenu`. The kebab now holds Delete only (destructive action properly tucked behind a tap, primary actions stay in the row's primary slot).
- `RowMenu` signature simplified — `onDuplicate` prop removed.

## [1.0.35] — 2026-05-21

### Changed — Trim the public-route sidebar to what subscribers actually need

User feedback after 1.0.34: "en el front no creo que los usuarios normales necesiten el menu de settings y el de templates en ese menu lateral. eso es más para mi como admin… y el botón de regresar para ellos podría redirigir mejor al home". Two follow-ups:

- **Templates entry now gated on `imgsig_manage_templates`.** The sidebar item was previously visible to everyone with `imgsig_use_signatures` — which made sense in wp-admin where the same item also doubles as a quick "browse the gallery" link, but on the public `/signatures/` route a subscriber doesn't manage templates; they pick from them inside the editor's TemplatePicker. Adding `requiresCap: 'manage_templates'` to the NAV entry hides it for subscribers without changing admin behaviour (admins still have the cap). Settings was already gated on `manage_storage`, so the public sidebar now contains only "My Signatures" for non-admin users.

- **Back-link redirects to site home in public context.** `SidebarNav` now reads `config.frontendContext` (added in 1.0.34 but unused on the React side until now). When `frontendContext === 'public'` the bottom-of-rail link is relabelled "Back to home" and uses a Home icon instead of ExternalLink. Destination is whatever PHP set `wpAdminUrl` to — `FrontendPage::build_admin_config` now passes `home_url('/')` (was: the dashboard URL, which made the link useless since the user was already on it). The wp-admin code path is untouched.

### Internal

- `AdminConfig['frontendContext']` typed in `assets/admin/src/types.ts` (was being injected from PHP but the type contract didn't acknowledge it).
- Admin bundle only — editor bundle is byte-identical, the hash carries over from 1.0.34.

## [1.0.34] — 2026-05-21

### Added — Frontend access for non-admin users

User requested: "quiero que mis clientes o usuarios puedan acceder a esta herramienta, no se como hacerlo para que cada usuario tenga sus propias firmas, y que no tenga que acceder desde el admin para crearlas o editarlas sino que sea desde el front". The plugin now exposes a public-facing route that hosts the same React editor and dashboard, gated by WordPress login + a configurable role allowlist. Each user still only sees the signatures they own (per-user scoping, no schema changes).

**New module: `src/Frontend/`**

- **`FrontendAccess`** — settings model. Persists `{ enabled, slug, roles }` in the new `imgsig_frontend_access` option. Default off; default slug `signatures`; default role list `['subscriber']`. Writes also trigger capability sync + a conditional rewrite flush (only when slug or enabled flag transitioned, to avoid the expensive flush on role-only edits).
- **`FrontendRouter`** — registers three rewrite rules:
  - `^signatures/?$` → public dashboard (admin React bundle, `page='signatures'`).
  - `^signatures/editor/?$` → new-signature editor (editor bundle, `signatureId=0`).
  - `^signatures/editor/([0-9]+)/?$` → existing-signature editor.

  Rules register on `init` (whether the feature is enabled or not) so the toggle doesn't require a permalinks flush; when disabled the dispatcher returns a 404 instead of rendering. `template_redirect` dispatches to `FrontendPage::render()` and `exit`s — WordPress's theme template loader is never reached.
- **`FrontendPage`** — renders three views:
  - `index` — full HTML shell that mounts the admin bundle at `#imagina-admin-root` with `IMGSIG_ADMIN_CONFIG.page='signatures'`. Same component tree as the wp-admin "My Signatures" page, just with `urls.*` pointing at the public dashboard so links don't dump the user into wp-admin.
  - `editor` — same shell pattern but mounts the editor bundle at `#imagina-editor-root` with `IMGSIG_EDITOR_CONFIG.signaturesUrl` pointing to the public dashboard. Reuses the existing ownership check (`SignatureRepository::find_owned_by`) so users can't open other users' signatures by guessing the id.
  - Login prompt + 403 page for unauthenticated / unauthorised requests. Standalone HTML (no theme, no React), centered card with primary CTA.

  Security-relevant response headers (CSP, X-Frame-Options, Referrer-Policy) set explicitly because the route bypasses WordPress's normal template chain — anything not set here doesn't get set at all.

**New REST endpoint: `GET/PATCH /admin/frontend-access`**

`FrontendAccessController` (gated on `imgsig_manage_storage`, the same "site admin" cap that gates Storage settings). GET returns the persisted settings plus the full WP role list with display names so the React tab can render checkboxes without a second round trip. PATCH applies the side-effects via `FrontendAccess::update()`.

**Capability sync**

`CapabilitiesInstaller::sync_use_roles(array $desired_roles)` — new method that adds `CAP_USE` to newly-selected roles and removes it from previously-selected roles, with the install-time defaults (administrator / editor / author) ALWAYS preserved. Site admins can opt subscribers in without accidentally locking the editor + author roles out by un-checking them. Idempotent.

**Settings UI — new Frontend tab**

`assets/admin/src/pages/settings/FrontendTab.tsx`. Three sections: enable toggle, slug input (with live permalink preview + Open button), role checkboxes (administrator pre-checked + disabled because it's always preserved server-side). Save round-trips PATCH `/admin/frontend-access` and echoes the server response back into the form state.

### Internal

- `Plugin::boot()` calls `(new FrontendRouter())->boot()` unconditionally (not gated on `is_admin()`) — the public route runs on front-end requests.
- `Activator::activate()` registers the rewrite rules and runs `flush_rewrite_rules()` so the public URL is reachable on first request post-activation. The 1.0.26 commit that removed `flush_rewrite_rules()` from activation was right for a plugin that had no rewrites; now that we do, the flush comes back, scoped to activation only.
- `ServiceProvider` registers `FrontendAccessController` as a singleton.
- New TypeScript type `FrontendAccess` in `assets/admin/src/types.ts`. URL helpers use the `__ID__` placeholder convention introduced in 1.0.27.

## [1.0.33] — 2026-05-03

### Fixed — Multi-column templates didn't appear after upgrading from 1.0.31

User reported the three new templates added in 1.0.32 (`logo-left`, `avatar-pro`, `two-col-balanced`) weren't showing up in the Template Picker after upgrading.

Root cause: `register_activation_hook` only fires when the user clicks **Activate** in `wp-admin/plugins.php`. Replacing the plugin via "Upload Plugin → Replace current with uploaded" does NOT re-run the activation hook. So when 1.0.32 shipped with three new template JSON files + three new entries in `DefaultTemplatesSeeder::META`, the seeder never ran on existing installs and the templates never landed in `wp_imgsig_templates`.

Fix: `Plugin::boot()` now reads the stored `imgsig_version` option and compares it against the current `IMGSIG_VERSION` constant on every page load. When the stored version is older, it re-runs `Installer::install()` — every step inside is idempotent (dbDelta diffs the schema, role->add_cap is no-op when the cap exists, the templates seeder skips slugs that already exist, options use add_option which doesn't overwrite). Wrapped in try/catch so a failed upgrade doesn't crash the site — it logs to `error_log` and lets the user continue. The upgrade trigger only fires when an `imgsig_version` option already exists; a fresh activation skips it (the activation hook handles that path).

After installing 1.0.33, the next admin page load will detect the upgrade, run the seeder, and the three multi-column templates will appear.

### Internal

- New PHPUnit `WP_REST_Server` stub so integration tests against controllers that reference `WP_REST_Server::EDITABLE` constants autoload cleanly.
- `SignaturesControllerTest::test_item_route_supports_get_patch_delete` updated to accept either `'PATCH'` (legacy) or `'POST, PUT, PATCH'` (1.0.24+ EDITABLE bundle string) as the editable-method declaration.
- 54/54 PHPUnit + 54/54 vitest cases pass.



## [1.0.32] — 2026-05-03

### Added — Duplicate as a primary action in the signatures list

User asked for a Duplicate button next to Edit. The action existed already inside the kebab "more" menu, but hiding it there hurt discoverability. Now `SignaturesPage` shows a `Duplicate` ghost button between Edit and the kebab. The kebab still has the entry as a fallback for keyboard users / narrow viewports.

### Added — Three new multi-column templates

The 1.0.31 ContainerBlock rewrite let users pick which children go in each column independently, but every shipped template was still single-column. Three new templates show off the cell-aware layout the user said was previously impossible (1 element on the left + 5 on the right):

- **`logo-left`** — *"Logo + info (2-column)"* — 25% logo cell on the left, the rest of the signature (heading, role, company, divider, contact row, social icons) on the right. Exactly the layout the user described as missing.
- **`avatar-pro`** — *"Avatar + info (2-column)"* — round profile photo on the left (18% cell), name + role + contacts + socials on the right.
- **`two-col-balanced`** — *"Balanced split (2-column)"* — 50/50 split: headline + tagline + accent divider on the left, company + contacts + Book-a-call CTA on the right.

All three live in a new `multi-column` category so they're easy to find in the Template Picker. They use the new `right_children` schema field directly (no migration round-trip).

### Tests

- `tests/js/compiler/seeded-templates.test.ts` — compiles every JSON file under `templates/` (now 13 templates) through the full pipeline and asserts the result is non-empty + free of "Unknown block type" warnings. Catches JSON syntax errors, schema mismatches, and Container schema drift in one CI step. The suite is parameterised over the directory listing so adding a new template auto-extends the test.
- A targeted assertion on `logo-left` makes sure both cells render — left cell's image alt AND the right cell's heading + contact strings appear in the compiled HTML. If a future change to `compile()` accidentally drops `right_children`, this test catches it.

54/54 vitest cases pass (14 new from `seeded-templates`).

### Internal

- Editor bundle unchanged (only PHP + admin TS + JSON templates changed; admin bundle hash bumped).
- Plugin version bumped to 1.0.32.



## [1.0.31] — 2026-05-03

### Changed — Container columns: explicit left vs right + drag-and-drop into cells

User reported the Container block had no way to choose which children went in which column — the compile pipeline was splitting a single flat `children` array via `Math.ceil(length/2)`, so a layout with 1 logo on the left + 4 contact rows on the right was impossible (the split rule forced 3 left / 2 right). Plus drag-and-drop didn't work into cells, and the Layers panel had no drag at all.

This release rewrites the Container block end-to-end:

- **Schema**: new `right_children: Block[]` field on `ContainerBlock`. The existing `children` array is now the LEFT cell when `columns === 2` (and the only cell when `columns === 1`). `right_children` is optional for back-compat.
- **Migration**: `core/schema/migrate.ts` walks every container in a freshly-loaded signature and, when it finds a 2-col container with no `right_children` field yet, splits the existing `children` array using the legacy half-by-half rule so the user sees the same layout they had before. Idempotent. Also defensively merges stray `right_children` back into `children` for 1-col containers.
- **Renderer**: each cell is now its own dnd-kit `useDroppable` zone wrapping a `SortableContext` of that cell's children. Empty cells render a dashed "Drop blocks here" outline so the user knows the cell is a target.
- **Canvas drag-and-drop**: drop a library card or an existing canvas block onto a specific cell to land in that cell. New `container-cell:{id}:{left|right}` drop-target id format. `useDragAndDrop` recognises it and routes to `addChildToContainer(parent_id, fresh, cell)` for library cards or `moveBlockToContainerCell(...)` for existing blocks. Reorder within a cell + drag-cross-cell both work because `findParentAndIndex` / `moveBlock` walk both cell arrays.
- **Toggle 1↔2**: new `setContainerColumns(id, columns)` action. Going 2→1 merges `right_children` back into `children` so no block is silently lost; going 1→2 leaves everything in the LEFT cell + creates an empty right cell so the user can drag pieces over deliberately.
- **Properties panel**: 2-col mode shows two side-by-side "Left cell" / "Right cell" subpanels with their own Add buttons + child lists. 1-col mode keeps the single "Children" list.

### Added — Layers panel drag-and-drop with cell drop zones

User reported they couldn't drag-drop in the Layers tab to move elements into a cell. Added:

- Each layer row gets a drag handle (grip icon) that triggers a sortable drag.
- The panel hosts its own `DndContext` independent of the canvas DnD — keeps the two UIs from racing on collision detection (each context has its own pointer sensor + ID space).
- Container rows expose two "drop zone" rows (one per cell, only one in 1-col mode) so the user can drag a top-level block INTO a specific column from the Layers panel.
- Drop on a regular row → move AFTER that row's block. Drop on a "Left cell" / "Right cell" zone → append to that cell. Both flows go through the same `moveBlock` / `moveBlockToContainerCell` actions the canvas uses, so the schema only ever has one truth.
- Existing chevron + eye + trash buttons stayed (drag isn't always faster than a one-click "move up", and chevrons stay accessible to keyboard users).

### Tests

- `tests/js/stores/container-cells.test.ts` — 8 cases pinning the new contract: addChildToContainer cell routing, moveBlockToContainerCell, setContainerColumns 1↔2 merge / split, cross-cell moveBlock, migration of legacy 2-col rows + idempotence, 1-col stray-right-children fold-back.

### Internal

- Editor bundle: 683 KB → 689 KB (gzip 213 → 215 KB). Slightly larger because of the extra dnd-kit `SortableContext` per cell + the LayersPanel DndContext. Still well under the 600 KB gzip target in CLAUDE.md §2.3.
- All 40 vitest cases pass; tsc strict-clean.
- Plugin version bumped to 1.0.31.

## [1.0.30] — 2026-05-03

### Fixed — Critical: 1.0.29 fatal-errored every page after activation

User reported every wp-admin page showed "There has been a critical error on this website." after upgrading to 1.0.29.

Root cause: `UrlOnlyDriver` (added in 1.0.29) implemented every method of `StorageDriverInterface` EXCEPT `verify_object_exists`. PHP let the file parse (no syntax error), but the moment any code path tried to instantiate the class — including the autoloader resolving the FQCN during a routine `Plugin::boot()` — PHP raised "contains 1 abstract method and must therefore be declared abstract or implement the remaining methods". The fatal happened at class-resolution time so even sites that never selected `url_only` mode crashed.

Fix:
- Added `UrlOnlyDriver::verify_object_exists()` returning `false`. The driver hosts nothing, so there's never an object to verify; the upload flow short-circuits at the controller before this method gets called anyway.
- New regression test `tests/php/Unit/Storage/DriversInstantiableTest.php` instantiates every shipped driver, asserts it implements the interface, and checks every concrete driver class has an `ID` constant. Future drivers that forget any interface method will fail this test rather than crash sites.

If your site is currently broken on 1.0.29:
1. Delete the plugin folder via FTP / hosting file manager (`wp-content/plugins/imagina-signatures/`).
2. Re-upload the 1.0.30 ZIP.
3. Activate — every previously-working setting is preserved.

### Internal

- Editor bundle unchanged (only PHP changed).
- Plugin version bumped to 1.0.30.

## [1.0.29] — 2026-05-03

### Added — `url_only` storage mode (no local file hosting)

User asked for a third storage mode where the plugin doesn't host any files at all — admins want to allow signatures with images, but only via external URLs (CDN they already run, public asset bucket on a different host, etc.). Use cases: GDPR compliance, avoiding `wp-content/uploads` bloat, or forcing all assets through an existing CDN.

The new path:

- **`UrlOnlyDriver`** registered alongside `MediaLibraryDriver` and `S3Driver`. Every upload method throws `StorageException` (`upload`, `get_presigned_upload_url`). `is_configured()` returns true so the manager doesn't refuse to instantiate it; `test_connection()` always passes (nothing to test).
- **`UploadController` short-circuits** at the top of `init`, `direct`, and `finalize` when the active driver ID is `url_only` — returns `imgsig_uploads_disabled` (HTTP 403) with a clear message ("Uploads are disabled on this site (URL-only mode). Paste an external image URL instead.").
- **Bootstrap config** now includes `uploadEnabled: boolean`. False when `imgsig_storage_driver === 'url_only'`. The editor reads it via the new `isUploadEnabled()` helper.
- **Image and Avatar property panels** hide the "Crop image" button when uploads are disabled. Cropping emits a data-URL into `block.src`, which would defeat the no-uploads contract. The URL text input remains as the only way to set `src`.
- **Admin Settings → Storage tab** exposes the third option in the Driver dropdown. Selecting it surfaces an amber explainer card: "URL-only mode — no files will be hosted by this site…"
- **Existing assets still readable.** `UrlOnlyDriver::get_public_url` returns empty string rather than throwing, so rows persisted under a previous driver keep their cached `public_url` and continue rendering in compiled signatures.

### Internal

- Editor bundle: 683 KB → 683 KB (gzip 213.65 KB). One new helper + a couple of conditionals.
- Plugin version bumped to 1.0.29.
- All 32 vitest cases pass; tsc strict-clean.

## [1.0.28] — 2026-05-02

User reports: branding palette save reports success but doesn't persist on reload; can't add or edit colours, only delete; need bulk-delete in the signatures listing; please bring autosave back.

### Fixed — Branding palette persistence

User reported the Save button shows "Saved" but reload comes up empty. Replaced `update_option` + `wp_cache_delete` + readback through `get_option` with direct `$wpdb` writes against `wp_options` and a cache-bypassing `$wpdb->get_var` readback. The new path:

1. Writes directly to `wp_options` via `$wpdb->update` / `$wpdb->insert` with explicit `autoload = 'no'`. False return surfaces a 500 with `$wpdb->last_error`.
2. Reads back via raw SQL (no `get_option`, no `wp_cache_get`). Whatever `$wpdb` returns IS the canonical "what's actually persisted" answer.
3. Verifies the round-trip and returns 500 with `{sent, readback}` on mismatch.

This removes every WP-level caching layer from the save path, so the "saved but reload shows empty" symptom can't recur from any cache-related cause. If the write still doesn't land, the `$wpdb->last_error` surfaces directly to the user. The same direct-DB reader is also used inside the verify so we're never comparing a freshly-primed cache value against itself.

### Fixed / Changed — Branding UX rewrite

User reported: "no me deja agregar colores ni editar los que ya hay sino solo eliminarlos". The previous flow separated the colour picker from the "Add" button and required typing a hex code or pick + click — confusing. The new flow:

- **`+ Add colour` button** appends a new swatch (default `#2563eb`) instantly — no separate hex field, no Add button to remember.
- **Every existing swatch is itself a clickable colour picker.** Click opens the OS native picker; on change the entry's hex updates in place. The hex code is shown next to the swatch as a label.
- **Trash button** still removes a swatch (unchanged).
- **`Save palette` button** persists everything in one PATCH (unchanged).

The Add and Edit affordances are now visually obvious. Removed the orphan text input that required hex syntax knowledge.

### Added — Bulk delete in signatures listing

User reported they couldn't select multiple signatures to delete. Added:

- **Per-row checkbox** in the leftmost column.
- **Header checkbox** with three states: empty, indeterminate (some visible rows selected), checked (all visible rows selected). Toggling it selects / deselects only the rows currently visible under the active filter + search — hidden rows aren't touched so the user can't accidentally delete an archived row they can't see.
- **Bulk action bar** appears above the table when at least one row is selected: shows the count, "Clear" button, and a destructive "Delete selected" button.
- **Parallel DELETEs** via `Promise.allSettled` so a partial failure (e.g. a row already deleted in another tab) doesn't abort the whole batch — the alert shows the count delivered + the first failure's message.
- Selected rows get a subtle accent background so the user can see which ones are flagged.

### Restored — Autosave (with the verify path from 1.0.26)

User asked for autosave back. Restored on the explicit-save model from 1.0.26:

- `persistence.scheduleSave()` is a debounced wrapper (1500 ms) around the same `persistence.saveNow()` that the Save button calls.
- `useAutosave` hook calls `scheduleSave()` on every schema mutation. A burst of typing collapses into one save 1500 ms after the last keystroke.
- The Save button + Cmd-S still preempt the timer when the user wants to commit immediately. `saveNow()` cancels any pending autosave before running.
- Backend hash-verify (1.0.26) still in place — silent failure path is closed.
- `beforeunload` warning fires for `isDirty || isSaving || hasPending()`, so the back-arrow / tab-close dialog covers both in-flight saves AND debounced ones.

### Internal

- Editor bundle: 682 KB → 683 KB (gzip 213.54 KB). Slightly larger because `scheduleSave` came back; still well under the 600 KB gzip target in CLAUDE.md §2.3.
- Plugin version bumped to 1.0.28.
- All 32 vitest cases still pass; tsc strict-clean.

## [1.0.27] — 2026-05-02

### Fixed — Edit links opened the editor with `?id=id` instead of the row's real id

User reported the Edit button in the signatures listing was producing URLs like `/wp-admin/admin.php?page=imagina-signatures-editor&id=id` — the literal string "id" instead of the row's primary key. Every saved signature was effectively unreachable through the listing because the editor would treat `id=id` as `id=0` (new signature) and start fresh.

Root cause: `AdminAssetEnqueuer::build_config()` was building the editor URL template as `admin_url('admin.php?page=imagina-signatures-editor&id={id}')` and passing it through `esc_url_raw()`. Some WP / PHP combinations strip `{` and `}` from URLs (they're reserved characters), so the template arrived in the frontend as `…&id=id`. The `String#replace('{id}', …)` call in `SignaturesPage` then found nothing to replace, so the URL went out unchanged with the literal "id" sitting where the placeholder used to be.

Switched the placeholder to `__ID__` (alphanumeric, no special chars) on both the PHP and TS sides. `esc_url_raw` leaves alphanumeric strings alone, so the template arrives intact and the replace lands on the right substring.

### Internal

- Editor bundle: 682 KB → 682 KB (gzip 213.50 KB). Identical content; only admin bundle hash changed.
- Plugin version bumped to 1.0.27.

## [1.0.26] — 2026-05-02

User reported the plugin still wasn't saving anything reliably even after the 1.0.25 audit, plus an activation failure on a fresh site. This release rebuilds the save path from scratch and hardens activation.

### Removed — Autosave (deliberate)

The autosave engine that lived in `services/persistence.ts` from 1.0.20 onwards is gone. Across 1.0.20 → 1.0.25 the design produced a sequence of false-positive "Saved · HH:MM" toasts in subtle edge cases (debounce racing navigation, empty-blocks guard draining `dirty` then calling `markSaved`, in-flight save promise chain leaving a timer stranded, etc.). Each release fixed the latest reported symptom and surfaced a new one. The user's feedback was direct: "deshabilita eso de guardado por ajax y construye uno que sí sirva".

The new model has no timers, no `inFlight`/`dirty` race surface, and no autosave loop. Saves run only when the user explicitly asks:

- The Save button in the topbar.
- The Cmd/Ctrl + S keyboard shortcut.
- The back-arrow click handler (awaits saveNow before navigating).
- A `beforeunload` listener that pops the browser's "Leave / Stay" dialog when the document is dirty so accidental tab-close can't drop work.

If the Save button doesn't toast "Saved", nothing landed. The dirty flag stays on. The only state the engine tracks is `inFlight: Promise<number> | null` so concurrent `saveNow()` calls (rapid Cmd-S double-tap, button click during the back-arrow's own save) chain off the same network request rather than launching duplicates.

### Added — Read-after-write hash verification (CRITICAL hardening)

The repository now refuses to silently accept a write. Three layers:

1. **`SignatureRepository::insert` and `::update`** treat `false` from `$wpdb->insert` / `$wpdb->update` as a hard error (was silently producing a Signature model with `id = 0` that the caller round-tripped to the user as "Saved"). Every write throws `\RuntimeException` with `$wpdb->last_error` on failure.
2. **The repository re-fetches the row from the DB** after insert and after update (was returning a model built from the in-memory `$row` array, which would look fine even if MySQL truncated a column / charset-converted a string / a missing column from a botched migration silently dropped data).
3. **`SignatureService::create` and `::update` hash-verify** the `json_content` round-trip. The JSON we asked the DB to store is canonicalised (decode → re-encode), the DB-returned JSON is canonicalised the same way, and the SHA-256 hashes are compared. Mismatch throws `\RuntimeException` with both 12-char hash prefixes + lengths so the user gets `imgsig_persistence_failed` with actionable detail instead of a generic "Saved" lie.

The REST controller catches `\Throwable` (was only catching `ImaginaSignaturesException`) and converts to a `WP_Error` with code `imgsig_persistence_failed` and HTTP 500. The frontend persistence engine surfaces the message directly in the failure toast.

### Frontend — Manual-save engine + response shape verification

`assets/editor/src/services/persistence.ts` rewritten from ~270 lines to ~190 lines. The single entry point is `saveNow()`:

1. Reads the latest schema + name + status from the stores.
2. Refuses to POST a brand-new row whose canvas has zero blocks (toast: "add at least one block before saving").
3. POSTs (new) or PATCHes (existing).
4. Compares `JSON.stringify(sentSchema)` against `JSON.stringify(response.json_content)`. If they differ, surface an info-level toast — the server-side hash-verify already passed, so it's a non-fatal "filter / sanitiser changed your input" advisory.
5. Stamps the new id in memory + URL via `replaceState` BEFORE toasting success so a refresh during the toast lands on the right row.
6. Calls `markSaved()` on success or `setError(message)` on failure. The Save button reads these directly.

`useAutosave` is now `useDirtyTracker`: same name (callers don't change), but the body just initialises the engine, listens to `hasUserEdited` to flip `isDirty`, and installs the `beforeunload` warning. NO network call.

The Topbar Name + Status inputs now call `markDirty()` instead of the deleted `persistence.scheduleSave()`. The Save button is the only path to commit.

### Hardened — Activation no longer fails silently

The activator wraps `Installer::install()` in a try/catch around `\Throwable`. Any failure (DB migration error, missing template file, wpdb returning false on a CREATE TABLE) now logs the full stack trace via `error_log` and `wp_die`s with the exception message — the user sees actionable text instead of "There has been a critical error on this website" with no detail. The plugin is also auto-deactivated on failure so a half-activated state doesn't linger.

`flush_rewrite_rules()` removed from both `Activator` and `Deactivator` — REST routes don't use rewrite rules, so the call rebuilt the entire permalink cache on every (de)activation for nothing.

### Tests added / updated

`tests/js/services/persistence.test.ts` rewritten for the new manual-save model. Five regression tests pin the contract:

1. Empty signature with no blocks does NOT POST (no phantom rows).
2. New signature with at least one block POSTs and stamps `lastSavedAt`.
3. Existing signature PATCHes and clears `isDirty` on success.
4. Server 500 surfaces in `lastError` + does NOT mark saved.
5. Concurrent `saveNow()` calls coalesce onto the same in-flight request.

All 32 vitest cases pass; tsc strict-clean.

### Internal

- Editor bundle: 683 KB → 682 KB (gzip 213.47 → 213.50 KB). Slightly smaller because the autosave + self-coalescing-loop code is gone.
- `markDrainedNoOp` action removed from `persistenceStore` — it existed only to handle the "loop ran without writing" autosave edge case that no longer exists.
- Plugin version bumped to 1.0.26. After upgrading, hard-refresh the editor.

## [1.0.25] — 2026-05-02

A full audit pass identified and fixed sixteen latent bugs across the editor, the REST backend, the admin app, the build pipeline, and the uninstaller. Three categories:

### Security & data integrity

1. **XSS via Tiptap content (CRITICAL).** `TextBlock.tsx` renderer and `compileText.ts` were both interpolating `block.content` into HTML without sanitisation. The `sanitizeEmailHtml()` helper existed in `core/compiler/sanitize.ts` but was never called. A corrupted JSON row, a tampered template, or a Tiptap regression that let through `<script>` / `onerror` / `javascript:` would have shipped in every export and executed inside the editor (which holds the WP REST nonce). Both call sites now sanitise; `TextBlock` memoises by `block.content`. Defence in depth — Tiptap is one trust layer, the canvas + compiler are now two more.

2. **Attribute-context injection in every block compiler (HIGH).** Image / Banner / Avatar / Button / Social Icons / Contact Row / vCard / banner campaigns all interpolated user-controlled URLs / alt text / labels / colours into HTML attributes without escaping `&`, `<`, `>`, or `"`. Local helpers escaped only `"`. A user with `imgsig_use_signatures` could enter `" onerror="alert(1)" foo="` as alt text and break out of the attribute. Centralised `escapeAttr()` exported from `core/compiler/compile.ts`; every block compiler now uses it for every interpolated attribute.

3. **`SignatureService::create` filter ordering let `data_before_save` hijack ownership (CRITICAL).** `$prepared['user_id'] = $user_id` ran BEFORE `apply_filters('imgsig/signature/data_before_save', …)`, so a third-party plugin (or a future internal bug) could overwrite `user_id` and silently re-assign ownership of a fresh row to another user. Now sets `user_id` AFTER the filter, with an `unset()` to strip any listener-injected value first.

4. **`RateLimitStore::increment` was non-atomic (CRITICAL on hosts with persistent object cache).** Read-modify-write through `get_transient` → `+1` → `set_transient`. Two concurrent requests both observed `count=N` and both wrote `N+1`, advancing the counter by 1 instead of 2. Defeats `upload` (10/min) and `signatures_create` (30/hr) limits. Fixed for hosts with a persistent object cache via atomic `wp_cache_incr()` (Redis Object Cache, Memcached, APCu); transient mirror still written for back-compat with code paths that use `get()`. Documented limitation: hosts WITHOUT an external object cache still race — separate hardening exercise.

5. **`UploadController::finalize` lacked rate-limit + trusted client metadata (HIGH).** The `init` and `direct` paths were rate-limited (10/min), but `finalize` was wide open — an attacker could spam thousands of HEAD + DB-INSERT cycles. Added the same `RL_ACTION` check. Also added a positive `size_bytes` validation (reject 0 or > max).

6. **`S3Driver::verify_object_exists` accepted 3xx as "exists" (HIGH).** S3 misconfiguration / hostile DNS / redirect to an error page would still register the row. Now restricted to 200 / 204 only — combined with `redirection => 0` in the request layer, 3xx is meaningless.

7. **`JsonSchemaValidator` had no block-type allowlist (HIGH).** A block with `type:"system_command"` would persist successfully, polluting the DB and possibly being trusted by third-party renderers. Added `KNOWN_BLOCK_TYPES` covering all 14 shipped block types, with new `imgsig/schema/allowed_block_types` filter for extensions.

8. **Storage credentials option was autoloaded (HIGH).** `update_option(OPTION_CONFIG, $encoded)` used the default `autoload = true`, loading the encrypted S3 credentials blob into the `alloptions` cache on every page load. Now passes `false`.

### Editor correctness

9. **`block.visible === false` was ignored at compile time (CRITICAL).** The Layers panel "eye" toggle visually faded the block but the export still included it. User reports flagged this as "I hid my disclaimer and the recipient still saw it". `compile.ts` and `container/definition.tsx` both now skip blocks where `visible === false`. Hidden children inside a Container are filtered before the half-split so the layout doesn't reflow with empty cells. SortableBlock canvas opacity also drops to 0.35 when hidden.

10. **Undo / redo collapsed to single-step (CRITICAL).** Topbar Undo/Redo and the Cmd-Z keyboard shortcut both called `setSchema(previous)`, which clears the history stack — so one Undo wiped the redo stack and Redo became permanently disabled. New `replaceSchemaForHistory()` action preserves both history stacks AND `hasUserEdited` (undo IS a user edit, autosave should persist it). Topbar + keyboard shortcut both updated.

11. **`moveBlock` corrupted the schema for nested blocks (CRITICAL).** Only walked top-level `state.schema.blocks`. Dragging a block from inside a Container produced one of: silent no-op (source not found), or `splice(-1, 1)` removing the LAST top-level block. `insertBlockBefore` / `insertBlockAfter` / `duplicateBlock` had the same flat-only bug. All four now use `findParentAndIndex` to walk container children.

12. **Container clone re-used child ids (HIGH).** Duplicating a container produced children with ids identical to the original's children, breaking React keys, dnd-kit, and selection. New `reidNestedBlocks()` helper recursively re-stamps every nested id during duplication.

13. **Campaign banner re-rolled on every keystroke (HIGH).** `Math.random()` inside `appendBannerCampaign()` was called from a `useMemo` keyed on `[modal, schema]`, so any edit produced a fresh banner pick. The user clicked "Copy HTML", then "Copy HTML" again, and silently got a different banner. Now picks once per page-load and reuses; rotation still happens between sessions / reloads.

14. **`useSelectionStore()` non-selector destructure caused whole-canvas re-renders (HIGH).** `SortableBlock` and `LayersPanel` both destructured the whole store instead of using granular selectors; every selection / hover change re-rendered every SortableBlock + LayerRow on the canvas, making drag stutter and Tiptap typing feel laggy. Both files now use individual selectors per CLAUDE.md §6.4.

15. **Cmd-S in a focused input fell through to the browser's Save Page As (MEDIUM).** The early-bail on input focus ran BEFORE the Cmd-S handler, so typing in the Name input and pressing Cmd-S triggered the browser's native dialog instead of `persistence.saveNow()`. Cmd-S now handled before the input-focus bail.

16. **Toaster timer leak on manual dismiss (LOW).** Auto-dismiss `setTimeout` ids were not tracked; clicking the X to dismiss a toast left the timer pending, which fired later and called `dismiss(id)` on a missing entry. Per-toast timer Map cleared on manual dismiss.

### Build / lifecycle / housekeeping

17. **Uninstaller leaked three options (HIGH).** `imgsig_brand_palette`, `imgsig_compliance_footer`, `imgsig_banner_campaigns` (all added in 1.0.13 / 1.0.15) were never on the `OPTIONS` constant, so they survived plugin removal. Added to the explicit list AND added a safety-net SQL sweep that DELETEs every remaining `imgsig_*` row from `wp_options` so any future option a patch forgets to declare gets cleaned up.

18. **`.gitignore` swallowed the Vite manifest (HIGH).** `.vite/` matched `build/.vite/` anywhere in the tree, so `build/.vite/manifest.json` (the source of truth for `ManifestReader`) could not be committed. The `ManifestReader` fallback to `editor.js` / `admin.js` was a dead path because Vite always emits hashed filenames — a build without a committed manifest 404'd in production. Added `!build/.vite/` and `!build/.vite/manifest.json` exceptions.

19. **`ManifestReader` fallback was a lie (HIGH).** Returned `editor.js` / `admin.js` when manifest was missing — those URLs don't exist in the build output. Now returns empty string and queues an admin notice ("build manifest missing — re-build the plugin or re-install from a fresh ZIP"). Asset enqueuers refuse to emit a dead `<script>` URL when the manifest can't resolve the entry.

### Defensive UX

20. **Admin pages didn't validate API response shape (MEDIUM).** `SignaturesPage` and `TemplatesPage` cast the response to an array. If the server ever returned a different shape (proxy mangling, future paginated envelope), `items.filter(...)` would throw a confusing "filter is not a function". Both pages now `Array.isArray()`-check and surface a flash banner asking the user to reload.

### Tests added

- `tests/js/compiler/visibility.test.ts` — three regression tests for `block.visible === false` skipping at the top level and inside Containers, plus default-visible behaviour.
- `tests/js/stores/nested-move.test.ts` — four regression tests for `insertBlockAfter`, `moveBlock`, missing-target safety, and `duplicateBlock` on nested blocks.

### Internal

- Editor bundle: 681 KB → 683 KB (gzip 213 KB → 213.47 KB). Negligible — the new escapeAttr helper + sanitise call sites add only a few hundred bytes against the 600 KB target.
- All 30 vitest cases pass (was 23). All TypeScript compiles cleanly under strict mode.
- Plugin version bumped to 1.0.25. After upgrading, hard-refresh the editor to invalidate any cached `editor.[hash].js` — the version pill in the topbar will tell you if the bundle and plugin agree.

## [1.0.24] — 2026-05-02

### Fixed — The `Saved · HH:MM` lie (the headline 1.0.23 bug)

User reported: "no guarda nada ni signatures ni colores del menu de branding en settings". Root cause for the signature half:

The persistence engine's autosave loop was calling `markSaved()` even when no network call had happened. Concretely, on a brand-new signature the user typed something in the topbar Name field. That fired `persistence.scheduleSave()` which set `dirty = true` and armed the 1500ms debounce timer. When the timer fired, `performSave(false)` ran. Inside the loop:

1. `this.dirty = false` (drain at the top of the iteration).
2. `markSaving()` fired → topbar shows "Saving…".
3. `signatureId === 0` AND `schema.blocks.length === 0` → empty-blocks guard hit → `continue`.
4. Loop checked `while (this.dirty)` — now false because of step 1 — and exited.
5. `markSaved()` fired unconditionally on loop exit → topbar showed "Saved · HH:MM" with a fresh timestamp.

The user thought the signature had been saved (the topbar said so), navigated back to the listing, and found nothing. **No POST ever went out.** This had been latent since 1.0.20 and the 1.0.22 / 1.0.23 fixes added more layers around it without addressing the false-positive `markSaved()`.

Three complementary changes:

1. **`wroteAtLeastOnce` flag in `performSave()`.** Tracks whether the loop body actually completed a POST or PATCH. `markSaved()` only fires when the flag is true. When the loop drains via the empty-blocks guard with no network call, we instead call the new `markDrainedNoOp()` action that flips `isSaving` / `isDirty` to false WITHOUT updating `lastSavedAt`. The Save button shows "Save" (idle) instead of the misleading "Saved · HH:MM".

2. **Empty-blocks guard moved ahead of the dirty drain.** The guard now runs BEFORE `dirty = false` and BEFORE `markSaving()`, so a "save attempt with nothing to save" doesn't even flash the spinner. The next real schema mutation will set `dirty = true` again and the next iteration POSTs the whole thing.

3. **Defensive `setSchema` validation in `useLoadSignature`.** The previous `typeof === 'object'` check let through arrays (`Signature::to_array()` falls back to `[]` when the stored `json_content` blob can't be decoded — a bare `[]` would crash the canvas because `schema.blocks` and `schema.canvas` are undefined). The check now requires an object that has a `schema_version` field AND a `blocks` array, with an info-level toast surfaced when the row is unusable so the user knows to start fresh.

### Fixed — Branding palette save: WAF-stripped PATCH + array-key normalisation

User reported branding colours in Settings were not persisting either. Three complementary defences:

1. **`PATCH` accepted via `WP_REST_Server::EDITABLE`.** The `/admin/site-settings`, `/signatures/:id`, `/templates/:id`, and `/admin/storage` routes now register `WP_REST_Server::EDITABLE` (= `POST | PUT | PATCH`) instead of just `'PATCH'`. Some shared-hosting WAFs (LiteSpeed default profile, mod_security CRS, certain Cloudflare configs) silently strip PATCH at the proxy layer — the request never reached WordPress and "Save" silently noopped. The frontend keeps using PATCH; the broader allowlist is a safety net so hosts that block PATCH can still receive the same logical edit via POST.

2. **Array-key-normalised round-trip comparison.** The brand-palette persist verification was using strict `!==` between arrays. Some object-cache backends (Redis Object Cache with igbinary, certain msgpack adapters) coerce numeric array keys to strings during serialise / deserialise, so a strict comparison between `[0=>'#fff']` and `['0'=>'#fff']` would report "persistence failed" even though the data round-tripped. Switched to `array_values($expected) !== array_values($current)` — same correctness guarantee, no false negatives.

3. **`BrandingTab` validates the response shape.** If the server returns a 200 without a `brand_palette` array (proxy mangled the response, alternative response shape from a filter), the UI now surfaces an error banner instead of silently overwriting `palette` with `undefined`. Length-mismatch between sent vs. readback (sanitisation rejected an entry) also surfaces an error so the user knows which colours actually landed.

### Added

- **`tests/js/services/persistence.test.ts`** — three regression tests pinning the contract: autosave on an empty signature drains dirty without setting `lastSavedAt`, a non-empty schema POSTs and updates `lastSavedAt`, and `saveNow()` POSTs even on an empty schema (manual-save path).
- New `markDrainedNoOp()` action on `persistenceStore` for the no-op drain semantics. Documented in the store's interface so future callers don't reach for `markSaved()` by accident.

### Internal

- Editor bundle: 681 KB → 681 KB (gzip 213 KB → 212.62 KB). One new conditional path in the engine; the `markSaved` call is just guarded.
- Plugin version bumped to 1.0.24. After upgrading, hard-refresh the editor (`Ctrl/Cmd + Shift + R`) to invalidate any cached `editor.[hash].js` — the version pill will tell you if the bundle and plugin agree.

## [1.0.23] — 2026-05-02

### Fixed — Manual Save rejecting non-empty canvases

User reported: "no deja guardar ahora, coloco y edito contenido y sale 'Nothing to save yet — add a block first.'"

The empty-blocks guard added in 1.0.22 to stop autosave from POSTing empty rows was also firing on the manual Save button. The two callers — debounced autosave and explicit Save click — were going through the same code path with the same guard, so a Save click that arrived while the engine's `dirty` flag was momentarily `false` (e.g. just after the in-flight autosave's POST returned but before the next mutation flipped it back) would short-circuit and surface "Nothing to save yet" even though the canvas had content.

Two complementary changes:

1. **`performSave(allowEmpty: boolean)` parameter.** The save loop's empty-blocks guard now reads:
   ```ts
   if (!allowEmpty && schema.blocks.length === 0) continue;
   ```
   Autosave (`scheduleSave`) calls `performSave(false)` — guard active, refuses to POST when there's nothing on the canvas, drains the dirty flag without creating a row. Manual save (`saveNow`) calls `performSave(true)` — guard bypassed, always POSTs. The user explicitly clicked Save: that's a deliberate choice, and the engine's job is to honour it, not to second-guess.

2. **`saveNow()` rewritten to handle overlapping saves correctly.** Previous logic could short-circuit on the intermediate `!dirty` state in the middle of an in-flight save:
   - Old: if a user clicked Save during the autosave's POST round trip, `saveNow()` would await the in-flight promise, see `!dirty` (the autosave had already drained it), and return `signatureId=0`.
   - New: await any in-flight save first; if it fully committed (`signatureId > 0 && !dirty`), return immediately with the assigned id; otherwise force `dirty = true` and run another iteration. The engine reads the latest schema/name/status inside the new iteration so any edits made during the in-flight POST land on disk.

3. **Topbar manual-save handler simplified.** The previous version checked the returned `signatureId` and conditionally showed "Nothing to save yet" when it came back as 0. That second-guessing is gone — the handler now shows a "Saved" toast unconditionally on completion (unless the engine surfaced its own error toast). The engine is the source of truth about whether a save happened; the UI shouldn't second-guess.

### Hardened — Branding palette persistence verification

User reported (still): "y en branding no guarda todavía colores, revisa todo tu proceso y vase de datos a ver por qué algo tan sencillo como guardar no te funciona". The 1.0.20 round-trip verification was already in place but the user was still seeing failures. Two reinforcements that should make the next debug session conclusive:

1. **Object-cache invalidation before readback.** `PATCH /admin/site-settings` now calls `wp_cache_delete` for each option key plus the `alloptions` cache before re-reading. Without this, an aggressive object cache (Redis, Memcached) could hand back the value our own `update_option` just primed in the cache layer — a tautology that would mask a real database write failure. Forcing a cache miss makes the readback an actual round trip to disk, which is what verification requires.

2. **`WP_DEBUG`-gated diagnostic log lines.** New `log_update()` helper records each `update_option` call with: option name, whether the value actually changed against the previous stored value, and `update_option`'s raw return value. This produces three distinct log statuses:
   - `WRITTEN` — value changed and DB write succeeded.
   - `NOOP`    — value identical to stored; `update_option` returned false but that's expected.
   - `FAILED`  — value changed but DB write returned false. Bug to find.

   The next time a user reports "the colours don't save", checking the WordPress error log will tell us which option got which status, which categorically distinguishes "the user is on a stale browser cache" from "WP rejected the write" from "the cache layer is hiding a write failure".

### Internal

- New private `log_update()` helper in `SiteSettingsController`. Static, only fires when `WP_DEBUG` is on, no performance impact in production.
- `performSave()` signature changed from `()` to `(allowEmpty: boolean)`. All call sites updated (`scheduleSave` passes `false`, `saveNow` passes `true`).
- `saveNow()` rewritten — no longer has the `dirty=false && id=0 → return 0` short-circuit that produced the false "Nothing to save yet".
- Editor bundle: 681 KB → 681 KB (gzip 213 KB). Identical size; only call-site changes inside the engine.

## [1.0.22] — 2026-05-02

### Fixed — Empty-row creation

User reported (with the cache-bust fix from 1.0.21 already in place): "deleted everything, created one signature, ended up with two empty rows in the listing". Two complementary guards now make it impossible for an empty signature to be POSTed by accident:

1. **`hasUserEdited` flag on the schemaStore.** Every mutation action (`addBlock`, `insertBlockBefore`, `updateBlock`, `deleteBlock`, `duplicateBlock`, `addChildToContainer`, `moveBlock`, `moveBlockUp`, `moveBlockDown`, `moveBlock`, `updateCanvas`, `setVariable`, `removeVariable`, `renameVariable`) flips it to `true` via the new `markEdited(state)` helper that subsumes the old `bumpUpdatedAt`. `setSchema()` clears it because loading is not editing. `useAutosave` gates its `persistence.scheduleSave()` call on this flag, so any indirect schema reference change (template apply, undo replay, useLoadSignature setSchema, future side-effects we haven't predicted) doesn't translate into a POST.

2. **Engine-side guard in `performSave()`.** Even with `hasUserEdited` working, the topbar Name input legitimately calls `persistence.scheduleSave()` directly — a name tweak is a real edit. But it shouldn't create a row whose `json_content.blocks` is empty. The save loop now `continue`s out of the iteration when `signatureId === 0` AND `schema.blocks.length === 0`, draining `dirty` without making the POST. The first time the user adds an actual block, the next iteration goes through normally.

### Added — Name + Status in the editor topbar

Reported as: "no tiene donde editar el nombre de la firma ni cambiar el estado". The static "Imagina Signatures" label is replaced with two inline controls:

- **Name input** — text field, max 120 chars, inherits the topbar's heading typography. Default placeholder "Untitled signature". On focus it gets a subtle border so the user knows it's editable. On change, writes to `persistenceStore.signatureName` + calls `persistence.scheduleSave()`.
- **Status dropdown** — three options (Draft amber, Ready emerald, Archived grey), rendered as a colour-coded pill that visually doubles as a status badge. Same write-through autosave path as the name input.

Loaded signatures populate both fields from the server response (`useLoadSignature` calls a new `hydrateRowMeta({name, status})` action). The save engine reads both at every PATCH/POST, so changes to either are persisted on the next autosave.

### Internal

- New `markEdited(state)` helper in schemaStore replaces the old `bumpUpdatedAt(schema)` helper. Single touchpoint that bumps the timestamp AND flips the dirty flag.
- `persistenceStore` gained `signatureName`, `signatureStatus`, `setSignatureName`, `setSignatureStatus`, `hydrateRowMeta`. Type `SignatureStatus` exported.
- Editor bundle: 679 KB → 681 KB (gzip 212 KB → 213 KB).

## [1.0.21] — 2026-05-01

### Fixed — The reason past fixes appeared not to land

User reported that several fixes shipped over the prior weeks "didn't seem to do anything" after upgrading the plugin. Root cause investigated: the build pipeline emitted entry files without content hashes in the filename (`editor.js`, `admin.js`). Browser, CDN, and page-cache layers cached those URLs aggressively and ignored WordPress's `?ver=` query parameter. Result: the plugin's PHP files updated correctly on disk, but the browser kept executing the previous release's JavaScript.

Two complementary fixes:

- **Hashed filenames + Vite manifest.** `vite.config.ts` now uses `entryFileNames: '[name].[hash].js'` and emits `build/.vite/manifest.json`. The hash is content-derived — every release with a non-trivial code change ships completely different URLs. New `src/Admin/ManifestReader.php` resolves the entry's source-tree path (`assets/editor/src/main.tsx` etc.) to its current hashed output. Both `AdminAssetEnqueuer` and `EditorAssetEnqueuer` ask the reader for the JS + CSS filenames at request time. No cache layer keying on URL can serve a stale bundle, because the URL itself is brand new.

- **Build-time / runtime version reconciliation.** Vite reads `IMGSIG_VERSION` from `imagina-signatures.php` at build time (small regex inside `vite.config.ts`) and exposes it as `__BUNDLE_VERSION__` via the `define` config. The PHP bootstrap injects the request-time `IMGSIG_VERSION` as `IMGSIG_EDITOR_CONFIG.pluginVersion`. The topbar's version pill now compares both:
  - Match → quiet grey `v1.0.21`.
  - Mismatch → red **clickable** "stale bundle" pill: `v1.0.20 → 1.0.21 ↻`. Click hard-refreshes with a unique `imgsig_cache_bust=<timestamp>` query string. The next time the user thinks an upgrade didn't take, the editor tells them directly instead of leaving them guessing.

### Internal

- `scripts/build-zip.sh` had `--exclude='.vite'` which would have excluded the manifest from the distribution ZIP. Removed.
- Editor bundle: 678 KB → 679 KB (gzip 212 KB). Slightly different filename encoding, same content size.

## [1.0.20] — 2026-05-01

### Changed — Persistence engine rewritten from scratch

After multiple iterative bug fixes (1.0.7, 1.0.8, 1.0.19), the `persistenceEngine.ts` design — which coalesced saves via a chain of `.finally(scheduleAutosave)` callbacks — kept producing edge-case races. Symptoms reported by the user: a single new signature would create two empty rows in the listing; edits made during a quick navigation would silently drop. The old engine is **deleted**.

The new `assets/editor/src/services/persistence.ts` uses a different model that's correct by construction:

- **One save at a time.** A single `inFlight: Promise<void> | null`. While a save is running, no other save can start.
- **Self-coalescing internal loop.** The save body is `while (dirty) { dirty = false; await save(); }`. Any change that lands during a save iteration sets `dirty = true` and is picked up on the next iteration of the SAME loop. No promise chains.
- **`saveNow()` is just `clearTimeout + performSave + await`.** If `performSave` is already running, `saveNow` awaits it. The in-flight loop will see `dirty = true` and run another iteration before exiting.
- **Empty-schema POST refused.** If the user clicks Save with nothing edited and no signature id yet, `saveNow` returns `0` without POSTing. That path is what produced the "two empty rows" symptom in earlier versions.

Same public surface as before (`initialize`, `resetToNew`, `scheduleSave`, `saveNow`, `hasPending`) — only the internals changed. `useAutosave`, `useLoadSignature`, `Topbar`, `useKeyboardShortcuts`, and the back-arrow click handler were all updated to import from `'@/services/persistence'`.

### Fixed — Branding palette save not persisting

Reported as: "tampoco en los ajustes del plugin guarda los cambios de color en branding". Two changes:

1. **Storage format**. Brand palette + banner campaigns were being stored as JSON-encoded strings (`update_option(OPT, wp_json_encode($value), false)`). That detour adds an encode/decode layer for no benefit and made silent corruption invisible. Switched to native PHP arrays — `update_option` runs `maybe_serialize` automatically. Compliance footer was always stored as a native array; this aligns the three options. Readers stay back-compat with legacy JSON-string values from 1.0.13–1.0.19, and the next write normalises to native.
2. **Round-trip verification**. After `update_option` runs in `PATCH /admin/site-settings`, the controller re-reads the option and compares it against what the client sent. If they differ (silent `update_option` failure, conflicting filter, broken object cache), the endpoint returns a 500 with `{sent, readback}` payload instead of the misleading "Saved" toast — so the next time something silently fails, the user sees an actionable error.

### Internal

- Editor bundle: 679 KB → 678 KB (gzip 211 KB) — slightly smaller because the new engine has less code than the old one.
- Plugin version pill in the topbar bumped to `v1.0.20`. After upgrading, hard-refresh (Ctrl/Cmd + Shift + R) to invalidate cached `editor.js`.

## [1.0.19] — 2026-05-01

### Fixed

- **Persistence race that ate the user's most recent edits.** Reported as: "guardé una de las firmas y me generó otra cuando regresé al listado, y cuando volví a entrar estaba vacía". Reproducible flow:
  1. User opens a fresh signature (`?id=0`).
  2. Adds Block A → eager-first POST goes out and starts returning (200–500 ms latency).
  3. **While that POST is in flight**, adds Block B → `runSave()` hits the `inFlight !== null` guard and chains `this.inFlight.finally(() => this.scheduleAutosave())` — so the second save is queued to fire AFTER the POST settles.
  4. User clicks the back-arrow → `flushNow()` awaits the in-flight POST, then exits.
  5. The promise settles in this order: IIFE's internal `finally` clears `this.inFlight = null` → externally-attached `.finally(scheduleAutosave)` runs → schedules a 1500 ms timer for Block B's PATCH → `flushNow`'s `while (this.inFlight)` loop sees `null` and exits → page navigates → 1500 ms timer is cancelled by page unload → **Block B is never written**.
  6. User returns to listing, sees signature #42 with only Block A. Re-enters → looks empty (or close to it, depending on which edits were in flight when they navigated).

  Fix: `flushNow()` now loops until both `pendingTimer` AND `inFlight` are clear, with a 5-iteration safety cap. After each `await this.inFlight`, the externally-attached `.finally` callbacks have already run and may have set a new `pendingTimer` — the loop catches it, fires the save immediately, awaits, and re-checks.

### Added

- **Manual Save button** in the topbar (right side, next to the back-arrow status was previously). Five visual states picked in priority order:
  1. `Saving…` with a spinning loader, disabled.
  2. `Retry save` in red when the last save errored.
  3. `Save` in accent blue when the document is dirty.
  4. `Saved · 14:32` in subtle emerald with a checkmark + last-save timestamp.
  5. `Save` in outline when the document has never been saved yet.

  Click runs `persistenceEngine.saveNow()` — a new public method that forces `markDirty` + `flushNow` + (if no save fired) one more pass + awaits the whole chain. Resolves with the assigned signature ID so the topbar can show a "Saved" toast for confirmation. `Cmd/Ctrl + S` already triggered this path since 1.0.8 — now it's also a visible button.

- **First-save toast announces the assigned signature ID.** When a brand-new signature's first POST returns successfully, the engine fires a `Saved as signature #42` success toast. Concrete confirmation that a row was created — eliminates the "did the autosave actually fire?" anxiety.

- **Plugin version pill** in the topbar's brand area (`v1.0.19` as a small uppercase chip). If the editor displays the wrong version after a plugin upgrade, the browser is serving cached JS / CSS — hard-refresh (`Ctrl/Cmd + Shift + R`) to invalidate. Worth keeping permanently as a debugging aid.

### Changed

- Editor bundle: 676 KB → 679 KB (gzip 210 KB → 212 KB) — under the 600 KB gzip target.

## [1.0.18] — 2026-05-01

### Fixed

- **Button block invisible in non-Outlook clients.** Reported as "no se ve el bloque de botón en algunas vistas previas." The Button block compiles to a downlevel-revealed conditional comment for non-Outlook clients:

  ```html
  <!--[if !mso]><!--><a href="…">Book</a><!--<![endif]-->
  ```

  The pair `<!--[if !mso]><!-->` … `<!--<![endif]-->` is mandatory: the inner `<!-->` ends the comment in non-Outlook so the `<a>` becomes visible, and the closing `<!--<![endif]-->` re-opens a comment in non-Outlook just to terminate the Outlook conditional. The minifier in `core/compiler/minify.ts` only protected comments that **opened** with `<!--[if`, so it stripped the `<!--<![endif]-->` closer (which opens with `<!--<`), leaving an orphaned `<!--[if !mso]>` that swallowed everything after it as one long unterminated comment in non-Outlook clients. The button — and anything that came after it — disappeared from the multi-device preview, "Copy visual" paste, and any non-Outlook email client.

  Same root cause hit the `static_fallback_url` `<img>` swap shipped in 1.0.16 (Image / Banner blocks with GIF fallback for old Outlook).

  Fix: minifier now extracts every conditional comment block (matched from `<!--[if …]>` to the corresponding `<![endif]-->`) into a placeholder before stripping plain comments, then restores the blocks verbatim. Both downlevel-hidden (`<!--[if mso]>…<![endif]-->`) and downlevel-revealed forms survive intact.

### Added

- `tests/js/compiler/minify.test.ts` — seven regression tests covering plain-comment stripping, both conditional comment forms, the full Button compile-output roundtrip, whitespace collapse rules, and the two-siblings-must-not-merge case.

## [1.0.17] — 2026-05-01

### Added

- **"Copy visual" button** in the Export modal. Copies the rendered signature with a `text/html` MIME type so the OS clipboard carries rich content — pasting into a rich-text composer (Gmail compose, Outlook signature box, Apple Mail compose, Word, anywhere with a `contenteditable`) renders the signature visually instead of dumping the source. The use case is the inverse of "Copy HTML": a lot of webmail platforms don't expose an HTML / source-code mode in their signature settings, only a rich-text editor — those refuse a raw HTML paste and would render `<table>...` as literal text. "Copy visual" works there.
- New `assets/editor/src/utils/clipboard.ts` with two helpers:
  - `copyText(text)` — `navigator.clipboard.writeText` with a textarea + `execCommand('copy')` fallback for old browsers / restricted iframe contexts. Used by "Copy HTML".
  - `copyRichHtml(html)` — `navigator.clipboard.write([new ClipboardItem({ 'text/html': blob, 'text/plain': blob })])` for the modern path; falls back to rendering the HTML into a hidden `contenteditable`, selecting it, and `execCommand('copy')` so the OS captures the rich selection. Both MIME types are written so a recipient who pastes into a plain-text field still gets readable content (a stripped-tags fallback derived from the HTML).

### Changed

- Per-client install tabs now flag which copy mode the steps assume via a small uppercase pill next to the deep-link button (`Use Copy visual` for Gmail / Outlook / Apple Mail; `Use Download .html` for Thunderbird, whose file-attached signature flow needs the raw HTML on disk). Each step list was rewritten so the first step explicitly says "Press Copy visual above" / "Press Download .html above" — no ambiguity about which of the four header buttons to start with.
- Editor bundle: 674 KB → 676 KB (gzip 210 KB) — under the 600 KB gzip target.

## [1.0.16] — 2026-05-01

### Added — Track 5 (alternative path): install flow + GIF polish

OAuth deploy (Track 5.C2 in the original roadmap) was reconsidered and replaced with a polished copy-and-install flow. OAuth requires every WP admin to register a Google Cloud project + an Azure AD app (≈1h each), then their end users' IT departments to whitelist those apps for corporate accounts — which most enterprise IT departments simply refuse. Google's "sensitive scopes" verification adds 4–8 weeks before unverified-app warnings disappear. Copy-and-install covers 95%+ of installations (per HiHello / MySignature usage data) without any of that overhead, so we're doing that path right instead.

- **ExportModal redesigned**. Three primary actions in a single header row: **Copy HTML** (the existing flow, now with bigger affordance + green "Copied!" state), **Send to my email** (new), **Download .html** (existing). Below: per-client install tabs.
- **Send to my email**. New `POST /signatures/test-send` REST endpoint that takes the compiled HTML in the request body and dispatches via `wp_mail` to the current WP user's own `user_email` only — never accepts an arbitrary `to` address, so the endpoint can't be turned into a spam channel by a compromised account. Rate-limited at 6 sends per hour per user. The body wraps the signature in a tiny intro shell that explains what the recipient is looking at.
- **Per-client install tabs** (Gmail / Outlook Web / Outlook Desktop / Apple Mail / Thunderbird). Each tab shows a deep-link button — `https://mail.google.com/mail/u/0/#settings/general` for Gmail, `https://outlook.live.com/mail/0/options/mail/messageContent` for Outlook Web — that opens the client's signature settings screen directly so the user doesn't have to dig through menus. Below the deep-link, 5 numbered paste-here steps tuned per client (the Apple Mail steps mention the "Always match my default message font" gotcha; the Thunderbird steps explain the "attach signature from a file" workflow because Thunderbird's HTML signature support is awkward).

### Added — GIF polish

GIFs already worked as image URLs in any image-accepting block (Image, Avatar, Banner, banner campaigns) because they're just `<img src="…">`. This release adds the polish around them:

- **`static_fallback_url`** field on `ImageBlock` and `BannerBlock`. Only surfaces in the property panel when the current `src` looks like a GIF (extension sniff after stripping query string). When set, the compile pipeline emits the standard `<!--[if mso]>` conditional swap so Outlook 2007–2019 — which freezes animated GIFs on the first frame, often a transparent placeholder — shows the static PNG instead, while every modern client (Gmail, Apple Mail, Outlook 365) keeps the animated original.
- **Cropper warning**. `ImageCropperModal` now detects a GIF source and shows an amber warning above the apply button: cropping renders the chosen region onto a canvas and exports as PNG, which silently kills the animation. The warning gives the user a chance to cancel and resize the GIF in another tool first.
- New exported helpers `isAnimatedGif(src)` and `withOutlookFallback(...)` from `core/blocks/image/definition.tsx` so the Banner block reuses the same conditional-swap markup as Image. (Future: extend banner campaigns and Avatar with the same fallback, deferred until a user actually files for it.)

### Changed

- Editor bundle: 664 KB → 674 KB (gzip 207 → 210 KB) — under the 600 KB gzip target.

## [1.0.15] — 2026-05-01

### Added — Track 4: banner campaigns with rotation + scheduling

- **Site-wide banner campaigns**. New option `imgsig_banner_campaigns` storing up to 50 campaigns. Each campaign is a strict shape: `id` / `name` / `enabled` / `image_url` / `link_url` / `alt` / `width` / `start_date` / `end_date`. URLs are `esc_url_raw`'d, dates accept `YYYY-MM-DD` only (regex-validated to keep date arithmetic simple), width is clamped to 100–800px.
- **Random rotation in the compile pipeline**. `appendBannerCampaign()` reads the editor bootstrap's `bannerCampaigns` (already filtered to active by the server), picks one at random with `Math.random()`, and inserts it as a new `<tr><td>` row inside the outer email-shell table — so the banner inherits the canvas width and centring without breaking the existing layout. Re-running `compileSignature()` re-runs the pick, so each export cycles through active banners. Position: between the user's signature content and the compliance footer (the footer always wants to be the last thing the recipient sees).
- **Server-side scheduling**. New static `SiteSettingsController::active_banner_campaigns()` returns only campaigns that are enabled AND inside their date window (or have no window) AND have a non-empty image URL. Compared against `current_time( 'Y-m-d' )` so the timezone matches the site's. The compiler never has to know about scheduling — the editor bootstrap pre-filters.
- **Admin Settings → Campaigns tab**. Fourth tab in the Settings page. Per-campaign card with: status pill (Active green / Scheduled amber / Expired grey / Disabled grey), inline name + enabled toggle, image URL / link URL / alt / width fields, start / end date pickers, and a live preview of the banner. Add / remove / save-all in bulk via a single "Save campaigns" button — admins can tune multiple entries without one PATCH per keystroke.

### Changed

- `SiteSettingsController::current_settings()` now returns `banner_campaigns` (full list, for admin) alongside the existing `brand_palette` and `compliance_footer`.
- `EditorAssetEnqueuer` injects only the `active_banner_campaigns()` slice; `AdminAssetEnqueuer` injects the full list (admin needs disabled / scheduled / expired entries to edit them).
- Editor `compileSignature()` runs `appendBannerCampaign()` BEFORE `appendComplianceFooter()` so visually banner sits above the disclaimer.

## [1.0.14] — 2026-05-01

### Added — Track 3 (round 2): role-scoped templates + bulk apply

- **Templates por rol**. New `visible_to_roles` column on `imgsig_templates` (`VARCHAR(500) NULL`, comma-separated WP role slugs). Empty / NULL = visible to everyone with `imgsig_use_signatures`; populated = only users with at least one matching role see the template in the editor's TemplatePicker. Admins with `imgsig_manage_templates` always see every template regardless of their own role membership. New schema migration `1.1.0` adds the column via dbDelta (idempotent — safe to re-run on already-migrated installs because dbDelta diffs against the live schema).
- **Bulk apply**. New `POST /admin/templates/:id/apply` endpoint accepting `scope` = `all` | `role:slug` | `users:1,2,3` and `skip_existing` (default `true`). Creates a new signature for each user in scope, seeded with the template's `json_content` and stamped with `template_id`. Does not modify existing signatures. `skip_existing` suppresses creating a duplicate row for any user that already has a signature with that `template_id` — re-running the same apply is safe and idempotent. New action `imgsig/template/bulk_applied` fires with the counts so other plugins can audit / notify.
- **Admin Templates UI**. Each card now shows a visibility chip (green "All roles" badge or up to 3 per-role accent chips, "+N" overflow) plus per-card **Edit** and **Apply** buttons (admin-only). The Edit modal exposes a Visible-to-roles field as a row of toggle chips (Administrator / Editor / Author / Contributor / Subscriber). The Apply modal walks the admin through scope selection (radio + dependent input) and shows a created / skipped / failed summary after the request lands.

### Changed

- `TemplatesController` constructor now also takes `SignatureService` + `SignatureRepository` (needed for bulk-apply's per-user signature creation + dedupe). DI wiring updated.
- `TemplatesController::index` filters by current user's roles for non-admins via the new `visible_to_roles` query arg on `TemplateRepository::list()`.
- `Template` model gains a `visible_to_roles: string[]` field that round-trips through the comma-separated DB column. Repository's `insert` / `update` write the new column; the service's `prepare_for_save` sanitises each slug with `sanitize_key` and dedupes.
- `SignatureRepository::user_has_signature_from_template(user_id, template_id)` — fast `COUNT(*)` used by bulk-apply to detect dupes without round-tripping all rows.

## [1.0.13] — 2026-05-01

### Added — Track 3 (round 1): WordPress-native team primitives

These three features rely on WP's native user / option model — none of them require a SaaS dependency or external directory sync, which is what Exclaimer / Newoldstamp charge for.

- **Auto-merge from `wp_users` / `wp_user_meta`**. Read-only `wp_*` system variables auto-populate from the current user's record (`display_name`, `user_email`, `first_name`, `last_name`, `user_url`). Injected into the editor bootstrap via a new `IMGSIG_EDITOR_CONFIG.systemVariables` field; the right-sidebar Variables editor surfaces them as locked rows above the user-defined ones (with a small lock icon and a copy-token affordance). The compile pipeline merges system variables with `schema.variables` at substitution time — user-defined variables win on key collision so anything the user types takes precedence. New filter `imgsig/editor/system_variables` lets host plugins expose custom `user_meta` keys (departments, employee IDs, internal phone extensions) without touching the core code.
- **Brand palette**. New site-wide option `imgsig_brand_palette`: up to 12 hex colours, normalised + deduped. Surfaces in every editor `ColorInput` as a row of small clickable swatches below the picker — single-click to apply. Edited in the admin Settings page's new Branding tab (live preview, hex input + native colour picker, "Use starter palette" shortcut for fresh installs).
- **Compliance footer**. New site-wide option `imgsig_compliance_footer` = `{ enabled: bool, html: string }`. When enabled, the compile pipeline appends the HTML inside the outer email-shell `<table>` so it inherits the same width / centring as the signature body. HTML is `wp_kses_post`-sanitised server-side (admin-only write cap, but defence-in-depth). Edited in the admin Settings page's new Compliance tab, with toggle + textarea + live preview + GDPR / CAN-SPAM starter templates.

### Changed

- New `SiteSettingsController` with `GET/PATCH /admin/site-settings`. Read access gated on `imgsig_use_signatures` (so the editor can fetch its own bootstrap), write gated on `imgsig_manage_storage`.
- Settings page is now tabbed (Storage / Branding / Compliance). The original Storage form moved into the first tab unchanged. Each tab owns its own data round-trip so a slow storage probe never blocks the branding tab.
- `EditorAssetEnqueuer` and `AdminAssetEnqueuer` now inject the site settings (palette + footer) into their respective bootstrap configs.
- Editor `compileSignature()` reads `getConfig().complianceFooter` and `getConfig().systemVariables` defensively (falls back gracefully when the bootstrap is missing — matters for tests / standalone preview).

## [1.0.12] — 2026-05-01

### Added — Track 2: visual polish

- **Image cropper**. New `ImageCropperModal` (wraps `react-easy-crop`, ~30KB) wired into both Image and Avatar property panels via a "Crop image" button. Avatar opens it locked to 1:1 with a round crop overlay; Image opens it free-aspect rectangular. The cropper renders the chosen region onto an offscreen canvas and writes a data URI back to the block's `src`. Old Outlook builds may strip data URIs — admins can still upload an external URL and paste it instead.
- **Template picker filtering**. The editor's `TemplatePicker` modal grew a search field that matches against name + description and a horizontal category-chip strip derived from the loaded templates so admin-added categories surface automatically. Templates carry a small uppercase category badge in their card. Per-row hover styling tightened.
- **Multi-device preview**. `PreviewModal` now exposes Desktop (720px) / Tablet (480px) / Mobile (360px) device presets that lock the iframe width so the user can see how the signature reflows at each breakpoint. The header gains: a payload-size pill that turns amber when the compiled HTML crosses Gmail's 102KB clipping threshold, and a collapsible compile-warnings panel that lists every issue the compiler flagged — missing alt / width / href, undefined `{{variables}}`, oversized images, etc.

### Changed

- Added `react-easy-crop` as a runtime dependency.
- Editor bundle: 631 KB → 663 KB (gzip 198 KB → 207 KB) — under the 600 KB gzip target.

## [1.0.11] — 2026-05-01

### Added — Track 1: premium feature parity round 1

Five additions that close the gap with HiHello / WiseStamp / Newoldstamp on the basic capability surface — none of them require a third-party SaaS or new external service.

- **QR Code block** (`type: 'qr_code'`). Encodes any string — URL, mailto:, tel:, full vCard — and renders as a base64 PNG `<img>` so the email payload is fully self-contained, no external CDN, no upload-on-save round trip. Custom foreground / background colours via an offscreen `<canvas>` because `qrcode-generator`'s built-in `createDataURL` is mono-colour only. ~5KB gzipped from the `qrcode-generator` dependency.
- **Banner block** (`type: 'banner'`). Promotional image with a click-through link. Different from the existing Image block in defaults (600px wide to match the canvas, 8px vertical padding, lives in the same Content category but with its own Megaphone icon) — gives admins a clear marketing surface without overloading Image.
- **vCard block** (`type: 'vcard'`). Renders a "Save my contact" link whose `href` is a `data:text/vcard;charset=utf-8;base64,…` URI built from the block's name / organization / title / email / phone / website fields. Strict RFC 6350 vCard 3.0 output (CRLF line endings, escaped delimiters, structured `N:` line). Recipients click → contact opens in Apple Contacts / Outlook / Google Contacts. data: URIs in `href` are widely supported (Gmail web/app, Apple Mail, Outlook 365, Thunderbird); old Outlook may strip them so admins can pair with a QR Code block carrying the same vCard string for full coverage.
- **"Save signature as template"** (admin-only). New topbar button visible to users holding `imgsig_manage_templates`. POSTs the current schema to `/templates` with user-supplied name / category / description. Closes the loop — admins can now seed real templates from the editor instead of creating empty shells from the admin Templates page.
- **Variables editor**. The schema's `variables: Record<string, string>` bag finally has a UI: sits in the right sidebar below Typography when nothing is selected. Add / rename / remove pairs, copy the `{{token}}` to clipboard, and the compiler substitutes `{{varname}}` → HTML-escaped value at the very end of the pipeline (post block-compile, before minify, so any string field — content, alt, href, label — gets resolved). Missing names ship as literal text and surface as compile warnings, so a typo can't silently delete content.

### Changed

- Added `qrcode-generator` (~5KB) as a runtime dependency. No external CDN; the lib is bundled into `editor.js`.
- Editor bundle: `editor.js` 587 KB → 631 KB (gzip 184 KB → 198 KB) — well under the 600 KB gzip target in CLAUDE.md §2.3.
- `schemaStore` gained `removeVariable(key)` and `renameVariable(old, new)` actions.

## [1.0.10] — 2026-05-01

### Added

- Container column widths are tunable. `ContainerBlock` gained an optional `left_width` field (percentage of the left column when `columns === 2`; right column is `100 - left_width`). Range 10–90, default 50, optional for back-compat — rows saved before this field default to an even split at render / compile time. Both the canvas Renderer and the email-safe `compile()` honour the value, so the WYSIWYG promise holds for nested columns too.
- Properties panel gets a Column-widths control with three modalities: a live preview bar (two strips sized to match the cells), a 10–90% range slider, and a row of preset buttons (1/4, 1/3, 1/2, 2/3, 3/4) for the common cases like a logo cell on the left + a content cell on the right.

## [1.0.9] — 2026-05-01

### Changed

- Layers panel is a real tree now. Top-level blocks render flat as before; Container children render indented under their parent. The previous flat-list version was walking only `schema.blocks`, which made column contents invisible there — you could see a Container row but had no way to inspect / reorder the blocks inside.
- Each row gets a small toolbar that fades in on hover: up / down chevrons (swap with sibling within the same parent — top-level reorders among top-level, container children reorder within their own column array), eye toggle for `block.visible`, trash for delete. Selection + hover behaviour is unchanged (click selects, hover highlights the canvas via `selectionStore`).
- `schemaStore` gained `moveBlockUp(id)` / `moveBlockDown(id)` actions that swap a block with its previous / next sibling. Backed by a new `findParentAndIndex` helper that locates a block whether it lives at the top level or inside a Container, so nested reorders just work without the caller knowing about parents.

## [1.0.8] — 2026-05-01

### Fixed

- Real persistence. The 1.0.7 autosave appeared to save (`Saved` status flashed) but work was lost when returning to the listing. The bug wasn't the request itself — it was timing. Two failure modes:
  1. **First-save race**: when the user added a block and clicked the back-arrow inside the 1500ms debounce window, the page navigated before the debounce fired. The POST never went out, no row was created.
  2. **In-flight abort**: if the user clicked back while the POST was in flight, the browser canceled the request as the page unloaded. Server may or may not have committed depending on how far the request got.

  Both are fixed by promoting the autosave into a real engine (`assets/editor/src/services/persistenceEngine.ts`) with three guarantees:
  - The very **first save fires eagerly**, not on debounce. The moment the user makes any edit on a brand-new signature, the POST goes out immediately. The row + URL update land before any navigation can race.
  - The **back-arrow now `await persistenceEngine.flushNow()`** before calling `window.location.href = ...`. Cancels the debounce timer, runs the pending save, and awaits any in-flight save. Navigation only happens after the server has acknowledged.
  - **`beforeunload`** triggers the browser's "leave / stay" dialog if anything is dirty / saving / pending — covers tab close, address-bar nav, browser back button.

  Subsequent saves still debounce 1500ms (unchanged). Concurrent edits during an in-flight save are coalesced via a `.finally(() => scheduleAutosave())` chain — never two parallel POSTs for the same draft.

- Stale `?id=` recovery. Opening the editor with `?id=N` for a deleted / non-existent signature would 404 the load and then PATCH-loop the same 404 on every autosave. `useLoadSignature` now calls `persistenceEngine.resetToNew()` on 404, which drops `?id=` from the URL and zeroes the in-memory id so the user's first edit creates a fresh row instead.

- Topbar surfaces save errors. Used to bounce back to "Saved" / "Unsaved" even when a save had failed — only the toast carried the error. Now shows red `Save failed — click Save to retry` until the next successful save.

### Added

- **Cmd/Ctrl + S** triggers a manual flush of any pending save. Useful when the user wants to confirm the current state is committed before navigating.

## [1.0.7] — 2026-04-30

### Fixed

- Persistence actually persists. The editor used to show "Saved" in the topbar after autosave but reloading the page brought back an empty editor. Two paired bugs were responsible:
  1. The editor never fetched an existing signature on open — `signatureId` from the bootstrap config was kept in `idRef` for autosave routing only, with no GET round-trip to populate the schema. New `useLoadSignature` hook fetches `/signatures/:id` on mount and replays `json_content` through `setSchema`.
  2. For a brand-new signature, the autosave POSTed and got back the new id, but the URL still said no id, so a reload created yet another fresh draft and the user's first edits were unreachable. Autosave now writes `?id=N` into the URL via `history.replaceState` after the first POST.
  Autosave gates on `persistenceStore.isLoaded` (new flag) so the load itself doesn't trigger a redundant PATCH round-trip; a `skipNextSave` ref handles the React effect-batching edge where `schema` and `isLoaded` change together.
- Restored the 1px border on the block library cards. The 1.0.6 button reset used the shorthand `border: 0`, which expands to `border-width: 0; border-style: none; border-color: medium`. Tailwind's `.border` utility only declares `border-width: 1px` and relies on preflight's universal `border-style: solid`, so the `border-style: none` from our shorthand made the cards' explicit borders invisible. Switched to longhand `border-width: 0` so `.border` (specificity 0,1,0 > our 0,0,1) can re-introduce a 1px width while preflight's solid style survives.

## [1.0.6] — 2026-04-30

### Changed

- The React editor no longer renders inside an iframe. Same migration we did for the admin in 1.0.5: a fixed-position `#imagina-editor-root` covers the viewport (`position: fixed; inset: 0; z-index: 99999;`), a new `EditorAssetEnqueuer` loads `editor.js` (with `type="module"`) only on the editor page hook suffix, and the editor's bootstrap `IMGSIG_EDITOR_CONFIG` is injected inline. Side effects of dropping the iframe: the Cloudflare beacon CSP block goes away (no per-iframe CSP), the `?token=...` URL in the browser address bar goes away (the iframe's REST route is gone), and the favicon.ico 404 goes away (no separate iframe document fetching one). Removed `EditorIframeController` + its container binding + its `/editor/iframe` REST route.
- Editor topbar icons bumped from 12–14px to 14–16px; tap targets from 24px to 28–32px. The brand pill, status text, Preview/Export buttons all picked up a tier of size to match.

### Fixed

- Native `<button>` border. Tailwind preflight ships `*, ::before, ::after { border-width: 0 }` (specificity 0,0,0). On some Chromium / Firefox builds the UA default `button { border: 2px outset buttonborder }` (specificity 0,0,1) keeps painting through even after the author universal rule lands. Defensive belt-and-suspenders: explicit reset declared on the element selector itself (`button, [type='button'], [type='submit'], [type='reset'] { border: 0; ... }`) so there's no specificity ambiguity. Confirmed in the built `editor.css` and `admin.css`.
- Container (2-column) block. Was a placeholder: children rendered as `[type]` text strings, `compile()` ignored children entirely, no UI to add or remove children. Now: children are real Blocks rendered through the registry, click-selectable for property editing (recursive `findBlockByIdDeep` in `schemaStore` so the right-sidebar `RightSidebar` finds nested blocks), the property panel exposes Add / Remove + a column-count toggle, and `compile()` recursively emits each child's email-safe HTML inside the right cell. Schema unchanged (flat `children: Block[]`, split visually for 2 columns).

### Removed

- `assets/editor/src/bridge/postMessageBridge.ts` — dead now that the editor isn't iframed and doesn't need a host bridge. The bridge file's `IncomingMessage` / `OutgoingMessage` types are gone with it; `AppConfig` stays in `bridge/types.ts` because that's still the bootstrap config shape.

## [1.0.5] — 2026-04-30

### Changed

- The wp-admin React app no longer renders inside an iframe. The 1.0.3 iframe was an attempt to firewall wp-admin's `forms.css` / `common.css` from bleeding into our React UI, but it was inconsistent with the rest of the Imagina plugin family — none of which use iframes for their admin surface. We now mount the React tree directly into a fixed-position `#imagina-admin-root` container that covers the viewport, and beat wp-admin's specificity with explicit higher-specificity resets in `assets/admin/src/styles/globals.css` (`#imagina-admin-root button` is 1,0,1 vs WP's `button` at 0,0,1). Asset loading is handled by a new `AdminAssetEnqueuer` that hooks `admin_enqueue_scripts`, only loads on our page hook suffixes, and rewrites the script tag to `type="module"` so the Vite ESM bundle resolves its shared chunk.
- Removed the now-unused `AdminAppController` REST endpoint and its container binding.

### Fixed

- Editor back-arrow actually navigates. It used to post a `request-close` message that no parent window listened for. The arrow now reads `signaturesUrl` from the bootstrap config (added on the PHP side) and sets `window.parent.location.href`, escaping the editor iframe back to the wp-admin signatures listing.
- "New template" button on the Templates page works. Previously it rendered with no `onClick`. Admins now get a modal (Name / Category / Description) that POSTs to `/templates` with an empty signature schema seed and prepends the created row to the list.

### Removed

- Dead `templates` tab branch in the editor's left sidebar — the `TABS` array only contained `blocks` and `layers`, so the conditional render was unreachable.
- `force-save` and `request-close` from the editor postMessage types — neither was produced or consumed end-to-end. `IncomingMessage` is left as a discriminated union with a placeholder so future signals (e.g., `force-save` on tab close) stay type-safe.

## [1.0.4] — 2026-04-30

### Fixed

- Native `<button>` elements rendered with the browser's default `border-width: 2px outset` because Tailwind's preflight (CSS reset) was disabled at the config level. The reset had been turned off back when the admin bundle was loaded directly inside wp-admin (preflight would have clobbered wp-admin's own UI). Now that 1.0.3 isolates the admin app inside its own iframe and the editor was always isolated, both bundles can ship the full preflight safely. Re-enabling it normalises every native control: buttons (`border: 0; background: transparent`), inputs / headings / lists / images / tables now read against a clean reset before our design tokens layer on top.

## [1.0.3] — 2026-04-30

### Changed

- Admin React app now mounts inside a same-origin iframe (served from a new token-protected `/admin/app` REST endpoint), mirroring the editor's iframe pattern. wp-admin's `forms.css` / `common.css` were applying default styles to native `<button>` and `<input>` elements that bled through Tailwind's scoped utilities and produced the heavy grey-bordered "WP buttons" inside our React UI. The iframe document loads only `admin.css`, so the React app paints clean.

### Added

- `AdminAppController` REST endpoint (`GET /imagina-signatures/v1/admin/app?token=...`) that mints / verifies short-lived tokens carrying `(user_id, page, expires)` and serves the bare HTML the iframe loads. Capability is enforced both at the wp-admin gate and at token verification, defense-in-depth same as the editor controller.

## [1.0.2] — 2026-04-30

### Added

- Layers panel inside the editor's left sidebar. Tab strip at the top toggles between Blocks (the library) and Layers (a flat tree of every block on the canvas). Each layer row shows the block icon + label + a short auto-derived snippet (first words of the text, image alt, etc.); clicking selects, hovering highlights, the eye icon flips `block.visible`.

### Changed

- Lighter shadow tokens on both the editor and admin bundles so cards / toolbars / panels read as floating rather than stamped.
- Softer block selection treatment: 1px solid accent ring with a subtle outer glow instead of the previous heavy 2px ring.
- BlockToolbar redesigned as a white pill with a soft drop shadow, no border, so it overlays the canvas without fighting the selection outline.
- Sidebar navigation items in the admin app are larger / more padded; signatures table rows have more breathing room (px-5 py-4) to match the Imagina Proposals reference.
- PropertyPanel no longer wraps non-Text block panels in an empty "Properties" collapsible section — the controls render as a flat list with consistent padding instead.

## [1.0.1] — 2026-04-30

### Fixed

- Editor and admin pages rendered blank because `<script src="...">` tags were missing `type="module"`. With Vite's per-entry chunk splitting, `editor.js` and `admin.js` import a shared bundle, which only works when the script tag is loaded as an ES module. Both PHP hosts now emit `type="module"`.

## [Unreleased]

### Added

- Initial public release scaffolding (Sprints 1–12).
- Core: PSR-4 autoloader, DI container, lifecycle (Activator / Deactivator / Uninstaller), schema migrator, capability installer.
- Storage: pluggable `StorageDriverInterface` with Media Library and S3-compatible drivers; SigV4 signer + S3Client + presigned URL builder; provider presets (Cloudflare R2, Bunny, S3, B2, Spaces, Wasabi, custom). Encryption service for credential storage.
- REST API: signatures CRUD, templates (open read / admin write), uploads (init / direct / finalize), storage admin, `/me`. Capability + ownership middleware, rate limiter.
- Editor: React 18 iframe app with dnd-kit drag-and-drop, Tiptap-based text editing on the email-safe whitelist, eleven block types (text, heading, image, avatar, divider, spacer, social_icons, contact_row, button_cta, disclaimer, container), undo/redo (50-deep), debounced autosave.
- Compiler: JSON → email-safe HTML pipeline (shell + Outlook fixes + minification + validation warnings).
- Templates: two seeded templates (`minimal-modern`, `corporate-classic`).
- Polish: error boundary, toast notifications, multi-client preview modal, export modal (Copy + Download).

### Known limitations

- Eight of ten templates from the spec roadmap still need to be authored before public release.
- Bullet-proof VML buttons for Outlook 2007–2019 are stubbed; the standard CSS button works in most clients.
- Nested drag-and-drop into containers ships in a follow-up.
- `POST /admin/storage/migrate` (cross-driver asset migration) is intentionally deferred — it needs a long-running task scheduler.
- Cross-client visual QA (real Outlook / Gmail / Apple Mail) is manual and pending.
