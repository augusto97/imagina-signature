<?php
/**
 * Atomic option lock.
 *
 * @package ImaginaSignatures\Tests\Unit\Core
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Core;

use ImaginaSignatures\Core\WorkLock;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Core\WorkLock
 */
final class WorkLockTest extends TestCase {

	/** @var object Options table in memory. */
	private $db;

	protected function setUp(): void {
		parent::setUp();
		$this->db        = new class() extends \wpdb {
			/** @var array<string, string> */
			public array $table = [];
			/** @var string */
			public $options = 'wp_options';
			/** @var array<int, mixed> */
			private array $args = [];

			public function prepare( $query, ...$args ) {
				$this->args = $args;
				return $query;
			}

			public function esc_like( $text ) {
				return $text;
			}

			public function query( $query ) {
				if ( 0 === strpos( $query, 'INSERT IGNORE' ) ) {
					[ $name, $value ] = $this->args;
					if ( isset( $this->table[ $name ] ) ) {
						return 0;
					}
					$this->table[ $name ] = $value;
					return 1;
				}
				if ( 0 === strpos( $query, 'UPDATE' ) ) {
					[ $value, $name, $expected ] = $this->args;
					if ( ( $this->table[ $name ] ?? null ) !== $expected ) {
						return 0;
					}
					$this->table[ $name ] = $value;
					return 1;
				}
				[ $name, $like ] = $this->args;
				if ( isset( $this->table[ $name ] ) && substr( $this->table[ $name ], 1 - strlen( $like ) ) === substr( $like, 1 ) ) {
					unset( $this->table[ $name ] );
					return 1;
				}
				return 0;
			}

			public function get_var( $query = null ) {
				return $this->table[ $this->args[0] ] ?? null;
			}
		};
		$GLOBALS['wpdb'] = $this->db;
	}

	protected function tearDown(): void {
		unset( $GLOBALS['wpdb'] );
		parent::tearDown();
	}

	public function test_only_one_holder_at_a_time(): void {
		$token = WorkLock::acquire( 'work', 60 );

		$this->assertNotSame( '', $token );
		$this->assertTrue( WorkLock::is_held( 'work' ) );
		$this->assertSame( '', WorkLock::acquire( 'work', 60 ) );
		$this->assertNotSame( '', WorkLock::acquire( 'other', 60 ) );

		WorkLock::release( 'work', $token );
		$this->assertFalse( WorkLock::is_held( 'work' ) );
		$this->assertNotSame( '', WorkLock::acquire( 'work', 60 ) );
	}

	public function test_an_abandoned_lock_expires_and_its_old_owner_cannot_release_the_new_one(): void {
		$this->db->table['imgsig_lock_work'] = ( time() - 1 ) . ':dead';

		$this->assertFalse( WorkLock::is_held( 'work' ) );
		$this->assertNotSame( '', WorkLock::acquire( 'work', 60 ) );
		WorkLock::release( 'work', 'dead' );
		$this->assertTrue( WorkLock::is_held( 'work' ) );
	}

	public function test_run_releases_even_when_the_work_throws(): void {
		try {
			WorkLock::run(
				'work',
				60,
				static function (): void {
					throw new \RuntimeException( 'boom' );
				}
			);
			$this->fail( 'The exception must reach the caller.' );
		} catch ( \RuntimeException $e ) {
			$this->assertSame( 'boom', $e->getMessage() );
		}
		$this->assertFalse( WorkLock::is_held( 'work' ) );

		WorkLock::acquire( 'work', 60 );
		$ran = false;
		$this->assertFalse(
			WorkLock::run(
				'work',
				60,
				static function () use ( &$ran ): void {
					$ran = true;
				}
			)
		);
		$this->assertFalse( $ran );
	}
}
