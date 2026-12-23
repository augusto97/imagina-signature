<?php
/**
 * Every hook the plugin fires is in the catalogue developers read.
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Core;

use ImaginaSignatures\Hooks\Actions;
use ImaginaSignatures\Hooks\Filters;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Hooks\Actions
 * @covers \ImaginaSignatures\Hooks\Filters
 */
final class HooksCatalogueTest extends TestCase {

	public function test_every_hook_is_documented_and_every_documented_hook_exists(): void {
		$fired = [
			'do_action'     => [],
			'apply_filters' => [],
		];
		$files = new \RecursiveIteratorIterator( new \RecursiveDirectoryIterator( dirname( __DIR__, 4 ) . '/src', \FilesystemIterator::SKIP_DOTS ) );
		foreach ( $files as $file ) {
			preg_match_all( "/(do_action|apply_filters)\(\s*(?:'(imgsig\/[^']+)'|(?:Actions|Filters)::(\w+))/", (string) file_get_contents( (string) $file ), $found, PREG_SET_ORDER );
			foreach ( $found as $hook ) {
				$name = '' !== $hook[2] ? $hook[2] : constant( ( 'do_action' === $hook[1] ? Actions::class : Filters::class ) . '::' . $hook[3] );

				$fired[ $hook[1] ][ $name ] = $name;
			}
		}

		foreach ( [
			'do_action'     => Actions::class,
			'apply_filters' => Filters::class,
		] as $function => $catalogue ) {
			$documented = array_values( ( new \ReflectionClass( $catalogue ) )->getConstants() );
			$used       = array_values( $fired[ $function ] );
			sort( $documented );
			sort( $used );
			$this->assertSame( $used, $documented, $catalogue );
		}
	}
}
