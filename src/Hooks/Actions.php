<?php
/**
 * Catalogue of action hooks exposed by Imagina Signatures.
 *
 * @package ImaginaSignatures\Hooks
 */

declare(strict_types=1);

namespace ImaginaSignatures\Hooks;

defined( 'ABSPATH' ) || exit;

/**
 * Public action hook names emitted by the plugin.
 *
 * The class itself does nothing at runtime — it's a documentation surface
 * and a registry of constants that callers should prefer over hard-coded
 * strings. Each constant carries a docblock describing when the hook
 * fires and what arguments it receives. This file is the "single source
 * of truth" referenced by CLAUDE.md §26.
 *
 * Naming follows CLAUDE.md §5.7: `imgsig/{entity}/{event}`.
 *
 * @since 1.0.0
 */
final class Actions {

	/**
	 * Fires after {@see \ImaginaSignatures\Core\Plugin::boot()} finishes.
	 *
	 * Service providers can hook here to register additional container
	 * bindings or WordPress hooks. The plugin's DI container is passed
	 * as the first argument.
	 *
	 * @since 1.0.0
	 *
	 * @param \ImaginaSignatures\Core\Container $container Plugin DI container.
	 */
	public const PLUGIN_BOOTED = 'imgsig/plugin/booted';

	/**
	 * Fires once after the plugin is activated and {@see \ImaginaSignatures\Core\Installer::install()}
	 * has finished. Triggered from {@see \ImaginaSignatures\Core\Activator::activate()}.
	 *
	 * @since 1.0.0
	 */
	public const PLUGIN_ACTIVATED = 'imgsig/plugin/activated';

	/**
	 * Fires once when the plugin is deactivated, after rewrite rules and
	 * scheduled hooks have been cleaned up.
	 *
	 * @since 1.0.0
	 */
	public const PLUGIN_DEACTIVATED = 'imgsig/plugin/deactivated';

	/**
	 * Fires from `uninstall.php` after every plugin-owned table, option,
	 * capability, and transient has been removed.
	 *
	 * Caveat: during uninstall WordPress does NOT load other plugins, so
	 * listeners attached from another plugin file will not be invoked.
	 * Useful only from mu-plugins or core hooks.
	 *
	 * @since 1.0.0
	 */
	public const PLUGIN_UNINSTALLED = 'imgsig/plugin/uninstalled';

	/**
	 * Fires after every Gmail push attempt for one user — pushed, skipped
	 * or failed. {@see \ImaginaSignatures\Deployment\Gmail\GmailScheduler}
	 * listens to it to retry temporary failures.
	 *
	 * @since 1.3.0
	 *
	 * @param \ImaginaSignatures\Deployment\Gmail\PushResult $result Outcome (`status`, `user_id`, `send_as`, `exception`…).
	 */
	public const GMAIL_PUSH_COMPLETED = 'imgsig/gmail/push_completed';

	/**
	 * Fires after a user's plugin-stored profile values change (REST,
	 * WP profile screen or CSV import). Signatures resolve them as
	 * `{{key}}`, so the user's compiled HTML may now be outdated.
	 *
	 * @since 1.3.0
	 *
	 * @param int      $user_id User.
	 * @param string[] $changed Keys that changed.
	 * @param string   $context `rest` | `profile_screen` | `import`.
	 */
	public const PROFILE_UPDATED = 'imgsig/profile/updated';

	/**
	 * Fires after Settings → Profile fields (mapping / custom fields) is saved
	 * with a change (1.3.0: not on a save that changed nothing).
	 *
	 * @since 1.3.0
	 *
	 * @param array<string, mixed> $config Sanitised `imgsig_profile_fields`.
	 */
	public const PROFILE_FIELDS_CHANGED = 'imgsig/profile/fields_changed';

	/**
	 * Fires after a group is created or updated.
	 *
	 * @since 1.3.0
	 *
	 * @param int    $group_id Group (term id).
	 * @param string $event    `created` | `updated`.
	 */
	public const GROUP_SAVED = 'imgsig/group/saved';

	/**
	 * Fires after a group is deleted.
	 *
	 * @since 1.3.0
	 *
	 * @param int $group_id Deleted group.
	 */
	public const GROUP_DELETED = 'imgsig/group/deleted';

	/**
	 * Fires after users join or leave a group (their effective footer,
	 * targeted campaigns and assigned template may have changed).
	 *
	 * @since 1.3.0
	 *
	 * @param int   $group_id Group.
	 * @param int[] $added    Users added.
	 * @param int[] $removed  Users removed.
	 */
	public const GROUP_MEMBERS_CHANGED = 'imgsig/group/members_changed';

	/**
	 * Fires from {@see \ImaginaSignatures\Storage\StorageManager::save_config()}
	 * when the active storage driver ID changes (e.g. switching from
	 * Media Library to S3).
	 *
	 * Useful for cache invalidation or migration triggers; the manager's
	 * own cache is invalidated before this fires, so listeners can call
	 * `active_driver()` and see the new state.
	 *
	 * @since 1.0.0
	 *
	 * @param string $previous_id Previously-active driver ID.
	 * @param string $new_id      Newly-active driver ID.
	 */
	public const STORAGE_DRIVER_CHANGED = 'imgsig/storage/driver_changed';

	/**
	 * Fires after each chunk (≤ 50 users) of a template assignment —
	 * {@see \ImaginaSignatures\Services\TemplateAssignmentService::assign()}.
	 *
	 * @since 1.3.0
	 *
	 * @param int                  $template_id Template.
	 * @param int[]                $user_ids    Users of this chunk.
	 * @param string               $mode        `linked` or `copy`.
	 * @param array<string, mixed> $result      `{ processed, created, updated, skipped, failed, total, next_offset }`.
	 */
	public const TEMPLATE_ASSIGNED = 'imgsig/template/assigned';

	/**
	 * Fires after a team manager saved another user's signature on their
	 * behalf (`PATCH /signatures/:id` from the Team page's "Edit signature
	 * on their behalf") — {@see \ImaginaSignatures\Team\OnBehalf::announce()}.
	 *
	 * @since 1.3.0
	 *
	 * @param \ImaginaSignatures\Models\Signature $signature The saved signature (owner = `$signature->user_id`).
	 * @param int                                $editor_id User who saved it.
	 * @param string[]                           $fields    Fields that were sent (`json_content`, `name`, `html`…).
	 */
	public const SIGNATURE_EDITED_ON_BEHALF = 'imgsig/signature/edited_on_behalf';

	/**
	 * Fires after a signature was moved to the trash
	 * ({@see \ImaginaSignatures\Services\SignatureService::trash()}). It
	 * stops being listed, edited and deployed, but can still be restored.
	 *
	 * @since 1.4.0
	 *
	 * @param \ImaginaSignatures\Models\Signature $signature The trashed signature (`deleted_at` set).
	 * @param int                                $actor_id  Who did it.
	 */
	public const SIGNATURE_TRASHED = 'imgsig/signature/trashed';

	/**
	 * Fires after a signature was taken out of the trash.
	 *
	 * @since 1.4.0
	 *
	 * @param \ImaginaSignatures\Models\Signature $signature The restored signature.
	 * @param int                                $actor_id  Who did it.
	 */
	public const SIGNATURE_RESTORED = 'imgsig/signature/restored';

	/**
	 * Fires after a signature was deleted for good, by its owner or by the
	 * daily clean-up of the trash.
	 *
	 * @since 1.0.0
	 * @since 1.4.0 `$signature` and `$actor_id`; not fired when it only goes to the trash.
	 *
	 * @param int                                $signature_id Its id.
	 * @param \ImaginaSignatures\Models\Signature $signature    The row as it was (without its content when the clean-up deletes it).
	 * @param int                                $actor_id     Who did it (0 = the daily clean-up).
	 */
	public const SIGNATURE_DELETED = 'imgsig/signature/deleted';

	/**
	 * Fires after a template was moved to the trash
	 * ({@see \ImaginaSignatures\Services\TemplateService::trash()}).
	 * Signatures that follow it keep their design and its rules.
	 *
	 * @since 1.4.0
	 *
	 * @param \ImaginaSignatures\Models\Template $template The trashed template (`deleted_at` set).
	 * @param int                               $actor_id Who did it.
	 */
	public const TEMPLATE_TRASHED = 'imgsig/template/trashed';

	/**
	 * Fires after a template was taken out of the trash.
	 *
	 * @since 1.4.0
	 *
	 * @param \ImaginaSignatures\Models\Template $template The restored template.
	 * @param int                               $actor_id Who did it.
	 */
	public const TEMPLATE_RESTORED = 'imgsig/template/restored';

	/**
	 * Fires after a template was deleted for good. The signatures that
	 * followed it become ordinary, unlinked ones.
	 *
	 * @since 1.0.0
	 * @since 1.4.0 `$template` and `$actor_id`; not fired when it only goes to the trash.
	 *
	 * @param int                               $template_id Its id.
	 * @param \ImaginaSignatures\Models\Template $template    The row as it was.
	 * @param int                               $actor_id    Who did it (0 = the daily clean-up).
	 */
	public const TEMPLATE_DELETED = 'imgsig/template/deleted';

	/**
	 * Fires after stored signature HTML was marked outdated because an
	 * input outside the signature changed (profile, WP user fields,
	 * groups, field mapping, compliance footer, campaigns, brand kit
	 * company data) — {@see \ImaginaSignatures\Services\StaleHtmlMarker}.
	 *
	 * @since 1.3.0
	 *
	 * @param int[]|null $user_ids Owners whose signatures were marked (null = everyone).
	 * @param string     $reason   `profile` | `user` | `group` | `profile_fields` | `site_settings` | `campaign_window` | `file`.
	 * @param int        $rows     Rows that were fresh and are now outdated.
	 */
	public const SIGNATURE_HTML_OUTDATED = 'imgsig/signature/html_outdated';

	/**
	 * Fires after `PATCH /admin/site-settings` changed the compliance
	 * footer, the banner campaigns and / or the brand kit (not on a save
	 * that changed nothing).
	 *
	 * @since 1.3.0
	 *
	 * @param string[]             $changed Keys that changed: `compliance_footer`, `banner_campaigns`, `brand_kit`.
	 * @param array<string, mixed> $before  The three settings before the save.
	 * @param array<string, mixed> $after   The three settings after the save.
	 */
	public const SITE_SETTINGS_CHANGED = 'imgsig/site_settings/changed';

	/**
	 * Fires when someone sets their own email address (REST, profile page,
	 * membership plugin or self-registration) without proving it is theirs:
	 * nothing is deployed to it until a team manager approves it —
	 * {@see \ImaginaSignatures\Deployment\DeployAddress}.
	 *
	 * @since 1.3.2
	 *
	 * @param int    $user_id User.
	 * @param string $from    Address they had before ('' for a new account).
	 * @param string $to      Address they set.
	 */
	public const DEPLOY_ADDRESS_HELD = 'imgsig/deploy/address_held';

	/**
	 * Fires after a held address was approved (Team page).
	 *
	 * @since 1.3.2
	 *
	 * @param int                  $user_id User.
	 * @param array<string, mixed> $held    `from`, `to`, `at` of the hold.
	 */
	public const DEPLOY_ADDRESS_APPROVED = 'imgsig/deploy/address_approved';

	/**
	 * Fires after a template was saved (metadata or design).
	 *
	 * @since 1.4.0
	 *
	 * @param \ImaginaSignatures\Models\Template $updated  The template as saved.
	 * @param \ImaginaSignatures\Models\Template $previous The template before.
	 */
	public const TEMPLATE_UPDATED = 'imgsig/template/updated';

	/**
	 * Fires after a storage configuration was saved, whether or not the
	 * driver changed. Never carries the configuration: it holds secrets.
	 *
	 * @since 1.4.0
	 *
	 * @param string $driver_id   Driver now active.
	 * @param string $previous_id Driver active before.
	 */
	public const STORAGE_CONFIG_SAVED = 'imgsig/storage/config_saved';

	/**
	 * Fires after the public editor page settings changed (not on a save
	 * that changed nothing).
	 *
	 * @since 1.4.0
	 *
	 * @param array{enabled: bool, slug: string, roles: string[]} $before Before.
	 * @param array{enabled: bool, slug: string, roles: string[]} $after  After.
	 */
	public const FRONTEND_ACCESS_CHANGED = 'imgsig/frontend_access/changed';

	/**
	 * Fires after the Google Workspace connection changed: connected,
	 * disconnected or other options. Both arrays are
	 * {@see \ImaginaSignatures\Deployment\Gmail\GmailSettings::public_view()}
	 * and never contain the key.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $before Before.
	 * @param array<string, mixed> $after  After.
	 */
	public const GMAIL_SETTINGS_CHANGED = 'imgsig/gmail/settings_changed';

	/**
	 * Fires after the Outlook add-in was turned on or off.
	 *
	 * @since 1.4.0
	 *
	 * @param bool $enabled New state.
	 */
	public const OUTLOOK_TOGGLED = 'imgsig/outlook/toggled';

	/**
	 * Fires after one chunk of a CSV profile import was written (never on
	 * a dry run).
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $result Counters of the chunk ({@see \ImaginaSignatures\Directory\ProfileImporter::run()}).
	 */
	public const PROFILES_IMPORTED = 'imgsig/profile/imported';

	/**
	 * Fires when queued work or a database upgrade failed.
	 *
	 * @since 1.4.0
	 *
	 * @param string $task    A {@see \ImaginaSignatures\Core\BackgroundWork} `KIND_*` constant, or `upgrade`.
	 * @param string $message Technical message (may name database users or paths: don't show it to everyone).
	 */
	public const BACKGROUND_FAILED = 'imgsig/background/failed';

	/**
	 * Fires right before a signature is stored for the first time.
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $data    Values about to be stored.
	 * @param int                  $user_id Owner.
	 */
	public const SIGNATURE_BEFORE_CREATE = 'imgsig/signature/before_create';

	/**
	 * Fires after a signature was created (also a duplicate).
	 *
	 * @since 1.0.0
	 *
	 * @param \ImaginaSignatures\Models\Signature $signature New signature.
	 */
	public const SIGNATURE_CREATED = 'imgsig/signature/created';

	/**
	 * Fires right before a signature is saved.
	 *
	 * @since 1.0.0
	 *
	 * @param \ImaginaSignatures\Models\Signature $signature Stored version.
	 * @param array<string, mixed>                $changes   Values about to change.
	 */
	public const SIGNATURE_BEFORE_UPDATE = 'imgsig/signature/before_update';

	/**
	 * Fires after a signature was saved, also when it was brought up to
	 * date with its template.
	 *
	 * @since 1.0.0
	 *
	 * @param \ImaginaSignatures\Models\Signature $signature Saved version.
	 */
	public const SIGNATURE_UPDATED = 'imgsig/signature/updated';

	/**
	 * Fires right before a signature is deleted for good.
	 *
	 * @since 1.0.0
	 *
	 * @param \ImaginaSignatures\Models\Signature $signature Signature.
	 */
	public const SIGNATURE_BEFORE_DELETE = 'imgsig/signature/before_delete';

	/**
	 * Fires when another signature becomes someone's primary one.
	 *
	 * @since 1.2.0
	 *
	 * @param int $user_id      Owner.
	 * @param int $signature_id New primary signature.
	 */
	public const SIGNATURE_PRIMARY_CHANGED = 'imgsig/signature/primary_changed';

	/**
	 * Fires when what a deployment channel would send changed for someone.
	 *
	 * @since 1.3.0
	 *
	 * @param int                                 $user_id   Owner.
	 * @param \ImaginaSignatures\Models\Signature $signature Their primary signature.
	 */
	public const PRIMARY_HTML_CHANGED = 'imgsig/deploy/primary_html_changed';

	/**
	 * Fires when a deployment channel recorded a result for someone.
	 *
	 * @since 1.3.0
	 *
	 * @param int                  $user_id User.
	 * @param string               $channel `gmail`, `outlook` or `install`.
	 * @param array<string, mixed> $record  Recorded state.
	 */
	public const DEPLOY_STATUS_CHANGED = 'imgsig/deploy/status_changed';

	/**
	 * Fires when someone marks their signature as installed.
	 *
	 * @since 1.3.0
	 *
	 * @param int                                 $user_id   User.
	 * @param \ImaginaSignatures\Models\Signature $signature Signature on the page.
	 * @param string                              $client    Email client they chose.
	 */
	public const INSTALL_INSTALLED = 'imgsig/install/installed';

	/**
	 * Fires when an invitation or reminder run ended or was cancelled.
	 *
	 * @since 1.3.0
	 *
	 * @param array<string, mixed> $progress Final progress (`status` says which, 1.4.0).
	 */
	public const INSTALL_INVITATIONS_FINISHED = 'imgsig/install/invitations_finished';

	/**
	 * Fires when someone's personal install link was replaced.
	 *
	 * @since 1.3.0
	 *
	 * @param int $user_id User.
	 */
	public const INSTALL_TOKEN_REGENERATED = 'imgsig/install/token_regenerated';

	/**
	 * Fires when the Outlook add-in got a new deployment key.
	 *
	 * @since 1.3.0
	 *
	 * @param int $revision Settings revision.
	 */
	public const OUTLOOK_KEY_REGENERATED = 'imgsig/outlook/key_regenerated';

	/**
	 * Fires after a template was created.
	 *
	 * @since 1.0.0
	 *
	 * @param \ImaginaSignatures\Models\Template $template Template.
	 */
	public const TEMPLATE_CREATED = 'imgsig/template/created';

	/**
	 * Fires after a template was copied to many people.
	 *
	 * @since 1.0.35
	 *
	 * @param int    $template_id Template.
	 * @param string $scope       Who it was applied to.
	 * @param int    $created     Signatures created.
	 * @param int    $skipped     People left out.
	 * @param int    $failed      Failures.
	 */
	public const TEMPLATE_BULK_APPLIED = 'imgsig/template/bulk_applied';

	/**
	 * Fires after a file was uploaded.
	 *
	 * @since 1.0.0
	 *
	 * @param \ImaginaSignatures\Models\Asset $asset File.
	 */
	public const ASSET_UPLOADED = 'imgsig/asset/uploaded';

	/**
	 * Fires after a file was deleted.
	 *
	 * @since 1.0.0
	 *
	 * @param int                             $asset_id File id.
	 * @param \ImaginaSignatures\Models\Asset $asset    The deleted file (1.4.0).
	 */
	public const ASSET_DELETED = 'imgsig/asset/deleted';

	/**
	 * Fires when the record of a file is deleted but its storage refused to
	 * delete the file itself.
	 *
	 * @since 1.0.0
	 *
	 * @param \ImaginaSignatures\Models\Asset $asset File.
	 * @param \Throwable                      $error Reason.
	 */
	public const ASSET_DELETE_BACKEND_FAILED = 'imgsig/asset/delete_backend_failed';

	/**
	 * Constructor is private — this class is a static registry.
	 */
	private function __construct() {}
}
