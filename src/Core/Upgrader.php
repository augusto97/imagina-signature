<?php
/**
 * In-place upgrades that can fail without taking the site down.
 *
 * @package ImaginaSignatures\Core
 */

declare(strict_types=1);

namespace ImaginaSignatures\Core;

use ImaginaSignatures\Frontend\FrontendRouter;
use ImaginaSignatures\Hooks\Actions;
use ImaginaSignatures\Setup\SchemaMigrator;

defined( 'ABSPATH' ) || exit;

/**
 * Runs {@see Installer::install()} when the stored plugin version or the
 * database schema is behind the code — including a missing version, which
 * is what every subsite of a network activation has.
 *
 *  - A lock lets a single request run the install; one older than
 *    {@see LOCK_TTL} (a killed process) is taken over.
 *  - A failure never escapes: it is stored in {@see ERROR_OPTION}, shown
 *    to the people who can fix it (admin notice, Status page, Site
 *    Health) and retried at most every {@see RETRY_SECONDS}.
 *  - Success clears the stored failure.
 *
 * @since 1.4.0
 */
final class Upgrader {

	/**
	 * Last failure: `{version, message, at}`. Absent when all is well.
	 */
	public const ERROR_OPTION = 'imgsig_migration_error';

	/**
	 * Mutex while an install runs.
	 */
	public const LOCK_OPTION = 'imgsig_upgrade_lock';

	/**
	 * A lock older than this is considered abandoned (seconds).
	 */
	private const LOCK_TTL = 600;

	/**
	 * Gap between automatic attempts after a failure (seconds).
	 */
	public const RETRY_SECONDS = 600;

	/**
	 * Whether the code expects something the stored state doesn't have.
	 * Both options are autoloaded: no query.
	 *
	 * @since 1.4.0
	 *
	 * @return bool
	 */
	public static function is_pending(): bool {
		$stored = (string) get_option( 'imgsig_version', '0.0.0' );
		if ( version_compare( $stored, self::code_version(), '<' ) ) {
			return true;
		}
		$migrator = new SchemaMigrator();
		return version_compare( $migrator->current_version(), $migrator->target_version(), '<' );
	}

	/**
	 * Runs the pending upgrade, if any.
	 *
	 * @since 1.4.0
	 *
	 * @param bool $force Skip the wait after a failure (the "Try again" button).
	 *
	 * @return bool True when nothing is pending afterwards.
	 */
	public static function run( bool $force = false ): bool {
		if ( ! self::is_pending() ) {
			return true;
		}

		$error = self::last_error();
		if ( ! $force && null !== $error && $error['at'] > time() - self::RETRY_SECONDS ) {
			return false;
		}

		if ( ! add_option( self::LOCK_OPTION, time(), '', false ) ) {
			if ( (int) get_option( self::LOCK_OPTION, 0 ) > time() - self::LOCK_TTL ) {
				return false; // Another request is upgrading right now.
			}
			update_option( self::LOCK_OPTION, time(), false );
		}

		try {
			( new Installer() )->install();

			// New / renamed public routes need their rewrite rules
			// committed (subsites never ran the activation flush).
			FrontendRouter::register_rewrite_rules();
			flush_rewrite_rules( false );

			delete_option( self::ERROR_OPTION );
			return true;
		} catch ( \Throwable $e ) {
			self::store_error( $e, null === $error );
			return false;
		} finally {
			delete_option( self::LOCK_OPTION );
		}
	}

	/**
	 * The last failure of an upgrade that is still pending, or null.
	 *
	 * @since 1.4.0
	 *
	 * @return array{version: string, message: string, at: int}|null
	 */
	public static function last_error(): ?array {
		$raw = self::is_pending() ? get_option( self::ERROR_OPTION, null ) : null;
		if ( ! is_array( $raw ) || empty( $raw['at'] ) ) {
			return null;
		}
		return [
			'version' => (string) ( $raw['version'] ?? '' ),
			'message' => (string) ( $raw['message'] ?? '' ),
			'at'      => (int) $raw['at'],
		];
	}

	/**
	 * What to tell the owner about a failure, without jargon.
	 *
	 * @since 1.4.0
	 *
	 * @param string $message Stored technical message.
	 *
	 * @return string
	 */
	public static function explain( string $message ): string {
		if ( false !== stripos( $message, 'command denied' ) || false !== stripos( $message, 'access denied' ) ) {
			return __( 'Your database user is not allowed to change tables. Ask your hosting provider to give it the ALTER, CREATE and INDEX permissions on this site’s database, then try again.', 'imagina-signatures' );
		}
		return __( 'Try again now. If it keeps failing, send the technical detail to your hosting provider: the database rejected the change.', 'imagina-signatures' );
	}

	/**
	 * Remembers a failure and announces the first one.
	 *
	 * @param \Throwable $e     Failure.
	 * @param bool       $first Whether no failure was stored yet.
	 *
	 * @return void
	 */
	private static function store_error( \Throwable $e, bool $first ): void {
		$message = substr( $e->getMessage(), 0, 1000 );
		update_option(
			self::ERROR_OPTION,
			[
				'version' => ( new SchemaMigrator() )->target_version(),
				'message' => $message,
				'at'      => time(),
			],
			false
		);
		// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
		error_log( '[imagina-signatures] upgrade to ' . self::code_version() . ' failed, retrying in ' . (string) ( self::RETRY_SECONDS / 60 ) . ' minutes: ' . $message );

		if ( $first ) {
			/** This action is documented in src/Hooks/Actions.php. */
			do_action( Actions::BACKGROUND_FAILED, 'upgrade', $message );
		}
	}

	/**
	 * @return string
	 */
	private static function code_version(): string {
		return defined( 'IMGSIG_VERSION' ) ? (string) IMGSIG_VERSION : '0.0.0';
	}
}
