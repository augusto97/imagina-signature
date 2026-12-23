<?php
/**
 * Draws the blocks of a design.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/compile-block.ts`.
 *
 * @since 1.4.0
 */
final class Blocks {

	/** Block type → what draws it. */
	private const TYPES = [
		'text'         => [ Block\Text::class, 'draw' ],
		'heading'      => [ Block\Text::class, 'heading' ],
		'disclaimer'   => [ Block\Text::class, 'disclaimer' ],
		'image'        => [ Block\Picture::class, 'image' ],
		'avatar'       => [ Block\Picture::class, 'avatar' ],
		'banner'       => [ Block\Picture::class, 'banner' ],
		'divider'      => [ Block\Rule::class, 'divider' ],
		'spacer'       => [ Block\Rule::class, 'spacer' ],
		'social_icons' => [ Block\SocialIcons::class, 'draw' ],
		'contact_row'  => [ Block\ContactRow::class, 'draw' ],
		'button_cta'   => [ Block\Button::class, 'draw' ],
		'vcard'        => [ Block\Button::class, 'card' ],
		'qr_code'      => [ Block\QrPicture::class, 'draw' ],
		'container'    => [ Block\Container::class, 'draw' ],
	];

	/**
	 * Draws several blocks, one after another.
	 *
	 * @since 1.4.0
	 *
	 * @param array<int, mixed> $blocks Blocks.
	 * @param Context           $ctx    Context.
	 *
	 * @return string
	 */
	public static function draw_all( array $blocks, Context $ctx ): string {
		$out = [];
		foreach ( $blocks as $block ) {
			$html = is_array( $block ) ? self::draw( $block, $ctx ) : '';
			if ( '' !== $html ) {
				$out[] = $html;
			}
		}
		return implode( "\n", $out );
	}

	/**
	 * Draws a block in its box.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string '' for hidden, unknown and empty blocks.
	 */
	public static function draw( array $block, Context $ctx ): string {
		$draw = self::TYPES[ Js::str( $block, 'type' ) ] ?? null;
		if ( null === $draw || false === ( $block['visible'] ?? true ) ) {
			return '';
		}
		$box = Js::map( $block, 'box' );
		if ( Box::is_empty( $box ) ) {
			return $draw( $block, $ctx );
		}
		return Box::wrap(
			$box,
			$ctx,
			static function ( Context $inner ) use ( $draw, $block ): string {
				return $draw( $block, $inner );
			}
		);
	}
}
