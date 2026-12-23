<?php
/**
 * The hosted icon set.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Names, titles and addresses of the PNG icons in `assets/icons/`.
 *
 * @since 1.4.0
 */
final class Icons {

	public const SHAPES = [ 'circle', 'rounded', 'plain' ];
	public const TONES  = [ 'brand', 'dark', 'gray', 'light' ];

	/** @var array<string, string>|null Name → brand title. */
	private static ?array $titles = null;

	/**
	 * Whether an icon exists.
	 *
	 * @since 1.4.0
	 *
	 * @param string $name Icon.
	 *
	 * @return bool
	 */
	public static function has( string $name ): bool {
		return isset( self::titles()[ $name ] );
	}

	/**
	 * What an icon stands for, in the current language.
	 *
	 * @since 1.4.0
	 *
	 * @param string $name Icon.
	 *
	 * @return string
	 */
	public static function title( string $name ): string {
		switch ( $name ) {
			case 'website':
				return __( 'Website', 'imagina-signatures' );
			case 'email':
				return __( 'Email', 'imagina-signatures' );
			case 'phone':
				return __( 'Phone', 'imagina-signatures' );
			case 'mobile':
				return __( 'Mobile', 'imagina-signatures' );
			case 'address':
				return __( 'Address', 'imagina-signatures' );
			case 'calendar':
				return __( 'Calendar', 'imagina-signatures' );
			case 'link':
				return __( 'Link', 'imagina-signatures' );
			default:
				return self::titles()[ $name ] ?? $name;
		}
	}

	/**
	 * Address of an icon.
	 *
	 * @since 1.4.0
	 *
	 * @param Context $ctx   Context.
	 * @param string  $name  Icon.
	 * @param string  $shape One of {@see Icons::SHAPES}.
	 * @param string  $tone  One of {@see Icons::TONES}.
	 *
	 * @return string
	 */
	public static function url( Context $ctx, string $name, string $shape, string $tone ): string {
		return $ctx->assets_url . '/assets/icons/' . $shape . '-' . $tone . '/' . $name . '.png';
	}

	/**
	 * The tone that best matches a colour of the first schema.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed  $color    Raw colour.
	 * @param string $fallback Used when it isn't hex or rgb().
	 *
	 * @return string
	 */
	public static function tone_for( $color, string $fallback ): string {
		$parsed = (string) Css::parse_color( $color );
		$rgb    = 1 === preg_match( '/^(?:#|rgb)/', $parsed ) ? Color::parse( $parsed ) : null;
		if ( null === $rgb ) {
			return $fallback;
		}
		$channels = array_slice( array_values( $rgb ), 0, 3 );
		$max      = max( $channels ) / 255;
		$min      = min( $channels ) / 255;
		if ( $max - $min > 0.18 ) {
			return 'brand';
		}
		$lightness = ( $max + $min ) / 2;
		if ( $lightness < 0.3 ) {
			return 'dark';
		}
		return $lightness < 0.8 ? 'gray' : 'light';
	}

	/**
	 * How the alternative text of a blocked icon looks.
	 *
	 * @since 1.4.0
	 *
	 * @param int    $size  Icon size.
	 * @param string $color Text colour.
	 *
	 * @return array<string, mixed>
	 */
	public static function style( int $size, string $color ): array {
		return [
			'display'         => 'block',
			'border'          => 0,
			'outline'         => 'none',
			'text-decoration' => 'none',
			'width'           => $size . 'px',
			'height'          => $size . 'px',
			'font-size'       => '10px',
			'line-height'     => $size . 'px',
			'color'           => $color,
		];
	}

	/**
	 * Name → title of every icon.
	 *
	 * @return array<string, string>
	 */
	private static function titles(): array {
		if ( null === self::$titles ) {
			$manifest     = json_decode( (string) file_get_contents( dirname( __DIR__, 2 ) . '/assets/icons/manifest.json' ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- a file of this plugin.
			self::$titles = [];
			foreach ( Js::map( $manifest, 'icons' ) as $name => $icon ) {
				self::$titles[ (string) $name ] = Js::str( $icon, 'title' );
			}
		}
		return self::$titles;
	}
}
