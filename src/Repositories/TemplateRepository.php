<?php
/**
 * Template repository.
 *
 * @package ImaginaSignatures\Repositories
 */

declare(strict_types=1);

namespace ImaginaSignatures\Repositories;

use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Setup\DefaultTemplatesSeeder;

defined( 'ABSPATH' ) || exit;

/**
 * Data access for `imgsig_templates`.
 *
 * Templates are global (no user scoping). System rows
 * (`is_system = 1`) are seeded by the plugin and protected from
 * deletion by the service layer rather than by the repository.
 *
 * Templates in the trash (`deleted_at` set, 1.4.0) are left out of
 * {@see find()} and the listings unless asked for. Signatures linked to
 * one still follow its rules, so those callers pass `$with_trashed`.
 *
 * Not declared `final` so PHPUnit 9 can produce mock doubles.
 *
 * @since 1.0.0
 */
class TemplateRepository extends BaseRepository {

	/**
	 * Whitelist of orderable columns.
	 *
	 * @var string[]
	 */
	public const ALLOWED_ORDER_BY = [ 'sort_order', 'created_at', 'name' ];

	/**
	 * Marks the slug of a template in the trash.
	 */
	private const TRASHED_SLUG = '__trashed-';

	/**
	 * Longest slug the column holds.
	 */
	private const SLUG_LENGTH = 100;

	/**
	 * @inheritDoc
	 */
	protected function table(): string {
		return $this->wpdb->prefix . 'imgsig_templates';
	}

	/**
	 * Fetches by primary key.
	 *
	 * @since 1.0.0
	 *
	 * @param int  $id           Primary key.
	 * @param bool $with_trashed Also when it is in the trash (1.4.0).
	 *
	 * @return Template|null
	 */
	public function find( int $id, bool $with_trashed = false ): ?Template {
		$live = $with_trashed ? '' : ' AND deleted_at IS NULL';
		$row  = $this->wpdb->get_row(
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
			$this->wpdb->prepare( "SELECT * FROM {$this->table()} WHERE id = %d{$live}", $id ),
			ARRAY_A
		);
		return is_array( $row ) ? Template::from_row( $row ) : null;
	}

	/**
	 * Display names of several templates in one query (system templates
	 * translated, like the gallery shows them).
	 *
	 * @since 1.3.0
	 *
	 * @param int[] $ids Template ids.
	 *
	 * @return array<int, string> Id => name (missing ids are absent).
	 */
	public function names_by_ids( array $ids ): array {
		$ids = array_values( array_unique( array_filter( array_map( 'intval', $ids ) ) ) );
		if ( empty( $ids ) ) {
			return [];
		}

		$placeholders = implode( ',', array_fill( 0, count( $ids ), '%d' ) );
		$rows         = $this->wpdb->get_results(
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- placeholders built above.
			$this->wpdb->prepare( "SELECT id, slug, name, is_system FROM {$this->table()} WHERE id IN ({$placeholders})", ...$ids ),
			ARRAY_A
		);

		$out = [];
		foreach ( is_array( $rows ) ? $rows : [] as $row ) {
			$localized               = DefaultTemplatesSeeder::localize(
				[
					'slug'      => (string) $row['slug'],
					'name'      => (string) $row['name'],
					'is_system' => ! empty( $row['is_system'] ),
				]
			);
			$out[ (int) $row['id'] ] = (string) $localized['name'];
		}
		return $out;
	}

	/**
	 * Fetches by slug — any row, also one in the trash: the column is
	 * unique, so this is the check before using a slug. ({@see trash()}
	 * renames a trashed template's slug, which frees the original.)
	 *
	 * @since 1.0.0
	 *
	 * @param string $slug Slug.
	 *
	 * @return Template|null
	 */
	public function find_by_slug( string $slug ): ?Template {
		$row = $this->wpdb->get_row(
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
			$this->wpdb->prepare( "SELECT * FROM {$this->table()} WHERE slug = %s", $slug ),
			ARRAY_A
		);
		return is_array( $row ) ? Template::from_row( $row ) : null;
	}

	/**
	 * Lists templates.
	 *
	 * Supported `$args`:
	 *  - `category` string|null  Filter by category.
	 *  - `page`     int          1-indexed.
	 *  - `per_page` int          Items per page (default 50, max 100).
	 *  - `order_by` string       From {@see ALLOWED_ORDER_BY}.
	 *  - `order`    string       `asc` | `desc` (default `asc`).
	 *  - `trash`    bool         Only templates in the trash (1.4.0); they are
	 *                            left out otherwise.
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $args Filter / pagination args.
	 *
	 * @return Template[]
	 */
	public function list( array $args = [] ): array {
		[ $where_sql, $where_values ] = $this->build_where( $args );

		$order_by = in_array( (string) ( $args['order_by'] ?? '' ), self::ALLOWED_ORDER_BY, true )
			? (string) $args['order_by']
			: 'sort_order';

		$order    = 'desc' === strtolower( (string) ( $args['order'] ?? 'asc' ) ) ? 'DESC' : 'ASC';
		$per_page = max( 1, min( 100, (int) ( $args['per_page'] ?? 50 ) ) );
		$page     = max( 1, (int) ( $args['page'] ?? 1 ) );
		$offset   = ( $page - 1 ) * $per_page;

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$sql = $this->wpdb->prepare(
			"SELECT * FROM {$this->table()} {$where_sql} ORDER BY {$order_by} {$order} LIMIT %d OFFSET %d",
			...array_merge( $where_values, [ $per_page, $offset ] )
		);

		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, WordPress.DB.DirectDatabaseQuery
		$rows = $this->wpdb->get_results( $sql, ARRAY_A );

		if ( ! is_array( $rows ) ) {
			return [];
		}

		$out = [];
		foreach ( $rows as $row ) {
			$out[] = Template::from_row( $row );
		}
		return $out;
	}

	/**
	 * Counts templates matching the filters in {@see list()}.
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $args Filter args.
	 *
	 * @return int
	 */
	public function count( array $args = [] ): int {
		[ $where_sql, $where_values ] = $this->build_where( $args );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$count = $this->wpdb->get_var(
			$this->wpdb->prepare(
				"SELECT COUNT(*) FROM {$this->table()} {$where_sql} AND 1 = %d",
				...array_merge( $where_values, [ 1 ] )
			)
		);

		return (int) $count;
	}

	/**
	 * Inserts a new template.
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $data Field values.
	 *
	 * @return Template
	 */
	public function insert( array $data ): Template {
		$row = [
			'slug'             => (string) ( $data['slug'] ?? '' ),
			'name'             => (string) ( $data['name'] ?? '' ),
			'category'         => (string) ( $data['category'] ?? 'general' ),
			'description'      => $data['description'] ?? null,
			'preview_url'      => $data['preview_url'] ?? null,
			'json_content'     => (string) ( $data['json_content'] ?? '' ),
			'is_system'        => ! empty( $data['is_system'] ) ? 1 : 0,
			'sort_order'       => (int) ( $data['sort_order'] ?? 0 ),
			'schema_version'   => (string) ( $data['schema_version'] ?? '1.0' ),
			'visible_to_roles' => self::roles_to_storage( $data['visible_to_roles'] ?? [] ),
			'created_at'       => $this->now(),
		];

		$this->wpdb->insert(
			$this->table(),
			$row,
			[ '%s', '%s', '%s', '%s', '%s', '%s', '%d', '%d', '%s', '%s', '%s' ]
		);

		$row['id'] = (int) $this->wpdb->insert_id;
		return Template::from_row( $row );
	}

	/**
	 * Updates an existing template.
	 *
	 * @since 1.0.0
	 *
	 * A new design bumps `revision` (metadata doesn't: linked signatures
	 * built from an older revision are refreshed).
	 *
	 * @param int                  $id                Primary key.
	 * @param array<string, mixed> $data              Partial field map.
	 * @param int|null             $expected_revision Revision a new design is based on (1.4.0), or null to overwrite.
	 *
	 * @return Template|null The updated row, or null when no row matched (with `$expected_revision`: its design moved on).
	 *
	 * @throws \RuntimeException When the UPDATE fails at the database layer.
	 */
	public function update( int $id, array $data, ?int $expected_revision = null ): ?Template {
		$updatable = [
			'slug'             => '%s',
			'name'             => '%s',
			'category'         => '%s',
			'description'      => '%s',
			'preview_url'      => '%s',
			'json_content'     => '%s',
			'sort_order'       => '%d',
			'schema_version'   => '%s',
			'visible_to_roles' => '%s',
		];

		$update  = [];
		$formats = [];
		foreach ( $updatable as $column => $format ) {
			if ( ! array_key_exists( $column, $data ) ) {
				continue;
			}
			$value             = 'visible_to_roles' === $column
				? self::roles_to_storage( $data[ $column ] )
				: $data[ $column ];
			$update[ $column ] = $value;
			$formats[]         = $format;
		}

		if ( empty( $update ) ) {
			return $this->find( $id );
		}

		$update['updated_at'] = $this->now();
		$formats[]            = '%s';
		if ( array_key_exists( 'json_content', $update ) ) {
			$current = $this->find( $id );
			if ( null !== $current && $current->json_content !== $update['json_content'] ) {
				return $this->update_design( $id, $update, $formats, $expected_revision );
			}
		}

		if ( false === $this->wpdb->update( $this->table(), $update, [ 'id' => $id ], $formats, [ '%d' ] ) ) {
			throw new \RuntimeException( self::update_failed( $id, (string) $this->wpdb->last_error ) );
		}
		return $this->find( $id );
	}

	/**
	 * UPDATE of the design: bumps `revision`, optionally only while the row
	 * still has the one the caller loaded.
	 *
	 * @since 1.4.0
	 *
	 * @param int                  $id       Primary key.
	 * @param array<string, mixed> $update   Column => value.
	 * @param string[]             $formats  Matching placeholders.
	 * @param int|null             $expected Revision the row must still have.
	 *
	 * @return Template|null Null when the condition didn't match.
	 *
	 * @throws \RuntimeException When the UPDATE fails.
	 */
	private function update_design( int $id, array $update, array $formats, ?int $expected ): ?Template {
		$sets   = [ 'revision = revision + 1' ];
		$values = [];
		$i      = 0;
		foreach ( $update as $column => $value ) {
			$format = $formats[ $i++ ];
			if ( null === $value ) {
				$sets[] = "`{$column}` = NULL";
				continue;
			}
			$sets[]   = "`{$column}` = {$format}";
			$values[] = $value;
		}
		$where    = 'id = %d AND deleted_at IS NULL';
		$values[] = $id;
		if ( null !== $expected ) {
			$where   .= ' AND revision = %d';
			$values[] = $expected;
		}

		$sql = "UPDATE {$this->table()} SET " . implode( ', ', $sets ) . " WHERE {$where}";
		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, WordPress.DB.DirectDatabaseQuery -- columns come from the allow-list in update().
		$result = $this->wpdb->query( $this->wpdb->prepare( $sql, ...$values ) );
		if ( false === $result ) {
			throw new \RuntimeException( self::update_failed( $id, (string) $this->wpdb->last_error ) );
		}
		// `revision` always changes, so 0 affected rows means "no match".
		return 0 === $result ? null : $this->find( $id );
	}

	/**
	 * Log message for a failed UPDATE.
	 *
	 * @param int    $id    Primary key.
	 * @param string $error Database error.
	 *
	 * @return string
	 */
	private static function update_failed( int $id, string $error ): string {
		return sprintf( 'Database UPDATE failed for template %d: %s', $id, '' !== $error ? $error : 'unknown error' );
	}

	/**
	 * Moves a template to the trash. Its slug is renamed so a new template
	 * can use it meanwhile.
	 *
	 * @since 1.4.0
	 *
	 * @param Template $template Template to trash.
	 *
	 * @return Template|null The trashed row, or null when it was already gone.
	 */
	public function trash( Template $template ): ?Template {
		$suffix = self::TRASHED_SLUG . $template->id;
		$slug   = substr( $template->slug, 0, self::SLUG_LENGTH - strlen( $suffix ) ) . $suffix;
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$rows = $this->wpdb->query( $this->wpdb->prepare( "UPDATE {$this->table()} SET deleted_at = %s, slug = %s WHERE id = %d AND deleted_at IS NULL", $this->now(), $slug, $template->id ) );
		return is_int( $rows ) && $rows > 0 ? $this->find( $template->id, true ) : null;
	}

	/**
	 * Takes a template out of the trash, with its slug back — or a
	 * numbered one when another template uses it by now.
	 *
	 * @since 1.4.0
	 *
	 * @param Template $template Template in the trash.
	 *
	 * @return Template|null The live row, or null when it doesn't exist any more.
	 */
	public function untrash( Template $template ): ?Template {
		$suffix = self::TRASHED_SLUG . $template->id;
		$base   = substr( $template->slug, -strlen( $suffix ) ) === $suffix
			? substr( $template->slug, 0, -strlen( $suffix ) )
			: $template->slug;
		$base   = '' === $base ? 'template-' . $template->id : $base;
		$slug   = $base;
		for ( $n = 2; $n < 100; $n++ ) {
			$taken = $this->find_by_slug( $slug );
			if ( null === $taken || $taken->id === $template->id ) {
				break;
			}
			$slug = substr( $base, 0, self::SLUG_LENGTH - 3 ) . '-' . $n;
		}
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$this->wpdb->query( $this->wpdb->prepare( "UPDATE {$this->table()} SET deleted_at = NULL, slug = %s WHERE id = %d", $slug, $template->id ) );
		return $this->find( $template->id );
	}

	/**
	 * Templates trashed before `$cutoff`, oldest first.
	 *
	 * @since 1.4.0
	 *
	 * @param string $cutoff UTC time, `Y-m-d H:i:s`.
	 * @param int    $limit  Batch size.
	 *
	 * @return Template[]
	 */
	public function find_trashed_before( string $cutoff, int $limit ): array {
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$rows = $this->wpdb->get_results( $this->wpdb->prepare( "SELECT * FROM {$this->table()} WHERE deleted_at IS NOT NULL AND deleted_at < %s ORDER BY deleted_at ASC, id ASC LIMIT %d", $cutoff, max( 1, $limit ) ), ARRAY_A );
		return is_array( $rows ) ? array_map( [ Template::class, 'from_row' ], $rows ) : [];
	}

	/**
	 * Convert an array of role slugs into the comma-separated string
	 * stored in the DB. Trims, dedupes, drops blanks, and clamps the
	 * total length to fit the column (VARCHAR(500)).
	 *
	 * @since 1.1.0
	 *
	 * @param mixed $roles Raw input.
	 *
	 * @return string
	 */
	private static function roles_to_storage( $roles ): string {
		if ( ! is_array( $roles ) ) {
			return '';
		}
		$clean = [];
		foreach ( $roles as $role ) {
			if ( ! is_string( $role ) ) {
				continue;
			}
			$slug = sanitize_key( $role );
			if ( '' !== $slug && ! in_array( $slug, $clean, true ) ) {
				$clean[] = $slug;
			}
		}
		return substr( implode( ',', $clean ), 0, 500 );
	}

	/**
	 * Deletes by primary key.
	 *
	 * @since 1.0.0
	 *
	 * @param int $id Primary key.
	 *
	 * @return bool
	 */
	public function delete( int $id ): bool {
		$rows = $this->wpdb->delete( $this->table(), [ 'id' => $id ], [ '%d' ] );
		return is_int( $rows ) && $rows > 0;
	}

	/**
	 * Builds the WHERE clause for list/count queries.
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $args Filter args.
	 *
	 * @return array{0: string, 1: array<int, mixed>}
	 */
	private function build_where( array $args ): array {
		$clauses = [ empty( $args['trash'] ) ? 'deleted_at IS NULL' : 'deleted_at IS NOT NULL' ];
		$values  = [];

		if ( ! empty( $args['category'] ) ) {
			$clauses[] = 'category = %s';
			$values[]  = (string) $args['category'];
		}

		// Visibility filter: when given, returns only templates whose
		// visible_to_roles is empty (visible to everyone) OR contains
		// at least one of the supplied roles. The comma-separated column is
		// wrapped in commas and searched with INSTR — portable SQL that
		// MySQL and the SQLite database driver both run (FIND_IN_SET
		// isn't available on SQLite, which made the whole query fail).
		if ( ! empty( $args['visible_to_roles'] ) && is_array( $args['visible_to_roles'] ) ) {
			$role_clauses = [ '(visible_to_roles IS NULL OR visible_to_roles = %s)' ];
			$values[]     = '';
			foreach ( $args['visible_to_roles'] as $role ) {
				if ( ! is_string( $role ) || '' === $role ) {
					continue;
				}
				$role_clauses[] = "INSTR(CONCAT(',', visible_to_roles, ','), %s) > 0";
				$values[]       = ',' . sanitize_key( $role ) . ',';
			}
			$clauses[] = '(' . implode( ' OR ', $role_clauses ) . ')';
		}

		return [ 'WHERE ' . implode( ' AND ', $clauses ), $values ];
	}
}
