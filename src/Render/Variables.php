<?php
/**
 * `{{variable}}` resolution.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/variables.ts`.
 *
 * @since 1.4.0
 */
final class Variables {

	/** A token; group 1 is the name. */
	public const TOKEN = '/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/';

	/** Profile fields every site has (`PROFILE_KEYS` in `assets/shared/profileFields.ts`). */
	private const PROFILE_KEYS = [ 'job_title', 'department', 'phone', 'mobile', 'photo_url', 'linkedin_url', 'calendar_url', 'website_url', 'address_line', 'pronouns' ];

	/**
	 * Fills in the tokens that are defined; the others stay as written.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $text      Text with tokens.
	 * @param array<string, string> $variables Name → value.
	 * @param bool                  $escape    Escape the values for HTML.
	 *
	 * @return string
	 */
	public static function replace( string $text, array $variables, bool $escape = false ): string {
		return (string) preg_replace_callback(
			self::TOKEN,
			static function ( array $m ) use ( $variables, $escape ): string {
				if ( ! array_key_exists( $m[1], $variables ) ) {
					return $m[0];
				}
				return $escape ? Css::attr( $variables[ $m[1] ] ) : $variables[ $m[1] ];
			},
			$text
		);
	}

	/**
	 * The values a signature is written with. Its own variables may use
	 * the system ones; a filled-in profile field always wins, and an
	 * empty one is defined as blank.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed                 $own            The signature's `variables`.
	 * @param array<string, string> $system         Profile, WordPress and company values.
	 * @param array<int, mixed>     $profile_fields Profile field definitions (`key`).
	 *
	 * @return array<string, string>
	 */
	public static function resolve( $own, array $system, array $profile_fields = [] ): array {
		$out = array_map( [ Js::class, 'text' ], $system );
		foreach ( is_array( $own ) ? $own : [] as $key => $value ) {
			$out[ (string) $key ] = is_string( $value ) ? self::replace( $value, $system ) : Js::text( $value );
		}
		$keys = self::PROFILE_KEYS;
		foreach ( $profile_fields as $field ) {
			if ( is_string( $field['key'] ?? null ) ) {
				$keys[] = $field['key'];
			}
		}
		foreach ( array_unique( $keys ) as $key ) {
			$value = $system[ $key ] ?? '';
			if ( '' !== $value ) {
				$out[ $key ] = $value;
			} elseif ( ! isset( $out[ $key ] ) ) {
				$out[ $key ] = '';
			}
		}
		return $out;
	}

	/**
	 * Whether a variable is the plugin's own (`imgsig_assets_url`), not
	 * a person's data.
	 *
	 * @since 1.4.0
	 *
	 * @param string $name Variable.
	 *
	 * @return bool
	 */
	public static function is_internal( string $name ): bool {
		return 0 === strpos( $name, 'imgsig_' );
	}

	/**
	 * Whether a variable is defined but shows nothing.
	 *
	 * @since 1.4.0
	 *
	 * @param string                $name      Variable.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return bool
	 */
	public static function is_blank( string $name, array $variables ): bool {
		return array_key_exists( $name, $variables ) && '' === Js::trim( $variables[ $name ] );
	}
}
