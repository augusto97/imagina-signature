<?php
/**
 * Who may use the version history, and what its routes answer.
 *
 * @package ImaginaSignatures\Tests\Unit\Api
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Api;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Functions;
use ImaginaSignatures\Api\Controllers\HistoryController;
use ImaginaSignatures\Api\Middleware\RateLimiter;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Repositories\RevisionRepository;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Services\JsonSchemaValidator;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Services\TemplatePropagator;
use ImaginaSignatures\Services\TemplateService;
use ImaginaSignatures\Services\VersionHistory;
use PHPUnit\Framework\TestCase;

require_once dirname( __DIR__, 2 ) . '/sqlite-wpdb.php';

/**
 * @covers \ImaginaSignatures\Api\Controllers\HistoryController
 */
final class HistoryControllerTest extends TestCase {

	private const OWNER   = 5;
	private const MANAGER = 6;

	/** @var array<string, array<int, array<string, mixed>>> */
	private array $routes = [];

	private int $me = self::OWNER;

	/** @var string[] */
	private array $caps = [ 'imgsig_use_signatures' ];

	private SignatureRepository $repo;

	private SignatureService $service;

	private TemplateRepository $templates;

	private TemplateService $template_service;

	private HistoryController $controller;

	/** @var \PHPUnit\Framework\MockObject\MockObject&TemplatePropagator */
	private $propagator;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		imgsig_tests_load_kses();
		$this->routes = [];
		$this->me     = self::OWNER;
		$this->caps   = [ 'imgsig_use_signatures' ];
		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'sanitize_text_field' )->alias( 'trim' );
		Functions\when( 'sanitize_title' )->alias( 'strtolower' );
		Functions\when( 'wp_json_encode' )->alias( 'json_encode' );
		Functions\when( 'determine_locale' )->justReturn( 'en_US' );
		Functions\when( 'get_user_meta' )->justReturn( '' );
		Functions\when( 'user_can' )->justReturn( false );
		Functions\when( 'is_user_logged_in' )->justReturn( true );
		Functions\when( 'get_current_user_id' )->alias( fn(): int => $this->me );
		Functions\when( 'current_user_can' )->alias( fn( $cap ): bool => in_array( $cap, $this->caps, true ) );
		Functions\when( 'get_userdata' )->alias( static fn( $id ) => (object) [ 'ID' => $id, 'display_name' => 'User ' . $id ] );
		Functions\when( 'rest_ensure_response' )->alias( static fn( $data ) => $data instanceof \WP_REST_Response ? $data : new \WP_REST_Response( $data ) );
		Functions\when( 'register_rest_route' )->alias(
			function ( $namespace, $route, $args ): void {
				foreach ( $args as $one ) {
					$this->routes[ $one['methods'] . ' ' . $route ] = $one;
				}
			}
		);

		$wpdb                   = new \Imgsig_Sqlite_Wpdb();
		$this->repo             = new SignatureRepository( $wpdb );
		$this->templates        = new TemplateRepository( $wpdb );
		$history                = new VersionHistory( new RevisionRepository( $wpdb ) );
		$this->service          = new SignatureService( $this->repo, new JsonSchemaValidator(), null, $this->templates, null, $history );
		$this->template_service = new TemplateService( $this->templates, new JsonSchemaValidator(), null, $history );
		$this->propagator       = $this->createMock( TemplatePropagator::class );
		$this->controller       = new HistoryController( $history, $this->service, $this->repo, $this->template_service, $this->templates, $this->propagator, $this->createMock( RateLimiter::class ) );
		$this->controller->register_routes();
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * @return array<string, mixed>
	 */
	private static function design( string $text ): array {
		return [
			'schema_version' => '1.1',
			'meta'           => [ 'created_at' => '2026-01-01T00:00:00Z', 'updated_at' => '2026-01-01T00:00:00Z', 'editor_version' => '1.4.0' ],
			'canvas'         => [ 'width' => 600, 'background_color' => '#ffffff', 'font_family' => 'Arial', 'font_size' => 14, 'text_color' => '#111111', 'link_color' => '#1d4ed8' ],
			'variables'      => [],
			'blocks'         => [ [ 'id' => 'a', 'type' => 'text', 'content' => "<p>{$text}</p>", 'style' => [] ] ],
		];
	}

	private function signature(): Signature {
		$signature = $this->service->create( self::OWNER, [ 'name' => 'Work', 'json_content' => self::design( 'one' ) ] );
		return $this->service->update( $signature->id, self::OWNER, [ 'json_content' => self::design( 'two' ) ] );
	}

	/**
	 * @param array<string, mixed> $params Request parameters.
	 *
	 * @return mixed `true` or the WP_Error.
	 */
	private function gate( string $route, array $params ) {
		return $this->routes[ $route ]['permission_callback']( new \WP_REST_Request( $params ) );
	}

	public function test_the_history_of_a_signature_is_for_whoever_may_edit_it(): void {
		$id     = $this->signature()->id;
		$routes = array_filter( array_keys( $this->routes ), static fn( $route ) => false !== strpos( $route, '/signatures/' ) );
		$this->assertCount( 4, $routes );

		foreach ( $routes as $route ) {
			$this->me   = self::OWNER;
			$this->caps = [ 'imgsig_use_signatures' ];
			$this->assertTrue( $this->gate( $route, [ 'id' => $id ] ), $route );

			$this->me   = self::MANAGER;
			$this->caps = [ 'imgsig_use_signatures', 'imgsig_manage_team' ];
			$this->assertTrue( $this->gate( $route, [ 'id' => $id ] ), $route );

			$this->caps = [ 'imgsig_use_signatures', 'imgsig_manage_templates' ];
			$this->assertInstanceOf( \WP_Error::class, $this->gate( $route, [ 'id' => $id ] ), $route );
		}

		// In the trash there is nothing to browse: restore the signature first.
		$this->me = self::OWNER;
		$this->service->trash( $id, self::OWNER );
		$this->assertInstanceOf( \WP_Error::class, $this->gate( 'GET /signatures/(?P<id>\d+)/revisions', [ 'id' => $id ] ) );
	}

	public function test_template_history_needs_the_templates_capability(): void {
		$routes = array_filter( array_keys( $this->routes ), static fn( $route ) => false !== strpos( $route, '/templates/' ) );
		$this->assertCount( 3, $routes );
		foreach ( $routes as $route ) {
			$this->caps = [ 'imgsig_use_signatures', 'imgsig_manage_team' ];
			$this->assertInstanceOf( \WP_Error::class, $this->gate( $route, [ 'id' => 1 ] ), $route );
			$this->caps = [ 'imgsig_use_signatures', 'imgsig_manage_templates' ];
			$this->assertTrue( $this->gate( $route, [ 'id' => 1 ] ), $route );
		}
	}

	public function test_a_manager_restores_on_behalf_of_the_owner(): void {
		$id   = $this->signature()->id;
		$list = $this->controller->signature_versions( new \WP_REST_Request( [ 'id' => $id ] ) )->get_data();
		$this->assertCount( 1, $list );
		$this->assertArrayNotHasKey( 'json_content', $list[0] );
		$one = $this->controller->signature_version( new \WP_REST_Request( [ 'id' => $id, 'rid' => $list[0]['id'] ] ) )->get_data();
		$this->assertSame( '<p>one</p>', $one['json_content']['blocks'][0]['content'] );
		$this->assertFalse( $one['partial'] );

		$this->me   = self::MANAGER;
		$this->caps = [ 'imgsig_use_signatures', 'imgsig_manage_team' ];
		Actions\expectDone( 'imgsig/signature/edited_on_behalf' )->once()->with( \Mockery::type( Signature::class ), self::MANAGER, [ 'json_content' ] );
		$saved = $this->controller->restore_signature( new \WP_REST_Request( [ 'id' => $id, 'rid' => $list[0]['id'] ] ) )->get_data();

		$this->assertTrue( $saved['on_behalf'] );
		$this->assertSame( self::OWNER, $saved['user_id'] );
		$this->assertSame( 3, $saved['revision'] );
		$this->assertSame( '<p>one</p>', $saved['json_content']['blocks'][0]['content'] );
	}

	public function test_a_version_of_another_signature_is_not_found(): void {
		$first  = $this->signature()->id;
		$second = $this->signature()->id;
		$rid    = $this->controller->signature_versions( new \WP_REST_Request( [ 'id' => $second ] ) )->get_data()[0]['id'];

		foreach ( [ 'signature_version', 'restore_signature' ] as $method ) {
			$answer = $this->controller->{$method}( new \WP_REST_Request( [ 'id' => $first, 'rid' => $rid ] ) );
			$this->assertInstanceOf( \WP_Error::class, $answer );
			$this->assertSame( 404, $answer->get_error_data()['status'] );
		}
	}

	public function test_unsaved_work_is_kept_without_touching_the_signature(): void {
		$signature = $this->signature();
		$answer    = $this->controller->set_aside( new \WP_REST_Request( [ 'id' => $signature->id, 'json_content' => self::design( 'mine' ) ] ) );
		$this->assertSame( 201, $answer->get_status() );
		$this->assertTrue( $this->controller->signature_versions( new \WP_REST_Request( [ 'id' => $signature->id ] ) )->get_data()[0]['unsaved'] );
		$this->assertSame( $signature->revision, $this->repo->find( $signature->id )->revision );

		$bad = $this->controller->set_aside( new \WP_REST_Request( [ 'id' => $signature->id, 'json_content' => [ 'nope' => 1 ] ] ) );
		$this->assertSame( 400, $bad->get_error_data()['status'] );
	}

	public function test_restoring_a_template_reaches_the_signatures_that_follow_it(): void {
		$template = $this->template_service->create( [ 'slug' => 'corp', 'name' => 'Corp', 'json_content' => self::design( 'one' ) ] );
		$this->template_service->update( $template->id, [ 'json_content' => self::design( 'two' ) ] );
		$rid = $this->controller->template_versions( new \WP_REST_Request( [ 'id' => $template->id ] ) )->get_data()[0]['id'];
		$this->propagator->expects( $this->once() )->method( 'propagate' )->with( $template->id )->willReturn( [ 'status' => 'done' ] );

		$saved = $this->controller->restore_template( new \WP_REST_Request( [ 'id' => $template->id, 'rid' => $rid ] ) )->get_data();
		$this->assertSame( '<p>one</p>', $saved['json_content']['blocks'][0]['content'] );
		$this->assertSame( [ 'status' => 'done' ], $saved['propagation'] );

		$this->template_service->trash( $template->id );
		$this->assertInstanceOf( \WP_Error::class, $this->controller->template_versions( new \WP_REST_Request( [ 'id' => $template->id ] ) ) );
	}
}
