<?php
/**
 * CSS colour parsing.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Reads CSS colours (port of `core/compiler/color.ts`).
 *
 * @since 1.4.0
 */
final class Color {

	private const NAMED = [
		'black'   => '#000000',
		'white'   => '#ffffff',
		'red'     => '#ff0000',
		'green'   => '#008000',
		'blue'    => '#0000ff',
		'gray'    => '#808080',
		'grey'    => '#808080',
		'silver'  => '#c0c0c0',
		'navy'    => '#000080',
		'maroon'  => '#800000',
		'orange'  => '#ffa500',
		'purple'  => '#800080',
		'teal'    => '#008080',
		'yellow'  => '#ffff00',
		'olive'   => '#808000',
		'lime'    => '#00ff00',
		'aqua'    => '#00ffff',
		'fuchsia' => '#ff00ff',
	];

	/**
	 * Parses hex, `rgb()` / `rgba()` and the basic named colours.
	 *
	 * @since 1.4.0
	 *
	 * @param string $value CSS colour.
	 *
	 * @return array{r: float, g: float, b: float, a: float}|null Channels 0–255, alpha 0–1.
	 */
	public static function parse( string $value ): ?array {
		$v = strtolower( trim( (string) preg_replace( '/\s*!\s*important\s*$/i', '', $value ) ) );
		if ( 'transparent' === $v ) {
			return self::channels( 0, 0, 0, 0 );
		}
		$v = self::NAMED[ $v ] ?? $v;

		if ( 1 === preg_match( '/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/D', $v, $hex ) ) {
			$h = strlen( $hex[1] ) <= 4 ? (string) preg_replace( '/./', '$0$0', $hex[1] ) : $hex[1];
			return self::channels(
				hexdec( substr( $h, 0, 2 ) ),
				hexdec( substr( $h, 2, 2 ) ),
				hexdec( substr( $h, 4, 2 ) ),
				8 === strlen( $h ) ? hexdec( substr( $h, 6, 2 ) ) / 255 : 1
			);
		}

		if ( 1 === preg_match( '/^rgba?\(([^)]*)\)$/D', $v, $fn ) ) {
			$parts = preg_split( '/[\s,]+/', (string) preg_replace( '#/#', ' ', $fn[1], 1 ), -1, PREG_SPLIT_NO_EMPTY );
			if ( ! is_array( $parts ) || count( $parts ) < 3 ) {
				return null;
			}
			$out = [];
			foreach ( array_slice( $parts, 0, 4 ) as $i => $part ) {
				if ( 1 !== preg_match( '/^[+-]?(?:\d+\.?\d*|\.\d+)/', $part, $number ) ) {
					return null;
				}
				$n         = (float) $number[0];
				$max       = $i < 3 ? 255 : 1;
				$out[ $i ] = min( $max, max( 0, '%' === substr( $part, -1 ) ? $n / 100 * $max : $n ) );
			}
			return self::channels( $out[0], $out[1], $out[2], $out[3] ?? 1 );
		}

		return null;
	}

	/**
	 * Builds the channel map.
	 *
	 * @param float|int $r Red.
	 * @param float|int $g Green.
	 * @param float|int $b Blue.
	 * @param float|int $a Alpha.
	 *
	 * @return array{r: float, g: float, b: float, a: float}
	 */
	private static function channels( $r, $g, $b, $a ): array {
		return [
			'r' => (float) $r,
			'g' => (float) $g,
			'b' => (float) $b,
			'a' => (float) $a,
		];
	}
}
