<?php
/**
 * Conflicts, version history and trash, through the real services and
 * repositories on a SQLite database.
 *
 * @package ImaginaSignatures\Tests\Unit\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Services;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Functions;
use ImaginaSignatures\Exceptions\ConflictException;
use ImaginaSignatures\Exceptions\OwnershipException;
use ImaginaSignatures\Exceptions\ValidationException;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\RevisionRepository;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Services\HtmlSanitizer;
use ImaginaSignatures\Services\JsonSchemaValidator;
use ImaginaSignatures\Services\SchemaSanitizer;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Services\TemplateLink;
use ImaginaSignatures\Services\TemplatePropagator;
use ImaginaSignatures\Services\TemplateService;
use ImaginaSignatures\Services\VersionHistory;
use PHPUnit\Framework\TestCase;

require_once dirname( __DIR__, 2 ) . '/sqlite-wpdb.php';
require_once __DIR__ . '/TemplateLinkTest.php';

/**
 * @covers \ImaginaSignatures\Services\SignatureService
 * @covers \ImaginaSignatures\Services\TemplateService
 * @covers \ImaginaSignatures\Services\VersionHistory
 * @covers \ImaginaSignatures\Repositories\SignatureRepository
 * @covers \ImaginaSignatures\Repositories\TemplateRepository
 */
final class NobodyLosesWorkTest extends TestCase {

	private const OWNER   = 3;
	private const MANAGER = 9;

	private \Imgsig_Sqlite_Wpdb $wpdb;

	private SignatureRepository $signatures;

	private TemplateRepository $templates;

	private VersionHistory $history;

	private SignatureService $service;

	private TemplateService $template_service;

	/** @var int */
	private int $me = self::OWNER;

	/** @var array<string, mixed> */
	private array $options = [];

	/** @var array<int, mixed> */
	private array $primary = [];

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		imgsig_tests_load_kses();
		$this->me      = self::OWNER;
		$this->options = [];
		$this->primary = [];
		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'sanitize_text_field' )->alias( 'trim' );
		Functions\when( 'sanitize_title' )->alias( 'strtolower' );
		Functions\when( 'wp_json_encode' )->alias( 'json_encode' );
		Functions\when( 'wp_strip_all_tags' )->alias( 'strip_tags' );
		Functions\when( 'determine_locale' )->justReturn( 'en_US' );
		Functions\when( 'get_locale' )->justReturn( 'en_US' );
		Functions\when( 'get_current_user_id' )->alias( fn(): int => $this->me );
		Functions\when( 'get_userdata' )->alias( static fn( $id ) => (object) [ 'ID' => $id, 'display_name' => 'User ' . $id ] );
		Functions\when( 'user_can' )->alias( static fn( $id ): bool => self::MANAGER === (int) $id );
		Functions\when( 'get_user_meta' )->alias( fn( $id ) => $this->primary[ $id ] ?? '' );
		Functions\when( 'get_option' )->alias( fn( $name, $default = false ) => $this->options[ $name ] ?? $default );
		Functions\when( 'update_option' )->alias(
			function ( $name, $value ): bool {
				$this->options[ $name ] = $value;
				return true;
			}
		);
		Functions\when( 'wp_clear_scheduled_hook' )->justReturn( 0 );

		$this->wpdb       = new \Imgsig_Sqlite_Wpdb();
		$this->signatures = new SignatureRepository( $this->wpdb );
		$this->templates  = new TemplateRepository( $this->wpdb );
		$this->history    = new VersionHistory( new RevisionRepository( $this->wpdb ) );
		$sanitizer        = new SchemaSanitizer( new HtmlSanitizer() );

		$this->service          = new SignatureService( $this->signatures, new JsonSchemaValidator(), $sanitizer, $this->templates, null, $this->history );
		$this->template_service = new TemplateService( $this->templates, new JsonSchemaValidator(), $sanitizer, $this->history );
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * @return array<string, mixed>
	 */
	private static function design( string $text, string $edited_at = '2026-01-01T00:00:00Z' ): array {
		return [
			'schema_version' => '1.1',
			'meta'           => [ 'created_at' => '2026-01-01T00:00:00Z', 'updated_at' => $edited_at, 'editor_version' => '1.4.0' ],
			'canvas'         => [ 'width' => 600, 'background_color' => '#ffffff', 'font_family' => 'Arial', 'font_size' => 14, 'text_color' => '#111111', 'link_color' => '#1d4ed8' ],
			'variables'      => [],
			'blocks'         => [
				[ 'id' => 'a', 'type' => 'text', 'content' => "<p>{$text}</p>", 'style' => [] ],
			],
		];
	}

	private function create( string $text = 'one' ): Signature {
		return $this->service->create( self::OWNER, [ 'name' => 'Work', 'json_content' => self::design( $text ) ] );
	}

	private function text_of( Signature $signature ): string {
		return strip_tags( (string) json_decode( $signature->json_content, true )['blocks'][0]['content'] );
	}

	private function template( string $mode = TemplateLink::MODE_LOCKED_DESIGN, string $slug = 'corp' ): Template {
		return $this->template_service->create( [ 'slug' => $slug, 'name' => 'Corp', 'json_content' => TemplateLinkTest::template( $mode ) ] );
	}

	private function linked( Template $template, array $own = [] ): Signature {
		return $this->service->create(
			self::OWNER,
			[
				'name'         => 'Company',
				'template_id'  => $template->id,
				'link_mode'    => 'linked',
				'json_content' => TemplateLink::refresh( json_decode( $template->json_content, true ), $own ),
			],
			true
		);
	}

	// --- Conflicts -------------------------------------------------------

	public function test_a_save_based_on_the_current_version_goes_through(): void {
		$signature = $this->create();
		$saved     = $this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ), 'expected_revision' => $signature->revision ] );
		$this->assertSame( $signature->revision + 1, $saved->revision );
		$this->assertSame( 'two', $this->text_of( $saved ) );
	}

	public function test_a_save_based_on_an_older_version_is_refused_and_names_who_changed_it(): void {
		$signature = $this->create();
		$this->me  = self::MANAGER;
		$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'theirs' ), 'expected_revision' => 1 ], true );
		$this->me = self::OWNER;

		try {
			$this->service->update( $signature->id, self::OWNER, [ 'name' => 'Mine', 'json_content' => self::design( 'mine' ), 'expected_revision' => 1 ] );
			$this->fail( 'Expected a conflict.' );
		} catch ( ConflictException $e ) {
			$current = $e->get_current()['current'];
			$this->assertSame( 2, $current['revision'] );
			$this->assertSame( [ 'id' => self::MANAGER, 'name' => 'User 9', 'is_you' => false ], $current['changed_by'] );
			$this->assertSame( $current['updated_at'], $current['changed_at'] );
			$this->assertSame( '<p>theirs</p>', $current['json_content']['blocks'][0]['content'] );
		}
		$row = $this->signatures->find( $signature->id );
		$this->assertSame( 'theirs', $this->text_of( $row ) );
		$this->assertSame( 'Work', $row->name );
	}

	public function test_saves_that_do_not_change_the_design_never_conflict(): void {
		$signature = $this->create();
		$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ) ] );

		// Name only, and the same design again from a duplicated tab (only its timestamps differ).
		$named = $this->service->update( $signature->id, self::OWNER, [ 'name' => 'Renamed', 'expected_revision' => 1 ] );
		$again = $this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two', '2026-05-05T05:05:05Z' ), 'expected_revision' => 1 ] );

		$this->assertSame( 2, $named->revision );
		$this->assertSame( 2, $again->revision );
		$this->assertSame( 'Renamed', $again->name );
	}

	public function test_html_of_an_older_version_is_not_stored_for_the_new_one(): void {
		$signature = $this->create();
		$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ) ] );
		$this->expectException( ConflictException::class );
		$this->service->update( $signature->id, self::OWNER, [ 'html' => '<table><tr><td>one</td></tr></table>', 'expected_revision' => 1 ] );
	}

	public function test_a_save_without_a_revision_still_works_and_records_the_version_it_really_replaced(): void {
		$signature = $this->create( 'one' );
		// Another request saves between our read and our write.
		$this->wpdb->before_write = function () use ( $signature ): void {
			( new SignatureRepository( $this->wpdb ) )->update( $signature->id, [ 'json_content' => (string) json_encode( self::design( 'raced' ) ) ] );
		};

		$saved = $this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ) ] );

		$this->assertSame( 3, $saved->revision );
		$versions = $this->history->list( VersionHistory::SIGNATURE, $signature->id );
		$this->assertSame( [ 2 ], array_column( $versions, 'revision' ) );
	}

	public function test_losing_the_race_with_a_revision_is_a_conflict(): void {
		$signature                = $this->create( 'one' );
		$this->wpdb->before_write = function () use ( $signature ): void {
			( new SignatureRepository( $this->wpdb ) )->update( $signature->id, [ 'json_content' => (string) json_encode( self::design( 'raced' ) ) ] );
		};

		$this->expectException( ConflictException::class );
		$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ), 'expected_revision' => 1 ] );
	}

	public function test_keeping_my_version_leaves_the_other_one_in_the_history(): void {
		$signature = $this->create( 'one' );
		$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'theirs' ) ] );
		$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'mine' ), 'expected_revision' => 2, 'overwrite' => true ] );

		$versions = $this->history->list( VersionHistory::SIGNATURE, $signature->id );
		$this->assertSame( [ 2, 1 ], array_column( $versions, 'revision' ) );
		$theirs = $this->history->find( VersionHistory::SIGNATURE, $signature->id, $versions[0]['id'] );
		$this->assertStringContainsString( 'theirs', $theirs['json_content'] );
	}

	public function test_choosing_the_other_version_can_keep_mine_in_the_history(): void {
		$signature = $this->create( 'one' );
		$this->assertTrue( $this->service->set_aside( $signature->id, self::OWNER, [ 'json_content' => self::design( 'mine<script>x</script>' ) ] ) );

		$version = $this->history->list( VersionHistory::SIGNATURE, $signature->id )[0];
		$this->assertTrue( $version['unsaved'] );
		$this->assertSame( self::OWNER, $version['author']['id'] );
		$this->assertStringNotContainsString( 'script', $this->history->find( VersionHistory::SIGNATURE, $signature->id, $version['id'] )['json_content'] );
		$this->assertSame( 'one', $this->text_of( $this->signatures->find( $signature->id ) ) );

		$this->expectException( ValidationException::class );
		$this->service->set_aside( $signature->id, self::OWNER, [ 'json_content' => [ 'nope' => true ] ] );
	}

	public function test_a_new_design_without_html_marks_the_stored_html_outdated(): void {
		$signature = $this->create( 'one' );
		$compiled  = $this->service->update( $signature->id, self::OWNER, [ 'html' => '<table><tr><td>one</td></tr></table>' ] );
		$this->assertFalse( $compiled->is_html_stale() );
		$this->assertTrue( $this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ) ] )->is_html_stale() );
	}

	// --- Restoring versions ----------------------------------------------

	public function test_restoring_a_version_can_itself_be_undone(): void {
		$signature = $this->create( 'one' );
		$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ) ] );
		$first = $this->history->list( VersionHistory::SIGNATURE, $signature->id )[0];
		$json  = $this->history->find( VersionHistory::SIGNATURE, $signature->id, $first['id'] )['json_content'];

		$this->assertSame( 'one', $this->text_of( $this->service->restore_version( $signature->id, self::OWNER, $json ) ) );

		$latest = $this->history->list( VersionHistory::SIGNATURE, $signature->id )[0];
		$json   = $this->history->find( VersionHistory::SIGNATURE, $signature->id, $latest['id'] )['json_content'];
		$this->assertSame( 'two', $this->text_of( $this->service->restore_version( $signature->id, self::OWNER, $json ) ) );
	}

	/**
	 * @dataProvider who_restores
	 */
	public function test_restoring_a_company_signature_only_brings_back_the_owners_part( int $who ): void {
		$template  = $this->template( TemplateLink::MODE_LOCKED_DESIGN );
		$signature = $this->linked( $template );

		// An old version: the owner's tagline and bio, on an old company design.
		$old = TemplateLink::refresh(
			TemplateLinkTest::template(),
			[
				'variables' => [ 'tagline' => 'Old tagline of mine' ],
				'overrides' => [ 'bio' => [ 'content' => '<p>Old bio of mine</p>' ] ],
			]
		);
		$old['blocks'][0]['src']                                 = 'https://cdn.acme.test/old-logo.png';
		$old['blocks'][2]['content']                             = 'Old legal text.';
		$old['blocks'][1]['columns'][0]['children'][0]['content'] = 'Old company heading';

		$this->me = $who;
		$restored = json_decode( $this->service->restore_version( $signature->id, self::OWNER, (string) json_encode( $old ) )->json_content, true );
		$blocks   = TemplateLink::index_blocks( $restored['blocks'] );

		$this->assertSame( 'Old tagline of mine', $restored['variables']['tagline'] );
		$this->assertSame( '<p>Old bio of mine</p>', $blocks['bio']['block']['content'] );
		$this->assertSame( 'https://cdn.acme.test/logo.png', $blocks['logo']['block']['src'] );
		$this->assertSame( 'Confidential.', $blocks['legal']['block']['content'] );
		// Company text the owner never touched stays the current one.
		$this->assertSame( '{{wp_display_name}}', $blocks['name']['block']['content'] );
		$this->assertArrayNotHasKey( 'name', $restored['overrides'] );
	}

	/**
	 * @return array<string, array{0: int}>
	 */
	public function who_restores(): array {
		return [
			'the owner'       => [ self::OWNER ],
			'a team manager'  => [ self::MANAGER ],
		];
	}

	public function test_a_version_from_when_it_was_linked_restores_into_a_free_copy(): void {
		$signature = $this->create( 'one' );
		$version   = self::design( 'linked text' );
		$version['overrides'] = [ 'a' => [ 'content' => '<p>my text</p>' ] ];

		$restored = $this->service->restore_version( $signature->id, self::OWNER, (string) json_encode( $version ) );
		$this->assertSame( 'my text', $this->text_of( $restored ) );
		$this->assertArrayNotHasKey( 'overrides', json_decode( $restored->json_content, true ) );
	}

	public function test_an_unreadable_version_is_refused(): void {
		$signature = $this->create( 'one' );
		$this->expectException( ValidationException::class );
		$this->service->restore_version( $signature->id, self::OWNER, 'not json' );
	}

	// --- Trash -----------------------------------------------------------

	public function test_the_trash_hides_a_signature_everywhere_and_gives_it_back_untouched(): void {
		$other           = $this->create( 'other' );
		$signature       = $this->create( 'one' );
		$this->primary   = [ self::OWNER => $signature->id ];
		$before          = $this->signatures->find( $signature->id );
		$this->assertSame( $signature->id, $this->service->primary_id_for_user( self::OWNER ) );

		Actions\expectDone( 'imgsig/signature/trashed' )->once()->whenHappen(
			function ( $row, $actor ) use ( $signature ): void {
				$this->assertSame( $signature->id, $row->id );
				$this->assertNotNull( $row->deleted_at );
				$this->assertSame( self::OWNER, $actor );
			}
		);
		Actions\expectDone( 'imgsig/signature/restored' )->once();
		Actions\expectDone( 'imgsig/signature/deleted' )->never();
		$this->service->trash( $signature->id, self::OWNER );
		$this->service->trash( $signature->id, self::OWNER ); // Twice is once.

		$this->assertNull( $this->signatures->find( $signature->id ) );
		$this->assertNull( $this->signatures->find_owned_by( $signature->id, self::OWNER ) );
		$this->assertFalse( $this->signatures->exists_owned_by( $signature->id, self::OWNER ) );
		$this->assertSame( 0, $this->signatures->owner_of( $signature->id ) );
		$this->assertSame( [ $other->id ], array_column( $this->signatures->find_by_user( self::OWNER ), 'id' ) );
		$this->assertSame( 1, $this->signatures->count_by_user( self::OWNER ) );
		$this->assertSame( 1, $this->signatures->count_stale() );
		$this->assertCount( 1, $this->signatures->find_stale() );
		$this->assertCount( 1, $this->signatures->summaries_for_users( [ self::OWNER ] )[ self::OWNER ] );
		$this->assertSame( $other->id, $this->service->primary_id_for_user( self::OWNER ) );

		$trash = $this->signatures->find_by_user( self::OWNER, [ 'trash' => SignatureRepository::TRASH_ONLY ] );
		$this->assertSame( [ $signature->id ], array_column( $trash, 'id' ) );
		$this->assertSame( 2, $this->signatures->count_by_user( self::OWNER, [ 'trash' => SignatureRepository::TRASH_ANY ] ) );

		$this->assertEquals( $before, $this->service->restore( $signature->id, self::OWNER ) );
		$this->assertSame( $signature->id, $this->service->primary_id_for_user( self::OWNER ) );
	}

	public function test_saving_a_signature_that_is_in_the_trash_says_so(): void {
		$signature = $this->create( 'one' );
		$this->service->trash( $signature->id, self::OWNER );
		try {
			$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ) ] );
			$this->fail( 'Expected a conflict.' );
		} catch ( ConflictException $e ) {
			$this->assertNotNull( $e->get_current()['current']['deleted_at'] );
		}
		$this->expectException( OwnershipException::class );
		$this->service->update( $signature->id, 4, [ 'name' => 'x' ] );
	}

	public function test_only_the_owner_reaches_a_trashed_signature(): void {
		$signature = $this->create( 'one' );
		$this->service->trash( $signature->id, self::OWNER );
		$this->expectException( OwnershipException::class );
		$this->service->restore( $signature->id, 4 );
	}

	public function test_deleting_for_good_removes_the_history_and_says_who_did_it(): void {
		$signature = $this->create( 'one' );
		$this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ) ] );
		$this->service->trash( $signature->id, self::OWNER );

		Actions\expectDone( 'imgsig/signature/deleted' )->once()->with( $signature->id, \Mockery::type( Signature::class ), self::OWNER );
		$this->service->delete( $signature->id, self::OWNER );

		$this->assertNull( $this->signatures->find( $signature->id, true ) );
		$this->assertSame( [], $this->history->list( VersionHistory::SIGNATURE, $signature->id ) );
	}

	public function test_the_daily_clean_up_only_deletes_what_has_been_there_a_month(): void {
		$old    = $this->create( 'old' );
		$recent = $this->create( 'recent' );
		$live   = $this->create( 'live' );
		$this->service->trash( $old->id, self::OWNER );
		$this->service->trash( $recent->id, self::OWNER );
		$this->wpdb->update( 'wp_imgsig_signatures', [ 'deleted_at' => gmdate( 'Y-m-d H:i:s', time() - 31 * DAY_IN_SECONDS ) ], [ 'id' => $old->id ] );

		$this->assertSame( 1, $this->service->purge_trash( VersionHistory::trash_cutoff() ) );
		$this->assertNull( $this->signatures->find( $old->id, true ) );
		$this->assertNotNull( $this->signatures->find( $recent->id, true ) );
		$this->assertNotNull( $this->signatures->find( $live->id ) );
	}

	/**
	 * @dataProvider ways_to_delete
	 */
	public function test_a_company_signature_cannot_be_deleted_by_its_owner_even_when_the_template_is_in_the_trash( string $method ): void {
		$template  = $this->template( TemplateLink::MODE_FIELDS_ONLY );
		$signature = $this->linked( $template );
		$this->me  = self::MANAGER;
		$this->template_service->trash( $template->id );
		$this->me = self::OWNER;

		$this->expectException( ValidationException::class );
		$this->service->{$method}( $signature->id, self::OWNER );
	}

	/**
	 * @return array<string, array{0: string}>
	 */
	public function ways_to_delete(): array {
		return [
			'trash'  => [ 'trash' ],
			'delete' => [ 'delete' ],
		];
	}

	// --- Templates -------------------------------------------------------

	public function test_templates_detect_conflicts_and_only_a_new_design_moves_their_revision(): void {
		$template = $this->template();
		$renamed  = $this->template_service->update( $template->id, [ 'name' => 'Corp 2', 'expected_revision' => 99 ] );
		$this->assertSame( 1, $renamed->revision );

		$design                      = TemplateLinkTest::template();
		$design['canvas']['width']   = 500;
		$this->me                    = self::MANAGER;
		$this->assertSame( 2, $this->template_service->update( $template->id, [ 'json_content' => $design, 'expected_revision' => 1 ] )->revision );

		$same                       = $design;
		$same['meta']['updated_at'] = '2027-01-01T00:00:00Z';
		$this->assertSame( 2, $this->template_service->update( $template->id, [ 'json_content' => $same, 'expected_revision' => 1 ] )->revision );

		$design['canvas']['width'] = 400;
		try {
			$this->template_service->update( $template->id, [ 'json_content' => $design, 'expected_revision' => 1 ] );
			$this->fail( 'Expected a conflict.' );
		} catch ( ConflictException $e ) {
			$this->assertSame( 2, $e->get_current()['current']['revision'] );
			$this->assertTrue( $e->get_current()['current']['changed_by']['is_you'] );
		}
		$this->assertSame( [ 1 ], array_column( $this->history->list( VersionHistory::TEMPLATE, $template->id ), 'revision' ) );
	}

	public function test_a_trashed_template_frees_its_slug_and_keeps_ruling_its_signatures(): void {
		$template  = $this->template();
		$signature = $this->linked( $template );
		$this->template_service->trash( $template->id );

		$this->assertNull( $this->templates->find( $template->id ) );
		$this->assertSame( 0, $this->templates->count() );
		$this->assertSame( [], $this->templates->list() );
		$this->assertCount( 1, $this->templates->list( [ 'trash' => true ] ) );

		// The employee still can't touch the locked parts.
		$incoming                         = json_decode( $signature->json_content, true );
		$incoming['blocks'][2]['content'] = 'Hacked';
		$incoming['variables']['tagline'] = 'Mine';
		$saved                            = json_decode( $this->service->update( $signature->id, self::OWNER, [ 'json_content' => $incoming ] )->json_content, true );
		$this->assertSame( 'Confidential.', $saved['blocks'][2]['content'] );
		$this->assertSame( 'Mine', $saved['variables']['tagline'] );

		// A new template takes the name; the old one comes back next to it.
		$this->assertSame( 'corp', $this->template()->slug );
		$back = $this->template_service->restore( $template->id );
		$this->assertSame( 'corp-2', $back->slug );
		$this->assertNull( $back->deleted_at );
	}

	public function test_deleting_a_template_for_good_detaches_its_signatures_also_in_the_trash(): void {
		$template = $this->template( TemplateLink::MODE_FREE );
		$live     = $this->linked( $template );
		$trashed  = $this->linked( $template );
		$this->service->trash( $trashed->id, self::OWNER );
		Actions\expectDone( 'imgsig/template/deleted' )->once()->whenHappen(
			function ( $id, $row, $actor ): void {
				$this->assertSame( 'Corp', $row->name );
				$this->assertSame( self::OWNER, $actor );
				( new TemplatePropagator( $this->signatures, $this->templates ) )->on_template_deleted( $id );
			}
		);

		$this->template_service->trash( $template->id );
		$this->assertTrue( $this->signatures->find( $live->id )->is_linked() );
		$this->template_service->delete( $template->id );

		$this->assertFalse( $this->signatures->find( $live->id )->is_linked() );
		$this->assertFalse( $this->signatures->find( $trashed->id, true )->is_linked() );
		$this->assertSame( $live->json_content, $this->signatures->find( $live->id )->json_content );
	}

	public function test_built_in_templates_never_go_to_the_trash(): void {
		$row = $this->templates->insert( [ 'slug' => 'sys', 'name' => 'Sys', 'json_content' => '{}', 'is_system' => true ] );
		$this->expectException( ValidationException::class );
		$this->template_service->trash( $row->id );
	}

	public function test_a_restored_signature_gets_the_company_design_it_missed(): void {
		$template  = $this->template();
		$signature = $this->linked( $template, [ 'variables' => [ 'tagline' => 'Mine' ] ] );
		// The template was already there for a while; nothing changed yet.
		$this->service_trash_as_owner_of_free( $signature );

		$design                      = TemplateLinkTest::template();
		$design['blocks'][2]['content'] = 'New legal text.';
		$this->template_service->update( $template->id, [ 'json_content' => $design ] );

		$restored = json_decode( $this->service->restore( $signature->id, self::OWNER )->json_content, true );
		$this->assertSame( 'New legal text.', $restored['blocks'][2]['content'] );
		$this->assertSame( 'Mine', $restored['variables']['tagline'] );
	}

	/**
	 * Puts a company-managed row in the trash directly (its owner can't).
	 */
	private function service_trash_as_owner_of_free( Signature $signature ): void {
		$this->assertNotNull( $this->signatures->trash( $signature->id ) );
	}
}
