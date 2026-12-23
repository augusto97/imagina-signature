<?php
/**
 * Thrown when a write is based on an outdated copy of a row.
 *
 * @package ImaginaSignatures\Exceptions
 */

declare(strict_types=1);

namespace ImaginaSignatures\Exceptions;

defined( 'ABSPATH' ) || exit;

/**
 * Optimistic-locking failure: the row's `revision` moved on since the
 * caller loaded it (another tab, or an administrator editing on the
 * owner's behalf). REST answers 409 `imgsig_conflict` with the current
 * copy so the editor can ask what to keep.
 *
 * @since 1.4.0
 */
class ConflictException extends ImaginaSignaturesException {

	/**
	 * What the caller needs to resolve the conflict.
	 *
	 * @var array<string, mixed>
	 */
	private array $current;

	/**
	 * @param string               $message Human-readable message.
	 * @param array<string, mixed> $current Current copy (REST shape), e.g. `{current: {...}}`.
	 */
	public function __construct( string $message, array $current = [] ) {
		parent::__construct( $message );
		$this->current = $current;
	}

	/**
	 * Current state of the row.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, mixed>
	 */
	public function get_current(): array {
		return $this->current;
	}
}
