<?php
/**
 * Activity log listing.
 *
 * @package ImaginaSignatures\Api\Controllers
 */

declare(strict_types=1);

namespace ImaginaSignatures\Api\Controllers;

use ImaginaSignatures\Api\BaseController;
use ImaginaSignatures\Api\Middleware\CapabilityCheck;
use ImaginaSignatures\Services\ActivityLog;
use ImaginaSignatures\Setup\CapabilitiesInstaller;

defined( 'ABSPATH' ) || exit;

/**
 * `GET /admin/activity` (`imgsig_manage_team`): who did what, newest
 * first.
 *
 * `?action&actor_id&subject_id&person_id&page&per_page` → a list of
 * ```
 * { id, action, created_at, actor, subject, object: { type, id }, context }
 * ```
 * plus `X-WP-Total` / `X-WP-TotalPages`. `action` is a prefix
 * or several (`gmail.` = everything about Gmail, `group.,profile.`); `person_id` matches whoever did it
 * or it was about. `actor` / `subject` are `{ id, name }` — `name` is ''
 * for a deleted account — or null: nobody signed in, or somebody whose
 * data was erased (`context.actor_erased` / `subject_erased`).
 *
 * @since 1.4.0
 */
final class ActivityController extends BaseController {

	/**
	 * @inheritDoc
	 */
	public function register_routes(): void {
		$id = [
			'type'    => 'integer',
			'minimum' => 0,
		];
		register_rest_route(
			self::NAMESPACE,
			'/admin/activity',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'index' ],
					'permission_callback' => CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_MANAGE_TEAM ),
					'args'                => [
						'action'     => [
							'type'    => 'string',
							'pattern' => '^[a-z_.,]{0,120}$',
						],
						'actor_id'   => $id,
						'subject_id' => $id,
						'person_id'  => $id,
						'page'       => [
							'type'    => 'integer',
							'minimum' => 1,
							'default' => 1,
						],
						'per_page'   => [
							'type'    => 'integer',
							'minimum' => 1,
							'maximum' => 100,
							'default' => 25,
						],
					],
				],
			]
		);
	}

	/**
	 * `GET /admin/activity`.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Request.
	 *
	 * @return \WP_REST_Response
	 */
	public function index( \WP_REST_Request $request ): \WP_REST_Response {
		$per_page = (int) $request->get_param( 'per_page' );
		$found    = ActivityLog::query(
			[
				'action'     => explode( ',', (string) $request->get_param( 'action' ) ),
				'actor_id'   => (int) $request->get_param( 'actor_id' ),
				'subject_id' => (int) $request->get_param( 'subject_id' ),
				'person_id'  => (int) $request->get_param( 'person_id' ),
				'page'       => (int) $request->get_param( 'page' ),
				'per_page'   => $per_page,
			]
		);

		$names = self::names( array_merge( array_column( $found['items'], 'actor_id' ), array_column( $found['items'], 'subject_id' ) ) );
		$items = array_map(
			static function ( array $entry ) use ( $names ): array {
				return [
					'id'         => $entry['id'],
					'action'     => $entry['action'],
					'created_at' => mysql_to_rfc3339( $entry['created_at'] ) . 'Z',
					'actor'      => self::person( $entry['actor_id'], $names ),
					'subject'    => self::person( $entry['subject_id'], $names ),
					'object'     => [
						'type' => $entry['object_type'],
						'id'   => $entry['object_id'],
					],
					'context'    => (object) $entry['context'],
				];
			},
			$found['items']
		);
		return $this->paginated_response( $items, $found['total'], $per_page );
	}

	/**
	 * Display names of the people in one page, in one query.
	 *
	 * @param int[] $ids User ids (0 and repeated ones allowed).
	 *
	 * @return array<int, string>
	 */
	private static function names( array $ids ): array {
		$ids = array_values( array_unique( array_filter( $ids ) ) );
		if ( empty( $ids ) ) {
			return [];
		}
		$users = get_users(
			[
				'include'     => $ids,
				'fields'      => [ 'ID', 'display_name' ],
				'number'      => count( $ids ),
				'count_total' => false,
				'blog_id'     => 0, // Whoever left this site keeps their name.
			]
		);
		$out   = [];
		foreach ( $users as $user ) {
			$out[ (int) $user->ID ] = (string) $user->display_name;
		}
		return $out;
	}

	/**
	 * @param int                $id    User id.
	 * @param array<int, string> $names Names by id.
	 *
	 * @return array{id: int, name: string}|null
	 */
	private static function person( int $id, array $names ): ?array {
		return $id > 0 ? [
			'id'   => $id,
			'name' => $names[ $id ] ?? '',
		] : null;
	}
}
