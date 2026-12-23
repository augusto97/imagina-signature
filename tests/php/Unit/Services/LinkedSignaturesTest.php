<?php
/**
 * Signatures that follow a template: always on its current design, and
 * never at the cost of what their owner did (1.4.0).
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Services;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\RevisionRepository;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Services\HtmlSanitizer;
use ImaginaSignatures\Services\JsonSchemaValidator;
use ImaginaSignatures\Services\LinkedSignatures;
use ImaginaSignatures\Services\SchemaSanitizer;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Services\TemplateLink;
use PHPUnit\Framework\TestCase;

require_once __DIR__ . '/TemplateLinkTest.php';

/**
 * @covers \ImaginaSignatures\Services\LinkedSignatures
 * @covers \ImaginaSignatures\Services\SignatureService
 */
final class LinkedSignaturesTest extends TestCase {

	/** @var array<string, mixed> The stored signature row. */
	private array $row = [];

	/** @var array<string, mixed> The stored template row. */
	private array $template = [];

	/** @var array<string, mixed>|null Template content at revision 1, when kept. */
	private ?array $first_version = null;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		imgsig_tests_load_kses();
		$this->first_version = null;
		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'sanitize_text_field' )->alias( 'trim' );
		Functions\when( 'wp_json_encode' )->alias( 'json_encode' );
		Functions\when( 'wp_strip_all_tags' )->alias( 'strip_tags' );
		Functions\when( 'get_user_meta' )->justReturn( '' );
		Functions\when( 'user_can' )->justReturn( false );
		Functions\when( 'get_option' )->alias( static fn( $name, $default = false ) => $default );
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	private function linked_to( string $mode, int $template_revision = 1 ): void {
		$schema         = TemplateLinkTest::template( $mode );
		$this->template = [
			'id'           => 4,
			'revision'     => 1,
			'json_content' => (string) json_encode( $schema ),
		];
		$this->row      = [
			'id'                => 5,
			'user_id'           => 3,
			'template_id'       => 4,
			'link_mode'         => 'linked',
			'revision'          => 1,
			'template_revision' => $template_revision,
			'json_content'      => (string) json_encode( TemplateLink::refresh( $schema, [ 'variables' => [ 'tagline' => 'Mine' ] ] ) ),
		];
	}

	private function change_template( callable $change ): void {
		$schema                         = $change( json_decode( $this->template['json_content'], true ) );
		$this->template['json_content'] = (string) json_encode( $schema );
		++$this->template['revision'];
	}

	private function services(): array {
		$signatures = $this->createMock( SignatureRepository::class );
		$read       = function (): Signature {
			return Signature::from_row( $this->row );
		};
		$signatures->method( 'find' )->willReturnCallback( $read );
		$signatures->method( 'find_owned_by' )->willReturnCallback( $read );
		$signatures->method( 'update' )->willReturnCallback(
			function ( int $id, array $data, ?int $expected = null ): ?Signature {
				if ( null !== $expected && $expected !== $this->row['revision'] ) {
					return null;
				}
				$this->row = array_merge( $this->row, $data );
				if ( isset( $data['json_content'] ) ) {
					++$this->row['revision'];
				}
				return Signature::from_row( $this->row );
			}
		);
		$signatures->method( 'set_template_revision' )->willReturnCallback(
			function ( int $id, int $revision, bool $detach = false ): void {
				$this->row['template_revision'] = $revision;
				if ( $detach ) {
					$this->row['link_mode'] = 'detached';
				}
			}
		);
		$templates = $this->createMock( TemplateRepository::class );
		$templates->method( 'find' )->willReturnCallback(
			function (): Template {
				return Template::from_row( $this->template );
			}
		);
		$revisions = $this->createMock( RevisionRepository::class );
		$revisions->method( 'find_by_number' )->willReturnCallback(
			function (): ?array {
				return $this->first_version;
			}
		);

		$linked = new LinkedSignatures( $signatures, $templates, $revisions );
		return [ $linked, new SignatureService( $signatures, new JsonSchemaValidator(), new SchemaSanitizer( new HtmlSanitizer() ), $templates, $linked ) ];
	}

	private function blocks(): array {
		return TemplateLink::index_blocks( json_decode( $this->row['json_content'], true )['blocks'] );
	}

	public function test_an_outdated_design_is_rebuilt_when_read(): void {
		$this->linked_to( 'fields_only' );
		$this->change_template(
			static function ( array $t ): array {
				$t['blocks'][0]['src'] = 'https://cdn.acme.test/new-logo.png';
				return $t;
			}
		);
		[ $linked ] = $this->services();

		$current = $linked->ensure_current( Signature::from_row( $this->row ) );

		$this->assertSame( 2, $current->template_revision );
		$this->assertStringContainsString( 'new-logo.png', stripslashes( $current->json_content ) );
		$this->assertSame( 'Mine', json_decode( $current->json_content, true )['variables']['tagline'] );
		$revision = $current->revision;
		$this->assertSame( $revision, $linked->ensure_current( $current )->revision, 'Nothing to do the second time.' );
	}

	public function test_text_changes_in_an_editable_template_survive_its_updates(): void {
		$this->linked_to( 'free' );
		[ $linked, $service ] = $this->services();
		$design               = json_decode( $this->row['json_content'], true );
		$design['blocks'][1]['columns'][0]['children'][1]['content'] = '<p>My own bio</p>';

		$saved = $service->update( 5, 3, [ 'json_content' => $design ] );
		$this->assertTrue( $saved->is_linked() );

		$this->change_template(
			static function ( array $t ): array {
				$t['canvas']['width'] = 480;
				return $t;
			}
		);
		$linked->reset();
		$linked->ensure_current( Signature::from_row( $this->row ) );

		$this->assertSame( 480, json_decode( $this->row['json_content'], true )['canvas']['width'] );
		$this->assertSame( '<p>My own bio</p>', $this->blocks()['bio']['block']['content'] );
	}

	public function test_redesigning_an_editable_signature_makes_it_the_owners_copy(): void {
		$this->linked_to( 'free' );
		[ $linked, $service ]    = $this->services();
		$design                  = json_decode( $this->row['json_content'], true );
		$design['blocks'][]      = [ 'id' => 'photo', 'type' => 'image', 'src' => 'https://cdn.acme.test/me.jpg', 'alt' => 'Me' ];

		$saved = $service->update( 5, 3, [ 'json_content' => $design ] );
		$this->assertFalse( $saved->is_linked() );

		$this->change_template(
			static function ( array $t ): array {
				$t['blocks'] = [ $t['blocks'][0] ];
				return $t;
			}
		);
		$linked->reset();
		$linked->ensure_current( Signature::from_row( $this->row ) );
		$this->assertArrayHasKey( 'photo', $this->blocks(), 'The next template update leaves it alone.' );
	}

	public function test_what_the_editor_fills_in_by_itself_is_not_a_redesign(): void {
		$template = TemplateLinkTest::template( 'free' );
		$template['blocks'][] = [ 'id' => 'qr', 'type' => 'qr_code', 'data' => 'https://acme.test', 'size' => 96 ];
		$design                              = TemplateLink::refresh( $template, [] );
		$design['blocks'][3]['image_url']    = 'https://site.test/qr.png';
		$design['blocks'][3]['image_hash']   = 'abc';
		$this->assertFalse( LinkedSignatures::is_customised( $template, $design ) );

		$design['blocks'][3]['size'] = 200;
		$this->assertTrue( LinkedSignatures::is_customised( $template, $design ) );
	}

	public function test_column_widths_that_do_not_add_up_are_not_a_redesign(): void {
		$template = TemplateLinkTest::template( 'free' );
		$template['blocks'][1]['columns'][0]['width'] = 70;
		$template['blocks'][1]['columns'][1]          = [ 'id' => 'side', 'width' => 36, 'children' => [] ];

		$this->assertFalse( LinkedSignatures::is_customised( $template, $template ) );
	}

	/**
	 * @dataProvider modes
	 */
	public function test_saving_from_an_editor_opened_before_a_template_update( string $mode ): void {
		$this->linked_to( $mode );
		[ , $service ]                    = $this->services();
		$design                           = json_decode( $this->row['json_content'], true );
		$design['variables']['tagline']   = 'Changed in the open tab';
		$this->change_template(
			static function ( array $t ): array {
				$t['canvas']['width'] = 480;
				$t['blocks'][1]['columns'][0]['children'][1]['content'] = '<p>{{tagline}} — new company line</p>';
				return $t;
			}
		);

		$service->update( 5, 3, [ 'json_content' => $design ] );

		$stored = json_decode( $this->row['json_content'], true );
		$this->assertSame( 'linked', $this->row['link_mode'] );
		$this->assertSame( 480, $stored['canvas']['width'], 'The new design stays.' );
		$this->assertSame( 'Changed in the open tab', $stored['variables']['tagline'] );
		$this->assertSame( '<p>{{tagline}} — new company line</p>', $this->blocks()['bio']['block']['content'], "The template's old text isn't taken for the owner's." );
		$this->assertSame( 2, $this->row['template_revision'] );
	}

	/**
	 * @return array<string, array{0: string}>
	 */
	public function modes(): array {
		return [
			'free'          => [ 'free' ],
			'locked design' => [ 'locked_design' ],
			'fields only'   => [ 'fields_only' ],
		];
	}

	public function test_signatures_redesigned_before_the_upgrade_are_kept(): void {
		$this->linked_to( 'free', 0 );
		$design                  = json_decode( $this->row['json_content'], true );
		$design['blocks'][]      = [ 'id' => 'photo', 'type' => 'image', 'src' => 'https://cdn.acme.test/me.jpg', 'alt' => 'Me' ];
		$this->row['json_content'] = (string) json_encode( $design );
		[ $linked ]              = $this->services();

		$linked->ensure_current( Signature::from_row( $this->row ) );
		$this->assertSame( 'detached', $this->row['link_mode'] );
		$this->assertArrayHasKey( 'photo', $this->blocks() );
	}

	/**
	 * Texts changed before the upgrade weren't recorded as the owner's.
	 */
	public function test_texts_written_before_the_upgrade_survive_every_later_update(): void {
		$this->linked_to( 'free', 0 );
		$this->first_version = $this->template;
		$design = json_decode( $this->row['json_content'], true );
		unset( $design['overrides'] );
		$design['blocks'][1]['columns'][0]['children'][1]['content'] = '<p>Written by me</p>';
		$this->row['json_content'] = (string) json_encode( $design );

		foreach ( [ 480, 500 ] as $width ) {
			$this->change_template(
				static function ( array $t ) use ( $width ): array {
					$t['canvas']['width'] = $width;
					return $t;
				}
			);
			[ $linked ] = $this->services();
			$current    = $linked->ensure_current( Signature::from_row( $this->row ) );
			$this->assertTrue( $current->is_linked() );
			$this->assertSame( $width, json_decode( $current->json_content, true )['canvas']['width'] );
			$this->assertSame( '<p>Written by me</p>', $this->blocks()['bio']['block']['content'] );
		}
	}

	public function test_untouched_signatures_from_before_the_upgrade_follow_the_next_update(): void {
		$this->linked_to( 'free', 0 );
		$this->first_version = $this->template;
		$this->change_template(
			static function ( array $t ): array {
				$t['canvas']['width'] = 480;
				return $t;
			}
		);
		[ $linked ] = $this->services();

		$current = $linked->ensure_current( Signature::from_row( $this->row ) );
		$this->assertTrue( $current->is_linked() );
		$this->assertSame( 480, json_decode( $current->json_content, true )['canvas']['width'] );
	}

	public function test_company_designs_are_always_rebuilt(): void {
		$this->linked_to( 'locked_design', 0 );
		$design                  = json_decode( $this->row['json_content'], true );
		$design['blocks'][]      = [ 'id' => 'extra', 'type' => 'image', 'src' => 'https://cdn.acme.test/x.jpg', 'alt' => '' ];
		$this->row['json_content'] = (string) json_encode( $design );
		[ $linked ]              = $this->services();

		$linked->ensure_current( Signature::from_row( $this->row ) );
		$this->assertSame( 'linked', $this->row['link_mode'] );
		$this->assertArrayNotHasKey( 'extra', $this->blocks() );
	}
}
