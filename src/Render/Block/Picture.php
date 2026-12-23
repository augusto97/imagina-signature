<?php
/**
 * Image, photo and banner.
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
 * Port of `core/blocks/{image,avatar,banner}`.
 *
 * @since 1.4.0
 */
final class Picture {

	private const MAX_RING = 12;

	/** Photos of the templates: samples, never a person's own. */
	private const SAMPLE = '/\/templates\/avatar-[0-9]+\.png(?:\?.*)?$/iD';

	/**
	 * Draws an image.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function image( array $block, Context $ctx ): string {
		$link = self::link( $block, $ctx );
		if ( null === $link ) {
			return '';
		}
		$border    = Js::map( $block, 'border' );
		$thickness = Css::int_px( $border['width'] ?? null, 0, 20, 0 );
		$radius    = Css::num( $block['border_radius'] ?? null, 0, 999, 0 );
		$available = $ctx->available - Css::horizontal_padding( $block['padding'] ?? null ) - $thickness * 2;
		$natural   = self::positive( $block['natural_width'] ?? null, 20000 );
		$requested = self::positive( $block['width'] ?? null );
		if ( 0 !== $requested ) {
			$width = Context::clamp( $requested, $available );
		} else {
			$requested = $natural;
			$width     = 0 === $natural ? 0 : max( 1, min( $natural, (int) floor( $available ) ) );
		}

		$height         = 0;
		$natural_height = self::positive( $block['natural_height'] ?? null, 20000 );
		$own_height     = self::positive( $block['height'] ?? null );
		if ( $width > 0 && false !== ( $block['lock_aspect'] ?? true ) && 0 !== $natural && 0 !== $natural_height ) {
			$height = max( 1, Js::round( $width * $natural_height / $natural ) );
		} elseif ( $width > 0 && 0 !== $own_height ) {
			$height = max( 1, Js::round( $own_height * $width / max( 1, $requested ) ) );
		}

		$style = [
			'border'        => $thickness > 0 ? $thickness . 'px ' . Css::border_style( $border['style'] ?? null ) . ' ' . Css::color( $border['color'] ?? null, '#e5e7eb' ) : 0,
			'border-radius' => $radius > 0 ? Js::number( $radius ) . 'px' : null,
		];
		return self::place( $block, $ctx, $link, $width, $height, $style, Row::align( $block['align'] ?? null ) );
	}

	/**
	 * Draws a banner.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function banner( array $block, Context $ctx ): string {
		$link = self::link( $block, $ctx );
		if ( null === $link ) {
			return '';
		}
		$available = max( 1, (int) floor( $ctx->available - Css::horizontal_padding( $block['padding'] ?? null ) ) );
		$width     = Css::int_px( $block['width'] ?? null, 0, 4000, 0 );
		$width     = 0 === $width || true === ( $block['full_width'] ?? null ) ? $available : Context::clamp( $width, $available );
		$natural   = self::positive( $block['natural_width'] ?? null, 20000 );
		$height    = self::positive( $block['natural_height'] ?? null, 20000 );
		$height    = 0 === $natural || 0 === $height ? 0 : max( 1, Js::round( $width * $height / $natural ) );
		$radius    = Css::num( $block['border_radius'] ?? null, 0, 999, 0 );
		return self::place( $block, $ctx, $link, $width, $height, [ 'border-radius' => $radius > 0 ? Js::number( $radius ) . 'px' : null ], Row::align( $block['align'] ?? null, 'center' ) );
	}

	/**
	 * Draws a person's photo.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function avatar( array $block, Context $ctx ): string {
		$src       = Js::str( $block, 'src' );
		$processed = Js::map( $block, 'processed' );
		$source    = is_string( $processed['source_url'] ?? null ) ? $processed['source_url'] : null;
		$filled    = Js::trim( $ctx->fill( $src ) );
		if ( '' === $filled || 1 === preg_match( self::SAMPLE, $filled ) || ( null !== $source && 1 === preg_match( self::SAMPLE, Js::trim( $ctx->fill( $source ) ) ) ) ) {
			return '';
		}

		$shape = $block['shape'] ?? null;
		$align = Row::align( $block['align'] ?? null );
		$size  = Context::clamp( Css::int_px( $block['size'] ?? null, 8, 800, 64 ), $ctx->available - Css::horizontal_padding( $block['padding'] ?? null ) );
		$ring  = min( Css::int_px( $block['ring_width'] ?? null, 0, self::MAX_RING, 0 ), intdiv( $size, 4 ) );
		if ( null !== $source && Css::int_px( $processed['ring_width'] ?? null, 0, self::MAX_RING, 0 ) > 0 ) {
			$ring = 0; // Already part of the picture.
		}
		$inner = max( 1, $size - $ring * 2 );
		$style = self::style(
			[
				'width'         => $inner . 'px',
				'height'        => null !== $source && $size > $ctx->narrow_width() ? 'auto' : $inner . 'px',
				'border-radius' => self::radius( $shape, $inner ),
				'object-fit'    => 'cover',
			],
			$ring > 0 ? 'left' : $align
		);
		$link  = Js::trim( Js::str( $block, 'link' ) );
		$html  = '<img src="' . Css::attr( $src ) . '" alt="' . Css::attr( self::alt( $block, $ctx ) ) . '" width="' . $inner . '" height="' . $inner . '" style="' . $style . '" />';
		if ( '' !== $link && ! BlankFields::is_broken_link( $link, $ctx->variables ) ) {
			$html = '<a href="' . Css::attr( $link ) . '">' . $html . '</a>';
		}
		if ( $ring > 0 ) {
			$color = Css::color( $block['ring_color'] ?? null, '#ffffff' );
			$table = [
				'border-collapse' => 'separate',
				'margin'          => Row::margin( $align ),
			];
			$cell  = [
				'padding'          => $ring . 'px',
				'background-color' => $color,
				'border-radius'    => self::radius( $shape, $size ),
			];
			$html  = Row::TABLE . ' style="' . Css::style( $table ) . '"><tr><td' . Css::bgcolor( $color ) . ' style="' . Css::style( $cell ) . '">' . $html . '</td></tr></table>';
		}
		return self::row( $html, $block, $align );
	}

	/**
	 * The link of a picture.
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string|null Null when the picture must not be drawn: it has
	 *                     no address, or it only served a missing link.
	 */
	private static function link( array $block, Context $ctx ): ?string {
		$src  = Js::str( $block, 'src' );
		$link = Js::trim( Js::str( $block, 'link' ) );
		if ( '' === Js::trim( $ctx->fill( $src ) ) ) {
			return null;
		}
		if ( ! BlankFields::is_broken_link( $link, $ctx->variables ) ) {
			return $link;
		}
		return false === strpos( $link, '{{' ) || BlankFields::shows_filled( $src, $ctx->variables ) ? '' : null;
	}

	/**
	 * An image or banner in its row, with a still picture for Outlook
	 * when it is animated.
	 *
	 * @param array<string, mixed> $block  Block.
	 * @param Context              $ctx    Context.
	 * @param string               $link   Address, or ''.
	 * @param int                  $width  Width, 0 when unknown.
	 * @param int                  $height Height, 0 when unknown.
	 * @param array<string, mixed> $style  Extra declarations.
	 * @param string               $align  Alignment.
	 *
	 * @return string
	 */
	private static function place( array $block, Context $ctx, string $link, int $width, int $height, array $style, string $align ): string {
		$alt  = self::alt( $block, $ctx );
		$draw = static function ( string $src ) use ( $alt, $link, $width, $height, $style, $align ): string {
			$img = '<img src="' . Css::attr( $src ) . '" alt="' . Css::attr( $alt ) . '"'
				. ( $width > 0 ? ' width="' . $width . '"' : '' ) . ( $height > 0 ? ' height="' . $height . '"' : '' )
				. ' style="' . self::style( $style, $align ) . '" />';
			return '' === $link ? $img : '<a href="' . Css::attr( $link ) . '">' . $img . '</a>';
		};

		$html  = $draw( Js::str( $block, 'src' ) );
		$still = Js::trim( Js::str( $block, 'static_fallback_url' ) );
		if ( '' !== $still ) {
			$html = '<!--[if !mso]><!-->' . $html . '<!--<![endif]--><!--[if mso]>' . $draw( $still ) . '<![endif]-->';
		}
		return self::row( $html, $block, $align );
	}

	/**
	 * Full-width row of a picture.
	 *
	 * @param string               $html  Markup.
	 * @param array<string, mixed> $block Block.
	 * @param string               $align Alignment.
	 *
	 * @return string
	 */
	private static function row( string $html, array $block, string $align ): string {
		// Fixed layout: a picture that isn't loaded can't widen the page on a phone.
		return Row::cell(
			$html,
			$align,
			[
				'padding'    => Css::padding( $block['padding'] ?? null ),
				'text-align' => $align,
			],
			'fixed'
		);
	}

	/**
	 * `style` of an `<img>`.
	 *
	 * @param array<string, mixed> $extra Declarations that replace or add to the common ones.
	 * @param string               $align Alignment.
	 *
	 * @return string
	 */
	private static function style( array $extra, string $align ): string {
		$common = [
			'display'         => 'block',
			'border'          => 0,
			'outline'         => 'none',
			'text-decoration' => 'none',
			'max-width'       => '100%',
			'height'          => 'auto',
			'margin'          => Row::margin( $align ),
		];
		return Css::style( array_merge( $common, $extra ) );
	}

	/**
	 * Alternative text.
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	private static function alt( array $block, Context $ctx ): string {
		return BlankFields::clean( Js::str( $block, 'alt' ), $ctx->variables );
	}

	/**
	 * Corner radius of a photo.
	 *
	 * @param mixed $shape circle, rounded or square.
	 * @param int   $size  Size.
	 *
	 * @return string|null
	 */
	private static function radius( $shape, int $size ): ?string {
		if ( 'square' === $shape ) {
			return null;
		}
		return 'rounded' === $shape ? Js::round( $size * 0.2 ) . 'px' : '50%';
	}

	/**
	 * A whole number of pixels above zero, or 0.
	 *
	 * @param mixed $value Raw value.
	 * @param int   $max   Largest.
	 *
	 * @return int
	 */
	private static function positive( $value, int $max = 4000 ): int {
		$n = Js::parse_float( $value );
		return null === $n || $n <= 0 ? 0 : Css::int_px( $n, 1, $max, 1 );
	}
}
