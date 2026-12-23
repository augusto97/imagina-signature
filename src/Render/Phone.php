<?php
/**
 * Phone numbers as people type them.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/phone.ts`: the number behind a `tel:` or
 * `wa.me` link. The visible text always stays as typed.
 *
 * @since 1.4.0
 */
final class Phone {

	/** Extension marker followed by its digits. */
	private const EXTENSION = '/(^|[\s\d.,;:()-])(?:extension|extensión|ext|x|interno|int|anexo|anx|ramal|poste|durchwahl|dw|#)\.?:?\s*\d/iu';

	/** Text between two numbers: "/", ",", ";", "|", "·" or a word. */
	private const SEPARATOR = '/\s*(?:[\/,;|·•]|\s(?:o|or|ou|oder|y|e|and|und|et)\s)\s*/iu';

	/** Fewer digits than this is part of a number, not one of its own. */
	private const MIN_DIGITS = 7;

	/**
	 * Digits to dial, with the leading `+`; '' when there is no number.
	 *
	 * @since 1.4.0
	 *
	 * @param string $value Typed number.
	 *
	 * @return string
	 */
	public static function dial( string $value ): string {
		$number = self::first( $value );
		if ( '' === $number ) {
			return '';
		}
		if ( 1 === preg_match( '/^(?:\+|00)/', (string) preg_replace( '/[^0-9+]/', '', $number ) ) ) {
			$number = (string) preg_replace( '/\(\s*0\s*\)/', ' ', $number );
		}
		$compact = (string) preg_replace( '/[^0-9+]/', '', $number );
		return ( '+' === ( $compact[0] ?? '' ) ? '+' : '' ) . str_replace( '+', '', $compact );
	}

	/**
	 * Digits for `https://wa.me/`: no `+`, no `00`.
	 *
	 * @since 1.4.0
	 *
	 * @param string $value Typed number.
	 *
	 * @return string
	 */
	public static function whatsapp( string $value ): string {
		return (string) preg_replace( [ '/^\+/', '/^00/' ], '', self::dial( $value ) );
	}

	/**
	 * The first number, without its extension, as typed.
	 *
	 * @param string $value Typed text.
	 *
	 * @return string
	 */
	private static function first( string $value ): string {
		$text = $value;
		if ( 1 === preg_match( self::EXTENSION, $text, $m, PREG_OFFSET_CAPTURE ) ) {
			$text = substr( $text, 0, $m[0][1] + strlen( $m[1][0] ) );
		}
		if ( 0 === self::digits( $text ) ) {
			return '';
		}
		$first = '';
		foreach ( (array) preg_split( self::SEPARATOR, $text ) as $part ) {
			$first .= ( '' === $first ? '' : ' ' ) . $part;
			if ( self::digits( $first ) >= self::MIN_DIGITS ) {
				break;
			}
		}
		return $first;
	}

	/**
	 * How many digits a text has.
	 *
	 * @param string $text Text.
	 *
	 * @return int
	 */
	private static function digits( string $text ): int {
		return strlen( (string) preg_replace( '/[^0-9]/', '', $text ) );
	}
}
