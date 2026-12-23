<?php
/**
 * Is everything the plugin depends on working?
 *
 * @package ImaginaSignatures\Admin
 */

declare(strict_types=1);

namespace ImaginaSignatures\Admin;

use ImaginaSignatures\Api\BaseController;
use ImaginaSignatures\Core\BackgroundWork;
use ImaginaSignatures\Core\Cron;
use ImaginaSignatures\Core\Upgrader;
use ImaginaSignatures\Deployment\Gmail\GmailSettings;
use ImaginaSignatures\Deployment\OutlookSettings;
use ImaginaSignatures\Deployment\OutlookSignatureService;
use ImaginaSignatures\Deployment\Readiness;
use ImaginaSignatures\Frontend\FrontendAccess;
use ImaginaSignatures\Services\ActivityLog;
use ImaginaSignatures\Setup\Migrations\Migration_1_6_0;
use ImaginaSignatures\Setup\SchemaMigrator;
use ImaginaSignatures\Storage\Drivers\S3Driver;
use ImaginaSignatures\Storage\Drivers\UrlOnlyDriver;
use ImaginaSignatures\Storage\StorageManager;

defined( 'ABSPATH' ) || exit;

/**
 * The checks behind "Activity & status" and WordPress' Site Health.
 *
 * Each one is `{ id, status, label, detail, technical?, action? }`:
 * `label` says how things are, `detail` what it means and what to do,
 * `technical` is for the hosting provider, and `action` is either a page
 * to open (`url`) or something this screen can do (`run`:
 * `checks` | `retry_upgrade`).
 *
 * {@see checks()} only reads local state and never makes a request. What
 * needs the network ({@see run_remote_checks()}: the site reaching its
 * own REST API, the storage bucket) runs when somebody presses the
 * button; its result is kept with its date.
 *
 * @since 1.4.0
 */
final class SystemStatus {

	public const OK      = 'ok';
	public const INFO    = 'info';
	public const WARNING = 'warning';
	public const ERROR   = 'error';

	/**
	 * Option with the last network checks: `{at, rest, storage}`.
	 */
	public const REMOTE_OPTION = 'imgsig_status_checks';

	/**
	 * Header the self-test sends: the one the Outlook add-in needs.
	 */
	public const TEST_HEADER = 'X-Imgsig-Deploy-Key';

	/**
	 * Network results older than this are no longer trusted (seconds).
	 */
	private const REMOTE_MAX_AGE = WEEK_IN_SECONDS;

	/**
	 * @var StorageManager
	 */
	private StorageManager $storage;

	/**
	 * @var GmailSettings
	 */
	private GmailSettings $gmail;

	/**
	 * @var BackgroundWork
	 */
	private BackgroundWork $work;

	/**
	 * @param StorageManager $storage Storage.
	 * @param GmailSettings  $gmail   Google Workspace settings.
	 * @param BackgroundWork $work    Queued work.
	 */
	public function __construct( StorageManager $storage, GmailSettings $gmail, BackgroundWork $work ) {
		$this->storage = $storage;
		$this->gmail   = $gmail;
		$this->work    = $work;
	}

	/**
	 * Every check, problems first.
	 *
	 * @since 1.4.0
	 *
	 * @param bool $system Include server and storage details (`imgsig_manage_storage`).
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function checks( bool $system ): array {
		$checks = [
			$this->cron(),
			$this->queue(),
			$this->failures(),
			$this->gmail(),
			$this->outlook(),
			$this->address(),
		];
		if ( $system ) {
			$checks = array_merge(
				[ $this->database(), $this->build() ],
				$checks,
				[ $this->storage(), $this->rest(), $this->server(), $this->page_cache() ]
			);
		}

		$order = [
			self::ERROR   => 0,
			self::WARNING => 1,
			self::INFO    => 2,
			self::OK      => 3,
		];
		$rank  = [];
		foreach ( $checks as $index => $check ) {
			if ( null === $check ) {
				unset( $checks[ $index ] );
				continue;
			}
			if ( ! $system ) {
				unset( $checks[ $index ]['technical'] );
			}
			$rank[] = $order[ $check['status'] ] * 100 + $index;
		}
		array_multisort( $rank, $checks );
		return $checks;
	}

	/**
	 * Tables and columns.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function database(): array {
		$error   = Upgrader::last_error();
		$missing = $this->missing_columns();
		$version = ( new SchemaMigrator() )->current_version();

		if ( null === $error && empty( $missing ) && ! Upgrader::is_pending() ) {
			/* translators: %s: version number of the database tables. */
			return self::result( 'database', self::OK, __( 'The database is up to date', 'imagina-signatures' ), sprintf( __( 'Tables version %s.', 'imagina-signatures' ), $version ) );
		}

		$technical = null !== $error ? $error['message'] : '';
		if ( '' === $technical && ! empty( $missing ) ) {
			$technical = 'Missing: ' . implode( ', ', $missing );
		}
		return self::result(
			'database',
			self::ERROR,
			__( 'The database could not be updated', 'imagina-signatures' ),
			Upgrader::explain( $technical ),
			$technical,
			[
				'label' => __( 'Try again', 'imagina-signatures' ),
				'run'   => 'retry_upgrade',
			]
		);
	}

	/**
	 * WP-Cron.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function cron(): array {
		$health = Cron::health();
		if ( Cron::STATE_STOPPED === $health['state'] ) {
			$detail = defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON
				? __( 'WordPress’ own scheduler is turned off on this site (DISABLE_WP_CRON) and nothing replaces it.', 'imagina-signatures' )
				: __( 'WordPress’ own scheduler isn’t running on this server.', 'imagina-signatures' );
			return self::result(
				'cron',
				self::ERROR,
				__( 'Scheduled tasks are not running', 'imagina-signatures' ),
				$detail . ' ' . __( 'Automatic pushes, invitations and reminders only move forward while one of these pages is open. Add the scheduled task below in your hosting panel to fix it.', 'imagina-signatures' ),
				$health['last_run'] > 0 ? 'Last run: ' . gmdate( 'Y-m-d H:i:s', $health['last_run'] ) . ' UTC' : 'Never ran'
			);
		}
		if ( Cron::STATE_CHECKING === $health['state'] ) {
			return self::result( 'cron', self::INFO, __( 'Checking that scheduled tasks run', 'imagina-signatures' ), __( 'The result will be here in a while; nothing to do for now.', 'imagina-signatures' ) );
		}
		return self::result(
			'cron',
			self::OK,
			__( 'Scheduled tasks are running', 'imagina-signatures' ),
			/* translators: %s: time span, e.g. "12 minutes". */
			sprintf( __( 'Last run %s ago.', 'imagina-signatures' ), human_time_diff( $health['last_run'] ) )
		);
	}

	/**
	 * Work waiting in the queues.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function queue(): array {
		$overview = $this->work->overview();
		$lines    = [];
		foreach ( $overview['items'] as $item ) {
			$what = self::queue_label( $item['kind'], $item['pending'] );
			if ( '' === $what ) {
				continue;
			}
			$lines[] = $item['since'] > 0 && $item['since'] < time()
				/* translators: 1: what is waiting, e.g. "12 invitations to send", 2: time span, e.g. "5 minutes". */
				? sprintf( __( '%1$s (for %2$s)', 'imagina-signatures' ), $what, human_time_diff( $item['since'] ) )
				: $what;
		}

		if ( empty( $lines ) ) {
			return self::result( 'queue', self::OK, __( 'Nothing is waiting to be sent', 'imagina-signatures' ), '' );
		}
		return self::result(
			'queue',
			$overview['overdue'] ? self::WARNING : self::INFO,
			$overview['overdue'] ? __( 'There is work running late', 'imagina-signatures' ) : __( 'Working in the background', 'imagina-signatures' ),
			implode( ' · ', $lines ) . ( $overview['overdue'] ? '. ' . __( 'It moves forward while this page is open.', 'imagina-signatures' ) : '' )
		);
	}

	/**
	 * Background tasks whose last run failed.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>|null
	 */
	public function failures(): ?array {
		$failures = BackgroundWork::failures();
		if ( empty( $failures ) ) {
			return null;
		}
		$technical = [];
		$latest    = 0;
		foreach ( $failures as $task => $failure ) {
			$technical[] = $task . ': ' . $failure['message'];
			$latest      = max( $latest, $failure['at'] );
		}
		return self::result(
			'background',
			self::ERROR,
			__( 'A background task stopped with an error', 'imagina-signatures' ),
			/* translators: %s: time span, e.g. "2 hours". */
			sprintf( __( 'It happened %s ago and will be tried again by itself. If this message stays for more than a day, send the technical detail to support.', 'imagina-signatures' ), human_time_diff( $latest ) ),
			implode( "\n", $technical )
		);
	}

	/**
	 * Gmail: last push and last problem, from the activity log.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function gmail(): array {
		if ( ! $this->gmail->is_configured() ) {
			return self::result( 'gmail', self::INFO, __( 'Gmail is not connected', 'imagina-signatures' ), __( 'Connect Google Workspace if your company uses Gmail.', 'imagina-signatures' ), '', self::settings_action( 'google' ) );
		}

		$sent   = null;
		$failed = null;
		foreach ( ActivityLog::query(
			[
				'action'   => 'gmail.pushed',
				'per_page' => 50,
			]
		)['items'] as $entry ) {
			if ( null === $sent && ( $entry['context']['pushed'] ?? 0 ) > 0 ) {
				$sent = $entry;
			}
			if ( null === $failed && ( $entry['context']['failed'] ?? 0 ) > 0 ) {
				$failed = $entry;
			}
		}

		$ago  = static function ( array $entry ): string {
			return human_time_diff( (int) strtotime( $entry['created_at'] . ' UTC' ) );
		};
		$last = null === $sent
			? __( 'No signature has been sent to Gmail yet.', 'imagina-signatures' )
			/* translators: %s: time span, e.g. "2 hours". */
			: sprintf( __( 'Last signature sent %s ago.', 'imagina-signatures' ), $ago( $sent ) );

		if ( null !== $failed && ( null === $sent || $failed['id'] >= $sent['id'] ) ) {
			$count = (int) $failed['context']['failed'];
			return self::result(
				'gmail',
				self::WARNING,
				__( 'The last push to Gmail had problems', 'imagina-signatures' ),
				sprintf(
					/* translators: 1: number of people, 2: time span, e.g. "2 hours". */
					_n( 'It failed for %1$s person, %2$s ago.', 'It failed for %1$s people, %2$s ago.', $count, 'imagina-signatures' ),
					number_format_i18n( $count ),
					$ago( $failed )
				) . ' ' . $last,
				'Reasons: ' . implode( ', ', array_keys( (array) ( $failed['context']['reasons'] ?? [] ) ) ),
				[
					'label' => __( 'See who failed', 'imagina-signatures' ),
					'url'   => DirectoryPages::team_url( [ 'state' => 'gmail_failed' ] ),
				]
			);
		}
		return self::result( 'gmail', self::OK, __( 'Gmail is connected', 'imagina-signatures' ), $last );
	}

	/**
	 * Outlook add-in.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function outlook(): array {
		// Read raw: OutlookSettings::get() creates a key when there is none.
		$settings = get_option( OutlookSettings::OPTION, [] );
		if ( ! is_array( $settings ) || empty( $settings['enabled'] ) ) {
			return self::result( 'outlook', self::INFO, __( 'The Outlook add-in is off', 'imagina-signatures' ), __( 'Turn it on if your company uses Microsoft 365.', 'imagina-signatures' ), '', self::settings_action( 'microsoft365' ) );
		}
		if ( ! wp_is_using_https() ) {
			return self::result( 'outlook', self::ERROR, __( 'The Outlook add-in can’t work without https', 'imagina-signatures' ), __( 'Microsoft only accepts addresses that start with https://. Ask your hosting provider to install an SSL certificate and change the site address in Settings → General.', 'imagina-signatures' ) );
		}

		$fetched = OutlookSignatureService::last_fetch();
		if ( 0 === $fetched ) {
			return self::result( 'outlook', self::WARNING, __( 'No Outlook has asked for a signature yet', 'imagina-signatures' ), __( 'The add-in is on here, but it also has to be uploaded once to the Microsoft 365 admin center. It can take up to 24 hours to reach everyone.', 'imagina-signatures' ), '', self::settings_action( 'microsoft365' ) );
		}
		return self::result(
			'outlook',
			self::OK,
			__( 'The Outlook add-in is in use', 'imagina-signatures' ),
			/* translators: %s: time span, e.g. "2 hours". */
			sprintf( __( 'Outlook last asked for a signature %s ago.', 'imagina-signatures' ), human_time_diff( $fetched ) )
		);
	}

	/**
	 * Can people outside open this site's images?
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function address(): array {
		$host = (string) wp_parse_url( home_url(), PHP_URL_HOST );
		if ( Readiness::is_local_host( $host ) ) {
			return self::result(
				'address',
				self::WARNING,
				__( 'This site can’t be opened from outside', 'imagina-signatures' ),
				/* translators: %s: host name, e.g. "localhost". */
				sprintf( __( 'Its address is %s, so nobody will see the images of your signatures. It’s fine for testing; publish the site before you send signatures out.', 'imagina-signatures' ), $host )
			);
		}
		if ( ! wp_is_using_https() ) {
			return self::result( 'address', self::WARNING, __( 'The site doesn’t use https', 'imagina-signatures' ), __( 'Some email programs block images that don’t come from an https:// address. Ask your hosting provider for an SSL certificate.', 'imagina-signatures' ) );
		}
		return self::result( 'address', self::OK, __( 'The site is public and secure', 'imagina-signatures' ), __( 'Images in signatures can be seen by everyone.', 'imagina-signatures' ) );
	}

	/**
	 * Where uploaded images go.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function storage(): array {
		$driver = $this->storage->active_driver_id();
		if ( UrlOnlyDriver::ID === $driver ) {
			return self::result( 'storage', self::INFO, __( 'Image uploads are off', 'imagina-signatures' ), __( 'Images are added by their web address.', 'imagina-signatures' ) );
		}

		$action = self::settings_action( 'storage' );
		if ( S3Driver::ID !== $driver ) {
			$test = $this->storage->active_driver()->test_connection();
			return $test->success
				? self::result( 'storage', self::OK, __( 'Images can be uploaded', 'imagina-signatures' ), __( 'They are saved in the WordPress Media Library.', 'imagina-signatures' ) )
				: self::result( 'storage', self::ERROR, __( 'Images can’t be uploaded', 'imagina-signatures' ), __( 'WordPress can’t write in its uploads folder. Ask your hosting provider to fix the folder’s permissions.', 'imagina-signatures' ), $test->message . ' ' . (string) wp_json_encode( $test->details, JSON_UNESCAPED_SLASHES ) );
		}

		if ( false !== get_option( StorageManager::OPTION_DECRYPT_ERROR, false ) ) {
			return self::result( 'storage', self::ERROR, __( 'The storage password can’t be read', 'imagina-signatures' ), __( 'WordPress’ security keys changed. Enter the storage access keys again.', 'imagina-signatures' ), '', $action );
		}
		if ( ! $this->storage->active_driver()->is_configured() ) {
			return self::result( 'storage', self::ERROR, __( 'The storage is not set up', 'imagina-signatures' ), __( 'Fill in the access details of your storage.', 'imagina-signatures' ), '', $action );
		}

		$remote = self::remote( 'storage' );
		if ( null === $remote ) {
			return self::not_checked( 'storage', __( 'The storage hasn’t been checked recently', 'imagina-signatures' ) );
		}
		return $remote['ok']
			? self::result( 'storage', self::OK, __( 'Images can be uploaded', 'imagina-signatures' ), __( 'Your external storage answers.', 'imagina-signatures' ) . ' ' . self::checked( $remote['at'] ) )
			: self::result( 'storage', self::ERROR, __( 'The storage doesn’t answer', 'imagina-signatures' ), __( 'Check the access details, or whether the storage service is down.', 'imagina-signatures' ) . ' ' . self::checked( $remote['at'] ), $remote['technical'], $action );
	}

	/**
	 * Does an anonymous request reach the REST API, headers included?
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function rest(): array {
		$remote = self::remote( 'rest' );
		if ( null === $remote ) {
			return self::not_checked( 'rest', __( 'The connection hasn’t been checked recently', 'imagina-signatures' ) );
		}
		$checked = self::checked( $remote['at'] );
		switch ( $remote['reason'] ) {
			case '':
				return self::result( 'rest', self::OK, __( 'Outside programs can reach the plugin', 'imagina-signatures' ), $checked );
			case 'unreachable':
				return self::result( 'rest', self::WARNING, __( 'The site can’t open its own address', 'imagina-signatures' ), __( 'It usually means the server blocks requests to itself, which also stops scheduled tasks. Ask your hosting provider to allow “loopback requests”.', 'imagina-signatures' ) . ' ' . $checked, $remote['technical'] );
			case 'header':
				return self::result( 'rest', self::ERROR, __( 'Something removes the key the Outlook add-in sends', 'imagina-signatures' ), __( 'A firewall or proxy strips the header the add-in identifies itself with, so it would get no signature. Send the technical detail to your hosting provider.', 'imagina-signatures' ) . ' ' . $checked, $remote['technical'] );
			default:
				return self::result( 'rest', self::ERROR, __( 'The plugin’s connection is blocked for visitors', 'imagina-signatures' ), __( 'A security plugin or firewall closes the WordPress REST API to people who aren’t signed in. The Outlook add-in needs it: allow addresses that contain “imagina-signatures/v1”.', 'imagina-signatures' ) . ' ' . $checked, $remote['technical'] );
		}
	}

	/**
	 * PHP and its extensions.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function server(): array {
		$missing = [];
		if ( ! extension_loaded( 'openssl' ) ) {
			$missing['openssl'] = __( 'openssl (needed to connect Gmail and to protect storage passwords)', 'imagina-signatures' );
		}
		if ( ! extension_loaded( 'gd' ) && ! extension_loaded( 'imagick' ) ) {
			$missing['gd'] = __( 'gd or imagick (makes uploaded images lighter)', 'imagina-signatures' );
		}
		if ( ! extension_loaded( 'mbstring' ) ) {
			$missing['mbstring'] = __( 'mbstring (counts accents and other characters correctly)', 'imagina-signatures' );
		}
		if ( ! extension_loaded( 'dom' ) ) {
			$missing['dom'] = __( 'dom (used by WordPress to read HTML)', 'imagina-signatures' );
		}

		$versions = sprintf( 'PHP %1$s · WordPress %2$s', PHP_VERSION, (string) get_bloginfo( 'version' ) );
		if ( empty( $missing ) ) {
			return self::result( 'server', self::OK, __( 'The server has everything the plugin needs', 'imagina-signatures' ), $versions );
		}
		return self::result(
			'server',
			isset( $missing['openssl'] ) ? self::ERROR : self::WARNING,
			__( 'The server is missing a PHP extension', 'imagina-signatures' ),
			/* translators: %s: list of PHP extensions and what each is for. */
			sprintf( __( 'Ask your hosting provider to enable: %s.', 'imagina-signatures' ), implode( '; ', $missing ) ),
			$versions
		);
	}

	/**
	 * The compiled screens shipped with the plugin.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>|null Null when fine.
	 */
	public function build(): ?array {
		foreach ( [ 'assets/editor/src/main.tsx', 'assets/admin/src/main.tsx' ] as $entry ) {
			$file = ManifestReader::file_for( $entry );
			if ( '' === $file || ! is_readable( trailingslashit( IMGSIG_PATH ) . 'build/' . $file ) ) {
				return self::result( 'build', self::ERROR, __( 'Some plugin files are missing', 'imagina-signatures' ), __( 'The editor may not open. Install the plugin again from its ZIP file; your signatures are kept.', 'imagina-signatures' ), 'build/: ' . ( '' === $file ? $entry : $file ) );
			}
		}
		return null;
	}

	/**
	 * Cache and "optimiser" plugins that rewrite public pages.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>|null
	 */
	public function page_cache(): ?array {
		$known = [
			'WP_ROCKET_VERSION'          => 'WP Rocket',
			'LSCWP_V'                    => 'LiteSpeed Cache',
			'W3TC'                       => 'W3 Total Cache',
			'WPCACHEHOME'                => 'WP Super Cache',
			'AUTOPTIMIZE_PLUGIN_VERSION' => 'Autoptimize',
			'WPFC_WP_PLUGIN_DIR'         => 'WP Fastest Cache',
		];
		$found = [];
		foreach ( $known as $constant => $name ) {
			if ( defined( $constant ) ) {
				$found[] = $name;
			}
		}
		if ( empty( $found ) || ! FrontendAccess::is_enabled() ) {
			return null;
		}
		return self::result(
			'page_cache',
			self::INFO,
			/* translators: %s: plugin name, e.g. "WP Rocket". */
			sprintf( __( '%s is active', 'imagina-signatures' ), implode( ', ', $found ) ),
			/* translators: %s: address of the public page, e.g. "/signatures/". */
			sprintf( __( 'If your team’s public page looks broken or shows old content, exclude %s from its cache and optimisations.', 'imagina-signatures' ), '/' . FrontendAccess::slug() . '/' )
		);
	}

	/**
	 * The checks that need the network. Takes a few seconds: only on
	 * demand.
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function run_remote_checks(): void {
		$results = [
			'at'   => time(),
			'rest' => $this->test_rest(),
		];
		if ( S3Driver::ID === $this->storage->active_driver_id() && $this->storage->active_driver()->is_configured() ) {
			$test               = $this->storage->active_driver()->test_connection();
			$results['storage'] = [
				'reason'    => $test->success ? '' : 'failed',
				'technical' => $test->success ? '' : substr( $test->message, 0, 500 ),
			];
		}
		update_option( self::REMOTE_OPTION, $results, false );
	}

	/**
	 * When {@see run_remote_checks()} last ran.
	 *
	 * @since 1.4.0
	 *
	 * @return int Unix time, 0 = never.
	 */
	public static function remote_checked_at(): int {
		$stored = get_option( self::REMOTE_OPTION, [] );
		return is_array( $stored ) ? (int) ( $stored['at'] ?? 0 ) : 0;
	}

	/**
	 * Requests the plugin's own `GET /status/echo` like a visitor would.
	 * Nothing private is sent: the key header carries a dummy value.
	 *
	 * @return array{reason: string, technical: string}
	 */
	private function test_rest(): array {
		$response = wp_remote_get(
			rest_url( BaseController::NAMESPACE . '/status/echo' ),
			[
				'timeout'     => 8,
				'redirection' => 0,
				'headers'     => [ self::TEST_HEADER => 'check' ],
				/** This filter is documented in wp-includes/class-wp-http-streams.php */
				'sslverify'   => apply_filters( 'https_local_ssl_verify', false ), // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- WordPress core's filter for loopback requests.
			]
		);
		if ( is_wp_error( $response ) ) {
			return [
				'reason'    => 'unreachable',
				'technical' => substr( $response->get_error_message(), 0, 500 ),
			];
		}

		$status = (int) wp_remote_retrieve_response_code( $response );
		$body   = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		if ( 200 !== $status || ! is_array( $body ) || empty( $body['ok'] ) ) {
			$code = is_array( $body ) && is_string( $body['code'] ?? null ) ? ' ' . sanitize_key( $body['code'] ) : '';
			return [
				'reason'    => 'blocked',
				'technical' => 'HTTP ' . $status . $code,
			];
		}
		return [
			'reason'    => empty( $body['header'] ) ? 'header' : '',
			'technical' => empty( $body['header'] ) ? 'Request header removed: ' . self::TEST_HEADER : '',
		];
	}

	/**
	 * A stored network result that is recent enough.
	 *
	 * @param string $key `rest` | `storage`.
	 *
	 * @return array{ok: bool, reason: string, technical: string, at: int}|null
	 */
	private static function remote( string $key ): ?array {
		$stored = get_option( self::REMOTE_OPTION, [] );
		$at     = self::remote_checked_at();
		if ( $at < time() - self::REMOTE_MAX_AGE || ! is_array( $stored[ $key ] ?? null ) ) {
			return null;
		}
		$reason = (string) ( $stored[ $key ]['reason'] ?? '' );
		return [
			'ok'        => '' === $reason,
			'reason'    => $reason,
			'technical' => (string) ( $stored[ $key ]['technical'] ?? '' ),
			'at'        => $at,
		];
	}

	/**
	 * Columns the current code needs and the database doesn't have.
	 *
	 * @return string[]
	 */
	private function missing_columns(): array {
		global $wpdb;

		$missing  = [];
		$suppress = $wpdb->suppress_errors( true ); // A missing table is an answer, not an error.
		foreach ( Migration_1_6_0::expected_columns() as $table => $columns ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- fixed plugin table name.
			$existing = (array) $wpdb->get_col( "SHOW COLUMNS FROM {$wpdb->prefix}{$table}" );
			foreach ( array_diff( $columns, $existing ) as $column ) {
				$missing[] = $table . '.' . $column;
			}
		}
		$wpdb->suppress_errors( $suppress );
		return $missing;
	}

	/**
	 * @param string $kind    One of the `BackgroundWork::KIND_*` constants.
	 * @param int    $pending How many are left.
	 *
	 * @return string '' when it isn't worth mentioning.
	 */
	private static function queue_label( string $kind, int $pending ): string {
		$count = number_format_i18n( $pending );
		switch ( $kind ) {
			case BackgroundWork::KIND_INVITATIONS:
				/* translators: %s: number of invitations. */
				return sprintf( _n( '%s invitation to send', '%s invitations to send', $pending, 'imagina-signatures' ), $count );
			case BackgroundWork::KIND_TEMPLATES:
				/* translators: %s: number of signatures. */
				return sprintf( _n( '%s signature to update with its template', '%s signatures to update with their template', $pending, 'imagina-signatures' ), $count );
			case BackgroundWork::KIND_GROUPS:
				/* translators: %s: number of people. */
				return sprintf( _n( '%s person to get the template of their group', '%s people to get the template of their group', $pending, 'imagina-signatures' ), $count );
			case BackgroundWork::KIND_GMAIL_PUSH:
				/* translators: %s: number of signatures. */
				return sprintf( _n( '%s signature to send to Gmail', '%s signatures to send to Gmail', $pending, 'imagina-signatures' ), $count );
			case BackgroundWork::KIND_GMAIL_SYNC:
				return __( 'Daily check of every Gmail signature', 'imagina-signatures' );
			default:
				return '';
		}
	}

	/**
	 * @param string $id    Check id.
	 * @param string $label Headline.
	 *
	 * @return array<string, mixed>
	 */
	private static function not_checked( string $id, string $label ): array {
		return self::result(
			$id,
			self::INFO,
			$label,
			__( 'The check takes a few seconds.', 'imagina-signatures' ),
			'',
			[
				'label' => __( 'Check now', 'imagina-signatures' ),
				'run'   => 'checks',
			]
		);
	}

	/**
	 * @param int $at Unix time.
	 *
	 * @return string
	 */
	private static function checked( int $at ): string {
		/* translators: %s: time span, e.g. "2 hours". */
		return sprintf( __( 'Checked %s ago.', 'imagina-signatures' ), human_time_diff( $at ) );
	}

	/**
	 * @param string $tab Settings tab.
	 *
	 * @return array{label: string, url: string}|null Null for people who can't open Settings.
	 */
	private static function settings_action( string $tab ): ?array {
		if ( ! current_user_can( \ImaginaSignatures\Setup\CapabilitiesInstaller::CAP_MANAGE_STORAGE ) ) {
			return null;
		}
		return [
			'label' => __( 'Open settings', 'imagina-signatures' ),
			'url'   => admin_url( 'admin.php?page=' . AdminMenu::SETTINGS_SLUG . '&tab=' . $tab ),
		];
	}

	/**
	 * @param string                     $id        Check id.
	 * @param string                     $status    Status constant.
	 * @param string                     $label     Headline.
	 * @param string                     $detail    What it means, what to do.
	 * @param string                     $technical For whoever runs the server.
	 * @param array<string, string>|null $action    `label` + `url` or `run`.
	 *
	 * @return array<string, mixed>
	 */
	private static function result( string $id, string $status, string $label, string $detail, string $technical = '', ?array $action = null ): array {
		$out = [
			'id'     => $id,
			'status' => $status,
			'label'  => $label,
			'detail' => $detail,
		];
		if ( '' !== $technical ) {
			$out['technical'] = $technical;
		}
		if ( null !== $action ) {
			$out['action'] = $action;
		}
		return $out;
	}
}
