<?php
/**
 * Text appearance: the block's own values over the canvas ones.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/blocks/text/typography.ts`.
 *
 * @since 1.4.0
 */
final class Typography {

	/** `scale` is relative to the canvas size; `muted` mixes the colour with the background. */
	public const TEXT       = [
		'scale'       => 1,
		'weight'      => 400,
		'line_height' => 1.4,
		'muted'       => false,
		'color'       => '#111827',
		'min'         => 6,
		'max'         => 96,
	];
	public const HEADING    = [
		'scale'       => 18 / 14,
		'weight'      => 700,
		'line_height' => 1.2,
	] + self::TEXT;
	public const DISCLAIMER = [
		'scale' => 10 / 14,
		'muted' => true,
		'color' => '#6b7280',
		'max'   => 48,
	] + self::TEXT;
	public const BUTTON     = [
		'weight'      => 600,
		'line_height' => 16 / 14,
		'color'       => '#ffffff',
		'min'         => 8,
		'max'         => 48,
	] + self::TEXT;
	public const CARD       = [
		'scale'  => 13 / 14,
		'weight' => 500,
	] + self::BUTTON;

	/** @var string `font-family` list. */
	public string $family;

	/** @var float Size in pixels. */
	public float $size;

	/** @var string `font-weight`. */
	public string $weight;

	/** @var string Colour. */
	public string $color;

	/** @var float Line height, relative to the size. */
	public float $line_height;

	/** @var int|null Line height in pixels when the block chose its own. */
	public ?int $line_height_px;

	/** @var float|null Letter spacing in pixels. */
	public ?float $spacing;

	/** @var string|null `text-transform`. */
	public ?string $transform;

	/** @var string|null `font-style`. */
	public ?string $style;

	/** @var string `text-align`. */
	public string $align;

	/**
	 * @since 1.4.0
	 *
	 * @param array<string, mixed>       $own      The block's `style`.
	 * @param array<string, mixed>       $canvas   The design's `canvas`.
	 * @param array<string, float|mixed> $defaults One of the constants.
	 */
	public function __construct( array $own, array $canvas, array $defaults ) {
		$text = Css::color( $canvas['text_color'] ?? null, $defaults['color'] );
		if ( $defaults['muted'] ) {
			$text = self::muted( $text, Css::color( $canvas['background_color'] ?? null, '#ffffff' ), $defaults['color'] );
		}
		$family = Css::font_stack( $canvas['font_family'] ?? null );
		$size   = Js::round( Css::num( $canvas['font_size'] ?? null, $defaults['min'], $defaults['max'], 14 ) * $defaults['scale'] );
		$size   = max( $defaults['min'], min( $defaults['max'], $size ) );

		$this->family = self::filled( $own['font_family'] ?? null ) ? Css::font_stack( $own['font_family'], $family ) : $family;
		$this->size   = isset( $own['font_size'] ) ? Css::num( $own['font_size'], $defaults['min'], $defaults['max'], $size ) : (float) $size;
		$this->weight = Css::font_weight( $own['font_weight'] ?? null, $defaults['weight'] );
		$this->color  = self::filled( $own['color'] ?? null ) ? Css::color( $own['color'], $text ) : $text;

		$height               = $own['line_height'] ?? null;
		$chosen               = ( is_int( $height ) || is_float( $height ) ) && $height > 0;
		$this->line_height    = $chosen ? Css::num( $height, 0.5, 4, $defaults['line_height'] ) : (float) $defaults['line_height'];
		$this->line_height_px = $chosen ? Js::round( $this->size * $this->line_height ) : null;

		$spacing         = Css::num( $own['letter_spacing'] ?? null, -5, 20, 0 );
		$this->spacing   = 0.0 === $spacing ? null : $spacing;
		$transform       = $own['text_transform'] ?? null;
		$this->transform = in_array( $transform, [ 'uppercase', 'capitalize' ], true ) ? $transform : null;
		$this->style     = 'italic' === ( $own['font_style'] ?? null ) ? 'italic' : null;
		$this->align     = Css::text_align( $own['text_align'] ?? null );
	}

	/**
	 * Declarations of a text cell.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function declarations(): array {
		$height = null === $this->line_height_px
			? [ 'line-height' => $this->line_height ]
			: [
				'mso-line-height-rule' => 'exactly',
				'line-height'          => $this->line_height_px . 'px',
			];
		return [
			'font-family' => $this->family,
			'font-size'   => Js::number( $this->size ) . 'px',
			'font-weight' => $this->weight,
			'font-style'  => $this->style,
			'color'       => $this->color,
		] + $height + [
			'letter-spacing' => null === $this->spacing ? null : Js::number( $this->spacing ) . 'px',
			'text-transform' => $this->transform,
			'text-align'     => $this->align,
		];
	}

	/**
	 * Whether a value was filled in.
	 *
	 * @param mixed $value Raw value.
	 *
	 * @return bool
	 */
	private static function filled( $value ): bool {
		return null !== $value && '' !== $value && false !== $value && 0 !== $value;
	}

	/**
	 * A colour mixed with 35 % of the background.
	 *
	 * @param string $text       Colour.
	 * @param string $background Background.
	 * @param string $fallback   Used when one of them isn't plain hex.
	 *
	 * @return string
	 */
	private static function muted( string $text, string $background, string $fallback ): string {
		$from = Css::legacy_color( $text );
		$to   = Css::legacy_color( $background );
		if ( null === $from || null === $to ) {
			return $fallback;
		}
		$out = '#';
		foreach ( [ 1, 3, 5 ] as $at ) {
			$a    = (int) hexdec( substr( $from, $at, 2 ) );
			$b    = (int) hexdec( substr( $to, $at, 2 ) );
			$out .= sprintf( '%02x', Js::round( $a + ( $b - $a ) * 0.35 ) );
		}
		return $out;
	}
}
