<?php
/**
 * The HTML the server draws: always the current design with its owner's
 * current details, through the real service, repositories and renderer on a
 * SQLite database.
 *
 * @package ImaginaSignatures\Tests\Unit\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Services;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;
use ImaginaSignatures\Core\BackgroundWork;
use ImaginaSignatures\Exceptions\StorageException;
use ImaginaSignatures\Models\Asset;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Services\HtmlRefresher;
use ImaginaSignatures\Services\HtmlSanitizer;
use ImaginaSignatures\Services\JsonSchemaValidator;
use ImaginaSignatures\Services\SchemaSanitizer;
use ImaginaSignatures\Services\SignatureHtml;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Storage\AssetStore;
use PHPUnit\Framework\TestCase;

require_once dirname( __DIR__, 2 ) . '/sqlite-wpdb.php';

/**
 * @covers \ImaginaSignatures\Services\SignatureHtml
 * @covers \ImaginaSignatures\Services\SignatureFiles
 * @covers \ImaginaSignatures\Services\HtmlRefresher
 * @covers \ImaginaSignatures\Services\SignatureService::current
 */
final class SignatureHtmlTest extends TestCase {

	private const OWNER = 3;

	private \Imgsig_Sqlite_Wpdb $wpdb;

	private SignatureRepository $repo;

	private SignatureService $service;

	private \WP_User $user;

	/** @var array<string, mixed> */
	private array $options = [];

	/** @var array<string, string> Stored files: contents => address. */
	private array $files = [];

	/** @var bool Whether the storage works. */
	private bool $storage_works = true;

	/** @var array<string, mixed> */
	private array $transients = [];

	/** @var array<int, array{0: int, 1: string, 2: array<int, int>}> Scheduled events. */
	private array $events = [];

	/** @var string Where error_log() writes meanwhile. */
	private string $log;

	/** @var string|false */
	private $previous_log;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		imgsig_tests_load_kses();
		$this->options       = [];
		$this->files         = [];
		$this->transients    = [];
		$this->events        = [];
		$this->storage_works = true;
		$this->user          = new \WP_User( [ 'ID' => self::OWNER, 'display_name' => 'Ana Souza', 'user_email' => 'ana@acme.test' ] );
		$this->log           = (string) tempnam( sys_get_temp_dir(), 'imgsig' );
		$this->previous_log  = ini_set( 'error_log', $this->log );

		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'sanitize_text_field' )->alias( 'trim' );
		Functions\when( 'sanitize_key' )->alias( 'strtolower' );
		Functions\when( 'sanitize_email' )->returnArg( 1 );
		Functions\when( 'current_time' )->returnArg( 1 );
		Functions\when( 'esc_url_raw' )->returnArg( 1 );
		Functions\when( 'wp_json_encode' )->alias( 'json_encode' );
		Functions\when( 'wp_strip_all_tags' )->alias( 'strip_tags' );
		Functions\when( 'wp_unslash' )->returnArg( 1 );
		Functions\when( 'determine_locale' )->justReturn( 'en_US' );
		Functions\when( 'get_locale' )->justReturn( 'en_US' );
		Functions\when( 'get_user_locale' )->justReturn( 'en_US' );
		Functions\when( 'plugins_url' )->justReturn( 'https://acme.test/wp-content/plugins/imagina-signatures' );
		Functions\when( 'get_bloginfo' )->justReturn( 'Acme' );
		Functions\when( 'home_url' )->justReturn( 'https://acme.test' );
		Functions\when( 'get_current_user_id' )->justReturn( self::OWNER );
		Functions\when( 'user_can' )->justReturn( false );
		Functions\when( 'get_userdata' )->alias( fn( $id ) => self::OWNER === (int) $id ? $this->user : false );
		Functions\when( 'get_user_meta' )->justReturn( '' );
		Functions\when( 'wp_get_object_terms' )->justReturn( [] );
		Functions\when( 'is_wp_error' )->justReturn( false );
		Functions\when( 'get_option' )->alias( fn( $name, $default = false ) => $this->options[ $name ] ?? $default );
		Functions\when( 'get_transient' )->alias( fn( $name ) => $this->transients[ $name ] ?? false );
		Functions\when( 'set_transient' )->alias(
			function ( $name, $value ): bool {
				$this->transients[ $name ] = $value;
				return true;
			}
		);
		Functions\when( 'wp_next_scheduled' )->alias(
			function ( $hook, $args = [] ) {
				foreach ( $this->events as [ $at, $name, $with ] ) {
					if ( $name === $hook && $with === $args ) {
						return $at;
					}
				}
				return false;
			}
		);
		Functions\when( 'wp_schedule_single_event' )->alias(
			function ( $at, $hook, $args = [] ): bool {
				$this->events[] = [ $at, $hook, $args ];
				return true;
			}
		);

		$this->wpdb    = new \Imgsig_Sqlite_Wpdb();
		$this->repo    = new SignatureRepository( $this->wpdb );
		$this->service = new SignatureService( $this->repo, new JsonSchemaValidator(), new SchemaSanitizer( new HtmlSanitizer() ), new TemplateRepository( $this->wpdb ), null, null, new SignatureHtml( $this->repo, $this->store() ) );
	}

	protected function tearDown(): void {
		ini_set( 'error_log', (string) $this->previous_log );
		unlink( $this->log );
		Monkey\tearDown();
		parent::tearDown();
	}

	private function store(): AssetStore {
		$store = $this->createMock( AssetStore::class );
		$store->method( 'known_address' )->willReturnCallback( fn( string $bytes ): string => $this->files[ $bytes ] ?? '' );
		$store->method( 'store_bytes' )->willReturnCallback(
			function ( string $bytes, string $mime_type, int $user_id ): Asset {
				if ( ! $this->storage_works ) {
					throw new StorageException( 'The bucket is gone.' );
				}
				$this->files[ $bytes ] = 'https://files.test/' . count( $this->files ) . '.' . ( 'image/png' === $mime_type ? 'png' : 'vcf' );
				return Asset::from_row( [ 'id' => count( $this->files ), 'user_id' => $user_id, 'public_url' => $this->files[ $bytes ] ] );
			}
		);
		return $store;
	}

	/**
	 * @param array<int, array<string, mixed>> $blocks Blocks.
	 *
	 * @return array<string, mixed>
	 */
	private static function design( array $blocks ): array {
		return [
			'schema_version' => '1.1',
			'meta'           => [ 'created_at' => '2026-01-01T00:00:00Z', 'updated_at' => '2026-01-01T00:00:00Z', 'editor_version' => '1.4.0' ],
			'canvas'         => [ 'width' => 600, 'background_color' => '#ffffff', 'font_family' => 'Arial', 'font_size' => 14, 'text_color' => '#111111', 'link_color' => '#1d4ed8' ],
			'variables'      => [],
			'blocks'         => $blocks,
		];
	}

	/**
	 * @return array<string, mixed>
	 */
	private static function text( string $content ): array {
		return [ 'id' => 'a', 'type' => 'text', 'content' => $content, 'style' => [] ];
	}

	/**
	 * @return array<string, mixed>
	 */
	private static function qr( string $data ): array {
		return [ 'id' => 'q', 'type' => 'qr_code', 'data' => $data, 'size' => 100 ];
	}

	/**
	 * @param array<int, array<string, mixed>> $blocks Blocks.
	 */
	private function create( array $blocks ): Signature {
		return $this->service->create( self::OWNER, [ 'name' => 'Main', 'status' => 'ready', 'json_content' => self::design( $blocks ) ] );
	}

	/**
	 * How many times something is written while `$act` runs.
	 */
	private function writes( callable $act ): int {
		$writes = 0;
		$count  = function () use ( &$writes, &$count ): void {
			++$writes;
			$this->wpdb->before_write = $count;
		};
		$this->wpdb->before_write = $count;
		$act();
		$this->wpdb->before_write = null;
		return $writes;
	}

	public function test_every_save_is_drawn_with_the_owners_details(): void {
		$signature = $this->create( [ self::text( '<p>{{wp_display_name}}</p>' ) ] );

		$this->assertStringContainsString( 'Ana Souza', (string) $signature->html_cache );
		$this->assertSame( 'Ana Souza', trim( (string) $signature->html_text ) );
		$this->assertSame( hash( 'sha256', (string) $signature->html_cache ), $signature->html_hash );
		$this->assertFalse( $signature->is_html_stale() );

		$changed = $this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( [ self::text( '<p>New design</p>' ) ] ) ] );
		$this->assertStringContainsString( 'New design', (string) $changed->html_cache );
		$this->assertFalse( $this->repo->find( $signature->id )->is_html_stale() );
	}

	public function test_html_sent_by_a_browser_is_ignored(): void {
		$signature = $this->service->create( self::OWNER, [ 'name' => 'Main', 'json_content' => self::design( [ self::text( '<p>Real</p>' ) ] ), 'html' => '<p>Forged</p>', 'text' => 'Forged' ] );
		$signature = $this->service->update( $signature->id, self::OWNER, [ 'name' => 'Again', 'html' => '<p>Forged</p>' ] );
		$this->assertStringContainsString( 'Real', (string) $signature->html_cache );
		$this->assertStringNotContainsString( 'Forged', $signature->html_cache . $signature->html_text );
	}

	public function test_a_change_in_the_owners_details_is_drawn_when_it_is_needed_and_announced_once(): void {
		$signature = $this->create( [ self::text( '<p>{{wp_display_name}}</p>' ) ] );
		$this->assertSame( 0, $this->writes( fn() => $this->service->current( $this->repo->find( $signature->id ) ) ), 'Nothing changed: nothing is written.' );

		// Nobody marked anything: a filter or another plugin changed the name.
		$this->user->display_name = 'Ana Lima';
		Actions\expectDone( 'imgsig/deploy/primary_html_changed' )->once()->with( self::OWNER, \Mockery::type( Signature::class ) );

		$current = $this->service->current_primary( self::OWNER );
		$this->assertStringContainsString( 'Ana Lima', (string) $current->html_cache );
		$this->assertSame( $signature->revision, $current->revision );
		$this->assertSame( $signature->updated_at, $current->updated_at );
		$this->assertSame( 0, $this->writes( fn() => $this->service->current_primary( self::OWNER ) ) );
	}

	public function test_details_that_do_not_appear_in_it_keep_the_same_html(): void {
		$signature = $this->create( [ self::text( '<p>Hello</p>' ) ] );
		$this->user->display_name = 'Ana Lima';
		Actions\expectDone( 'imgsig/deploy/primary_html_changed' )->never();
		$this->assertSame( $signature->html_hash, $this->service->current_primary( self::OWNER )->html_hash );
	}

	public function test_the_same_signature_is_drawn_from_a_browser_and_from_the_command_line(): void {
		$icons  = [ 'id' => 's', 'type' => 'social_icons', 'items' => [ [ 'network' => 'linkedin', 'url' => 'https://linkedin.com/in/ana' ] ] ];
		$scheme = 'https';
		Functions\when( 'plugins_url' )->alias(
			static function ( $path = '' ) use ( &$scheme ): string {
				return $scheme . '://acme.test/wp-content/plugins/imagina-signatures' . ( '' === $path ? '' : '/' . $path );
			}
		);

		foreach ( [ 'https', 'http' ] as $address ) {
			$this->options['home'] = $address . '://acme.test';
			$scheme                = 'https';
			$signature             = $this->create( [ $icons ] );
			$scheme                = 'http'; // `php wp-cron.php` has no request.
			$html                  = (string) $signature->html_cache;

			$this->assertStringContainsString( 'src="https://acme.test/', $html );
			$this->assertSame( 0, $this->writes( function () use ( $signature, $html ): void { // phpcs:ignore PEAR.Functions.FunctionCallSignature
				$this->assertSame( $html, $this->service->current( $signature )->html_cache );
			} ) );
		}
	}

	public function test_a_design_saved_while_drawing_wins(): void {
		$signature = $this->create( [ self::text( '<p>{{wp_display_name}} one</p>' ) ] );
		$this->user->display_name = 'Ana Lima';
		$this->wpdb->before_write = function () use ( $signature ): void {
			( new SignatureRepository( $this->wpdb ) )->update( $signature->id, [ 'json_content' => (string) json_encode( self::design( [ self::text( '<p>{{wp_display_name}} two</p>' ) ] ) ) ] );
		};

		$this->assertStringContainsString( 'Ana Lima two', (string) $this->service->current( $signature )->html_cache );
		$this->assertStringContainsString( 'Ana Lima two', (string) $this->repo->find( $signature->id )->html_cache );
	}

	public function test_qr_codes_and_contact_cards_are_made_from_the_current_details(): void {
		$blocks    = [
			self::qr( 'https://acme.test/{{wp_display_name}}' ),
			[ 'id' => 'v', 'type' => 'vcard', 'full_name' => '{{wp_display_name}}', 'label' => 'Save' ],
		];
		$signature = $this->create( $blocks );
		$this->assertCount( 2, $this->files );
		foreach ( $this->files as $url ) {
			$this->assertStringContainsString( $url, (string) $signature->html_cache );
		}

		$this->user->display_name = 'Ana Lima';
		$after = $this->service->current( $signature );
		$this->assertCount( 4, $this->files, 'Emails already sent keep the old files.' );
		$this->assertStringContainsString( 'FN:Ana Lima', implode( '', array_keys( $this->files ) ) );
		$this->assertStringNotContainsString( 'https://files.test/0.png', (string) $after->html_cache );
	}

	public function test_a_storage_that_fails_leaves_the_file_out_and_is_tried_again_later(): void {
		$this->storage_works = false;
		$signature           = $this->create( [ self::text( '<p>Hello</p>' ), self::qr( 'https://acme.test' ) ] );
		$this->assertStringContainsString( 'Hello', (string) $signature->html_cache );
		$this->assertStringNotContainsString( '<img', (string) $signature->html_cache );
		$this->assertFalse( $signature->is_html_stale() );
		$this->assertNull( $signature->inputs_hash );

		// Still failing: nobody waits for it, nothing is rewritten.
		$this->assertSame( 0, $this->writes( fn() => $this->service->current( $signature ) ) );

		$this->storage_works = true;
		$this->transients    = [];
		$this->assertStringContainsString( 'https://files.test/', (string) $this->service->current( $signature )->html_cache );
	}

	public function test_a_drawing_error_keeps_the_last_version_and_never_breaks_a_save(): void {
		$signature = $this->create( [ self::text( '<p>one</p>' ) ] );
		Filters\expectApplied( 'imgsig/signature/compiled_html' )->andReturnUsing(
			static function (): string {
				throw new \RuntimeException( 'Another plugin broke.' );
			}
		);

		$saved = $this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( [ self::text( '<p>two</p>' ) ] ) ] );
		$this->assertStringContainsString( 'two', $saved->json_content );
		$this->assertStringContainsString( 'one', (string) $saved->html_cache );
		$this->assertTrue( $saved->is_html_stale() );
		$this->assertStringContainsString( 'Another plugin broke.', (string) file_get_contents( $this->log ) );
	}

	public function test_the_trash_and_people_who_left_are_not_drawn(): void {
		$signature = $this->create( [ self::text( '<p>{{wp_display_name}}</p>' ) ] );
		$this->service->trash( $signature->id, self::OWNER );
		$this->user->display_name = 'Ana Lima';
		$trashed = $this->repo->find( $signature->id, true );
		$this->assertSame( 0, $this->writes( fn() => $this->service->current( $trashed ) ) );

		$orphan = $this->repo->insert( [ 'user_id' => 99, 'name' => 'Gone', 'json_content' => (string) json_encode( self::design( [] ) ) ] );
		$this->assertSame( 0, $this->writes( fn() => $this->service->current( $orphan ) ) );
	}

	// --- In the background -------------------------------------------------

	public function test_everything_outdated_is_drawn_in_the_background(): void {
		$ids = [];
		foreach ( range( 1, 30 ) as $i ) {
			$ids[] = $this->create( [ self::text( "<p>{{wp_display_name}} {$i}</p>" ) ] )->id;
		}
		$this->user->display_name = 'Ana Lima';
		$this->repo->mark_html_outdated( null );
		$refresher = new HtmlRefresher( $this->repo, $this->service );
		$this->assertSame( 30, $refresher->pending() );

		$this->assertSame( 30, $refresher->run_batch() );

		$this->assertSame( 0, $refresher->pending() );
		foreach ( $ids as $id ) {
			$this->assertStringContainsString( 'Ana Lima', (string) $this->repo->find( $id )->html_cache );
		}
		$this->assertSame( 0, $refresher->run_batch() );
	}

	public function test_one_that_cannot_be_drawn_does_not_hold_up_the_rest(): void {
		$broken = $this->create( [ self::text( '<p>broken</p>' ) ] );
		$fine   = $this->create( [ self::text( '<p>fine</p>' ) ] );
		$this->repo->mark_html_outdated( null );
		Filters\expectApplied( 'imgsig/signature/compiled_html' )->andReturnUsing(
			static function ( string $html, Signature $signature ) use ( $broken ): string {
				if ( $signature->id === $broken->id ) {
					throw new \RuntimeException( 'Another plugin broke.' );
				}
				return $html;
			}
		);
		$refresher = new HtmlRefresher( $this->repo, $this->service );

		$this->assertSame( 1, $refresher->run_batch() );
		$this->assertSame( 0, $refresher->pending(), 'Out of the queue until it changes.' );
		$this->assertFalse( $this->repo->find( $fine->id )->is_html_stale() );
		$this->assertStringContainsString( 'broken', (string) $this->repo->find( $broken->id )->html_cache );
	}

	public function test_a_batch_that_runs_out_of_time_leaves_the_rest_for_the_next_one(): void {
		foreach ( [ 'one', 'two', 'three' ] as $word ) {
			$this->create( [ self::text( "<p>{$word}</p>" ) ] );
		}
		$this->repo->mark_html_outdated( null );
		$refresher = new HtmlRefresher( $this->repo, $this->service );
		$stop_at   = new \ReflectionProperty( BackgroundWork::class, 'stop_at' );
		$stop_at->setAccessible( true );
		$stop_at->setValue( null, microtime( true ) - 1 );

		try {
			$this->assertSame( 1, $refresher->run_batch() );
		} finally {
			$stop_at->setValue( null, null );
		}
		$this->assertSame( 2, $refresher->pending() );
		$this->assertSame( HtmlRefresher::CRON_HOOK, $this->events[0][1] );
		$this->assertSame( [ 1 ], $this->events[0][2] );
	}
}
