<?php
/**
 * From a design to the HTML that is pasted in the mail client.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Port of `core/compiler/compile.ts`, `table-builder.ts` and
 * `accessibility.ts`. Gives, byte for byte, what the editor exports as
 * the signature fragment (`tests/fixtures/render/` checks it); the
 * editor's diagnostics have no place here.
 *
 * @since 1.4.0
 */
final class Signature {

	private const TAIL = "</td></tr>\n</table>";

	/**
	 * Renders a design.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $design Design, already in the current schema.
	 * @param array<string, mixed> $inputs {@see \ImaginaSignatures\Services\RenderInputs::for_user()}.
	 * @param string               $assets Plugin address.
	 * @param HostedFiles          $files  QR codes and contact cards.
	 *
	 * @return array{html: string, text: string}
	 */
	public static function render( array $design, array $inputs, string $assets, HostedFiles $files ): array {
		$locale    = Js::str( $inputs, 'locale' );
		$variables = Variables::resolve( $design['variables'] ?? [], Js::map( $inputs, 'systemVariables' ), Js::map( $inputs, 'profileFields' ) );
		$canvas    = Js::map( $design, 'canvas' );
		$blocks    = Js::map( $design, 'blocks' );
		$ctx       = new Context( $canvas, $variables, $assets, $files, Direction::of_locale( $locale ) );
		$campaign  = Js::map( Js::map( $inputs, 'bannerCampaigns' ), '0' );
		$footer    = Js::map( $inputs, 'complianceFooter' );
		$footer    = empty( $footer['enabled'] ) ? '' : Js::str( $footer, 'html' );

		$content = Blocks::draw_all( $blocks, $ctx );
		if ( 'rtl' === $ctx->dir ) {
			$content = Direction::align_to_start( $content );
		}
		$html = self::shell( $content, $ctx, Direction::language_tag( $locale ) );
		$html = self::with_row( $html, self::campaign( $campaign, $ctx->available ) );
		$html = self::with_row( $html, self::footer( $footer, $variables ) );
		$html = Variables::replace( OutlookFixes::normalize_line_heights( $html ), $variables, true );
		$html = Minifier::minify( Urls::enforce( self::with_alts( $html ) ) );

		$extra = [];
		if ( '' !== Js::str( $campaign, 'image_url' ) && '' !== Js::str( $campaign, 'link_url' ) ) {
			$name = Js::str( $campaign, 'alt' ) ?: ( Js::str( $campaign, 'name' ) ?: __( 'Link', 'imagina-signatures' ) ); // phpcs:ignore Universal.Operators.DisallowShortTernary.Found -- the first that isn't empty.
			array_push( $extra, '', $name . ': ' . $campaign['link_url'] );
		}
		if ( '' !== $footer ) {
			array_push( $extra, '', PlainText::filled( $footer, $variables ) );
		}
		return [
			'html' => Js::trim( $html ),
			'text' => PlainText::of( $blocks, $ctx, $extra ),
		];
	}

	/**
	 * The table around the blocks.
	 *
	 * @param string  $content Blocks.
	 * @param Context $ctx     Context.
	 * @param string  $lang    Language tag.
	 *
	 * @return string
	 */
	private static function shell( string $content, Context $ctx, string $lang ): string {
		$width      = $ctx->available;
		$background = Css::color( $ctx->canvas['background_color'] ?? null, '#ffffff' );
		$bgcolor    = Css::bgcolor( $background );
		$style      = [
			'border-collapse'  => 'collapse',
			'width'            => '100%',
			'max-width'        => $width . 'px',
			'background-color' => $background,
			'font-family'      => Css::font_stack( $ctx->canvas['font_family'] ?? null ),
			'color'            => Css::color( $ctx->canvas['text_color'] ?? null, '#111827' ),
			'word-break'       => 'break-word',
		];
		return '<!--[if mso]>' . Row::TABLE . ' width="' . $width . '"><tr><td><![endif]-->'
			. Row::TABLE . ' width="' . $width . '"' . $bgcolor . ' dir="' . $ctx->dir . '"' . ( '' === $lang ? '' : ' lang="' . $lang . '"' ) . ' style="' . Css::style( $style ) . '">' . "\n"
			. '<tr><td' . $bgcolor . ' style="' . Css::style( [ 'background-color' => $background ] ) . "\">\n" . $content . "\n" . self::TAIL
			. '<!--[if mso]></td></tr></table><![endif]-->';
	}

	/**
	 * Adds a row at the end of the signature.
	 *
	 * @param string $html Signature.
	 * @param string $row  `<td …>…`, or '' for none.
	 *
	 * @return string
	 */
	private static function with_row( string $html, string $row ): string {
		$at = '' === $row ? false : strrpos( $html, self::TAIL );
		return false === $at ? $html : substr( $html, 0, $at ) . '</td></tr><tr>' . $row . substr( $html, $at );
	}

	/**
	 * The company's banner.
	 *
	 * @param array<string, mixed> $campaign Campaign, [] for none.
	 * @param int                  $max      Width of the signature.
	 *
	 * @return string
	 */
	private static function campaign( array $campaign, int $max ): string {
		$src = Js::str( $campaign, 'image_url' );
		if ( '' === $src ) {
			return '';
		}
		$alt   = Js::str( $campaign, 'alt' ) ?: Js::str( $campaign, 'name' ); // phpcs:ignore Universal.Operators.DisallowShortTernary.Found -- the first that isn't empty.
		$width = Css::int_px( ( $campaign['width'] ?? 0 ) ?: $max, 100, $max, $max ); // phpcs:ignore Universal.Operators.DisallowShortTernary.Found -- 0 means full width.
		$html  = '<img src="' . Css::attr( $src ) . '" alt="' . Css::attr( $alt ) . '" width="' . $width . '" style="display:block;max-width:100%;height:auto;border:0;margin:0 auto" />';
		$link  = Js::str( $campaign, 'link_url' );
		if ( '' !== $link ) {
			$html = '<a href="' . Css::attr( $link ) . '">' . $html . '</a>';
		}
		return '<td style="padding-top:14px;text-align:center" data-imgsig-campaign="' . Css::attr( $campaign['id'] ?? '' ) . '">' . $html;
	}

	/**
	 * The company's legal text.
	 *
	 * @param string                $footer    HTML, '' for none.
	 * @param array<string, string> $variables Name → value.
	 *
	 * @return string
	 */
	private static function footer( string $footer, array $variables ): string {
		$content = '' === $footer ? '' : BlankFields::clean( $footer, $variables, true );
		return '' === $content ? '' : '<td style="padding-top:12px;font-size:11px;color:#64748b;line-height:1.5">' . $content;
	}

	/**
	 * Gives an empty `alt` to the images that have none.
	 *
	 * @param string $html Markup.
	 *
	 * @return string
	 */
	private static function with_alts( string $html ): string {
		return (string) preg_replace_callback(
			'/<img\b(?:[^>"\']|"[^"]*"|\'[^\']*\')*>/i',
			static function ( array $m ): string {
				return 1 === preg_match( '/\salt\s*=/i', $m[0] ) ? $m[0] : Html::with_attribute( $m[0], 'alt', '' );
			},
			$html
		);
	}
}
