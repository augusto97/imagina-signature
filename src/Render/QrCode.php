<?php
/**
 * QR code encoder.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Turns text into a QR code image, in plain PHP (no GD, no Imagick, no
 * external service).
 *
 * Byte mode (UTF-8), error correction level M, smallest version that
 * fits. It picks the same version and mask as the `qrcode-generator`
 * library the editor uses, so a code drawn by the server is identical
 * to the one a browser draws (see tests/php/Unit/QrCodeTest.php).
 *
 * @since 1.4.0
 */
final class QrCode {

	/** Quiet zone around the code, in modules (as in the editor). */
	private const MARGIN = 1;

	/**
	 * Reed–Solomon blocks for level M, per version: groups of
	 * (count, total codewords, data codewords).
	 */
	private const BLOCKS = [
		[ 1, 26, 16 ],
		[ 1, 44, 28 ],
		[ 1, 70, 44 ],
		[ 2, 50, 32 ],
		[ 2, 67, 43 ],
		[ 4, 43, 27 ],
		[ 4, 49, 31 ],
		[ 2, 60, 38, 2, 61, 39 ],
		[ 3, 58, 36, 2, 59, 37 ],
		[ 4, 69, 43, 1, 70, 44 ],
		[ 1, 80, 50, 4, 81, 51 ],
		[ 6, 58, 36, 2, 59, 37 ],
		[ 8, 59, 37, 1, 60, 38 ],
		[ 4, 64, 40, 5, 65, 41 ],
		[ 5, 65, 41, 5, 66, 42 ],
		[ 7, 73, 45, 3, 74, 46 ],
		[ 10, 74, 46, 1, 75, 47 ],
		[ 9, 69, 43, 4, 70, 44 ],
		[ 3, 70, 44, 11, 71, 45 ],
		[ 3, 67, 41, 13, 68, 42 ],
		[ 17, 68, 42 ],
		[ 17, 74, 46 ],
		[ 4, 75, 47, 14, 76, 48 ],
		[ 6, 73, 45, 14, 74, 46 ],
		[ 8, 75, 47, 13, 76, 48 ],
		[ 19, 74, 46, 4, 75, 47 ],
		[ 22, 73, 45, 3, 74, 46 ],
		[ 3, 73, 45, 23, 74, 46 ],
		[ 21, 73, 45, 7, 74, 46 ],
		[ 19, 75, 47, 10, 76, 48 ],
		[ 2, 74, 46, 29, 75, 47 ],
		[ 10, 74, 46, 23, 75, 47 ],
		[ 14, 74, 46, 21, 75, 47 ],
		[ 14, 74, 46, 23, 75, 47 ],
		[ 12, 75, 47, 26, 76, 48 ],
		[ 6, 75, 47, 34, 76, 48 ],
		[ 29, 74, 46, 14, 75, 47 ],
		[ 13, 74, 46, 32, 75, 47 ],
		[ 40, 75, 47, 7, 76, 48 ],
		[ 18, 75, 47, 31, 76, 48 ],
	];

	/** Alignment pattern centres, per version. */
	private const ALIGNMENT = [
		[],
		[ 6, 18 ],
		[ 6, 22 ],
		[ 6, 26 ],
		[ 6, 30 ],
		[ 6, 34 ],
		[ 6, 22, 38 ],
		[ 6, 24, 42 ],
		[ 6, 26, 46 ],
		[ 6, 28, 50 ],
		[ 6, 30, 54 ],
		[ 6, 32, 58 ],
		[ 6, 34, 62 ],
		[ 6, 26, 46, 66 ],
		[ 6, 26, 48, 70 ],
		[ 6, 26, 50, 74 ],
		[ 6, 30, 54, 78 ],
		[ 6, 30, 56, 82 ],
		[ 6, 30, 58, 86 ],
		[ 6, 34, 62, 90 ],
		[ 6, 28, 50, 72, 94 ],
		[ 6, 26, 50, 74, 98 ],
		[ 6, 30, 54, 78, 102 ],
		[ 6, 28, 54, 80, 106 ],
		[ 6, 32, 58, 84, 110 ],
		[ 6, 30, 58, 86, 114 ],
		[ 6, 34, 62, 90, 118 ],
		[ 6, 26, 50, 74, 98, 122 ],
		[ 6, 30, 54, 78, 102, 126 ],
		[ 6, 26, 52, 78, 104, 130 ],
		[ 6, 30, 56, 82, 108, 134 ],
		[ 6, 34, 60, 86, 112, 138 ],
		[ 6, 30, 58, 86, 114, 142 ],
		[ 6, 34, 62, 90, 118, 146 ],
		[ 6, 30, 54, 78, 102, 126, 150 ],
		[ 6, 24, 50, 76, 102, 128, 154 ],
		[ 6, 28, 54, 80, 106, 132, 158 ],
		[ 6, 32, 58, 84, 110, 136, 162 ],
		[ 6, 26, 54, 82, 110, 138, 166 ],
		[ 6, 30, 58, 86, 114, 142, 170 ],
	];

	/**
	 * Powers and logarithms of the 256-element field.
	 *
	 * @var array{0: int[], 1: int[]}|null
	 */
	private static ?array $field = null;

	/**
	 * The code as rows of dark (true) / light (false) modules.
	 *
	 * @since 1.4.0
	 *
	 * @param string $text UTF-8 text.
	 *
	 * @return array<int, bool[]>|null Null when it is empty or too long for a QR code.
	 */
	public static function matrix( string $text ): ?array {
		$version = '' === $text ? null : self::version_for( strlen( $text ) );
		if ( null === $version ) {
			return null;
		}
		$codewords = self::codewords( $text, $version );
		$size      = $version * 4 + 17;
		$fixed     = self::function_patterns( $version, $size );
		$order     = self::data_order( $fixed, $size );

		// While comparing masks, the format and version bits are light —
		// what the editor's library does, so both pick the same mask.
		$best       = 0;
		$best_score = null;
		for ( $mask = 0; $mask < 8; $mask++ ) {
			$score = self::score( self::fill( $fixed, $order, $codewords, $mask ), $size );
			if ( null === $best_score || $score < $best_score ) {
				$best_score = $score;
				$best       = $mask;
			}
		}

		$grid = self::fill( $fixed, $order, $codewords, $best );
		self::write_format( $grid, $size, $version, $best );

		$rows = [];
		foreach ( $grid as $row ) {
			$rows[] = array_map( 'boolval', $row );
		}
		return $rows;
	}

	/**
	 * The code as a PNG image: two colours, one bit per pixel.
	 *
	 * @since 1.4.0
	 *
	 * @param string $text       UTF-8 text.
	 * @param int    $target     Wanted side in pixels (rounded down to whole modules).
	 * @param string $dark       Colour of the modules (any colour {@see Color::parse()} reads).
	 * @param string $background Background colour.
	 *
	 * @return array{png: string, size: int}|null Null when no code can be made.
	 */
	public static function png( string $text, int $target, string $dark = '#000000', string $background = '#ffffff' ): ?array {
		$matrix = self::matrix( $text );
		if ( null === $matrix || ! function_exists( 'gzcompress' ) ) {
			return null;
		}
		$modules = count( $matrix );
		$cell    = max( 1, intdiv( $target, $modules + self::MARGIN * 2 ) );
		$size    = ( $modules + self::MARGIN * 2 ) * $cell;
		$blank   = str_repeat( "\0", intdiv( $size + 7, 8 ) );

		$quiet = str_repeat( "\0" . $blank, self::MARGIN * $cell );
		$raw   = $quiet;
		foreach ( $matrix as $row ) {
			$bits = str_repeat( '0', self::MARGIN * $cell );
			foreach ( $row as $is_dark ) {
				$bits .= str_repeat( $is_dark ? '1' : '0', $cell );
			}
			$bits .= str_repeat( '0', self::MARGIN * $cell );
			$line  = "\0";
			foreach ( str_split( str_pad( $bits, intdiv( $size + 7, 8 ) * 8, '0' ), 8 ) as $byte ) {
				$line .= chr( (int) bindec( $byte ) );
			}
			$raw .= str_repeat( $line, $cell );
		}
		$raw .= $quiet;

		$colours = [ self::rgba( $background, [ 255, 255, 255, 255 ] ), self::rgba( $dark, [ 0, 0, 0, 255 ] ) ];
		$palette = '';
		$alpha   = '';
		foreach ( $colours as $c ) {
			$palette .= chr( $c[0] ) . chr( $c[1] ) . chr( $c[2] );
			$alpha   .= chr( $c[3] );
		}

		$png = "\x89PNG\r\n\x1a\n"
			. self::chunk( 'IHDR', pack( 'NNCCCCC', $size, $size, 1, 3, 0, 0, 0 ) )
			. self::chunk( 'PLTE', $palette )
			. ( "\xff\xff" === $alpha ? '' : self::chunk( 'tRNS', $alpha ) )
			. self::chunk( 'IDAT', (string) gzcompress( $raw, 9 ) )
			. self::chunk( 'IEND', '' );

		return [
			'png'  => $png,
			'size' => $size,
		];
	}

	/**
	 * One PNG chunk.
	 *
	 * @param string $type Four-letter type.
	 * @param string $data Contents.
	 *
	 * @return string
	 */
	private static function chunk( string $type, string $data ): string {
		return pack( 'N', strlen( $data ) ) . $type . $data . pack( 'N', crc32( $type . $data ) );
	}

	/**
	 * Colour channels, 0–255 each.
	 *
	 * @param string $colour   CSS colour.
	 * @param int[]  $fallback Channels to use when it can't be read.
	 *
	 * @return int[] Red, green, blue, alpha.
	 */
	private static function rgba( string $colour, array $fallback ): array {
		$c = Color::parse( $colour );
		return null === $c
			? $fallback
			: [ (int) round( $c['r'] ), (int) round( $c['g'] ), (int) round( $c['b'] ), (int) round( $c['a'] * 255 ) ];
	}

	/**
	 * The smallest version that holds `$bytes` bytes at level M.
	 *
	 * @param int $bytes Length of the text.
	 *
	 * @return int|null 1–40, or null when it doesn't fit.
	 */
	private static function version_for( int $bytes ): ?int {
		foreach ( self::BLOCKS as $index => $unused ) {
			$version = $index + 1;
			if ( 4 + self::length_bits( $version ) + $bytes * 8 <= self::data_capacity( $version ) * 8 ) {
				return $version;
			}
		}
		return null;
	}

	/**
	 * Bits of the length field in byte mode.
	 *
	 * @param int $version 1–40.
	 *
	 * @return int
	 */
	private static function length_bits( int $version ): int {
		return $version < 10 ? 8 : 16;
	}

	/**
	 * Data codewords a version holds.
	 *
	 * @param int $version 1–40.
	 *
	 * @return int
	 */
	private static function data_capacity( int $version ): int {
		$total = 0;
		foreach ( array_chunk( self::BLOCKS[ $version - 1 ], 3 ) as $group ) {
			$total += $group[0] * $group[2];
		}
		return $total;
	}

	/**
	 * Data plus error-correction codewords, interleaved.
	 *
	 * @param string $text    Bytes to encode.
	 * @param int    $version 1–40.
	 *
	 * @return int[]
	 */
	private static function codewords( string $text, int $version ): array {
		$capacity = self::data_capacity( $version ) * 8;
		$bits     = '0100' . str_pad( decbin( strlen( $text ) ), self::length_bits( $version ), '0', STR_PAD_LEFT );
		foreach ( str_split( $text ) as $char ) {
			$bits .= str_pad( decbin( ord( $char ) ), 8, '0', STR_PAD_LEFT );
		}
		if ( strlen( $bits ) + 4 <= $capacity ) {
			$bits .= '0000';
		}
		$bits    = str_pad( $bits, (int) ( ceil( strlen( $bits ) / 8 ) * 8 ), '0' );
		$data    = array_map( 'bindec', str_split( $bits, 8 ) );
		$missing = intdiv( $capacity, 8 ) - count( $data );
		for ( $i = 0; $i < $missing; $i++ ) {
			$data[] = 0 === $i % 2 ? 0xEC : 0x11;
		}

		$blocks     = [];
		$correction = [];
		$offset     = 0;
		$most       = 0;
		$ec_count   = 0;
		foreach ( array_chunk( self::BLOCKS[ $version - 1 ], 3 ) as $group ) {
			list( $count, $total, $data_count ) = $group;
			$ec_count                           = $total - $data_count;
			$most                               = max( $most, $data_count );
			for ( $i = 0; $i < $count; $i++ ) {
				$block        = array_slice( $data, $offset, $data_count );
				$offset      += $data_count;
				$blocks[]     = $block;
				$correction[] = self::error_correction( $block, $ec_count );
			}
		}

		$out = [];
		for ( $i = 0; $i < $most; $i++ ) {
			foreach ( $blocks as $block ) {
				if ( isset( $block[ $i ] ) ) {
					$out[] = (int) $block[ $i ];
				}
			}
		}
		for ( $i = 0; $i < $ec_count; $i++ ) {
			foreach ( $correction as $block ) {
				$out[] = $block[ $i ];
			}
		}
		return $out;
	}

	/**
	 * Reed–Solomon remainder of one block.
	 *
	 * @param int[] $data  Data codewords.
	 * @param int   $count Error-correction codewords wanted.
	 *
	 * @return int[]
	 */
	private static function error_correction( array $data, int $count ): array {
		list( $exp, $log ) = self::field();

		$generator = [ 1 ];
		for ( $i = 0; $i < $count; $i++ ) {
			$next = array_fill( 0, count( $generator ) + 1, 0 );
			foreach ( $generator as $j => $coefficient ) {
				$next[ $j ]     ^= $coefficient;
				$next[ $j + 1 ] ^= $exp[ ( $log[ $coefficient ] + $i ) % 255 ];
			}
			$generator = $next;
		}

		$remainder = array_merge( $data, array_fill( 0, $count, 0 ) );
		$length    = count( $data );
		for ( $i = 0; $i < $length; $i++ ) {
			$lead = $remainder[ $i ];
			if ( 0 === $lead ) {
				continue;
			}
			foreach ( $generator as $j => $coefficient ) {
				$remainder[ $i + $j ] ^= $exp[ ( $log[ $coefficient ] + $log[ $lead ] ) % 255 ];
			}
		}
		return array_slice( $remainder, $length );
	}

	/**
	 * Exponent and logarithm tables of the QR field (x⁸+x⁴+x³+x²+1).
	 *
	 * @return array{0: int[], 1: int[]}
	 */
	private static function field(): array {
		if ( null === self::$field ) {
			$exp   = [];
			$log   = array_fill( 0, 256, 0 );
			$value = 1;
			for ( $i = 0; $i < 255; $i++ ) {
				$exp[ $i ]     = $value;
				$log[ $value ] = $i;
				$value       <<= 1;
				if ( $value > 255 ) {
					$value ^= 0x11D;
				}
			}
			self::$field = [ $exp, $log ];
		}
		return self::$field;
	}

	/**
	 * Finder, alignment and timing patterns, plus the (light) places of
	 * the format and version bits. Free modules are null.
	 *
	 * @param int $version 1–40.
	 * @param int $size    Modules per side.
	 *
	 * @return array<int, array<int, int|null>>
	 */
	private static function function_patterns( int $version, int $size ): array {
		$grid = array_fill( 0, $size, array_fill( 0, $size, null ) );

		foreach ( [ [ 0, 0 ], [ $size - 7, 0 ], [ 0, $size - 7 ] ] as $corner ) {
			for ( $r = -1; $r <= 7; $r++ ) {
				for ( $c = -1; $c <= 7; $c++ ) {
					$row = $corner[0] + $r;
					$col = $corner[1] + $c;
					if ( $row < 0 || $col < 0 || $row >= $size || $col >= $size ) {
						continue;
					}
					$ring                 = max( abs( $r - 3 ), abs( $c - 3 ) );
					$grid[ $row ][ $col ] = ( 3 === $ring || $ring <= 1 ) ? 1 : 0;
				}
			}
		}

		$centres = self::ALIGNMENT[ $version - 1 ];
		foreach ( $centres as $row ) {
			foreach ( $centres as $col ) {
				if ( null !== $grid[ $row ][ $col ] ) {
					continue;
				}
				for ( $r = -2; $r <= 2; $r++ ) {
					for ( $c = -2; $c <= 2; $c++ ) {
						$grid[ $row + $r ][ $col + $c ] = 1 === max( abs( $r ), abs( $c ) ) ? 0 : 1;
					}
				}
			}
		}

		for ( $i = 8; $i < $size - 8; $i++ ) {
			$grid[ $i ][6] = $grid[ $i ][6] ?? ( 0 === $i % 2 ? 1 : 0 );
			$grid[6][ $i ] = $grid[6][ $i ] ?? ( 0 === $i % 2 ? 1 : 0 );
		}

		self::write_format( $grid, $size, $version, null );
		return $grid;
	}

	/**
	 * Writes the format (level and mask) and version bits.
	 *
	 * @param array<int, array<int, int|null>> $grid    Modules (by reference).
	 * @param int                              $size    Modules per side.
	 * @param int                              $version 1–40.
	 * @param int|null                         $mask    0–7, or null to only reserve the places.
	 *
	 * @return void
	 */
	private static function write_format( array &$grid, int $size, int $version, ?int $mask ): void {
		// Level M is 00, so the five data bits are just the mask.
		$format = null === $mask ? 0 : ( ( $mask << 10 ) | self::remainder( $mask << 10, 0x537 ) ) ^ 0x5412;
		for ( $i = 0; $i < 15; $i++ ) {
			$bit = ( $format >> $i ) & 1;

			$row             = $i < 6 ? $i : ( $i < 8 ? $i + 1 : $size - 15 + $i );
			$grid[ $row ][8] = $bit;
			$col             = $i < 8 ? $size - $i - 1 : ( $i < 9 ? 15 - $i : 14 - $i );
			$grid[8][ $col ] = $bit;
		}
		$grid[ $size - 8 ][8] = null === $mask ? 0 : 1;

		if ( $version < 7 ) {
			return;
		}
		$bits = null === $mask ? 0 : ( $version << 12 ) | self::remainder( $version << 12, 0x1F25 );
		for ( $i = 0; $i < 18; $i++ ) {
			$bit              = ( $bits >> $i ) & 1;
			$a                = intdiv( $i, 3 );
			$b                = $i % 3 + $size - 11;
			$grid[ $a ][ $b ] = $bit;
			$grid[ $b ][ $a ] = $bit;
		}
	}

	/**
	 * Remainder of a binary polynomial division (BCH codes).
	 *
	 * @param int $value     Dividend.
	 * @param int $generator Divisor.
	 *
	 * @return int
	 */
	private static function remainder( int $value, int $generator ): int {
		$degree = strlen( decbin( $generator ) );
		$excess = strlen( decbin( $value ) ) - $degree;
		while ( $value > 0 && $excess >= 0 ) {
			$value ^= $generator << $excess;
			$excess = strlen( decbin( $value ) ) - $degree;
		}
		return $value;
	}

	/**
	 * Free modules in the order the data fills them (two columns at a
	 * time, up and down from the bottom right corner).
	 *
	 * @param array<int, array<int, int|null>> $grid Modules.
	 * @param int                              $size Modules per side.
	 *
	 * @return array<int, array{0: int, 1: int}>
	 */
	private static function data_order( array $grid, int $size ): array {
		$order = [];
		$up    = true;
		for ( $col = $size - 1; $col > 0; $col -= 2 ) {
			if ( 6 === $col ) {
				--$col;
			}
			for ( $i = 0; $i < $size; $i++ ) {
				$row = $up ? $size - 1 - $i : $i;
				foreach ( [ $col, $col - 1 ] as $c ) {
					if ( null === $grid[ $row ][ $c ] ) {
						$order[] = [ $row, $c ];
					}
				}
			}
			$up = ! $up;
		}
		return $order;
	}

	/**
	 * Places the codewords, inverted where the mask says so.
	 *
	 * @param array<int, array<int, int|null>>  $grid      Function patterns.
	 * @param array<int, array{0: int, 1: int}> $order     Result of data_order().
	 * @param int[]                             $codewords Data and correction bytes.
	 * @param int                               $mask      0–7.
	 *
	 * @return array<int, array<int, int>>
	 */
	private static function fill( array $grid, array $order, array $codewords, int $mask ): array {
		foreach ( $order as $i => $place ) {
			list( $row, $col ) = $place;

			$bit = ( ( $codewords[ $i >> 3 ] ?? 0 ) >> ( 7 - ( $i & 7 ) ) ) & 1;
			switch ( $mask ) {
				case 0:
					$flip = 0 === ( $row + $col ) % 2;
					break;
				case 1:
					$flip = 0 === $row % 2;
					break;
				case 2:
					$flip = 0 === $col % 3;
					break;
				case 3:
					$flip = 0 === ( $row + $col ) % 3;
					break;
				case 4:
					$flip = 0 === ( intdiv( $row, 2 ) + intdiv( $col, 3 ) ) % 2;
					break;
				case 5:
					$flip = 0 === ( $row * $col ) % 2 + ( $row * $col ) % 3;
					break;
				case 6:
					$flip = 0 === ( ( $row * $col ) % 2 + ( $row * $col ) % 3 ) % 2;
					break;
				default:
					$flip = 0 === ( ( $row * $col ) % 3 + ( $row + $col ) % 2 ) % 2;
			}
			$grid[ $row ][ $col ] = $flip ? 1 - $bit : $bit;
		}
		return $grid;
	}

	/**
	 * How hard a masked code is to read; the lowest score wins. Same
	 * rules as the editor's library.
	 *
	 * @param array<int, array<int, int>> $grid Modules.
	 * @param int                         $size Modules per side.
	 *
	 * @return float
	 */
	private static function score( array $grid, int $size ): float {
		$score = 0;
		$dark  = 0;
		$last  = $size - 1;

		for ( $r = 0; $r < $size; $r++ ) {
			$row   = $grid[ $r ];
			$above = $r > 0 ? $grid[ $r - 1 ] : null;
			$below = $r < $last ? $grid[ $r + 1 ] : null;
			for ( $c = 0; $c < $size; $c++ ) {
				$value = $row[ $c ];
				$dark += $value;

				$around = 0;
				$near   = 0;
				foreach ( [ $above, $below ] as $line ) {
					if ( null === $line ) {
						continue;
					}
					$around += $line[ $c ];
					++$near;
					if ( $c > 0 ) {
						$around += $line[ $c - 1 ];
						++$near;
					}
					if ( $c < $last ) {
						$around += $line[ $c + 1 ];
						++$near;
					}
				}
				if ( $c > 0 ) {
					$around += $row[ $c - 1 ];
					++$near;
				}
				if ( $c < $last ) {
					$around += $row[ $c + 1 ];
					++$near;
				}
				$same = 1 === $value ? $around : $near - $around;
				if ( $same > 5 ) {
					$score += $same - 2;
				}

				if ( null !== $below && $c < $last ) {
					$square = $value + $row[ $c + 1 ] + $below[ $c ] + $below[ $c + 1 ];
					if ( 0 === $square || 4 === $square ) {
						$score += 3;
					}
				}
			}
		}

		// Runs that look like a finder pattern, in rows and in columns.
		for ( $i = 0; $i < $size; $i++ ) {
			$score += 40 * self::finder_runs( implode( '', $grid[ $i ] ) );
			$score += 40 * self::finder_runs( implode( '', array_column( $grid, $i ) ) );
		}

		return $score + abs( 100 * $dark / $size / $size - 50 ) / 5 * 10;
	}

	/**
	 * Occurrences (overlapping ones too) of dark-light-3 dark-light-dark.
	 *
	 * @param string $line Modules as 0 / 1.
	 *
	 * @return int
	 */
	private static function finder_runs( string $line ): int {
		$found = 0;
		$at    = -1;
		while ( false !== ( $at = strpos( $line, '1011101', $at + 1 ) ) ) { // phpcs:ignore Generic.CodeAnalysis.AssignmentInCondition.FoundInWhileCondition, WordPress.CodeAnalysis.AssignmentInCondition.FoundInWhileCondition
			++$found;
		}
		return $found;
	}
}
