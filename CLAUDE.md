# CLAUDE.md — Imagina Signatures

> **Para Claude Code:** Este es el documento maestro del proyecto. Léelo completo antes de cualquier modificación. Ante ambigüedades, prefiere las convenciones aquí establecidas sobre tus defaults. Si encuentras un conflicto o algo no cubierto, pregunta antes de improvisar.

---

## 0. Identidad del Proyecto

- **Nombre:** Imagina Signatures
- **Slug:** `imagina-signatures`
- **Text domain:** `imagina-signatures`
- **Namespace PHP:** `ImaginaSignatures\`
- **Prefijo DB / options / capabilities:** `imgsig_`
- **Prefijo de hooks:** `imgsig/` (con slash)
- **Prefijo CSS:** `is-`
- **Objeto JS global:** `IMGSIG_EDITOR_CONFIG`
- **Versión inicial:** `1.0.0`
- **Autor:** Imagina WP
- **Licencia del código:** GPL v2 or later

**Qué es:** Plugin WordPress que añade un editor visual moderno de firmas de correo dentro de wp-admin y en una ruta pública (`/signatures/`) para usuarios sin acceso a wp-admin. Cada usuario WordPress ve solo sus propias firmas. Soporta storage en Media Library nativa, S3-compatible externo o "solo URLs". El editor es una app React 18 con dnd-kit y Tiptap, con UX tipo Framer/Webflow.

### 0.1. Estado real de la arquitectura — prevalece sobre secciones antiguas

Varias secciones de este documento describen el diseño original del MVP. Donde choquen con esta lista, **manda esta lista**:

- **No hay iframe.** El editor se monta directamente en una página oculta de wp-admin (`src/Admin/Pages/EditorPage.php` + `src/Admin/EditorAssetEnqueuer.php`, que oculta el chrome de wp-admin) y en la ruta pública (`src/Frontend/FrontendRouter.php` + `FrontendPage.php`, HTML propio sin tema, CSP con nonce). Las secciones 3.3 y 14.1–14.3 quedan como histórico.
- **Bundles con hash.** Vite emite `editor.[hash].js` / `admin.[hash].js` y `build/.vite/manifest.json`; `src/Admin/ManifestReader.php` resuelve los nombres. `__BUNDLE_VERSION__` se compara con `IMGSIG_VERSION` en el topbar.
- **Dos dibujantes, un mismo HTML (1.4.0).** El editor compila en el navegador (`assets/editor/src/core/compiler/`) para el lienzo, la vista previa y la exportación; el **servidor dibuja el que se envía** con `src/Render/` (port en PHP del compilador). Deben dar el mismo resultado byte a byte: **todo cambio en un bloque o en el compilador se hace en los dos lados** y se comprueba con `npx vitest run tests/js/render` y `vendor/bin/phpunit tests/php/Unit/Render` (mismos casos, `tests/fixtures/render/*.json`; se regeneran con `UPDATE_FIXTURES=1`). Todo valor que entra al HTML pasa por `core/compiler/css.ts` / `Render/Css.php`. `CompileContext.availableWidth` propaga el ancho disponible a cada bloque. Los avisos del editor son `issues` con nivel `error` / `warning`.
- **HTML siempre al día (1.4.0).** `Services/SignatureHtml` dibuja cada firma con los datos de su dueño (variables, pie de su grupo, campañas, idioma) al guardarla y siempre que algo cambió desde el último dibujo; el HTML que envía un navegador se ignora. `Services/StaleHtmlMarker` marca lo que un cambio de perfil, grupo, kit de marca, pie, campaña o archivo deja atrás y `Services/HtmlRefresher` lo redibuja en segundo plano. Quien sirva o envíe una firma la pide con `SignatureService::current()` / `current_primary()`, que la ponen al día antes. `SignatureRepository::store_html()` es lo único que escribe `html_cache`. `Render/SignatureFiles` genera en el servidor los códigos QR y las tarjetas de contacto (`Storage/AssetStore`).
- **Plantillas vinculadas por versión (1.4.0).** Una plantilla tiene `revision` y cada firma vinculada guarda la que sigue (`template_revision`; 0 = vinculada antes de 1.4.0). `Services/LinkedSignatures::ensure_current()` la pone en el diseño actual al leerla; `TemplatePropagator` hace lo mismo con todas en segundo plano. Conserva variables, textos y lo que el dueño puede cambiar; una firma que su dueño rediseñó queda desvinculada con su diseño, nunca se reemplaza.
- **Assets alojados, nunca `data:`.** QR, recortes y vCard se suben por `/upload/*` (`assets/editor/src/services/uploads.ts`); `editor/BackgroundAssetSync.tsx` sube los de bloques no seleccionados.
- **Saneado en servidor.** `src/Services/SchemaSanitizer.php` recorre todo el árbol en cada guardado (kses email-safe, protocolos permitidos, límites 256 KB / profundidad 4 / 200 bloques). `SchemaShape::restore_objects()` evita que `{}` vuelva como `[]`.
- **Límites atómicos.** Tabla `imgsig_rate_limits` (ventanas fijas, `Retry-After`). El autoguardado se pausa ante un 429.
- **i18n real.** Pipeline `npm run i18n:pot` / `i18n:build` / `i18n:check`; PHP carga el text domain con fallback de cualquier `es_*` a `es_ES`; los bootstraps JS inyectan `translations`.
- **Pruebas.** Vitest (compilador, sanitizador, stores), PHPUnit con kses real de WordPress, PHPStan nivel 5 (`composer run analyse`), y `tests/e2e/smoke.cjs` (Playwright contra un WordPress vivo).
- **Complemento de Outlook (1.3.0).** Microsoft no ofrece API de Graph para firmas: el despliegue es un complemento con activación por eventos que el admin del tenant sube una vez (Centro de administración → Configuración → Aplicaciones integradas). `src/Deployment/Outlook*` + `src/Api/Controllers/OutlookController.php` generan el manifiesto XML (`GET /outlook/manifest.xml?key=…`) y sirven `GET /outlook/signature?email=` (cabecera `X-Imgsig-Deploy-Key`, `hash_equals`, límites por IP y por clave, CORS propio sin credenciales) con el HTML al día de la firma principal (404 si no se puede dibujar o sigue en borrador — igual que la página de instalación). Opción `imgsig_outlook` {enabled, deploy_key, replace_client_signature, add_in_id, revision}; regenerar la clave invalida el manifiesto anterior. El runtime vive en `assets/outlook/` (sin build, se distribuye tal cual): `launchevent.js` (ES2017 plano, también corre en el runtime solo-JavaScript de Outlook clásico) y `commands.html`. **Excepción documentada a la regla "cero CDNs":** `commands.html` carga Office.js desde `https://appsforoffice.microsoft.com/lib/1/hosted/office.js`, porque Office exige la biblioteca alojada por Microsoft; no se carga nada más desde fuera. Office exige HTTPS. Mientras está activo, WordPress sirve `/.well-known/microsoft-officeaddins-allowed.json` (CORS del runtime de Outlook clásico). Hooks: `imgsig/outlook/user_for_email`, `imgsig/outlook/cors_origins`, `imgsig/outlook/client_ip`, `imgsig/outlook/manifest_min_mailbox` (filtros) y `imgsig/outlook/key_regenerated` (acción). La alternativa sin complemento (regla de flujo de correo de Exchange en PowerShell) se genera en el navegador del admin: Ajustes → Microsoft 365.
- **Consola de equipo (1.3.0).** Página wp-admin "Equipo" (`imgsig_manage_team`, app `team`) sobre `GET /admin/team`: cada usuario con `imgsig_use_signatures`, su firma principal, el estado de cada canal (Gmail / complemento de Outlook / enlace de instalación), contadores y acciones (asignar plantilla, invitar, enviar a Gmail, copiar enlace, editar perfil, **editar en su nombre**). `src/Team/` (`TeamDirectory` con consultas en lote — nunca N+1 —, `TeamRows` modelo puro, `OnBehalf`). (Hasta 1.3.x el navegador del admin tenía que «recompilar» las firmas desactualizadas; desde 1.4.0 lo hace el servidor.) **Editar en su nombre:** `GET`/`PATCH /signatures/:id` aceptan a un `imgsig_manage_team` que no es el dueño (borrar / duplicar / principal siguen siendo solo del dueño); el bootstrap del editor usa las entradas del dueño (`onBehalfOf`, `signatureLocale`) y cada guardado dispara `imgsig/signature/edited_on_behalf`.

- **Dirección aprobada para desplegar (1.3.2).** Gmail y Outlook encuentran el buzón por el correo de la cuenta de WordPress, que cada usuario puede cambiar (la REST de WordPress ni siquiera pide confirmación). `src/Deployment/DeployAddress.php` retiene (`imgsig_address_hold`) toda dirección que alguien se pone a sí mismo — o con la que se registra — hasta que un `imgsig_manage_team` la aprueba en Equipo (`POST /admin/team/approve-address`). Los cambios hechos por administradores, WP-CLI o cron, y los confirmados con el enlace que WordPress envía al buzón nuevo, no se retienen. Todo canal nuevo de despliegue debe consultar `DeployAddress::is_held()` y `user_can( …, CAP_USE )`.
- **Firma gestionada por la empresa (1.3.2).** `SignatureService::is_company_managed()`: vinculada a una plantilla con `employee_mode` distinto de `free` y dueño sin privilegios. El HTML que envía el empleado se descarta, y no puede borrarla, cambiar su estado ni elegir otra principal (`set_primary( …, $trusted = true )` solo desde código de administración). El listado la marca con `company_managed`.
- **Páginas a pantalla completa sin recursos ajenos (1.3.2).** `src/Admin/CleanScreen.php` retira de nuestras páginas de wp-admin todo script o estilo que no empiece por `imgsig-` (WordPress ≥ 6.9 carga ahí el editor de bloques entero). Excepciones con `imgsig/admin/keep_assets`.
- **Nadie pierde trabajo (1.4.0).** Cada guardado del editor lleva `expected_revision`; si el diseño guardado ya es otro, `SignatureService` / `TemplateService` lanzan `ConflictException` → 409 `imgsig_conflict` con `current` (fila actual + `changed_by`, `changed_at`). `revision` solo sube cuando cambia el diseño (se compara el contenido, no los bytes ni `meta`), así que nombre, estado y HTML nunca chocan. En el editor (`services/persistence.ts` + `services/reconcile.ts`) un 409 se resuelve solo cuando no hay nada que elegir (mismo diseño, o la plantilla de la empresa se actualizó y las ediciones propias se pueden volver a aplicar); si no, `ConflictDialog` ofrece "mantener mi versión" (`overwrite`) o "usar la otra" (la mía queda en el historial). **Historial:** `Services/VersionHistory` + `Repositories/RevisionRepository` guardan la versión que cada guardado reemplaza (20 por objeto; una por sesión de edición de la misma persona, siempre al restaurar o sobrescribir; `revision` 0 = trabajo que no se llegó a guardar). Restaurar pasa por `SignatureService::update()` con las reglas del dueño: en una firma gestionada solo vuelven sus datos sobre el diseño actual de la plantilla. **Papelera:** `deleted_at`; toda consulta nueva sobre `imgsig_signatures` / `imgsig_templates` debe filtrar `deleted_at IS NULL` (los repositorios lo hacen salvo que se pida). Se vacía a los 30 días en `Cron::run_daily()`. Una plantilla en la papelera libera su slug, y sus firmas vinculadas siguen igual y con sus bloqueos hasta el borrado definitivo.
- **Actividad y estado (1.4.0).** Página "Activity & status" (`imagina-signatures-status`, app `status`, `imgsig_manage_team`; lo técnico y los comandos solo con `imgsig_manage_storage`). `Services/ActivityRecorder` escucha las acciones del plugin y escribe en `imgsig_activity` con `Services/ActivityLog` (`record_merged()` agrupa lo repetido en 10 min). **Nunca** se guarda contenido de firmas, credenciales, tokens ni valores de ajustes: solo qué cambió y cuántos. `Admin/SystemStatus` produce las comprobaciones (también en Salud del sitio con `Admin/SiteHealth`); las lentas (bucle REST, storage) solo corren con el botón y se guardan en `imgsig_status_checks`.
- **Trabajo pendiente sin WP-Cron (1.4.0).** `Core/Cron` deja un latido cada hora (`imgsig_cron_heartbeat`); con más de 3 h de retraso se considera parado. `Core/BackgroundWork` ejecuta los eventos atrasados (Gmail, invitaciones, plantillas) por `POST /admin/work/run` mientras alguien con `imgsig_manage_team` tiene abierta una página nuestra. Todo lote nuevo debe tomar su `Core/WorkLock` y pasar por `BackgroundWork::guard()`, que recuerda el fallo (`imgsig_work_failures`) y avisa con `imgsig/background/failed`.
- **Actualizaciones de base de datos fallidas (1.4.0).** `Core/Upgrader` captura el error, lo guarda en `imgsig_migration_error`, reintenta cada 10 min (o con el botón) y avisa a quien puede arreglarlo. Corre en la primera petición que lo necesita (wp-admin, REST, ruta pública, página de instalación, cron), una sola a la vez: las demás esperan unos segundos. Nunca llames a `SchemaMigrator::migrate()` directamente en una petición. Los candados se toman con `Core/WorkLock` (INSERT IGNORE); `add_option()` **no** es exclusivo.
- **Revisión antes de desplegar (1.4.0).** `Deployment/Readiness::check()` es una función pura sobre arrays; `ReadinessReport` la alimenta en lote. Un `error` deja a la persona fuera de Gmail (`PushResult::NOT_READY`) y de las invitaciones (`has_problems`), también en los envíos automáticos; `include_problems` lo salta a mano, salvo lo que nunca se envía (borrador, archivada, dirección retenida, sin HTML…). Los avisos no bloquean.
- **App de administración para teléfono y teclado (1.5.0).** `assets/admin/` cumple WCAG 2.2 AA y cabe desde 360 px, en wp-admin y en `/signatures/`: por debajo de 900 px (`WIDE` en `hooks/useMediaQuery.ts`, `min-[900px]:` en Tailwind) el menú es un cajón y las tablas son tarjetas. Toda pantalla nueva usa `components/Page` (un solo `<main>`, un `h1`), los campos de ajustes `Field` / `Toggle` de `pages/settings/_shared.tsx` (etiqueta, ayuda y error unidos al control), los menús `ActionMenu`, las preguntas `ConfirmDialog` (nunca `window.confirm` / `alert`), y lo que cambia sin mover el foco se dice con `announce()` (`utils/announce.ts`). Clases lógicas (`ps-`, `ms-`, `start-`) por los idiomas RTL.
- **Editor en teléfono, con teclado y con lector de pantalla (1.5.0).** Cumple WCAG 2.2 AA y cabe desde 360 px. Por debajo de 1024 px (`useIsCompact()` en `hooks/useMediaQuery.ts`, `lg:` en Tailwind) `editor/compact/` sustituye las barras laterales por una barra inferior y hojas (`Sheet`, que no es un diálogo: el lienzo sigue a la vista); `useVisualViewport` deja sitio al teclado del teléfono. El lienzo es un árbol (`role="tree"`) con una sola parada de tabulador (`canvas/useCanvasKeyboard.ts`): flechas, Alt + flechas para mover, Intro a los ajustes, Esc de vuelta. **Toda acción sobre bloques pasa por `editor/blockActions.ts`**, que además la anuncia con `announce()` (`stores/announcerStore.ts`); un bloque se nombra con `blockName()`. Los diálogos usan `Modal` / `ConfirmDialog` y se pintan con `onTop()` para quedar sobre las hojas. Los candados van en el margen (`.is-lock-badge`), nunca encima del texto.
- **El editor se descarga por partes (1.5.0).** Cada diálogo y Tiptap son trozos aparte (`components/shared/lazyPart.tsx`, `editor/modals/lazyDialogs.tsx`), con URL relativas al propio script (sirven tras un CDN que reescribe rutas y con la CSP de `/signatures/`). Un trozo que ya no existe porque el plugin se actualizó muestra "Reload to continue", nunca un diálogo vacío. No importes un diálogo ni Tiptap de forma directa desde lo que carga al principio. En la ruta pública la dirección de una firma es `/signatures/editor/<id>/` (`services/editorAddress.ts`): `?id=` allí no existe.
- **Plantilla de grupo (1.5.0).** `Services/GroupTemplates` da la plantilla del grupo a quien entra (`imgsig/group/members_changed`) y, al cambiarla, a sus miembros actuales. Va por eventos `imgsig_group_template` de 25 personas. No toca una firma que su dueño rediseñó, y la nueva solo pasa a ser la principal si no había otra terminada, o si la que tenía venía de la plantilla anterior del grupo o de un grupo del que ya salió.
- **Acciones sobre todos los resultados (1.5.0).** En Equipo cada persona tiene un solo `status` (`TeamRows`) y se puede actuar sobre todo lo filtrado: `POST /admin/team/selection` resuelve el filtro en el servidor y guarda la lista (`Team/TeamSelection`, transient de 6 h, solo para quien la creó); las rutas por lotes aceptan esa referencia en `selection`, así la lista no cambia mientras se trabaja. Nunca se envían miles de ids reunidos página a página. En el navegador, `utils/batch.ts` (`runBatches`) + `hooks/useBatch.ts` + `components/BatchProgress.tsx` piden un lote tras otro, repiten el que falla, se pueden detener y continuar, y ofrecen reintentar solo a quienes fallaron: todo lote nuevo debe poder repetirse sin efecto.

- **Ayuda dentro del plugin (1.5.0).** `docs/{es,en}/*.html` es un sitio estático sin JavaScript (salvo el salto de idioma de `docs/index.html`) ni recursos ajenos, que funciona también con `file://`. Se escribe en `scripts/docs/pages/{es,en}/*.md` (sintaxis al principio de `scripts/docs/text.mjs`) y se genera con `npm run docs:build`; el HTML se commitea. Los botones se marcan con `**Etiqueta**`: `npm run docs:check` (también en CI) falla si una etiqueta no existe en el `.po` / `.pot`, si falta una captura o si un enlace está roto. **Al renombrar un botón o cambiar un flujo, actualiza su página.** Las capturas (≤ 120 KB cada una, ≤ 1,5 MB en total) salen de `scripts/docs-screenshots.cjs`, que siembra personas ficticias en un WordPress de pruebas y al final regenera las páginas.

### 0.2. Alcance (actualizado con la hoja de ruta de noviembre 2026)

La auditoría de noviembre 2026 definió cinco fases. **Completadas: Fase 0 (1.1.0), Fase 1 (1.2.0) y Fase 2 (1.3.0).** Las Fases 3 y 4 siguen pendientes de confirmación del usuario.
- Fase 0 — Estabilizar (1.1.0): salida de email sin fallos, seguridad, CI, traducciones.
- Fase 1 — Diseño premium (1.2.0): esquema 1.1 con estilos de caja y contenedor de 1–4 columnas, iconos reales, imágenes subidas, tipografía completa, kit de marca, 30+ plantillas, bienvenida guiada.
- Fase 2 — Gestión y despliegue (1.3.0): HTML compilado en servidor, plantillas vinculadas, modo empleado, consola de equipo, grupos, campos de perfil, enlace de instalación, despliegue a Gmail (cuenta de servicio con delegación de dominio) y complemento de Outlook.

Permitido desde la Fase 2: integraciones con Google Workspace y Microsoft 365 **autorizadas una sola vez por el administrador de la empresa** (cuenta de servicio / permisos de aplicación), nunca OAuth por usuario.

Sigue fuera de alcance salvo confirmación explícita del usuario:
- Sistema de planes, licencias o verificación con servidores del autor (Fase 4).
- Analytics de clics y A/B (Fase 3).
- Integraciones con plugins de membresía (PMP, WooCommerce Memberships).
- API pública con claves para terceros (Fase 4).

---

## 1. Principios Fundacionales

Estos principios guían toda decisión técnica:

1. **Aislamiento del editor.** El editor monta su propia app React en un contenedor a pantalla completa con estilos acotados (Tailwind sin preflight global sobre wp-admin) y nada de jQuery. Ver §0.1: ya no usa iframe.
2. **Compatibilidad con hosting compartido.** PHP 7.4+, MySQL 5.7+, sin `exec`, sin Node en servidor, sin extensiones exóticas.
3. **Sin servidores del autor.** Una vez instalado el plugin, no hay llamadas a servidores del autor. Solo a servicios que el administrador configure: el storage (Media Library o S3) y, desde la Fase 2, Google Workspace / Microsoft 365.
4. **Cero dependencias en CDNs externos.** Todo el JS/CSS va empaquetado en el plugin. Sin Google Fonts, sin jsDelivr, sin unpkg. Única excepción: Office.js en el runtime del complemento de Outlook (§0.1), porque Office lo exige.
5. **WYSIWYG real.** El canvas del editor renderiza HTML email-safe (tablas + inline CSS) idéntico al output. Lo que ves es lo que se envía.
6. **Edición fuera del canvas.** El texto se edita en el sidebar derecho con Tiptap, no en contenteditable directo. Esto elimina los bugs de cursor/selección típicos de editores email.
7. **Inmutabilidad del schema.** Cada operación produce un nuevo árbol completo. Undo/redo es trivial. Tests son fáciles.
8. **Aislamiento entre usuarios WP.** Cada usuario ve solo sus firmas. Validación de ownership en cada endpoint.
9. **Schema versionado.** Toda firma tiene `schema_version`. Cambios de schema requieren migración explícita.
10. **No reinventar lo que WordPress ya da bien.** Auth, REST API, capabilities, nonces, i18n, options, transients: usar lo nativo.

---

## 2. Stack Técnico

### 2.1. Backend (PHP)

| Tech | Versión | Notas |
|------|---------|-------|
| WordPress | 6.0+ | Compatibilidad amplia |
| PHP | 7.4+ (target 8.0–8.3) | `declare(strict_types=1)` siempre |
| MySQL/MariaDB | 5.7+ / 10.3+ | Estándar |
| Estándar de código | WordPress Coding Standards (WPCS) | Con excepciones documentadas en `phpcs.xml.dist` |
| Autoloader | Custom PSR-4 | Sin Composer en runtime |
| Linter | PHP_CodeSniffer + `WordPress` ruleset + `PHPCompatibility` | |
| Testing | PHPUnit 9 + Brain Monkey | Mock de funciones WP |

### 2.2. Frontend (editor en iframe)

| Tech | Versión | Justificación |
|------|---------|---------------|
| Framework | **React 18** | dnd-kit y Tiptap funcionan óptimo |
| Lenguaje | TypeScript 5+ strict | Imprescindible |
| Build | Vite 5+ | DX moderno |
| Drag-and-drop | `@dnd-kit/core` + `@dnd-kit/sortable` | Estándar moderno |
| Editor de texto | `@tiptap/react` + extensiones | Basado en ProseMirror |
| Estado | Zustand 4 + immer | Inmutable, ligero |
| UI components | shadcn/ui (sobre Radix) | Copy-paste, premium look |
| Estilos | Tailwind CSS 3+ | Sin prefix dentro del iframe |
| Iconos | `lucide-react` (tree-shaken) | Solo los iconos usados |
| Color picker | `react-colorful` | ~2KB, moderno |
| Animaciones | CSS (`framer-motion` se retiró en la 1.5.0) | Respeta `prefers-reduced-motion` |
| Image utils | `browser-image-compression` | Resize/compresión client-side |
| Linter | ESLint + `@typescript-eslint` | Estándar |
| Formatter | Prettier | Estándar |
| Testing | Vitest + Testing Library | Moderno |

### 2.3. Bundle target

- editor.js gzipped: < 600 KB
- editor.css gzipped: < 80 KB

### 2.4. Restricciones absolutas

El plugin **NO PUEDE** usar:
- `exec()`, `shell_exec()`, `proc_open()`, `system()`, `passthru()`
- `eval()`, `create_function()`
- Sessions PHP nativas (`session_start()`)
- CDNs externos en runtime
- jQuery dentro del iframe del editor
- Composer install en el servidor del comprador (todo pre-vendored)
- Bibliotecas con licencia incompatible con GPL

---

## 3. Arquitectura General

### 3.1. Vista de alto nivel

```
┌──────────────────────────────────────────────────────────────────┐
│                    WordPress (cualquier hosting)                  │
│                                                                    │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │ Plugin Imagina Signatures                                   │  │
│  │                                                              │  │
│  │ ┌─ wp-admin pages ─────────────────────────────────────┐   │  │
│  │ │  Dashboard / Listado / Settings (PHP renderizadas)    │   │  │
│  │ │  Editor: página que monta un <iframe> a pantalla       │   │  │
│  │ │  completa con la app React                             │   │  │
│  │ └────────────────────────────────────────────────────────┘   │  │
│  │                                                              │  │
│  │ ┌─ REST API /wp-json/imagina-signatures/v1/ ──────────┐   │  │
│  │ │  signatures, templates, assets, upload, me            │   │  │
│  │ │  + endpoint que sirve el HTML del iframe              │   │  │
│  │ └────────────────────────────────────────────────────────┘   │  │
│  │                                                              │  │
│  │ ┌─ Storage (configurable) ────────────────────────────┐   │  │
│  │ │  MediaLibraryDriver  |  S3Driver (opcional)           │   │  │
│  │ └────────────────────────────────────────────────────────┘   │  │
│  │                                                              │  │
│  │ ┌─ DB tables ──────────────────────────────────────────┐   │  │
│  │ │  imgsig_signatures, imgsig_templates, imgsig_assets   │   │  │
│  │ └────────────────────────────────────────────────────────┘   │  │
│  └────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────┘
```

### 3.2. Flujo de datos del editor

```
Usuario edita en el iframe
        ↓
schemaStore (Zustand + immer) actualiza
        ↓
Canvas re-renderiza (React)  +  historyStore guarda snapshot
        ↓
Debounced autosave (1.5s)
        ↓
fetch POST /wp-json/imagina-signatures/v1/signatures/{id}
        ↓
PHP valida, guarda JSON en imgsig_signatures.json_content
        ↓
Cuando usuario hace "Copy HTML":
        ↓
Compilador JSON → HTML email (en el browser)
        ↓
Clipboard API
```

### 3.3. Por qué iframe para el editor

> **Histórico (pre-1.0.6):** el editor ya no usa iframe. Ver §0.1 para la arquitectura actual.

WordPress admin tiene jQuery cargado, scripts antiguos, CSS global con selectors agresivos, y reset CSS que afecta a todo. Un iframe es la única forma garantizada de aislar el editor moderno (React 18 + Tailwind) de eso.

El iframe **no es contenido externo**: es nuestro propio HTML servido desde nuestro propio endpoint REST. Las cookies de WordPress llegan automáticamente, la auth funciona transparente.

---

## 4. Estructura de Archivos

```
imagina-signatures/
├── imagina-signatures.php            # Plugin main file (header + bootstrap)
├── uninstall.php                     # Cleanup al desinstalar
├── readme.txt                        # Formato WordPress
├── README.md                         # Para desarrolladores (GitHub)
├── CHANGELOG.md                      # Keep a Changelog format
├── LICENSE                           # GPL v2
├── CONTRIBUTING.md
├── CLAUDE.md                         # Este documento
├── composer.json                     # Solo desarrollo (linting, tests)
├── package.json
├── vite.config.ts
├── tsconfig.json
├── tailwind.config.ts
├── postcss.config.js
├── components.json                   # shadcn/ui config
├── .eslintrc.cjs
├── .prettierrc
├── phpcs.xml.dist
├── phpunit.xml.dist
├── .gitignore
├── .editorconfig
│
├── src/                              # PHP source (PSR-4)
│   ├── Core/
│   │   ├── Plugin.php                # Bootstrap singleton
│   │   ├── Activator.php
│   │   ├── Deactivator.php
│   │   ├── Uninstaller.php
│   │   ├── Installer.php             # DB schema runner
│   │   ├── Autoloader.php            # PSR-4 sin Composer
│   │   ├── Container.php             # DI simple
│   │   └── ServiceProvider.php
│   │
│   ├── Admin/
│   │   ├── AdminMenu.php             # Registra menús
│   │   ├── Pages/
│   │   │   ├── DashboardPage.php     # Listado de firmas
│   │   │   ├── EditorPage.php        # Mount point del iframe
│   │   │   ├── TemplatesPage.php     # Gestión de plantillas (admins)
│   │   │   └── SettingsPage.php      # Storage settings
│   │   ├── Notices.php
│   │   └── AssetEnqueuer.php         # Enqueue condicional
│   │
│   ├── Api/
│   │   ├── RestRouter.php            # Registra todos los routes
│   │   ├── BaseController.php        # Helpers comunes (perms, response)
│   │   ├── Controllers/
│   │   │   ├── SignaturesController.php
│   │   │   ├── TemplatesController.php
│   │   │   ├── AssetsController.php
│   │   │   ├── UploadController.php
│   │   │   ├── StorageController.php
│   │   │   ├── MeController.php
│   │   │   └── EditorIframeController.php  # Sirve el HTML del iframe
│   │   └── Middleware/
│   │       ├── CapabilityCheck.php
│   │       ├── OwnershipCheck.php
│   │       └── RateLimiter.php
│   │
│   ├── Models/
│   │   ├── BaseModel.php
│   │   ├── Signature.php
│   │   ├── Template.php
│   │   └── Asset.php
│   │
│   ├── Repositories/
│   │   ├── BaseRepository.php
│   │   ├── SignatureRepository.php
│   │   ├── TemplateRepository.php
│   │   └── AssetRepository.php
│   │
│   ├── Services/
│   │   ├── SignatureService.php
│   │   ├── TemplateService.php
│   │   ├── HtmlSanitizer.php
│   │   └── JsonSchemaValidator.php
│   │
│   ├── Storage/
│   │   ├── StorageManager.php        # Factory según config
│   │   ├── Contracts/
│   │   │   └── StorageDriverInterface.php
│   │   ├── Drivers/
│   │   │   ├── MediaLibraryDriver.php
│   │   │   └── S3Driver.php
│   │   ├── S3/
│   │   │   ├── S3Client.php          # SigV4 minimalista propio
│   │   │   ├── SigV4Signer.php
│   │   │   ├── PresignedUrl.php
│   │   │   └── ProviderPresets.php
│   │   └── Dto/
│   │       ├── UploadResult.php
│   │       ├── PresignedResult.php
│   │       └── TestResult.php
│   │
│   ├── Security/
│   │   ├── Encryption.php            # openssl wrapper para credenciales S3
│   │   ├── CapabilitiesManager.php
│   │   ├── RateLimitStore.php        # Transients
│   │   └── InputSanitizer.php
│   │
│   ├── Setup/
│   │   ├── DefaultTemplatesSeeder.php
│   │   ├── SchemaMigrator.php
│   │   └── Migrations/
│   │       └── Migration_1_0_0.php
│   │
│   ├── Hooks/
│   │   ├── Actions.php               # Documentación de actions expuestas
│   │   └── Filters.php               # Documentación de filters expuestos
│   │
│   ├── Exceptions/
│   │   ├── ImaginaSignaturesException.php
│   │   ├── ValidationException.php
│   │   ├── StorageException.php
│   │   ├── OwnershipException.php
│   │   └── RateLimitException.php
│   │
│   └── Utils/
│       ├── Logger.php
│       ├── ArrayHelper.php
│       ├── DateHelper.php
│       └── HashHelper.php
│
├── assets/
│   ├── editor/                       # App React 18 del editor (iframe)
│   │   ├── src/
│   │   │   ├── main.tsx              # Entry, monta <App />
│   │   │   ├── App.tsx
│   │   │   ├── bridge/
│   │   │   │   ├── postMessageBridge.ts
│   │   │   │   ├── apiClient.ts
│   │   │   │   └── types.ts
│   │   │   ├── core/
│   │   │   │   ├── schema/           # Tipos del JSON
│   │   │   │   │   ├── signature.ts
│   │   │   │   │   ├── blocks.ts
│   │   │   │   │   ├── styles.ts
│   │   │   │   │   └── validators.ts
│   │   │   │   ├── compiler/         # JSON → HTML email
│   │   │   │   │   ├── compile.ts
│   │   │   │   │   ├── table-builder.ts
│   │   │   │   │   ├── inline-styles.ts
│   │   │   │   │   ├── outlook-fixes.ts
│   │   │   │   │   ├── minify.ts
│   │   │   │   │   └── validate.ts
│   │   │   │   ├── history/
│   │   │   │   │   └── historyStore.ts
│   │   │   │   └── blocks/           # Definición de bloques
│   │   │   │       ├── registry.ts
│   │   │   │       ├── text/
│   │   │   │       │   ├── TextBlock.tsx          # Canvas component
│   │   │   │       │   ├── TextProperties.tsx     # Sidebar properties
│   │   │   │       │   ├── compileText.ts         # JSON → HTML
│   │   │   │       │   └── definition.ts          # Registro en registry
│   │   │   │       ├── heading/
│   │   │   │       ├── image/
│   │   │   │       ├── avatar/
│   │   │   │       ├── divider/
│   │   │   │       ├── spacer/
│   │   │   │       ├── social-icons/
│   │   │   │       ├── contact-row/
│   │   │   │       ├── button-cta/
│   │   │   │       ├── disclaimer/
│   │   │   │       └── container/
│   │   │   ├── editor/
│   │   │   │   ├── EditorShell.tsx
│   │   │   │   ├── canvas/
│   │   │   │   │   ├── Canvas.tsx
│   │   │   │   │   ├── BlockRenderer.tsx
│   │   │   │   │   ├── SortableBlock.tsx
│   │   │   │   │   ├── SelectionOverlay.tsx
│   │   │   │   │   ├── HoverOverlay.tsx
│   │   │   │   │   ├── DropIndicators.tsx
│   │   │   │   │   ├── BlockToolbar.tsx
│   │   │   │   │   └── EmptyState.tsx
│   │   │   │   ├── sidebar-left/
│   │   │   │   │   ├── LeftSidebar.tsx
│   │   │   │   │   ├── BlockLibrary.tsx
│   │   │   │   │   ├── BlockCard.tsx
│   │   │   │   │   ├── LayersPanel.tsx
│   │   │   │   │   └── TemplatesTab.tsx
│   │   │   │   ├── sidebar-right/
│   │   │   │   │   ├── RightSidebar.tsx
│   │   │   │   │   ├── PropertyPanel.tsx
│   │   │   │   │   ├── CanvasProperties.tsx
│   │   │   │   │   ├── sections/
│   │   │   │   │   │   ├── PropertySection.tsx
│   │   │   │   │   │   ├── LayoutSection.tsx
│   │   │   │   │   │   ├── TypographySection.tsx
│   │   │   │   │   │   ├── BorderSection.tsx
│   │   │   │   │   │   └── BackgroundSection.tsx
│   │   │   │   │   └── inputs/
│   │   │   │   │       ├── ColorInput.tsx
│   │   │   │   │       ├── DimensionInput.tsx
│   │   │   │   │       ├── PaddingInput.tsx
│   │   │   │   │       ├── FontFamilyInput.tsx
│   │   │   │   │       ├── FontWeightInput.tsx
│   │   │   │   │       └── ToggleInput.tsx
│   │   │   │   ├── topbar/
│   │   │   │   │   ├── Topbar.tsx
│   │   │   │   │   ├── DeviceSwitcher.tsx
│   │   │   │   │   ├── HistoryControls.tsx
│   │   │   │   │   ├── SaveIndicator.tsx
│   │   │   │   │   ├── PreviewButton.tsx
│   │   │   │   │   └── ExportMenu.tsx
│   │   │   │   ├── modals/
│   │   │   │   │   ├── PreviewModal.tsx
│   │   │   │   │   ├── ExportModal.tsx
│   │   │   │   │   └── TemplatePicker.tsx
│   │   │   │   └── shortcuts/
│   │   │   │       └── useKeyboardShortcuts.ts
│   │   │   ├── stores/
│   │   │   │   ├── schemaStore.ts
│   │   │   │   ├── selectionStore.ts
│   │   │   │   ├── editorStore.ts
│   │   │   │   ├── deviceStore.ts
│   │   │   │   └── persistenceStore.ts
│   │   │   ├── components/
│   │   │   │   ├── ui/               # shadcn/ui
│   │   │   │   │   ├── button.tsx
│   │   │   │   │   ├── input.tsx
│   │   │   │   │   ├── label.tsx
│   │   │   │   │   ├── tabs.tsx
│   │   │   │   │   ├── dialog.tsx
│   │   │   │   │   ├── tooltip.tsx
│   │   │   │   │   ├── separator.tsx
│   │   │   │   │   ├── scroll-area.tsx
│   │   │   │   │   ├── select.tsx
│   │   │   │   │   ├── popover.tsx
│   │   │   │   │   ├── slider.tsx
│   │   │   │   │   ├── toggle.tsx
│   │   │   │   │   └── toast.tsx
│   │   │   │   └── shared/
│   │   │   │       ├── BlockIcon.tsx
│   │   │   │       ├── ImageUploader.tsx
│   │   │   │       └── VariablePill.tsx
│   │   │   ├── hooks/
│   │   │   │   ├── useSchema.ts
│   │   │   │   ├── useSelection.ts
│   │   │   │   ├── useDragAndDrop.ts
│   │   │   │   ├── useAutosave.ts
│   │   │   │   └── useImageUpload.ts
│   │   │   ├── tiptap/
│   │   │   │   ├── TiptapEditor.tsx
│   │   │   │   └── extensions/
│   │   │   │       ├── EmailSafeFormatting.ts
│   │   │   │       ├── VariablePill.ts
│   │   │   │       └── EmailLink.ts
│   │   │   ├── utils/
│   │   │   │   ├── idGenerator.ts
│   │   │   │   ├── tree.ts
│   │   │   │   ├── clipboard.ts
│   │   │   │   ├── debounce.ts
│   │   │   │   └── cn.ts             # className merger
│   │   │   ├── i18n/
│   │   │   │   ├── translations.ts
│   │   │   │   └── helpers.ts
│   │   │   ├── styles/
│   │   │   │   ├── globals.css       # Tailwind base + tokens
│   │   │   │   └── canvas.css        # Reset email del canvas
│   │   │   └── constants.ts
│   │   ├── public/
│   │   │   └── icons/                # SVG redes sociales
│   │   └── index.html                # Solo para `vite dev`
│   │
│   ├── admin/                        # Vistas de wp-admin (no iframe)
│   │   ├── src/
│   │   │   ├── settings.tsx
│   │   │   ├── storage.tsx
│   │   │   └── dashboard.tsx
│   │   └── styles/
│   │       └── admin.css
│   │
│   └── shared/                       # Compartido editor + admin
│       ├── api-types.ts
│       └── constants.ts
│
├── build/                            # Output de Vite (committed para distribución)
│   ├── editor.js
│   ├── editor.css
│   ├── admin.js
│   └── admin.css
│
├── templates/                        # Plantillas pre-built (JSON files)
│   ├── corporate-classic.json
│   ├── minimal-modern.json
│   ├── sales-active.json
│   ├── medical.json
│   ├── legal.json
│   ├── creative.json
│   ├── developer.json
│   ├── tech-startup.json
│   ├── consultant.json
│   └── e-commerce.json
│
├── languages/
│   ├── imagina-signatures.pot
│   ├── imagina-signatures-es_ES.po
│   ├── imagina-signatures-es_ES.mo
│   ├── imagina-signatures-es_CO.po
│   ├── imagina-signatures-es_CO.mo
│   ├── imagina-signatures-en_US.po
│   └── imagina-signatures-en_US.mo
│
├── docs/                             # Ayuda que viaja en el ZIP (generada: no editar los .html)
│   ├── index.html                    # Elige el idioma del navegador
│   ├── es/*.html                     # Una página por tarea
│   ├── en/*.html                     # Las mismas páginas, con los mismos nombres
│   └── assets/                       # help.css (a mano), icon.svg, es/*.webp, en/*.webp
│
├── tests/
│   ├── php/
│   │   ├── Unit/
│   │   ├── Integration/
│   │   └── bootstrap.php
│   └── js/
│       ├── compiler/
│       ├── stores/
│       └── setup.ts
│
├── vendor/                           # Pre-vendored mínimo (commited)
│   └── autoload.php                  # Custom PSR-4
│
├── scripts/
│   ├── docs/                         # Fuentes y generador de la ayuda (pages/{es,en}/*.md)
│   ├── docs-screenshots.cjs          # Capturas de la ayuda, desde un WordPress de pruebas
│   ├── build-zip.sh
│   ├── update-version.sh
│   └── make-pot.sh
│
└── .github/
    └── workflows/
        ├── ci.yml
        └── release.yml
```

**Reglas estrictas:**
- `build/` se commitea (necesario para distribución del ZIP)
- `node_modules/` NO se commitea
- `vendor/` SÍ se commitea (pre-vendoring)
- `.vscode/`, `.idea/` en `.gitignore`
- Nada en la raíz salvo lo listado

---

## 5. Convenciones de Código PHP

### 5.1. Estilo

- WPCS como base, con excepciones documentadas en `phpcs.xml.dist`
- PSR-4 para autoloading: `ImaginaSignatures\Core\Plugin` → `src/Core/Plugin.php`
- Tabs para indentación (WPCS lo exige)
- Yoda conditions: `if ( 'value' === $var )`
- Llaves SIEMPRE incluso en if de una línea
- `declare(strict_types=1);` en todo archivo PHP nuevo
- Type hints en todos los parámetros y returns
- Property types en clases (PHP 7.4+)
- Constructor property promotion (PHP 8.0+) cuando sea posible

### 5.2. Naming

```php
// Clases: PascalCase
class SignatureService {}
class S3Driver {}

// Métodos y funciones: snake_case
public function create_signature( int $user_id, array $data ): Signature {}
function imgsig_get_plugin_version(): string {}

// Propiedades y variables: snake_case
private string $api_endpoint;
$user_id = get_current_user_id();

// Constantes: SCREAMING_SNAKE_CASE
const DEFAULT_PAGE_SIZE = 20;
const STATUS_DRAFT = 'draft';

// Hooks: prefijo + slash
do_action( 'imgsig/signature/created', $signature );
apply_filters( 'imgsig/signature/before_save', $data );

// Tablas: prefijo
$table = $wpdb->prefix . 'imgsig_signatures';

// Options: prefijo (underscore)
get_option( 'imgsig_storage_config' );

// Capabilities: prefijo (underscore)
'imgsig_use_signatures'
```

### 5.3. PHPDoc

Toda clase y método público necesita docblock:

```php
/**
 * Service for managing signature CRUD operations.
 *
 * Handles validation, ownership checks, and integration with the active
 * storage driver. All public methods are user-scoped.
 *
 * @since 1.0.0
 * @package ImaginaSignatures\Services
 */
class SignatureService {

    /**
     * Creates a new signature for the given user.
     *
     * @since 1.0.0
     *
     * @param int   $user_id User ID who owns the signature.
     * @param array $data    Signature data (name, json_content, template_id).
     *
     * @return Signature The created signature model.
     *
     * @throws ValidationException If data fails schema validation.
     */
    public function create_signature( int $user_id, array $data ): Signature {
        // ...
    }
}
```

### 5.4. Manejo de errores

```php
// Excepciones tipadas en src/Exceptions/
class ImaginaSignaturesException extends \RuntimeException {}
class ValidationException extends ImaginaSignaturesException {
    public function __construct( string $message, public readonly array $errors = [] ) {
        parent::__construct( $message );
    }
}
class StorageException extends ImaginaSignaturesException {}
class OwnershipException extends ImaginaSignaturesException {}

// Conversión a WP_Error en Controllers:
try {
    $signature = $this->service->create_signature( $user_id, $data );
    return rest_ensure_response( $signature->to_array() );
} catch ( ValidationException $e ) {
    return new \WP_Error(
        'imgsig_validation_failed',
        $e->getMessage(),
        [ 'status' => 400, 'errors' => $e->errors ]
    );
} catch ( OwnershipException $e ) {
    return new \WP_Error( 'imgsig_forbidden', $e->getMessage(), [ 'status' => 403 ] );
}
```

### 5.5. Queries DB

```php
// SIEMPRE $wpdb->prepare() con valores dinámicos
$results = $wpdb->get_results( $wpdb->prepare(
    "SELECT * FROM {$wpdb->prefix}imgsig_signatures
     WHERE user_id = %d AND status = %s
     ORDER BY updated_at DESC LIMIT %d",
    $user_id,
    $status,
    $limit
) );

// PROHIBIDO concatenar valores en SQL
// MAL: "WHERE user_id = $user_id"

// Prefix dinámico siempre
$table = $wpdb->prefix . 'imgsig_signatures';

// Helpers comunes en Repositories
class SignatureRepository extends BaseRepository {
    public function find_by_user( int $user_id, array $args = [] ): array {}
    public function count_by_user( int $user_id ): int {}
    public function find_owned_by( int $signature_id, int $user_id ): ?Signature {}
}
```

### 5.6. Sanitización y escape

Triple regla:
1. **Sanitiza** al recibir input
2. **Valida** según schema
3. **Escapa** al output

```php
// Input
$name = sanitize_text_field( wp_unslash( $request->get_param( 'name' ) ?? '' ) );

// Output HTML
echo '<h2>' . esc_html( $signature->name ) . '</h2>';
echo '<a href="' . esc_url( $url ) . '">';
echo '<input value="' . esc_attr( $value ) . '">';

// JS context
wp_localize_script( 'imagina-signatures-admin', 'IMGSIG_ADMIN', [
    'apiUrl' => esc_url_raw( rest_url( 'imagina-signatures/v1' ) ),
    'nonce'  => wp_create_nonce( 'wp_rest' ),
] );
```

### 5.7. Hooks expuestos

```php
// Acciones: imgsig/{entity}/{event}
do_action( 'imgsig/signature/before_create', array $data, int $user_id );
do_action( 'imgsig/signature/created', Signature $signature );
do_action( 'imgsig/signature/before_update', Signature $old, array $changes );
do_action( 'imgsig/signature/updated', Signature $signature );
do_action( 'imgsig/signature/before_delete', Signature $signature );
do_action( 'imgsig/signature/deleted', int $signature_id );
do_action( 'imgsig/asset/uploaded', Asset $asset );
do_action( 'imgsig/asset/deleted', int $asset_id );
do_action( 'imgsig/storage/driver_changed', string $old_driver, string $new_driver );
do_action( 'imgsig/template/created', Template $template );

// Filtros: imgsig/{noun}/{adjective}
$data    = apply_filters( 'imgsig/signature/data_before_save', array $data, string $context );
$html    = apply_filters( 'imgsig/signature/compiled_html', string $html, Signature $signature );
$trusted = apply_filters( 'imgsig/deploy/address_is_trusted', bool $trusted, int $user_id );        // 1.3.2
$handles = apply_filters( 'imgsig/admin/keep_assets', string[] $handles, string $hook_suffix );     // 1.3.2
$keys    = apply_filters( 'imgsig/signature/stale_meta_keys', string[] $keys ); // 1.3.0: user meta que desactualiza el HTML
$drivers = apply_filters( 'imgsig/storage/available_drivers', array $drivers );
```

Documentar todos en `src/Hooks/Actions.php` y `src/Hooks/Filters.php`.

### 5.8. Inyección de dependencias

```php
// src/Core/Container.php — DI minimalista
class Container {
    private array $bindings = [];
    private array $instances = [];

    public function bind( string $abstract, callable $factory ): void {
        $this->bindings[ $abstract ] = $factory;
    }

    public function singleton( string $abstract, callable $factory ): void {
        $this->bind( $abstract, function () use ( $factory, $abstract ) {
            return $this->instances[ $abstract ] ??= $factory( $this );
        } );
    }

    public function make( string $abstract ): mixed {
        if ( ! isset( $this->bindings[ $abstract ] ) ) {
            throw new \RuntimeException( "No binding for {$abstract}" );
        }
        return ( $this->bindings[ $abstract ] )( $this );
    }
}

// Inyección por constructor:
class SignatureService {
    public function __construct(
        private SignatureRepository $repo,
        private JsonSchemaValidator $validator,
        private Logger $logger
    ) {}
}
```

### 5.9. Fechas

- UTC en DB: `gmdate( 'Y-m-d H:i:s' )`
- Display en timezone del sitio: `wp_date()`
- Comparaciones con timestamps, no strings

### 5.10. Reglas anti-conflicto

- No modificar globals de WP sin restaurar
- No override de funciones core
- No `session_start()`
- Siempre capability checks antes de operaciones
- CSS aislado con `body.imagina-signatures-page` o dentro del iframe

---

## 6. Convenciones TypeScript

### 6.1. Estilo

- TypeScript strict mode (`"strict": true`)
- No `any` salvo interop justificado con comentario
- Imports absolutos desde `@/`
- 2 espacios indentación
- Single quotes
- Trailing commas en multilinea
- Semicolons sí
- Functional components únicamente
- Hooks rules (eslint-plugin-react-hooks)

### 6.2. Naming

```typescript
// Componentes: PascalCase
function SignatureCard() {}

// Hooks: useCamelCase
function useSignature(id: number) {}

// Stores Zustand: useCamelCaseStore
const useSchemaStore = create<SchemaState>()(...);

// Tipos: PascalCase
interface SignatureSchema {}
type BlockType = 'text' | 'image';

// Constantes módulo: SCREAMING_SNAKE_CASE
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

// Variables: camelCase
const signatureId = 42;

// Archivos:
//   Componentes: PascalCase.tsx
//   Hooks/utils/stores: camelCase.ts
//   Tipos/schemas: camelCase.ts
```

### 6.3. Componentes

```tsx
import { FC } from 'react';
import type { Signature } from '@/core/schema/signature';

interface SignatureCardProps {
  signature: Signature;
  onEdit?: (id: number) => void;
}

export const SignatureCard: FC<SignatureCardProps> = ({ signature, onEdit }) => {
  return <div className="rounded-lg border p-4">{/* ... */}</div>;
};
```

Reglas:
- Una exportación principal por archivo
- Props tipadas con interface
- No `default export`
- Imports ordenados: React → libs → internas → tipos → estilos

### 6.4. Estado con Zustand

```typescript
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

interface SchemaState {
  schema: SignatureSchema;
  addBlock: (block: Block, parentId?: string) => void;
  updateBlock: (id: string, updates: Partial<Block>) => void;
  deleteBlock: (id: string) => void;
}

export const useSchemaStore = create<SchemaState>()(
  devtools(
    immer((set) => ({
      schema: createEmptySchema(),
      addBlock: (block, parentId) => set((state) => {
        // Mutación segura via immer
      }),
      updateBlock: (id, updates) => set((state) => {
        const block = findBlockById(state.schema.blocks, id);
        if (block) Object.assign(block, updates);
      }),
      deleteBlock: (id) => set((state) => {
        state.schema.blocks = state.schema.blocks.filter((b) => b.id !== id);
      }),
    })),
    { name: 'schema-store' }
  )
);
```

Reglas:
- Un store por dominio (no mega-store)
- Selectors granulares: `useSchemaStore((s) => s.schema)` no `useSchemaStore()`
- Devtools middleware en desarrollo
- Immer para mutaciones complejas

### 6.5. i18n

```tsx
import { __ } from '@/i18n/helpers';

<h1>{__('My Signatures')}</h1>
<p>{__('Created on %s', formattedDate)}</p>
```

Helper interno carga del bundle de traducciones inyectado por PHP (`window.IMGSIG_EDITOR_CONFIG.translations`).

Regla: TODO string visible debe pasar por `__()`. Nunca hardcoded.

Cantidades: nunca `"%s item(s)"`. Usa `_n('%s item', '%s items', count, String(count))` (JS, `@/i18n/helpers` / `@admin/i18n`) o `_n()` de WordPress en PHP. Un msgid no puede ser sustantivo y verbo a la vez ("Copy"): usa textos distintos.

### 6.6. Tailwind dentro del iframe

Como el iframe es un contexto aislado, Tailwind se usa **sin prefix** (default):

```typescript
// tailwind.config.ts (para el editor)
export default {
  content: ['./assets/editor/src/**/*.{ts,tsx,html}'],
  theme: { /* tokens propios */ },
};
```

Para `assets/admin/` (vistas de WP admin fuera del iframe), Tailwind sí lleva prefix `is-`.

### 6.7. Performance

- Code splitting por ruta (dashboard del editor, modal de plantillas)
- Lazy load de componentes pesados (TiptapEditor, ColorPicker)
- Debounce en autoguardado (1500ms)
- `useMemo` en cálculos del compilador
- `React.memo` en bloques del canvas para no re-renderizar todo el árbol

---

## 7. Modelo de Datos

### 7.1. Schema SQL

```sql
-- Firmas (user-scoped)
CREATE TABLE {prefix}imgsig_signatures (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(255) NOT NULL,
    json_content LONGTEXT NOT NULL,
    html_cache LONGTEXT NULL,
    preview_url TEXT NULL,
    template_id BIGINT UNSIGNED NULL,
    status ENUM('draft','ready','archived') NOT NULL DEFAULT 'draft',
    schema_version VARCHAR(10) NOT NULL DEFAULT '1.0',
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_user_updated (user_id, updated_at DESC),
    KEY idx_status (status),
    KEY idx_template (template_id)
) {charset_collate};

-- Plantillas (globales, gestionadas por admin)
CREATE TABLE {prefix}imgsig_templates (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    slug VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL DEFAULT 'general',
    description TEXT NULL,
    preview_url TEXT NULL,
    json_content LONGTEXT NOT NULL,
    is_system TINYINT(1) NOT NULL DEFAULT 0,
    sort_order INT NOT NULL DEFAULT 0,
    schema_version VARCHAR(10) NOT NULL DEFAULT '1.0',
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uniq_slug (slug),
    KEY idx_category (category)
) {charset_collate};

-- Assets (user-scoped)
CREATE TABLE {prefix}imgsig_assets (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    storage_driver VARCHAR(50) NOT NULL,
    storage_key TEXT NOT NULL,
    public_url TEXT NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    size_bytes BIGINT UNSIGNED NOT NULL,
    width INT UNSIGNED NULL,
    height INT UNSIGNED NULL,
    hash_sha256 CHAR(64) NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_user_created (user_id, created_at DESC),
    KEY idx_hash (hash_sha256)
) {charset_collate};
```

### 7.2. Migraciones

```php
class SchemaMigrator {
    private const SCHEMA_VERSIONS = [
        '1.0.0' => Migration_1_0_0::class,
    ];

    public function migrate(): void {
        $current = get_option( 'imgsig_schema_version', '0.0.0' );
        foreach ( self::SCHEMA_VERSIONS as $version => $migration_class ) {
            if ( version_compare( $current, $version, '<' ) ) {
                ( new $migration_class() )->up();
                update_option( 'imgsig_schema_version', $version );
            }
        }
    }
}
```

### 7.3. Options registradas

```php
const OPTIONS = [
    'imgsig_version'         => '1.0.0',
    'imgsig_schema_version'  => '1.0.0',
    'imgsig_storage_driver'  => 'media_library',  // 'media_library' | 's3'
    'imgsig_storage_config'  => '',               // ENCRYPTED JSON (S3 creds)
    'imgsig_settings'        => [
        'enable_logs'           => false,
        'rate_limit_uploads'    => 10,
        'rate_limit_signatures' => 30,
        'auto_compress_images'  => true,
    ],
];
```

---

## 8. Schema JSON de Firma

### 8.1. Tipos TypeScript (fuente de verdad)

```typescript
// src/core/schema/signature.ts
export type SchemaVersion = '1.0';

export interface SignatureSchema {
  schema_version: SchemaVersion;
  meta: SignatureMeta;
  canvas: CanvasConfig;
  blocks: Block[];
  variables: Record<string, string>;
}

export interface SignatureMeta {
  created_at: string;       // ISO 8601 UTC
  updated_at: string;
  editor_version: string;
}

export interface CanvasConfig {
  width: number;            // 320–800, default 600
  background_color: string;
  font_family: string;
  font_size: number;
  text_color: string;
  link_color: string;
}

export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface BlockBase {
  id: string;               // unique within signature, generado en cliente
  type: string;
  padding?: Padding;
  visible?: boolean;        // default true
}

export type Block =
  | TextBlock
  | HeadingBlock
  | ImageBlock
  | AvatarBlock
  | DividerBlock
  | SpacerBlock
  | SocialIconsBlock
  | ContactRowBlock
  | ButtonCtaBlock
  | DisclaimerBlock
  | ContainerBlock;

// Tipos individuales por bloque definidos en src/core/schema/blocks.ts
```

### 8.2. Validación

PHP y TS validan equivalentemente. Validar SIEMPRE antes de persistir.

```php
// src/Services/JsonSchemaValidator.php
class JsonSchemaValidator {
    public function validate( array $data ): ValidationResult {
        $errors = [];
        if ( ! isset( $data['schema_version'] ) || '1.0' !== $data['schema_version'] ) {
            $errors[] = [ 'path' => 'schema_version', 'message' => 'Invalid schema version' ];
        }
        // Validación recursiva de bloques
        return new ValidationResult( empty( $errors ), $errors );
    }
}
```

### 8.3. Versionado

Cuando aparezca `1.1`, incluir migrador en TS y PHP. Las firmas viejas se migran al cargarse.

---

## 9. Pipeline de Compilación a HTML Email

### 9.1. Visión general

```
SignatureSchema (JSON)
    ↓
Por cada bloque: blockRegistry[type].compile(block, ctx)
    ↓
Concatenación + email shell wrapper
    ↓
Inline CSS (función propia, no juice externo)
    ↓
Outlook fixes (VML, mso conditionals)
    ↓
Minify (whitespace, comments)
    ↓
HTML final + warnings
```

**1.4.0:** el compilador existe en TypeScript (editor) y en PHP (`src/Render/`, lo que se envía); ver §0.1. NO usamos MJML — escribimos un compilador propio que genera tablas anidadas + inline CSS directamente.

### 9.2. Función principal

```typescript
// src/core/compiler/compile.ts
export interface CompileContext {
  canvas: CanvasConfig;
  variables: Record<string, string>;
  warnings: string[];
}

export interface CompileResult {
  html: string;
  warnings: string[];
  size: number;
}

export function compileSignature(schema: SignatureSchema): CompileResult {
  const ctx: CompileContext = {
    canvas: schema.canvas,
    variables: schema.variables,
    warnings: [],
  };

  // 1. Compile each block
  const blocksHtml = schema.blocks
    .map((block) => {
      const def = blockRegistry[block.type];
      if (!def) {
        ctx.warnings.push(`Unknown block type: ${block.type}`);
        return '';
      }
      return def.compile(block as never, ctx);
    })
    .join('\n');

  // 2. Wrap in email shell (DOCTYPE, mso conditionals, container table)
  const shellHtml = wrapInEmailShell(blocksHtml, schema.canvas);

  // 3. Outlook-specific fixes
  const withFixes = applyOutlookFixes(shellHtml);

  // 4. Minify
  const minified = minifyHtml(withFixes);

  // 5. Validate
  const validations = validateEmailHtml(minified);

  return {
    html: minified,
    warnings: [...ctx.warnings, ...validations],
    size: new Blob([minified]).size,
  };
}
```

### 9.3. Email shell

```typescript
// src/core/compiler/table-builder.ts
export function wrapInEmailShell(content: string, canvas: CanvasConfig): string {
  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<title>Email Signature</title>
</head>
<body style="margin:0;padding:0;background:${canvas.background_color};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${canvas.width}" style="border-collapse:collapse;width:${canvas.width}px;font-family:${canvas.font_family};color:${canvas.text_color};">
<tr><td>
${content}
</td></tr>
</table>
</body>
</html>`;
}
```

### 9.4. Inline styles helper

```typescript
// src/core/compiler/inline-styles.ts
export function stylesToInline(styles: Record<string, string | number | undefined>): string {
  return Object.entries(styles)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${kebabCase(k)}:${v}`)
    .join(';');
}

export function paddingToCss(p?: Padding): string {
  if (!p) return '0';
  return `${p.top}px ${p.right}px ${p.bottom}px ${p.left}px`;
}
```

### 9.5. Outlook fixes

VML para botones redondeados, mso-line-height-rule, etc. Implementación en `src/core/compiler/outlook-fixes.ts` siguiendo patrones documentados en https://www.caniemail.com.

### 9.6. Validador

```typescript
// src/core/compiler/validate.ts
export function validateEmailHtml(html: string): string[] {
  const warnings: string[] = [];
  const size = new Blob([html]).size;

  if (size > 102 * 1024) {
    warnings.push('HTML exceeds 102KB; Gmail will clip it.');
  }

  const imgs = html.match(/<img[^>]*>/gi) ?? [];
  imgs.forEach((img) => {
    if (!/alt=["'][^"']*["']/.test(img)) warnings.push('Image missing alt attribute');
    if (!/width=["']?\d+/.test(img)) warnings.push('Image missing width');
  });

  return warnings;
}
```

---

## 10. Sistema de Bloques

### 10.1. Definición

Cada bloque sigue el mismo contrato:

```typescript
// src/core/blocks/registry.ts
import type { LucideIcon } from 'lucide-react';
import type { Block, BlockBase } from '@/core/schema/blocks';

export interface BlockDefinition<T extends BlockBase = BlockBase> {
  type: string;
  label: string;
  description: string;
  icon: LucideIcon;
  category: 'basic' | 'content' | 'social' | 'layout';

  // Crear instancia con valores default
  create: () => T;

  // Componente que se renderiza en el canvas (DEBE producir HTML email-safe)
  Renderer: React.FC<{ block: T; isPreview?: boolean }>;

  // Componente del panel de propiedades en sidebar derecho
  PropertiesPanel: React.FC<{ block: T; onChange: (updates: Partial<T>) => void }>;

  // Función pura: bloque → string HTML email-safe
  compile: (block: T, ctx: CompileContext) => string;

  // Validación pre-render (opcional)
  validate?: (block: T) => string[];

  // Si acepta otros bloques como hijos
  acceptsChildren?: boolean;
}

export const blockRegistry: Record<string, BlockDefinition> = {};

export function registerBlock<T extends BlockBase>(definition: BlockDefinition<T>) {
  blockRegistry[definition.type] = definition as BlockDefinition;
}
```

### 10.2. Bloques del MVP

| Tipo | Categoría | Descripción |
|------|-----------|-------------|
| `text` | content | Texto rico con Tiptap (bold, italic, underline, link) |
| `heading` | content | Texto destacado (h1/h2 size) |
| `image` | content | Imagen con upload, alt, link, border-radius |
| `avatar` | content | Imagen circular (preset de image) |
| `divider` | layout | Línea horizontal con estilo |
| `spacer` | layout | Espacio vertical |
| `social_icons` | social | Fila de iconos de redes con presets |
| `contact_row` | content | Email/phone/web con iconos opcionales |
| `button_cta` | content | Botón con VML para Outlook |
| `disclaimer` | content | Texto legal pequeño |
| `container` | layout | Contenedor 2-column para layouts side-by-side |

### 10.3. Estructura por bloque

Cada bloque vive en su carpeta:

```
src/core/blocks/text/
├── definition.ts       # Registra en registry
├── TextBlock.tsx       # Renderer del canvas
├── TextProperties.tsx  # Panel del sidebar derecho
└── compileText.ts      # Función de compilación a HTML
```

### 10.4. Renderer del canvas

Los renderers devuelven JSX que **es HTML email**:

```tsx
// src/core/blocks/text/TextBlock.tsx
import { FC } from 'react';
import type { TextBlockType } from '@/core/schema/blocks';
import { paddingToCss } from '@/core/compiler/inline-styles';

export const TextBlock: FC<{ block: TextBlockType }> = ({ block }) => {
  return (
    <table
      role="presentation"
      cellPadding={0}
      cellSpacing={0}
      border={0}
      style={{ borderCollapse: 'collapse', width: '100%' }}
    >
      <tbody>
        <tr>
          <td
            style={{
              fontFamily: block.style.font_family,
              fontSize: `${block.style.font_size}px`,
              fontWeight: block.style.font_weight,
              color: block.style.color,
              lineHeight: block.style.line_height ?? 1.4,
              textAlign: block.style.text_align,
              padding: paddingToCss(block.padding),
            }}
            dangerouslySetInnerHTML={{ __html: block.content }}
          />
        </tr>
      </tbody>
    </table>
  );
};
```

### 10.5. Edición fuera del canvas

Cuando se selecciona un Text block, el sidebar derecho muestra Tiptap:

```tsx
// src/core/blocks/text/TextProperties.tsx
import { FC } from 'react';
import { TiptapEditor } from '@/tiptap/TiptapEditor';
import { PropertySection } from '@/editor/sidebar-right/sections/PropertySection';

export const TextProperties: FC<TextPropsProps> = ({ block, onChange }) => (
  <>
    <PropertySection title="Content">
      <TiptapEditor
        content={block.content}
        onChange={(html) => onChange({ content: html })}
        allowedFormats={['bold', 'italic', 'underline', 'link']}
      />
    </PropertySection>

    <PropertySection title="Typography">
      <FontFamilyInput value={block.style.font_family} onChange={(v) => onChange({ style: { ...block.style, font_family: v } })} />
      <DimensionInput label="Size" value={block.style.font_size} unit="px" />
      <FontWeightInput value={block.style.font_weight} />
      <ColorInput label="Color" value={block.style.color} />
    </PropertySection>

    <PropertySection title="Spacing">
      <PaddingInput value={block.padding} onChange={(p) => onChange({ padding: p })} />
    </PropertySection>
  </>
);
```

**Crítico:** No hay `contentEditable` directo en el canvas. Esto elimina toda la categoría de bugs de cursor/selección típicos.

### 10.6. Compile function

Cada bloque define una función pura `compile`:

```typescript
// src/core/blocks/text/compileText.ts
import type { TextBlockType } from '@/core/schema/blocks';
import type { CompileContext } from '@/core/compiler/compile';
import { stylesToInline, paddingToCss } from '@/core/compiler/inline-styles';
import { sanitizeEmailHtml } from '@/core/compiler/sanitize';

export function compileText(block: TextBlockType, ctx: CompileContext): string {
  const style = stylesToInline({
    font_family: block.style.font_family,
    font_size: `${block.style.font_size}px`,
    font_weight: block.style.font_weight,
    color: block.style.color,
    line_height: block.style.line_height ?? 1.4,
    text_align: block.style.text_align,
    padding: paddingToCss(block.padding),
  });

  // Sanitiza HTML del Tiptap a tags email-safe
  const safe = sanitizeEmailHtml(block.content, ctx.variables);

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;"><tr><td style="${style}">${safe}</td></tr></table>`;
}
```

---

## 11. Drag and Drop con dnd-kit

### 11.1. Setup base

```tsx
// src/editor/canvas/Canvas.tsx
import { DndContext, DragEndEvent, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';

export const Canvas: FC = () => {
  const blocks = useSchemaStore((s) => s.schema.blocks);
  const moveBlock = useSchemaStore((s) => s.moveBlock);
  const insertBlockFromLibrary = useSchemaStore((s) => s.insertBlockFromLibrary);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;

    if (active.data.current?.source === 'library') {
      insertBlockFromLibrary(active.data.current.blockType, over.id as string);
      return;
    }

    if (active.id !== over.id) {
      moveBlock(active.id as string, over.id as string);
    }
  };

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
        <div className="canvas-container">
          {blocks.map((block) => <SortableBlock key={block.id} block={block} />)}
        </div>
      </SortableContext>
      <DragOverlay>{/* preview during drag */}</DragOverlay>
    </DndContext>
  );
};
```

### 11.2. Drop indicators

dnd-kit no provee indicators visuales. Los construimos:

```tsx
// src/editor/canvas/DropIndicators.tsx
export const DropIndicator: FC<{ position: 'top' | 'bottom' }> = ({ position }) => (
  <div className={cn(
    'pointer-events-none absolute left-0 right-0 h-0.5 rounded-full bg-blue-500',
    position === 'top' ? '-top-px' : '-bottom-px',
  )} />
);
```

### 11.3. Containers anidados

Para bloques container, anidamos `SortableContext`:

```tsx
function ContainerBlock({ block }: Props) {
  return (
    <SortableContext items={block.children.map((c) => c.id)}>
      <table>...</table>
      {block.children.map((child) => <SortableBlock key={child.id} block={child} />)}
    </SortableContext>
  );
}
```

dnd-kit soporta nesting nativamente.

---

## 12. Tiptap (Edición de Texto)

### 12.1. Configuración email-safe

```tsx
// src/tiptap/TiptapEditor.tsx
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import { VariablePill } from './extensions/VariablePill';

export interface TiptapEditorProps {
  content: string;
  onChange: (html: string) => void;
  allowedFormats?: ('bold' | 'italic' | 'underline' | 'link')[];
}

export const TiptapEditor: FC<TiptapEditorProps> = ({ content, onChange, allowedFormats = ['bold', 'italic', 'underline', 'link'] }) => {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        bulletList: false,
        orderedList: false,
        blockquote: false,
        codeBlock: false,
        code: false,
        horizontalRule: false,
        bold: allowedFormats.includes('bold') && {},
        italic: allowedFormats.includes('italic') && {},
      }),
      allowedFormats.includes('underline') && Underline,
      allowedFormats.includes('link') && Link.configure({
        openOnClick: false,
        HTMLAttributes: { rel: 'noopener', target: '_blank' },
        validate: (url) => /^(https?:\/\/|mailto:|tel:)/.test(url),
      }),
      VariablePill,
    ].filter(Boolean) as never[],
    content,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });

  return (
    <div className="rounded-md border border-border">
      <TiptapToolbar editor={editor} formats={allowedFormats} />
      <EditorContent editor={editor} className="prose-sm min-h-[80px] p-3" />
    </div>
  );
};
```

### 12.2. Variables como pills

Las variables (`{{name}}`, `{{title}}`) se insertan como nodos no editables tipo pill (similar a mentions de Notion). Implementación en `src/tiptap/extensions/VariablePill.ts`.

---

## 13. Stores (Zustand)

### 13.1. schemaStore

```typescript
// src/stores/schemaStore.ts
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { useHistoryStore } from './historyStore';
import type { SignatureSchema, Block } from '@/core/schema/signature';

interface SchemaState {
  schema: SignatureSchema;
  setSchema: (schema: SignatureSchema) => void;
  addBlock: (block: Block, position?: number) => void;
  updateBlock: (id: string, updates: Partial<Block>) => void;
  deleteBlock: (id: string) => void;
  moveBlock: (id: string, targetId: string, position: 'before' | 'after') => void;
  duplicateBlock: (id: string) => void;
  updateCanvas: (updates: Partial<CanvasConfig>) => void;
  setVariable: (key: string, value: string) => void;
}

export const useSchemaStore = create<SchemaState>()(
  immer((set, get) => ({
    schema: createEmptySchema(),

    setSchema: (schema) => set({ schema }),

    addBlock: (block, position) => {
      useHistoryStore.getState().push(get().schema);
      set((state) => {
        if (position !== undefined) state.schema.blocks.splice(position, 0, block);
        else state.schema.blocks.push(block);
        state.schema.meta.updated_at = new Date().toISOString();
      });
    },

    updateBlock: (id, updates) => {
      // No snapshot per-keystroke; history captures on debounce
      set((state) => {
        const block = findBlockById(state.schema.blocks, id);
        if (block) Object.assign(block, updates);
      });
    },
    // ... resto
  })),
);
```

### 13.2. historyStore

```typescript
// src/stores/historyStore.ts
interface HistoryState {
  past: SignatureSchema[];
  future: SignatureSchema[];
  push: (schema: SignatureSchema) => void;
  undo: () => SignatureSchema | null;
  redo: () => SignatureSchema | null;
  clear: () => void;
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  past: [],
  future: [],
  push: (schema) => set((state) => ({
    past: [...state.past.slice(-49), structuredClone(schema)],
    future: [],
  })),
  undo: () => {
    const { past } = get();
    if (past.length === 0) return null;
    const previous = past[past.length - 1];
    set((state) => ({
      past: state.past.slice(0, -1),
      future: [useSchemaStore.getState().schema, ...state.future],
    }));
    return previous;
  },
  redo: () => {
    const { future } = get();
    if (future.length === 0) return null;
    const next = future[0];
    set((state) => ({
      past: [...state.past, useSchemaStore.getState().schema],
      future: state.future.slice(1),
    }));
    return next;
  },
  clear: () => set({ past: [], future: [] }),
}));
```

### 13.3. Otros stores

- `selectionStore` — block ID seleccionado, hover ID
- `editorStore` — sidebars abiertos/cerrados, tab activo
- `deviceStore` — desktop/mobile preview
- `persistenceStore` — saving status, dirty flag, last saved at

---

## 14. Integración con WordPress

> **Histórico (pre-1.0.6):** el editor ya no usa iframe. Ver §0.1 para la arquitectura actual.

### 14.1. La página del editor en wp-admin

```php
// src/Admin/Pages/EditorPage.php
declare(strict_types=1);

namespace ImaginaSignatures\Admin\Pages;

class EditorPage {

    public function render(): void {
        $signature_id = isset( $_GET['id'] ) ? (int) $_GET['id'] : 0;

        // Verificar ownership o que es nuevo
        if ( $signature_id > 0 ) {
            $signature = $this->repo->find( $signature_id );
            if ( ! $signature || $signature->user_id !== get_current_user_id() ) {
                wp_die( esc_html__( 'Signature not found or access denied.', 'imagina-signatures' ), 403 );
            }
        }

        $token = $this->generate_iframe_token( get_current_user_id(), $signature_id );
        $iframe_url = rest_url( 'imagina-signatures/v1/editor/iframe?token=' . urlencode( $token ) );

        ?>
        <div class="imagina-signatures-fullscreen">
            <iframe
                src="<?php echo esc_url( $iframe_url ); ?>"
                style="width:100vw;height:100vh;border:0;position:fixed;inset:0;z-index:100000;"
                allow="clipboard-write"
                title="Imagina Signatures Editor"
            ></iframe>
        </div>
        <style>
            #wpadminbar, #adminmenuwrap, #adminmenuback, #wpfooter { display:none !important; }
            html.wp-toolbar { padding-top: 0 !important; }
            #wpcontent, #wpbody-content { margin: 0 !important; padding: 0 !important; }
        </style>
        <?php
    }

    private function generate_iframe_token( int $user_id, int $signature_id ): string {
        $payload = [
            'user_id'      => $user_id,
            'signature_id' => $signature_id,
            'expires'      => time() + 3600,
        ];
        $json = wp_json_encode( $payload );
        return base64_encode( $json ) . '.' . wp_hash( $json );
    }
}
```

### 14.2. Endpoint que sirve el iframe HTML

```php
// src/Api/Controllers/EditorIframeController.php
declare(strict_types=1);

namespace ImaginaSignatures\Api\Controllers;

class EditorIframeController {

    public function serve_iframe( \WP_REST_Request $request ): void {
        $token = $request->get_param( 'token' );
        $payload = $this->verify_iframe_token( $token );

        if ( ! $payload || $payload['expires'] < time() ) {
            wp_die( esc_html__( 'Invalid or expired token.', 'imagina-signatures' ), 403 );
        }

        wp_set_current_user( $payload['user_id'] );

        $editor_js  = plugins_url( 'build/editor.js', IMGSIG_FILE );
        $editor_css = plugins_url( 'build/editor.css', IMGSIG_FILE );
        $api_base   = rest_url( 'imagina-signatures/v1' );
        $rest_nonce = wp_create_nonce( 'wp_rest' );

        $config = [
            'signatureId' => (int) $payload['signature_id'],
            'userId'      => (int) $payload['user_id'],
            'apiBase'     => $api_base,
            'restNonce'   => $rest_nonce,
            'locale'      => get_locale(),
            'pluginUrl'   => plugins_url( '', IMGSIG_FILE ),
        ];

        header( 'Content-Type: text/html; charset=utf-8' );
        header( 'X-Frame-Options: SAMEORIGIN' );
        header( "Content-Security-Policy: default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self';" );

        ?><!DOCTYPE html>
<html lang="<?php echo esc_attr( get_locale() ); ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Imagina Signatures Editor</title>
<link rel="stylesheet" href="<?php echo esc_url( $editor_css ); ?>">
</head>
<body>
<div id="imagina-editor-root"></div>
<script>window.IMGSIG_EDITOR_CONFIG = <?php echo wp_json_encode( $config ); ?>;</script>
<script src="<?php echo esc_url( $editor_js ); ?>"></script>
</body>
</html><?php
        exit;
    }
}
```

### 14.3. Bridge dentro del iframe

```typescript
// src/bridge/postMessageBridge.ts
type OutgoingMessage =
  | { type: 'ready' }
  | { type: 'dirty'; dirty: boolean }
  | { type: 'saved' }
  | { type: 'request-close' };

type IncomingMessage =
  | { type: 'force-save' }
  | { type: 'request-close' };

export class PostMessageBridge {
  private listeners = new Map<string, Set<(msg: IncomingMessage) => void>>();

  constructor(private parentOrigin: string = window.location.origin) {
    window.addEventListener('message', this.handleMessage);
  }

  send(message: OutgoingMessage): void {
    window.parent.postMessage({ source: 'imgsig-editor', ...message }, this.parentOrigin);
  }

  on<T extends IncomingMessage['type']>(type: T, callback: (msg: IncomingMessage) => void): () => void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(callback);
    return () => this.listeners.get(type)!.delete(callback);
  }

  private handleMessage = (event: MessageEvent) => {
    if (event.origin !== this.parentOrigin) return;
    if (event.data?.source !== 'imgsig-host') return;
    const callbacks = this.listeners.get(event.data.type);
    callbacks?.forEach((cb) => cb(event.data));
  };
}
```

### 14.4. API client del iframe

```typescript
// src/bridge/apiClient.ts
const config = (window as Window & { IMGSIG_EDITOR_CONFIG?: AppConfig }).IMGSIG_EDITOR_CONFIG!;

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) { super(message); }
}

export async function apiCall<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${config.apiBase}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-WP-Nonce': config.restNonce,
      ...options.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(error.code ?? 'unknown', error.message ?? 'Request failed', response.status);
  }

  return response.json();
}
```

---

## 15. Roles y Capabilities

Como NO tenemos sistema de planes ni rol custom, usamos las capabilities nativas de WordPress y agregamos una propia mínima:

### 15.1. Capabilities

```php
// src/Setup/CapabilitiesInstaller.php
class CapabilitiesInstaller {
    public function install(): void {
        // Por default: cualquier rol con `edit_posts` puede usar el plugin
        // (admins, editors, authors). Esto incluye admins automáticamente.
        $roles = [ 'administrator', 'editor', 'author' ];
        foreach ( $roles as $role_name ) {
            $role = get_role( $role_name );
            $role?->add_cap( 'imgsig_use_signatures' );
        }

        // Solo administradores gestionan plantillas y storage settings
        $admin = get_role( 'administrator' );
        $admin?->add_cap( 'imgsig_manage_templates' );
        $admin?->add_cap( 'imgsig_manage_storage' );
    }

    public function uninstall(): void {
        $caps = [ 'imgsig_use_signatures', 'imgsig_manage_templates', 'imgsig_manage_storage' ];
        foreach ( wp_roles()->roles as $role_name => $_ ) {
            $role = get_role( $role_name );
            if ( ! $role ) continue;
            foreach ( $caps as $cap ) $role->remove_cap( $cap );
        }
    }
}
```

### 15.2. Capabilities expuestas

| Capability | Quién la tiene | Para qué |
|-----------|----------------|----------|
| `imgsig_use_signatures` | admin, editor, author | Crear/editar/borrar **sus propias** firmas |
| `imgsig_manage_templates` | admin | CRUD de plantillas globales |
| `imgsig_manage_storage` | admin | Configurar storage settings |
| `imgsig_manage_team` | admin | Consola de equipo, grupos, campos de perfil, despliegue (Gmail / Outlook / invitaciones), asignar plantillas y **editar la firma de otro usuario en su nombre** (leer + guardar; no borrar / duplicar / marcar principal) |

### 15.3. Aislamiento entre usuarios

Cada query y endpoint filtra por `user_id`. El `OwnershipCheck` middleware se aplica a endpoints que reciben un signature_id:

```php
public function check_ownership( int $signature_id ): bool {
    $signature = $this->repo->find( $signature_id );
    if ( ! $signature ) return false;
    return $signature->user_id === get_current_user_id();
}
```

Los assets siguen la misma regla. Las plantillas son globales (cualquiera con `imgsig_use_signatures` puede usarlas, solo admins las gestionan).

---

## 16. REST API

### 16.1. Convenciones

- Namespace: `imagina-signatures/v1`
- Auth: cookie WP + nonce
- Errores: `WP_Error` con códigos `imgsig_*` y status HTTP correctos
- Paginación: `?page=1&per_page=20` con headers `X-WP-Total`, `X-WP-TotalPages`

### 16.2. Endpoints

```
=== Signatures (user-scoped) ===

GET    /signatures                      Lista firmas del usuario actual (`?trash=1`: las de la papelera, 1.4.0)
POST   /signatures                      Crear nueva firma
GET    /signatures/:id                  Obtener (valida ownership; 1.3.0: también [manage_team] en nombre del dueño → `on_behalf: true`)
PATCH  /signatures/:id                  Actualizar (ídem; el HTML lo dibuja el servidor y lo devuelve en `html`; el que envíe el cliente se ignora, 1.4.0).
                                        1.4.0: `expected_revision` → 409 `imgsig_conflict` {current} si el diseño guardado es otro; `overwrite` guarda la reemplazada en el historial
DELETE /signatures/:id                  A la papelera (1.4.0); `?force=true` borra definitivamente → {deleted, trashed}
POST   /signatures/:id/restore          Sacar de la papelera (1.4.0)
GET    /signatures/:id/revisions        Historial, lo más nuevo primero (1.4.0; mismo acceso que GET /signatures/:id)
                                        → [{id, author: {id, name, is_you}|null, name, revision, unsaved, created_at}] (autor y fecha de quien la reemplazó)
POST   /signatures/:id/revisions        {json_content, name?} Guarda en el historial un trabajo que no se pudo guardar (1.4.0)
GET    /signatures/:id/revisions/:rid   Una versión con `json_content` (lo que restauraría) y `partial` (solo los datos del dueño) (1.4.0)
POST   /signatures/:id/revisions/:rid/restore  Restaurar esa versión → la firma guardada (1.4.0)
POST   /signatures/:id/duplicate        Duplicar
POST   /signatures/:id/primary          Marcar como principal
POST   /signatures/test-send            Enviarse un correo de prueba

=== Templates (read open, write admin) ===

GET    /templates                       Lista plantillas (`?trash=1`: papelera, solo quien las gestiona, 1.4.0)
GET    /templates/:id                   Obtener
POST   /templates                       [admin] Crear
PATCH  /templates/:id                   [admin] Editar (json_content nuevo → propaga a las firmas vinculadas; 1.4.0: `expected_revision` → 409 `imgsig_conflict`)
DELETE /templates/:id                   [admin] A la papelera (1.4.0); `?force=true` borra definitivamente (sus firmas vinculadas pasan a `detached`)
POST   /templates/:id/restore           [admin] Sacar de la papelera (1.4.0)
GET    /templates/:id/revisions         [admin] Historial (1.4.0; `/:rid` y `/:rid/restore` como en las firmas; restaurar también propaga)

=== Plantillas vinculadas / consola de equipo (1.3.0) ===

POST   /admin/templates/:id/assign            [manage_team] {user_ids?, group_ids?, role?, all?, selection?, mode: linked|copy, make_primary, offset?}
                                              → {processed, created, updated, skipped, failed, failures[{user_id, name, message}], total,
                                              next_offset|null, selection?} (≤ 50 usuarios; con más, el primer lote devuelve la `selection`
                                              con la que pedir los siguientes, 1.5.0)
PATCH  /admin/groups/:id                      [manage_team] name, description, color, template_id, compliance_footer_override, give_template? → grupo + `people` (1.5.0):
                                              a cuántos miembros se dará la plantilla; sin `give_template`, solo si `template_id` cambió
GET    /admin/templates/:id/propagation       [manage_templates] Progreso de la propagación (opción imgsig_template_propagation)
GET    /admin/team                            [manage_team] ?search&group&state&page&per_page(≤100) → {items, total, page, per_page, total_pages,
                                              summary, channels} (+ X-WP-Total). state: all|no_signature|gmail_failed|not_installed|install_outdated|address_held
                                              y, desde 1.5.0, attention|draft|outdated|waiting|not_in_use|up_to_date; cada fila lleva `status`
POST   /admin/team/selection                  [manage_team] {search, group, state, exclude[]} → {selection, total, with_signature, address_held}:
                                              fija las personas del filtro durante 6 h (1.5.0; 409 imgsig_empty_selection). La aceptan como
                                              `selection` assign, approve-address, readiness, gmail/push e invitations (410 imgsig_selection_expired)
POST   /admin/team/approve-address            [manage_team] {user_ids[] | selection, offset} → {approved, processed, total, next_offset|null}: confirma
                                              direcciones retenidas, 100 por petición (1.3.2; por lotes desde 1.5.0)

=== Assets / Upload (user-scoped) ===

POST   /upload/init                     Solicita inicio de upload
POST   /upload/direct                   Upload server-side (Media Library)
POST   /upload/finalize                 Confirma upload (tras PUT a S3)
GET    /assets                          Lista del usuario
DELETE /assets/:id                      Borrar

=== Me ===

GET    /me                              Info del usuario actual + capabilities

=== Storage (admin only) ===

GET    /admin/storage                   Config (sin secretos)
PATCH  /admin/storage                   Actualizar config (encripta)
POST   /admin/storage/test              Probar conexión
POST   /admin/storage/migrate           Iniciar migración

=== Editor iframe ===

GET    /editor/iframe?token=...         Sirve HTML del editor

=== Outlook add-in (1.3.0; públicas, protegidas por la clave de despliegue) ===

GET    /outlook/manifest.xml?key=...    Manifiesto XML (también /outlook/manifest, &download=1)
GET    /outlook/signature?email=...     {html, hash, replace_client_signature} — cabecera X-Imgsig-Deploy-Key
GET    /admin/outlook                   [manage_team] Estado de la integración
POST   /admin/outlook                   [manage_team] enabled, replace_client_signature
POST   /admin/outlook/regenerate-key    [manage_team] Nueva clave (invalida el manifiesto anterior)

=== Actividad, estado y revisión (1.4.0) ===

GET    /admin/activity                  [manage_team] ?action (prefijos separados por comas)&actor_id&subject_id&person_id&page&per_page
                                        → entradas con nombres resueltos (+ X-WP-Total / X-WP-TotalPages)
GET    /admin/status                    [manage_team] {checks, checked_at, cron}; comprobaciones técnicas solo con manage_storage
POST   /admin/status/run                [manage_storage] Comprobaciones lentas (bucle REST, storage)
POST   /admin/status/retry-upgrade      [manage_storage] Reintenta la actualización de la base de datos
GET    /status/echo                     [pública] Solo dice si llegó la cabecera `X-Imgsig-Deploy-Key` (la que necesita Outlook); la usa la comprobación REST
GET    /admin/work                      [manage_team] Trabajo en cola: pendiente, desde cuándo, atrasado
POST   /admin/work/run                  [manage_team] Un lote de lo atrasado (≤ ~10 s); `busy: true` si otra pestaña o cron ya trabaja
POST   /admin/readiness                 [manage_team] {user_ids[] | group_id | all | selection, channel: gmail|install, offset}
                                        → {ready, warnings, errors, total, next_offset|null, people[]}
```

### 16.3. Estructura de Controller

```php
// src/Api/Controllers/SignaturesController.php
declare(strict_types=1);

namespace ImaginaSignatures\Api\Controllers;

class SignaturesController extends BaseController {

    public function __construct(
        private SignatureService $service,
        private SignatureRepository $repo
    ) {}

    public function register_routes(): void {
        register_rest_route( 'imagina-signatures/v1', '/signatures', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'index' ],
                'permission_callback' => [ $this, 'check_use' ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'create' ],
                'permission_callback' => [ $this, 'check_use' ],
                'args'                => $this->create_args(),
            ],
        ] );

        register_rest_route( 'imagina-signatures/v1', '/signatures/(?P<id>\d+)', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'show' ],
                'permission_callback' => [ $this, 'check_ownership' ],
            ],
            [
                'methods'             => 'PATCH',
                'callback'            => [ $this, 'update' ],
                'permission_callback' => [ $this, 'check_ownership' ],
            ],
            [
                'methods'             => 'DELETE',
                'callback'            => [ $this, 'delete' ],
                'permission_callback' => [ $this, 'check_ownership' ],
            ],
        ] );
    }

    public function check_use(): bool {
        return current_user_can( 'imgsig_use_signatures' );
    }

    public function check_ownership( \WP_REST_Request $request ): bool {
        if ( ! current_user_can( 'imgsig_use_signatures' ) ) return false;
        $id = (int) $request['id'];
        $signature = $this->repo->find( $id );
        return $signature && $signature->user_id === get_current_user_id();
    }

    // ... handlers
}
```

---

## 17. Sistema de Storage

### 17.1. Interface

```php
// src/Storage/Contracts/StorageDriverInterface.php
namespace ImaginaSignatures\Storage\Contracts;

interface StorageDriverInterface {
    public function supports_presigned_uploads(): bool;
    public function upload( string $source_path, string $destination_key, array $meta ): UploadResult;
    public function get_presigned_upload_url( string $key, string $content_type, int $max_size, int $expires_seconds ): PresignedResult;
    public function get_public_url( string $key ): string;
    public function delete( string $key ): bool;
    public function test_connection(): TestResult;
    public function get_id(): string;
    public function is_configured(): bool;
}
```

### 17.2. MediaLibraryDriver

- Sube a `wp-content/uploads/imagina-signatures/{user_id}/`
- Usa `wp_handle_sideload()` 
- Cero configuración requerida
- Funciona en cualquier hosting

### 17.3. S3Driver

- Implementación SigV4 propia (~150 líneas, sin AWS SDK)
- Soporta R2, Bunny, S3, B2, Spaces, Wasabi, MinIO via endpoint configurable
- Pre-signed URLs para upload directo desde browser
- Credenciales encriptadas con `Encryption` service (AES-256-CBC, key derivada de `AUTH_KEY`)

### 17.4. Provider presets

```php
class ProviderPresets {
    public const PRESETS = [
        'cloudflare_r2' => [
            'name' => 'Cloudflare R2',
            'endpoint_template' => 'https://{account_id}.r2.cloudflarestorage.com',
            'region' => 'auto',
            'extra_fields' => [ 'account_id' ],
        ],
        'bunny' => [
            'name' => 'Bunny Storage',
            'endpoint_template' => 'https://{region}.storage.bunnycdn.com',
            'region_options' => [ 'ny', 'la', 'sg', 'syd', 'de', 'uk' ],
        ],
        's3' => [
            'name' => 'Amazon S3',
            'endpoint_template' => 'https://s3.{region}.amazonaws.com',
        ],
        'b2' => [
            'name' => 'Backblaze B2',
            'endpoint_template' => 'https://s3.{region}.backblazeb2.com',
        ],
        'do_spaces' => [
            'name' => 'DigitalOcean Spaces',
            'endpoint_template' => 'https://{region}.digitaloceanspaces.com',
        ],
        'wasabi' => [
            'name' => 'Wasabi',
            'endpoint_template' => 'https://s3.{region}.wasabisys.com',
        ],
        'custom' => [
            'name' => 'Custom S3-compatible',
            'extra_fields' => [ 'custom_endpoint' ],
        ],
    ];
}
```

### 17.5. Upload flow

**Media Library:**
1. Browser comprime imagen client-side (`browser-image-compression`)
2. POST `/upload/init` → server responde `{ method: 'direct', url: ... }`
3. Browser hace POST multipart al `/upload/direct`
4. Server recibe, valida, mueve a uploads/, registra en `imgsig_assets`
5. Server responde con `Asset` completo

**S3:**
1. Browser comprime imagen
2. POST `/upload/init` → server genera pre-signed URL, registra asset preliminar
3. Browser hace PUT directo al S3 con la URL firmada
4. POST `/upload/finalize` → server marca asset como completo
5. Browser usa `public_url` del asset

---

## 18. Look & Feel del Editor (Framer/Webflow)

### 18.1. Tokens de diseño

```css
/* src/styles/globals.css */
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --bg-primary: #fafafa;       /* canvas fondo */
    --bg-panel: #ffffff;
    --bg-hover: #f5f5f5;
    --bg-selected: #eff6ff;

    --border-default: #e5e7eb;
    --border-strong: #d1d5db;
    --border-selected: #3b82f6;

    --text-primary: #111827;
    --text-secondary: #6b7280;
    --text-muted: #9ca3af;

    --accent: #3b82f6;
    --accent-hover: #2563eb;

    --shadow-sm: 0 1px 2px rgba(0,0,0,0.04);
    --shadow-md: 0 4px 12px rgba(0,0,0,0.06);

    --radius-sm: 4px;
    --radius-md: 6px;
    --radius-lg: 8px;
  }
}
```

### 18.2. Layout

```
┌─────────────────────────────────────────────────────────────────┐
│  Topbar 48px                                                      │
│  [Logo]  [Device]  [Undo Redo]   [Saved 2s]   [Preview] [Copy]   │
├─────────────────────────────────────────────────────────────────┤
│         │                                              │          │
│  Left   │                                              │  Right   │
│ Sidebar │              Canvas Area                     │ Sidebar  │
│  240px  │              fondo gris claro                │  280px   │
│         │                                              │          │
│ Tabs:   │      ┌──────────────────────┐               │ Properties│
│ Blocks  │      │                       │               │ Sections │
│ Layers  │      │   Firma viva (max     │               │ collapse │
│ Templates│     │       600px)          │               │ ables    │
│         │      │   con sombra sutil    │               │          │
│ Block   │      │                       │               │ Inputs   │
│ cards   │      └──────────────────────┘               │ stand-   │
│ grid 2  │                                              │ ardized  │
│ columns │                                              │          │
│         │                                              │          │
└─────────────────────────────────────────────────────────────────┘
```

### 18.3. Detalles visuales

**Sidebar izquierdo:**
- Tabs superior: Blocks / Layers / Templates
- Tab Blocks: grid 2 columnas con tarjetas (icono Lucide grande + nombre)
- Categorías con headers separadores discretos
- Hover sutil con sombra

**Sidebar derecho:**
- Sin selección: muestra propiedades del Canvas (background, font default, width)
- Con selección: muestra propiedades del bloque
- Secciones colapsables con chevron
- Inputs estandarizados: label arriba en gris pequeño, control debajo

**Canvas:**
- Fondo gris muy claro (#fafafa)
- Firma centrada con sombra sutil
- Outline azul 1px en seleccionado
- Outline gris translúcido en hover
- Block toolbar floating (duplicar, borrar, mover) en esquina superior del bloque

**Topbar:**
- 48px alto
- Logo izquierda
- Device switcher (Desktop/Mobile) centro-izquierda
- Undo/Redo iconos
- Save status: "Saved 2s ago" pequeño en gris
- Preview + Copy HTML a la derecha

**Animaciones (Framer Motion):**
- Sidebar abre/cierra: 200ms ease-out
- Drop indicators: pulse animation
- Selection outline: aparece con scale 1.02 → 1
- Modal: fade + scale-up suave

### 18.4. Atajos de teclado

| Atajo | Acción |
|-------|--------|
| `Cmd/Ctrl + Z` | Undo |
| `Cmd/Ctrl + Shift + Z` | Redo |
| `Cmd/Ctrl + D` | Duplicar bloque |
| `Cmd/Ctrl + S` | Guardar inmediato (override autosave) |
| `Backspace` / `Delete` | Borrar bloque seleccionado |
| `Esc` | Deseleccionar |
| `↑` / `↓` | Mover selección entre bloques |
| `Cmd/Ctrl + C` (con bloque) | Copiar bloque |
| `Cmd/Ctrl + V` | Pegar bloque |

---

## 19. Seguridad

### 19.1. Validación de input

Toda entrada del usuario:
1. `wp_unslash()` (deshacer slashes WP)
2. Sanitización tipo-específica
3. Validación contra schema

### 19.2. Autorización

Cada endpoint valida:
1. Nonce (REST cookie auth lo hace automático)
2. Capability (`current_user_can( 'imgsig_use_signatures' )`)
3. Ownership (`signature->user_id === get_current_user_id()`)

### 19.3. Rate limiting

```php
class RateLimiter {
    public function check( string $action, int $user_id, int $max, int $window_seconds ): void {
        $key = "imgsig_rl_{$action}_{$user_id}";
        $count = (int) get_transient( $key );
        if ( $count >= $max ) {
            throw new RateLimitException( sprintf(
                __( 'Too many requests. Try again in %d seconds.', 'imagina-signatures' ),
                $window_seconds
            ) );
        }
        set_transient( $key, $count + 1, $window_seconds );
    }
}
```

Aplicar en: uploads (10/min), creación de firmas (30/hora).

### 19.4. XSS

- Whitelist HTML en bloques de texto (Tiptap restringido)
- Tags permitidos: `<strong>`, `<em>`, `<u>`, `<a href>`, `<br>`, `<span>`
- URLs solo: `http`, `https`, `mailto`, `tel`
- SVG bloqueado en uploads
- CSP headers en página del editor (sección 14.2)

### 19.5. SQL injection

`$wpdb->prepare()` SIEMPRE. Nunca concatenar.

### 19.6. CSRF

Nonces de WP. `X-WP-Nonce` header automático.

### 19.7. SSRF

Si alguna feature toma URLs del usuario para fetch (preview, etc.):
- Solo `http://`, `https://`
- Bloquear private IPs (10.x, 172.16-31.x, 192.168.x, 127.x, ::1)
- Timeout corto

### 19.8. Logs

Logear eventos importantes SIN datos sensibles:

```php
$logger->info( 'signature_created', [ 'user_id' => $user_id, 'signature_id' => $id ] );
// NUNCA logear contenido de firmas, credenciales, etc.
```

---

## 20. Compatibilidad de Email

### 20.1. Reglas obligatorias del HTML output

- Tablas anidadas para layout (no flexbox/grid)
- CSS inline en todo elemento
- `width` en atributos HTML, no solo CSS, en imágenes
- `alt` en toda imagen
- Max 600px ancho
- VML para botones redondeados (Outlook)
- Comments condicionales `<!--[if mso]>`
- Sin scripts, sin formularios, sin video, sin SVG inline
- Solo web-safe fonts (Arial, Helvetica, Georgia, Times, Tahoma, Verdana, Trebuchet)

### 20.2. Validador post-compilación

`validateEmailHtml()` en `src/core/compiler/validate.ts`:
- Tamaño > 102KB → warning de Gmail clipping
- Imágenes sin alt → warning
- Imágenes sin width → warning
- Links sin href → warning

### 20.3. Testing manual obligatorio

Antes de release, probar templates en:
- Outlook 365 Desktop (Windows) — el más difícil
- Outlook Web (OWA)
- Outlook Mac
- Gmail Web (Chrome)
- Gmail App (iOS, Android)
- Apple Mail (macOS, iOS)
- Yahoo Mail
- Thunderbird

---

## 21. i18n

### 21.1. Reglas

- Text domain: `imagina-signatures`
- Toda string visible pasa por `__()` o equivalente
- En JS: helper propio que carga del bundle inyectado por PHP

### 21.2. Idiomas iniciales

- `en_US` (source)
- `es_ES`
- `es_CO`

---

## 22. Testing

### 22.1. PHP

```bash
composer test  # PHPUnit
```

Cobertura mínima:
- `src/Services/`: 70%
- `src/Storage/S3/`: 80%
- `src/Security/`: 100%

Mocks con Brain Monkey.

### 22.2. JS

```bash
npm test  # Vitest
```

Tests críticos:
- Pipeline JSON → HTML email (snapshot tests por bloque)
- Validators de schema
- Stores (schema, history)
- Compresión de imágenes (mock canvas)

### 22.3. E2E (post-MVP)

Playwright con flujos clave:
- Login + crear firma + agregar bloques + copiar HTML
- Upload de imagen (Media Library y S3)

---

## 23. Build y Distribución

### 23.1. Comandos

```bash
# Desarrollo
npm run dev              # Vite dev server con HMR
composer install         # Deps PHP

# Producción
npm run build            # Bundle a /build
composer install --no-dev --optimize-autoloader

# Lint y test
npm run lint
npm run typecheck
npm test
composer run lint
composer run analyse     # PHPStan
composer run test

# Ayuda (docs/)
npm run docs:build       # scripts/docs/pages/*.md → docs/*.html
npm run docs:check       # Al día, sin enlaces rotos, botones que existen en la interfaz
IMGSIG_DOCS_URL=http://localhost:8080 IMGSIG_DOCS_WP="wp --path=/ruta" \
  node scripts/docs-screenshots.cjs [es|en] [captura…]   # Sitio de pruebas: borra sus datos
```

### 23.2. Generación del ZIP

```bash
# scripts/build-zip.sh
#!/bin/bash
set -e
VERSION=$(php -r "include 'imagina-signatures.php'; echo \$plugin_data['Version'];")
DIST="dist/imagina-signatures-$VERSION"

rm -rf "$DIST" "dist/imagina-signatures-$VERSION.zip"
mkdir -p "$DIST"

rsync -av \
  --exclude='node_modules' \
  --exclude='tests' \
  --exclude='.github' \
  --exclude='.git*' \
  --exclude='dist' \
  --exclude='scripts' \
  --exclude='package*.json' \
  --exclude='vite.config.ts' \
  --exclude='tsconfig.json' \
  --exclude='tailwind.config.ts' \
  --exclude='postcss.config.js' \
  --exclude='components.json' \
  --exclude='.eslintrc*' \
  --exclude='.prettierrc' \
  --exclude='phpcs.xml.dist' \
  --exclude='phpunit.xml.dist' \
  --exclude='composer.json' \
  --exclude='composer.lock' \
  --exclude='CLAUDE.md' \
  --exclude='CONTRIBUTING.md' \
  --exclude='assets/*/src' \
  ./ "$DIST/"

cd dist
zip -r "imagina-signatures-$VERSION.zip" "imagina-signatures-$VERSION"
echo "Built: dist/imagina-signatures-$VERSION.zip"
```

### 23.3. Checklist pre-release

- [ ] Versión en `imagina-signatures.php` header
- [ ] Versión en `readme.txt`
- [ ] CHANGELOG.md actualizado
- [ ] `npm run build` corrido
- [ ] `composer install --no-dev` corrido
- [ ] phpcs sin errores
- [ ] eslint sin errores
- [ ] PHPUnit passing
- [ ] Vitest passing
- [ ] WP_DEBUG sin warnings
- [ ] Test manual en PHP 7.4, 8.0, 8.1, 8.2, 8.3
- [ ] Test manual en WP 6.0, 6.4, 6.6, 6.7
- [ ] .pot regenerado
- [ ] Test manual en Outlook + Gmail + Apple Mail
- [ ] ZIP generado, instalable limpio en WP fresco

---

## 24. CI/CD

### 24.1. ci.yml (PRs)

```yaml
name: CI
on: [pull_request]
jobs:
  php:
    strategy:
      matrix:
        php: ['7.4', '8.0', '8.1', '8.2', '8.3']
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: shivammathur/setup-php@v2
        with: { php-version: '${{ matrix.php }}' }
      - run: composer install
      - run: composer run lint
      - run: composer run test

  js:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
```

---

## 25. Convenciones de Git

### 25.1. Branches

- `main` — producción, releases tagged
- `develop` — integración
- `feature/xxx`
- `fix/xxx`
- `release/x.y.z`

### 25.2. Commits — Conventional Commits

```
feat(editor): add social icons block
fix(storage): handle s3 connection timeout
chore(deps): bump @dnd-kit/core
docs(api): document signatures endpoints
refactor(compiler): extract table-builder
test(unit): add tests for HtmlSanitizer
```

### 25.3. Versionado

Semver estricto:
- Breaking changes (DB schema, API): MAJOR
- Features: MINOR
- Fixes: PATCH

---

## 26. Hooks Públicos

### 26.1. Actions

```php
do_action( 'imgsig/plugin/activated' );
do_action( 'imgsig/plugin/deactivated' );

do_action( 'imgsig/signature/before_create', array $data, int $user_id );
do_action( 'imgsig/signature/created', Signature $signature );
do_action( 'imgsig/signature/before_update', Signature $old, array $changes );
do_action( 'imgsig/signature/updated', Signature $signature );
do_action( 'imgsig/signature/before_delete', Signature $signature );
do_action( 'imgsig/signature/trashed', Signature $signature, int $actor_id );                           // 1.4.0
do_action( 'imgsig/signature/restored', Signature $signature, int $actor_id );                          // 1.4.0
do_action( 'imgsig/signature/deleted', int $signature_id, Signature $signature, int $actor_id );        // solo borrado definitivo; 1.4.0: + firma y autor (0 = cron)
do_action( 'imgsig/signature/edited_on_behalf', Signature $signature, int $editor_id, string[] $fields ); // 1.3.0
do_action( 'imgsig/signature/html_outdated', ?int[] $user_ids, string $reason, int $rows );            // 1.3.0
do_action( 'imgsig/deploy/address_held', int $user_id, string $from, string $to );                     // 1.3.2
do_action( 'imgsig/deploy/address_approved', int $user_id, array $held );                              // 1.3.2
do_action( 'imgsig/site_settings/changed', string[] $changed, array $before, array $after );            // 1.3.0
do_action( 'imgsig/gmail/settings_changed', array $before, array $after );                              // 1.4.0: sin la clave
do_action( 'imgsig/outlook/toggled', bool $enabled );                                                  // 1.4.0
do_action( 'imgsig/frontend_access/changed', array $before, array $after );                            // 1.4.0
do_action( 'imgsig/profile/imported', array $result );                                                 // 1.4.0: un bloque del CSV
do_action( 'imgsig/background/failed', string $task, string $message );                                // 1.4.0

do_action( 'imgsig/template/created', Template $template );
do_action( 'imgsig/template/updated', Template $updated, Template $previous );                          // 1.4.0
do_action( 'imgsig/template/trashed', Template $template, int $actor_id );                              // 1.4.0
do_action( 'imgsig/template/restored', Template $template, int $actor_id );                             // 1.4.0
do_action( 'imgsig/template/deleted', int $template_id, Template $template, int $actor_id );            // solo borrado definitivo; 1.4.0: + plantilla y autor
do_action( 'imgsig/template/assigned', int $template_id, array $user_ids, string $mode, array $result );

do_action( 'imgsig/asset/uploaded', Asset $asset );
do_action( 'imgsig/asset/deleted', int $asset_id, Asset $asset );                                       // 1.4.0: + archivo

do_action( 'imgsig/storage/driver_changed', string $old, string $new );
do_action( 'imgsig/storage/config_saved', string $driver_id, string $previous_id );                     // 1.4.0: sin la configuración
```

Hay más, menos usadas (`imgsig/deploy/*`, `imgsig/gmail/*`, `imgsig/group/*`, `imgsig/install/*`, `imgsig/profile/*`…): la lista completa y comprobada por una prueba está en `src/Hooks/Actions.php` y `src/Hooks/Filters.php`.

### 26.2. Filters

```php
$data    = apply_filters( 'imgsig/signature/data_before_save', array $data, string $context );
$html    = apply_filters( 'imgsig/signature/compiled_html', string $html, Signature $signature );      // 1.4.0: cada dibujo del servidor

$drivers = apply_filters( 'imgsig/storage/available_drivers', array $drivers );
$issues  = apply_filters( 'imgsig/deploy/readiness_issues', array $issues, int $user_id, string $channel ); // 1.4.0
```

Documentar todos en `src/Hooks/Actions.php` y `src/Hooks/Filters.php`.

---

## 27. Plantillas Pre-construidas (MVP)

10 plantillas como JSON files en `templates/`:

1. `corporate-classic` — Foto + nombre + cargo + contacto + redes
2. `minimal-modern` — Una columna, espaciado generoso
3. `sales-active` — CTA destacado, botones
4. `medical` — Profesional, info de licencia
5. `legal` — Disclaimer largo, datos firma
6. `creative` — Colores vivos
7. `developer` — GitHub, monospace
8. `tech-startup` — Logo grande, links a producto
9. `consultant` — Foto + credenciales + LinkedIn
10. `e-commerce` — Logo tienda, links productos

Seedeadas en activación del plugin via `DefaultTemplatesSeeder`.

---

## 28. Roadmap de Implementación

### Sprint 1 (semanas 1–2): Setup y Backend Base

- Repo init: composer, package.json, vite, eslint, phpcs, phpunit, vitest
- Plugin file con header válido WP + bootstrap
- Autoloader PSR-4 propio
- Container DI
- Activator/Deactivator/Uninstaller
- SchemaMigrator + tablas (`imgsig_signatures`, `imgsig_templates`, `imgsig_assets`)
- CapabilitiesInstaller
- CI básico
- README + CONTRIBUTING

### Sprint 2 (semana 3): Storage Base

- StorageDriverInterface
- MediaLibraryDriver completo
- S3Driver: SigV4 propio + provider presets + test_connection
- Encryption service
- StorageManager con factory
- Settings page (admin) para configurar storage
- Tests unitarios de SigV4Signer

### Sprint 3 (semana 4): REST API Backend

- BaseController con helpers
- SignaturesController completo (CRUD)
- TemplatesController (read open, write admin)
- UploadController (init/direct/finalize)
- StorageController (admin)
- MeController
- Middleware: CapabilityCheck, OwnershipCheck, RateLimiter
- Tests integración con WP_REST_Request

### Sprint 4 (semana 5): Iframe Setup + React Foundation

- EditorIframeController con HTML mínimo + token auth
- EditorPage en wp-admin que monta el iframe
- Vite + React 18 + TypeScript strict
- Tailwind + shadcn/ui init
- postMessageBridge funcional
- apiClient con auth WP nonce
- Layout vacío (Topbar + sidebars + canvas placeholder)

### Sprint 5 (semanas 6–7): Schema, Stores, Canvas Básico

- Schema TypeScript completo
- Validadores schema (TS y PHP equivalentes)
- schemaStore con immer
- historyStore con snapshots
- selectionStore, editorStore, deviceStore
- persistenceStore con autosave debounced
- Canvas que renderiza schema → JSX email-safe
- 3 bloques iniciales: Text (string simple, sin Tiptap), Image, Divider
- SelectionOverlay y HoverOverlay

### Sprint 6 (semanas 8–9): dnd-kit Completo

- Setup DndContext + SortableContext
- Drag desde sidebar al canvas (insertar)
- Drag dentro del canvas (reordenar)
- Drop indicators visuales
- DragOverlay con preview
- Block toolbar (duplicar, borrar, mover up/down)
- Atajos de teclado (Cmd+Z, Cmd+D, Backspace, etc.)

### Sprint 7 (semana 10): Tiptap + Properties

- TiptapEditor email-safe
- Variables como pills (extension custom)
- Toolbar de Tiptap (bold, italic, underline, link)
- Link picker con validación
- TextBlock migrado a Tiptap
- Properties panel completo: ColorInput, DimensionInput, PaddingInput, FontFamilyInput, FontWeightInput
- CanvasProperties (sidebar derecho cuando no hay selección)

### Sprint 8 (semana 11): Resto de Bloques

- Heading, Avatar, Spacer, SocialIcons (con biblioteca SVG inline), ContactRow, ButtonCta (con VML), Disclaimer, Container 2-col
- Properties panels de cada uno
- compile functions de cada uno

### Sprint 9 (semana 12): Compilador HTML Email

- compile() función principal
- table-builder con email shell
- inline-styles helper
- outlook-fixes (VML, mso conditionals)
- minify
- validateEmailHtml warnings
- Snapshot tests del output por bloque

### Sprint 10 (semana 13): Templates + Export

- DefaultTemplatesSeeder con 10 plantillas
- TemplatePicker modal en sidebar izquierdo
- Aplicar plantilla → reemplazar schema actual
- Export modal con HTML formateado
- Copy to clipboard
- Download como .html

### Sprint 11 (semana 14): UX Polish + Preview

- Animaciones Framer Motion
- Empty states
- Loading states
- Error boundaries
- Toast notifications (shadcn/ui)
- Preview modal multi-cliente (Gmail/Outlook/Apple emulated)

### Sprint 12 (semana 15): Testing + Docs + Release

- Tests E2E con Playwright (flujos clave)
- Cross-client testing real (Outlook, Gmail, Apple Mail)
- Bug fixes
- Documentación al usuario en `docs/`
- .pot generado, traducciones es_ES y es_CO
- v1.0.0 release

**Total: 15 semanas (~3.5 meses)**

---

## 29. Reglas para Claude Code

Cuando trabajes en este proyecto:

1. **Lee este documento completo en cada sesión nueva.** No asumas convenciones — están aquí.

2. **Antes de implementar una feature:**
   - Identifica en qué sprint está
   - Revisa secciones relevantes
   - Confirma con el usuario si hay ambigüedad

3. **Al escribir PHP:**
   - WPCS desde el primer carácter
   - Type hints obligatorios
   - PHPDoc en métodos públicos
   - Prefijo `imgsig_` siempre

4. **Al escribir TS/TSX:**
   - Strict mode
   - Sin `any` injustificado
   - Functional components
   - i18n con `__()`

5. **Al modificar el schema JSON:**
   - Bump del `schema_version`
   - Migración escrita
   - Tests actualizados

6. **Al añadir endpoints REST:**
   - Permission callback obligatorio
   - Sanitización en `args`
   - Documentar en sección 16.2

7. **Al añadir un hook:**
   - Documentar en sección 26
   - Documentar en `src/Hooks/Actions.php` o `Filters.php`

8. **Al añadir dependencias:**
   - Justificar el peso (bundle JS) o tamaño (vendor PHP)
   - Verificar licencia GPL-compatible

9. **Al hacer commits:**
   - Conventional Commits
   - Un commit = un cambio lógico

10. **Al detectar ambigüedad o conflicto:**
    - Pregunta al usuario antes de improvisar
    - Propón actualización del CLAUDE.md

11. **NUNCA:**
    - Uses `eval()`, `create_function()`, `extract()`
    - Hagas requests HTTP a dominios no autorizados
    - Modifiques tablas de WP core
    - Uses `$_POST`/`$_GET` directo (siempre via REST request)
    - Uses sessions PHP nativas
    - Implementes sistema de planes, cuotas, licencias o usuarios custom sin pedir confirmación previa
    - Uses GrapesJS, MJML browser, juice externo, Backbone, jQuery dentro del iframe del editor

12. **SIEMPRE:**
    - Test connection antes de marcar storage como configurado
    - Validar ownership en endpoints user-scoped
    - Cachear queries pesadas
    - Liberar transients en uninstall
    - Componer el editor con React 18, dnd-kit, Tiptap, shadcn/ui exclusivamente
    - Mantener el editor aislado de wp-admin (sin jQuery, estilos acotados, chrome de wp-admin oculto)
    - Probar cada fase en un WordPress real con `tests/e2e/smoke.cjs` antes de publicar
    - Mantener las traducciones completas (`npm run i18n:check`) en cada versión

---

## 30. Glosario

- **Canvas** — Área central del editor donde se ve la firma viva
- **Block** — Unidad de contenido del editor (Text, Image, Social, etc.)
- **Schema** — JSON estructurado que representa una firma (versionado)
- **Compile** — Proceso JSON → HTML email-safe
- **Editor** — App React 18 que corre en iframe aislado dentro de wp-admin
- **Bridge** — postMessage API entre iframe y wp-admin host
- **Driver** — Implementación de `StorageDriverInterface` (Media Library o S3)
- **Provider** — Servicio backend del driver S3 (R2, Bunny, AWS, etc.)
- **Ownership** — Validación que un signature/asset pertenece al user_id actual

---

## 31. Calidad de Release

Antes de cada release:

- ✅ Cero errores en `WP_DEBUG=true`
- ✅ Cero notices/warnings PHP
- ✅ Funciona en PHP 7.4, 8.0, 8.1, 8.2, 8.3
- ✅ Funciona en WP 6.0+
- ✅ Funciona con plugins comunes (Yoast, WooCommerce, Elementor, WPForms) sin conflictos
- ✅ Funciona con themes comunes (Astra, GeneratePress, Hello, Twenty Twenty-X)
- ✅ Editor abre y cierra sin errores en consola
- ✅ Drag-and-drop fluido sin colapsos
- ✅ Autosave funciona y muestra status correcto
- ✅ HTML output testeado en Outlook + Gmail + Apple Mail
- ✅ Documentación completa
- ✅ Changelog actualizado
- ✅ Versión bumped
- ✅ ZIP instalable limpio en WP fresco

---

**Fin del CLAUDE.md.**

Este documento se actualiza con cada cambio estructural del proyecto. Antes de modificarlo en producción, abre un PR de discusión.
