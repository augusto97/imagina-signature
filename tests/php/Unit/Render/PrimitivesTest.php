<?php
/**
 * The server's building blocks write the same bytes as the editor's.
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Render;

use ImaginaSignatures\Render\Css;
use ImaginaSignatures\Render\Minifier;
use ImaginaSignatures\Render\OutlookFixes;
use ImaginaSignatures\Render\RichText;
use ImaginaSignatures\Render\Urls;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Render\Css
 * @covers \ImaginaSignatures\Render\Html
 * @covers \ImaginaSignatures\Render\Js
 * @covers \ImaginaSignatures\Render\Minifier
 * @covers \ImaginaSignatures\Render\OutlookFixes
 * @covers \ImaginaSignatures\Render\RichText
 * @covers \ImaginaSignatures\Render\Urls
 */
final class PrimitivesTest extends TestCase {

	/**
	 * Cases written by tests/js/render/primitives.test.ts.
	 *
	 * @return array<string, array{0: string, 1: mixed, 2: string}>
	 */
	public function cases(): array {
		$out = [];
		foreach ( json_decode( (string) file_get_contents( __DIR__ . '/../../../fixtures/render/primitives.json' ), true ) as $name => $cases ) {
			foreach ( $cases as $i => $case ) {
				$out[ $name . ' ' . $i . ' ' . substr( (string) json_encode( $case[0] ), 0, 60 ) ] = [ $name, $case[0], $case[1] ];
			}
		}
		return $out;
	}

	/**
	 * @dataProvider cases
	 *
	 * @param mixed $input Raw value.
	 */
	public function test_same_as_the_editor( string $name, $input, string $expected ): void {
		switch ( $name ) {
			case 'css_value':
				$actual = Css::value( $input );
				break;
			case 'color':
				$actual = Css::color( $input, 'none' );
				break;
			case 'px':
				$actual = Css::px( $input, 0, 400, 7 );
				break;
			case 'int_px':
				$actual = (string) Css::int_px( $input, 1, 400, 7 );
				break;
			case 'rich_text':
				$actual = RichText::sanitize( $input );
				break;
			case 'rich_text_links':
				$actual = RichText::sanitize( $input, '#0A5' );
				break;
			case 'line_heights':
				$actual = OutlookFixes::normalize_line_heights( $input );
				break;
			case 'minify':
				$actual = Minifier::minify( $input );
				break;
			case 'urls':
				$actual = Urls::enforce( $input );
				break;
			default:
				$actual = Css::$name( $input );
		}
		$this->assertSame( $expected, $actual );
	}
}
