<?php
/**
 * Divider and spacer.
 *
 * @package ImaginaSignatures\Render\Block
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render\Block;

use ImaginaSignatures\Render\Context;
use ImaginaSignatures\Render\Css;
use ImaginaSignatures\Render\Js;
use ImaginaSignatures\Render\Row;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/blocks/{divider,spacer}`.
 *
 * @since 1.4.0
 */
final class Rule {

	/**
	 * Draws a divider.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function divider( array $block, Context $ctx ): string {
		$border  = Js::map( $block, 'border' );
		$line    = Css::px( $border['width'] ?? null, 0, 20, 1 ) . 'px ' . Css::border_style( $border['style'] ?? null ) . ' ' . Css::color( $border['color'] ?? null, '#e5e7eb' );
		$padding = $block['padding'] ?? null;
		$align   = Row::align( $block['align'] ?? null );
		$margin  = Row::margin( $align );

		if ( 'px' === ( $block['width_unit'] ?? null ) ) {
			$available = max( 1, (int) floor( $ctx->available - Css::horizontal_padding( $padding ) ) );
			$attribute = (string) min( Css::int_px( $block['width_px'] ?? null, 1, 4000, $available ), $available );
			// A line longer than a phone's screen shrinks with it.
			$width = ( (int) $attribute > $ctx->narrow_width() ? '100%;max-width:' : '' ) . $attribute . 'px';
		} else {
			$attribute = Css::int_px( $block['width_percent'] ?? null, 1, 100, 100 ) . '%';
			$width     = $attribute;
		}

		$table = '<table role="presentation" width="' . $attribute . '"' . Row::align_attribute( $align ) . ' cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:' . $width . ( null === $margin ? '' : ';margin:' . $margin ) . '"><tr><td height="1" style="border-top:' . $line . ';font-size:1px;line-height:1px;height:1px">&nbsp;</td></tr></table>';
		return Row::aligned( $table, $align, Css::padding( $padding ) );
	}

	/**
	 * Draws a spacer.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 *
	 * @return string
	 */
	public static function spacer( array $block ): string {
		return Row::TABLE . ' style="border-collapse:collapse;width:100%"><tr><td style="height:' . Css::px( $block['height'] ?? null, 0, 400, 16 ) . 'px;font-size:0;line-height:0">&nbsp;</td></tr></table>';
	}
}
