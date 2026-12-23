<?php
/**
 * The plain-text version of a signature.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

use ImaginaSignatures\Render\Block\Button;
use ImaginaSignatures\Render\Block\ContactRow;
use ImaginaSignatures\Render\Block\SocialIcons;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/plain-text.ts`.
 *
 * @since 1.4.0
 */
final class PlainText {

	/**
	 * Text of a design.
	 *
	 * @since 1.4.0
	 *
	 * @param array<int, mixed> $blocks Blocks.
	 * @param Context           $ctx    Context.
	 * @param string[]          $extra  Lines added at the end.
	 *
	 * @return string
	 */
	public static function of( array $blocks, Context $ctx, array $extra = [] ): string {
		$text = implode( "\n", array_merge( self::lines( $blocks, $ctx ), $extra ) );
		return Js::trim( (string) preg_replace( [ '/[ \t]+\n/', '/\n{3,}/' ], [ "\n", "\n\n" ], $text ) );
	}

	/**
	 * Text of a rich text; links keep their address.
	 *
	 * @since 1.4.0
	 *
	 * @param string $html Rich text.
	 *
	 * @return string
	 */
	public static function from_html( string $html ): string {
		$out  = '';
		$link = null; // Text before the open link, and its address.
		foreach ( Html::tokens( RichText::sanitize( $html ) ) as $token ) {
			$name = $token['name'] ?? '';
			if ( 'text' === $token['kind'] ) {
				$out .= Html::decode( $token['raw'] );
			} elseif ( 'br' === $name ) {
				$out .= "\n";
			} elseif ( 'a' === $name && 'open' === $token['kind'] ) {
				$link = [ $out, Html::decode( Html::attributes( $token['attrs'] )['href'] ?? '' ) ];
				$out  = '';
			} elseif ( 'a' === $name && null !== $link ) {
				$out  = $link[0] . self::link_text( $out, $link[1] );
				$link = null;
			} elseif ( 'p' === $name && 'close' === $token['kind'] ) {
				$out .= "\n";
			}
		}
		$out = str_replace( "\u{A0}", ' ', $out );
		return Js::trim( (string) preg_replace( '/\n{3,}/', "\n\n", $out ) );
	}

	/**
	 * Text of a rich text with variables.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $html      Rich text.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return string
	 */
	public static function filled( string $html, array $variables ): string {
		return self::from_html( Variables::replace( BlankFields::clean( $html, $variables, true ), $variables, true ) );
	}

	/**
	 * Lines of several blocks.
	 *
	 * @param array<int, mixed> $blocks Blocks.
	 * @param Context           $ctx    Context.
	 *
	 * @return string[]
	 */
	private static function lines( array $blocks, Context $ctx ): array {
		$out = [];
		foreach ( $blocks as $block ) {
			if ( is_array( $block ) && false !== ( $block['visible'] ?? true ) ) {
				$out = array_merge( $out, self::lines_of( $block, $ctx ) );
			}
		}
		return $out;
	}

	/**
	 * Lines of a block.
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string[]
	 */
	private static function lines_of( array $block, Context $ctx ): array {
		switch ( $block['type'] ?? '' ) {
			case 'heading':
			case 'disclaimer':
				return self::filled_lines( self::plain( $block['content'] ?? '', $ctx ) );
			case 'text':
				return self::filled_lines( self::filled( RichText::sanitize( Js::text( $block['content'] ?? '' ) ), $ctx->variables ) );
			case 'contact_row':
				return self::contact_lines( $block, $ctx );
			case 'social_icons':
				return self::social_lines( $block, $ctx );
			case 'button_cta':
				return self::link_line( Js::str( $block, 'label' ), Js::str( $block, 'href' ), $ctx );
			case 'vcard':
				return self::link_line( Button::card_label( $block ), Button::card_url( $block, $ctx ), $ctx );
			case 'image':
			case 'banner':
				$link = Js::str( $block, 'link' );
				if ( BlankFields::is_blank_url( $link, $ctx->variables ) || '' === Js::trim( $ctx->fill( Js::str( $block, 'src' ) ) ) ) {
					return [];
				}
				$alt = Js::trim( self::plain( $block['alt'] ?? '', $ctx ) );
				return [ self::labelled( '' === $alt ? __( 'Link', 'imagina-signatures' ) : $alt, $ctx->fill( $link ) ) ];
			case 'qr_code':
				$data = Js::trim( Js::str( $block, 'data' ) );
				if ( BlankFields::is_blank_url( $data, $ctx->variables ) || 1 !== preg_match( '/^https?:\/\//i', $ctx->fill( $data ) ) ) {
					return [];
				}
				$caption = Js::trim( self::plain( $block['caption'] ?? '', $ctx ) );
				return [ self::labelled( '' === $caption ? __( 'QR code', 'imagina-signatures' ) : $caption, $ctx->fill( $data ) ) ];
			case 'divider':
				return [ '' ];
			case 'container':
				$out = [];
				foreach ( Js::map( $block, 'columns' ) as $column ) {
					$out = array_merge( $out, self::lines( Js::map( $column, 'children' ), $ctx ) );
				}
				return $out;
			default:
				return [];
		}
	}

	/**
	 * Lines of the contact details.
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string[]
	 */
	private static function contact_lines( array $block, Context $ctx ): array {
		$names  = [
			'email'    => __( 'Email', 'imagina-signatures' ),
			'phone'    => __( 'Phone', 'imagina-signatures' ),
			'mobile'   => __( 'Mobile', 'imagina-signatures' ),
			'website'  => __( 'Web', 'imagina-signatures' ),
			'address'  => __( 'Address', 'imagina-signatures' ),
			'whatsapp' => 'WhatsApp',
			'calendar' => __( 'Booking link', 'imagina-signatures' ),
			'custom'   => '',
		];
		$custom = is_array( $block['items'] ?? null ) && 'custom' === ( $block['label_mode'] ?? null );
		$out    = [];
		foreach ( ContactRow::shipped( $block, $ctx->variables ) as $item ) {
			$text  = Js::trim( $ctx->fill( $item['value'] ) );
			$href  = in_array( $item['type'], [ 'address', 'phone', 'mobile' ], true ) ? '' : $ctx->fill( ContactRow::href( $item, $ctx->variables ) );
			$value = self::link_text( $text, $href );
			if ( '' === $value ) {
				continue;
			}
			$label = $custom ? (string) preg_replace( '/[' . Js::SPACE . ']*:$/uD', '', Js::trim( self::plain( $item['label'], $ctx ) ) ) : '';
			if ( '' === $label && 1 !== preg_match( '/:[' . Js::SPACE . ']/u', $text ) ) {
				$label = $names[ $item['type'] ];
			}
			$out[] = '' === $label ? $value : $label . ': ' . $value;
		}
		return $out;
	}

	/**
	 * Lines of the social networks.
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string[]
	 */
	private static function social_lines( array $block, Context $ctx ): array {
		$out = [];
		foreach ( SocialIcons::items( $block ) as $item ) {
			$href = SocialIcons::href( $item['network'], $item['url'] );
			if ( ! BlankFields::is_blank_url( $href, $ctx->variables ) ) {
				$out[] = Icons::title( $item['network'] ) . ': ' . (string) preg_replace( '/^mailto:/i', '', $ctx->fill( $href ) );
			}
		}
		return $out;
	}

	/**
	 * Line of a button.
	 *
	 * @param string  $label Text.
	 * @param string  $url   Address.
	 * @param Context $ctx   Context.
	 *
	 * @return string[]
	 */
	private static function link_line( string $label, string $url, Context $ctx ): array {
		if ( BlankFields::is_blank_url( $url, $ctx->variables ) ) {
			return [];
		}
		$text = Js::trim( self::plain( '' === $label ? __( 'Link', 'imagina-signatures' ) : $label, $ctx ) );
		return '' === $text ? [] : [ self::labelled( $text, $ctx->fill( $url ) ) ];
	}

	/**
	 * A plain text with its variables.
	 *
	 * @param mixed   $value Text.
	 * @param Context $ctx   Context.
	 *
	 * @return string
	 */
	private static function plain( $value, Context $ctx ): string {
		return $ctx->fill( BlankFields::clean( Js::text( $value ), $ctx->variables ) );
	}

	/**
	 * The lines of a text that aren't empty.
	 *
	 * @param string $text Text.
	 *
	 * @return string[]
	 */
	private static function filled_lines( string $text ): array {
		return array_values( array_filter( array_map( [ Js::class, 'trim' ], explode( "\n", $text ) ), 'strlen' ) );
	}

	/**
	 * `Label: address`, or only the address when they say the same.
	 *
	 * @param string $label Text.
	 * @param string $url   Address.
	 *
	 * @return string
	 */
	private static function labelled( string $label, string $url ): string {
		$label = Js::trim( $label );
		$url   = Js::trim( $url );
		return '' === $label || self::same_target( $label, $url ) ? $url : $label . ': ' . $url;
	}

	/**
	 * `Text (address)`, or only one of them when that is enough.
	 *
	 * @param string $label Text.
	 * @param string $href  Address.
	 *
	 * @return string
	 */
	private static function link_text( string $label, string $href ): string {
		$text = Js::trim( $label );
		$url  = Js::trim( $href );
		if ( '' === $url || '#' === $url ) {
			return $text;
		}
		if ( 1 === preg_match( '/^(mailto|tel):/i', $url, $m ) ) {
			if ( 'tel' === strtolower( $m[1] ) && strlen( (string) preg_replace( '/[^0-9]/', '', $text ) ) >= 5 ) {
				return $text;
			}
			$address = explode( '?', substr( $url, strlen( $m[0] ) ) )[0];
			if ( '' === $text ) {
				return $address;
			}
			$spaces = '/[' . Js::SPACE . ']/u';
			$bare   = (string) preg_replace( $spaces, '', $address );
			return '' === $bare || false !== strpos( (string) preg_replace( $spaces, '', $text ), $bare ) ? $text : $text . ' (' . $address . ')';
		}
		return '' === $text || self::same_target( $text, $url ) ? $url : $text . ' (' . $url . ')';
	}

	/**
	 * Whether a text is the address itself.
	 *
	 * @param string $label Text.
	 * @param string $url   Address.
	 *
	 * @return bool
	 */
	private static function same_target( string $label, string $url ): bool {
		$strip = static function ( string $text ): string {
			$text = strtolower( Js::trim( $text ) );
			return rtrim( (string) preg_replace( [ '/^(?:https?:\/\/|mailto:|tel:)/', '/^www\./' ], '', $text ), '/' );
		};
		return $strip( $label ) === $strip( $url );
	}
}
