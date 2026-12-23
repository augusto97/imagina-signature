<?php
/**
 * Queued work when WP-Cron doesn't run.
 *
 * @package ImaginaSignatures\Tests\Unit\Core
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Core;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Core\BackgroundWork;
use ImaginaSignatures\Core\Cron;
use ImaginaSignatures\Deployment\Gmail\GmailScheduler;
use ImaginaSignatures\Deployment\Install\InvitationQueue;
use ImaginaSignatures\Services\HtmlRefresher;
use ImaginaSignatures\Services\TemplatePropagator;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Core\BackgroundWork
 * @covers \ImaginaSignatures\Core\Cron
 */
final class BackgroundWorkTest extends TestCase {

	/** @var array<string, mixed> */
	private array $options = [];

	/** @var array<int, array<string, array<string, array<string, mixed>>>> WordPress' cron array. */
	private array $cron = [];

	/** @var array<int, array{0: string, 1: int}> Hooks fired, and as whom. */
	private array $fired = [];

	/** @var string Hook that fails. */
	private string $failing = '';

	private int $user = 1;

	private bool $locked = false;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( 'get_option' )->alias(
			function ( $name, $default = false ) {
				return $this->options[ $name ] ?? $default;
			}
		);
		Functions\when( 'update_option' )->alias(
			function ( $name, $value ): bool {
				$this->options[ $name ] = $value;
				return true;
			}
		);
		Functions\when( '_get_cron_array' )->alias(
			function (): array {
				ksort( $this->cron );
				return $this->cron;
			}
		);
		Functions\when( 'wp_next_scheduled' )->alias(
			function ( $hook ) {
				ksort( $this->cron );
				foreach ( $this->cron as $at => $hooks ) {
					if ( isset( $hooks[ $hook ] ) ) {
						return $at;
					}
				}
				return false;
			}
		);
		$remove = function ( $at, $hook, $args = [] ): bool {
			$key = md5( serialize( $args ) );
			if ( ! isset( $this->cron[ $at ][ $hook ][ $key ] ) ) {
				return false;
			}
			unset( $this->cron[ $at ][ $hook ][ $key ] );
			return true;
		};
		Functions\when( 'wp_unschedule_event' )->alias( $remove );
		Functions\when( 'wp_reschedule_event' )->justReturn( true );
		Functions\when( 'get_current_user_id' )->alias(
			function (): int {
				return $this->user;
			}
		);
		Functions\when( 'wp_set_current_user' )->alias(
			function ( $id ): void {
				$this->user = (int) $id;
			}
		);
		Functions\when( 'do_action_ref_array' )->alias(
			function ( $hook ): void {
				$this->fired[] = [ $hook, $this->user ];
				if ( $hook === $this->failing ) {
					throw new \RuntimeException( 'database is gone' );
				}
			}
		);

		$lock = new class( $this->locked ) extends \Imgsig_Fake_Wpdb {
			/** @var string */
			public $options = 'wp_options';
			/** @var bool */
			private $held;

			public function __construct( bool &$held ) {
				$this->held = &$held;
			}

			public function query( $query ) {
				if ( 0 === strpos( $query, 'INSERT' ) ) {
					$free       = ! $this->held;
					$this->held = true;
					return $free ? 1 : 0;
				}
				if ( 0 === strpos( $query, 'DELETE' ) ) {
					$this->held = false;
				}
				return 0;
			}

			public function get_var( $query = null ) {
				return $this->held ? ( time() + 60 ) . ':x' : '';
			}

			public function esc_like( $text ) {
				return $text;
			}
		};

		$GLOBALS['wpdb'] = $lock;
	}

	protected function tearDown(): void {
		unset( $GLOBALS['wpdb'] );
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * @param array<int, mixed> $args Event arguments.
	 */
	private function schedule( string $hook, int $ago, array $args = [], string $recurrence = '' ): void {
		$event = [ 'args' => $args, 'schedule' => '' !== $recurrence ? $recurrence : false ];
		if ( '' !== $recurrence ) {
			$event['interval'] = 3600;
		}
		$this->cron[ time() - $ago ][ $hook ][ md5( serialize( $args ) ) ] = $event;
	}

	private function work( int $invitations = 0 ): BackgroundWork {
		$queue = $this->createMock( InvitationQueue::class );
		$queue->method( 'progress' )->willReturn(
			0 === $invitations ? null : [
				'running'    => true,
				'pending'    => $invitations,
				'created_at' => '2026-12-01 10:00:00',
			]
		);
		$gmail = $this->createMock( GmailScheduler::class );
		$gmail->method( 'sync_state' )->willReturn( [ 'running' => false, 'started_at' => '' ] );
		$templates = $this->createMock( TemplatePropagator::class );
		$templates->method( 'unfinished' )->willReturn( [] );
		return new BackgroundWork( $queue, $gmail, $templates, $this->createMock( HtmlRefresher::class ) );
	}

	public function test_cron_counts_as_running_while_its_heartbeat_is_on_time(): void {
		$this->options[ Cron::HEARTBEAT_OPTION ] = [ 'last_run' => time() - 3000 ];
		$this->schedule( Cron::HEARTBEAT_HOOK, -600, [], 'hourly' );

		$this->assertSame( Cron::STATE_OK, Cron::health()['state'] );
	}

	public function test_a_heartbeat_hours_late_is_confirmed_before_saying_cron_stopped(): void {
		$this->schedule( Cron::HEARTBEAT_HOOK, 4 * 3600, [], 'hourly' );

		// A quiet site: this very visit may be the one that starts WP-Cron.
		$this->assertSame( Cron::STATE_CHECKING, Cron::health()['state'] );
		$this->options[ Cron::HEARTBEAT_OPTION ]['noticed'] = time() - 300;
		$health = Cron::health();
		$this->assertSame( Cron::STATE_STOPPED, $health['state'] );
		$this->assertEqualsWithDelta( time() - 4 * 3600, $health['late_since'], 2 );
	}

	public function test_nothing_is_overdue_while_cron_has_time_to_do_it(): void {
		$this->schedule( InvitationQueue::BATCH_HOOK, 30, [ 'job' ] );
		$overview = $this->work( 40 )->overview();

		$this->assertFalse( $overview['overdue'] );
		$this->assertSame( 40, $overview['items'][0]['pending'] );
		$this->assertSame( [ 'busy' => false, 'ran' => [] ], $this->work( 40 )->run() );
		$this->assertSame( [], $this->fired );
	}

	public function test_late_work_runs_as_nobody_and_each_event_once(): void {
		$this->schedule( InvitationQueue::BATCH_HOOK, 600, [ 'job' ] );
		$this->schedule( GmailScheduler::PUSH_HOOK, 700, [ 7 ] );
		$this->schedule( 'other_plugin_hook', 900 );
		$work = $this->work( 40 );

		$this->assertTrue( $work->overview()['overdue'] );
		$result = $work->run();

		$this->assertSame( [ BackgroundWork::KIND_GMAIL_PUSH, BackgroundWork::KIND_INVITATIONS ], $result['ran'] );
		$this->assertSame( [ [ GmailScheduler::PUSH_HOOK, 0 ], [ InvitationQueue::BATCH_HOOK, 0 ] ], $this->fired );
		$this->assertSame( 1, $this->user, 'the administrator is back afterwards' );
		$this->assertSame( [], $work->run()['ran'] );
	}

	public function test_a_second_tab_does_nothing_while_the_first_works(): void {
		$this->schedule( InvitationQueue::BATCH_HOOK, 600, [ 'job' ] );
		$this->locked = true;

		$this->assertSame( [ 'busy' => true, 'ran' => [] ], $this->work( 40 )->run() );
		$this->assertSame( [], $this->fired );
	}

	public function test_a_failure_is_remembered_and_does_not_stop_the_rest(): void {
		$this->failing = GmailScheduler::PUSH_HOOK;
		$this->schedule( GmailScheduler::PUSH_HOOK, 700, [ 7 ] );
		$this->schedule( InvitationQueue::BATCH_HOOK, 600, [ 'job' ] );

		$log = (string) ini_set( 'error_log', '/dev/null' );
		$this->work( 40 )->run();
		ini_set( 'error_log', $log );

		$this->assertCount( 2, $this->fired );
		$this->assertSame( 'database is gone', BackgroundWork::failures()[ BackgroundWork::KIND_GMAIL_PUSH ]['message'] );
		$this->assertFalse( $this->locked );

		BackgroundWork::guard( BackgroundWork::KIND_GMAIL_PUSH, static function (): void {} );
		$this->assertSame( [], BackgroundWork::failures() );
	}
}
