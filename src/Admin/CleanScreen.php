<?php
/**
 * Keeps wp-admin's own assets off the plugin's full-screen pages.
 *
 * @package ImaginaSignatures\Admin
 */

declare(strict_types=1);

namespace ImaginaSignatures\Admin;

defined( 'ABSPATH' ) || exit;

/**
 * The editor and the admin app cover the whole viewport and hide the
 * wp-admin chrome, but WordPress still loads everything a normal admin
 * screen needs: since 6.9 that includes the command palette, which pulls
 * in the block editor — ~1.5 MB of compressed scripts in ~80 files, more
 * than ten times the plugin's own bundle. Core's `forms.css` also
 * restyles our controls (`.wp-core-ui select`).
 *
 * Nothing on these pages uses them, so everything that isn't ours is
 * dequeued there. Other admin screens are untouched.
 *
 * @since 1.3.2
 */
final class CleanScreen {

	/**
	 * Handles every plugin asset starts with.
	 */
	private const OWN_PREFIX = 'imgsig-';

	/**
	 * Hook suffixes of the full-screen pages.
	 *
	 * @var array<string, true>
	 */
	private static array $hooks = [];

	/**
	 * Registers full-screen pages; hooks the cleaner once.
	 *
	 * @since 1.3.2
	 *
	 * @param string[] $hook_suffixes Admin page hook suffixes.
	 *
	 * @return void
	 */
	public static function register( array $hook_suffixes ): void {
		if ( empty( self::$hooks ) ) {
			// Last on the enqueue hook, and again right before printing for
			// plugins that enqueue late.
			add_action( 'admin_enqueue_scripts', [ self::class, 'clean' ], PHP_INT_MAX );
			add_action( 'admin_print_styles', [ self::class, 'clean_current' ], 0 );
			add_action( 'admin_print_footer_scripts', [ self::class, 'clean_current' ], 0 );
		}
		foreach ( $hook_suffixes as $hook ) {
			if ( '' !== $hook ) {
				self::$hooks[ $hook ] = true;
			}
		}
	}

	/**
	 * Dequeues foreign assets on our pages.
	 *
	 * @since 1.3.2
	 *
	 * @param string $hook_suffix Current admin page.
	 *
	 * @return void
	 */
	public static function clean( $hook_suffix ): void {
		if ( ! isset( self::$hooks[ (string) $hook_suffix ] ) ) {
			return;
		}

		/**
		 * Filters the script / style handles kept on the plugin's
		 * full-screen pages besides its own (none by default) — for an
		 * integration that needs its script inside them.
		 *
		 * @since 1.3.2
		 *
		 * @param string[] $handles     Handles to keep.
		 * @param string   $hook_suffix Current admin page.
		 */
		$keep = (array) apply_filters( 'imgsig/admin/keep_assets', [], (string) $hook_suffix );

		foreach ( [ wp_scripts(), wp_styles() ] as $registry ) {
			foreach ( (array) $registry->queue as $handle ) {
				if ( 0 !== strpos( (string) $handle, self::OWN_PREFIX ) && ! in_array( $handle, $keep, true ) ) {
					$registry->dequeue( $handle );
				}
			}
		}
	}

	/**
	 * Hides the wp-admin chrome behind a full-screen page. It stays in the
	 * DOM, but neither visible nor reachable with the keyboard. So does the
	 * "session expired" dialog, whose script and style are among those
	 * {@see clean()} drops.
	 *
	 * @since 1.3.2
	 *
	 * @return void
	 */
	public static function print_css(): void {
		?>
		<style>
			#wpadminbar,
			#adminmenuwrap,
			#adminmenuback,
			#wpfooter,
			#screen-meta,
			#screen-meta-links,
			.screen-reader-shortcut,
			.update-nag,
			#wp-auth-check-wrap,
			.notice { display: none !important; }
			html.wp-toolbar { padding-top: 0 !important; }
			#wpcontent,
			#wpbody,
			#wpbody-content { margin: 0 !important; padding: 0 !important; background: transparent !important; }
			html, body { margin: 0; min-height: 100vh; background: #f7f8fa !important; overflow: hidden; }
		</style>
		<?php
	}

	/**
	 * {@see clean()} for hooks that don't receive the page.
	 *
	 * @since 1.3.2
	 *
	 * @return void
	 */
	public static function clean_current(): void {
		self::clean( isset( $GLOBALS['hook_suffix'] ) ? (string) $GLOBALS['hook_suffix'] : '' );
	}
}
