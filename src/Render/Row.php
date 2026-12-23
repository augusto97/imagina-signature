<?php
/**
 * Tables that place something in a line.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `blocks/text/blockLayout.ts` and `compiler/wrap-row.ts`.
 *
 * @since 1.4.0
 */
final class Row {

	public const TABLE = '<table role="presentation" cellpadding="0" cellspacing="0" border="0"';

	/** Declarations of a cell whose items must leave no gap between lines. */
	public const NO_TEXT = [
		'font-size'   => 0,
		'line-height' => 0,
	];

	/**
	 * `left`, `center` or `right`.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed  $value    Raw value.
	 * @param string $fallback Used when it is something else.
	 *
	 * @return string
	 */
	public static function align( $value, string $fallback = 'left' ): string {
		return in_array( $value, [ 'left', 'center', 'right' ], true ) ? $value : $fallback;
	}

	/**
	 * ` align="…"` of a table; nothing when it is on the left.
	 *
	 * @since 1.4.0
	 *
	 * @param string $align Alignment.
	 *
	 * @return string
	 */
	public static function align_attribute( string $align ): string {
		return 'left' === $align ? '' : ' align="' . $align . '"';
	}

	/**
	 * `margin` that aligns a block element.
	 *
	 * @since 1.4.0
	 *
	 * @param string $align Alignment.
	 *
	 * @return string|null
	 */
	public static function margin( string $align ): ?string {
		return [
			'center' => '0 auto',
			'right'  => '0 0 0 auto',
		][ $align ] ?? null;
	}

	/**
	 * A full-width row that aligns what it holds.
	 *
	 * @since 1.4.0
	 *
	 * @param string $inner   Markup.
	 * @param string $align   Alignment.
	 * @param string $padding `padding` value.
	 *
	 * @return string
	 */
	public static function aligned( string $inner, string $align, string $padding ): string {
		return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%"><tr><td align="' . $align . '" style="padding:' . $padding . ';text-align:' . $align . '">' . $inner . '</td></tr></table>';
	}

	/**
	 * A full-width table with one cell.
	 *
	 * @since 1.4.0
	 *
	 * @param string               $inner Markup.
	 * @param string               $align Alignment.
	 * @param array<string, mixed> $style Declarations of the cell.
	 * @param string               $layout `table-layout`, '' for the default.
	 *
	 * @return string
	 */
	public static function cell( string $inner, string $align, array $style, string $layout = '' ): string {
		return self::TABLE . ' width="100%" style="border-collapse:collapse;width:100%' . ( '' === $layout ? '' : ';table-layout:' . $layout ) . '"><tr><td align="' . $align . '" style="' . Css::style( $style ) . '">' . $inner . '</td></tr></table>';
	}

	/**
	 * Items side by side that continue on the next line when they don't fit.
	 *
	 * @since 1.4.0
	 *
	 * @param array<int, array{0: string, 1: float|int}> $items Markup and the space after it.
	 * @param string                                     $dir   Direction.
	 *
	 * @return string
	 */
	public static function wrapping( array $items, string $dir ): string {
		$side = 'padding-' . Direction::end_side( $dir );
		$out  = '';
		foreach ( $items as $i => [ $html, $gap ] ) {
			$space = $gap > 0 ? Js::number( (float) $gap ) . 'px' : null;
			$cell  = '<td valign="middle"' . ( null === $space ? '' : ' style="' . $side . ':' . $space . '"' ) . '>';
			$style = [
				'display'        => 'inline-block',
				'vertical-align' => 'middle',
				$side            => $space,
			];
			$out  .= '<!--[if mso]>' . ( 0 === $i ? self::TABLE . '><tr>' : '</td>' ) . $cell . '<![endif]--><div style="' . Css::style( $style ) . '">' . $html . '</div>';
		}
		return $out . '<!--[if mso]></td></tr></table><![endif]-->';
	}
}
