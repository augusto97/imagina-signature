<?php
/**
 * Rich-text sanitiser.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/sanitize.ts`: keeps the few tags and styles the
 * text editor can produce and writes them again from scratch, so nothing
 * of the original markup gets through unchecked.
 *
 * The browser parses with its own HTML parser; here a tokenizer with a
 * stack of open tags does it. They agree on well-formed text (what the
 * editor stores and `SchemaSanitizer` lets in); on broken markup this one
 * still returns balanced, allow-listed tags only.
 *
 * @since 1.4.0
 */
final class RichText {

	private const ALLOWED = [ 'strong', 'b', 'em', 'i', 'u', 'a', 'span', 'p' ];

	/** Dropped together with everything inside them. */
	private const DROP = [ 'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'svg', 'math', 'form', 'input', 'textarea', 'select', 'option', 'button', 'link', 'meta', 'base', 'template', 'noscript', 'noembed', 'noframes', 'xmp', 'plaintext', 'title', 'head', 'audio', 'video', 'source', 'track', 'canvas', 'picture', 'img', 'image', 'portal' ];

	private const BASE_STYLES = [ 'color', 'font-weight', 'font-style', 'text-decoration' ];
	private const SPAN_STYLES = [ 'color', 'font-weight', 'font-style', 'text-decoration', 'font-size', 'letter-spacing', 'text-transform' ];
	private const REL         = [ 'noopener', 'noreferrer', 'nofollow', 'ugc', 'sponsored' ];

	/** Font sizes accepted inside rich text (px). */
	private const FONT_SIZE_MIN = 6;
	private const FONT_SIZE_MAX = 96;

	/**
	 * Cleans rich text.
	 *
	 * @since 1.4.0
	 *
	 * @param string      $html       Stored text.
	 * @param string|null $link_color Colour of the links (underlined too), when they must carry one.
	 *
	 * @return string
	 */
	public static function sanitize( string $html, ?string $link_color = null ): string {
		$link_style = null === $link_color || '' === $link_color ? '' : 'color:' . ( Css::parse_color( $link_color ) ?? '#1d4ed8' ) . ';text-decoration:underline';

		$out  = '';
		$open = [];
		$skip = '';
		$deep = 0;
		foreach ( Html::tokens( $html ) as $token ) {
			$name = $token['name'];

			if ( '' !== $skip ) {
				// Inside something dangerous: wait for its own end.
				if ( $name === $skip && 'close' === $token['kind'] ) {
					--$deep;
				} elseif ( $name === $skip && Html::opens_element( $token ) ) {
					++$deep;
				}
				if ( 0 === $deep ) {
					$skip = '';
				}
				continue;
			}

			if ( 'text' === $token['kind'] ) {
				$out .= self::text( $token['raw'] );
			} elseif ( 'open' === $token['kind'] ) {
				if ( in_array( $name, self::DROP, true ) ) {
					if ( Html::opens_element( $token ) ) {
						$skip = $name;
						$deep = 1;
					}
				} elseif ( 'br' === $name ) {
					$out .= '<br>';
				} elseif ( in_array( $name, self::ALLOWED, true ) ) {
					// A paragraph or a link can't hold another one.
					if ( ( 'p' === $name || 'a' === $name ) && in_array( $name, $open, true ) ) {
						$out .= self::close( $open, $name );
					}
					$attributes = Html::attributes( $token['attrs'] );
					$out       .= '<' . $name . ( 'a' === $name ? self::link( $attributes, $link_style ) : self::styles( $name, $attributes ) ) . '>';
					$open[]     = $name;
				}
			} elseif ( 'close' === $token['kind'] && in_array( $name, $open, true ) ) {
				$out .= self::close( $open, $name );
			}
		}
		while ( [] !== $open ) {
			$out .= '</' . array_pop( $open ) . '>';
		}
		return $out;
	}

	/**
	 * Whether a link may be written: http(s), mailto, tel, or a leading
	 * `{{variable}}` (checked again once it is filled in).
	 *
	 * @since 1.4.0
	 *
	 * @param string $href Decoded URL.
	 *
	 * @return bool
	 */
	public static function is_safe_href( string $href ): bool {
		return 1 === preg_match( '/^(?:https?:|mailto:|tel:)/', Urls::normalize( $href ) )
			|| 1 === preg_match( '/^\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/', Js::trim( $href ) );
	}

	/**
	 * Closes open tags up to and including `$name`.
	 *
	 * @param string[] $open Open tags (by reference).
	 * @param string   $name Tag to close.
	 *
	 * @return string
	 */
	private static function close( array &$open, string $name ): string {
		$out = '';
		do {
			$tag  = array_pop( $open );
			$out .= '</' . $tag . '>';
		} while ( $tag !== $name );
		return $out;
	}

	/**
	 * Text, encoded again.
	 *
	 * @param string $raw Encoded text.
	 *
	 * @return string
	 */
	private static function text( string $raw ): string {
		return str_replace(
			[ '&', '<', '>', "\u{A0}" ],
			[ '&amp;', '&lt;', '&gt;', '&nbsp;' ],
			html_entity_decode( $raw, ENT_QUOTES | ENT_HTML5, 'UTF-8' )
		);
	}

	/**
	 * Attributes of a link.
	 *
	 * @param array<string, string> $attributes Raw attributes.
	 * @param string                $style      Style of every link, or ''.
	 *
	 * @return string
	 */
	private static function link( array $attributes, string $style ): string {
		$out  = '';
		$href = html_entity_decode( $attributes['href'] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		if ( self::is_safe_href( $href ) ) {
			$out .= ' href="' . Css::attr( Js::trim( (string) preg_replace( '/\p{Cc}/u', '', $href ) ) ) . '"';
		}
		$title = html_entity_decode( $attributes['title'] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		if ( '' !== $title ) {
			$out .= ' title="' . Css::attr( $title ) . '"';
		}
		if ( '_blank' === strtolower( trim( $attributes['target'] ?? '' ) ) ) {
			$out .= ' target="_blank"';
		}
		$rel = array_unique( array_intersect( (array) preg_split( '/\s+/', strtolower( $attributes['rel'] ?? '' ) ), self::REL ) );
		if ( [] !== $rel ) {
			$out .= ' rel="' . implode( ' ', $rel ) . '"';
		}
		return '' === $style ? $out : $out . ' style="' . $style . '"';
	}

	/**
	 * Style attribute of a formatting tag.
	 *
	 * @param string                $tag        Tag.
	 * @param array<string, string> $attributes Raw attributes.
	 *
	 * @return string
	 */
	private static function styles( string $tag, array $attributes ): string {
		$allowed = 'span' === $tag ? self::SPAN_STYLES : self::BASE_STYLES;
		$kept    = [];
		foreach ( explode( ';', html_entity_decode( $attributes['style'] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8' ) ) as $chunk ) {
			$at = strpos( $chunk, ':' );
			if ( false === $at || 0 === $at ) {
				continue;
			}
			$property = strtolower( Js::trim( substr( $chunk, 0, $at ) ) );
			$property = 'text-decoration-line' === $property ? 'text-decoration' : $property;
			$value    = strtolower( Js::trim( (string) preg_replace( '/!important/i', '', substr( $chunk, $at + 1 ) ) ) );
			$clean    = in_array( $property, $allowed, true ) && '' !== $value ? self::style_value( $property, $value ) : null;
			if ( null !== $clean ) {
				$kept[ $property ] = $property . ':' . $clean;
			}
		}
		if ( 'p' === $tag ) {
			array_unshift( $kept, 'margin:0' );
		}
		return [] === $kept ? '' : ' style="' . implode( ';', $kept ) . '"';
	}

	/**
	 * A validated style value.
	 *
	 * @param string $property CSS property.
	 * @param string $value    Lower-case value.
	 *
	 * @return string|null Null when it isn't valid.
	 */
	private static function style_value( string $property, string $value ): ?string {
		switch ( $property ) {
			case 'color':
				$color = Css::parse_color( $value );
				return null === $color ? null : self::to_hex( $color );
			case 'font-weight':
				return 1 === preg_match( '/^(?:normal|bold|bolder|lighter|[1-9]00)$/D', $value ) ? $value : null;
			case 'font-style':
				return in_array( $value, [ 'normal', 'italic', 'oblique' ], true ) ? $value : null;
			case 'text-transform':
				return in_array( $value, [ 'none', 'uppercase', 'lowercase', 'capitalize' ], true ) ? $value : null;
			case 'text-decoration':
				$tokens = array_intersect( (array) preg_split( '/\s+/', $value ), [ 'none', 'underline', 'line-through', 'overline' ] );
				return [] === $tokens ? null : implode( ' ', $tokens );
			case 'font-size':
				return self::length( $value, self::FONT_SIZE_MIN, self::FONT_SIZE_MAX );
			case 'letter-spacing':
				return 'normal' === $value ? $value : self::length( $value, -5, 20 );
			default:
				return null;
		}
	}

	/**
	 * A px length inside two limits.
	 *
	 * @param string $value Lower-case value.
	 * @param int    $min   Smallest.
	 * @param int    $max   Largest.
	 *
	 * @return string|null
	 */
	private static function length( string $value, int $min, int $max ): ?string {
		if ( 1 !== preg_match( '/^(-?\d{1,3}(?:\.\d+)?)px$/D', $value, $m ) || (float) $m[1] < $min || (float) $m[1] > $max ) {
			return null;
		}
		$n = false === strpos( $m[1], '.' ) ? $m[1] : rtrim( rtrim( $m[1], '0' ), '.' );
		$n = (string) preg_replace( '/^(-?)0+(?=\d)/', '$1', $n );
		return ( '-0' === $n ? '0' : $n ) . 'px';
	}

	/**
	 * `rgb(r,g,b)` as `#rrggbb`; other colours unchanged.
	 *
	 * @param string $color Valid colour without spaces.
	 *
	 * @return string
	 */
	private static function to_hex( string $color ): string {
		if ( 1 !== preg_match( '/^rgba?\((\d{1,3}),(\d{1,3}),(\d{1,3})(?:,(?:1|1\.0+|100%))?\)$/D', $color, $m ) ) {
			return $color;
		}
		return sprintf( '#%02x%02x%02x', min( 255, (int) $m[1] ), min( 255, (int) $m[2] ), min( 255, (int) $m[3] ) );
	}
}
