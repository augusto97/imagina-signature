<?php
/**
 * Email HTML minifier.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/minify.ts`: drops plain comments and the space
 * between structural tags. Outlook conditional comments stay as they are.
 *
 * @since 1.4.0
 */
final class Minifier {

	private const STRUCTURAL = [ 'table', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th', 'div', 'p', 'br', 'html', 'head', 'body', 'meta', 'title', 'style', '!doctype' ];

	/** Private-use character that stands for a stashed conditional. */
	private const STASH = "\u{E000}";

	/**
	 * Minifies a document or fragment.
	 *
	 * @since 1.4.0
	 *
	 * @param string $html Compiled HTML.
	 *
	 * @return string
	 */
	public static function minify( string $html ): string {
		$conditionals = [];
		$html         = (string) preg_replace_callback(
			'/<!--\[if.*?<!\[endif\]-->/s',
			static function ( array $m ) use ( &$conditionals ): string {
				$conditionals[] = $m[0];
				return self::STASH . ( count( $conditionals ) - 1 ) . self::STASH;
			},
			$html
		);

		$html = (string) preg_replace( [ '/<!--.*?-->/s', '/[ \t\n\r\f]+/' ], [ '', ' ' ], $html );

		$token = '(?:<(?:[^>"\']|"[^"]*"|\'[^\']*\')*+>|' . self::STASH . '\d+' . self::STASH . ')';
		$html  = (string) preg_replace_callback(
			"/({$token}) (?=({$token}))/",
			static function ( array $m ): string {
				$left  = self::kind( $m[1] );
				$right = self::kind( $m[2] );
				$tight = ( 'structural' === $left && 'other' !== $right ) || ( 'conditional' === $left && 'structural' === $right );
				return $tight ? $m[1] : $m[0];
			},
			$html
		);

		return (string) preg_replace_callback(
			'/' . self::STASH . '(\d+)' . self::STASH . '/',
			static function ( array $m ) use ( $conditionals ): string {
				return $conditionals[ (int) $m[1] ] ?? '';
			},
			Js::trim( $html )
		);
	}

	/**
	 * What a token is: `structural`, `conditional` or `other`.
	 *
	 * @param string $token Tag or stash mark.
	 *
	 * @return string
	 */
	private static function kind( string $token ): string {
		if ( 0 === strpos( $token, self::STASH ) ) {
			return 'conditional';
		}
		if ( 1 !== preg_match( '/^<\/?\s*(!?[a-zA-Z][\w:-]*)/', $token, $m ) ) {
			return 'other';
		}
		return in_array( strtolower( $m[1] ), self::STRUCTURAL, true ) ? 'structural' : 'other';
	}
}
