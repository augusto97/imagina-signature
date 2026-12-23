<?php
/**
 * Text, heading and disclaimer.
 *
 * @package ImaginaSignatures\Render\Block
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render\Block;

use ImaginaSignatures\Render\BlankFields;
use ImaginaSignatures\Render\Context;
use ImaginaSignatures\Render\Css;
use ImaginaSignatures\Render\Direction;
use ImaginaSignatures\Render\Js;
use ImaginaSignatures\Render\PlainText;
use ImaginaSignatures\Render\RichText;
use ImaginaSignatures\Render\Row;
use ImaginaSignatures\Render\Typography;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/blocks/{text,heading,disclaimer}`.
 *
 * @since 1.4.0
 */
final class Text {

	/**
	 * Draws a text block.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function draw( array $block, Context $ctx ): string {
		return self::cell( Js::text( $block['content'] ?? '' ), $block, $ctx, Typography::TEXT );
	}

	/**
	 * Draws a heading.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function heading( array $block, Context $ctx ): string {
		return self::cell( self::content( $block ), $block, $ctx, Typography::HEADING );
	}

	/**
	 * Draws a disclaimer.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function disclaimer( array $block, Context $ctx ): string {
		return self::cell( self::content( $block ), $block, $ctx, Typography::DISCLAIMER );
	}

	/**
	 * The rich version of a heading or disclaimer while it still says
	 * the same as the plain one; otherwise the plain one.
	 *
	 * @param array<string, mixed> $block Block.
	 *
	 * @return string
	 */
	private static function content( array $block ): string {
		$plain = Js::text( $block['content'] ?? '' );
		$html  = Js::str( $block, 'content_html' );
		if ( '' !== Js::trim( $html ) && self::comparable( PlainText::from_html( $html ) ) === self::comparable( $plain ) ) {
			return $html;
		}
		return str_replace( [ "\r\n", "\n" ], '<br>', Css::attr( $plain ) );
	}

	/**
	 * A text with every run of spaces as one.
	 *
	 * @param string $text Text.
	 *
	 * @return string
	 */
	private static function comparable( string $text ): string {
		return Js::trim( (string) preg_replace( '/[' . Js::SPACE . ']+/u', ' ', $text ) );
	}

	/**
	 * One cell with rich text.
	 *
	 * @param string               $html     Content.
	 * @param array<string, mixed> $block    Block.
	 * @param Context              $ctx      Context.
	 * @param array<string, mixed> $defaults Typography defaults.
	 *
	 * @return string
	 */
	private static function cell( string $html, array $block, Context $ctx, array $defaults ): string {
		$type    = new Typography( Js::map( $block, 'style' ), $ctx->canvas, $defaults );
		$link    = $ctx->canvas['link_color'] ?? null;
		$safe    = RichText::sanitize( $html, is_string( $link ) ? $link : null );
		$content = BlankFields::clean( $safe, $ctx->variables, true );
		if ( '' !== $safe && '' === $content ) {
			return '';
		}
		if ( 'rtl' === $ctx->dir ) {
			$content = Direction::isolate_variables( $content, $ctx->variables );
		}
		if ( null !== $type->line_height_px ) {
			$content = self::scale_line_heights( $content, $type->line_height );
		}
		$style = $type->declarations() + [ 'padding' => Css::padding( $block['padding'] ?? null ) ];
		return Row::TABLE . ' style="border-collapse:collapse;width:100%;"><tr><td style="' . Css::style( $style ) . '">' . $content . '</td></tr></table>';
	}

	/**
	 * Gives every span with its own size its own line height.
	 *
	 * @param string $html        Rich text.
	 * @param float  $line_height Factor.
	 *
	 * @return string
	 */
	private static function scale_line_heights( string $html, float $line_height ): string {
		return (string) preg_replace_callback(
			'/<span style="([^"]*)">/',
			static function ( array $m ) use ( $line_height ): string {
				if ( 1 === preg_match( '/(?:^|;)line-height:/', $m[1] ) || 1 !== preg_match( '/(?:^|;)font-size:(\d+(?:\.\d+)?)px/', $m[1], $size ) ) {
					return $m[0];
				}
				return '<span style="' . $m[1] . ';line-height:' . Js::round( (float) $size[1] * $line_height ) . 'px">';
			},
			$html
		);
	}
}
