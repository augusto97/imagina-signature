<?php
/**
 * Who did what, for the site owner.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

defined( 'ABSPATH' ) || exit;

/**
 * Append-only log of the actions an owner may need to trace: edits on
 * someone's behalf, template changes and assignments, deployment
 * credentials, address approvals, deletions, failed background work.
 *
 * Never store signature content, credentials or tokens: `context` holds
 * short facts (names, counts, field lists).
 *
 * @since 1.4.0
 */
final class ActivityLog {

	/**
	 * Days an entry is kept.
	 */
	public const RETENTION_DAYS = 180;

	/**
	 * Longest `context` stored, in bytes.
	 */
	private const MAX_CONTEXT = 4000;

	/**
	 * Adds an entry. Failing to log never breaks the action itself.
	 *
	 * @since 1.4.0
	 *
	 * @param string               $action `{object}.{event}`, e.g. `signature.edited_on_behalf`.
	 * @param array<string, mixed> $args   `object_type`, `object_id`, `subject_id` (user affected),
	 *                                     `actor_id` (default: current user, 0 = system), `context` (scalars / short lists).
	 *
	 * @return void
	 */
	public static function record( string $action, array $args = [] ): void {
		global $wpdb;

		$context = isset( $args['context'] ) && is_array( $args['context'] ) ? wp_json_encode( $args['context'] ) : null;
		if ( is_string( $context ) && strlen( $context ) > self::MAX_CONTEXT ) {
			$context = wp_json_encode( [ 'truncated' => true ] );
		}

		$suppress = $wpdb->suppress_errors( true );
		$wpdb->insert(
			$wpdb->prefix . 'imgsig_activity',
			[
				'actor_id'    => (int) ( $args['actor_id'] ?? get_current_user_id() ),
				'action'      => substr( $action, 0, 60 ),
				'object_type' => substr( (string) ( $args['object_type'] ?? '' ), 0, 20 ),
				'object_id'   => (int) ( $args['object_id'] ?? 0 ),
				'subject_id'  => (int) ( $args['subject_id'] ?? 0 ),
				'context'     => is_string( $context ) ? $context : null,
				'created_at'  => gmdate( 'Y-m-d H:i:s' ),
			],
			[ '%d', '%s', '%s', '%d', '%d', '%s', '%s' ]
		);
		$wpdb->suppress_errors( $suppress );
	}

	/**
	 * Entries, newest first.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $args `action` (prefix), `actor_id`, `subject_id`, `page`, `per_page` (≤ 100).
	 *
	 * @return array{items: array<int, array<string, mixed>>, total: int}
	 */
	public static function query( array $args = [] ): array {
		global $wpdb;

		$table  = $wpdb->prefix . 'imgsig_activity';
		$where  = [ '1 = %d' ];
		$values = [ 1 ];
		if ( ! empty( $args['action'] ) ) {
			$where[]  = 'action LIKE %s';
			$values[] = $wpdb->esc_like( (string) $args['action'] ) . '%';
		}
		foreach ( [ 'actor_id', 'subject_id' ] as $column ) {
			if ( ! empty( $args[ $column ] ) ) {
				$where[]  = $column . ' = %d';
				$values[] = (int) $args[ $column ];
			}
		}
		$sql_where = implode( ' AND ', $where );
		$per_page  = max( 1, min( 100, (int) ( $args['per_page'] ?? 50 ) ) );
		$offset    = ( max( 1, (int) ( $args['page'] ?? 1 ) ) - 1 ) * $per_page;

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQLPlaceholders -- clauses built from fixed strings above.
		$total = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$table} WHERE {$sql_where}", ...$values ) );
		$rows  = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE {$sql_where} ORDER BY id DESC LIMIT %d OFFSET %d", ...array_merge( $values, [ $per_page, $offset ] ) ), ARRAY_A );
		// phpcs:enable

		$items = [];
		foreach ( is_array( $rows ) ? $rows : [] as $row ) {
			$context = null !== $row['context'] ? json_decode( (string) $row['context'], true ) : null;
			$items[] = [
				'id'          => (int) $row['id'],
				'actor_id'    => (int) $row['actor_id'],
				'action'      => (string) $row['action'],
				'object_type' => (string) $row['object_type'],
				'object_id'   => (int) $row['object_id'],
				'subject_id'  => (int) $row['subject_id'],
				'context'     => is_array( $context ) ? $context : [],
				'created_at'  => (string) $row['created_at'],
			];
		}
		return [
			'items' => $items,
			'total' => $total,
		];
	}

	/**
	 * Deletes entries past {@see self::RETENTION_DAYS} (daily maintenance).
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public static function purge_expired(): void {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->prefix}imgsig_activity WHERE created_at < %s", gmdate( 'Y-m-d H:i:s', time() - self::RETENTION_DAYS * DAY_IN_SECONDS ) ) );
	}
}
