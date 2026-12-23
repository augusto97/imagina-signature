<?php
/**
 * The plugin in WordPress' own Site Health.
 *
 * @package ImaginaSignatures\Admin
 */

declare(strict_types=1);

namespace ImaginaSignatures\Admin;

use ImaginaSignatures\Core\Cron;
use ImaginaSignatures\Deployment\Gmail\GmailSettings;
use ImaginaSignatures\Deployment\OutlookSettings;
use ImaginaSignatures\Deployment\OutlookSignatureService;
use ImaginaSignatures\Frontend\FrontendAccess;
use ImaginaSignatures\Setup\CapabilitiesInstaller;
use ImaginaSignatures\Setup\SchemaMigrator;
use ImaginaSignatures\Storage\StorageManager;

defined( 'ABSPATH' ) || exit;

/**
 * Tools → Site Health is where hosting support looks first. Adds the
 * checks that can stop the plugin ({@see SystemStatus}: database,
 * scheduled tasks, storage, Outlook) and a block of facts to the "Info"
 * tab. Neither contains credentials, keys or addresses of people.
 *
 * @since 1.4.0
 */
final class SiteHealth {

	/**
	 * Checks shown in Site Health: id => method of {@see SystemStatus}.
	 */
	private const TESTS = [ 'database', 'cron', 'storage', 'outlook' ];

	/**
	 * @var callable(): SystemStatus
	 */
	private $status;

	/**
	 * @var GmailSettings
	 */
	private GmailSettings $gmail;

	/**
	 * @param callable      $status Returns the {@see SystemStatus} (built only when needed).
	 * @param GmailSettings $gmail  Google Workspace settings.
	 */
	public function __construct( callable $status, GmailSettings $gmail ) {
		$this->status = $status;
		$this->gmail  = $gmail;
	}

	/**
	 * Hooks the filters.
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function boot(): void {
		add_filter( 'site_status_tests', [ $this, 'register_tests' ] );
		add_filter( 'debug_information', [ $this, 'add_information' ] );
	}

	/**
	 * `site_status_tests` filter.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $tests Registered tests.
	 *
	 * @return array<string, mixed>
	 */
	public function register_tests( $tests ): array {
		$tests = is_array( $tests ) ? $tests : [];
		foreach ( self::TESTS as $id ) {
			$tests['direct'][ 'imgsig_' . $id ] = [
				'label' => __( 'Imagina Signatures', 'imagina-signatures' ),
				'test'  => function () use ( $id ): array {
					return self::to_test_result( $id, ( $this->status )()->$id() );
				},
			];
		}
		return $tests;
	}

	/**
	 * `debug_information` filter.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $info Debug information.
	 *
	 * @return array<string, mixed>
	 */
	public function add_information( $info ): array {
		$info    = is_array( $info ) ? $info : [];
		$health  = Cron::health();
		$outlook = get_option( OutlookSettings::OPTION, [] );
		$fetched = OutlookSignatureService::last_fetch();
		$yes_no  = static function ( bool $value ): string {
			return $value ? __( 'Yes', 'imagina-signatures' ) : __( 'No', 'imagina-signatures' );
		};
		$time    = static function ( int $at ): string {
			return $at > 0 ? gmdate( 'Y-m-d H:i:s', $at ) . ' UTC' : __( 'Never', 'imagina-signatures' );
		};

		$fields = [
			'version'         => [ __( 'Version', 'imagina-signatures' ), defined( 'IMGSIG_VERSION' ) ? (string) IMGSIG_VERSION : '' ],
			'database'        => [ __( 'Database version', 'imagina-signatures' ), ( new SchemaMigrator() )->current_version() . ' / ' . ( new SchemaMigrator() )->target_version() ],
			'cron'            => [ __( 'Scheduled tasks last ran', 'imagina-signatures' ), $time( $health['last_run'] ) . ' (' . $health['state'] . ')' ],
			'storage'         => [ __( 'Image storage', 'imagina-signatures' ), (string) get_option( StorageManager::OPTION_DRIVER, 'media_library' ) ],
			'gmail'           => [ __( 'Gmail connected', 'imagina-signatures' ), $yes_no( $this->gmail->is_configured() ) ],
			'gmail_auto_push' => [ __( 'Gmail automatic push', 'imagina-signatures' ), $yes_no( $this->gmail->auto_push() ) ],
			'outlook'         => [ __( 'Outlook add-in on', 'imagina-signatures' ), $yes_no( is_array( $outlook ) && ! empty( $outlook['enabled'] ) ) ],
			'outlook_fetched' => [ __( 'Outlook last asked for a signature', 'imagina-signatures' ), $time( $fetched ) ],
			'public_page'     => [ __( 'Public page on', 'imagina-signatures' ), $yes_no( FrontendAccess::is_enabled() ) ],
		];

		$info['imagina-signatures'] = [
			'label'  => __( 'Imagina Signatures', 'imagina-signatures' ),
			'fields' => array_map(
				static function ( array $field ): array {
					return [
						'label' => $field[0],
						'value' => $field[1],
					];
				},
				$fields
			),
		];
		return $info;
	}

	/**
	 * Our check in the shape Site Health expects.
	 *
	 * @param string               $id    Check id.
	 * @param array<string, mixed> $check {@see SystemStatus} check.
	 *
	 * @return array<string, mixed>
	 */
	private static function to_test_result( string $id, array $check ): array {
		$statuses    = [
			SystemStatus::ERROR   => 'critical',
			SystemStatus::WARNING => 'recommended',
		];
		$description = '<p>' . esc_html( (string) $check['detail'] ) . '</p>';
		if ( 'cron' === $id && SystemStatus::ERROR === $check['status'] ) {
			$commands     = Cron::system_commands();
			$description .= '<p><code>' . esc_html( $commands['schedule'] . ' ' . $commands['url'] ) . '</code></p>';
		}

		return [
			'label'       => (string) $check['label'],
			'status'      => $statuses[ $check['status'] ] ?? 'good',
			'badge'       => [
				'label' => __( 'Imagina Signatures', 'imagina-signatures' ),
				'color' => 'blue',
			],
			'description' => $description,
			'actions'     => current_user_can( CapabilitiesInstaller::CAP_MANAGE_TEAM )
				? sprintf( '<p><a href="%1$s">%2$s</a></p>', esc_url( DirectoryPages::status_url() ), esc_html__( 'Open Activity & status', 'imagina-signatures' ) )
				: '',
			'test'        => 'imgsig_' . $id,
		];
	}
}
