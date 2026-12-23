<?php
/**
 * `$wpdb` that knows the queries of WorkLock: the options table in memory.
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

class Imgsig_Lock_Wpdb extends wpdb { // phpcs:ignore

	/** @var array<string, string> Name => value. */
	public array $table = [];

	/** @var callable|null Runs before each read. */
	public $before_read = null;

	/** @var string */
	public $options = 'wp_options';

	/** @var array<int, mixed> */
	private array $args = [];

	public function prepare( $query, ...$args ) {
		$this->args = $args;
		return $query;
	}

	public function esc_like( $text ) {
		return $text;
	}

	public function query( $query ) {
		if ( 0 === strpos( $query, 'INSERT IGNORE' ) ) {
			[ $name, $value ] = $this->args;
			if ( isset( $this->table[ $name ] ) ) {
				return 0;
			}
			$this->table[ $name ] = $value;
			return 1;
		}
		if ( 0 === strpos( $query, 'UPDATE' ) ) {
			[ $value, $name, $expected ] = $this->args;
			if ( ( $this->table[ $name ] ?? null ) !== $expected ) {
				return 0;
			}
			$this->table[ $name ] = $value;
			return 1;
		}
		[ $name, $like ] = $this->args;
		if ( isset( $this->table[ $name ] ) && substr( $this->table[ $name ], 1 - strlen( $like ) ) === substr( $like, 1 ) ) {
			unset( $this->table[ $name ] );
			return 1;
		}
		return 0;
	}

	public function get_var( $query = null ) {
		if ( null !== $this->before_read ) {
			( $this->before_read )();
		}
		return $this->table[ $this->args[0] ] ?? null;
	}
}
