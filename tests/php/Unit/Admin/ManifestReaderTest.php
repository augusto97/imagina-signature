<?php
/**
 * Unit tests for finding an entry's stylesheet in Vite's manifest.
 *
 * @package ImaginaSignatures\Tests\Unit\Admin
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Admin;

use ImaginaSignatures\Admin\ManifestReader;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Admin\ManifestReader
 */
final class ManifestReaderTest extends TestCase {

	private const ENTRY = 'assets/editor/src/main.tsx';

	public function test_the_entry_own_stylesheet_wins(): void {
		$manifest = [
			self::ENTRY => [
				'file'    => 'editor.a.js',
				'imports' => [ '_main.js' ],
				'css'     => [ 'editor.a.css' ],
			],
			'_main.js'  => [
				'file' => 'main-b.js',
				'css'  => [ 'main.b.css' ],
			],
		];

		$this->assertSame( 'editor.a.css', ManifestReader::css_in( $manifest, self::ENTRY ) );
	}

	public function test_a_stylesheet_of_a_shared_file_is_found(): void {
		$manifest = [
			self::ENTRY  => [
				'file'    => 'editor.a.js',
				'imports' => [ '_react.js', '_main.js' ],
			],
			'_react.js'  => [ 'file' => 'react-c.js' ],
			// The two files import each other: the search has to end.
			'_main.js'   => [
				'file'    => 'main-b.js',
				'imports' => [ '_react.js', '_shared.js' ],
			],
			'_shared.js' => [
				'file'    => 'shared-d.js',
				'imports' => [ '_main.js' ],
				'css'     => [ 'main.b.css' ],
			],
		];

		$this->assertSame( 'main.b.css', ManifestReader::css_in( $manifest, self::ENTRY ) );
	}

	public function test_no_stylesheet_is_an_empty_string(): void {
		$manifest = [
			self::ENTRY => [
				'file'    => 'editor.a.js',
				'imports' => [ '_gone.js' ],
			],
		];

		$this->assertSame( '', ManifestReader::css_in( $manifest, self::ENTRY ) );
		$this->assertSame( '', ManifestReader::css_in( $manifest, 'unknown.tsx' ) );
	}

	public function test_every_entry_of_the_shipped_build_has_a_script_and_a_stylesheet(): void {
		$path = dirname( __DIR__, 4 ) . '/build/.vite/manifest.json';
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents
		$manifest = json_decode( (string) file_get_contents( $path ), true );
		$this->assertIsArray( $manifest );

		foreach ( [ self::ENTRY, 'assets/admin/src/main.tsx' ] as $entry ) {
			$this->assertFileExists( dirname( $path, 2 ) . '/' . $manifest[ $entry ]['file'] );
			$css = ManifestReader::css_in( $manifest, $entry );
			$this->assertNotSame( '', $css );
			$this->assertFileExists( dirname( $path, 2 ) . '/' . $css );
		}
	}
}
