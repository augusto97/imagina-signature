<?php
declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Core;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Admin\SystemStatus;
use ImaginaSignatures\Core\BackgroundWork;
use PHPUnit\Framework\TestCase;

/**
 * What the status page calls the work that is waiting.
 *
 * @covers \ImaginaSignatures\Admin\SystemStatus
 */
final class QueueLabelTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( '__' )->returnArg( 1 );
		Functions\when( '_n' )->alias( static fn( string $one, string $many, int $count ): string => 1 === $count ? $one : $many );
		Functions\when( 'number_format_i18n' )->alias( static fn( $number ): string => number_format( (float) $number ) );
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	public function test_people_waiting_for_the_template_of_their_group_are_counted(): void {
		$label = new \ReflectionMethod( SystemStatus::class, 'queue_label' );
		$label->setAccessible( true );

		$this->assertSame( '1 person to get the template of their group', $label->invoke( null, BackgroundWork::KIND_GROUPS, 1 ) );
		$this->assertSame( '1,250 people to get the template of their group', $label->invoke( null, BackgroundWork::KIND_GROUPS, 1250 ) );
		$this->assertSame( '', $label->invoke( null, 'unknown', 3 ) );
	}
}
