<?php
/**
 * Button and "save my contact".
 *
 * @package ImaginaSignatures\Render\Block
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render\Block;

use ImaginaSignatures\Render\BlankFields;
use ImaginaSignatures\Render\Context;
use ImaginaSignatures\Render\Css;
use ImaginaSignatures\Render\Js;
use ImaginaSignatures\Render\Row;
use ImaginaSignatures\Render\Typography;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/blocks/button-cta/buttonMarkup.ts` and `core/blocks/vcard`.
 *
 * @since 1.4.0
 */
final class Button {

	private const DEFAULTS = [
		'padding_x' => 24,
		'padding_y' => 12,
		'fill'      => '#1d4ed8',
		'type'      => Typography::BUTTON,
	];
	private const CARD     = [
		'padding_x' => 14,
		'padding_y' => 8,
		'fill'      => '#2563eb',
		'type'      => Typography::CARD,
	];

	/** Average width of a character, relative to the font size. */
	private const CHARACTER = 8.5 / 14;

	private const CARD_FIELDS = [ 'full_name', 'organization', 'title', 'email', 'phone', 'website' ];

	/**
	 * Draws a button.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function draw( array $block, Context $ctx ): string {
		return self::markup( $block, $ctx, self::DEFAULTS );
	}

	/**
	 * Draws the link to a contact card.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function card( array $block, Context $ctx ): string {
		$url = self::card_url( $block, $ctx );
		if ( '' === $url ) {
			return '';
		}
		$fields = [
			'label'  => self::card_label( $block ),
			'href'   => $url,
			'preset' => 'text' === ( $block['link_style'] ?? null ) ? 'text' : 'solid',
		];
		return self::markup( $fields + array_intersect_key( $block, array_flip( [ 'background_color', 'text_color', 'border_radius', 'align', 'padding' ] ) ), $ctx, self::CARD );
	}

	/**
	 * What the link to a contact card says.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 *
	 * @return string
	 */
	public static function card_label( array $block ): string {
		$label = Js::str( $block, 'label' );
		return '' === $label ? __( 'Save my contact', 'imagina-signatures' ) : $label;
	}

	/**
	 * Address of the contact card, '' when it has no details.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function card_url( array $block, Context $ctx ): string {
		$card = [];
		foreach ( self::CARD_FIELDS as $field ) {
			$card[ $field ] = $ctx->fill( Js::str( $block, $field ) );
		}
		if ( '' === Js::trim( implode( '', $card ) ) ) {
			return '';
		}
		$name = '' === $card['full_name'] ? $card['organization'] : $card['full_name'];
		return $ctx->files->contact_card( self::vcard( $card ), $name );
	}

	/**
	 * The text of a contact card (vCard 3.0).
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, string> $card Details.
	 *
	 * @return string
	 */
	public static function vcard( array $card ): string {
		$lines = [ 'BEGIN:VCARD', 'VERSION:3.0' ];
		if ( '' !== $card['full_name'] ) {
			$words   = (array) preg_split( '/[' . Js::SPACE . ']+/u', Js::trim( $card['full_name'] ) );
			$last    = count( $words ) > 1 ? (string) array_pop( $words ) : '';
			$first   = '' === $last ? $card['full_name'] : implode( ' ', $words );
			$lines[] = 'FN:' . self::escape( $card['full_name'] );
			$lines[] = 'N:' . self::escape( $last ) . ';' . self::escape( $first ) . ';;;';
		}
		$properties = [
			'organization' => 'ORG',
			'title'        => 'TITLE',
			'email'        => 'EMAIL;TYPE=INTERNET',
			'phone'        => 'TEL;TYPE=CELL',
			'website'      => 'URL',
		];
		foreach ( $properties as $field => $property ) {
			if ( '' !== $card[ $field ] ) {
				$lines[] = $property . ':' . self::escape( $card[ $field ] );
			}
		}
		$lines[] = 'END:VCARD';
		return implode( "\r\n", $lines );
	}

	/**
	 * Escapes a vCard value (RFC 6350 §3.4).
	 *
	 * @param string $value Value.
	 *
	 * @return string
	 */
	private static function escape( string $value ): string {
		return str_replace( [ '\\', ',', ';', "\n" ], [ '\\\\', '\\,', '\\;', '\\n' ], $value );
	}

	/**
	 * The markup of a button: VML for Outlook, a table for the others.
	 *
	 * @param array<string, mixed> $fields   Block fields.
	 * @param Context              $ctx      Context.
	 * @param array<string, mixed> $defaults One of the constants.
	 *
	 * @return string
	 */
	private static function markup( array $fields, Context $ctx, array $defaults ): string {
		$raw   = Js::text( $fields['label'] ?? '' );
		$href  = Js::text( $fields['href'] ?? '' );
		$label = BlankFields::clean( $raw, $ctx->variables );
		if ( BlankFields::is_blank_url( $href, $ctx->variables ) || ( '' === $label && '' !== $raw ) ) {
			return '';
		}

		$preset  = $fields['preset'] ?? null;
		$is_text = 'text' === $preset;
		$outline = 'outline' === $preset;
		$type    = new Typography( Js::map( $fields, 'style' ), $ctx->canvas, $defaults['type'] );
		$fill    = Css::color( $fields['background_color'] ?? null, $defaults['fill'] );
		$color   = Css::color( $fields['text_color'] ?? null, $is_text || $outline ? $fill : '#ffffff' );
		$line    = Js::round( $type->size * $type->line_height );
		$align   = Row::align( $fields['align'] ?? null );
		$padding = Css::padding( $fields['padding'] ?? null );
		$url     = Css::attr( $href );
		$text    = Css::attr( $label );
		$letters = [
			'color'          => $color,
			'font-family'    => $type->family,
			'font-size'      => Js::number( $type->size ) . 'px',
			'font-weight'    => $type->weight,
			'font-style'     => $type->style,
			'letter-spacing' => null === $type->spacing ? null : Js::number( $type->spacing ) . 'px',
			'text-transform' => $type->transform,
		];

		if ( $is_text ) {
			$style = $letters + [
				'line-height'     => $line . 'px',
				'text-decoration' => 'underline',
			];
			return Row::aligned( '<a href="' . $url . '" style="' . Css::style( $style ) . '">' . $text . '</a>', $align, $padding );
		}

		$border = $outline ? max( 1.0, Css::num( $fields['border_width'] ?? null, 0, 8, 2 ) ) : Css::num( $fields['border_width'] ?? null, 0, 8, 0 );
		$stroke = $border > 0 ? Css::color( $fields['border_color'] ?? null, $fill ) : null;
		$radius = 'pill' === $preset ? 999.0 : Css::num( $fields['border_radius'] ?? null, 0, 999, 0 );
		$pad_x  = Css::num( $fields['padding_x'] ?? null, 0, 64, $defaults['padding_x'] );
		$pad_y  = Css::num( $fields['padding_y'] ?? null, 0, 40, $defaults['padding_y'] );
		$full   = true === ( $fields['full_width'] ?? null );
		$height = $line + $pad_y * 2 + $border * 2;

		// Outlook needs the width in advance.
		$width = max( 40, (int) floor( $ctx->available - Css::horizontal_padding( $fields['padding'] ?? null ) ) );
		if ( ! $full ) {
			$character  = $type->size * self::CHARACTER;
			$character *= 'uppercase' === $type->transform ? 1.2 : 1;
			$character *= ( (int) $type->weight ?: 400 ) < 600 ? 0.95 : 1; // phpcs:ignore Universal.Operators.DisallowShortTernary.Found -- `bold` counts as 400, as in the editor.
			$character += (float) $type->spacing;
			$wanted     = Js::round( (int) preg_match_all( '/./su', $ctx->fill( $label ) ) * $character + $pad_x * 2 + $border * 2 );
			$width      = min( max( 120, $wanted ), $width );
		}

		$vml = '<!--[if mso]>
<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' . $url . '" style="height:' . Js::number( $height ) . 'px;v-text-anchor:middle;width:' . $width . 'px;" arcsize="' . min( 50, Js::round( $radius / $height * 100 ) ) . '%" '
			. ( null === $stroke ? 'stroke="f"' : 'strokecolor="' . $stroke . '" strokeweight="' . Js::number( $border ) . 'px"' ) . ' ' . ( $outline ? 'filled="f"' : 'fillcolor="' . $fill . '"' ) . '>
<w:anchorlock/>
<center style="' . Css::style( $letters ) . '">' . $text . '</center>
</v:roundrect>
<![endif]-->';

		$cell  = [
			'background-color' => $outline ? null : $fill,
			'border-radius'    => Js::number( $radius ) . 'px',
			'padding'          => Js::number( $pad_y ) . 'px ' . Js::number( $pad_x ) . 'px',
			'border'           => null === $stroke ? null : Js::number( $border ) . 'px solid ' . $stroke,
			'text-align'       => 'center',
		];
		$link  = [ 'display' => 'inline-block' ] + $letters + [
			'text-decoration' => 'none',
			'line-height'     => $line . 'px',
		];
		$table = [
			'border-collapse' => 'separate',
			'width'           => $full ? '100%' : null,
			'margin'          => $full ? null : Row::margin( $align ),
		];
		$html  = '<!--[if !mso]><!-- -->' . Row::TABLE . ( $full ? ' width="100%"' : Row::align_attribute( $align ) ) . ' style="' . Css::style( $table ) . '"><tr><td' . ( $full ? ' align="center"' : '' ) . ( $outline ? '' : Css::bgcolor( $fill ) ) . ' style="' . Css::style( $cell ) . '"><a href="' . $url . '" style="' . Css::style( $link ) . '">' . $text . '</a></td></tr></table><!--<![endif]-->';
		return Row::aligned( $vml . $html, $align, $padding );
	}
}
