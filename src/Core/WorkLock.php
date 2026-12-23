<?php
/**
 * Database-backed mutex for background work.
 *
 * @package ImaginaSignatures\Core
 */

declare(strict_types=1);

namespace ImaginaSignatures\Core;

defined( 'ABSPATH' ) || exit;

/**
 * Keeps two PHP processes (WP-Cron and an open admin page, or two tabs)
 * from running the same batch at once.
 *
 * A lock is one row of the options table written with `INSERT IGNORE`:
 * the unique `option_name` decides who wins. `add_option()` is not enough
 * — it writes with `ON DUPLICATE KEY UPDATE`, so two requests a second
 * apart both succeed. The row holds `{expires}:{token}`; an expired lock
 * (its process was killed) is taken over with a compare-and-swap, and
 * only the holder of the token can release it. Reads and writes go
 * straight to the database, never through the options cache.
 *
 * @since 1.4.0
 */
final class WorkLock {

	/**
	 * Prefix of the option rows.
	 */
	public const PREFIX = 'imgsig_lock_';

	/**
	 * Takes a lock.
	 *
	 * @since 1.4.0
	 *
	 * @param string $name Lock name (`[a-z0-9_]`).
	 * @param int    $ttl  Seconds after which the lock counts as abandoned.
	 *
	 * @return string Token for {@see release()}, '' when someone else holds it.
	 */
	public static function acquire( string $name, int $ttl ): string {
		global $wpdb;

		$option = self::PREFIX . $name;
		$token  = bin2hex( random_bytes( 8 ) );
		$value  = ( time() + max( 1, $ttl ) ) . ':' . $token;

		// phpcs:disable WordPress.DB.DirectDatabaseQuery -- a mutex must bypass every cache.
		$inserted = $wpdb->query(
			$wpdb->prepare(
				"INSERT IGNORE INTO {$wpdb->options} (option_name, option_value, autoload) VALUES (%s, %s, 'no')",
				$option,
				$value
			)
		);
		if ( 1 === $inserted ) {
			return $token;
		}

		$current = (string) $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", $option ) );
		if ( (int) $current > time() ) {
			return '';
		}

		$taken = $wpdb->query(
			$wpdb->prepare(
				"UPDATE {$wpdb->options} SET option_value = %s WHERE option_name = %s AND option_value = %s",
				$value,
				$option,
				$current
			)
		);
		// phpcs:enable WordPress.DB.DirectDatabaseQuery

		return 1 === $taken ? $token : '';
	}

	/**
	 * Releases a lock taken with {@see acquire()}. A no-op when it expired
	 * and someone else took it.
	 *
	 * @since 1.4.0
	 *
	 * @param string $name  Lock name.
	 * @param string $token Token returned by {@see acquire()}.
	 *
	 * @return void
	 */
	public static function release( string $name, string $token ): void {
		global $wpdb;

		if ( '' === $token ) {
			return;
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->query(
			$wpdb->prepare(
				"DELETE FROM {$wpdb->options} WHERE option_name = %s AND option_value LIKE %s",
				self::PREFIX . $name,
				'%:' . $wpdb->esc_like( $token )
			)
		);
	}

	/**
	 * Whether someone holds a lock right now.
	 *
	 * @since 1.4.0
	 *
	 * @param string $name Lock name.
	 *
	 * @return bool
	 */
	public static function is_held( string $name ): bool {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery
		return (int) $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", self::PREFIX . $name ) ) > time();
	}

	/**
	 * Runs `$work` under a lock, releasing it even when the work throws.
	 *
	 * @since 1.4.0
	 *
	 * @param string   $name Lock name.
	 * @param int      $ttl  Seconds after which the lock counts as abandoned.
	 * @param callable $work Work to do.
	 *
	 * @return bool False when someone else holds the lock (nothing ran).
	 */
	public static function run( string $name, int $ttl, callable $work ): bool {
		$token = self::acquire( $name, $ttl );
		if ( '' === $token ) {
			return false;
		}
		try {
			$work();
		} finally {
			self::release( $name, $token );
		}
		return true;
	}
}
