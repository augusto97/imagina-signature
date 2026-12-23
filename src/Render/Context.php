<?php
/**
 * What a block needs to know to draw itself.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `CompileContext` (`core/blocks/registry.ts`).
 *
 * @since 1.4.0
 */
final class Context {

	/** Narrowest screen a signature must fit in. */
	public const NARROW = 320;

	/** @var array<string, string> Name → value. */
	public array $variables;

	/** @var array<string, mixed> The design's `canvas`. */
	public array $canvas;

	/** @var string Plugin address, without a trailing slash. */
	public string $assets_url;

	/** @var HostedFiles QR codes and contact cards. */
	public HostedFiles $files;

	/** @var string `ltr` or `rtl`. */
	public string $dir;

	/** @var int Width a block can use. */
	public int $available;

	/** @var int The same on a narrow screen. */
	private int $narrow;

	/**
	 * @since 1.4.0
	 *
	 * @param array<string, mixed>  $canvas     The design's `canvas`.
	 * @param array<string, string> $variables  Name → value.
	 * @param string                $assets_url Plugin address.
	 * @param HostedFiles           $files      QR codes and contact cards.
	 * @param string                $dir        `ltr` or `rtl`.
	 */
	public function __construct( array $canvas, array $variables, string $assets_url, HostedFiles $files, string $dir = 'ltr' ) {
		$this->canvas     = $canvas;
		$this->variables  = $variables;
		$this->assets_url = rtrim( trim( $assets_url ), '/' );
		$this->files      = $files;
		$this->dir        = $dir;
		$this->available  = self::canvas_width( $canvas );
		$this->narrow     = self::NARROW;
	}

	/**
	 * Width of a design.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $canvas The design's `canvas`.
	 *
	 * @return int
	 */
	public static function canvas_width( array $canvas ): int {
		return Css::int_px( $canvas['width'] ?? null, 200, 1200, 600 );
	}

	/**
	 * The context for something narrower.
	 *
	 * @since 1.4.0
	 *
	 * @param int $available Usable width.
	 * @param int $narrow    Usable width on a narrow screen.
	 *
	 * @return self
	 */
	public function within( int $available, int $narrow ): self {
		$copy            = clone $this;
		$copy->available = $available;
		$copy->narrow    = $narrow;
		return $copy;
	}

	/**
	 * Usable width on a narrow screen.
	 *
	 * @since 1.4.0
	 *
	 * @return int
	 */
	public function narrow_width(): int {
		return min( $this->available, $this->narrow );
	}

	/**
	 * A width that fits.
	 *
	 * @since 1.4.0
	 *
	 * @param int   $wanted    Width the design asks for.
	 * @param float $available What there is.
	 *
	 * @return int
	 */
	public static function clamp( int $wanted, float $available ): int {
		return max( 1, min( $wanted, (int) floor( $available ) ) );
	}

	/**
	 * A text with its variables filled in.
	 *
	 * @since 1.4.0
	 *
	 * @param string $text Text.
	 *
	 * @return string
	 */
	public function fill( string $text ): string {
		return Variables::replace( $text, $this->variables );
	}
}
