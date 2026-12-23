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
	 * Adds an entry, or updates the last one when the same person did the
	 * same thing to the same object a moment ago — an autosave every
	 * second and a half, a push sent in batches of twenty.
	 *
	 * @since 1.4.0
	 *
	 * @param string               $action  Action.
	 * @param array<string, mixed> $args    As in {@see record()}.
	 * @param int                  $window  How long ago counts as "the same" (seconds).
	 * @param callable|null        $merge   `function ( array $stored, array $new ): array` returning the merged
	 *                                      context; null keeps the stored entry as it is.
	 *
	 * @return void
	 */
	public static function record_merged( string $action, array $args, int $window, ?callable $merge = null ): void {
		global $wpdb;

		$args['actor_id'] = (int) ( $args['actor_id'] ?? get_current_user_id() );

		$suppress = $wpdb->suppress_errors( true );
		// phpcs:disable WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- plugin table.
		$row = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT id, subject_id, context FROM {$wpdb->prefix}imgsig_activity
				WHERE actor_id = %d AND action = %s AND object_id = %d AND created_at >= %s
				ORDER BY id DESC LIMIT 1",
				$args['actor_id'],
				substr( $action, 0, 60 ),
				(int) ( $args['object_id'] ?? 0 ),
				gmdate( 'Y-m-d H:i:s', time() - $window )
			),
			ARRAY_A
		);
		if ( ! is_array( $row ) ) {
			$wpdb->suppress_errors( $suppress );
			self::record( $action, $args );
			return;
		}

		if ( null !== $merge ) {
			$stored  = json_decode( (string) $row['context'], true );
			$context = wp_json_encode( $merge( is_array( $stored ) ? $stored : [], (array) ( $args['context'] ?? [] ) ) );
			$wpdb->update(
				$wpdb->prefix . 'imgsig_activity',
				[
					'context'    => is_string( $context ) && strlen( $context ) <= self::MAX_CONTEXT ? $context : $row['context'],
					// About several people now: about nobody in particular.
					'subject_id' => (int) ( $args['subject_id'] ?? 0 ) === (int) $row['subject_id'] ? (int) $row['subject_id'] : 0,
				],
				[ 'id' => (int) $row['id'] ],
				[ '%s', '%d' ],
				[ '%d' ]
			);
		}
		// phpcs:enable
		$wpdb->suppress_errors( $suppress );
	}

	/**
	 * Removes an erased person from the log. What they did stays, without
	 * saying who; entries about them keep neither their id nor details.
	 *
	 * @since 1.4.0
	 *
	 * @param int $user_id Erased user.
	 *
	 * @return int Entries changed.
	 */
	public static function anonymize_user( int $user_id ): int {
		global $wpdb;

		if ( $user_id <= 0 ) {
			return 0;
		}
		$table   = $wpdb->prefix . 'imgsig_activity';
		$changed = 0;
		// phpcs:disable WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- plugin table.
		$changed += (int) $wpdb->query(
			$wpdb->prepare( "UPDATE {$table} SET subject_id = 0, context = %s WHERE subject_id = %d", '{"subject_erased":true}', $user_id )
		);
		// The context is always a JSON object: add the mark in place.
		$changed += (int) $wpdb->query(
			$wpdb->prepare(
				"UPDATE {$table} SET actor_id = 0, context = IF( context LIKE %s, CONCAT( %s, SUBSTRING( context, 2 ) ), %s ) WHERE actor_id = %d",
				'{"%',
				'{"actor_erased":true,',
				'{"actor_erased":true}',
				$user_id
			)
		);
		// phpcs:enable
		return $changed;
	}

	/**
	 * Entries, newest first.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $args `action` (prefix, or a list of them), `actor_id`, `subject_id`, `person_id` (either of the two),
	 *                                   `page`, `per_page` (≤ 100).
	 *
	 * @return array{items: array<int, array<string, mixed>>, total: int}
	 */
	public static function query( array $args = [] ): array {
		global $wpdb;

		$table    = $wpdb->prefix . 'imgsig_activity';
		$where    = [ '1 = %d' ];
		$values   = [ 1 ];
		$prefixes = array_values( array_filter( (array) ( $args['action'] ?? [] ), 'strlen' ) );
		if ( ! empty( $prefixes ) ) {
			$where[] = '(' . implode( ' OR ', array_fill( 0, count( $prefixes ), 'action LIKE %s' ) ) . ')';
			foreach ( $prefixes as $prefix ) {
				$values[] = $wpdb->esc_like( (string) $prefix ) . '%';
			}
		}
		foreach ( [ 'actor_id', 'subject_id' ] as $column ) {
			if ( ! empty( $args[ $column ] ) ) {
				$where[]  = $column . ' = %d';
				$values[] = (int) $args[ $column ];
			}
		}
		if ( ! empty( $args['person_id'] ) ) {
			$where[]  = '(actor_id = %d OR subject_id = %d)';
			$values[] = (int) $args['person_id'];
			$values[] = (int) $args['person_id'];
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
