<?php
/**
 * JavaScript value semantics.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * The handful of JavaScript conversions the browser compiler relies on.
 *
 * The renderer in this namespace is a port of
 * `assets/editor/src/core/compiler`; both must write the same bytes, so
 * numbers, trimming and "is it empty" follow the original's rules.
 *
 * @since 1.4.0
 */
final class Js {

	/** Characters `String.prototype.trim()` and `\s` cover, for use inside `[…]` with the `u` flag. */
	public const SPACE = '\x{9}-\x{d} \x{a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}';

	/**
	 * `String( value )` for the values a signature can hold. Lists and
	 * objects give an empty string.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value Value.
	 *
	 * @return string
	 */
	public static function text( $value ): string {
		if ( is_string( $value ) ) {
			return $value;
		}
		if ( is_int( $value ) ) {
			return (string) $value;
		}
		if ( is_float( $value ) ) {
			// Not a cast: PHP 7.4 writes the server's decimal separator.
			return (string) preg_replace( '/\.0$/D', '', (string) json_encode( $value ) ); // phpcs:ignore WordPress.WP.AlternativeFunctions.json_encode_json_encode -- a number, not a document.
		}
		if ( is_bool( $value ) ) {
			return $value ? 'true' : 'false';
		}
		return '';
	}

	/**
	 * A number as JavaScript prints it, to two decimals and always with
	 * a point (PHP 7.4 follows the server's locale).
	 *
	 * @since 1.4.0
	 *
	 * @param float $n Number.
	 *
	 * @return string
	 */
	public static function number( float $n ): string {
		$out = number_format( $n, 2, '.', '' );
		$out = rtrim( rtrim( $out, '0' ), '.' );
		return '-0' === $out ? '0' : $out;
	}

	/**
	 * `Number.parseFloat()`: the number a text starts with.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value Text or number.
	 *
	 * @return float|null Null for NaN / Infinity.
	 */
	public static function parse_float( $value ): ?float {
		if ( is_int( $value ) || is_float( $value ) ) {
			return is_finite( (float) $value ) ? (float) $value : null;
		}
		if ( ! is_string( $value ) || 1 !== preg_match( '/^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/i', $value, $m ) ) {
			return null;
		}
		$n = (float) $m[1];
		return is_finite( $n ) ? $n : null;
	}

	/**
	 * `Number( value ) > 0`.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value Text or number.
	 *
	 * @return bool
	 */
	public static function is_positive( $value ): bool {
		if ( is_string( $value ) ) {
			$value = trim( $value );
			return is_numeric( $value ) && (float) $value > 0;
		}
		return ( is_int( $value ) || is_float( $value ) || true === $value ) && (float) $value > 0;
	}

	/**
	 * `Math.round()`: halves go up, also below zero.
	 *
	 * @since 1.4.0
	 *
	 * @param float $n Number.
	 *
	 * @return int
	 */
	public static function round( float $n ): int {
		return (int) floor( $n + 0.5 );
	}

	/**
	 * `text.trim()`.
	 *
	 * @since 1.4.0
	 *
	 * @param string $text UTF-8 text.
	 *
	 * @return string
	 */
	public static function trim( string $text ): string {
		return (string) preg_replace( '/^[' . self::SPACE . ']+|[' . self::SPACE . ']+$/uD', '', $text );
	}

	/**
	 * A field of a decoded object, or null when it isn't there.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed      $data Decoded JSON.
	 * @param string|int ...$path Keys to follow.
	 *
	 * @return mixed
	 */
	public static function get( $data, ...$path ) {
		foreach ( $path as $key ) {
			if ( ! is_array( $data ) || ! isset( $data[ $key ] ) ) {
				return null;
			}
			$data = $data[ $key ];
		}
		return $data;
	}

	/**
	 * A text field of a decoded object; '' when it isn't a text.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed  $data Decoded JSON.
	 * @param string $key  Field.
	 *
	 * @return string
	 */
	public static function str( $data, string $key ): string {
		$value = is_array( $data ) ? ( $data[ $key ] ?? '' ) : '';
		return is_string( $value ) ? $value : '';
	}

	/**
	 * An object field of a decoded object; [] when it isn't one.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed  $data Decoded JSON.
	 * @param string $key  Field.
	 *
	 * @return array<int|string, mixed>
	 */
	public static function map( $data, string $key ): array {
		$value = is_array( $data ) ? ( $data[ $key ] ?? [] ) : [];
		return is_array( $value ) ? $value : [];
	}
}
