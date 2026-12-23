<?php
declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Team;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Api\Controllers\TeamConsoleController;
use ImaginaSignatures\Deployment\DeployAddress;
use ImaginaSignatures\Team\TeamDirectory;
use PHPUnit\Framework\TestCase;

/**
 * Approving many addresses, one batch per request.
 *
 * @covers \ImaginaSignatures\Api\Controllers\TeamConsoleController::approve_address
 */
final class ApproveAddressTest extends TestCase {

	/** @var array<int, array<string, string>> Holds by user. */
	private array $holds = [];

	/** @var array<int, int[]> Users whose meta was loaded, per request. */
	private array $loaded = [];

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		$this->loaded = [];
		$this->holds  = [];
		foreach ( range( 1, 230 ) as $id ) {
			$this->holds[ $id ] = [
				'from' => '',
				'to'   => "p{$id}@acme.test",
			];
		}
		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'rest_ensure_response' )->alias( static fn( $data ) => new \WP_REST_Response( $data ) );
		Functions\when( 'is_wp_error' )->alias( static fn( $thing ): bool => $thing instanceof \WP_Error );
		Functions\when( 'update_meta_cache' )->alias(
			function ( string $type, array $ids ) {
				$this->loaded[] = $ids;
				return [];
			}
		);
		Functions\when( 'get_user_meta' )->alias( fn( int $id ) => $this->holds[ $id ] ?? '' );
		Functions\when( 'delete_user_meta' )->alias(
			function ( int $id, string $key ): bool {
				$this->assertSame( DeployAddress::META_KEY, $key );
				unset( $this->holds[ $id ] );
				return true;
			}
		);
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * @param array<string, mixed> $params Body.
	 * @return array<string, mixed>|\WP_Error
	 */
	private function approve( array $params ) {
		$controller = new TeamConsoleController( $this->createMock( TeamDirectory::class ) );
		$response   = $controller->approve_address( new \WP_REST_Request( $params ) );
		return $response instanceof \WP_Error ? $response : $response->get_data();
	}

	public function test_everyone_is_approved_in_batches_that_can_be_repeated(): void {
		$ids  = range( 1, 230 );
		$page = $this->approve( [ 'user_ids' => $ids ] );
		$this->assertSame(
			[
				'approved'    => 100,
				'processed'   => 100,
				'total'       => 230,
				'next_offset' => 100,
			],
			$page
		);
		// The answer was lost: the same batch again changes nothing.
		$again = $this->approve( [ 'user_ids' => $ids ] );
		$this->assertSame( 0, $again['approved'] );
		$this->assertSame( 100, $again['next_offset'] );
		$this->assertCount( 130, $this->holds );

		$this->assertSame( 200, $this->approve( [ 'user_ids' => $ids, 'offset' => 100 ] )['next_offset'] );
		$this->assertNull( $this->approve( [ 'user_ids' => $ids, 'offset' => 200 ] )['next_offset'] );
		$this->assertSame( [], $this->holds );
		$this->assertCount( 100, $this->loaded[0], 'The meta of a batch is loaded at once.' );
	}

	public function test_it_needs_somebody(): void {
		$this->assertInstanceOf( \WP_Error::class, $this->approve( [ 'user_ids' => [ 0 ] ] ) );
	}
}
