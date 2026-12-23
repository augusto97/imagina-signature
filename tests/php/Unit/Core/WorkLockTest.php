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

require_once dirname( __DIR__, 2 ) . '/fixtures/lock-wpdb.php';

/**
 * @covers \ImaginaSignatures\Core\WorkLock
 */
final class WorkLockTest extends TestCase {

	/** @var \Imgsig_Lock_Wpdb Options table in memory. */
	private \Imgsig_Lock_Wpdb $db;

	protected function setUp(): void {
		parent::setUp();
		$this->db        = new \Imgsig_Lock_Wpdb();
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
