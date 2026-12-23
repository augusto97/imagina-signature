<?php
/**
 * Data migration: 1.5.1 — template examples stored in signatures.
 *
 * @package ImaginaSignatures\Setup\Migrations
 */

declare(strict_types=1);

namespace ImaginaSignatures\Setup\Migrations;

use ImaginaSignatures\Services\TemplateLink;

defined( 'ABSPATH' ) || exit;

/**
 * Removes template example values from the signatures that got them.
 *
 * Assigning a template used to copy its example profile values (job
 * title, phone, booking link, stock photo…) into every employee's
 * signature, where they shipped as if they were theirs. For each
 * signature that came from a template — linked or copied — the profile
 * values identical to that template's examples are dropped
 * ({@see TemplateLink::drop_examples()}); everything else is untouched.
 *
 * A changed row gets a new `updated_at`, so its stored HTML counts as
 * outdated until it is compiled again.
 *
 * Only reads and writes named columns that exist since 1.0.0, so it does
 * not matter which later columns the table already has.
 *
 * @since 1.3.2
 */
final class Migration_1_5_1 {

	/**
	 * Rows read per query.
	 */
	private const BATCH = 100;

	/**
	 * Apply the migration. Idempotent.
	 *
	 * @since 1.3.2
	 *
	 * @return void
	 */
	public function up(): void {
		global $wpdb;

		$signatures = $wpdb->prefix . 'imgsig_signatures';
		$examples   = [];
		$after_id   = 0;

		do {
			$rows = $wpdb->get_results(
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
				$wpdb->prepare( "SELECT id, template_id, json_content FROM {$signatures} WHERE template_id IS NOT NULL AND id > %d ORDER BY id ASC LIMIT %d", $after_id, self::BATCH ),
				ARRAY_A
			);
			$rows  = is_array( $rows ) ? $rows : [];
			$count = count( $rows );

			foreach ( $rows as $row ) {
				$after_id    = (int) $row['id'];
				$template_id = (int) $row['template_id'];
				if ( ! isset( $examples[ $template_id ] ) ) {
					$examples[ $template_id ] = $this->template_variables( $template_id );
				}
				if ( [] === $examples[ $template_id ] ) {
					continue;
				}

				$schema = json_decode( (string) $row['json_content'], true );
				if ( ! is_array( $schema ) || empty( $schema['variables'] ) || ! is_array( $schema['variables'] ) ) {
					continue;
				}
				$kept = TemplateLink::drop_examples( $schema['variables'], $examples[ $template_id ] );
				if ( count( $kept ) === count( $schema['variables'] ) ) {
					continue;
				}

				$schema['variables'] = $kept;
				// phpcs:ignore WordPress.DB.DirectDatabaseQuery
				$wpdb->update(
					$signatures,
					[
						'json_content' => TemplateLink::encode( $schema ),
						'updated_at'   => gmdate( 'Y-m-d H:i:s' ),
					],
					[ 'id' => $after_id ],
					[ '%s', '%s' ],
					[ '%d' ]
				);
			}
		} while ( self::BATCH === $count );
	}

	/**
	 * The variables a template defines ([] when it is gone or invalid).
	 *
	 * @param int $template_id Template.
	 *
	 * @return array<int|string, mixed>
	 */
	private function template_variables( int $template_id ): array {
		global $wpdb;

		$templates = $wpdb->prefix . 'imgsig_templates';
		$json      = $wpdb->get_var(
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
			$wpdb->prepare( "SELECT json_content FROM {$templates} WHERE id = %d", $template_id )
		);
		$schema = json_decode( (string) $json, true );
		return is_array( $schema ) && isset( $schema['variables'] ) && is_array( $schema['variables'] ) ? $schema['variables'] : [];
	}
}
