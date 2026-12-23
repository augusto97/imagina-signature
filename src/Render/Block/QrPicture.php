<?php
/**
 * QR code.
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

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/blocks/qr-code`. The picture always matches the person:
 * it is made here when it doesn't exist.
 *
 * @since 1.4.0
 */
final class QrPicture {

	/**
	 * Draws a QR code.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function draw( array $block, Context $ctx ): string {
		$data = Js::str( $block, 'data' );
		if ( BlankFields::is_blank_url( $data, $ctx->variables ) ) {
			return '';
		}
		$wanted = Css::int_px( $block['size'] ?? null, 16, 1000, 120 );
		$url    = $ctx->files->qr_code( $ctx->fill( $data ), $wanted, Css::color( $block['color'] ?? null, '#000000' ), Css::color( $block['background_color'] ?? null, '#ffffff' ) );
		if ( '' === $url ) {
			return '';
		}
		$size    = Context::clamp( $wanted, $ctx->available - Css::horizontal_padding( $block['padding'] ?? null ) );
		$caption = BlankFields::clean( Js::str( $block, 'caption' ), $ctx->variables );
		$align   = Row::align( $block['align'] ?? null );
		$margin  = Row::margin( $align );
		$inner   = Row::TABLE . Row::align_attribute( $align ) . ' style="border-collapse:collapse' . ( null === $margin ? '' : ';margin:' . $margin ) . '"><tr><td style="text-align:center">'
			. '<img src="' . Css::attr( $url ) . '" alt="' . Css::attr( '' === $caption ? __( 'QR code', 'imagina-signatures' ) : $caption ) . '" width="' . $size . '" height="' . $size . '" style="display:block;border:0;margin:0 auto;max-width:100%;height:auto" />'
			. ( '' === $caption ? '' : '<div style="margin-top:4px;font-size:11px;color:#475569">' . Css::attr( $caption ) . '</div>' ) . '</td></tr></table>';
		return Row::aligned( $inner, $align, Css::padding( $block['padding'] ?? null ) );
	}
}
