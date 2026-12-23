<?php
/**
 * Database schema migrator.
 *
 * @package ImaginaSignatures\Setup
 */

declare(strict_types=1);

namespace ImaginaSignatures\Setup;

use ImaginaSignatures\Setup\Migrations\Migration_1_0_0;
use ImaginaSignatures\Setup\Migrations\Migration_1_1_0;
use ImaginaSignatures\Setup\Migrations\Migration_1_2_0;
use ImaginaSignatures\Setup\Migrations\Migration_1_3_0;
use ImaginaSignatures\Setup\Migrations\Migration_1_5_0;
use ImaginaSignatures\Setup\Migrations\Migration_1_5_1;
use ImaginaSignatures\Setup\Migrations\Migration_1_6_0;

defined( 'ABSPATH' ) || exit;

/**
 * Runs DB migrations sequentially based on the stored schema version.
 *
 * The migrator is safe to call multiple times — each migration only runs
 * when the stored `imgsig_schema_version` is below its target version.
 * After a migration succeeds, the option is bumped so the next call skips
 * already-applied steps. (CLAUDE.md §7.2.)
 *
 * Adding a new migration:
 *  1. Drop a class in `src/Setup/Migrations/Migration_X_Y_Z.php` with a
 *     public `up(): void` method.
 *  2. Append `'X.Y.Z' => Migration_X_Y_Z::class` to
 *     {@see SchemaMigrator::SCHEMA_VERSIONS} (order matters — keep them
 *     in ascending semver order).
 *
 * @since 1.0.0
 */
final class SchemaMigrator {

	/**
	 * Ordered map of schema version → migration class.
	 *
	 * Keys are compared with `version_compare`, so they must be valid
	 * semver strings. The lowest version comes first.
	 *
	 * @var array<string, class-string>
	 */
	private const SCHEMA_VERSIONS = [
		'1.0.0' => Migration_1_0_0::class,
		'1.1.0' => Migration_1_1_0::class,
		'1.2.0' => Migration_1_2_0::class,
		'1.3.0' => Migration_1_3_0::class,
		'1.5.0' => Migration_1_5_0::class,
		'1.5.1' => Migration_1_5_1::class,
		'1.6.0' => Migration_1_6_0::class,
	];

	/**
	 * The option key that stores the currently-applied schema version.
	 */
	private const VERSION_OPTION = 'imgsig_schema_version';

	/**
	 * Runs every pending migration in order.
	 *
	 * Each migration is wrapped in a try/catch so a failing migration
	 * doesn't leave the version pointer ahead of the actually-applied
	 * schema state.
	 *
	 * @since 1.0.0
	 *
	 * @return void
	 */
	public function migrate(): void {
		$current = (string) get_option( self::VERSION_OPTION, '0.0.0' );

		foreach ( self::SCHEMA_VERSIONS as $version => $migration_class ) {
			if ( ! version_compare( $current, $version, '<' ) ) {
				continue;
			}

			/** @var object{up: callable} $migration */
			$migration = new $migration_class();
			$errors    = self::logged_db_errors();
			$migration->up();
			$this->assert_applied( $migration, $version, array_slice( self::logged_db_errors(), count( $errors ) ) );

			update_option( self::VERSION_OPTION, $version );
			$current = $version;
		}
	}

	/**
	 * Checks that the migration really changed the database. dbDelta
	 * swallows errors (a user without ALTER, a full disk, a lock timeout),
	 * and recording the version anyway would skip the migration for good
	 * while every save fails on the missing column.
	 *
	 * Migrations opt in with `expected_columns()`.
	 *
	 * @since 1.4.0
	 *
	 * @param object   $migration Applied migration.
	 * @param string   $version   Its version.
	 * @param string[] $errors    What the database said while it ran.
	 *
	 * @return void
	 *
	 * @throws \RuntimeException When a table or column is missing.
	 */
	private function assert_applied( $migration, string $version, array $errors ): void {
		if ( ! method_exists( $migration, 'expected_columns' ) ) {
			return;
		}
		global $wpdb;

		$missing = [];
		foreach ( $migration::expected_columns() as $table => $columns ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- fixed plugin table name.
			$existing = (array) $wpdb->get_col( "SHOW COLUMNS FROM {$wpdb->prefix}{$table}" );
			foreach ( array_diff( $columns, $existing ) as $column ) {
				$missing[] = $table . '.' . $column;
			}
		}
		if ( ! empty( $missing ) ) {
			throw new \RuntimeException(
				sprintf( 'Schema %1$s was not applied, missing: %2$s. Database said: %3$s', $version, implode( ', ', $missing ), empty( $errors ) ? 'nothing' : implode( ' | ', array_slice( array_unique( $errors ), 0, 3 ) ) )
			);
		}
	}

	/**
	 * Every database error of this request, oldest first. `$wpdb->last_error`
	 * is reset by the next query, so it is empty by the time we look.
	 *
	 * @since 1.4.0
	 *
	 * @return string[]
	 */
	private static function logged_db_errors(): array {
		global $EZSQL_ERROR; // phpcs:ignore WordPress.NamingConventions.ValidVariableName -- WordPress core's name.
		// phpcs:ignore WordPress.NamingConventions.ValidVariableName
		return array_map( 'strval', array_column( is_array( $EZSQL_ERROR ) ? $EZSQL_ERROR : [], 'error_str' ) );
	}

	/**
	 * Returns the currently-applied schema version, or `0.0.0` when none.
	 *
	 * @since 1.0.0
	 *
	 * @return string
	 */
	public function current_version(): string {
		return (string) get_option( self::VERSION_OPTION, '0.0.0' );
	}

	/**
	 * Returns the highest schema version this migrator knows about.
	 *
	 * Useful for diagnostics and tests.
	 *
	 * @since 1.0.0
	 *
	 * @return string
	 */
	public function target_version(): string {
		$keys = array_keys( self::SCHEMA_VERSIONS );
		return end( $keys ) ?: '0.0.0';
	}
}
