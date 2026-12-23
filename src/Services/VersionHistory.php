<?php
/**
 * Version history of signatures and templates.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Exceptions\ConflictException;
use ImaginaSignatures\Repositories\RevisionRepository;

defined( 'ABSPATH' ) || exit;

/**
 * What {@see SignatureService} and {@see TemplateService} share so that
 * nobody loses work: recording the version a save replaces, telling who
 * saved meanwhile when two people edit at once, and the REST shape of
 * the history.
 *
 * @since 1.4.0
 */
final class VersionHistory {

	public const SIGNATURE = RevisionRepository::TYPE_SIGNATURE;
	public const TEMPLATE  = RevisionRepository::TYPE_TEMPLATE;

	/**
	 * Days something stays in the trash before it is deleted for good.
	 */
	public const TRASH_DAYS = 30;

	/**
	 * @var RevisionRepository
	 */
	private RevisionRepository $revisions;

	/**
	 * @param RevisionRepository $revisions Revision repository.
	 */
	public function __construct( RevisionRepository $revisions ) {
		$this->revisions = $revisions;
	}

	/**
	 * Records the version the current user has just replaced.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type     {@see SIGNATURE} or {@see TEMPLATE}.
	 * @param int    $id       Row id.
	 * @param string $name     Name of the replaced version.
	 * @param string $json     Its content.
	 * @param int    $revision Its revision.
	 * @param bool   $force    Keep it even right after another save by the same person.
	 *
	 * @return void
	 */
	public function record( string $type, int $id, string $name, string $json, int $revision, bool $force ): void {
		$this->revisions->record(
			$type,
			$id,
			[
				'name'         => $name,
				'json_content' => $json,
				'revision'     => $revision,
			],
			get_current_user_id(),
			$force
		);
	}

	/**
	 * Keeps the current user's unsaved work in the history.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type Object type.
	 * @param int    $id   Row id.
	 * @param string $name Name it had in the editor.
	 * @param string $json Sanitised content.
	 *
	 * @return bool
	 */
	public function set_aside( string $type, int $id, string $name, string $json ): bool {
		return $this->revisions->set_aside( $type, $id, $name, $json, get_current_user_id() );
	}

	/**
	 * The 409 answer to a save based on an older copy: the current row
	 * plus who changed it (`changed_by`, null when unknown) and when.
	 *
	 * @since 1.4.0
	 *
	 * @param string               $type    Object type.
	 * @param string               $message What happened, for the user.
	 * @param array<string, mixed> $row     Current row, REST shape.
	 *
	 * @return ConflictException
	 */
	public function conflict( string $type, string $message, array $row ): ConflictException {
		$row['changed_by'] = self::person( $this->revisions->last_author( $type, (int) ( $row['id'] ?? 0 ) ) );
		$row['changed_at'] = $row['updated_at'] ?? null;
		return new ConflictException( $message, [ 'current' => $row ] );
	}

	/**
	 * Versions of a row, newest first, without their content.
	 *
	 * `author` / `created_at` say who replaced that version and when;
	 * with `unsaved` true, whose unsaved work it is.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type Object type.
	 * @param int    $id   Row id.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function list( string $type, int $id ): array {
		return array_map( [ self::class, 'present' ], $this->revisions->list( $type, $id ) );
	}

	/**
	 * One stored version, or null when it isn't one of this row's.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type       Object type.
	 * @param int    $id         Row id.
	 * @param int    $version_id Version id.
	 *
	 * @return array<string, mixed>|null
	 */
	public function find( string $type, int $id, int $version_id ): ?array {
		return $this->revisions->find( $type, $id, $version_id );
	}

	/**
	 * Whether the content was replaced at or after `$utc`.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type Object type.
	 * @param int    $id   Row id.
	 * @param string $utc  UTC time, `Y-m-d H:i:s`.
	 *
	 * @return bool
	 */
	public function changed_since( string $type, int $id, string $utc ): bool {
		foreach ( $this->revisions->list( $type, $id ) as $version ) {
			if ( $version['revision'] > 0 ) {
				return strcmp( $version['created_at'], $utc ) >= 0;
			}
		}
		return false;
	}

	/**
	 * Drops the history of a row that was deleted for good.
	 *
	 * @since 1.4.0
	 *
	 * @param string $type Object type.
	 * @param int    $id   Row id.
	 *
	 * @return void
	 */
	public function forget( string $type, int $id ): void {
		$this->revisions->delete_for( $type, $id );
	}

	/**
	 * UTC time before which things in the trash are deleted for good.
	 *
	 * @since 1.4.0
	 *
	 * @return string
	 */
	public static function trash_cutoff(): string {
		return gmdate( 'Y-m-d H:i:s', time() - self::TRASH_DAYS * DAY_IN_SECONDS );
	}

	/**
	 * REST shape of a stored version (metadata only).
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $version Row of {@see RevisionRepository}.
	 *
	 * @return array{id: int, author: array{id: int, name: string, is_you: bool}|null, name: string, revision: int, unsaved: bool, created_at: string}
	 */
	public static function present( array $version ): array {
		$revision = (int) $version['revision'];
		return [
			'id'         => (int) $version['id'],
			'author'     => self::person( (int) $version['author_id'] ),
			'name'       => (string) $version['name'],
			'revision'   => $revision,
			'unsaved'    => 0 === $revision,
			'created_at' => (string) $version['created_at'],
		];
	}

	/**
	 * Whether two stored designs are the same. Key order, `[]` / `{}` and
	 * the `meta` timestamps the editor stamps on every edit don't count.
	 *
	 * @since 1.4.0
	 *
	 * @param string $a JSON.
	 * @param string $b JSON.
	 *
	 * @return bool
	 */
	public static function same_design( string $a, string $b ): bool {
		return $a === $b || TemplateLink::equivalent( json_decode( $a, true ), json_decode( $b, true ), true );
	}

	/**
	 * Display data of a user, or null when there is none (background
	 * work, a deleted account).
	 *
	 * @param int $user_id User.
	 *
	 * @return array{id: int, name: string, is_you: bool}|null
	 */
	private static function person( int $user_id ): ?array {
		$user = $user_id > 0 ? get_userdata( $user_id ) : false;
		if ( ! is_object( $user ) ) {
			return null;
		}
		return [
			'id'     => $user_id,
			'name'   => (string) $user->display_name,
			'is_you' => get_current_user_id() === $user_id,
		];
	}
}
