<?php
declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Team;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Team\TeamSelection;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Team\TeamSelection
 */
final class TeamSelectionTest extends TestCase {

	/** @var array<string, array{0: mixed, 1: int}> */
	private array $transients = [];

	/** @var int */
	private int $user = 1;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		$this->transients = [];
		$this->user       = 1;
		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'wp_generate_password' )->alias( static fn( int $length ): string => substr( bin2hex( random_bytes( 32 ) ), 0, $length ) );
		Functions\when( 'set_transient' )->alias(
			function ( string $key, $value, int $ttl ): bool {
				$this->transients[ $key ] = [ $value, $ttl ];
				return true;
			}
		);
		Functions\when( 'get_transient' )->alias( fn( string $key ) => $this->transients[ $key ][0] ?? false );
		Functions\when( 'get_current_user_id' )->alias( fn(): int => $this->user );
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	public function test_the_list_comes_back_in_order_without_repeats(): void {
		$reference = TeamSelection::create( [ 9, 3, 0, 3, 12 ], 1 );

		$this->assertSame( [ 9, 3, 12 ], TeamSelection::get( $reference, 1 ) );
		$key = (string) array_key_first( $this->transients );
		$this->assertStringStartsWith( 'imgsig_', $key, 'The uninstaller removes it.' );
		$this->assertStringNotContainsString( $reference, $key );
		$this->assertSame( TeamSelection::LIFETIME, $this->transients[ $key ][1] );
	}

	public function test_only_its_owner_can_use_it(): void {
		$reference = TeamSelection::create( [ 9 ], 1 );

		$this->assertNull( TeamSelection::get( $reference, 2 ) );
		$this->assertNull( TeamSelection::get( $reference, 0 ) );
		$this->assertNull( TeamSelection::get( str_repeat( 'x', 32 ), 1 ) );
		$this->assertNull( TeamSelection::get( '../../x', 1 ) );
	}

	public function test_a_request_gives_ids_nothing_or_a_clear_error(): void {
		$reference = TeamSelection::create( [ 4, 5 ], 1 );

		$this->assertSame( [ 4, 5 ], TeamSelection::from_request( new \WP_REST_Request( [ 'selection' => $reference ] ) ) );
		$this->assertNull( TeamSelection::from_request( new \WP_REST_Request( [ 'user_ids' => [ 1 ] ] ) ) );

		$this->transients = [];
		$expired          = TeamSelection::from_request( new \WP_REST_Request( [ 'selection' => $reference ] ) );
		$this->assertInstanceOf( \WP_Error::class, $expired );
		$this->assertSame( 'imgsig_selection_expired', $expired->get_error_code() );
	}
}
