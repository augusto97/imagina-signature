<?php
/**
 * Unit tests for propagating template updates to linked signatures.
 *
 * @package ImaginaSignatures\Tests\Unit\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Services;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Services\TemplateLink;
use ImaginaSignatures\Services\TemplatePropagator;
use PHPUnit\Framework\TestCase;

require_once __DIR__ . '/TemplateLinkTest.php';

/**
 * @covers \ImaginaSignatures\Services\TemplatePropagator
 */
final class TemplatePropagatorTest extends TestCase {

	/** @var array<string, mixed> */
	private array $options = [];

	/** @var array<int, array{hook: string, args: array<int, mixed>}> */
	private array $scheduled = [];

	/** @var array<int, array<string, mixed>> Writes by signature id. */
	private array $writes = [];

	/** @var int[] Templates whose signatures were detached. */
	private array $detached = [];

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		$this->options   = [];
		$this->scheduled = [];
		$this->writes    = [];
		$this->detached  = [];
		$this->rows      = [];
		$this->race      = [];

		Functions\when( 'wp_json_encode' )->alias( 'json_encode' );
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
		Functions\when( 'wp_next_scheduled' )->justReturn( false );
		Functions\when( 'wp_schedule_single_event' )->alias(
			function ( $time, $hook, $args = [] ): bool {
				$this->scheduled[] = [
					'hook' => (string) $hook,
					'args' => (array) $args,
				];
				return true;
			}
		);
	}

	protected function tearDown(): void {
		unset( $GLOBALS['wpdb'] );
		Monkey\tearDown();
		parent::tearDown();
	}

	/** @var array<int, Signature> Stored rows by id. */
	private array $rows = [];

	/** @var Template Stored template. */
	private Template $template;

	/** Signature ids whose rows changed between read and write (once each). */
	private array $race = [];

	/**
	 * `$count` signatures following template 4 (revision 2), built from
	 * revision 1. Every `$unchanged_every`-th one already has its design.
	 */
	private function propagator( int $count, int $unchanged_every = 0 ): TemplatePropagator {
		$schema         = TemplateLinkTest::template();
		$this->template = Template::from_row(
			[
				'id'           => 4,
				'revision'     => 2,
				'json_content' => (string) json_encode( $schema ),
			]
		);
		for ( $id = 1; $id <= $count; $id++ ) {
			$design = $unchanged_every > 0 && 0 === $id % $unchanged_every
				? TemplateLink::refresh( $schema, [ 'variables' => [ 'n' => (string) $id ] ] )
				: [
					'schema_version' => '1.1',
					'meta'           => [ 'created_at' => 'c' ],
					'canvas'         => [ 'width' => 500 ],
					'blocks'         => [ [ 'id' => 'old', 'type' => 'text', 'content' => 'old design' ] ],
					'variables'      => [ 'n' => (string) $id ],
					'overrides'      => [ 'bio' => [ 'content' => '<p>Bio ' . $id . '</p>' ] ],
				];
			$this->rows[ $id ] = Signature::from_row(
				[
					'id'                => $id,
					'user_id'           => 100 + $id,
					'template_id'       => 4,
					'link_mode'         => 'linked',
					'revision'          => 1,
					'template_revision' => 1,
					'json_content'      => (string) json_encode( $design ),
				]
			);
		}

		$behind     = function ( int $revision ): array {
			return array_filter(
				$this->rows,
				static function ( Signature $s ) use ( $revision ): bool {
					return $s->is_linked() && $s->template_revision < $revision;
				}
			);
		};
		$signatures = $this->createMock( SignatureRepository::class );
		$signatures->method( 'count_behind_template' )->willReturnCallback(
			static function ( int $template_id, int $revision ) use ( $behind ): int {
				return count( $behind( $revision ) );
			}
		);
		$signatures->method( 'find_behind_template' )->willReturnCallback(
			static function ( int $template_id, int $revision, int $after_id, int $limit ) use ( $behind ): array {
				return array_map(
					static function ( Signature $s ): Signature {
						return clone $s;
					},
					array_slice( array_values( $behind( $revision ) ), 0, $limit )
				);
			}
		);
		$signatures->method( 'find' )->willReturnCallback(
			function ( int $id ): ?Signature {
				return isset( $this->rows[ $id ] ) ? clone $this->rows[ $id ] : null;
			}
		);
		$signatures->method( 'set_template_revision' )->willReturnCallback(
			function ( int $id, int $revision ): void {
				$this->rows[ $id ]->template_revision = $revision;
			}
		);
		$signatures->method( 'update' )->willReturnCallback(
			function ( int $id, array $data, ?int $expected = null ): ?Signature {
				if ( isset( $this->race[ $id ] ) ) {
					// The owner saves a new bio right before our write.
					$this->rows[ $id ]->json_content = str_replace( 'Bio ' . $id, 'New bio', $this->rows[ $id ]->json_content );
					++$this->rows[ $id ]->revision;
					unset( $this->race[ $id ] );
				}
				if ( null !== $expected && $expected !== $this->rows[ $id ]->revision ) {
					return null;
				}
				$this->writes[ $id ]                    = $data;
				$this->rows[ $id ]->json_content       = $data['json_content'];
				$this->rows[ $id ]->template_revision = $data['template_revision'];
				++$this->rows[ $id ]->revision;
				return clone $this->rows[ $id ];
			}
		);
		$signatures->method( 'detach_all_from_template' )->willReturnCallback(
			function ( int $template_id ): int {
				$this->detached[] = $template_id;
				return 3;
			}
		);

		$templates = $this->createMock( TemplateRepository::class );
		$templates->method( 'find' )->willReturnCallback(
			function (): Template {
				return clone $this->template;
			}
		);

		return new TemplatePropagator( $signatures, $templates );
	}

	public function test_a_broken_chain_is_resumed_but_a_run_that_gets_nowhere_is_not(): void {
		$GLOBALS['wpdb']          = new \Imgsig_Fake_Wpdb();
		$GLOBALS['wpdb']->options = 'wp_options';

		$propagator = $this->propagator( 150 );
		$propagator->propagate( 4 );
		$this->assertSame( 150, $propagator->unfinished()[4]['total'] );

		$this->scheduled = [];
		$propagator->ensure_scheduled();
		$this->assertSame( [], $this->scheduled, 'it has just started' );
		$this->options[ TemplatePropagator::PROGRESS_OPTION ][4]['started_at'] = '2026-01-01 00:00:00';
		$propagator->ensure_scheduled();
		$this->assertCount( 1, $this->scheduled );

		$this->options[ TemplatePropagator::PROGRESS_OPTION ][4]['stalled'] = true;
		$this->scheduled = [];
		$propagator->ensure_scheduled();
		$this->assertSame( [], $propagator->unfinished() );
		$this->assertSame( [], $this->scheduled );
	}

	public function test_small_sets_are_refreshed_in_the_same_request(): void {
		$progress = $this->propagator( 3 )->propagate( 4 );

		$this->assertSame( 'done', $progress['status'] );
		$this->assertSame( 3, $progress['processed'] );
		$this->assertSame( 3, $progress['updated'] );
		$this->assertSame( [], $this->scheduled );

		$schema = json_decode( (string) $this->writes[2]['json_content'], true );
		$index  = TemplateLink::index_blocks( $schema['blocks'] );
		$this->assertArrayNotHasKey( 'old', $index );
		$this->assertSame( '<p>Bio 2</p>', $index['bio']['block']['content'], 'Overrides survive.' );
		$this->assertSame( '2', $schema['variables']['n'], 'Variables survive.' );
		$this->assertSame( 600, $schema['canvas']['width'] );
		// Only the design is written: compiled_at untouched → the row is stale.
		$this->assertSame( [ 'json_content', 'schema_version', 'template_revision' ], array_keys( $this->writes[2] ) );
	}

	public function test_rows_already_matching_the_template_are_left_alone(): void {
		$progress = $this->propagator( 4, 2 )->propagate( 4 );

		$this->assertSame( 'done', $progress['status'] );
		$this->assertSame( 4, $progress['processed'] );
		$this->assertSame( 2, $progress['updated'] );
		$this->assertSame( [ 1, 3 ], array_keys( $this->writes ) );
	}

	public function test_large_sets_run_in_cron_batches_of_100(): void {
		$propagator = $this->propagator( 250 );

		$progress = $propagator->propagate( 4 );
		$this->assertSame( 'queued', $progress['status'] );
		$this->assertSame( 0, $progress['processed'] );
		$this->assertSame( [], $this->writes, 'Nothing is refreshed in the saving request.' );
		$this->assertCount( 1, $this->scheduled );
		$this->assertSame( TemplatePropagator::CRON_HOOK, $this->scheduled[0]['hook'] );
		$this->assertSame( [ 4 ], $this->scheduled[0]['args'] );
		$this->assertSame( [ 4 => 250 ], $propagator->pending() );

		$first = $propagator->run_batch( 4 );
		$this->assertSame( 'running', $first['status'] );
		$this->assertSame( 100, $first['processed'] );
		$this->assertCount( 2, $this->scheduled );

		$propagator->run_batch( '4' );
		$last = $propagator->run_batch( 4 );
		$this->assertSame( 'done', $last['status'] );
		$this->assertSame( 250, $last['processed'] );
		$this->assertSame( 250, $last['updated'] );
		$this->assertCount( 250, $this->writes );
		$this->assertCount( 3, $this->scheduled, 'No batch is scheduled after the last one.' );
		$this->assertSame( $last, $propagator->progress( 4 ) );
		$this->assertSame( [], $propagator->pending() );
	}

	public function test_a_run_never_says_done_while_signatures_are_behind(): void {
		$propagator = $this->propagator( 150 );
		$propagator->propagate( 4 );
		$propagator->run_batch( 4 );

		// The template changes again halfway through: everyone is behind.
		$this->template->revision = 3;
		$this->assertSame( 'queued', $propagator->progress( 4 )['status'] );

		$propagator->propagate( 4 );
		$propagator->run_batch( 4 );
		$last = $propagator->run_batch( 4 );
		$this->assertSame( 'done', $last['status'] );
		foreach ( $this->rows as $row ) {
			$this->assertSame( 3, $row->template_revision );
		}
	}

	public function test_a_save_during_the_run_is_not_undone(): void {
		$propagator = $this->propagator( 2 );
		$this->race = [ 2 => true ];

		$propagator->propagate( 4 );

		$index = TemplateLink::index_blocks( json_decode( $this->rows[2]->json_content, true )['blocks'] );
		$this->assertSame( '<p>New bio</p>', $index['bio']['block']['content'] );
		$this->assertArrayNotHasKey( 'old', $index );
	}

	public function test_a_batch_that_gets_nowhere_is_not_rescheduled(): void {
		$propagator                       = $this->propagator( 150 );
		$this->template->json_content = 'broken';

		$propagator->run_batch( 4 );

		$this->assertSame( [], $this->scheduled );
	}

	public function test_deleting_the_template_detaches_its_signatures(): void {
		Functions\expect( 'wp_clear_scheduled_hook' )->once()->with( TemplatePropagator::CRON_HOOK, [ 4 ] );
		$propagator                                         = $this->propagator( 0 );
		$this->options[ TemplatePropagator::PROGRESS_OPTION ] = [ 4 => [ 'total' => 3 ] ];

		$propagator->on_template_deleted( 4 );

		$this->assertSame( [ 4 ], $this->detached );
		$this->assertNull( $propagator->progress( 4 ) );
	}
}
