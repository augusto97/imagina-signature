<?php
/**
 * Social network icons.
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

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/blocks/social-icons`.
 *
 * @since 1.4.0
 */
final class SocialIcons {

	private const ALIASES = [
		'twitter'   => 'x',
		'x-twitter' => 'x',
		'web'       => 'website',
		'site'      => 'website',
		'mail'      => 'email',
	];

	private const HAS_SCHEME = '/^[a-z][a-z0-9+-]*:/i';

	/**
	 * Draws the icons.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function draw( array $block, Context $ctx ): string {
		$links = [];
		foreach ( self::items( $block ) as $item ) {
			$href = BlankFields::is_blank_url( $item['url'], $ctx->variables ) ? '' : self::href( $item['network'], $ctx->fill( $item['url'] ) );
			if ( '' !== $href ) {
				$links[] = [ $item['network'], $href ];
			}
		}
		if ( [] === $links || '' === $ctx->assets_url ) {
			return '';
		}

		$tone = $block['tone'] ?? null;
		if ( ! in_array( $tone, Icons::TONES, true ) ) {
			$tone = isset( $block['color'] ) && ! is_array( $block['items'] ?? null ) ? Icons::tone_for( $block['color'], 'brand' ) : 'brand';
		}
		$shape  = in_array( $block['shape'] ?? null, Icons::SHAPES, true ) ? $block['shape'] : 'circle';
		$size   = Css::int_px( $block['size'] ?? $block['icon_size'] ?? null, 16, 40, 24 );
		$space  = Css::int_px( $block['spacing'] ?? $block['gap'] ?? null, 0, 24, 8 );
		$align  = Row::align( $block['align'] ?? null );
		$narrow = $ctx->narrow_width() - Css::horizontal_padding( $block['padding'] ?? null );
		$wraps  = count( $links ) * $size + ( count( $links ) - 1 ) * $space > $narrow;
		$style  = Css::style( Icons::style( $size, Css::color( $ctx->canvas['text_color'] ?? null, '#111827' ) ) );
		$last   = count( $links ) - 1;

		$items = [];
		foreach ( $links as $i => [ $network, $href ] ) {
			$items[] = [
				'<a href="' . Css::attr( $href ) . '" style="text-decoration:none"><img src="' . Css::attr( Icons::url( $ctx, $network, $shape, $tone ) ) . '" width="' . $size . '" height="' . $size . '" alt="' . Css::attr( Icons::title( $network ) ) . '" style="' . $style . '"></a>',
				$i < $last ? $space : 0,
			];
		}

		$cell = [
			'padding'    => Css::padding( $block['padding'] ?? null ),
			'text-align' => $align,
		];
		if ( $wraps ) {
			return Row::cell( Row::wrapping( $items, $ctx->dir ), $align, $cell + Row::NO_TEXT );
		}

		$row = Row::TABLE . Row::align_attribute( $align ) . ' style="border-collapse:collapse"><tr>';
		foreach ( $items as [ $html, $gap ] ) {
			$row .= '<td valign="middle" style="' . Css::style(
				[
					'padding-' . Direction::end_side( $ctx->dir ) => $gap > 0 ? $gap . 'px' : null,
					'line-height' => 0,
					'font-size'   => 0,
				]
			) . '">' . $html . '</td>';
		}
		return Row::cell( $row . '</tr></table>', $align, $cell );
	}

	/**
	 * The networks of a block, also from the first schema.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 *
	 * @return array<int, array{network: string, url: string}>
	 */
	public static function items( array $block ): array {
		$current = is_array( $block['items'] ?? null );
		$out     = [];
		foreach ( $current ? $block['items'] : Js::map( $block, 'networks' ) as $item ) {
			if ( is_array( $item ) ) {
				$name  = strtolower( Js::trim( Js::text( $item[ $current ? 'network' : 'platform' ] ?? '' ) ) );
				$name  = self::ALIASES[ $name ] ?? $name;
				$out[] = [
					'network' => Icons::has( $name ) ? $name : 'website',
					'url'     => Js::str( $item, 'url' ),
				];
			}
		}
		return $out;
	}

	/**
	 * Address behind what was typed for a network.
	 *
	 * @since 1.4.0
	 *
	 * @param string $network Network.
	 * @param string $url     Typed value.
	 *
	 * @return string '' when there is none.
	 */
	public static function href( string $network, string $url ): string {
		$raw = Js::trim( $url );
		if ( 1 === preg_match( '/^(?:https?:)?\/*$/iD', $raw ) ) {
			return '';
		}
		$has_scheme = 1 === preg_match( self::HAS_SCHEME, $raw );
		if ( ! $has_scheme && 1 === preg_match( '/\{\{[^}]*\}\}/', $raw ) ) {
			return $raw;
		}
		if ( 'email' === $network && ! $has_scheme && 1 === preg_match( '/^[^\s\/:@]+@[^\s\/:@]+$/D', $raw ) ) {
			return 'mailto:' . $raw;
		}
		if ( 'whatsapp' === $network && 1 === preg_match( '/^\+?[\d' . Js::SPACE . '().-]{5,}$/uD', $raw ) ) {
			return 'https://wa.me/' . Phone::whatsapp( $raw );
		}
		return $has_scheme ? $raw : 'https://' . ltrim( $raw, '/' );
	}
}
