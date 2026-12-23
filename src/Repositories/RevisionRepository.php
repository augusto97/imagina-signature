<?php
/**
 * Earlier versions of signatures and templates.
 *
 * @package ImaginaSignatures\Repositories
 */

declare(strict_types=1);

namespace ImaginaSignatures\Repositories;

defined( 'ABSPATH' ) || exit;

/**
 * Stores the version a save is about to replace, so it can be restored.
 *
 * The editor autosaves every couple of seconds; keeping each of those
 * would push anything worth restoring out of the list. So consecutive
 * saves by the same person within {@see self::COALESCE_SECONDS} share one
 * version — the one from before they started.
 *
 * Not `final` so PHPUnit can double it.
 *
 * @since 1.4.0
 */
class RevisionRepository extends BaseRepository {

	public const TYPE_SIGNATURE = 'signature';
	public const TYPE_TEMPLATE  = 'template';

	/**
	 * Versions kept per object.
	 */
	public const KEEP = 20;

	/**
	 * Saves by one author closer together than this share a version.
	 */
	public const COALESCE_SECONDS = 600;

	/**
	 * @inheritDoc
	 */
	protected function table(): string {
		return $this->wpdb->prefix . 'imgsig_revisions';
	}

	/**
	 * Records the version that is about to be replaced.
	 *
	 * @since 1.4.0
	 *
	 * @param string               $type      {@see TYPE_SIGNATURE} or {@see TYPE_TEMPLATE}.
	 * @param int                  $object_id Row id.
	 * @param array<string, mixed> $version   `name`, `json_content` (string), `revision`.
	 * @param int                  $author_id Who is replacing it.
	 * @param bool                 $force     Record even within the coalescing window (restore, template push…).
	 *
	 * @return bool Whether a version was stored.
	 */
	public function record( string $type, int $object_id, array $version, int $author_id, bool $force = false ): bool {
		$json = (string) ( $version['json_content'] ?? '' );
		if ( '' === $json || $object_id <= 0 ) {
			return false;
		}

		$latest = $this->latest( $type, $object_id );
		if ( null !== $latest ) {
			if ( hash_equals( md5( (string) $latest['json_content'] ), md5( $json ) ) ) {
				return false;
			}
			$age = time() - (int) strtotime( $latest['created_at'] . ' UTC' );
			if ( ! $force && (int) $latest['author_id'] === $author_id && $age >= 0 && $age < self::COALESCE_SECONDS ) {
				return false;
			}
		}

		$inserted = $this->wpdb->insert(
			$this->table(),
			[
				'object_type'  => $type,
				'object_id'    => $object_id,
				'author_id'    => $author_id,
				'name'         => (string) ( $version['name'] ?? '' ),
				'json_content' => $json,
				'revision'     => (int) ( $version['revision'] ?? 1 ),
				'created_at'   => $this->now(),
			],
			[ '%s', '%d', '%d', '%s', '%s', '%d', '%s' ]
		);
		if ( ! $inserted ) {
			return false;
		}
		$this->prune( $type, $object_id );
		return true;
	}

	/**
	 * Versions of an object, newest first, without their content.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type      Object type.
	 * @param int    $object_id Row id.
	 *
	 * @return array<int, array{id: int, author_id: int, name: string, revision: int, created_at: string, bytes: int}>
	 */
	public function list( string $type, int $object_id ): array {
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$rows = $this->wpdb->get_results( $this->wpdb->prepare( "SELECT id, author_id, name, revision, created_at, LENGTH(json_content) AS bytes FROM {$this->table()} WHERE object_type = %s AND object_id = %d ORDER BY id DESC LIMIT %d", $type, $object_id, self::KEEP ), ARRAY_A );
		return array_map(
			static function ( array $row ): array {
				return [
					'id'         => (int) $row['id'],
					'author_id'  => (int) $row['author_id'],
					'name'       => (string) $row['name'],
					'revision'   => (int) $row['revision'],
					'created_at' => (string) $row['created_at'],
					'bytes'      => (int) $row['bytes'],
				];
			},
			is_array( $rows ) ? $rows : []
		);
	}

	/**
	 * One version with its content, only when it belongs to the object.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type        Object type.
	 * @param int    $object_id   Row id.
	 * @param int    $revision_id Version id.
	 *
	 * @return array<string, mixed>|null
	 */
	public function find( string $type, int $object_id, int $revision_id ): ?array {
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$row = $this->wpdb->get_row( $this->wpdb->prepare( "SELECT * FROM {$this->table()} WHERE id = %d AND object_type = %s AND object_id = %d", $revision_id, $type, $object_id ), ARRAY_A );
		return is_array( $row ) ? $row : null;
	}

	/**
	 * The content an object had at a given `revision`, when still kept.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type      Object type.
	 * @param int    $object_id Row id.
	 * @param int    $revision  Revision number.
	 *
	 * @return array<string, mixed>|null
	 */
	public function find_by_number( string $type, int $object_id, int $revision ): ?array {
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$row = $this->wpdb->get_row( $this->wpdb->prepare( "SELECT * FROM {$this->table()} WHERE object_type = %s AND object_id = %d AND revision = %d ORDER BY id DESC LIMIT 1", $type, $object_id, $revision ), ARRAY_A );
		return is_array( $row ) ? $row : null;
	}

	/**
	 * Removes the versions of every signature of a user (before the
	 * signatures themselves go).
	 *
	 * @since 1.4.0
	 *
	 * @param int $user_id Owner.
	 *
	 * @return void
	 */
	public function delete_for_owner( int $user_id ): void {
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$this->wpdb->query( $this->wpdb->prepare( "DELETE FROM {$this->table()} WHERE object_type = %s AND object_id IN ( SELECT id FROM {$this->wpdb->prefix}imgsig_signatures WHERE user_id = %d )", self::TYPE_SIGNATURE, $user_id ) );
	}

	/**
	 * Removes every version of an object (it was deleted for good).
	 *
	 * @since 1.4.0
	 *
	 * @param string $type      Object type.
	 * @param int    $object_id Row id.
	 *
	 * @return void
	 */
	public function delete_for( string $type, int $object_id ): void {
		$this->wpdb->delete(
			$this->table(),
			[
				'object_type' => $type,
				'object_id'   => $object_id,
			],
			[ '%s', '%d' ]
		);
	}

	/**
	 * Newest version of an object.
	 *
	 * @param string $type      Object type.
	 * @param int    $object_id Row id.
	 *
	 * @return array<string, mixed>|null
	 */
	private function latest( string $type, int $object_id ): ?array {
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$row = $this->wpdb->get_row( $this->wpdb->prepare( "SELECT author_id, json_content, created_at FROM {$this->table()} WHERE object_type = %s AND object_id = %d ORDER BY id DESC LIMIT 1", $type, $object_id ), ARRAY_A );
		return is_array( $row ) ? $row : null;
	}

	/**
	 * Keeps the newest {@see self::KEEP} versions.
	 *
	 * @param string $type      Object type.
	 * @param int    $object_id Row id.
	 *
	 * @return void
	 */
	private function prune( string $type, int $object_id ): void {
		// Two steps: MySQL can't delete from a table it selects from with LIMIT.
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$oldest = $this->wpdb->get_var( $this->wpdb->prepare( "SELECT id FROM {$this->table()} WHERE object_type = %s AND object_id = %d ORDER BY id DESC LIMIT 1 OFFSET %d", $type, $object_id, self::KEEP - 1 ) );
		if ( null === $oldest ) {
			return;
		}
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$this->wpdb->query( $this->wpdb->prepare( "DELETE FROM {$this->table()} WHERE object_type = %s AND object_id = %d AND id < %d", $type, $object_id, (int) $oldest ) );
	}
}
