<?php
/**
 * Background, borders, padding and width around a block.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/box.ts` and `core/schema/box.ts`.
 *
 * @since 1.4.0
 */
final class Box {

	private const SIDES = [ 'top', 'right', 'bottom', 'left' ];

	/**
	 * Whether a box draws nothing.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $box Box.
	 *
	 * @return bool
	 */
	public static function is_empty( array $box ): bool {
		if ( '' !== Js::trim( Js::str( $box, 'background_color' ) )
			|| [] !== array_filter( self::borders( $box ) )
			|| self::positive( $box['border_radius'] ?? null ) > 0
			|| self::positive( $box['width'] ?? null ) > 0
			|| 'left' !== Row::align( $box['align'] ?? null ) ) {
			return false;
		}
		foreach ( self::SIDES as $side ) {
			if ( self::positive( Js::get( $box, 'padding', $side ) ) > 0 ) {
				return false;
			}
		}
		return true;
	}

	/**
	 * The border of each side, null where there is none.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $box Box.
	 *
	 * @return array<string, array<string, mixed>|null>
	 */
	public static function borders( array $box ): array {
		$out = [];
		foreach ( self::SIDES as $side ) {
			$border       = $box[ 'border_' . $side ] ?? $box['border'] ?? null;
			$out[ $side ] = self::is_visible( $border ) ? $border : null;
		}
		return $out;
	}

	/**
	 * Whether a border has a width.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $border Border.
	 *
	 * @return bool
	 */
	public static function is_visible( $border ): bool {
		return is_array( $border ) && Js::is_positive( $border['width'] ?? null );
	}

	/**
	 * Width of a border.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed>|null $border Border.
	 *
	 * @return float
	 */
	public static function border_width( ?array $border ): float {
		return null === $border ? 0.0 : Css::num( $border['width'] ?? null, 0, 50, 0 );
	}

	/**
	 * Border declarations, one shorthand when the four sides match.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed>                $box       Box.
	 * @param array<string, array<string, mixed>> $overrides Side → border that replaces it.
	 *
	 * @return array<string, string>
	 */
	public static function border_declarations( array $box, array $overrides = [] ): array {
		$css = [];
		foreach ( array_merge( self::borders( $box ), $overrides ) as $side => $border ) {
			$color = null === $border ? null : Css::parse_color( $border['color'] ?? null );
			if ( null !== $color ) {
				$css[ 'border-' . $side ] = Css::px( $border['width'] ?? null, 0, 50 ) . 'px ' . Css::border_style( $border['style'] ?? null ) . ' ' . $color;
			}
		}
		if ( 4 === count( $css ) && 1 === count( array_unique( $css ) ) ) {
			return [ 'border' => (string) reset( $css ) ];
		}
		return $css;
	}

	/**
	 * Puts a block in its box.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed>       $box  Box.
	 * @param Context                    $ctx  Context.
	 * @param callable( Context ):string $draw Draws the block in the width that is left.
	 *
	 * @return string '' when the block draws nothing.
	 */
	public static function wrap( array $box, Context $ctx, callable $draw ): string {
		$narrow = $ctx->narrow_width();
		$fixed  = self::fixed_width( $box, $ctx->available );
		$inner  = $draw( $ctx->within( self::inner_width( $box, $ctx->available ), self::inner_width( $box, $narrow ) ) );
		if ( '' === $inner ) {
			return '';
		}

		$align  = Row::align( $box['align'] ?? null );
		$radius = Css::num( $box['border_radius'] ?? null, 0, 999, 0 );
		$cell   = [ 'background-color' => Css::parse_color( $box['background_color'] ?? null ) ] + self::border_declarations( $box ) + [
			'border-radius' => $radius > 0 ? Js::number( $radius ) . 'px' : null,
			'padding'       => isset( $box['padding'] ) ? Css::padding( $box['padding'] ) : null,
			'text-align'    => 'left' === $align ? null : $align,
		];
		$style  = [
			'border-collapse'  => 'separate',
			'border-spacing'   => 0,
			'width'            => null === $fixed ? '100%' : $fixed . 'px',
			'max-width'        => $fixed > $narrow ? '100%' : null,
			'margin'           => null !== $fixed && 'center' === $align ? '0 auto' : null,
			'mso-table-lspace' => '0pt',
			'mso-table-rspace' => '0pt',
		];
		$table  = Row::TABLE . ' width="' . ( $fixed ?? '100%' ) . '"' . ( null !== $fixed && 'center' === $align ? ' align="center"' : '' ) . ' style="' . Css::style( $style ) . '">'
			. '<tr><td' . Css::bgcolor( $box['background_color'] ?? null ) . Row::align_attribute( $align ) . ' style="' . Css::style( $cell ) . '">' . $inner . '</td></tr></table>';

		if ( null !== $fixed && 'right' === $align ) {
			return Row::TABLE . ' width="100%" style="border-collapse:collapse;width:100%;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td align="right" style="text-align:right">' . $table . '</td></tr></table>';
		}
		return $table;
	}

	/**
	 * The width a box asks for, limited to what there is.
	 *
	 * @param array<string, mixed> $box       Box.
	 * @param int                  $available Usable width.
	 *
	 * @return int|null Null: as wide as possible.
	 */
	private static function fixed_width( array $box, int $available ): ?int {
		if ( ! Js::is_positive( $box['width'] ?? null ) ) {
			return null;
		}
		return min( Css::int_px( $box['width'], 1, 4000, $available ), max( 1, $available ) );
	}

	/**
	 * What a box leaves for the block.
	 *
	 * @param array<string, mixed> $box       Box.
	 * @param int                  $available Usable width.
	 *
	 * @return int
	 */
	private static function inner_width( array $box, int $available ): int {
		$width   = self::fixed_width( $box, $available ) ?? max( 1, $available );
		$borders = self::borders( $box );
		foreach ( [ 'left', 'right' ] as $side ) {
			$width -= min( 400, self::positive( Js::get( $box, 'padding', $side ) ) );
			$width -= null === $borders[ $side ] ? 0 : min( 50, self::positive( $borders[ $side ]['width'] ) );
		}
		return max( 1, (int) floor( $width ) );
	}

	/**
	 * A number above zero, or 0.
	 *
	 * @param mixed $value Raw value.
	 *
	 * @return float
	 */
	private static function positive( $value ): float {
		return max( 0.0, Js::parse_float( $value ) ?? 0.0 );
	}
}
