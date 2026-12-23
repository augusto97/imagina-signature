<?php
/**
 * Contact details.
 *
 * @package ImaginaSignatures\Render\Block
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render\Block;

use ImaginaSignatures\Render\BlankFields;
use ImaginaSignatures\Render\Context;
use ImaginaSignatures\Render\Css;
use ImaginaSignatures\Render\Direction;
use ImaginaSignatures\Render\Icons;
use ImaginaSignatures\Render\Js;
use ImaginaSignatures\Render\Phone;
use ImaginaSignatures\Render\Row;
use ImaginaSignatures\Render\Variables;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/blocks/contact-row`.
 *
 * @since 1.4.0
 */
final class ContactRow {

	/** Kind of detail → its icon. */
	private const ICONS = [
		'email'    => 'email',
		'phone'    => 'phone',
		'mobile'   => 'mobile',
		'website'  => 'website',
		'address'  => 'address',
		'whatsapp' => 'whatsapp',
		'calendar' => 'calendar',
		'custom'   => 'link',
	];

	/** Kinds of the first schema. */
	private const LEGACY = [
		'email' => 'email',
		'phone' => 'phone',
		'web'   => 'website',
	];

	/** Space between an icon and its text. */
	private const ICON_GAP = 8;

	/**
	 * Draws the details.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function draw( array $block, Context $ctx ): string {
		$items = self::shipped( $block, $ctx->variables );
		if ( [] === $items ) {
			return '';
		}
		$look   = self::look( $block, $ctx );
		$align  = $look['align'];
		$inline = is_array( $block['items'] ?? null ) && 'inline' === ( $block['layout'] ?? null );
		$cell   = [
			'padding'    => Css::padding( $block['padding'] ?? null ),
			'text-align' => $align,
		];
		if ( $inline && $look['icons'] ) {
			return Row::cell( self::inline_icons( $items, $look, $ctx ), $align, $cell + Row::NO_TEXT );
		}

		$rows = '';
		if ( $inline ) {
			$rows = '<tr><td style="' . Css::style( $look['text'] ) . '">' . self::inline_text( $items, $look, $ctx ) . '</td></tr>';
		} else {
			foreach ( $items as $i => $item ) {
				$top   = [ 'padding-top' => $i > 0 && $look['gap'] > 0 ? $look['gap'] . 'px' : null ];
				$rows .= '<tr>' . ( $look['icons'] ? self::icon( $item['type'], $look, $ctx, $top ) : '' )
					. '<td valign="middle" style="' . Css::style( $look['text'] + $top ) . '">' . self::value( $item, $look, $ctx ) . '</td></tr>';
			}
		}
		return Row::cell( Row::TABLE . Row::align_attribute( $align ) . ' style="border-collapse:collapse">' . $rows . '</table>', $align, $cell );
	}

	/**
	 * The details that have something to show, also from the first schema.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed>  $block     Block.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return array<int, array{type: string, value: string, href: string, label: string}>
	 */
	public static function shipped( array $block, array $variables ): array {
		$out = [];
		foreach ( self::stored( $block ) as $item ) {
			$item['value'] = BlankFields::clean( $item['value'], $variables );
			if ( '' === Js::trim( Variables::replace( $item['value'], $variables ) ) ) {
				continue;
			}
			$href = Js::trim( $item['href'] );
			if ( '' !== $href && BlankFields::is_blank_url( $href, $variables ) ) {
				if ( false !== strpos( $href, '{{' ) && ! BlankFields::shows_filled( $item['value'], $variables ) ) {
					continue;
				}
				$item['href'] = '#';
			}
			$out[] = $item;
		}
		return $out;
	}

	/**
	 * Address a detail opens.
	 *
	 * @since 1.4.0
	 *
	 * @param array{type: string, value: string, href: string} $item      Detail.
	 * @param array<string, string>                            $variables Name → value.
	 *
	 * @return string '' when it opens nothing.
	 */
	public static function href( array $item, array $variables = [] ): string {
		$own = Js::trim( $item['href'] );
		if ( '' !== $own ) {
			return '#' === $own ? '' : $own;
		}
		$value = Js::trim( $item['value'] );
		if ( '' === $value ) {
			return '';
		}
		switch ( $item['type'] ) {
			case 'email':
				$address = self::literals(
					$value,
					$variables,
					static function ( string $text ): string {
						return (string) preg_replace( '/[' . Js::SPACE . ']+/u', '', $text );
					}
				);
				$address = (string) preg_replace( '/^mailto:/i', '', $address );
				return '' === $address ? '' : 'mailto:' . $address;
			case 'phone':
			case 'mobile':
				if ( 0 === stripos( $value, 'tel:' ) ) {
					return (string) preg_replace( '/[' . Js::SPACE . ']+/u', '', $value );
				}
				$digits = self::digits( $value, $variables, true );
				return 1 === preg_match( '/\d|\{\{/', $digits ) ? 'tel:' . $digits : '';
			case 'whatsapp':
				if ( 1 === preg_match( '/^https?:\/\//i', $value ) ) {
					return $value;
				}
				$digits = self::digits( $value, $variables, false );
				return 1 === preg_match( '/\d|\{\{/', $digits ) ? 'https://wa.me/' . $digits : '';
			case 'website':
			case 'calendar':
				$url = Variables::replace( $value, $variables );
				return 1 === preg_match( '/^\{\{[^}]*\}\}$/D', $url ) ? $url : self::web( $url );
			case 'address':
				$query = self::literals(
					$value,
					$variables,
					static function ( string $text ): string {
						// Same escaping as in the browser.
						return str_replace( [ '%21', '%27', '%28', '%29', '%2A' ], [ '!', "'", '(', ')', '*' ], rawurlencode( $text ) );
					}
				);
				return 'https://www.google.com/maps/search/?api=1&query=' . $query;
			default:
				return '';
		}
	}

	/**
	 * The stored details with a known shape.
	 *
	 * @param array<string, mixed> $block Block.
	 *
	 * @return array<int, array{type: string, value: string, href: string, label: string}>
	 */
	private static function stored( array $block ): array {
		$out = [];
		if ( is_array( $block['items'] ?? null ) ) {
			foreach ( $block['items'] as $item ) {
				if ( is_array( $item ) ) {
					$type  = Js::str( $item, 'type' );
					$out[] = [
						'type'  => isset( self::ICONS[ $type ] ) ? $type : 'custom',
						'value' => Js::str( $item, 'value' ),
						'href'  => Js::str( $item, 'href' ),
						'label' => Js::str( $item, 'label' ),
					];
				}
			}
			return $out;
		}
		foreach ( Js::map( $block, 'rows' ) as $row ) {
			if ( is_array( $row ) ) {
				$item = [
					'type'  => self::LEGACY[ Js::str( $row, 'icon' ) ] ?? 'custom',
					'value' => Js::str( $row, 'label' ),
					'href'  => '',
					'label' => '',
				];
				$href = Js::trim( Js::str( $row, 'href' ) );
				if ( self::href( $item ) !== $href ) {
					$item['href'] = $href;
				}
				$out[] = $item;
			}
		}
		return $out;
	}

	/**
	 * How the block looks.
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return array<string, mixed>
	 */
	private static function look( array $block, Context $ctx ): array {
		$style  = Js::map( $block, 'style' );
		$family = Js::str( $style, 'font_family' );
		$weight = $style['font_weight'] ?? null;
		$weight = is_numeric( $weight ) && in_array( (float) $weight, [ 400.0, 500.0, 600.0, 700.0 ], true ) ? (int) $weight : 400;
		$size   = Css::int_px( $style['font_size'] ?? null, 8, 32, 13 );
		$color  = Css::color( $style['color'] ?? null, '#374151' );
		$link   = Js::str( $block, 'link_color' );
		$out    = [
			'align' => Row::align( $style['text_align'] ?? null ),
			'color' => $color,
			'text'  => [
				'font-family' => Css::font_stack( '' === Js::trim( $family ) ? ( $ctx->canvas['font_family'] ?? null ) : $family ),
				'font-size'   => $size . 'px',
				'font-weight' => (string) $weight,
				'color'       => $color,
				'line-height' => Css::num( $style['line_height'] ?? 1.4, 0.8, 3, 1.4 ),
			],
		];
		if ( ! is_array( $block['items'] ?? null ) ) {
			$padding = $block['padding'] ?? null;
			$sum     = is_array( $padding ) ? ( Js::parse_float( $padding['top'] ?? null ) ?? 0 ) + ( Js::parse_float( $padding['bottom'] ?? null ) ?? 0 ) : 0;
			return $out + [
				'icons'     => '' !== $ctx->assets_url,
				'shape'     => 'plain',
				'tone'      => Icons::tone_for( Js::str( $style, 'color' ) ?: '#374151', 'dark' ), // phpcs:ignore Universal.Operators.DisallowShortTernary.Found -- '' means unset.
				'size'      => Css::int_px( $size * 1.15, 12, 32, 16 ),
				'gap'       => Css::int_px( $sum, 0, 24, 4 ),
				'link'      => $color,
				'labels'    => 'none',
				'separator' => ' | ',
			];
		}
		return $out + [
			'icons'     => false !== ( $block['show_icons'] ?? true ) && '' !== $ctx->assets_url,
			'shape'     => in_array( $block['icon_shape'] ?? null, Icons::SHAPES, true ) ? $block['icon_shape'] : 'circle',
			'tone'      => in_array( $block['icon_tone'] ?? null, Icons::TONES, true ) ? $block['icon_tone'] : 'brand',
			'size'      => Css::int_px( $block['icon_size'] ?? null, 12, 32, 16 ),
			'gap'       => Css::int_px( $block['row_gap'] ?? null, 0, 24, 4 ),
			'link'      => '' === $link ? $color : Css::color( $link, $color ),
			'labels'    => $block['label_mode'] ?? 'none',
			'separator' => is_string( $block['separator'] ?? null ) ? $block['separator'] : ' | ',
		];
	}

	/**
	 * The text of a detail, with its link and prefix.
	 *
	 * @param array{type: string, value: string, href: string, label: string} $item Detail.
	 * @param array<string, mixed>                                            $look Look.
	 * @param Context                                                         $ctx  Context.
	 *
	 * @return string
	 */
	private static function value( array $item, array $look, Context $ctx ): string {
		$text = $ctx->fill( $item['value'] );
		if ( 'website' === $item['type'] ) {
			$text = (string) preg_replace( [ '/^[' . Js::SPACE . ']*https?:\/\//iu', '/\/[' . Js::SPACE . ']*$/uD' ], '', $text );
		}
		$html = Css::attr( $text );
		$href = self::href( $item, $ctx->variables );
		$ltr  = 'rtl' === $ctx->dir && ! in_array( $item['type'], [ 'address', 'custom' ], true );
		if ( '' !== $href ) {
			$style = [
				'color'           => $look['link'],
				'text-decoration' => 'none',
			];
			$html  = '<a href="' . Css::attr( $href ) . '"' . ( $ltr ? ' dir="ltr"' : '' ) . ' style="' . Css::style( $style ) . '">' . $html . '</a>';
		} elseif ( $ltr ) {
			$html = Direction::ltr_text( $html, $ctx->dir );
		}

		$prefix = 'short' === $look['labels'] ? self::short_label( $item['type'] ) : ( 'custom' === $look['labels'] ? Js::trim( $item['label'] ) : '' );
		return '' === $prefix ? $html : '<span style="font-weight:bold">' . Css::attr( $prefix ) . '</span>&nbsp;' . $html;
	}

	/**
	 * The cell of an icon.
	 *
	 * @param string               $type Kind of detail.
	 * @param array<string, mixed> $look Look.
	 * @param Context              $ctx  Context.
	 * @param array<string, mixed> $top  Space above.
	 *
	 * @return string
	 */
	private static function icon( string $type, array $look, Context $ctx, array $top = [] ): string {
		$size  = $look['size'];
		$width = $size + self::ICON_GAP;
		$style = [ 'width' => $width . 'px' ] + $top + [
			'line-height' => 0,
			'font-size'   => 0,
		];
		return '<td width="' . $width . '" valign="middle" style="' . Css::style( $style ) . '"><img src="' . Css::attr( Icons::url( $ctx, self::ICONS[ $type ], $look['shape'], $look['tone'] ) ) . '" width="' . $size . '" height="' . $size . '" alt="' . Css::attr( self::label( $type ) ) . '" style="' . Css::style( Icons::style( $size, $look['color'] ) ) . '"></td>';
	}

	/**
	 * Details in one line, without icons.
	 *
	 * @param array<int, array{type: string, value: string, href: string, label: string}> $items Details.
	 * @param array<string, mixed>                                                        $look  Look.
	 * @param Context                                                                     $ctx   Context.
	 *
	 * @return string
	 */
	private static function inline_text( array $items, array $look, Context $ctx ): string {
		$core = (string) preg_replace( '/[' . Js::SPACE . ']+$/uD', '', $look['separator'] );
		$gap  = $core === $look['separator'] ? '' : ' ';
		$last = count( $items ) - 1;
		$out  = [];
		foreach ( $items as $i => $item ) {
			$out[] = '<span style="display:inline-block">' . self::value( $item, $look, $ctx ) . ( $i === $last ? '' : str_replace( ' ', '&nbsp;', Css::attr( $core ) ) ) . '</span>';
		}
		return implode( $gap, $out );
	}

	/**
	 * Details side by side, with icons.
	 *
	 * @param array<int, array{type: string, value: string, href: string, label: string}> $items Details.
	 * @param array<string, mixed>                                                        $look  Look.
	 * @param Context                                                                     $ctx   Context.
	 *
	 * @return string
	 */
	private static function inline_icons( array $items, array $look, Context $ctx ): string {
		$separator = Js::trim( $look['separator'] );
		$last      = count( $items ) - 1;
		$out       = [];
		foreach ( $items as $i => $item ) {
			$after = $i === $last || '' === $separator ? '' : '<td valign="middle" style="' . Css::style( $look['text'] + [ 'padding' => '0 8px' ] ) . '">' . Css::attr( $separator ) . '</td>';
			$out[] = [
				Row::TABLE . ' style="border-collapse:collapse"><tr>' . self::icon( $item['type'], $look, $ctx ) . '<td valign="middle" style="' . Css::style( $look['text'] ) . '">' . self::value( $item, $look, $ctx ) . '</td>' . $after . '</tr></table>',
				$i !== $last && '' === $separator ? 12 : 0,
			];
		}
		return Row::wrapping( $out, $ctx->dir );
	}

	/**
	 * Name of a kind of detail.
	 *
	 * @param string $type Kind.
	 *
	 * @return string
	 */
	private static function label( string $type ): string {
		switch ( $type ) {
			case 'calendar':
				return __( 'Booking link', 'imagina-signatures' );
			case 'whatsapp':
				return __( 'WhatsApp', 'imagina-signatures' );
			case 'custom':
				return __( 'Custom', 'imagina-signatures' );
			default:
				return Icons::title( $type );
		}
	}

	/**
	 * Short prefix of a kind of detail.
	 *
	 * @param string $type Kind.
	 *
	 * @return string
	 */
	private static function short_label( string $type ): string {
		switch ( $type ) {
			case 'email':
				return __( 'E:', 'imagina-signatures' );
			case 'phone':
				return __( 'T:', 'imagina-signatures' );
			case 'mobile':
				return __( 'M:', 'imagina-signatures' );
			case 'website':
				return __( 'W:', 'imagina-signatures' );
			case 'address':
				return __( 'A:', 'imagina-signatures' );
			case 'whatsapp':
				return __( 'WA:', 'imagina-signatures' );
			case 'calendar':
				return __( 'Book:', 'imagina-signatures' );
			default:
				return '';
		}
	}

	/**
	 * A web address from what was typed.
	 *
	 * @param string $value Typed text.
	 *
	 * @return string
	 */
	private static function web( string $value ): string {
		$v = Js::trim( $value );
		if ( 1 === preg_match( '/^(?:https?:)?\/*$/iD', $v ) ) {
			return '';
		}
		if ( 1 === preg_match( '/^[a-z][a-z0-9+-]*:/i', $v ) ) {
			return 1 === preg_match( '/^(?:https?|mailto|tel):/i', $v ) ? $v : '';
		}
		return 'https://' . ltrim( $v, '/' );
	}

	/**
	 * Changes the text of a value but not the variables nobody defined.
	 *
	 * @param string                    $value     Text.
	 * @param array<string, string>     $variables Name → value.
	 * @param callable( string ):string $change    What to do.
	 *
	 * @return string
	 */
	private static function literals( string $value, array $variables, callable $change ): string {
		$out  = '';
		$last = 0;
		preg_match_all( Variables::TOKEN, $value, $m, PREG_SET_ORDER | PREG_OFFSET_CAPTURE );
		foreach ( $m as [ [ $token, $at ], [ $name ] ] ) {
			$out .= $change( substr( $value, $last, $at - $last ) );
			$out .= array_key_exists( $name, $variables ) ? $change( $variables[ $name ] ) : $token;
			$last = $at + strlen( $token );
		}
		return $out . $change( substr( $value, $last ) );
	}

	/**
	 * The digits of a phone number.
	 *
	 * @param string                $value     Typed text.
	 * @param array<string, string> $variables Name → value.
	 * @param bool                  $plus      Keep the leading `+`.
	 *
	 * @return string
	 */
	private static function digits( string $value, array $variables, bool $plus ): string {
		$filled = Variables::replace( $value, $variables );
		if ( false === strpos( $filled, '{{' ) ) {
			return $plus ? Phone::dial( $filled ) : Phone::whatsapp( $filled );
		}
		$raw = self::literals(
			$value,
			$variables,
			static function ( string $text ): string {
				return (string) preg_replace( '/[^0-9+]/', '', $text );
			}
		);
		return ( $plus && '+' === ( $raw[0] ?? '' ) ? '+' : '' ) . str_replace( '+', '', $raw );
	}
}
