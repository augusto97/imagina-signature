<?php
/**
 * Tokenizer for the renderer's own markup.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/html-tokens.ts`. Not a general HTML parser: it
 * relies on quoted attribute values and well-nested tables, which the
 * renderer guarantees. Comments — Outlook conditionals included — are
 * single opaque tokens.
 *
 * @since 1.4.0
 */
final class Html {

	/** Elements that never have a closing tag. */
	public const VOID = [ 'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr' ];

	private const TOKEN = '/<!--.*?-->|<![^>]*>|<\?.*?\?>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:[^>"\']|"[^"]*"|\'[^\']*\')*+)>|[^<]+|</s';

	/**
	 * Splits markup into tokens.
	 *
	 * @since 1.4.0
	 *
	 * @param string $html Markup.
	 *
	 * @return array<int, array{kind: string, raw: string, name: string, attrs: string}> `kind`: open, close, text, comment or other.
	 */
	public static function tokens( string $html ): array {
		$out = [];
		preg_match_all( self::TOKEN, $html, $matches, PREG_SET_ORDER );
		foreach ( $matches as $m ) {
			$raw = $m[0];
			if ( 0 === strpos( $raw, '<!--' ) ) {
				$kind = 'comment';
			} elseif ( 0 === strpos( $raw, '<!' ) || 0 === strpos( $raw, '<?' ) ) {
				$kind = 'other';
			} elseif ( '' !== ( $m[1] ?? '' ) ) {
				$kind = 'close';
			} elseif ( '' !== ( $m[2] ?? '' ) ) {
				$kind = 'open';
			} else {
				$kind = 'text';
			}
			$out[] = [
				'kind'  => $kind,
				'raw'   => $raw,
				'name'  => strtolower( 'close' === $kind ? $m[1] : ( 'open' === $kind ? $m[2] : '' ) ),
				'attrs' => 'open' === $kind ? ( $m[3] ?? '' ) : '',
			];
		}
		return $out;
	}

	/**
	 * Whether an open tag has a matching close tag later.
	 *
	 * @since 1.4.0
	 *
	 * @param array{name: string, attrs: string} $token Open token.
	 *
	 * @return bool
	 */
	public static function opens_element( array $token ): bool {
		return '/' !== substr( rtrim( $token['attrs'] ), -1 ) && ! in_array( $token['name'], self::VOID, true );
	}

	/**
	 * Attributes of a tag: lower-case name → raw (still encoded) value.
	 * The first one of a name wins.
	 *
	 * @since 1.4.0
	 *
	 * @param string $attrs Everything between the tag name and `>`.
	 *
	 * @return array<string, string>
	 */
	public static function attributes( string $attrs ): array {
		$out = [];
		preg_match_all( '/([^\s"\'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'=<>`]+)))?/', $attrs, $matches, PREG_SET_ORDER );
		foreach ( $matches as $m ) {
			$name = strtolower( $m[1] );
			if ( ! isset( $out[ $name ] ) ) {
				$out[ $name ] = implode( '', array_slice( $m, 2 ) );
			}
		}
		return $out;
	}

	/**
	 * The tag with attribute `$name` set (added first when missing).
	 *
	 * @since 1.4.0
	 *
	 * @param string $tag   Whole open tag.
	 * @param string $name  Attribute.
	 * @param string $value Value, already safe inside double quotes.
	 *
	 * @return string
	 */
	public static function with_attribute( string $tag, string $name, string $value ): string {
		$assignment = $name . '="' . $value . '"';
		$count      = 0;
		$out        = preg_replace_callback(
			'/(\s)' . preg_quote( $name, '/' ) . '\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s"\'=<>`]+)/i',
			static function ( array $m ) use ( $assignment ): string {
				return $m[1] . $assignment;
			},
			$tag,
			1,
			$count
		);
		if ( $count > 0 ) {
			return (string) $out;
		}
		return (string) preg_replace_callback(
			'/^<([a-zA-Z][\w:-]*)/',
			static function ( array $m ) use ( $assignment ): string {
				return $m[0] . ' ' . $assignment;
			},
			$tag
		);
	}

	/**
	 * Splits an inline style (`;` inside brackets, quotes and character
	 * references is not a separator).
	 *
	 * @since 1.4.0
	 *
	 * @param string $style Raw style attribute.
	 *
	 * @return array<int, array{prop: string, value: string}>
	 */
	public static function declarations( string $style ): array {
		$out = [];
		preg_match_all( '/(?:&(?:#\d+|#x[0-9a-f]+|[a-z]+\d*);|"[^"]*"|\'[^\']*\'|\([^()]*\)|[^;])+/i', $style, $chunks );
		foreach ( $chunks[0] as $chunk ) {
			$at = strpos( $chunk, ':' );
			if ( false === $at || 0 === $at ) {
				continue;
			}
			$prop  = strtolower( trim( substr( $chunk, 0, $at ) ) );
			$value = trim( substr( $chunk, $at + 1 ) );
			if ( '' !== $prop && '' !== $value ) {
				$out[] = [
					'prop'  => $prop,
					'value' => $value,
				];
			}
		}
		return $out;
	}

	/**
	 * Decodes numeric and the common named character references. Only
	 * for looking at a value, never for output.
	 *
	 * @since 1.4.0
	 *
	 * @param string $value Encoded text.
	 *
	 * @return string
	 */
	public static function decode( string $value ): string {
		static $named = [
			'amp'     => '&',
			'lt'      => '<',
			'gt'      => '>',
			'quot'    => '"',
			'apos'    => "'",
			'nbsp'    => ' ',
			'tab'     => "\t",
			'newline' => "\n",
			'colon'   => ':',
			'sol'     => '/',
			'lpar'    => '(',
			'rpar'    => ')',
			'period'  => '.',
			'comma'   => ',',
		];
		return (string) preg_replace_callback(
			'/&(#x[0-9a-f]+|#\d+|[a-z]+);?/i',
			static function ( array $m ) use ( $named ): string {
				if ( '#' === $m[1][0] ) {
					$code = 'x' === strtolower( $m[1][1] ) ? hexdec( substr( $m[1], 2 ) ) : (float) substr( $m[1], 1 );
					if ( $code > 0x10FFFF ) {
						return '';
					}
					return self::code_point( (int) $code );
				}
				return $named[ strtolower( $m[1] ) ] ?? $m[0];
			},
			$value
		);
	}

	/**
	 * UTF-8 bytes of a code point (no mbstring needed).
	 *
	 * @param int $code Code point.
	 *
	 * @return string '' for surrogates.
	 */
	private static function code_point( int $code ): string {
		if ( $code < 0x80 ) {
			return chr( $code );
		}
		if ( $code < 0x800 ) {
			return chr( 0xC0 | $code >> 6 ) . chr( 0x80 | $code & 0x3F );
		}
		if ( $code >= 0xD800 && $code <= 0xDFFF ) {
			return '';
		}
		if ( $code < 0x10000 ) {
			return chr( 0xE0 | $code >> 12 ) . chr( 0x80 | $code >> 6 & 0x3F ) . chr( 0x80 | $code & 0x3F );
		}
		return chr( 0xF0 | $code >> 18 ) . chr( 0x80 | $code >> 12 & 0x3F ) . chr( 0x80 | $code >> 6 & 0x3F ) . chr( 0x80 | $code & 0x3F );
	}
}
