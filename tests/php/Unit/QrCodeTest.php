<?php
/**
 * The server draws the same QR codes as the editor.
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit;

use ImaginaSignatures\Render\Color;
use ImaginaSignatures\Render\QrCode;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Render\QrCode
 * @covers \ImaginaSignatures\Render\Color
 */
final class QrCodeTest extends TestCase {

	/**
	 * Codes made with `qrcode-generator` (UTF-8, level M, automatic size).
	 *
	 * @return array<string, array{0: string, 1: int, 2: string}>
	 */
	public function library_codes(): array {
		$cases = [];
		foreach ( json_decode( (string) file_get_contents( __DIR__ . '/../../fixtures/qr-codes.json' ), true ) as $row ) {
			$text                  = 1 === preg_match( '/^x\*(\d+)$/', $row['text'], $m ) ? str_repeat( 'x', (int) $m[1] ) : $row['text'];
			$cases[ $row['text'] ] = [ $text, $row['modules'], $row['sha1'] ];
		}
		return $cases;
	}

	/**
	 * @dataProvider library_codes
	 */
	public function test_same_modules_as_the_editor( string $text, int $modules, string $sha1 ): void {
		$rows = QrCode::matrix( $text );
		$this->assertNotNull( $rows );
		$this->assertCount( $modules, $rows );
		$lines = array_map(
			static function ( array $row ): string {
				return implode( '', array_map( 'intval', $row ) );
			},
			$rows
		);
		$this->assertSame( $sha1, sha1( implode( "\n", $lines ) ) );
	}

	public function test_nothing_to_encode_or_too_much(): void {
		$this->assertNull( QrCode::matrix( '' ) );
		$this->assertNull( QrCode::matrix( str_repeat( 'x', 2332 ) ) );
		$this->assertNull( QrCode::png( '', 240 ) );
	}

	public function test_png_pixels_match_the_code(): void {
		$image = QrCode::png( 'https://example.com', 240, '#0a5', 'rgb(250, 250, 240)' );
		$this->assertNotNull( $image );
		// 25 modules plus the quiet zone, 8 px each.
		$this->assertSame( 216, $image['size'] );
		$this->assertSame( [ 216, 216, IMAGETYPE_PNG ], array_slice( (array) getimagesizefromstring( $image['png'] ), 0, 3 ) );
		$this->assertLessThan( 1500, strlen( $image['png'] ) );

		if ( ! function_exists( 'imagecreatefromstring' ) ) {
			$this->markTestSkipped( 'GD is only needed to read the picture back.' );
		}
		$gd = imagecreatefromstring( $image['png'] );
		$this->assertNotFalse( $gd );
		$rows = (array) QrCode::matrix( 'https://example.com' );
		foreach ( $rows as $r => $row ) {
			foreach ( $row as $c => $dark ) {
				$pixel = imagecolorsforindex( $gd, (int) imagecolorat( $gd, 8 + $c * 8 + 7, 8 + $r * 8 ) );
				$this->assertSame( $dark ? [ 0, 170, 85 ] : [ 250, 250, 240 ], [ $pixel['red'], $pixel['green'], $pixel['blue'] ] );
			}
		}
	}

	public function test_colours(): void {
		$this->assertSame( 0.0, Color::parse( 'transparent' )['a'] );
		$this->assertSame( [ 'r' => 255.0, 'g' => 165.0, 'b' => 0.0, 'a' => 1.0 ], Color::parse( ' Orange !important ' ) );
		$this->assertSame( [ 'r' => 17.0, 'g' => 34.0, 'b' => 51.0, 'a' => 1.0 ], Color::parse( '#123' ) );
		$this->assertSame( [ 'r' => 255.0, 'g' => 0.0, 'b' => 10.0, 'a' => 0.5 ], Color::parse( 'rgba(300, 0%, 10 / 50%)' ) );
		$this->assertNull( Color::parse( 'url(x)' ) );
		$this->assertNull( Color::parse( '#12345' ) );
	}
}
