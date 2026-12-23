<?php
/**
 * Serialiser for every value that enters the email HTML.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/css.ts`: escapes and validates schema values so
 * none of them can break out of an attribute, a declaration or a rule.
 *
 * Rules of thumb: text and attributes → {@see Css::attr()}, declaration
 * lists → {@see Css::style()}, colours → {@see Css::color()}, fonts →
 * {@see Css::font_stack()}, lengths → {@see Css::px()}.
 *
 * @since 1.4.0
 */
final class Css {

	private const NAMED_COLORS = [ 'transparent', 'black', 'white', 'red', 'green', 'blue', 'gray', 'grey', 'silver', 'navy', 'maroon', 'orange', 'purple', 'teal', 'yellow', 'olive', 'lime', 'aqua', 'fuchsia' ];

	private const GENERIC_FAMILIES = [ 'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui' ];

	/** Values that must never reach a style attribute, whatever else they contain. */
	private const FORBIDDEN = '/expression\s*\(|url\s*\(|javascript\s*:|vbscript\s*:|@import|behavior\s*:|-moz-binding/i';

	/**
	 * A single CSS value that can sit inside a double-quoted `style`.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value Raw value.
	 *
	 * @return string '' when it is empty or forbidden.
	 */
	public static function value( $value ): string {
		$text    = is_float( $value ) ? Js::number( $value ) : Js::text( $value );
		$cleaned = str_replace( [ '"', '/*', '*/' ], [ "'", '', '' ], $text );
		$cleaned = Js::trim( (string) preg_replace( '/[;{}<>\\\\&]|\p{Cc}/u', '', $cleaned ) );
		return 1 === preg_match( self::FORBIDDEN, $cleaned ) ? '' : $cleaned;
	}

	/**
	 * A colour that is safe to ship, or the fallback.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed  $value    Raw value.
	 * @param string $fallback Returned when it isn't a known colour.
	 *
	 * @return string
	 */
	public static function color( $value, string $fallback = '#000000' ): string {
		return self::parse_color( $value ) ?? $fallback;
	}

	/**
	 * Like {@see Css::color()}, null when it isn't a known colour.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value Raw value.
	 *
	 * @return string|null
	 */
	public static function parse_color( $value ): ?string {
		if ( ! is_string( $value ) ) {
			return null;
		}
		$v = Js::trim( $value );
		if ( 1 === preg_match( '/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/iD', $v ) ) {
			return strtolower( $v );
		}
		$channel = '\s*\d{1,3}(?:\.\d+)?%?\s*';
		if ( 1 === preg_match( "/^rgba?\\({$channel},{$channel},{$channel}(?:,\\s*(?:0|1|0?\\.\\d+|\\d{1,3}%)\\s*)?\\)$/iD", $v ) ) {
			return (string) preg_replace( '/\s+/', '', $v );
		}
		$lower = strtolower( $v );
		return in_array( $lower, self::NAMED_COLORS, true ) ? $lower : null;
	}

	/**
	 * ` bgcolor="#rrggbb"` (leading space), or '' when the colour can't
	 * be written in the legacy attribute.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value Raw colour.
	 *
	 * @return string
	 */
	public static function bgcolor( $value ): string {
		$c = self::legacy_color( $value );
		return null === $c ? '' : ' bgcolor="' . $c . '"';
	}

	/**
	 * The colour as `#rrggbb` when it is plain hex.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value Raw colour.
	 *
	 * @return string|null
	 */
	public static function legacy_color( $value ): ?string {
		$c = (string) self::parse_color( $value );
		if ( 1 === preg_match( '/^#([0-9a-f])([0-9a-f])([0-9a-f])$/D', $c, $m ) ) {
			return '#' . $m[1] . $m[1] . $m[2] . $m[2] . $m[3] . $m[3];
		}
		return 1 === preg_match( '/^#[0-9a-f]{6}$/D', $c ) ? $c : null;
	}

	/**
	 * A `font-family` list with single-quoted names.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed  $value    Raw stack.
	 * @param string $fallback Used when no family is valid.
	 *
	 * @return string
	 */
	public static function font_stack( $value, string $fallback = 'Arial, sans-serif' ): string {
		if ( ! is_string( $value ) ) {
			return $fallback;
		}
		$families = [];
		foreach ( explode( ',', $value ) as $part ) {
			$name = Js::trim( (string) preg_replace( '/^[\'"]+|[\'"]+$/D', '', Js::trim( $part ) ) );
			if ( 1 !== preg_match( '/^[\p{L}\p{N} _.-]+$/uD', $name ) ) {
				continue;
			}
			if ( in_array( strtolower( $name ), self::GENERIC_FAMILIES, true ) ) {
				$families[] = strtolower( $name );
			} else {
				$families[] = false !== strpos( $name, ' ' ) ? "'" . $name . "'" : $name;
			}
		}
		return [] === $families ? $fallback : implode( ', ', $families );
	}

	/**
	 * Attribute and text escaping.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value Raw value.
	 *
	 * @return string
	 */
	public static function attr( $value ): string {
		return str_replace( [ '&', '<', '>', '"', "'" ], [ '&amp;', '&lt;', '&gt;', '&quot;', '&#39;' ], Js::text( $value ) );
	}

	/**
	 * A number between two limits, to two decimals.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value    Raw value.
	 * @param float $min      Smallest.
	 * @param float $max      Largest.
	 * @param float $fallback Used when it isn't a number.
	 *
	 * @return float
	 */
	public static function num( $value, float $min, float $max, float $fallback ): float {
		$n = Js::parse_float( $value );
		return null === $n ? $fallback : floor( min( $max, max( $min, $n ) ) * 100 + 0.5 ) / 100;
	}

	/**
	 * A length in pixels, ready to print (no unit).
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value    Raw value.
	 * @param float $min      Smallest.
	 * @param float $max      Largest.
	 * @param float $fallback Used when it isn't a number.
	 *
	 * @return string
	 */
	public static function px( $value, float $min = 0, float $max = 4000, float $fallback = 0 ): string {
		return Js::number( self::num( $value, $min, $max, $fallback ) );
	}

	/**
	 * A whole number of pixels, for `width` / `height` attributes.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $value    Raw value.
	 * @param float $min      Smallest.
	 * @param float $max      Largest.
	 * @param float $fallback Used when it isn't a number.
	 *
	 * @return int
	 */
	public static function int_px( $value, float $min = 0, float $max = 4000, float $fallback = 0 ): int {
		return Js::round( self::num( $value, $min, $max, $fallback ) );
	}

	/**
	 * `{top, right, bottom, left}` as a shorthand, `0` when absent.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $padding Padding map.
	 *
	 * @return string
	 */
	public static function padding( $padding ): string {
		if ( ! is_array( $padding ) || [] === $padding ) {
			return '0';
		}
		$sides = [];
		foreach ( [ 'top', 'right', 'bottom', 'left' ] as $side ) {
			$sides[] = self::px( $padding[ $side ] ?? null, 0, 400 ) . 'px';
		}
		return implode( ' ', $sides );
	}

	/**
	 * Left plus right padding.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $padding Padding map.
	 *
	 * @return float
	 */
	public static function horizontal_padding( $padding ): float {
		if ( ! is_array( $padding ) ) {
			return 0.0;
		}
		return self::num( $padding['left'] ?? null, 0, 400, 0 ) + self::num( $padding['right'] ?? null, 0, 400, 0 );
	}

	/**
	 * Validated `font-weight`.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed      $value    Raw value.
	 * @param int|string $fallback Used when invalid.
	 *
	 * @return string
	 */
	public static function font_weight( $value, $fallback = 400 ): string {
		$v = Js::trim( Js::text( $value ) );
		return 1 === preg_match( '/^(?:normal|bold|bolder|lighter|[1-9]00)$/D', $v ) ? $v : (string) $fallback;
	}

	/**
	 * Validated `text-align`.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed  $value    Raw value.
	 * @param string $fallback Used when invalid.
	 *
	 * @return string
	 */
	public static function text_align( $value, string $fallback = 'left' ): string {
		return self::one_of( $value, [ 'left', 'center', 'right', 'justify' ], $fallback );
	}

	/**
	 * Validated border style.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed  $value    Raw value.
	 * @param string $fallback Used when invalid.
	 *
	 * @return string
	 */
	public static function border_style( $value, string $fallback = 'solid' ): string {
		return self::one_of( $value, [ 'solid', 'dashed', 'dotted', 'double' ], $fallback );
	}

	/**
	 * A keyword of a list, case-insensitive.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed    $value    Raw value.
	 * @param string[] $allowed  Valid keywords.
	 * @param string   $fallback Used when it isn't one of them.
	 *
	 * @return string
	 */
	public static function one_of( $value, array $allowed, string $fallback ): string {
		$v = strtolower( Js::trim( Js::text( $value ) ) );
		return in_array( $v, $allowed, true ) ? $v : $fallback;
	}

	/**
	 * Declarations (`a:b;c:d`) for a double-quoted `style` attribute.
	 * Null, false and empty values are skipped.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $declarations Property (kebab or snake case) → raw value.
	 *
	 * @return string
	 */
	public static function style( array $declarations ): string {
		$out = [];
		foreach ( $declarations as $property => $raw ) {
			if ( null === $raw || false === $raw || '' === $raw ) {
				continue;
			}
			$property = str_replace( '_', '-', (string) $property );
			$value    = self::value( $raw );
			if ( '' !== $value && 1 === preg_match( '/^-?[a-z][a-z0-9-]*$/D', $property ) ) {
				$out[] = $property . ':' . $value;
			}
		}
		return implode( ';', $out );
	}
}
