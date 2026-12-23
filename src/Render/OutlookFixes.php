<?php
/**
 * Outlook desktop workarounds.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/outlook-fixes.ts`.
 *
 * @since 1.4.0
 */
final class OutlookFixes {

	/**
	 * Gives every inline `line-height` an `mso-line-height-rule:exactly`
	 * right before it and turns unitless ones into pixels, which is what
	 * Word's engine understands. Elements that set their own font size
	 * below a converted one get the height they would have inherited.
	 *
	 * @since 1.4.0
	 *
	 * @param string $html Compiled markup.
	 *
	 * @return string
	 */
	public static function normalize_line_heights( string $html ): string {
		$stack = [
			[
				'name'   => '#root',
				'size'   => null,
				'factor' => null,
			],
		];
		$out   = '';
		foreach ( Html::tokens( $html ) as $token ) {
			if ( 'open' === $token['kind'] ) {
				$frame = $stack[ count( $stack ) - 1 ];
				$out  .= self::open_tag( $token, $frame );
				if ( Html::opens_element( $token ) ) {
					$frame['name'] = $token['name'];
					$stack[]       = $frame;
				}
				continue;
			}
			$out .= $token['raw'];
			if ( 'close' === $token['kind'] ) {
				for ( $i = count( $stack ) - 1; $i > 0; $i-- ) {
					if ( $stack[ $i ]['name'] === $token['name'] ) {
						$stack = array_slice( $stack, 0, $i );
						break;
					}
				}
			}
		}
		return $out;
	}

	/**
	 * One open tag with its line height fixed.
	 *
	 * @param array{raw: string, name: string, attrs: string} $token Open token.
	 * @param array{size: float|null, factor: float|null}     $frame Inherited values; updated for the children.
	 *
	 * @return string
	 */
	private static function open_tag( array $token, array &$frame ): string {
		$style = Html::attributes( $token['attrs'] )['style'] ?? '';
		if ( '' === $style ) {
			return $token['raw'];
		}
		$declarations = Html::declarations( $style );
		$own          = self::last( $declarations, 'font-size' );
		$own_size     = null === $own ? null : self::to_px( $own, $frame['size'] );
		$size         = null === $own ? $frame['size'] : $own_size;
		$inherited    = $frame['factor'];

		$frame['size'] = $size;

		if ( null !== self::last( $declarations, 'line-height' ) ) {
			$frame['factor'] = null;
			foreach ( $declarations as $i => $d ) {
				$value = self::without_important( $d['value'] );
				if ( 'line-height' !== $d['prop'] || null === $size || 1 !== preg_match( '/^-?\d*\.?\d+$/D', $value ) || 0.0 === (float) $value ) {
					continue;
				}
				$frame['factor']             = (float) $value;
				$declarations[ $i ]['value'] = Js::number( $size * (float) $value ) . 'px' . ( $value !== $d['value'] ? ' !important' : '' );
			}
		} elseif ( null !== $inherited && null !== $own_size && $own_size > 0 ) {
			$declarations[] = [
				'prop'  => 'line-height',
				'value' => Js::number( $own_size * $inherited ) . 'px',
			];
		} else {
			return $token['raw'];
		}

		$text = [];
		$done = false;
		foreach ( $declarations as $d ) {
			if ( 'mso-line-height-rule' === $d['prop'] ) {
				continue;
			}
			if ( 'line-height' === $d['prop'] && ! $done ) {
				$done = true;
				$zero = 1 === preg_match( '/^0(?:px)?$/D', self::without_important( $d['value'] ) );
				if ( ! $zero && 'img' !== $token['name'] ) {
					$text[] = 'mso-line-height-rule:exactly';
				}
			}
			$text[] = $d['prop'] . ':' . $d['value'];
		}
		$text = implode( ';', $text );
		return $text === $style ? $token['raw'] : Html::with_attribute( $token['raw'], 'style', $text );
	}

	/**
	 * Value of the last declaration of a property (the one that wins).
	 *
	 * @param array<int, array{prop: string, value: string}> $declarations Declarations.
	 * @param string                                         $property     Property.
	 *
	 * @return string|null
	 */
	private static function last( array $declarations, string $property ): ?string {
		foreach ( array_reverse( $declarations ) as $d ) {
			if ( $d['prop'] === $property ) {
				return $d['value'];
			}
		}
		return null;
	}

	/**
	 * Strips a trailing `!important`.
	 *
	 * @param string $value CSS value.
	 *
	 * @return string
	 */
	private static function without_important( string $value ): string {
		return trim( (string) preg_replace( '/\s*!\s*important\s*$/iD', '', $value ) );
	}

	/**
	 * A font size in pixels.
	 *
	 * @param string     $value  CSS font-size.
	 * @param float|null $parent Inherited size, for relative units.
	 *
	 * @return float|null Null when it can't be known.
	 */
	private static function to_px( string $value, ?float $parent ): ?float { // phpcs:ignore Universal.NamingConventions.NoReservedKeywordParameterNames.parentFound -- the parent element.
		if ( 1 !== preg_match( '/^(-?\d*\.?\d+)(px|pt|em|rem|%)?$/D', strtolower( self::without_important( $value ) ), $m ) ) {
			return null;
		}
		$n = (float) $m[1];
		if ( $n < 0 ) {
			return null;
		}
		switch ( $m[2] ?? '' ) {
			case 'px':
				return $n;
			case 'pt':
				return $n * 4 / 3;
			case 'rem':
				return $n * 16;
			case 'em':
				return null === $parent ? null : $n * $parent;
			case '%':
				return null === $parent ? null : $n / 100 * $parent;
			default:
				return 0.0 === $n ? 0.0 : null;
		}
	}
}
