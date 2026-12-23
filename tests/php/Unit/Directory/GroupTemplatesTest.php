<?php
/**
 * Unit tests for giving a group's template to its members.
 *
 * @package ImaginaSignatures\Tests\Unit\Directory
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Directory;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Api\Controllers\GroupsController;
use ImaginaSignatures\Directory\Groups;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Services\GroupTemplates;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Services\TemplateAssignmentService;
use PHPUnit\Framework\TestCase;

require_once __DIR__ . '/DirectoryStubs.php';
require_once __DIR__ . '/../../fixtures/lock-wpdb.php';

/**
 * @covers \ImaginaSignatures\Services\GroupTemplates
 * @covers \ImaginaSignatures\Api\Controllers\GroupsController
 */
final class GroupTemplatesTest extends TestCase {

	use DirectoryStubs;

	private const SALES   = 11;
	private const SUPPORT = 12;
	private const CEO     = 13;

	/** @var array<int, array{0: int, 1: string, 2: array<int, mixed>}> */
	private array $events = [];

	/** @var array<int, bool> Person => whether it becomes their main signature. */
	private array $given = [];

	/** @var array<int, Signature> Main signature per person. */
	private array $main = [];

	/** @var array<int, Signature> Signature from the template per person. */
	private array $existing = [];

	private GroupTemplates $service;

	private int $sales;

	private int $support;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		$this->stub_directory();
		$GLOBALS['wpdb'] = new \Imgsig_Lock_Wpdb();

		Functions\when( 'wp_schedule_single_event' )->alias(
			function ( $at, $hook, $args = [] ): bool {
				$this->events[] = [ $at, $hook, $args ];
				return true;
			}
		);
		Functions\when( 'wp_unschedule_event' )->alias(
			function ( $at, $hook, $args = [] ): bool {
				$this->events = array_values( array_filter( $this->events, static fn ( $event ) => [ $at, $hook, $args ] !== $event ) );
				return true;
			}
		);

		$assignment = $this->createMock( TemplateAssignmentService::class );
		$assignment->method( 'assign' )->willReturnCallback(
			function ( Template $template, array $args ): array {
				$this->assertSame( 'linked', $args['mode'] );
				$this->given[ $args['user_ids'][0] ] = $args['make_primary'];
				return [];
			}
		);
		$templates = $this->createMock( TemplateRepository::class );
		$templates->method( 'find' )->willReturnCallback( 
			static function ( int $id ): ?Template {
				$template     = new Template();
				$template->id = $id;
				return 99 === $id ? null : $template;
			}
		);
		$signatures = $this->createMock( SignatureRepository::class );
		$signatures->method( 'find_latest_by_user_and_template' )->willReturnCallback( fn ( int $user_id ) => $this->existing[ $user_id ] ?? null );
		$service = $this->createMock( SignatureService::class );
		$service->method( 'primary_for_user' )->willReturnCallback( fn ( int $user_id ) => $this->main[ $user_id ] ?? null );

		$this->service = new GroupTemplates( $assignment, $templates, $signatures, $service );
		$this->sales   = $this->add_term( 'Sales', [ Groups::META_TEMPLATE => self::SALES ] );
		$this->support = $this->add_term( 'Support', [ Groups::META_TEMPLATE => self::SUPPORT ] );
	}

	protected function tearDown(): void {
		unset( $GLOBALS['wpdb'] );
		Monkey\tearDown();
		parent::tearDown();
	}

	private static function signature( int $template_id, string $mode = 'linked', string $status = 'ready' ): Signature {
		$signature              = new Signature();
		$signature->id          = 5;
		$signature->template_id = $template_id > 0 ? $template_id : null;
		$signature->link_mode   = $mode;
		$signature->status      = $status;
		return $signature;
	}

	/** Runs everything scheduled for now. */
	private function run_events(): void {
		$due          = array_filter( $this->events, static fn ( $event ) => $event[0] <= time() );
		$this->events = array_values( array_diff_key( $this->events, $due ) );
		foreach ( $due as $event ) {
			$this->service->handle_event( ...$event[2] );
		}
	}

	public function test_people_added_during_a_request_are_scheduled_together(): void {
		foreach ( range( 1, 30 ) as $user_id ) {
			$this->relationships[ $user_id ] = [ $this->sales ];
			$this->service->on_members_changed( $this->sales, [ $user_id ] );
		}
		$this->service->on_members_changed( $this->support, [] );
		$this->assertSame( [], $this->events );

		$this->service->schedule_joined();
		$this->assertCount( 2, $this->events );

		$this->run_events();
		$this->assertCount( 30, $this->given );
		$this->assertSame( [], array_values( $this->events ), 'Nothing is left to retry.' );
	}

	public function test_a_group_without_a_usable_template_gives_nothing(): void {
		$this->assertSame( 0, $this->service->give( $this->add_term( 'New' ), [ 1 ] ) );
		$this->assertSame( 0, $this->service->give( $this->add_term( 'Old', [ Groups::META_TEMPLATE => 99 ] ), [ 1 ] ) );
		$this->assertSame( [], $this->events );
	}

	public function test_nobody_loses_the_signature_they_made(): void {
		$people = [
			1 => [ null, true ],                                              // Nothing yet.
			2 => [ self::signature( 0, 'detached' ), false ],                 // Their own.
			3 => [ self::signature( 0, 'detached', 'draft' ), true ],         // Never finished.
			4 => [ self::signature( self::CEO ), false ],                     // Given by hand.
			5 => [ self::signature( self::SUPPORT ), true ],                  // From a group they left.
			6 => [ self::signature( self::SUPPORT ), false ],                 // From a group they are still in.
			7 => [ self::signature( 21 ), true ],                             // The group's previous template.
			8 => [ self::signature( self::SUPPORT, 'detached' ), false ],     // From a template, redesigned.
		];
		foreach ( $people as $user_id => [ $main ] ) {
			$this->relationships[ $user_id ] = [ $this->sales ];
			if ( null !== $main ) {
				$this->main[ $user_id ] = $main;
			}
		}
		$this->relationships[6][] = $this->support;

		$this->service->handle_event( $this->sales, 21, array_keys( $people ) );

		$this->assertSame( array_map( static fn ( $case ) => $case[1], $people ), $this->given );
	}

	public function test_a_signature_redesigned_from_the_template_is_left_alone(): void {
		$this->relationships = [ 1 => [ $this->sales ], 2 => [ $this->sales ] ];
		$this->existing      = [ 1 => self::signature( self::SALES, 'detached' ), 2 => self::signature( self::SALES ) ];

		$this->service->handle_event( $this->sales, 0, [ 1, 2 ] );

		$this->assertSame( [ 2 ], array_keys( $this->given ) );
	}

	public function test_whoever_left_or_lost_access_gets_nothing(): void {
		$this->relationships = [ 1 => [ $this->support ], 2 => [ $this->sales ], 3 => [ $this->sales ] ];
		Functions\when( 'user_can' )->alias( static fn ( $user ): bool => 3 !== $user );

		$this->service->handle_event( $this->sales, 0, [ 1, 2, 3 ] );

		$this->assertSame( [ 2 ], array_keys( $this->given ) );
	}

	public function test_a_batch_that_cannot_run_comes_back_later(): void {
		$this->relationships = [ 1 => [ $this->sales ] ];
		$GLOBALS['wpdb']->table['imgsig_lock_group_templates'] = ( time() + 60 ) . ':someone';

		$this->service->handle_event( $this->sales, 0, [ 1 ] );

		$this->assertSame( [], $this->given );
		$this->assertCount( 1, $this->events );
		$this->assertGreaterThan( time() + 60, $this->events[0][0] );
	}

	public function test_people_waiting_are_counted_once(): void {
		$at = time();
		Functions\when( '_get_cron_array' )->justReturn(
			[
				$at      => [ GroupTemplates::CRON_HOOK => [ 'a' => [ 'args' => [ 7, 0, [ 1, 2 ] ] ] ] ],
				$at + 60 => [
					GroupTemplates::CRON_HOOK => [ 'b' => [ 'args' => [ 7, 11, [ 1, 2, 3 ] ] ] ],
					'other'                   => [ 'c' => [ 'args' => [ 7, 11, [ 9 ] ] ] ],
				],
			]
		);

		$this->assertSame( [ 'pending' => 3, 'since' => $at ], GroupTemplates::waiting() );
	}

	public function test_choosing_a_template_gives_it_to_the_members_unless_told_otherwise(): void {
		$this->relationships = [ 1 => [ $this->sales ], 2 => [ $this->sales ] ];
		$controller          = new GroupsController( $this->service );
		$save                = function ( array $data ) use ( $controller ): int {
			return $controller->update( new \WP_REST_Request( $data + [ 'id' => $this->sales ] ) )->get_data()['people'];
		};

		$this->assertSame( 0, $save( [ 'name' => 'Sales team', 'template_id' => self::SALES ] ), 'The same one.' );
		$this->assertSame( 0, $save( [ 'template_id' => self::CEO, 'give_template' => false ] ) );
		$this->assertSame( [], $this->events );

		$this->assertSame( 2, $save( [ 'template_id' => self::SUPPORT ] ) );
		$this->assertSame( [ $this->sales, self::CEO, [ 1, 2 ] ], $this->events[0][2] );
		$this->assertSame( 2, $save( [ 'give_template' => true ] ) );
	}
}
