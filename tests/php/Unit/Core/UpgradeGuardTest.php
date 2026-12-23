<?php
/**
 * Unit tests for the guarded in-place upgrade.
 *
 * @package ImaginaSignatures\Tests\Unit\Core
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Core;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Core\Plugin;
use ImaginaSignatures\Core\Upgrader;
use ImaginaSignatures\Core\WorkLock;
use PHPUnit\Framework\TestCase;

require_once dirname( __DIR__, 2 ) . '/fixtures/lock-wpdb.php';

/**
 * @covers \ImaginaSignatures\Core\Plugin::maybe_upgrade
 * @covers \ImaginaSignatures\Core\Upgrader
 * @covers \ImaginaSignatures\Core\Plugin::maybe_upgrade_in_background
 */
final class UpgradeGuardTest extends TestCase {

	/** @var array<string, mixed> */
	private array $options = [];

	/** @var array<string, mixed> */
	private array $transients = [];

	private int $install_attempts = 0;

	private \Imgsig_Lock_Wpdb $db;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();

		if ( ! defined( 'IMGSIG_VERSION' ) ) {
			define( 'IMGSIG_VERSION', '1.0.40' );
		}

		$this->options          = [ 'imgsig_schema_version' => '99.0.0' ];
		$this->db               = new \Imgsig_Lock_Wpdb();
		$GLOBALS['wpdb']        = $this->db;
		Functions\when( 'wp_cache_delete' )->justReturn( true );
		$this->transients       = [];
		$this->install_attempts = 0;

		Functions\when( 'get_option' )->alias(
			function ( $name, $default = false ) {
				return array_key_exists( $name, $this->options ) ? $this->options[ $name ] : $default;
			}
		);
		Functions\when( 'add_option' )->alias(
			function ( $name, $value ): bool {
				if ( array_key_exists( $name, $this->options ) ) {
					return false;
				}
				$this->options[ $name ] = $value;
				return true;
			}
		);
		Functions\when( 'update_option' )->alias(
			function ( $name, $value ): bool {
				$this->options[ $name ] = $value;
				return true;
			}
		);
		Functions\when( 'delete_option' )->alias(
			function ( $name ): bool {
				unset( $this->options[ $name ] );
				return true;
			}
		);
		Functions\when( 'get_transient' )->alias(
			function ( $key ) {
				return $this->transients[ $key ] ?? false;
			}
		);
		Functions\when( 'set_transient' )->alias(
			function ( $key, $value ): bool {
				$this->transients[ $key ] = $value;
				return true;
			}
		);
		// Installer::install() → CapabilitiesInstaller → wp_roles(): make
		// the install fail deterministically so we can observe the guard.
		Functions\when( 'get_role' )->alias(
			function () {
				++$this->install_attempts;
				throw new \RuntimeException( 'simulated install failure' );
			}
		);
	}

	protected function tearDown(): void {
		unset( $GLOBALS['wpdb'] );
		Monkey\tearDown();
		parent::tearDown();
	}

	public function test_current_version_does_nothing(): void {
		$this->options['imgsig_version'] = IMGSIG_VERSION;

		Plugin::instance()->maybe_upgrade();

		$this->assertSame( 0, $this->install_attempts );
	}

	public function test_missing_version_on_network_subsite_triggers_install_and_failure_backs_off(): void {
		// No `imgsig_version` at all (= '0.0.0'): previously skipped.
		Plugin::instance()->maybe_upgrade();

		$this->assertSame( 1, $this->install_attempts );
		$this->assertSame( 'simulated install failure', $this->options[ Upgrader::ERROR_OPTION ]['message'] );
		$this->assertFalse( WorkLock::is_held( Upgrader::LOCK ), 'Lock is released.' );

		// Backed off: no retry on the next request.
		Plugin::instance()->maybe_upgrade();
		$this->assertSame( 1, $this->install_attempts );

		// The button in the status screen doesn't wait.
		$this->assertFalse( Upgrader::run( true ) );
		$this->assertSame( 2, $this->install_attempts );

		// Ten minutes later it is tried again.
		$this->options[ Upgrader::ERROR_OPTION ]['at'] = time() - Upgrader::RETRY_SECONDS - 1;
		Plugin::instance()->maybe_upgrade();
		$this->assertSame( 3, $this->install_attempts );
	}

	public function test_the_error_is_forgotten_once_nothing_is_pending(): void {
		$this->options['imgsig_version'] = IMGSIG_VERSION;
		$this->options[ Upgrader::ERROR_OPTION ] = [
			'version' => '1.0.0',
			'message' => 'old',
			'at'      => time(),
		];

		$this->assertTrue( Upgrader::run( true ) );
		$this->assertNull( Upgrader::last_error() );
	}

	public function test_a_request_that_comes_during_an_upgrade_waits_for_it(): void {
		$this->options['imgsig_version'] = '1.0.0';
		WorkLock::acquire( Upgrader::LOCK, 600 );
		$reads                 = 0;
		$this->db->before_read = function () use ( &$reads ): void {
			if ( 3 === ++$reads ) { // The other one finishes.
				$this->options['imgsig_version'] = IMGSIG_VERSION;
				$this->db->table                 = [];
			}
		};

		$this->assertTrue( Upgrader::run() );
		$this->assertSame( 0, $this->install_attempts );
	}

	public function test_the_upgrade_another_request_just_finished_is_not_repeated(): void {
		$this->options['imgsig_version'] = '1.0.0';
		// This request read the old version before; the lock is free again.
		Functions\when( 'wp_cache_delete' )->alias(
			function (): bool {
				$this->options['imgsig_version'] = IMGSIG_VERSION;
				return true;
			}
		);

		$this->assertTrue( Upgrader::run() );
		$this->assertSame( 0, $this->install_attempts );
		$this->assertFalse( WorkLock::is_held( Upgrader::LOCK ) );
	}

	public function test_stale_lock_is_taken_over(): void {
		$this->options['imgsig_version']         = '1.0.0';
		$this->db->table['imgsig_lock_upgrade'] = ( time() - 1 ) . ':dead';

		Plugin::instance()->maybe_upgrade();

		$this->assertSame( 1, $this->install_attempts );
	}

	public function test_scheduled_tasks_upgrade_and_ordinary_visits_do_not(): void {
		$this->options['imgsig_version'] = '1.0.0';
		Functions\when( 'wp_doing_cron' )->justReturn( false );
		Plugin::instance()->maybe_upgrade_in_background();
		$this->assertSame( 0, $this->install_attempts );

		Functions\when( 'wp_doing_cron' )->justReturn( true );
		Plugin::instance()->maybe_upgrade_in_background();
		$this->assertSame( 1, $this->install_attempts );
	}
}
