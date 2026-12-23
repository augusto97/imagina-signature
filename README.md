# Imagina Signatures — release branch

This branch hosts the installable plugin ZIPs. The `main` development branch and the active feature branches contain the source — this branch carries the built distribution artifacts only.

## Download

| Version | URL |
| ------- | --- |
| **Latest** | [imagina-signatures-latest.zip](imagina-signatures-latest.zip) |
| 1.3.3 | [imagina-signatures-1.3.3.zip](imagina-signatures-1.3.3.zip) |

Only the current release is kept on this branch; an older build can be rebuilt from the matching release commit on `main` (see below).

Direct raw URLs (suitable for `wget` / WP-CLI / pasting into WP's Plugins → Upload Plugin):

```
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-latest.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.33.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.32.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.31.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.30.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.29.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.28.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.27.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.26.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.25.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.23.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.22.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.21.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.20.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.19.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.18.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.17.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.16.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.15.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.14.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.13.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.12.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.11.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.10.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.9.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.8.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.7.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.6.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.5.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.4.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.3.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.2.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.1.zip
https://github.com/augusto97/imagina-signature/raw/release/imagina-signatures-1.0.0.zip
```

## Install

1. WordPress admin → **Plugins → Add New → Upload Plugin**.
2. Pick the ZIP, click **Install Now**, then **Activate**.
3. Find **Imagina Signatures** in the left sidebar.

The ZIP's top-level folder is always `imagina-signatures/` (no version suffix) so the WordPress plugin slug, text-domain, hooks, and options stay consistent across upgrades. Older WP installs that already have an `imagina-signatures/` folder will be cleanly overwritten on upload.

## Versioning

Strict [semver](https://semver.org/):

- **Major** (`x.0.0`) — breaking changes (DB schema rewrite, REST API contract change, hook signature change).
- **Minor** (`1.x.0`) — new features, no breaking changes.
- **Patch** (`1.0.x`) — bug fixes only.

Each release is committed here as `imagina-signatures-<x.y.z>.zip` (replacing the previous one), and `imagina-signatures-latest.zip` is the same build.

## Building locally

If you want to rebuild from source instead of downloading:

```bash
git clone https://github.com/augusto97/imagina-signature.git
cd imagina-signature
npm install
npm run build
composer install --no-dev
bash scripts/build-zip.sh
# Output: dist/imagina-signatures-<version>.zip
```

## Changelog

See [CHANGELOG.md](https://github.com/augusto97/imagina-signature/blob/main/CHANGELOG.md) on the development branch for the full per-release history.

### 1.3.3
Upgrading keeps the designs people changed: only signatures nobody touched get the improved templates. Includes everything in 1.3.2, which was withdrawn within the hour because its upgrade replaced those designs.

### 1.3.2 (withdrawn)
Urgent fixes; recommended for every site. **Security:** an email address someone sets for themselves must be approved on the Team page before their signature is sent to it in Gmail or Outlook, and employees can no longer bypass, delete or replace a company-managed signature. **Data:** templates stop copying their example job title, phone, links and photo into people's signatures (the upgrade removes the ones copied before), and blank fields are left out. **Email output:** all 48 templates fit phone screens, columns stack in Gmail and Apple Mail, right-to-left signatures, phone and WhatsApp links, QR codes with accents, icons in dark mode, and an Exchange rule without example data that fits 47 of the 48 designs.

### 1.3.1
**Fix for sites behind Cloudflare with Rocket Loader.** The public `/signatures/` page stayed blank ("IMGSIG_ADMIN_CONFIG is missing" and a Content-Security-Policy error in the console) because Rocket Loader re-creates scripts without their security nonce. Every script the plugin prints now opts out of Rocket Loader (`data-cfasync="false"`), so it can stay enabled for the rest of the site.

### 1.3.0
**Central management and deployment (roadmap Fase 2).** Deploy every employee's signature to Gmail (Google Workspace service account, authorised once by the administrator), to Outlook through a Microsoft 365 add-in (plus an Exchange mail-flow rule generator) or with a personal install link sent by email with reminders. Company-managed signatures: linked templates with block locks and employee modes, employee profile fields, groups / departments and CSV import. New Team console with each person's signature, HTML freshness and deployment status, bulk actions, in-browser recompilation of outdated signatures and editing on someone's behalf. Admin screens fixed (buttons had lost their styling) and Settings regrouped. Fully translated to Spanish. Upgrading from 1.2.0, 1.1.0 or 1.0.x migrates automatically on the next admin page load.

### 1.2.0
**Premium design (roadmap Fase 1).** Box styling for every block and containers with 1–4 columns; full typography inherited from the canvas; rich headings and disclaimers; new image, avatar, button, divider, banner, QR and vCard blocks; real hosted icons for social and contact blocks; company brand kit with `{{company_*}}` variables and live data on the canvas; asset library with in-browser image optimisation; 48 templates with a searchable gallery and a guided "Create your signature"; per-client export and install steps, realistic previews with dark mode, contrast and dark-logo checks. The server now keeps each signature's compiled HTML and every user has a primary signature (groundwork for central deployment). Fully translated to Spanish. Upgrading from 1.1.0 or 1.0.x migrates automatically on the next admin page load.

### 1.0.33
**Fixed: multi-column templates didn't appear after upgrading from 1.0.31.** Root cause: `register_activation_hook` only fires when the user clicks **Activate** in `wp-admin/plugins.php`. Replacing the plugin via "Upload Plugin → Replace current with uploaded" does NOT re-run the activation hook, so when 1.0.32 shipped with three new template JSON files + three new entries in `DefaultTemplatesSeeder::META`, the seeder never ran on existing installs and the templates never landed in `wp_imgsig_templates`. Fix: `Plugin::boot()` now compares the stored `imgsig_version` option against the current `IMGSIG_VERSION` constant on every page load and re-runs `Installer::install()` when stored < current. Every step inside is idempotent (dbDelta diffs the schema, role-cap adds are no-op when present, the seeder skips existing slugs, options use add_option which doesn't overwrite). Wrapped in try/catch so a failed upgrade logs to error_log without crashing the site. **After installing 1.0.33, the next admin page load will detect the upgrade and the three multi-column templates will appear in the Template Picker.**

### 1.0.32
**Duplicate primary button + 3 multi-column templates.** User asked for a Duplicate button next to Edit in the signatures listing (was hidden under the kebab "more" menu) — surfaced it as a primary ghost button between Edit and the kebab. Three new templates show off the 1.0.31 left/right cell schema: **`logo-left`** (25% logo cell + name / role / company / divider / contacts / socials right — exactly the 1-vs-N layout the user said was missing), **`avatar-pro`** (18% round avatar + name / role / contacts / socials right), and **`two-col-balanced`** (50/50 split: headline + tagline + divider on the left, company + contacts + Book-a-call CTA on the right). All three live in a new `multi-column` category. New regression test parameterised over the `templates/` directory compiles every shipped template through the full pipeline + asserts both cells render in `logo-left` so future drift in `compile()` fails CI. 54/54 vitest pass.

### 1.0.31
**Container columns: explicit left vs right + cell-aware drag-and-drop + Layers DnD.** User reported: "no tengo forma de seleccionar cuáles imágenes van a ir en el lado izquierdo y cuáles en el derecho" — the Container compile was splitting children via `Math.ceil(length/2)`, so a layout with 1 logo on the left + 4 contact rows on the right was impossible. Plus drag-and-drop didn't work into cells, and Layers had no drag at all. **Schema**: new `right_children: Block[]` field on `ContainerBlock`; `children` is now the LEFT cell of 2-col containers (and the only cell when 1-col). Migration walker rewrites legacy 2-col rows on load using the old half-by-half rule so the user sees the same layout they had before. **Renderer**: each cell is its own dnd-kit `useDroppable` zone wrapping a `SortableContext`. Empty cells render a "Drop blocks here" outline. **Canvas DnD**: drop a library card or canvas block onto a specific cell to land in that cell. New `container-cell:{id}:{left|right}` drop-target id; `findParentAndIndex` / `moveBlock` walk both cells so cross-cell drag works. **Layers DnD**: own `DndContext` independent of canvas; per-row drag handle (grip icon); container rows expose two cell drop zones (1 in 1-col mode); drop on a row → moveBlock after, drop on a cell zone → moveBlockToContainerCell. **Properties**: 2-col mode shows two side-by-side Left / Right subpanels with own Add buttons + child lists. Toggle 2→1 merges right_children back into children; 1→2 leaves everything in left cell. 8 new regression tests; 40/40 vitest pass.

### 1.0.30 (hotfix)
**Critical: 1.0.29 fatal-errored every page after activation.** User reported "There has been a critical error on this website." after upgrading. Root cause: `UrlOnlyDriver` (added in 1.0.29) implemented every method of `StorageDriverInterface` EXCEPT `verify_object_exists`. PHP let the file parse (syntax was valid) but the autoloader's class-resolution call during `Plugin::boot()` triggered `Cannot instantiate abstract class` and brought down every wp-admin page — even on sites that never selected `url_only` mode. Fix: implemented the missing method (returns `false` since the driver hosts nothing). New PHP regression test `DriversInstantiableTest` instantiates every shipped driver and asserts each implements the full interface, so a future driver that forgets any method fails CI rather than crashing sites. **If your site is currently broken on 1.0.29: delete the plugin folder via FTP (`wp-content/plugins/imagina-signatures/`), re-upload the 1.0.30 ZIP, and activate. Every previously-saved setting is preserved.**

### 1.0.29
**`url_only` storage mode — disable local uploads, force external URLs.** New third option in the Storage settings dropdown alongside Media Library and S3. When active: every upload endpoint short-circuits with `imgsig_uploads_disabled` (HTTP 403), the editor's bootstrap config sets `uploadEnabled = false`, and the Image / Avatar property panels hide the "Crop image" button (cropping emits a data-URL into `block.src` which would defeat the no-uploads contract). The URL text input remains as the only way to set image sources. Use cases: GDPR compliance, avoiding `wp-content/uploads` bloat, or forcing all assets through an existing CDN. Existing assets uploaded under previous drivers stay readable — `UrlOnlyDriver::get_public_url` returns empty rather than throwing, so cached `public_url` values on `imgsig_assets` rows continue rendering.

### 1.0.28
**Branding palette persistence + UX rewrite, bulk delete in signatures listing, autosave back.** User reported: branding save reports success but doesn't persist; can't add/edit colours, only delete; need bulk-delete in signatures; bring autosave back.

- **Persistence**: replaced `update_option` + cache invalidation + readback through `get_option` with direct `$wpdb` writes against `wp_options` and a cache-bypassing `$wpdb->get_var` readback. The new path forces `autoload='no'` explicitly, surfaces `$wpdb->last_error` as a 500 on SQL failure, and verifies the round-trip with raw SQL so the verify isn't reading from any cache layer that the write just primed.
- **UX rewrite**: every existing swatch IS a colour picker (click to edit), and `+ Add colour` appends a default swatch instantly. Removed the orphan hex text input and the separate Add button. Edit and Add are now both visually obvious.
- **Bulk delete**: per-row checkbox, header checkbox with indeterminate state, bulk action bar shows count + Clear + destructive Delete button when ≥1 selected. Parallel DELETEs via `Promise.allSettled` so a partial failure doesn't abort the batch.
- **Autosave**: restored on the explicit-save model from 1.0.26. `scheduleSave()` is a 1500 ms debounced wrapper around the same `saveNow()` the manual button calls. Save button + Cmd-S still preempt the timer. Backend hash-verify (1.0.26) still in place.

### 1.0.27
**Edit links opened the editor with `?id=id` instead of the row's real id.** Reported by the user — every "Edit" button in the signatures listing was producing URLs like `/wp-admin/admin.php?page=imagina-signatures-editor&id=id` (literal string "id"). The editor read that as `id=0` and started a fresh signature, making every saved row effectively unreachable through the listing. Root cause: `AdminAssetEnqueuer::build_config()` was building the editor URL template with `{id}` as the placeholder and passing it through `esc_url_raw()`, which strips `{` and `}` (reserved URL characters) on some WP / PHP combinations — the placeholder arrived in the frontend already stripped to `id=id`. The TS `String#replace('{id}', …)` then found nothing to replace. Switched to `__ID__` (alphanumeric, no special chars) on both PHP and TS sides; `esc_url_raw` leaves it intact and the replace lands correctly.

### 1.0.26
**Save path rebuilt from scratch — autosave deleted, read-after-write hash verify added.** User feedback: "deshabilita eso de guardado por ajax y construye uno que sí sirva". Across 1.0.20 → 1.0.25 the autosave engine produced a sequence of false-positive "Saved" toasts that lied to the user about whether their work was actually persisted. 1.0.26 deletes the autosave entirely. Saves now run only when the user explicitly asks: Save button, Cmd-S, back-arrow, or `beforeunload` (which warns when dirty so accidental tab-close can't drop work). The new engine is ~190 lines (was ~270) and has no timers, no `inFlight`/`dirty` race surface, no autosave loop. **Read-after-write verification at three layers**: (1) `SignatureRepository::insert`/`::update` throw `\RuntimeException` on `$wpdb->insert`/`::update` returning false (was silently producing `id=0` models the caller round-tripped to the user as "Saved"). (2) The repository re-fetches the row from disk after writing (was returning a model built from the in-memory `$row`). (3) `SignatureService` canonicalises the JSON we asked the DB to store, canonicalises the DB-returned JSON the same way, compares SHA-256 hashes — mismatch throws with both 12-char hash prefixes + lengths. Frontend compares `JSON.stringify(sentSchema)` against the response's `json_content` and surfaces an info toast if they differ. **Activation hardened**: `Activator` wraps `Installer::install` in `try/catch \Throwable`, logs the full stack trace, `wp_die`s with the exception message and auto-deactivates so a half-activated state doesn't linger. `flush_rewrite_rules` removed from both `Activator` and `Deactivator` (REST routes don't use rewrite rules). Tests: `persistence.test.ts` rewritten with 5 cases for the new model; 32/32 vitest pass; tsc strict-clean.

### 1.0.25
**Full audit pass — 16 issues fixed.** Most-impactful: (1) **XSS via Tiptap content** — `TextBlock` and `compileText` interpolated `block.content` raw; `sanitizeEmailHtml` existed but was never called. Now called in both renderer and compiler. (2) **`block.visible === false` ignored at compile time** — Layers panel "eye" toggle visually hid blocks but the export still included them; fixed in `compile.ts` and Container compile (filters hidden children before the half-split). (3) **Undo/redo collapsed to single-step** — Topbar Undo and Cmd-Z called `setSchema(previous)` which clears history; new `replaceSchemaForHistory` action preserves both stacks. (4) **`moveBlock` corrupted nested schemas** — only walked top-level, so dragging a nested block could `splice(-1, 1)` and remove the LAST top-level block. Fixed in `insertBlockBefore`/`insertBlockAfter`/`moveBlock`/`duplicateBlock`. (5) **`SignatureService::create` user_id hijack** — `data_before_save` filter ran AFTER user_id was set, letting any listener overwrite ownership. Now stamped after the filter with a defensive `unset()`. (6) **`RateLimitStore::increment` race** — read-modify-write through transients defeated rate limits under concurrency; now uses atomic `wp_cache_incr` on hosts with persistent object cache. (7) **Attribute-context injection in every block compiler** — local helpers escaped only `"`, leaving `&`/`<`/`>` raw; centralised `escapeAttr` in compile.ts now used by every interpolation. (8) **Campaign banner re-rolled on every keystroke** — `Math.random()` inside the compile path; now stable per page-load. Plus: `JsonSchemaValidator` block-type allowlist (with new `imgsig/schema/allowed_block_types` filter), `S3Driver::verify_object_exists` only accepts 200/204 (was 2xx-3xx), `UploadController::finalize` rate-limited and validates size, encrypted credentials option set with `autoload=false`, Uninstaller scrubs the 3 site-settings options that were leaking + safety-net SQL DELETE for any `imgsig_*` row, `.gitignore` un-ignores `build/.vite/manifest.json`, ManifestReader stops returning dead fallback filenames + surfaces a clear admin notice, `useSelectionStore()` destructure replaced with granular selectors (kills whole-canvas re-renders), Cmd-S no longer eaten by the input-focus bail, Toaster timer leak on manual dismiss fixed, admin pages validate `Array.isArray(data)` before assuming response shape. Seven new regression tests; all 30 vitest cases pass.

### 1.0.24
**Persistence false-positive fix + branding hardening.** Internal release. The autosave loop was calling `markSaved()` even when the empty-blocks guard caused it to skip the POST — topbar showed "Saved · HH:MM" while the listing stayed empty. Fixed with `wroteAtLeastOnce` flag + new `markDrainedNoOp()` action. Site-settings PATCH endpoints switched to `WP_REST_Server::EDITABLE` (POST/PUT/PATCH) so shared-hosting WAFs that strip PATCH at the proxy layer can't silently noop the save. Brand-palette round-trip verification uses `array_values()` so object-cache backends that coerce numeric keys to strings don't false-fail. `BrandingTab` validates the response shape and surfaces a banner if the server returns no `brand_palette` array. (No published ZIP — superseded by 1.0.25 the same day.)

### 1.0.23
**Empty-row guard + Name/Status in topbar.** User reported (with cache-bust from 1.0.21 already in place): "deleted everything, created one signature, ended up with two empty rows". Two complementary guards: (1) new `hasUserEdited` flag on schemaStore, flipped true by every mutation action via the new `markEdited(state)` helper; cleared by `setSchema` because loading isn't editing. `useAutosave` gates `scheduleSave()` on it, so any indirect schema reference change can't translate into a POST. (2) Engine-side guard: when `signatureId === 0` AND `schema.blocks.length === 0`, the save loop `continue`s past the POST, draining `dirty` without creating a row. Plus the Name + Status the user explicitly asked for — inline-editable Name input replaces the static "Imagina Signatures" label, and a colour-coded Status pill dropdown (Draft amber / Ready emerald / Archived grey). Both write through `persistenceStore` and trigger an autosave; loaded signatures populate both fields from the server response.

### 1.0.21
**Real cache busting.** User reported "fixes don't seem to land after upgrading" — root cause was Vite outputting `editor.js`/`admin.js` without content hashes. Browsers, CDNs, page-cache plugins ignored `?ver=` and kept serving stale bundles. Vite now emits hashed filenames (`editor.[hash].js`, etc.) and a `manifest.json`; PHP's enqueuers read the manifest at request time. Every release ships brand-new URLs — no cache layer can possibly serve stale code. Plus a runtime check: Vite reads `IMGSIG_VERSION` from the PHP main file and bakes it into the bundle as `__BUNDLE_VERSION__`; PHP injects the runtime version as `pluginVersion`. Topbar pill compares both — match shows quiet grey, mismatch shows red clickable "stale bundle" pill that hard-refreshes with a unique query string. The next time the upgrade appears not to land, the editor tells the user directly.

### 1.0.20
**Persistence engine rewritten from scratch.** Old `persistenceEngine.ts` deleted. The previous design coalesced saves via `.finally(scheduleAutosave)` callbacks, which raced with `flushNow()` in subtle ways — visible to the user as duplicate empty signatures + edits dropped on quick navigation. New `services/persistence.ts` uses one `inFlight` reference + a self-coalescing `while (dirty) { dirty = false; await save(); }` loop. No promise chains. Empty-schema POST refused so accidental Save clicks don't create empty rows. Branding palette + Banner campaigns now stored as native PHP arrays instead of JSON-encoded strings (was the suspected cause of palette saves not persisting), with round-trip verification: after `update_option` the controller re-reads and compares against what the client sent — silent failures return 500 with `{sent, readback}` instead of a misleading "Saved" toast.

### 1.0.19
**Fix: persistence race that ate the user's most recent edits.** Reported as "se generó otra firma cuando regresé al listado, y cuando volví a entrar estaba vacía". `flushNow()` awaited the in-flight POST but exited before the coalesce-finally chain could run `scheduleAutosave` for any save that landed during it — page navigated, the timer for that second batch was cancelled, edits were lost. `flushNow()` now loops until both `pendingTimer` and `inFlight` are clear (5-iteration safety cap). Plus the UX upgrades the user explicitly asked for: a **manual Save button** in the topbar with five visual states (Saving spinner / Retry save red / Save accent / Saved · 14:32 emerald / Save outline) — click runs `persistenceEngine.saveNow()` which forces flush + awaits the round-trip. First-save **toast announces the assigned ID** (`Saved as signature #42`). **Plugin version pill** in the topbar so cached JS after an upgrade is visible at a glance.

### 1.0.18
**Fix: Button block invisible in non-Outlook clients** (Gmail, Apple Mail, Outlook Web, multi-device preview, "Copy visual" paste). The minifier was stripping the closing half of the Button's downlevel-revealed conditional comment (`<!--<![endif]-->`), which left the opener `<!--[if !mso]>` orphaned. Browsers then read everything after it as one long unterminated comment and the `<a>` got swallowed. Same root cause for the GIF static-fallback `<img>` shipped in 1.0.16. Minifier now extracts every conditional comment block (`<!--[if …]>` … `<![endif]-->`) into a placeholder before stripping plain comments, then restores them verbatim. Seven regression tests added.

### 1.0.17
New **"Copy visual"** button in the Export modal — copies the rendered signature with `text/html` MIME type so it pastes visually into rich-text composers (Gmail compose, Outlook signature box, Apple Mail, Word, anywhere with a `contenteditable`). For platforms whose signature settings don't expose an HTML / source mode and refuse a raw HTML paste. Modern path uses `navigator.clipboard.write([new ClipboardItem({...})])`; falls back to a hidden contenteditable + `execCommand('copy')` for old browsers / locked-down iframes. "Copy HTML" kept for HTML-mode flows. Per-client install tabs now flag which copy mode the steps assume (`Use Copy visual` / `Use Download .html` pill) and start each list with "Press [button] above" so there's no ambiguity.

### 1.0.16
Track 5 (alternative path) — install flow + GIF polish. Replaced OAuth deploy (C2) with a polished copy-and-install flow because OAuth requires every WP admin to register Google Cloud + Azure AD apps (~1h each) and end users' IT teams to whitelist for corporate accounts (often refused). Copy-and-install covers 95%+ of cases without that friction. ExportModal redesigned: three primary actions (Copy HTML / Send to my email / Download .html) + per-client install tabs (Gmail, Outlook Web, Outlook Desktop, Apple Mail, Thunderbird) with deep-links to each client's signature settings + 5 numbered paste-here steps. New `POST /signatures/test-send` endpoint dispatches the compiled HTML via `wp_mail` to the user's own `user_email` only (rate-limited 6/hour). GIF polish: optional `static_fallback_url` field on Image / Banner blocks (only surfaces when `src` is `.gif`); compile emits `<!--[if mso]>` conditional swap so Outlook 2007–2019 shows the static PNG while modern clients keep the animation. ImageCropperModal warns when cropping a GIF (cropper renders to canvas → kills animation).

### 1.0.15
Track 4 — banner campaigns con rotación + scheduling. Site-wide option `imgsig_banner_campaigns` storing up to 50 campaigns (name / image / link / alt / width / enabled / start_date / end_date). Compile pipeline picks one **currently-active** campaign at random per export (`Math.random()`) and inserts it as a new `<tr><td>` row inside the outer email-shell table — re-exporting cycles through active banners. "Active" = enabled + inside date window + has image; the editor bootstrap only receives the active slice (filtered server-side against `current_time('Y-m-d')`), so the compiler never has to know about scheduling. New admin Settings → **Campaigns** tab: per-campaign card with status pill (Active / Scheduled / Expired / Disabled), inline name + enabled toggle, image / link / alt / width fields, date pickers, and a live preview. Banners sit visually between the user content and the compliance footer.

### 1.0.14
Track 3 round 2. **Templates por rol**: each template gains a `visible_to_roles` field. Empty = visible to everyone with `imgsig_use_signatures` (existing behaviour); populated = only users with one of the matching WP roles see it in the editor's TemplatePicker. Admins always see every template. New schema migration `1.1.0` adds the column via dbDelta (idempotent, safe to re-run). **Bulk apply**: new `POST /admin/templates/:id/apply` endpoint with scope = `all` | `role:slug` | `users:1,2,3`. Creates a new signature per user in scope seeded from the template; doesn't touch existing signatures. `skip_existing` (default true) prevents duplicates when re-running. Admin Templates page gains per-card visibility chip + Edit modal (with role toggle chips) + Apply modal (radio scope picker + result summary).

### 1.0.13
Track 3 round 1 — three WP-native team primitives that don't exist in any SaaS competitor because they piggyback on WP's user model directly. **Auto-merge from `wp_users` / `wp_user_meta`**: read-only `wp_*` system variables (display_name, email, first_name, last_name, url) auto-populate from the current user's record, surface in the Variables editor as locked rows, compile pipeline merges them with user-defined variables; new `imgsig/editor/system_variables` filter lets host plugins expose custom user_meta keys. **Brand palette**: site-wide list of up to 12 hex colours edited in admin Settings → Branding, surfaces in every editor ColorInput as quick-pick swatches. **Compliance footer**: admin-only HTML disclaimer (kses-sanitised) appended to every signature on compile, edited in admin Settings → Compliance with toggle + textarea + live preview + GDPR / CAN-SPAM starter templates. Settings page now tabbed (Storage / Branding / Compliance); storage form unchanged, just moved into the first tab.

### 1.0.12
Track 2 — visual polish round. **Image cropper** wired into Image and Avatar property panels via a Crop button (Avatar locked to 1:1 round, Image free-aspect rectangular); output is a cropped data URI written to `block.src`. **Template picker filtering** in the editor — search field + horizontal category-chip strip derived from loaded templates, plus per-card category badges. **Multi-device preview** — PreviewModal exposes Desktop / Tablet / Mobile width presets that lock the iframe so the user can verify reflow at each breakpoint, plus a payload-size pill that turns amber past Gmail's 102KB clipping threshold and a collapsible compile-warnings panel listing every issue (missing alt / width / href, undefined `{{variables}}`, oversized images). Bundle 631KB → 663KB (gzip 207KB), under target.

### 1.0.11
Track 1 — premium feature parity round 1. Five additions that close the basic-capability gap with HiHello / WiseStamp / Newoldstamp without a SaaS dependency: **QR Code block** (encodes any URL / mailto: / tel: / vCard string, rendered as base64 PNG with custom fg/bg colours, fully self-contained — no external CDN), **Banner block** (promotional image with click-through link, full canvas-width default), **vCard block** (renders "Save my contact" link with `data:text/vcard;base64,…` href; recipients click → contact opens in their address book; strict RFC 6350 vCard 3.0 output), **Save signature as template** (admin-only topbar button, POSTs current schema to /templates so admins seed real content instead of empty shells), and **Variables editor** (right-sidebar panel below Typography — add / rename / remove pairs, copy `{{token}}` to clipboard; compiler substitutes `{{varname}}` → HTML-escaped value at end of pipeline; missing names ship as literal text + compile warning, no silent data loss). Editor bundle 587KB → 631KB (gzip 184 → 198KB), under target.

### 1.0.10
Container columns no longer locked at 50/50. New `left_width` field on `ContainerBlock` (percentage 10–90, optional, defaults to 50 for back-compat). Renderer + email-safe `compile()` both honour it. Properties panel gets a Column-widths control with a live preview bar, a 10–90% range slider, and quick-preset buttons (1/4, 1/3, 1/2, 2/3, 3/4) for common ratios like a logo cell + content cell.

### 1.0.9
Layers panel is a real tree. Container children render indented under their parent — previously the panel only walked the top-level array, so column contents were invisible. Each row gets up / down chevrons (swap with sibling within the same parent: top-level reorders among top-level, nested children reorder within their column array), eye toggle, and trash. New `moveBlockUp` / `moveBlockDown` schemaStore actions back the chevrons via a `findParentAndIndex` helper that locates a block whether it lives at the top level or inside a Container.

### 1.0.8
Real persistence engine. The 1.0.7 autosave looked saved (`Saved` status flashed) but work was lost when returning to the listing — the 1500ms debounce raced page navigation. Now: the very first save fires eagerly (no debounce) so the new row + URL update happen immediately; the back-arrow `await persistenceEngine.flushNow()` before navigating, so any pending / in-flight save lands first; `beforeunload` warns on tab close while anything is unsaved; concurrent edits during an in-flight save coalesce instead of double-POSTing. Plus: `Cmd/Ctrl + S` triggers a manual flush, the topbar shows "Save failed — click Save to retry" in red on errors instead of bouncing back to "Saved", and stale `?id=` (signature was deleted) recovers to "new" instead of PATCH-looping a 404.

### 1.0.7
Persistence actually persists. Two paired bugs fixed: (1) the editor never fetched an existing signature on open, so reloading `?id=42` started fresh empty — new `useLoadSignature` hook GETs `/signatures/:id` on mount and replays the schema. (2) For a brand-new signature, autosave POSTed and got back the new id but the URL still said no id, so a reload created yet another fresh draft and the user's first edits were unreachable — autosave now writes `?id=N` into the URL via `history.replaceState` after the first POST. Autosave gates on a new `persistenceStore.isLoaded` flag so the load itself doesn't trigger a redundant PATCH. Also: restored the 1px border on block library cards (1.0.6's `button { border: 0 }` shorthand was clobbering preflight's `border-style: solid`; switched to longhand `border-width: 0`).

### 1.0.6
Drop the editor iframe — the React editor now mounts directly on the wp-admin page (same pattern as the admin app shipped in 1.0.5). Side effects: the Cloudflare beacon CSP block goes away, the `?token=...` URL in the address bar goes away, and the favicon.ico 404 goes away — all three were caused by the editor iframe being a separate document with its own CSP. Native `<button>` border bug fixed defensively: explicit reset on the element selector itself (`button, [type='button'], ... { border: 0 }`) so there's no specificity ambiguity against UA `button { border: 2px outset }`. Container (2-column) block actually works now: children are real Blocks rendered through the registry, click-selectable for property editing, and `compile()` recursively emits each child's email-safe HTML inside the right cell. Removed `EditorIframeController` + its `/editor/iframe` REST route + dead `postMessageBridge.ts`. Editor topbar icons bumped from 12–14px to 14–16px.

### 1.0.5
Drop the admin iframe — the wp-admin React app now mounts directly on the page (`#imagina-admin-root`, `position: fixed; inset: 0;`) so it matches how the rest of the Imagina plugins ship. Native form controls keep paint integrity via explicit higher-specificity resets in `globals.css` instead of through CSS isolation. Editor back-arrow now actually navigates (reads `signaturesUrl` from config and sets `window.parent.location` instead of posting a `request-close` message no parent listened to). Templates "New template" button opens a working modal that POSTs to `/templates`. Removed dead `templates` tab in the editor's left sidebar, dead `force-save` / `request-close` postMessage types, and the now-superseded `AdminAppController` REST endpoint.

### 1.0.4
Re-enable Tailwind preflight (CSS reset) on both bundles. The reset was off because the admin bundle used to load directly inside wp-admin; that constraint went away in 1.0.3 when the admin app moved into its own iframe. Without the reset, native `<button>` elements inherited the browser's default `border-width: 2px outset`, which produced the heavy grey stamp seen on hover toolbars and admin buttons. Other UA quirks (heading default sizes, image inline-block, list bullets) were also leaking. The full preflight is now safe and the source of every native control's baseline.

### 1.0.3
Move the admin React app into a same-origin iframe (served from a new token-protected `/admin/app` REST endpoint), mirroring the editor's pattern. wp-admin's `forms.css` / `common.css` were leaking into the React UI and styling native `<button>` / `<input>` elements with grey WP borders that fought the design tokens. The iframe document loads only `admin.css`, so the React app paints clean.

### 1.0.2
Layers panel inside the editor's left sidebar (Blocks / Layers tab strip), with click-to-select, hover-to-highlight, and a per-row visibility toggle. Visual polish: lighter shadow tokens, softer 1px selection ring with subtle outer glow, white-pill block toolbar without the heavy border, larger admin sidebar nav rows + roomier signatures table to match the Imagina Proposals reference, removed the empty "Properties" wrap section so non-Text block panels render as a flat list of fields.

### 1.0.1
Hotfix: load `editor.js` / `admin.js` as ES modules so Vite's per-entry shared chunk imports correctly. Without `type="module"` the bundles failed with "Cannot use import statement outside a module" and the editor / admin pages rendered blank.

### 1.0.0
First public release. Visual signature editor (React 18 iframe, dnd-kit, Tiptap), full wp-admin React app for the listing / templates / storage settings, S3-compatible storage with custom SigV4 + HKDF-encrypted credentials, REST CRUD for signatures / templates / uploads / assets, ten seeded templates, bullet-proof Outlook VML buttons.
