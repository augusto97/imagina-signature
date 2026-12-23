<?php
/**
 * Unit tests for the primary signature and when its HTML is outdated.
 *
 * @package ImaginaSignatures\Tests\Unit\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Services;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Exceptions\OwnershipException;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Services\HtmlSanitizer;
use ImaginaSignatures\Services\JsonSchemaValidator;
use ImaginaSignatures\Services\SchemaSanitizer;
use ImaginaSignatures\Services\SignatureService;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Services\SignatureService
 * @covers \ImaginaSignatures\Models\Signature
 */
final class PrimarySignatureTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		imgsig_tests_load_kses();
		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'sanitize_text_field' )->alias( 'trim' );
		Functions\when( 'wp_json_encode' )->alias( 'json_encode' );
		Functions\when( 'wp_strip_all_tags' )->alias( 'strip_tags' );
		Functions\when( 'get_user_meta' )->justReturn( '' );
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	private function service( SignatureRepository $repo ): SignatureService {
		return new SignatureService( $repo, new JsonSchemaValidator(), new SchemaSanitizer( new HtmlSanitizer() ) );
	}

	public function test_primary_prefers_the_marked_signature(): void {
		Functions\when( 'get_user_meta' )->justReturn( '9' );
		$repo = $this->createMock( SignatureRepository::class );
		$repo->method( 'find_owned_by' )->with( 9, 3 )->willReturn( Signature::from_row( [ 'id' => 9, 'user_id' => 3 ] ) );
		$repo->expects( $this->never() )->method( 'find_by_user' );

		$this->assertSame( 9, $this->service( $repo )->primary_id_for_user( 3 ) );
	}

	public function test_an_archived_signature_is_never_primary(): void {
		Functions\when( 'get_user_meta' )->justReturn( '9' );
		$repo = $this->createMock( SignatureRepository::class );
		$repo->method( 'find_owned_by' )->willReturn( Signature::from_row( [ 'id' => 9, 'user_id' => 3, 'status' => 'archived' ] ) );
		$repo->method( 'find_by_user' )->willReturn( [] );

		$this->assertSame( 0, $this->service( $repo )->primary_id_for_user( 3 ) );
	}

	public function test_primary_falls_back_to_latest_ready_then_latest_draft(): void {
		Functions\when( 'get_user_meta' )->justReturn( '' );
		$repo = $this->createMock( SignatureRepository::class );
		$repo->method( 'find_by_user' )->willReturnCallback(
			static function ( int $user_id, array $args ): array {
				// Only drafts: usable as "the" signature, never deployed.
				return 'draft' === $args['status'] ? [ Signature::from_row( [ 'id' => 4, 'user_id' => $user_id ] ) ] : [];
			}
		);

		$this->assertSame( 4, $this->service( $repo )->primary_id_for_user( 3 ) );
	}

	public function test_set_primary_requires_ownership(): void {
		$repo = $this->createMock( SignatureRepository::class );
		$repo->method( 'find_owned_by' )->willReturn( null );

		$this->expectException( OwnershipException::class );
		$this->service( $repo )->set_primary( 3, 99 );
	}

	public function test_html_is_stale_until_compiled_after_the_last_edit(): void {
		$fresh = Signature::from_row(
			[
				'id'          => 1,
				'html_cache'  => '<table></table>',
				'compiled_at' => '2026-11-05 10:00:00',
				'updated_at'  => '2026-11-05 10:00:00',
			]
		);
		$stale = Signature::from_row(
			[
				'id'          => 2,
				'html_cache'  => '<table></table>',
				'compiled_at' => '2026-11-05 09:00:00',
				'updated_at'  => '2026-11-05 10:00:00',
			]
		);
		$summary = Signature::from_row(
			[
				'id'          => 3,
				'has_html'    => '1',
				'compiled_at' => '2026-11-05 10:00:00',
				'updated_at'  => '2026-11-05 10:00:00',
			]
		);

		$this->assertFalse( $fresh->is_html_stale() );
		$this->assertTrue( $stale->is_html_stale() );
		$this->assertFalse( $summary->is_html_stale() );
		$this->assertTrue( Signature::from_row( [ 'id' => 4 ] )->is_html_stale() );
	}
}
