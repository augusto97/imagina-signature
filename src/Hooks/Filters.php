<?php
/**
 * Catalogue of filter hooks exposed by Imagina Signatures.
 *
 * @package ImaginaSignatures\Hooks
 */

declare(strict_types=1);

namespace ImaginaSignatures\Hooks;

defined( 'ABSPATH' ) || exit;

/**
 * Public filter hook names exposed by the plugin.
 *
 * Mirrors {@see Actions} but for filters. Naming follows CLAUDE.md §5.7:
 * `imgsig/{noun}/{adjective}`.
 *
 * @since 1.0.0
 */
final class Filters {

	/**
	 * Filters the list of storage driver IDs available for selection.
	 *
	 * Applied by {@see \ImaginaSignatures\Storage\StorageManager::available_driver_ids()}.
	 * Adding an ID here lets the settings page surface it as a choice; for the
	 * driver to actually work the StorageManager binding must also know how
	 * to construct it (replace the manager binding in the DI container).
	 *
	 * @since 1.0.0
	 *
	 * @param string[] $ids Default list (`['media_library', 's3']`).
	 */
	public const STORAGE_AVAILABLE_DRIVERS = 'imgsig/storage/available_drivers';

	/**
	 * Filters the per-user storage quota in bytes (0 = unlimited).
	 * Checked at /upload/init, /upload/direct and /upload/finalize.
	 *
	 * @since 1.0.40
	 *
	 * @param int $bytes   Default 104857600 (100 MB).
	 * @param int $user_id User.
	 */
	public const STORAGE_USER_QUOTA_BYTES = 'imgsig/storage/user_quota_bytes';

	/**
	 * Filters whether S3 endpoints may resolve to private / loopback
	 * hosts (requests otherwise go through wp_safe_remote_request()).
	 * Enable for self-hosted MinIO on a private network.
	 *
	 * @since 1.0.40
	 *
	 * @param bool   $allow Default false.
	 * @param string $url   Request URL.
	 */
	public const STORAGE_ALLOW_PRIVATE_ENDPOINTS = 'imgsig/storage/allow_private_endpoints';

	/**
	 * Filters the Google Workspace address a user's signature is pushed
	 * to and impersonated as (default: the WordPress user email).
	 *
	 * @since 1.3.0
	 *
	 * @param string   $email Address.
	 * @param \WP_User $user  User.
	 */
	public const GMAIL_USER_EMAIL = 'imgsig/gmail/user_email';

	/**
	 * Filters the HTML written to a user's Gmail signature.
	 *
	 * @since 1.3.0
	 *
	 * @param string                              $html      Compiled signature fragment (`html_cache`).
	 * @param int                                 $user_id   User.
	 * @param \ImaginaSignatures\Models\Signature $signature Primary signature.
	 */
	public const GMAIL_SIGNATURE_HTML = 'imgsig/gmail/signature_html';

	/**
	 * Filters the longest signature (characters, HTML included) pushed to
	 * Gmail; longer ones fail with `too_long` before any API call.
	 *
	 * @since 1.3.0
	 *
	 * @param int $max Default 10000 (Gmail's limit). 0 disables the check.
	 */
	public const GMAIL_MAX_SIGNATURE_LENGTH = 'imgsig/gmail/max_signature_length';

	/**
	 * Filters the maximum image upload size in bytes (vCards are fixed
	 * at 64 KB).
	 *
	 * @since 1.0.0
	 *
	 * @param int $max_size Default 5 MB.
	 */
	public const UPLOAD_MAX_SIZE = 'imgsig/upload/max_size';

	/**
	 * Filters the maximum width (px) of images stored by the Media
	 * Library driver; wider uploads are downscaled.
	 *
	 * @since 1.0.40
	 *
	 * @param int $width Default 1600.
	 */
	public const UPLOAD_MAX_IMAGE_WIDTH = 'imgsig/upload/max_image_width';

	/**
	 * Filters how many upload calls (init / direct / finalize) a user may
	 * make per minute.
	 *
	 * @since 1.0.40
	 *
	 * @param int $max     Default 30.
	 * @param int $user_id User.
	 */
	public const UPLOAD_RATE_LIMIT_PER_MINUTE = 'imgsig/upload/rate_limit_per_minute';

	/**
	 * Filters any rate limit's maximum hits per fixed window (0 disables).
	 *
	 * @since 1.0.40
	 *
	 * @param int    $max            Default maximum.
	 * @param string $action         `signatures_create` | `signatures_update` | `signatures_duplicate`
	 *                               | `signatures_test_send` | `signatures_test_send_site` | `upload`.
	 * @param int    $user_id        User id, 0 for site-wide buckets.
	 * @param int    $window_seconds Window length.
	 */
	public const RATE_LIMIT_MAX = 'imgsig/rate_limit/max';

	/**
	 * Filters the site-wide cap on test-send emails per hour.
	 *
	 * @since 1.0.40
	 *
	 * @param int $max Default 100 (0 disables the site-wide cap).
	 */
	public const MAIL_TEST_SEND_SITE_MAX = 'imgsig/mail/test_send_site_max';

	/**
	 * Filters the signature / template schema limits.
	 *
	 * @since 1.0.40
	 *
	 * @param array{max_bytes: int, max_depth: int, max_blocks: int} $limits Defaults 262144, 4, 200.
	 */
	public const SCHEMA_LIMITS = 'imgsig/schema/limits';

	/**
	 * Filters a user's resolved profile values (after the source mapping)
	 * — the `{{job_title}}`, `{{phone}}`, … system variables.
	 *
	 * @since 1.3.0
	 *
	 * @param array<string, string> $values  Key => value ('' when missing).
	 * @param int                   $user_id User.
	 */
	public const PROFILE_VALUES = 'imgsig/profile/values';

	/**
	 * Filters the URL protocols accepted in signature HTML and URL fields
	 * (script-capable schemes are always refused).
	 *
	 * @since 1.0.40
	 *
	 * @param string[] $protocols Default `http`, `https`, `mailto`, `tel`.
	 */
	public const SANITIZER_ALLOWED_PROTOCOLS = 'imgsig/sanitizer/allowed_protocols';

	/**
	 * Filters the user meta keys whose change marks the owner's compiled
	 * signature HTML as outdated (default: `first_name`, `last_name` and
	 * every meta key a profile field reads). Add the keys an
	 * `imgsig/editor/system_variables` callback reads; `imgsig_*` keys are
	 * ignored.
	 *
	 * @since 1.3.0
	 *
	 * @param string[] $keys Meta keys.
	 */
	public const SIGNATURE_STALE_META_KEYS = 'imgsig/signature/stale_meta_keys';

	/**
	 * Filters whether an email address change needs no approval before
	 * signatures are deployed to it — e.g. a directory sync that runs as a
	 * regular user.
	 *
	 * @since 1.3.2
	 *
	 * @param bool   $trusted True when made by an administrator, WP-CLI, cron or a confirmed change.
	 * @param int    $user_id User whose address changed.
	 */
	public const DEPLOY_ADDRESS_IS_TRUSTED = 'imgsig/deploy/address_is_trusted';

	/**
	 * Filters the script / style handles kept on the plugin's full-screen
	 * wp-admin pages besides its own; everything else is dequeued there.
	 *
	 * @since 1.3.2
	 *
	 * @param string[] $handles     Handles to keep (none by default).
	 * @param string   $hook_suffix Current admin page.
	 */
	public const ADMIN_KEEP_ASSETS = 'imgsig/admin/keep_assets';

	/**
	 * Filters what the review before deploying found for one person. An
	 * entry with `level: error` keeps them out of automatic pushes and
	 * invitations.
	 *
	 * @since 1.4.0
	 *
	 * @param array<int, array<string, string>> $issues  `code`, `level` (error|warning), `message`, `fix`, `field?`, `value?`.
	 * @param int                               $user_id Person.
	 * @param string                            $channel `gmail` | `install`.
	 */
	public const DEPLOY_READINESS_ISSUES = 'imgsig/deploy/readiness_issues';

	/**
	 * Filters the values of a signature right before they are stored
	 * (already validated and sanitised).
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $data    Values.
	 * @param string               $context `create` or `update`.
	 */
	public const SIGNATURE_DATA_BEFORE_SAVE = 'imgsig/signature/data_before_save';

	/**
	 * Filters the HTML the server draws for a signature: what the install
	 * page, Gmail, Outlook and test emails use. Runs on every draw (1.4.0),
	 * so it must be fast and give the same result for the same signature.
	 *
	 * @since 1.0.0
	 *
	 * @param string                              $html      Email-safe HTML.
	 * @param \ImaginaSignatures\Models\Signature $signature Signature.
	 */
	public const SIGNATURE_COMPILED_HTML = 'imgsig/signature/compiled_html';

	/**
	 * Filters the block types a stored design may have.
	 *
	 * @since 1.0.0
	 *
	 * @param string[] $types Block types.
	 */
	public const SCHEMA_ALLOWED_BLOCK_TYPES = 'imgsig/schema/allowed_block_types';

	/**
	 * Filters how many invitations one background run sends.
	 *
	 * @since 1.3.0
	 *
	 * @param int $size Default 50.
	 */
	public const DEPLOY_INVITATION_BATCH_SIZE = 'imgsig/deploy/invitation_batch_size';

	/**
	 * Filters which user an Outlook mailbox belongs to (aliases, shared
	 * mailboxes).
	 *
	 * @since 1.3.0
	 *
	 * @param \WP_User|null $user  User with that address, if any.
	 * @param string        $email Mailbox, in lower case.
	 */
	public const OUTLOOK_USER_FOR_EMAIL = 'imgsig/outlook/user_for_email';

	/**
	 * Filters the origins that may ask for signatures from a browser.
	 *
	 * @since 1.3.0
	 *
	 * @param string[] $origins Origins (`https://host`).
	 */
	public const OUTLOOK_CORS_ORIGINS = 'imgsig/outlook/cors_origins';

	/**
	 * Filters the address used to limit requests of the Outlook add-in, for
	 * sites behind a proxy.
	 *
	 * @since 1.3.0
	 *
	 * @param string $ip Address of the connection.
	 */
	public const OUTLOOK_CLIENT_IP = 'imgsig/outlook/client_ip';

	/**
	 * Filters the lowest Mailbox requirement set of the add-in manifest.
	 *
	 * @since 1.3.0
	 *
	 * @param string $version E.g. `1.10`.
	 */
	public const OUTLOOK_MANIFEST_MIN_MAILBOX = 'imgsig/outlook/manifest_min_mailbox';

	/**
	 * Filters the values of the system variables (`wp_display_name`,
	 * `company_name`…) of the person a signature belongs to. They fill
	 * `{{name}}` in the editor and in what the server draws.
	 *
	 * @since 1.0.13
	 *
	 * @param array<string, string> $variables Name => value.
	 * @param int                   $user_id   Owner of the signature.
	 */
	public const EDITOR_SYSTEM_VARIABLES = 'imgsig/editor/system_variables';

	/**
	 * Constructor is private — this class is a static registry.
	 */
	private function __construct() {}
}
