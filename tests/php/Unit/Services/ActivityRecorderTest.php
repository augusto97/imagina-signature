<?php
/**
 * What the activity log keeps.
 *
 * @package ImaginaSignatures\Tests\Unit\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Services;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Deployment\Gmail\PushResult;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Services\ActivityRecorder;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Services\ActivityRecorder
 * @covers \ImaginaSignatures\Services\ActivityLog
 */
final class ActivityRecorderTest extends TestCase {

	/** @var object Activity table in memory. */
	private $db;

	private ActivityRecorder $recorder;

	private int $user = 1;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( 'wp_json_encode' )->alias( 'json_encode' );
		Functions\when( 'sanitize_key' )->returnArg( 1 );
		Functions\when( 'get_current_user_id' )->alias(
			function (): int {
				return $this->user;
			}
		);
		$this->db        = new class() extends \Imgsig_Fake_Wpdb {
			/** @var array<int, array<string, mixed>> */
			public array $log = [];
			/** @var array<int, mixed> */
			private array $args = [];

			public function prepare( $query, ...$args ) {
				$this->args = $args;
				return $query;
			}

			public function suppress_errors( $suppress = true ) {
				return false;
			}

			public function insert( $table, $data, $format = null ) {
				$this->log[] = $data + [ 'id' => count( $this->log ) + 1 ];
				return 1;
			}

			public function get_row( $query = null, $output = OBJECT, $y = 0 ) {
				[ $actor, $action, $object, $since ] = $this->args;
				foreach ( array_reverse( $this->log ) as $row ) {
					if ( $row['actor_id'] === $actor && $row['action'] === $action && $row['object_id'] === $object && $row['created_at'] >= $since ) {
						return $row;
					}
				}
				return null;
			}

			public function update( $table, $data, $where, $format = null, $where_format = null ) {
				$this->log[ $where['id'] - 1 ] = $data + $this->log[ $where['id'] - 1 ];
				return 1;
			}
		};
		$GLOBALS['wpdb'] = $this->db;

		$templates = $this->createMock( TemplateRepository::class );
		$templates->method( 'names_by_ids' )->willReturn( [ 9 => 'Corporate' ] );
		$this->recorder = new ActivityRecorder( $this->createMock( SignatureRepository::class ), $templates );
	}

	protected function tearDown(): void {
		unset( $GLOBALS['wpdb'] );
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * @return array<int, array{0: string, 1: int, 2: int, 3: mixed}> action, actor, subject, context.
	 */
	private function log(): array {
		return array_map(
			static function ( array $row ): array {
				return [ $row['action'], $row['actor_id'], $row['subject_id'], json_decode( (string) $row['context'], true ) ];
			},
			$this->db->log
		);
	}

	private static function signature( string $json = '{"secret":"design"}' ): Signature {
		return Signature::from_row( [ 'id' => 30, 'user_id' => 7, 'name' => 'Work', 'json_content' => $json ] );
	}

	public function test_autosaves_on_behalf_are_one_entry_per_ten_minutes(): void {
		for ( $i = 0; $i < 5; $i++ ) {
			$this->recorder->on_edited_on_behalf( self::signature(), 1 );
		}
		$this->assertSame( [ [ 'signature.edited_on_behalf', 1, 7, [ 'name' => 'Work' ] ] ], $this->log() );

		$this->db->log[0]['created_at'] = gmdate( 'Y-m-d H:i:s', time() - 700 );
		$this->recorder->on_edited_on_behalf( self::signature(), 1 );
		$this->recorder->on_edited_on_behalf( self::signature(), 2 );
		$this->assertCount( 3, $this->db->log );
	}

	public function test_batches_of_a_push_are_added_up_with_their_reasons(): void {
		foreach ( [ [ 7, PushResult::PUSHED ], [ 8, PushResult::NOT_READY ], [ 9, PushResult::UP_TO_DATE ] ] as [ $user, $status ] ) {
			$this->recorder->on_gmail_push( new PushResult( $user, $status, 'about ana@acme.co' ) );
		}
		$this->recorder->flush_pushes();
		foreach ( [ 10, 11 ] as $user ) {
			$this->recorder->on_gmail_push( new PushResult( $user, PushResult::NOT_READY, '' ) );
		}
		$this->recorder->flush_pushes();

		$this->assertSame(
			[ [ 'gmail.pushed', 1, 0, [ 'pushed' => 1, 'failed' => 0, 'skipped' => 3, 'reasons' => [ 'not_ready' => 3 ] ] ] ],
			$this->log()
		);
	}

	public function test_a_push_that_changed_nothing_is_not_news(): void {
		$this->recorder->on_gmail_push( new PushResult( 7, PushResult::UP_TO_DATE, '' ) );
		$this->recorder->flush_pushes();
		$this->assertSame( [], $this->db->log );
	}

	public function test_only_which_settings_changed_is_kept(): void {
		$secret = 'BEGIN PRIVATE KEY';
		$this->recorder->on_gmail_settings_changed(
			[ 'configured' => true, 'client_email' => 'a@x', 'private_key_id' => 'k1', 'domains' => [ 'a.co' ], 'auto_push' => false ],
			[ 'configured' => true, 'client_email' => 'a@x', 'private_key_id' => $secret, 'domains' => [ 'secret-domain.co' ], 'auto_push' => true ]
		);
		$stored = json_encode( $this->db->log );
		$this->assertNotSame( '[]', $stored );
		$this->assertStringNotContainsString( $secret, (string) $stored );
		$this->assertStringNotContainsString( 'secret-domain', (string) $stored );
	}

	public function test_a_template_change_says_whether_the_design_changed(): void {
		$before = Template::from_row( [ 'id' => 9, 'name' => 'Corporate', 'json_content' => '{"a":1}' ] );
		$this->recorder->on_template_updated( Template::from_row( [ 'id' => 9, 'name' => 'Corporate', 'json_content' => '{"a":2}' ] ), $before );
		$this->recorder->on_template_updated( Template::from_row( [ 'id' => 9, 'name' => 'Company', 'json_content' => '{"a":1}' ] ), $before );
		$this->recorder->on_template_updated( clone $before, $before );

		$this->assertSame( [ 'template.design_changed', 'template.updated' ], array_column( $this->db->log, 'action' ) );
		$this->assertStringNotContainsString( '"a"', (string) json_encode( $this->db->log ) );
	}

	public function test_assigning_in_chunks_is_one_entry(): void {
		$this->recorder->on_template_assigned( 9, range( 1, 50 ), 'linked', [ 'created' => 48, 'updated' => 1, 'skipped' => 1, 'failed' => 0 ] );
		$this->recorder->on_template_assigned( 9, [ 51 ], 'linked', [ 'created' => 1 ] );

		$this->assertSame(
			[ [ 'template.assigned', 1, 0, [ 'name' => 'Corporate', 'mode' => 'linked', 'done' => 50, 'skipped' => 1, 'failed' => 0 ] ] ],
			$this->log()
		);
	}

	public function test_a_background_failure_keeps_the_task_but_not_the_message(): void {
		$this->recorder->on_background_failed( 'gmail_push' );
		$this->recorder->on_background_failed( 'gmail_push' );
		$this->assertSame( [ [ 'background.failed', 0, 0, [ 'task' => 'gmail_push' ] ] ], $this->log() );
	}
}
