<?php
/**
 * Schema migration: 1.6.0 — history, conflict detection, trash, activity.
 *
 * @package ImaginaSignatures\Setup\Migrations
 */

declare(strict_types=1);

namespace ImaginaSignatures\Setup\Migrations;

defined( 'ABSPATH' ) || exit;

/**
 * Plugin 1.4.0:
 *
 *  - `imgsig_signatures`
 *      `revision`           bumped on every content write; a save that
 *                           names an older one is a conflict (409).
 *      `template_revision`  revision of the template the stored design was
 *                           built from. Older than the template's → the row
 *                           is refreshed when read or served.
 *      `inputs_hash`        fingerprint of everything the stored HTML was
 *                           rendered from ({@see \ImaginaSignatures\Services\RenderInputs}).
 *      `deleted_at`         in the trash since.
 *  - `imgsig_templates`: `revision`, `updated_at`, `deleted_at`.
 *  - `imgsig_revisions`: earlier versions of signatures and templates.
 *  - `imgsig_activity`: who did what (credentials, deployments, edits on
 *    someone's behalf…).
 *
 * dbDelta needs full definitions, so every earlier column and index is
 * repeated.
 *
 * @since 1.4.0
 */
final class Migration_1_6_0 {

	/**
	 * Apply the migration. Idempotent: dbDelta only adds what is missing.
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function up(): void {
		global $wpdb;

		if ( ! function_exists( 'dbDelta' ) ) {
			require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		}

		foreach ( self::tables_sql( $wpdb->prefix, $wpdb->get_charset_collate() ) as $sql ) {
			dbDelta( $sql );
		}

		self::mark_used_signatures_ready();
	}

	/**
	 * Until 1.4.0 a "draft" was deployed like any other. Now only "ready"
	 * ones are, so the signature each person uses today becomes ready:
	 * the one they marked, or — when nothing is marked nor ready — their
	 * most recently updated one.
	 *
	 * @return void
	 */
	private static function mark_used_signatures_ready(): void {
		global $wpdb;
		$table = $wpdb->prefix . 'imgsig_signatures';

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery -- plugin table.
		$wpdb->query(
			$wpdb->prepare(
				"UPDATE {$table} s
				 INNER JOIN {$wpdb->usermeta} m ON m.user_id = s.user_id AND m.meta_key = %s AND m.meta_value = s.id
				 SET s.status = 'ready'
				 WHERE s.status = 'draft'",
				'imgsig_primary_signature'
			)
		);
		$wpdb->query(
			"UPDATE {$table} s
			 INNER JOIN (
				SELECT MAX( latest.id ) AS id
				FROM {$table} latest
				INNER JOIN (
					SELECT user_id, MAX( updated_at ) AS updated_at
					FROM {$table}
					WHERE status <> 'archived'
					GROUP BY user_id
					HAVING SUM( status = 'ready' ) = 0
				) newest ON newest.user_id = latest.user_id AND newest.updated_at = latest.updated_at
				WHERE latest.status = 'draft'
				GROUP BY latest.user_id
			 ) used ON used.id = s.id
			 SET s.status = 'ready'"
		);
		// phpcs:enable
	}

	/**
	 * Columns that must exist afterwards — {@see \ImaginaSignatures\Setup\SchemaMigrator}
	 * checks them before recording the version.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, string[]> Table (without prefix) => columns.
	 */
	public static function expected_columns(): array {
		return [
			'imgsig_signatures' => [ 'html_text', 'html_hash', 'compiled_at', 'link_mode', 'revision', 'template_revision', 'inputs_hash', 'deleted_at' ],
			'imgsig_templates'  => [ 'visible_to_roles', 'revision', 'updated_at', 'deleted_at' ],
			'imgsig_revisions'  => [ 'id', 'object_type', 'object_id', 'author_id', 'name', 'json_content', 'revision', 'created_at' ],
			'imgsig_activity'   => [ 'id', 'actor_id', 'action', 'object_type', 'object_id', 'subject_id', 'context', 'created_at' ],
		];
	}

	/**
	 * Table definitions as of 1.6.0.
	 *
	 * @since 1.4.0
	 *
	 * @param string $prefix          Table prefix.
	 * @param string $charset_collate Charset / collation clause.
	 *
	 * @return string[]
	 */
	public static function tables_sql( string $prefix, string $charset_collate ): array {
		return [
			"CREATE TABLE {$prefix}imgsig_signatures (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			user_id BIGINT UNSIGNED NOT NULL,
			name VARCHAR(255) NOT NULL,
			json_content LONGTEXT NOT NULL,
			html_cache LONGTEXT NULL,
			html_text LONGTEXT NULL,
			html_hash CHAR(64) NULL,
			inputs_hash CHAR(64) NULL,
			compiled_at DATETIME NULL,
			preview_url TEXT NULL,
			template_id BIGINT UNSIGNED NULL,
			template_revision INT UNSIGNED NOT NULL DEFAULT 0,
			link_mode VARCHAR(20) NOT NULL DEFAULT 'detached',
			status VARCHAR(20) NOT NULL DEFAULT 'draft',
			schema_version VARCHAR(10) NOT NULL DEFAULT '1.0',
			revision INT UNSIGNED NOT NULL DEFAULT 1,
			created_at DATETIME NOT NULL,
			updated_at DATETIME NOT NULL,
			deleted_at DATETIME NULL,
			PRIMARY KEY  (id),
			KEY idx_user_updated (user_id, updated_at),
			KEY idx_status (status),
			KEY idx_template (template_id),
			KEY idx_template_user (template_id, user_id),
			KEY idx_template_link (template_id, link_mode),
			KEY idx_deleted (deleted_at)
		) {$charset_collate};",
			"CREATE TABLE {$prefix}imgsig_templates (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			slug VARCHAR(100) NOT NULL,
			name VARCHAR(255) NOT NULL,
			category VARCHAR(100) NOT NULL DEFAULT 'general',
			description TEXT NULL,
			preview_url TEXT NULL,
			json_content LONGTEXT NOT NULL,
			is_system TINYINT(1) NOT NULL DEFAULT 0,
			sort_order INT NOT NULL DEFAULT 0,
			schema_version VARCHAR(10) NOT NULL DEFAULT '1.0',
			visible_to_roles VARCHAR(500) NULL DEFAULT NULL,
			revision INT UNSIGNED NOT NULL DEFAULT 1,
			created_at DATETIME NOT NULL,
			updated_at DATETIME NULL,
			deleted_at DATETIME NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY uniq_slug (slug),
			KEY idx_category (category)
		) {$charset_collate};",
			"CREATE TABLE {$prefix}imgsig_revisions (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			object_type VARCHAR(12) NOT NULL,
			object_id BIGINT UNSIGNED NOT NULL,
			author_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(255) NOT NULL DEFAULT '',
			json_content LONGTEXT NOT NULL,
			revision INT UNSIGNED NOT NULL DEFAULT 1,
			created_at DATETIME NOT NULL,
			PRIMARY KEY  (id),
			KEY idx_object (object_type, object_id, id)
		) {$charset_collate};",
			"CREATE TABLE {$prefix}imgsig_activity (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			actor_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			action VARCHAR(60) NOT NULL,
			object_type VARCHAR(20) NOT NULL DEFAULT '',
			object_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			subject_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			context LONGTEXT NULL,
			created_at DATETIME NOT NULL,
			PRIMARY KEY  (id),
			KEY idx_created (created_at),
			KEY idx_action (action, id),
			KEY idx_subject (subject_id, id)
		) {$charset_collate};",
		];
	}
}
