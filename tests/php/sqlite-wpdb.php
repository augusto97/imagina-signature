<?php
/**
 * `$wpdb` backed by an in-memory SQLite database with the plugin's tables.
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

use ImaginaSignatures\Setup\Migrations\Migration_1_6_0;

if ( ! defined( 'ARRAY_A' ) ) {
	define( 'ARRAY_A', 'ARRAY_A' );
}

/**
 * Runs the repositories' real SQL. The tables are derived from the
 * migration, so a column the code writes must exist there.
 */
class Imgsig_Sqlite_Wpdb extends wpdb { // phpcs:ignore

	/** @var PDO */
	private PDO $pdo;

	/** @var callable|null Runs once before the next write (another request getting in first). */
	public $before_write = null;

	public function __construct() {
		$this->pdo = new PDO( 'sqlite::memory:', null, null, [ PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION ] );
		foreach ( Migration_1_6_0::tables_sql( $this->prefix, '' ) as $sql ) {
			$this->pdo->exec( self::to_sqlite( $sql ) );
		}
	}

	/**
	 * @param string $sql MySQL CREATE TABLE.
	 */
	private static function to_sqlite( string $sql ): string {
		$sql = str_replace( 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT', 'INTEGER PRIMARY KEY AUTOINCREMENT', $sql );
		$sql = (string) preg_replace( '/^\s*(PRIMARY KEY|KEY) .*$\n/m', '', $sql );
		$sql = (string) preg_replace( '/UNIQUE KEY \w+ (\(\w+\)),?/', 'UNIQUE $1', $sql );
		$sql = str_replace( ' UNSIGNED', '', $sql );
		return (string) preg_replace( '/,\s*\)\s*;/', "\n)", $sql );
	}

	/** @inheritDoc */
	public function prepare( $query, ...$args ) {
		$i = 0;
		return (string) preg_replace_callback(
			'/%[ds]/',
			function ( array $match ) use ( $args, &$i ): string {
				if ( ! array_key_exists( $i, $args ) ) {
					throw new RuntimeException( 'Too few arguments for prepare().' );
				}
				$value = $args[ $i++ ];
				return '%d' === $match[0] ? (string) (int) $value : $this->pdo->quote( (string) $value );
			},
			(string) $query
		);
	}

	/** @inheritDoc */
	public function query( $query ) {
		if ( null !== $this->before_write ) {
			$other              = $this->before_write;
			$this->before_write = null;
			$other();
		}
		$count           = $this->pdo->exec( (string) $query );
		$this->insert_id = (int) $this->pdo->lastInsertId();
		return $count;
	}

	/** @inheritDoc */
	public function get_results( $query = null, $output = 'OBJECT' ) {
		$rows = $this->pdo->query( (string) $query )->fetchAll( PDO::FETCH_ASSOC );
		return array_map(
			static function ( array $row ): array {
				return array_map(
					static function ( $value ) {
						return null === $value ? null : (string) $value;
					},
					$row
				);
			},
			$rows
		);
	}

	/** @inheritDoc */
	public function get_row( $query = null, $output = 'OBJECT' ) {
		return $this->get_results( $query )[0] ?? null;
	}

	/** @inheritDoc */
	public function get_col( $query = null ) {
		return array_map( 'current', $this->get_results( $query ) );
	}

	/** @inheritDoc */
	public function get_var( $query = null ) {
		$row = $this->get_row( $query );
		return null === $row ? null : current( $row );
	}

	/** @inheritDoc */
	public function insert( $table, $data, $format = null ) {
		return $this->query( "INSERT INTO {$table} (" . implode( ', ', array_keys( $data ) ) . ') VALUES (' . implode( ', ', array_map( [ $this, 'literal' ], $data ) ) . ')' );
	}

	/** @inheritDoc */
	public function update( $table, $data, $where, $format = null, $where_format = null ) {
		return $this->query( "UPDATE {$table} SET " . $this->pairs( $data, ', ' ) . ' WHERE ' . $this->pairs( $where, ' AND ' ) );
	}

	/** @inheritDoc */
	public function delete( $table, $where, $where_format = null ) {
		return $this->query( "DELETE FROM {$table} WHERE " . $this->pairs( $where, ' AND ' ) );
	}

	/**
	 * @param array<string, mixed> $values Column => value.
	 * @param string               $glue   Separator.
	 */
	private function pairs( array $values, string $glue ): string {
		$out = [];
		foreach ( $values as $column => $value ) {
			$out[] = "{$column} = " . $this->literal( $value );
		}
		return implode( $glue, $out );
	}

	/**
	 * @param mixed $value Value.
	 */
	private function literal( $value ): string {
		return null === $value ? 'NULL' : ( is_int( $value ) ? (string) $value : $this->pdo->quote( (string) $value ) );
	}
}
