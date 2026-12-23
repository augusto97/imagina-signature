<?php
/**
 * Unit tests for the 1.5.1 data migration (template examples stored in
 * signatures).
 *
 * @package ImaginaSignatures\Tests\Unit\Setup
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Setup;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Setup\Migrations\Migration_1_5_1;
use ImaginaSignatures\Setup\SchemaMigrator;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Setup\Migrations\Migration_1_5_1
 * @covers \ImaginaSignatures\Setup\SchemaMigrator
 */
final class Migration151Test extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( 'wp_json_encode' )->alias( 'json_encode' );
		Functions\when( 'get_option' )->justReturn( [] );
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		unset( $GLOBALS['wpdb'] );
		parent::tearDown();
	}

	/**
	 * `$wpdb` double holding one template (id 4) and the given signatures.
	 *
	 * @param array<int, array<string, mixed>> $signatures Rows: id, template_id, json_content.
	 *
	 * @return \wpdb
	 */
	private function database( array $signatures ): \wpdb {
		return new class( $signatures ) extends \wpdb {

			/** @var string */
			public $prefix = 'wp_';

			/** @var array<int, array<string, mixed>> */
			public array $signatures;

			/** @var array<int, array<string, mixed>> */
			public array $updates = [];

			/** @var string[] */
			public array $queries_seen = [];

			/** @var array<int, mixed> */
			private array $args = [];

			/**
			 * @param array<int, array<string, mixed>> $signatures Rows.
			 */
			public function __construct( array $signatures ) {
				$this->signatures = $signatures;
			}

			public function prepare( $query, ...$args ) {
				$this->args           = $args;
				$this->queries_seen[] = $query;
				return $query;
			}

			public function get_results( $query = null, $output = 'OBJECT' ) {
				[ $after, $limit ] = $this->args;
				$rows              = array_filter(
					$this->signatures,
					static function ( array $row ) use ( $after ): bool {
						return $row['id'] > $after && null !== $row['template_id'];
					}
				);
				return array_slice( array_values( $rows ), 0, $limit );
			}

			public function get_var( $query = null, $x = 0, $y = 0 ) {
				return 4 === $this->args[0]
					? json_encode(
						[
							'variables' => [
								'job_title' => 'Directora de Marketing',
								'phone'     => '+34 910 555 210',
								'promo'     => 'Black Friday',
							],
						]
					)
					: null;
			}

			public function update( $table, $data, $where, $format = null, $where_format = null ) {
				$this->updates[ $where['id'] ] = $data;
				return 1;
			}
		};
	}

	/**
	 * @param int                   $id          Row id.
	 * @param int|null              $template_id Template.
	 * @param array<string, string> $variables   Variables.
	 *
	 * @return array<string, mixed>
	 */
	private static function signature( int $id, ?int $template_id, array $variables ): array {
		return [
			'id'           => $id,
			'template_id'  => $template_id,
			'json_content' => (string) json_encode(
				[
					'schema_version' => '1.1',
					'variables'      => (object) $variables,
					'blocks'         => [],
				]
			),
		];
	}

	public function test_drops_examples_and_leaves_everything_else(): void {
		$demo  = [
			'job_title' => 'Directora de Marketing',
			'phone'     => '+34 910 555 210',
			'promo'     => 'Black Friday',
		];
		$wpdb            = $this->database(
			[
				self::signature( 1, 4, $demo ),
				self::signature( 2, 4, [ 'job_title' => 'CTO', 'phone' => '+34 910 555 210' ] ),
				self::signature( 3, 4, [ 'job_title' => 'CTO' ] ),
				self::signature( 4, null, $demo ), // Made from scratch.
				self::signature( 5, 9, $demo ),    // Its template is gone.
				self::signature( 6, 4, [ 'phone' => '+34 910 555 210' ] ),
			]
		);
		$GLOBALS['wpdb'] = $wpdb;

		( new Migration_1_5_1() )->up();

		$this->assertSame( [ 1, 2, 6 ], array_keys( $wpdb->updates ) );
		$variables = static function ( int $id ) use ( $wpdb ): string {
			return (string) json_encode( json_decode( $wpdb->updates[ $id ]['json_content'] )->variables );
		};
		$this->assertSame( '{"promo":"Black Friday"}', $variables( 1 ) );
		$this->assertSame( '{"job_title":"CTO"}', $variables( 2 ) );
		$this->assertSame( '{}', $variables( 6 ) );
		// The compiled HTML has the old values: it must count as outdated.
		$this->assertArrayHasKey( 'updated_at', $wpdb->updates[1] );
	}

	public function test_runs_on_a_table_with_newer_columns(): void {
		$row             = self::signature( 1, 4, [ 'phone' => '+34 910 555 210' ] ) + [ 'column_of_a_later_version' => 'kept' ];
		$wpdb            = $this->database( [ $row ] );
		$GLOBALS['wpdb'] = $wpdb;

		( new Migration_1_5_1() )->up();

		$this->assertSame( [ 'json_content', 'updated_at' ], array_keys( $wpdb->updates[1] ) );
		$this->assertStringNotContainsString( '*', implode( ' ', $wpdb->queries_seen ) );
	}

	public function test_walks_every_batch(): void {
		$rows = [];
		for ( $id = 1; $id <= 230; $id++ ) {
			$rows[] = self::signature( $id, 4, [ 'phone' => '+34 910 555 210' ] );
		}
		$wpdb            = $this->database( $rows );
		$GLOBALS['wpdb'] = $wpdb;

		( new Migration_1_5_1() )->up();

		$this->assertCount( 230, $wpdb->updates );
	}

	public function test_migrator_runs_it(): void {
		$this->assertTrue( version_compare( ( new SchemaMigrator() )->target_version(), '1.5.1', '>=' ) );
	}
}
