<?php
/**
 * Language and writing direction.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/direction.ts` and the locale helpers of
 * `accessibility.ts`: what a right-to-left signature needs on top of
 * `dir="rtl"`.
 *
 * @since 1.4.0
 */
final class Direction {

	/** Languages written right to left (WordPress locale prefixes). */
	private const RTL = [ 'ar', 'ary', 'arz', 'azb', 'ckb', 'dv', 'fa', 'haz', 'he', 'ps', 'sd', 'skr', 'ug', 'ur', 'yi' ];

	/**
	 * `ltr` or `rtl` for a WordPress locale.
	 *
	 * @since 1.4.0
	 *
	 * @param string $locale Such as `es_ES`.
	 *
	 * @return string
	 */
	public static function of_locale( string $locale ): string {
		$parts = (array) preg_split( '/[_-]/', trim( $locale ) );
		return in_array( strtolower( (string) $parts[0] ), self::RTL, true ) ? 'rtl' : 'ltr';
	}

	/**
	 * BCP 47 tag of a WordPress locale (`es_ES_formal` → `es-ES`), '' when unknown.
	 *
	 * @since 1.4.0
	 *
	 * @param string $locale WordPress locale.
	 *
	 * @return string
	 */
	public static function language_tag( string $locale ): string {
		$parts    = (array) preg_split( '/[_-]/', (string) preg_replace( '/@.*$/', '', trim( $locale ) ), -1, PREG_SPLIT_NO_EMPTY );
		$language = strtolower( (string) ( $parts[0] ?? '' ) );
		if ( 1 !== preg_match( '/^[a-z]{2,3}$/D', $language ) ) {
			return '';
		}
		$region = (string) ( $parts[1] ?? '' );
		if ( 1 === preg_match( '/^(?:[a-z]{2}|\d{3})$/iD', $region ) ) {
			return $language . '-' . strtoupper( $region );
		}
		if ( 1 === preg_match( '/^[a-z]{4}$/iD', $region ) ) {
			return $language . '-' . ucfirst( strtolower( $region ) );
		}
		return $language;
	}

	/**
	 * Side where the next item of a row is.
	 *
	 * @since 1.4.0
	 *
	 * @param string $dir ltr or rtl.
	 *
	 * @return string left or right.
	 */
	public static function end_side( string $dir ): string {
		return 'rtl' === $dir ? 'left' : 'right';
	}

	/**
	 * Side where a row starts.
	 *
	 * @since 1.4.0
	 *
	 * @param string $dir ltr or rtl.
	 *
	 * @return string left or right.
	 */
	public static function start_side( string $dir ): string {
		return 'rtl' === $dir ? 'right' : 'left';
	}

	/**
	 * Turns the default `left` alignment of finished markup into `right`.
	 *
	 * @since 1.4.0
	 *
	 * @param string $html Compiled markup.
	 *
	 * @return string
	 */
	public static function align_to_start( string $html ): string {
		return str_replace( [ 'text-align:left', ' align="left"' ], [ 'text-align:right', ' align="right"' ], $html );
	}

	/**
	 * Keeps left-to-right text in its own order inside a right-to-left line.
	 *
	 * @since 1.4.0
	 *
	 * @param string $html Escaped text.
	 * @param string $dir  Direction of the line.
	 *
	 * @return string
	 */
	public static function ltr_text( string $html, string $dir ): string {
		return 'rtl' === $dir ? '<span dir="ltr">' . $html . '</span>' : $html;
	}

	/**
	 * Wraps the tokens of a rich text that hold a phone, an address or a URL.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $html      Rich text.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return string
	 */
	public static function isolate_variables( string $html, array $variables ): string {
		return (string) preg_replace_callback(
			'/<[^>]*>|\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/',
			static function ( array $m ) use ( $variables ): string {
				if ( '<' === $m[0][0] || ! self::reads_left_to_right( Variables::replace( $m[0], $variables ) ) ) {
					return $m[0];
				}
				return self::ltr_text( $m[0], 'rtl' );
			},
			$html
		);
	}

	/**
	 * Whether a value is a phone number, an email address or a URL.
	 *
	 * @param string $value Plain text.
	 *
	 * @return bool
	 */
	private static function reads_left_to_right( string $value ): bool {
		$v = Js::trim( $value );
		return ( 1 === preg_match( '/^\+?[0-9(][0-9\s().\/+-]*$/D', $v ) && 1 === preg_match( '/[0-9]{2}/', $v ) )
			|| 1 === preg_match( '/^[^\s@]+@[^\s@]+$/D', $v )
			|| 1 === preg_match( '/^(?:https?:\/\/|www\.)\S+$/iD', $v );
	}
}
