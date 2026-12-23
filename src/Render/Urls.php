<?php
/**
 * URL safety.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/urls.ts` (without its diagnostics): runs on the
 * finished document, after the variables are filled in, so a variable
 * can't smuggle in a script or a file.
 *
 * @since 1.4.0
 */
final class Urls {

	/** Attribute that names the block a tag came from; never leaves the compiler. */
	private const MARKER = '/\sdata-imgsig-src="[^"]*"/';

	/**
	 * What a (possibly entity-encoded) URL is: https, http, mailto, tel,
	 * hash, empty, data or unsafe.
	 *
	 * @since 1.4.0
	 *
	 * @param string $raw Attribute value.
	 *
	 * @return string
	 */
	public static function kind( string $raw ): string {
		$decoded = Js::trim( Html::decode( $raw ) );
		if ( '' === $decoded ) {
			return 'empty';
		}
		if ( '#' === $decoded ) {
			return 'hash';
		}
		if ( 1 === preg_match( '/^(https|http|mailto|tel|data):/', self::normalize( $decoded ), $m ) ) {
			return $m[1];
		}
		return 'unsafe';
	}

	/**
	 * Lower-case URL without the characters browsers ignore, so
	 * `jav\tascript:` is seen for what it is.
	 *
	 * @since 1.4.0
	 *
	 * @param string $url URL.
	 *
	 * @return string
	 */
	public static function normalize( string $url ): string {
		return strtolower( (string) preg_replace( '/[\p{Cc}\p{Z}\x{ad}\x{200b}-\x{200f}\x{2028}\x{2029}\x{feff}]/u', '', $url ) );
	}

	/**
	 * Unsafe links become `#`; images that can't load anywhere (data:,
	 * blob:, empty…) are removed.
	 *
	 * @since 1.4.0
	 *
	 * @param string $html Document.
	 *
	 * @return string
	 */
	public static function enforce( string $html ): string {
		$html = (string) preg_replace_callback(
			'/<([a-zA-Z][\w:-]*)((?:[^>"\']|"[^"]*"|\'[^\']*\')*+)>/',
			static function ( array $m ): string {
				$tag = strtolower( $m[1] );
				if ( 'img' === $tag && ! in_array( self::kind( Html::attributes( $m[2] )['src'] ?? '' ), [ 'https', 'http' ], true ) ) {
					return '';
				}
				return '<' . $m[1] . self::attributes( $tag, $m[2] ) . '>';
			},
			$html
		);
		return (string) preg_replace( self::MARKER, '', $html );
	}

	/**
	 * The attributes of one tag with their URLs checked.
	 *
	 * @param string $tag   Lower-case tag name.
	 * @param string $attrs Raw attributes.
	 *
	 * @return string
	 */
	private static function attributes( string $tag, string $attrs ): string {
		return (string) preg_replace_callback(
			'/([^\s"\'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'=<>`]+)))?/',
			static function ( array $m ) use ( $tag ): string {
				$name  = strtolower( $m[1] );
				$value = implode( '', array_slice( $m, 2 ) );
				if ( 'href' === $name || 'xlink:href' === $name ) {
					return in_array( self::kind( $value ), [ 'https', 'http', 'mailto', 'tel', 'hash' ], true ) ? $m[0] : $m[1] . '="#"';
				}
				if ( 'img' !== $tag && in_array( $name, [ 'src', 'background', 'poster' ], true ) ) {
					return in_array( self::kind( $value ), [ 'https', 'http', 'empty' ], true ) ? $m[0] : '';
				}
				return 'action' === $name || 'formaction' === $name ? '' : $m[0];
			},
			$attrs
		);
	}
}
