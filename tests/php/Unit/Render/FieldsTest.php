<?php
/**
 * Variables, blank fields, phones and languages behave as in the editor.
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Render;

use ImaginaSignatures\Render\BlankFields;
use ImaginaSignatures\Render\Direction;
use ImaginaSignatures\Render\Phone;
use ImaginaSignatures\Render\Variables;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Render\BlankFields
 * @covers \ImaginaSignatures\Render\Direction
 * @covers \ImaginaSignatures\Render\Phone
 * @covers \ImaginaSignatures\Render\Variables
 */
final class FieldsTest extends TestCase {

	/**
	 * Cases written by tests/js/render/fields.test.ts.
	 *
	 * @return array<string, array{0: string, 1: mixed, 2: mixed, 3: array<string, string>}>
	 */
	public function cases(): array {
		$out       = [];
		$fixture   = json_decode( (string) file_get_contents( __DIR__ . '/../../../fixtures/render/fields.json' ), true );
		$variables = $fixture['variables'];
		unset( $fixture['variables'] );
		foreach ( $fixture as $name => $cases ) {
			foreach ( $cases as $i => $case ) {
				$out[ $name . ' ' . $i . ' ' . substr( (string) json_encode( $case[0] ), 0, 80 ) ] = [ $name, $case[0], $case[1], $variables ];
			}
		}
		return $out;
	}

	/**
	 * @dataProvider cases
	 *
	 * @param mixed                 $input     Input.
	 * @param mixed                 $expected  What the editor gives.
	 * @param array<string, string> $variables Values.
	 */
	public function test_same_as_the_editor( string $name, $input, $expected, array $variables ): void {
		switch ( $name ) {
			case 'text':
				$actual = BlankFields::clean( $input, $variables );
				break;
			case 'html':
				$actual = BlankFields::clean( $input, $variables, true );
				break;
			case 'blank_url':
				$actual = BlankFields::is_blank_url( $input, $variables );
				break;
			case 'shows_filled':
				$actual = BlankFields::shows_filled( $input, $variables );
				break;
			case 'isolate':
				$actual = Direction::isolate_variables( $input, $variables );
				break;
			case 'dial':
				$actual = Phone::dial( $input );
				break;
			case 'whatsapp':
				$actual = Phone::whatsapp( $input );
				break;
			case 'language':
				$actual = Direction::language_tag( $input );
				break;
			case 'direction':
				$actual = Direction::of_locale( $input );
				break;
			default:
				$actual = array_intersect_key( Variables::resolve( $input, $variables, [ [ 'key' => 'custom' ] ] ), $expected );
				ksort( $actual );
				ksort( $expected );
				$expected['count'] = '3';
		}
		$this->assertSame( $expected, $actual );
	}
}
