<?php
/**
 * Assigns a template to many users at once.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Exceptions\ImaginaSignaturesException;
use ImaginaSignatures\Exceptions\ValidationException;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Setup\CapabilitiesInstaller;
use ImaginaSignatures\Setup\DefaultTemplatesSeeder;

defined( 'ABSPATH' ) || exit;

/**
 * Template assignment (1.3.0) — `POST /admin/templates/:id/assign`.
 *
 * Targets are the union of explicit user ids, members of `imgsig_group`
 * terms (when that taxonomy exists) and a WordPress role — always
 * filtered to users holding `imgsig_use_signatures`, deduplicated and
 * sorted by id so a client can walk them in chunks of {@see CHUNK} with
 * `offset` / `next_offset`.
 *
 * Per user, against the signature they already have from this template
 * (the linked one first, else the most recently updated):
 *
 *  - `linked`: an existing one is (re)linked and its design refreshed
 *    from the template, keeping its variables and text overrides —
 *    `skipped` when it already was linked and up to date; otherwise a
 *    new linked signature is created.
 *  - `copy`:   a detached copy of the template is created; users who
 *    already have a signature from it are `skipped` (their copy is
 *    theirs) unless `always_create` is set (legacy bulk apply).
 *
 * `make_primary` marks the resulting signature as the user's primary
 * (the one deployed to Gmail / Outlook / install links).
 *
 * Not declared `final` so controller tests can mock it.
 *
 * @since 1.3.0
 */
class TemplateAssignmentService {

	public const MODE_LINKED = 'linked';
	public const MODE_COPY   = 'copy';

	/**
	 * Users processed per request.
	 */
	public const CHUNK = 50;

	/**
	 * Taxonomy of user groups (registered by the groups module).
	 */
	public const GROUP_TAXONOMY = 'imgsig_group';

	/**
	 * @var SignatureService
	 */
	private SignatureService $signatures;

	/**
	 * @var SignatureRepository
	 */
	private SignatureRepository $repo;

	/**
	 * @param SignatureService    $signatures Signature service.
	 * @param SignatureRepository $repo       Signature repository.
	 */
	public function __construct( SignatureService $signatures, SignatureRepository $repo ) {
		$this->signatures = $signatures;
		$this->repo       = $repo;
	}

	/**
	 * Processes one chunk of an assignment.
	 *
	 * `$args`: `user_ids` int[], `group_ids` int[], `role` string,
	 * `all` bool (every signature user), `mode` linked|copy,
	 * `make_primary` bool, `offset` int, `chunk` int (default
	 * {@see CHUNK}), `always_create` bool (copy mode only), `selection`
	 * int[] (1.5.0: a fixed list walked by position, instead of the other
	 * targets — see {@see \ImaginaSignatures\Team\TeamSelection}).
	 *
	 * Repeating a chunk is safe: whoever already has the template is
	 * skipped. One person failing doesn't stop the rest; `failures` names
	 * them so the caller can say who and try only those again.
	 *
	 * @since 1.3.0
	 *
	 * @param Template             $template Template to assign.
	 * @param array<string, mixed> $args     Targets and options.
	 *
	 * @return array{processed: int, created: int, updated: int, skipped: int, failed: int, failures: array<int, array{user_id: int, name: string, message: string}>, total: int, next_offset: int|null}
	 *
	 * @throws ValidationException When the template is unusable or no user matches.
	 */
	public function assign( Template $template, array $args ): array {
		$schema = json_decode( $template->json_content, true );
		if ( ! is_array( $schema ) ) {
			throw new ValidationException(
				__( 'This template has invalid content and cannot be assigned.', 'imagina-signatures' ),
				[
					[
						'path'    => 'json_content',
						'message' => __( 'Could not decode the template.', 'imagina-signatures' ),
					],
				]
			);
		}

		$mode = self::MODE_COPY === ( $args['mode'] ?? '' ) ? self::MODE_COPY : self::MODE_LINKED;

		$fixed    = isset( $args['selection'] ) && is_array( $args['selection'] );
		$user_ids = $fixed ? array_values( array_map( 'intval', $args['selection'] ) ) : $this->resolve_user_ids( $args );
		$total    = count( $user_ids );
		if ( 0 === $total ) {
			throw new ValidationException(
				__( 'No users matched the selection.', 'imagina-signatures' ),
				[
					[
						'path'    => 'user_ids',
						'message' => __( 'Pick users, groups or a role whose members can use signatures.', 'imagina-signatures' ),
					],
				]
			);
		}

		$chunk  = max( 1, min( 500, (int) ( $args['chunk'] ?? self::CHUNK ) ) );
		$offset = max( 0, (int) ( $args['offset'] ?? 0 ) );
		$slice  = array_slice( $user_ids, $offset, $chunk );
		$name   = (string) ( DefaultTemplatesSeeder::localize( $template->to_array() )['name'] ?? $template->name );

		$result = [
			'processed'   => 0,
			'created'     => 0,
			'updated'     => 0,
			'skipped'     => 0,
			'failed'      => 0,
			'failures'    => [],
			'total'       => $total,
			'next_offset' => $offset + $chunk < $total ? $offset + $chunk : null,
		];

		// Users and their meta in two queries, not two per person.
		cache_users( $slice );
		foreach ( $slice as $user_id ) {
			++$result['processed'];
			try {
				// A fixed list keeps its length whatever changes meanwhile, so
				// nobody is skipped by a shifted offset; access is checked here.
				if ( $fixed ) {
					self::require_access( $user_id );
				}
				$outcome = $this->assign_one( $template, $schema, $user_id, $mode, ! empty( $args['make_primary'] ), $name, ! empty( $args['always_create'] ) );
				++$result[ $outcome ];
			} catch ( ImaginaSignaturesException $e ) {
				++$result['failed'];
				$result['failures'][] = self::failure( $user_id, $e->getMessage() );
			} catch ( \Throwable $e ) {
				// Unexpected (another plugin's hook, a database hiccup): the
				// other people in this batch still get their signature.
				++$result['failed'];
				$result['failures'][] = self::failure( $user_id, __( 'Something went wrong on the server. Try this person again.', 'imagina-signatures' ) );
				// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- the only trace of an unexpected error.
				error_log( sprintf( '[imagina-signatures] assigning template %d to user %d: %s in %s:%d', $template->id, $user_id, $e->getMessage(), $e->getFile(), $e->getLine() ) );
			}
		}

		/**
		 * Fires after one chunk of a template assignment.
		 *
		 * @since 1.3.0
		 *
		 * @param int                  $template_id Template.
		 * @param int[]                $user_ids    Users of this chunk.
		 * @param string               $mode        `linked` or `copy`.
		 * @param array<string, mixed> $result      Chunk counters.
		 */
		do_action( 'imgsig/template/assigned', $template->id, $slice, $mode, $result );

		return $result;
	}

	/**
	 * Stops when somebody on a fixed list lost their access since.
	 *
	 * @param int $user_id User.
	 *
	 * @return void
	 *
	 * @throws ImaginaSignaturesException When they can't use signatures.
	 */
	private static function require_access( int $user_id ): void {
		if ( ! user_can( $user_id, CapabilitiesInstaller::CAP_USE ) ) {
			throw new ImaginaSignaturesException( __( 'This person can no longer use signatures.', 'imagina-signatures' ) );
		}
	}

	/**
	 * One person an assignment could not be made for.
	 *
	 * @param int    $user_id Person.
	 * @param string $message Why, in plain words.
	 *
	 * @return array{user_id: int, name: string, message: string}
	 */
	private static function failure( int $user_id, string $message ): array {
		$user = get_userdata( $user_id );
		return [
			'user_id' => $user_id,
			/* translators: %d: user id of a deleted account. */
			'name'    => $user instanceof \WP_User ? (string) $user->display_name : sprintf( __( 'Deleted user %d', 'imagina-signatures' ), $user_id ),
			'message' => $message,
		];
	}

	/**
	 * The deduplicated, id-sorted users an assignment targets.
	 *
	 * @since 1.3.0
	 *
	 * @param array<string, mixed> $args `user_ids`, `group_ids`, `role`, `all`.
	 *
	 * @return int[]
	 */
	public function resolve_user_ids( array $args ): array {
		$ids = [];

		if ( ! empty( $args['all'] ) ) {
			// Everybody who may use signatures: the other targets add nobody.
			$ids = array_map(
				'intval',
				(array) get_users(
					[
						'capability' => CapabilitiesInstaller::CAP_USE,
						'fields'     => 'ID',
					]
				)
			);
			sort( $ids, SORT_NUMERIC );
			return $ids;
		}

		if ( ! empty( $args['user_ids'] ) && is_array( $args['user_ids'] ) ) {
			$ids = array_merge( $ids, array_map( 'intval', $args['user_ids'] ) );
		}

		if ( ! empty( $args['group_ids'] ) && is_array( $args['group_ids'] ) && taxonomy_exists( self::GROUP_TAXONOMY ) ) {
			$group_ids = array_values( array_filter( array_map( 'intval', $args['group_ids'] ) ) );
			if ( [] !== $group_ids ) {
				$members = get_objects_in_term( $group_ids, self::GROUP_TAXONOMY );
				if ( is_array( $members ) ) {
					$ids = array_merge( $ids, array_map( 'intval', $members ) );
				}
			}
		}

		$role = isset( $args['role'] ) ? sanitize_key( (string) $args['role'] ) : '';
		if ( '' !== $role ) {
			$ids = array_merge(
				$ids,
				array_map(
					'intval',
					(array) get_users(
						[
							'role'   => $role,
							'fields' => 'ID',
						]
					)
				)
			);
		}

		$ids = array_values( array_unique( array_filter( $ids ) ) );
		if ( ! empty( $ids ) ) {
			// One query for the whole list. `user_can()` on each of 2,000
			// people cost 4,000 queries, on every batch.
			$ids = array_map(
				'intval',
				(array) get_users(
					[
						'include'    => $ids,
						'capability' => CapabilitiesInstaller::CAP_USE,
						'fields'     => 'ID',
					]
				)
			);
		}
		sort( $ids, SORT_NUMERIC );

		return $ids;
	}

	/**
	 * Assigns the template to one user.
	 *
	 * @param Template             $template      Template.
	 * @param array<string, mixed> $schema        Decoded template schema.
	 * @param int                  $user_id       Target user.
	 * @param string               $mode          `linked` | `copy`.
	 * @param bool                 $make_primary  Mark the result as primary.
	 * @param string               $name          Name for new signatures.
	 * @param bool                 $always_create Copy mode: create even when one exists.
	 *
	 * @return string `created` | `updated` | `skipped`.
	 */
	private function assign_one( Template $template, array $schema, int $user_id, string $mode, bool $make_primary, string $name, bool $always_create ): string {
		$existing = $this->repo->find_latest_by_user_and_template( $user_id, $template->id );
		$outcome  = 'skipped';
		$target   = $existing;

		if ( self::MODE_LINKED === $mode ) {
			if ( null !== $existing ) {
				$current = json_decode( $existing->json_content, true );
				$current = is_array( $current ) ? $current : [];
				$next    = TemplateLink::refresh( $schema, $current );

				if ( ! $existing->is_linked() || ! TemplateLink::equivalent( $next, $current, true ) ) {
					$target  = $this->signatures->update(
						$existing->id,
						$user_id,
						[
							'json_content' => $next,
							'link_mode'    => Signature::LINK_LINKED,
						],
						true
					);
					$outcome = 'updated';
				}
			} else {
				if ( ! $make_primary ) {
					$this->signatures->keep_primary( $user_id );
				}
				$now     = gmdate( 'Y-m-d\TH:i:s\Z' );
				$target  = $this->signatures->create(
					$user_id,
					[
						'name'         => $name,
						'json_content' => TemplateLink::refresh( $schema, [], $now ),
						'template_id'  => $template->id,
						'link_mode'    => Signature::LINK_LINKED,
						'status'       => Signature::STATUS_READY,
					],
					true
				);
				$outcome = 'created';
			}
		} elseif ( null === $existing || $always_create ) {
			if ( ! $make_primary ) {
				$this->signatures->keep_primary( $user_id );
			}
			$target  = $this->signatures->create(
				$user_id,
				[
					'name'         => $name,
					'json_content' => TemplateLink::copy_of( $schema ),
					'template_id'  => $template->id,
					'link_mode'    => Signature::LINK_DETACHED,
					'status'       => Signature::STATUS_READY,
				],
				true
			);
			$outcome = 'created';
		}

		if ( $make_primary && null !== $target ) {
			// Assigned by someone who manages the team: allowed to replace a
			// company-managed signature.
			$this->signatures->set_primary( $user_id, $target->id, true );
		}

		return $outcome;
	}
}
