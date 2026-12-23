<?php
/**
 * What happens around a variable without a value.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/blank-fields.ts` — the rule is described there.
 * In short: a blank variable goes together with its label and one of the
 * separators around it, and a line, link or bracket left without content
 * goes too.
 *
 * The text is handled as a list of cells `[ class, source, char, name ]`.
 * Classes: `T` formatting tag · `N` line end · `V` variable with a value,
 * image or bracket group with content · `B` blank variable · `L` letter or
 * digit · `s` space · `p` separator symbol · `c` comma · `x` anything else.
 *
 * @since 1.4.0
 */
final class BlankFields {

	private const SEPARATORS = '·•∙‧◦●▪■◆|¦/\\-–—―→›»';
	private const COMMAS     = ',;，；،、';

	private const WORD   = 1;
	private const COMMA  = 2;
	private const SYMBOL = 3;

	/** Words and symbols that only join two values. */
	private const CONNECTORS = [ '&', '+', '@', 'and', 'at', 'for', 'from', 'in', 'of', 'or', 'with', 'a', 'al', 'chez', 'con', 'da', 'de', 'del', 'di', 'do', 'du', 'e', 'em', 'en', 'et', 'i', 'na', 'no', 'o', 'ou', 'para', 'por', 'pour', 'presso', 'u', 'y', 'bei', 'bij', 'für', 'im', 'und', 'van', 'von' ];

	/** Longest label (characters, `:` included) removed with its variable. */
	private const LABEL_MAX = 40;
	/** Longest abbreviation (letters before the `.`) treated as a label. */
	private const ABBREVIATION_MAX = 4;

	private const OPENERS = [
		'(' => ')',
		'[' => ']',
		'“' => '”',
		'„' => '“”',
		'«' => '»',
		'‹' => '›',
		'"' => '"',
	];

	private const CLOSING_PUNCTUATION = '.,;:!?…';
	private const SENTENCE_END        = '.!?';

	/** Tags that format text inside a line; every other tag ends the line. */
	private const INLINE_TAGS = [ 'a', 'abbr', 'b', 'bdi', 'bdo', 'big', 'cite', 'code', 'del', 'em', 'font', 'i', 'ins', 'mark', 'q', 's', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'u' ];
	/** Blocks removed together with the only line they hold. */
	private const REMOVABLE_BLOCKS = [ 'p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6' ];

	/** Character references that matter to the rule. */
	private const ENTITIES = [
		'&nbsp;'   => ' ',
		'&#160;'   => ' ',
		'&middot;' => '·',
		'&#183;'   => '·',
		'&bull;'   => '•',
		'&#8226;'  => '•',
		'&ndash;'  => '–',
		'&#8211;'  => '–',
		'&mdash;'  => '—',
		'&#8212;'  => '—',
		'&#124;'   => '|',
		'&amp;'    => '&',
		'&#038;'   => '&',
		'&quot;'   => '"',
		'&#34;'    => '"',
		'&ldquo;'  => '“',
		'&#8220;'  => '“',
		'&rdquo;'  => '”',
		'&#8221;'  => '”',
		'&laquo;'  => '«',
		'&raquo;'  => '»',
	];

	private const BLANK = [ 'B', '', '', '' ];

	/**
	 * Applies the rule. Variables that have a value (and unknown ones)
	 * stay as written.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $source    Text.
	 * @param array<string, string> $variables Name → value.
	 * @param bool                  $html      Whether it is HTML.
	 *
	 * @return string '' when nothing readable is left.
	 */
	public static function clean( string $source, array $variables, bool $html = false ): string {
		$links = $html && 1 === preg_match( '/<a[\s>]/i', $source );
		if ( ! $links && ! self::has_blank( $source, $variables ) ) {
			return $source;
		}

		$cells = self::cells( $source, $variables, $html );
		if ( $links ) {
			$cells = self::resolve_links( $cells, $variables );
		}
		if ( ! self::some( $cells, 'B' ) ) {
			return self::join( $cells );
		}
		$out = self::clean_lines( $cells );
		if ( ! self::has_content( $out ) ) {
			return '';
		}
		return $html ? self::drop_empty_tags( self::join( $out ) ) : self::join( $out );
	}

	/**
	 * Whether a text has a variable without a value.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $text      Text.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return bool
	 */
	public static function has_blank( string $text, array $variables ): bool {
		preg_match_all( Variables::TOKEN, $text, $m );
		foreach ( $m[1] as $name ) {
			if ( Variables::is_blank( $name, $variables ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Whether a URL leads nowhere once it is filled in: empty, `#`, only
	 * a protocol, or its last part is a blank variable.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $url       URL.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return bool
	 */
	public static function is_blank_url( string $url, array $variables ): bool {
		$raw      = Js::trim( $url );
		$resolved = Js::trim( Variables::replace( $raw, $variables ) );
		if ( '' === $resolved || '#' === $resolved
			|| 1 === preg_match( '/^(?:https?:)?\/*$/iD', $resolved )
			|| 1 === preg_match( '/^(?:mailto|tel|sms|callto):\/*(?:\?.*)?$/iD', $resolved ) ) {
			return true;
		}
		return 1 === preg_match( '/[\/:@]\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}\/?$/D', $raw, $m ) && Variables::is_blank( $m[1], $variables );
	}

	/**
	 * Whether a link that was filled in should be left out.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $url       URL.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return bool
	 */
	public static function is_broken_link( string $url, array $variables ): bool {
		return '' !== Js::trim( $url ) && self::is_blank_url( $url, $variables );
	}

	/**
	 * Whether a text shows a person's or company's data.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $text      Text.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return bool
	 */
	public static function shows_filled( string $text, array $variables ): bool {
		preg_match_all( Variables::TOKEN, $text, $m );
		foreach ( $m[1] as $name ) {
			if ( ! Variables::is_internal( $name ) && ! Variables::is_blank( $name, $variables ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Splits a text into cells.
	 *
	 * @param string                $text      Text.
	 * @param array<string, string> $variables Name → value.
	 * @param bool                  $html      Whether it is HTML.
	 *
	 * @return array<int, array{0: string, 1: string, 2: string, 3: string}>
	 */
	private static function cells( string $text, array $variables, bool $html ): array {
		$cell = $html ? '/<[^>]*>|\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}|&[a-zA-Z0-9#]+;|./su' : '/\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}|\r?\n|./su';
		preg_match_all( $cell, $text, $m );
		$out = [];
		foreach ( $m[0] as $src ) {
			$out[] = self::cell( $src, $variables, $html );
		}
		return $out;
	}

	/**
	 * One cell.
	 *
	 * @param string                $src       Source text.
	 * @param array<string, string> $variables Name → value.
	 * @param bool                  $html      Whether it is HTML.
	 *
	 * @return array{0: string, 1: string, 2: string, 3: string}
	 */
	private static function cell( string $src, array $variables, bool $html ): array {
		if ( 1 === preg_match( '/^\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}$/D', $src, $m ) ) {
			return [ Variables::is_blank( $m[1], $variables ) ? 'B' : 'V', $src, '', $m[1] ];
		}
		if ( $html && strlen( $src ) > 1 && '<' === $src[0] ) {
			$name = 1 === preg_match( '/^<\/?\s*([a-zA-Z][a-zA-Z0-9]*)/', $src, $m ) ? strtolower( $m[1] ) : '';
			if ( 'img' === $name ) {
				return [ 'V', $src, '', $name ];
			}
			return [ '' === $name || in_array( $name, self::INLINE_TAGS, true ) ? 'T' : 'N', $src, '', $name ];
		}
		if ( ! $html && ( "\n" === $src || "\r\n" === $src ) ) {
			return [ 'N', $src, '', 'br' ];
		}
		$char = $html && strlen( $src ) > 1 && '&' === $src[0] ? ( self::ENTITIES[ $src ] ?? '' ) : $src;
		return [ self::char_class( $char ), $src, $char, '' ];
	}

	/**
	 * Class of a character.
	 *
	 * @param string $char Character, or ''.
	 *
	 * @return string
	 */
	private static function char_class( string $char ): string {
		if ( '' === $char ) {
			return 'x';
		}
		if ( 1 === preg_match( '/^[\p{L}\p{M}\p{N}]$/uD', $char ) ) {
			return 'L';
		}
		if ( in_array( $char, [ ' ', "\t", "\n", "\r", "\f", "\u{A0}" ], true ) ) {
			return 's';
		}
		if ( false !== strpos( self::SEPARATORS, $char ) ) {
			return 'p';
		}
		return false !== strpos( self::COMMAS, $char ) ? 'c' : 'x';
	}

	/**
	 * Links without an address: a missing one takes its text away unless
	 * the text shows data; one typed as `#` keeps its text.
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $cells     Cells.
	 * @param array<string, string>                                         $variables Name → value.
	 *
	 * @return array<int, array{0: string, 1: string, 2: string, 3: string}>
	 */
	private static function resolve_links( array $cells, array $variables ): array {
		$out   = [];
		$count = count( $cells );
		for ( $i = 0; $i < $count; $i++ ) {
			$cell = $cells[ $i ];
			$href = 'T' === $cell[0] && 'a' === $cell[3] && 0 !== strpos( $cell[1], '</' ) ? self::href( $cell[1] ) : null;
			if ( null === $href || ! self::is_blank_url( $href, $variables ) ) {
				$out[] = $cell;
				continue;
			}
			$end = $i + 1;
			while ( $end < $count && ! ( 'a' === $cells[ $end ][3] && 0 === strpos( $cells[ $end ][1], '</' ) ) ) {
				++$end;
			}
			if ( $end === $count ) {
				$out[] = $cell;
				continue;
			}
			$inner = array_slice( $cells, $i + 1, $end - $i - 1 );
			$keep  = false === strpos( $href, '{{' );
			foreach ( $inner as $c ) {
				$keep = $keep || ( 'V' === $c[0] && 'img' !== $c[3] && ! Variables::is_internal( $c[3] ) );
			}
			$out = array_merge( $out, $keep ? $inner : [ self::BLANK ] );
			$i   = $end;
		}
		return $out;
	}

	/**
	 * Decoded `href` of an `<a …>` tag.
	 *
	 * @param string $tag Tag.
	 *
	 * @return string|null
	 */
	private static function href( string $tag ): ?string {
		if ( 1 !== preg_match( '/\shref\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $tag, $m ) ) {
			return null;
		}
		return str_replace( '&amp;', '&', $m[1] . ( $m[2] ?? '' ) );
	}

	/**
	 * Cleans every line and removes the ones that were only blank variables.
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $cells Cells.
	 *
	 * @return array<int, array{0: string, 1: string, 2: string, 3: string}>
	 */
	private static function clean_lines( array $cells ): array {
		// $ends[i] is the line end after $lines[i]; there is one line more.
		$lines = [ [] ];
		$ends  = [];
		foreach ( $cells as $cell ) {
			if ( 'N' === $cell[0] ) {
				$ends[]  = $cell;
				$lines[] = [];
			} else {
				$lines[ count( $lines ) - 1 ][] = $cell;
			}
		}

		$i = 0;
		while ( isset( $lines[ $i ] ) ) {
			if ( ! self::some( $lines[ $i ], 'B' ) ) {
				++$i;
				continue;
			}
			$cleaned = self::clean_sequence( $lines[ $i ] );
			if ( self::has_content( $cleaned ) ) {
				$lines[ $i ] = $cleaned;
				++$i;
				continue;
			}

			// Nothing left: only formatting tags stay (they may close later).
			$tags   = self::only( $cleaned, 'T' );
			$before = $i > 0 ? $ends[ $i - 1 ] : null;
			$after  = $ends[ $i ] ?? null;
			if ( null !== $after && 'br' === $after[3] ) {
				array_splice( $ends, $i, 1 );
				array_splice( $lines, $i, 2, [ array_merge( $tags, $lines[ $i + 1 ] ) ] );
			} elseif ( null !== $before && 'br' === $before[3] ) {
				array_splice( $ends, $i - 1, 1 );
				array_splice( $lines, $i - 1, 2, [ array_merge( $lines[ $i - 1 ], $tags ) ] );
			} elseif ( null !== $before && null !== $after && $before[3] === $after[3]
				&& in_array( $before[3], self::REMOVABLE_BLOCKS, true )
				&& 0 !== strpos( $before[1], '</' ) && 0 === strpos( $after[1], '</' ) ) {
				array_splice( $ends, $i - 1, 2 );
				array_splice( $lines, $i - 1, 3, [ array_merge( $lines[ $i - 1 ], $tags, $lines[ $i + 1 ] ) ] );
			} else {
				$lines[ $i ] = $tags;
				++$i;
			}
		}

		$out = [];
		foreach ( $lines as $index => $line ) {
			$out = array_merge( $out, $line, isset( $ends[ $index ] ) ? [ $ends[ $index ] ] : [] );
		}
		return $out;
	}

	/**
	 * Cleans one line, or the inside of a bracket pair. The result has no
	 * blank cells; formatting tags are always kept.
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $input Cells.
	 *
	 * @return array<int, array{0: string, 1: string, 2: string, 3: string}>
	 */
	private static function clean_sequence( array $input ): array {
		$cells = self::fold_brackets( $input );
		if ( ! self::some( $cells, 'B' ) ) {
			return $cells;
		}

		// Formatting tags are transparent: work on the other cells only.
		$positions = [];
		$seq       = [];
		foreach ( $cells as $index => $cell ) {
			if ( 'T' !== $cell[0] ) {
				$positions[] = $index;
				$seq[]       = $cell;
			}
		}
		$n        = count( $seq );
		$removed  = array_fill( 0, $n, false );
		$strength = self::separator_strengths( $seq );

		// Fields and the separators between them, as [from, to) ranges.
		$fields     = [];
		$separators = [];
		$from       = 0;
		$k          = 0;
		while ( true ) {
			while ( $k < $n && 0 === $strength[ $k ] ) {
				++$k;
			}
			$fields[] = [ $from, $k, false ];
			if ( $k === $n ) {
				break;
			}
			$start  = $k;
			$weight = 0;
			while ( $k < $n && $strength[ $k ] > 0 ) {
				$weight = max( $weight, $strength[ $k ] );
				++$k;
			}
			$separators[] = [ $start, $k, $weight ];
			$from         = $k;
		}

		foreach ( $fields as $f => $field ) {
			$fields[ $f ][2] = self::clean_field( $field[0], $field[1], $seq, $removed );
		}

		// Drop the blank fields, each with one separator.
		$f = 0;
		while ( isset( $fields[ $f ] ) ) {
			if ( ! $fields[ $f ][2] || 1 === count( $fields ) ) {
				++$f;
				continue;
			}
			$before = $f > 0 ? $separators[ $f - 1 ] : null;
			$after  = $separators[ $f ] ?? null;
			// Nothing but a bullet before it: it counts as the first one.
			$first      = 0 === $f || ( 1 === $f && $fields[0][0] === $fields[0][1] );
			$drop_after = null === $before || ( null !== $after && ( $first || $after[2] < $before[2] ) );
			$separator  = $drop_after ? $after : $before;
			for ( $j = $separator[0]; $j < $separator[1]; $j++ ) {
				$removed[ $j ] = true;
			}
			array_splice( $separators, $drop_after ? $f : $f - 1, 1 );
			array_splice( $fields, $f, 1 );
		}

		foreach ( $positions as $j => $index ) {
			if ( $removed[ $j ] ) {
				unset( $cells[ $index ] );
			}
		}
		return array_values( $cells );
	}

	/**
	 * Replaces every bracket or quote pair by one cell: blank when nothing
	 * is left inside, otherwise opaque content.
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $input Cells.
	 *
	 * @return array<int, array{0: string, 1: string, 2: string, 3: string}>
	 */
	private static function fold_brackets( array $input ): array {
		$stack = [ [ null, '', [] ] ];
		foreach ( $input as $cell ) {
			$top = count( $stack ) - 1;
			if ( '' !== $cell[2] && null !== $stack[ $top ][0] && false !== strpos( $stack[ $top ][1], $cell[2] ) ) {
				$frame                = array_pop( $stack );
				$stack[ $top - 1 ][2] = array_merge( $stack[ $top - 1 ][2], self::fold_group( $frame[0], $frame[2], $cell ) );
			} elseif ( isset( self::OPENERS[ $cell[2] ] ) ) {
				$stack[] = [ $cell, self::OPENERS[ $cell[2] ], [] ];
			} else {
				$stack[ $top ][2][] = $cell;
			}
		}
		for ( $top = count( $stack ) - 1; $top > 0; $top-- ) {
			// Never closed: ordinary text.
			$frame                = $stack[ $top ];
			$frame[0][0]          = 'x';
			$stack[ $top - 1 ][2] = array_merge( $stack[ $top - 1 ][2], [ $frame[0] ], $frame[2] );
		}
		return $stack[0][2];
	}

	/**
	 * One bracket pair as a cell.
	 *
	 * @param array{0: string, 1: string, 2: string, 3: string}             $open  Opening cell.
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $items What is inside.
	 * @param array{0: string, 1: string, 2: string, 3: string}             $close Closing cell.
	 *
	 * @return array<int, array{0: string, 1: string, 2: string, 3: string}>
	 */
	private static function fold_group( array $open, array $items, array $close ): array {
		$has_blank = self::some( $items, 'B' );
		$inner     = $has_blank ? self::clean_sequence( $items ) : $items;
		$content   = self::has_content( $inner );
		if ( $has_blank && ! $content ) {
			return array_merge( [ self::BLANK ], self::only( $inner, 'T' ) );
		}
		// Brackets around plain punctuation ("(!)") stay ordinary text.
		return [ [ $content ? 'V' : 'x', $open[1] . self::join( $inner ) . $close[1], '', '' ] ];
	}

	/**
	 * Per cell, the strength of the separator it belongs to (0: field text).
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $seq Cells without tags.
	 *
	 * @return int[]
	 */
	private static function separator_strengths( array $seq ): array {
		$n        = count( $seq );
		$strength = array_fill( 0, $n, 0 );
		$loose    = static function ( int $k ) use ( $seq ): bool {
			return ! isset( $seq[ $k ] ) || in_array( $seq[ $k ][0], [ 's', 'V', 'B' ], true );
		};
		foreach ( $seq as $k => $cell ) {
			if ( 'p' === $cell[0] && ( $loose( $k - 1 ) || $loose( $k + 1 ) ) ) {
				$strength[ $k ] = self::SYMBOL;
			} elseif ( 'c' === $cell[0] && $loose( $k + 1 ) ) {
				$strength[ $k ] = self::COMMA;
			}
		}

		// Connector words: the only text between two variables, one blank.
		$previous = -1;
		foreach ( $seq as $k => $cell ) {
			if ( 'V' !== $cell[0] && 'B' !== $cell[0] ) {
				continue;
			}
			if ( $previous >= 0 && ( 'B' === $seq[ $previous ][0] || 'B' === $cell[0] ) && $k - $previous > 2 ) {
				$word = '';
				for ( $j = $previous + 1; $j < $k; $j++ ) {
					$word .= 's' === $seq[ $j ][0] ? ' ' : $seq[ $j ][2];
				}
				$inner = 1 === preg_match( '/^ +(.*?) +$/sD', $word, $m ) ? Js::trim( $m[1] ) : '';
				if ( in_array( strtolower( str_replace( 'Ü', 'ü', $inner ) ), self::CONNECTORS, true ) ) {
					for ( $j = $previous + 1; $j < $k; $j++ ) {
						$strength[ $j ] = self::WORD;
					}
				}
			}
			$previous = $k;
		}

		// The spaces around a separator belong to it.
		for ( $k = 1; $k < $n; $k++ ) {
			if ( 's' === $seq[ $k ][0] && 0 === $strength[ $k ] ) {
				$strength[ $k ] = $strength[ $k - 1 ];
			}
		}
		for ( $k = $n - 2; $k >= 0; $k-- ) {
			if ( 's' === $seq[ $k ][0] && 0 === $strength[ $k ] ) {
				$strength[ $k ] = $strength[ $k + 1 ];
			}
		}
		return $strength;
	}

	/**
	 * Removes the blank variables of one field, with their labels.
	 *
	 * @param int                                                           $from    First cell.
	 * @param int                                                           $to      Cell after the last one.
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $seq     Cells without tags.
	 * @param bool[]                                                        $removed Cells to drop (by reference).
	 *
	 * @return bool Whether nothing is left of the field.
	 */
	private static function clean_field( int $from, int $to, array $seq, array &$removed ): bool {
		$touched = false;
		for ( $k = $from; $k < $to; $k++ ) {
			if ( 'B' !== $seq[ $k ][0] ) {
				continue;
			}
			$touched = true;
			for ( $j = self::label_start( $from, $k, $seq ); $j <= $k; $j++ ) {
				$removed[ $j ] = true;
			}
		}
		if ( ! $touched ) {
			return false;
		}

		$content = false;
		for ( $k = $from; $k < $to; $k++ ) {
			$content = $content || ( ! $removed[ $k ] && in_array( $seq[ $k ][0], [ 'L', 'V' ], true ) );
		}
		if ( ! $content ) {
			for ( $k = $from; $k < $to; $k++ ) {
				$removed[ $k ] = true;
			}
			return true;
		}

		// Close the gap each removal left.
		for ( $k = $from; $k < $to; $k++ ) {
			if ( ! $removed[ $k ] ) {
				continue;
			}
			$after = $k;
			while ( $after < $to && $removed[ $after ] ) {
				++$after;
			}
			$at_start     = $k - 1 < $from;
			$at_end       = $after >= $to;
			$space_before = ! $at_start && 's' === $seq[ $k - 1 ][0];
			$space_after  = ! $at_end && 's' === $seq[ $after ][0];
			$sticks       = ! $at_end && '' !== $seq[ $after ][2] && false !== strpos( self::CLOSING_PUNCTUATION, $seq[ $after ][2] );
			if ( $space_after && ( $at_start || $space_before ) ) {
				for ( $j = $after; $j < $to && 's' === $seq[ $j ][0]; $j++ ) {
					$removed[ $j ] = true;
				}
			} elseif ( $space_before && ( $at_end || $sticks ) ) {
				for ( $j = $k - 1; $j >= $from && 's' === $seq[ $j ][0]; $j-- ) {
					$removed[ $j ] = true;
				}
			}
			$k = $after;
		}
		return false;
	}

	/**
	 * First cell of the label right before a blank variable, or the
	 * variable itself when it has none.
	 *
	 * @param int                                                           $from First cell of the field.
	 * @param int                                                           $k    The variable.
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $seq  Cells without tags.
	 *
	 * @return int
	 */
	private static function label_start( int $from, int $k, array $seq ): int {
		$end = $k;
		while ( $end > $from && 's' === $seq[ $end - 1 ][0] ) {
			--$end;
		}
		if ( $end === $from ) {
			return $k;
		}
		$last  = $seq[ $end - 1 ][2];
		$start = $end - 1;
		while ( $start > $from && ! in_array( $seq[ $start - 1 ][0], [ 'V', 'B' ], true ) ) {
			// A new sentence starts here: "We are open. Phone: ".
			if ( 's' === $seq[ $start ][0] && '' !== $seq[ $start - 1 ][2] && false !== strpos( self::SENTENCE_END, $seq[ $start - 1 ][2] ) ) {
				break;
			}
			--$start;
		}
		while ( $start < $end && 's' === $seq[ $start ][0] ) {
			++$start;
		}

		if ( ':' === $last || '：' === $last ) {
			return $end - $start <= self::LABEL_MAX ? $start : $k;
		}
		if ( '.' === $last ) {
			$word = $end - 1;
			while ( $word > $from && 'L' === $seq[ $word - 1 ][0] ) {
				--$word;
			}
			$letters = $end - 1 - $word;
			if ( $letters > 0 && $letters <= self::ABBREVIATION_MAX && ( $word === $from || 'x' !== $seq[ $word - 1 ][0] ) ) {
				return $word;
			}
		}
		return $k;
	}

	/**
	 * Removes formatting tags with nothing inside, innermost first.
	 *
	 * @param string $html Markup.
	 *
	 * @return string
	 */
	private static function drop_empty_tags( string $html ): string {
		do {
			$before = $html;
			$html   = (string) preg_replace( '/<(a|abbr|b|bdi|bdo|big|cite|code|del|em|font|i|ins|mark|q|s|small|span|strike|strong|sub|sup|u)(?:\s[^>]*)?><\/\1>/i', '', $html );
		} while ( $before !== $html );
		return $html;
	}

	/**
	 * Whether any cell is of a class.
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $cells   Cells.
	 * @param string                                                        ...$classes Classes.
	 *
	 * @return bool
	 */
	private static function some( array $cells, string ...$classes ): bool {
		foreach ( $cells as $cell ) {
			if ( in_array( $cell[0], $classes, true ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Whether anything readable is left.
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $cells Cells.
	 *
	 * @return bool
	 */
	private static function has_content( array $cells ): bool {
		return self::some( $cells, 'L', 'V' );
	}

	/**
	 * The cells of one class.
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $cells    Cells.
	 * @param string                                                        $wanted Class.
	 *
	 * @return array<int, array{0: string, 1: string, 2: string, 3: string}>
	 */
	private static function only( array $cells, string $wanted ): array {
		return array_values(
			array_filter(
				$cells,
				static function ( array $cell ) use ( $wanted ): bool {
					return $cell[0] === $wanted;
				}
			)
		);
	}

	/**
	 * The source text of some cells.
	 *
	 * @param array<int, array{0: string, 1: string, 2: string, 3: string}> $cells Cells.
	 *
	 * @return string
	 */
	private static function join( array $cells ): string {
		return implode( '', array_column( $cells, 1 ) );
	}
}
