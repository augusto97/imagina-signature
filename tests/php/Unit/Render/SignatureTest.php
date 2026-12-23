<?php
/**
 * Whole signatures come out exactly as from the editor.
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Render;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Render\Block\Button;
use ImaginaSignatures\Render\HostedFiles;
use ImaginaSignatures\Render\Signature;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Render\Signature
 * @covers \ImaginaSignatures\Render\Blocks
 * @covers \ImaginaSignatures\Render\Box
 * @covers \ImaginaSignatures\Render\PlainText
 * @covers \ImaginaSignatures\Render\Typography
 * @covers \ImaginaSignatures\Render\Block\Button
 * @covers \ImaginaSignatures\Render\Block\ContactRow
 * @covers \ImaginaSignatures\Render\Block\Container
 * @covers \ImaginaSignatures\Render\Block\Picture
 * @covers \ImaginaSignatures\Render\Block\QrPicture
 * @covers \ImaginaSignatures\Render\Block\Rule
 * @covers \ImaginaSignatures\Render\Block\SocialIcons
 * @covers \ImaginaSignatures\Render\Block\Text
 */
final class SignatureTest extends TestCase {

	private const ROOT = __DIR__ . '/../../../..';

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\stubTranslationFunctions();
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * Reads a fixture.
	 *
	 * @return array<int|string, mixed>
	 */
	private static function fixture( string $name ): array {
		return json_decode( (string) file_get_contents( self::ROOT . '/tests/fixtures/render/' . $name . '.json' ), true );
	}

	/**
	 * Renders a design for one of the people of a fixture.
	 *
	 * @param array<string, mixed> $design Design.
	 * @param array<string, mixed> $person Inputs, as the editor gets them.
	 *
	 * @return array{html: string, text: string}
	 */
	public static function render( array $design, array $person ): array {
		$files = new class() implements HostedFiles {
			public function qr_code( string $data, int $size, string $dark, string $background ): string {
				return 'https://files.test/qr.png';
			}
			public function contact_card( string $card, string $name ): string {
				return 'https://files.test/card.vcf';
			}
		};
		return Signature::render( $design, $person + [ 'locale' => $person['signatureLocale'] ], 'https://acme.test/wp-content/plugins/imagina-signatures/', $files );
	}

	public function test_shipped_templates(): void {
		$fixture = self::fixture( 'templates' );
		$wrong   = [];
		foreach ( $fixture['templates'] as [ $slug, $person, $html, $text ] ) {
			$raw = json_decode( (string) file_get_contents( self::ROOT . "/templates/$slug.json" ), true );
			$out = self::render( $raw['json_content'] ?? $raw, $fixture['people'][ $person ] );
			if ( hash( 'sha256', $out['html'] ) !== $html ) {
				$wrong[] = "$slug $person html";
			}
			if ( hash( 'sha256', $out['text'] ) !== $text ) {
				$wrong[] = "$slug $person text";
			}
		}
		$this->assertSame( [], $wrong );
		$this->assertGreaterThan( 150, count( $fixture['templates'] ) );
	}

	public function test_hand_made_designs(): void {
		$fixture = self::fixture( 'designs' );
		foreach ( $fixture['designs'] as $case ) {
			$out = self::render( $case['design'], $fixture['people'][ $case['person'] ] );
			$this->assertSame( $case['html'], $out['html'], $case['name'] . ' ' . $case['person'] );
			$this->assertSame( $case['text'], $out['text'], $case['name'] . ' ' . $case['person'] );
		}
	}

	public function test_contact_cards(): void {
		foreach ( self::fixture( 'cards' ) as [ $card, $expected ] ) {
			$this->assertSame( $expected, Button::vcard( $card ) );
		}
	}
}
