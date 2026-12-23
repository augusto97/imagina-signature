<?php
/**
 * `POST /admin/readiness`.
 *
 * @package ImaginaSignatures\Tests\Unit\Api
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Api;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Api\Controllers\ReadinessController;
use ImaginaSignatures\Deployment\Gmail\GmailUserDirectory;
use ImaginaSignatures\Deployment\ReadinessReport;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Api\Controllers\ReadinessController
 */
final class ReadinessControllerTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( 'rest_ensure_response' )->alias(
			static function ( $data ) {
				return new \WP_REST_Response( $data );
			}
		);
		Functions\when( 'rest_sanitize_boolean' )->alias( 'boolval' );
		Functions\when( 'absint' )->alias(
			static function ( $value ): int {
				return abs( (int) $value );
			}
		);
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * @param array<string, mixed> $params Request.
	 *
	 * @return array<string, mixed>
	 */
	private function review( array $params ): array {
		// Every third person has an error, every fifth a warning.
		$report = $this->createMock( ReadinessReport::class );
		$report->method( 'for_users' )->willReturnCallback(
			static function ( array $ids ): array {
				$out = [];
				foreach ( $ids as $id ) {
					$level      = 0 === $id % 3 ? 'error' : ( 0 === $id % 5 ? 'warning' : '' );
					$out[ $id ] = [
						'user'         => (object) [
							'display_name' => 'P' . $id,
							'user_email'   => $id . '@acme.co',
						],
						'signature_id' => $id * 10,
						'issues'       => '' === $level ? [] : [ [ 'code' => 'x', 'level' => $level, 'message' => 'm', 'fix' => 'profile' ] ],
					];
				}
				return $out;
			}
		);
		$owners = $this->createMock( GmailUserDirectory::class );
		$owners->method( 'count_owners' )->willReturn( 250 );
		$owners->method( 'owner_ids_page' )->willReturnCallback(
			static function ( int $offset, int $limit ): array {
				return range( $offset + 1, min( 250, $offset + $limit ) );
			}
		);
		return ( new ReadinessController( $report, $owners ) )->review( new \WP_REST_Request( $params + [ 'channel' => 'gmail', 'offset' => 0 ] ) )->get_data();
	}

	public function test_everyone_is_reviewed_in_pages(): void {
		$seen   = 0;
		$offset = 0;
		do {
			$page  = $this->review( [ 'all' => true, 'offset' => $offset ] );
			$seen += $page['ready'] + $page['warnings'] + $page['errors'];
			$this->assertCount( $page['warnings'] + $page['errors'], $page['people'] );
			$offset = $page['next_offset'];
		} while ( null !== $offset );

		$this->assertSame( 250, $seen );
		$this->assertSame( 250, $page['total'] );
	}

	public function test_only_people_with_something_to_fix_are_listed(): void {
		$page = $this->review( [ 'user_ids' => [ 1, '3', 3, 5, 0 ] ] );

		$this->assertSame( [ 1, 1, 1, 3 ], [ $page['ready'], $page['warnings'], $page['errors'], $page['total'] ] );
		$this->assertSame( [ 3, 5 ], array_column( $page['people'], 'user_id' ) );
		$this->assertSame( 30, $page['people'][0]['signature_id'] );
		$this->assertNull( $page['next_offset'] );
	}
}
