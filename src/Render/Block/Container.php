<?php
/**
 * Columns.
 *
 * @package ImaginaSignatures\Render\Block
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render\Block;

use ImaginaSignatures\Render\Blocks;
use ImaginaSignatures\Render\Box;
use ImaginaSignatures\Render\Context;
use ImaginaSignatures\Render\Css;
use ImaginaSignatures\Render\Direction;
use ImaginaSignatures\Render\Js;
use ImaginaSignatures\Render\Row;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/blocks/container` (`compileContainer.ts`, `geometry.ts`)
 * and of `normalizeWidths()`.
 *
 * A measured column is an array: `column`, `percent`, `outer` (its share
 * of the width), `inner` (what its blocks can use), `gap_left`,
 * `gap_right` and `divider`; a drawn one also has `html`.
 *
 * @since 1.4.0
 */
final class Container {

	private const MIN_PERCENT = 10;

	/** Space between two columns once they are stacked. */
	private const STACK_GAP = 8;
	/** Width left free so rounding never stacks columns that fit. */
	private const STACK_SLACK = 2;

	/** Blocks that alone don't justify a column. */
	private const LAYOUT = [ 'spacer', 'divider' ];

	private const NO_OUTLOOK_SPACE = [
		'mso-table-lspace' => '0pt',
		'mso-table-rspace' => '0pt',
	];

	/**
	 * Draws a container.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $block Block.
	 * @param Context              $ctx   Context.
	 *
	 * @return string
	 */
	public static function draw( array $block, Context $ctx ): string {
		$all   = array_values( array_filter( Js::map( $block, 'columns' ), 'is_array' ) );
		$cells = self::cells( $block, $all, $ctx );
		$kept  = [];
		foreach ( $cells as $cell ) {
			if ( ! $cell['blank'] ) {
				$kept[] = $cell['column'];
			}
		}
		if ( count( $kept ) < count( $all ) ) {
			if ( [] === array_filter( $kept, [ self::class, 'has_content' ] ) ) {
				return '';
			}
			// The columns that are left share the width.
			$cells = self::cells( $block, $kept, $ctx );
		}
		if ( [] === $cells ) {
			return '';
		}

		$table = [
			'border-collapse' => 'collapse',
			'border-spacing'  => null,
			'width'           => '100%',
		];
		foreach ( $all as $column ) {
			if ( Css::num( Js::get( $column, 'box', 'border_radius' ), 0, 999, 0 ) > 0 ) {
				$table['border-collapse'] = 'separate';
				$table['border-spacing']  = 0;
			}
		}
		return self::stacks( $block ) && count( $cells ) > 1 ? self::stacked( $cells, $table, $ctx ) : self::fixed( $cells, $table, $ctx );
	}

	/**
	 * Whether the columns go one under another on a phone.
	 *
	 * @param array<string, mixed> $block Block.
	 *
	 * @return bool
	 */
	private static function stacks( array $block ): bool {
		return true === ( $block['stack_on_mobile'] ?? null );
	}

	/**
	 * Whether a column has something besides dividers and spacers.
	 *
	 * @param array<string, mixed> $column Column.
	 *
	 * @return bool
	 */
	private static function has_content( array $column ): bool {
		foreach ( Js::map( $column, 'children' ) as $child ) {
			if ( is_array( $child ) && false !== ( $child['visible'] ?? true ) && ! in_array( $child['type'] ?? null, self::LAYOUT, true ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Measures and draws the columns.
	 *
	 * @param array<string, mixed>             $block   Block.
	 * @param array<int, array<string, mixed>> $columns Columns.
	 * @param Context                          $ctx     Context.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function cells( array $block, array $columns, Context $ctx ): array {
		$narrow = $ctx->narrow_width();
		$stacks = self::stacks( $block ) && count( $columns ) > 1;
		$phone  = self::measure( $block, $columns, $narrow );
		$cells  = self::measure( $block, $columns, $ctx->available - ( $stacks ? count( $columns ) - 1 + self::STACK_SLACK : 0 ) );
		foreach ( $cells as $i => $cell ) {
			$inner    = $ctx->within( $cell['inner'], $stacks ? max( 1, $narrow - ( $cell['outer'] - $cell['inner'] ) ) : $phone[ $i ]['inner'] );
			$children = array_values( array_filter( Js::map( $cell['column'], 'children' ), 'is_array' ) );
			$html     = Blocks::draw_all( $children, $inner );
			$blank    = self::has_content( $cell['column'] );
			if ( $blank && '' !== $html ) {
				$content = array_filter(
					$children,
					static function ( array $child ): bool {
						return ! in_array( $child['type'] ?? null, self::LAYOUT, true );
					}
				);
				$blank   = '' === Blocks::draw_all( $content, $inner );
			}
			$cells[ $i ] += [
				'html'  => '' === $html ? '&nbsp;' : $html,
				'blank' => $blank,
			];
		}
		return $cells;
	}

	/**
	 * Width of every column.
	 *
	 * @param array<string, mixed>             $block     Block.
	 * @param array<int, array<string, mixed>> $columns   Columns.
	 * @param int                              $available Usable width.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function measure( array $block, array $columns, int $available ): array {
		$count   = count( $columns );
		$total   = max( 1, $available );
		$percent = self::percentages( array_column( $columns, 'width' ) + array_fill( 0, $count, null ) );
		$half    = Css::num( $block['gap'] ?? null, 0, 200, 0 ) / 2;
		$divider = Js::map( $block, 'divider' );
		$divider = Box::is_visible( $divider ) && null !== Css::parse_color( $divider['color'] ?? null ) ? $divider : null;

		$out  = [];
		$used = 0.0;
		$sum  = 0;
		$edge = 0;
		foreach ( $columns as $i => $column ) {
			$sum  += $percent[ $i ];
			$next  = $count - 1 === $i ? $total : Js::round( $total * $sum / 100 );
			$outer = max( 1, $next - $edge );
			$edge  = $next;

			$box      = Js::map( $column, 'box' );
			$borders  = Box::borders( $box );
			$line     = $i > 0 ? $divider : null;
			$left     = $i > 0 ? $half : 0.0;
			$right    = $i < $count - 1 ? $half : 0.0;
			$consumed = $left + $right + Box::border_width( $line ?? $borders['left'] ) + Box::border_width( $borders['right'] ) + Css::horizontal_padding( $box['padding'] ?? null );
			$used    += $consumed;
			$out[]    = [
				'column'    => $column,
				'percent'   => $percent[ $i ],
				'outer'     => $outer,
				'inner'     => max( 1, (int) floor( $outer - $consumed ) ),
				'gap_left'  => $left,
				'gap_right' => $right,
				'divider'   => $line,
			];
		}
		if ( ! self::stacks( $block ) ) {
			// Outlook shares what is left after paddings by percentage.
			foreach ( $out as $i => $cell ) {
				$out[ $i ]['inner'] = max( 1, min( $cell['inner'], (int) floor( ( $total - $used ) * $cell['percent'] / 100 ) ) );
			}
		}
		return $out;
	}

	/**
	 * Whole percentages that add up to 100, none under 10.
	 *
	 * @param array<int, mixed> $widths Raw widths.
	 *
	 * @return int[]
	 */
	private static function percentages( array $widths ): array {
		$count = count( $widths );
		if ( $count < 2 ) {
			return array_fill( 0, $count, 100 );
		}
		$raw = [];
		foreach ( $widths as $width ) {
			$n     = Js::parse_float( $width ) ?? 0;
			$raw[] = $n > 0 ? $n : 100 / $count;
		}
		$sum = array_sum( $raw );
		$out = [];
		foreach ( $raw as $n ) {
			$out[] = max( self::MIN_PERCENT, Js::round( $n * 100 / $sum ) );
		}
		$diff = 100 - array_sum( $out );
		while ( 0 !== $diff ) {
			// The widest one (the last of them) takes the difference.
			$pick = null;
			foreach ( $out as $i => $n ) {
				if ( ( $diff > 0 || $n > self::MIN_PERCENT ) && ( null === $pick || $n >= $out[ $pick ] ) ) {
					$pick = $i;
				}
			}
			if ( null === $pick ) {
				break;
			}
			$step          = $diff > 0 ? 1 : -1;
			$out[ $pick ] += $step;
			$diff         -= $step;
		}
		return $out;
	}

	/**
	 * Attributes of a column's cell.
	 *
	 * @param array<string, mixed> $cell Column.
	 *
	 * @return string
	 */
	private static function attributes( array $cell ): string {
		$box = Js::map( $cell['column'], 'box' );
		return ' valign="' . self::valign( $cell ) . '"' . Css::bgcolor( $box['background_color'] ?? null ) . Row::align_attribute( Row::align( $box['align'] ?? null ) );
	}

	/**
	 * Vertical alignment of a column.
	 *
	 * @param array<string, mixed> $cell Column.
	 *
	 * @return string
	 */
	private static function valign( array $cell ): string {
		return Css::one_of( $cell['column']['valign'] ?? null, [ 'top', 'middle', 'bottom' ], 'top' );
	}

	/**
	 * `style` of a column's cell.
	 *
	 * @param array<string, mixed> $cell  Column.
	 * @param Context              $ctx   Context.
	 * @param string|null          $width Its width.
	 *
	 * @return string
	 */
	private static function style( array $cell, Context $ctx, ?string $width ): string {
		$box    = Js::map( $cell['column'], 'box' );
		$start  = Direction::start_side( $ctx->dir );
		$gap    = [
			$start                           => $cell['gap_left'],
			Direction::end_side( $ctx->dir ) => $cell['gap_right'],
		];
		$align  = Row::align( $box['align'] ?? null );
		$radius = Css::num( $box['border_radius'] ?? null, 0, 999, 0 );
		if ( is_array( $box['padding'] ?? null ) && [] !== $box['padding'] ) {
			$sides = [];
			foreach ( [ 'top', 'right', 'bottom', 'left' ] as $side ) {
				$sides[] = Js::number( Css::num( $box['padding'][ $side ] ?? null, 0, 400, 0 ) + ( $gap[ $side ] ?? 0 ) ) . 'px';
			}
			$padding = [ 'padding' => implode( ' ', $sides ) ];
		} else {
			$padding = [];
			foreach ( [ 'left', 'right' ] as $side ) {
				$padding[ 'padding-' . $side ] = $gap[ $side ] > 0 ? Js::number( $gap[ $side ] ) . 'px' : null;
			}
		}
		return Css::style(
			[
				'vertical-align'   => self::valign( $cell ),
				'width'            => $width,
				'background-color' => Css::parse_color( $box['background_color'] ?? null ),
			]
			+ Box::border_declarations( $box, null === $cell['divider'] ? [] : [ $start => $cell['divider'] ] )
			+ [ 'border-radius' => $radius > 0 ? Js::number( $radius ) . 'px' : null ]
			+ $padding
			+ [ 'text-align' => 'left' === $align ? null : $align ]
		);
	}

	/**
	 * Columns that stay side by side.
	 *
	 * @param array<int, array<string, mixed>> $cells Columns.
	 * @param array<string, mixed>             $table Declarations of the table.
	 * @param Context                          $ctx   Context.
	 *
	 * @return string
	 */
	private static function fixed( array $cells, array $table, Context $ctx ): string {
		$html = '';
		foreach ( $cells as $cell ) {
			$html .= '<td width="' . $cell['outer'] . '"' . self::attributes( $cell ) . ' style="' . self::style( $cell, $ctx, $cell['percent'] . '%' ) . '">' . $cell['html'] . '</td>';
		}
		return Row::TABLE . ' width="100%" style="' . Css::style( $table + [ 'table-layout' => 'fixed' ] + self::NO_OUTLOOK_SPACE ) . '"><tr>' . $html . '</tr></table>';
	}

	/**
	 * Columns that go one under another when they don't fit.
	 *
	 * @param array<int, array<string, mixed>> $cells Columns.
	 * @param array<string, mixed>             $table Declarations of each table.
	 * @param Context                          $ctx   Context.
	 *
	 * @return string
	 */
	private static function stacked( array $cells, array $table, Context $ctx ): string {
		$narrow = $ctx->narrow_width();
		// Full width while the row is stacked, one pixel while it isn't.
		$flexible = 'calc(' . ( max( 1, $ctx->available - self::STACK_SLACK ) * 1000 ) . 'px - 100000%)';
		$spacer   = [
			'display'        => 'inline-block',
			'vertical-align' => 'top',
			'width'          => $flexible,
			'min-width'      => '1px',
			'max-width'      => '100%',
			'height'         => self::STACK_GAP . 'px',
			'font-size'      => 0,
			'line-height'    => 0,
		];
		$spacer   = '<!--[if !mso]><!--><div style="' . Css::style( $spacer ) . '">&nbsp;</div><!--<![endif]-->';
		$table    = Css::style( $table + self::NO_OUTLOOK_SPACE );

		$html = '';
		foreach ( self::with_leading_gaps( $cells ) as $i => $cell ) {
			$outer = $cell['outer'];
			$html .= 0 === $i ? '<!--[if mso]>' . Row::TABLE . ' width="100%"><tr>' : $spacer . '<!--[if mso]></td>';
			$html .= '<td width="' . $outer . '" valign="' . self::valign( $cell ) . '"><![endif]-->';

			$style = [
				'display'        => 'inline-block',
				'vertical-align' => self::valign( $cell ),
			];
			if ( $outer > $narrow ) {
				$style = Css::style(
					$style + [
						'width'     => '100%',
						'max-width' => $outer . 'px',
					]
				);
			} else {
				$style = Css::style(
					$style + [
						'min-width' => $outer . 'px',
						'max-width' => '100%',
						'width'     => $outer . 'px',
					]
				) . ';width:' . $flexible;
			}
			$html .= '<div style="' . $style . '">' . Row::TABLE . ' width="100%" style="' . $table . '"><tr><td' . self::attributes( $cell ) . ' style="' . self::style( $cell, $ctx, null ) . '">' . $cell['html'] . '</td></tr></table></div>';
		}
		$outer = [
			'border-collapse' => 'collapse',
			'width'           => '100%',
		] + self::NO_OUTLOOK_SPACE;
		return Row::TABLE . ' width="100%" style="' . Css::style( $outer ) . '"><tr><td>' . $html . '<!--[if mso]></td></tr></table><![endif]--></td></tr></table>';
	}

	/**
	 * Moves the space before a column to the one before it, so stacked
	 * columns start at the same edge. Not when a background or a border
	 * would show the change.
	 *
	 * @param array<int, array<string, mixed>> $cells Columns.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function with_leading_gaps( array $cells ): array {
		$count = count( $cells );
		for ( $i = 1; $i < $count; $i++ ) {
			if ( self::paints( $cells[ $i - 1 ] ) || self::paints( $cells[ $i ] ) ) {
				continue;
			}
			$moved                         = (int) floor( $cells[ $i ]['gap_left'] );
			$cells[ $i - 1 ]['outer']     += $moved;
			$cells[ $i - 1 ]['gap_right'] += $moved;
			$cells[ $i ]['outer']         -= $moved;
			$cells[ $i ]['gap_left']      -= $moved;
		}
		return $cells;
	}

	/**
	 * Whether a column has a background or a border.
	 *
	 * @param array<string, mixed> $cell Column.
	 *
	 * @return bool
	 */
	private static function paints( array $cell ): bool {
		$box = Js::map( $cell['column'], 'box' );
		return null !== $cell['divider'] || null !== Css::parse_color( $box['background_color'] ?? null ) || [] !== array_filter( Box::borders( $box ) );
	}
}
