<?php
/**
 * Team console listing.
 *
 * @package ImaginaSignatures\Api\Controllers
 */

declare(strict_types=1);

namespace ImaginaSignatures\Api\Controllers;

use ImaginaSignatures\Api\BaseController;
use ImaginaSignatures\Api\Middleware\CapabilityCheck;
use ImaginaSignatures\Deployment\DeployAddress;
use ImaginaSignatures\Setup\CapabilitiesInstaller;
use ImaginaSignatures\Team\TeamDirectory;
use ImaginaSignatures\Team\TeamRows;
use ImaginaSignatures\Team\TeamSelection;

defined( 'ABSPATH' ) || exit;

/**
 * `GET /admin/team` (`imgsig_manage_team`, 1.3.0) — the Team page in
 * one call:
 *
 * `?search&group&state&page&per_page` (≤ 100) →
 * ```
 * { items: [ { id, display_name, email, roles, groups, avatar, can_use,
 *              signature_count, primary, gmail, outlook, install } ],
 *   total, page, per_page, total_pages,
 *   summary: { users, with_signature, without_signature,
 *              gmail_pushed, gmail_failed, outlook_delivered, installed,
 *              install_outdated, not_installed, address_held, attention,
 *              draft, outdated, not_in_use, up_to_date, updating },
 *   channels: { gmail: { configured, auto_push }, outlook: { enabled } } }
 * ```
 * plus `X-WP-Total` / `X-WP-TotalPages`. Every user who can use
 * signatures is listed (display-name order); `summary` counts the whole
 * `search` / `group` scope regardless of `state` and the page.
 * `updating` counts the signatures (of anyone) the server is about to
 * draw again ({@see \ImaginaSignatures\Services\HtmlRefresher}). Row
 * shape: {@see TeamRows}.
 *
 * @since 1.3.0
 */
final class TeamConsoleController extends BaseController {

	/** People approved per request of a selection. @since 1.5.0 */
	public const APPROVE_BATCH = 100;

	/**
	 * @var TeamDirectory
	 */
	private TeamDirectory $directory;

	/**
	 * @param TeamDirectory $directory Team data.
	 */
	public function __construct( TeamDirectory $directory ) {
		$this->directory = $directory;
	}

	/**
	 * @inheritDoc
	 */
	public function register_routes(): void {
		register_rest_route(
			self::NAMESPACE,
			'/admin/team',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'index' ],
					'permission_callback' => CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_MANAGE_TEAM ),
					'args'                => [
						'search'   => [
							'type'              => 'string',
							'sanitize_callback' => 'sanitize_text_field',
						],
						'group'    => [
							'type'    => 'integer',
							'minimum' => 0,
						],
						'state'    => [
							'type'    => 'string',
							'enum'    => TeamRows::STATES,
							'default' => TeamRows::STATE_ALL,
						],
						'page'     => [
							'type'    => 'integer',
							'minimum' => 1,
							'default' => 1,
						],
						'per_page' => [
							'type'    => 'integer',
							'minimum' => 1,
							'maximum' => TeamDirectory::MAX_PER_PAGE,
							'default' => TeamDirectory::PER_PAGE,
						],
					],
				],
			]
		);

		register_rest_route(
			self::NAMESPACE,
			'/admin/team/approve-address',
			[
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'approve_address' ],
					'permission_callback' => CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_MANAGE_TEAM ),
					'args'                => [
						'user_ids'           => [
							'type'     => 'array',
							'items'    => [ 'type' => 'integer' ],
							'maxItems' => 500,
						],
						TeamSelection::PARAM => TeamSelection::route_arg(),
						'offset'             => [
							'type'    => 'integer',
							'minimum' => 0,
							'default' => 0,
						],
					],
				],
			]
		);

		register_rest_route(
			self::NAMESPACE,
			'/admin/team/selection',
			[
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'select' ],
					'permission_callback' => CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_MANAGE_TEAM ),
					'args'                => [
						'search'  => [
							'type'              => 'string',
							'sanitize_callback' => 'sanitize_text_field',
						],
						'group'   => [
							'type'    => 'integer',
							'minimum' => 0,
						],
						'state'   => [
							'type'    => 'string',
							'enum'    => TeamRows::STATES,
							'default' => TeamRows::STATE_ALL,
						],
						'exclude' => [
							'type'     => 'array',
							'items'    => [ 'type' => 'integer' ],
							'maxItems' => TeamSelection::MAX_EXCLUDED,
							'default'  => [],
						],
					],
				],
			]
		);
	}

	/**
	 * `POST /admin/team/selection` — everybody the filter shows, minus
	 * `exclude`, as a reference other endpoints accept in place of
	 * `user_ids` ({@see TeamSelection}).
	 *
	 * Response: `{ selection, total, with_signature, address_held }`.
	 *
	 * @since 1.5.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function select( \WP_REST_Request $request ) {
		$found = $this->directory->select( self::filter_args( $request ), (array) $request->get_param( 'exclude' ) );
		if ( 0 === $found['total'] ) {
			return new \WP_Error(
				'imgsig_empty_selection',
				__( 'Nobody matches this filter any more. Refresh the list and select again.', 'imagina-signatures' ),
				[ 'status' => 409 ]
			);
		}
		$user_ids = $found['user_ids'];
		unset( $found['user_ids'] );
		return rest_ensure_response( [ 'selection' => TeamSelection::create( $user_ids, get_current_user_id() ) ] + $found );
	}

	/**
	 * `POST /admin/team/approve-address`: deploy to the address these
	 * people set themselves ({@see DeployAddress}).
	 *
	 * `user_ids` (≤ 500) are approved at once; a `selection` (1.5.0) in
	 * batches of {@see APPROVE_BATCH}: repeat with `offset = next_offset`
	 * until it is null. Approving somebody twice changes nothing.
	 *
	 * @since 1.3.2
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error `{ approved, processed, total, next_offset }`.
	 */
	public function approve_address( \WP_REST_Request $request ) {
		$selected = TeamSelection::from_request( $request );
		if ( is_wp_error( $selected ) ) {
			return $selected;
		}
		$user_ids = $selected ?? array_values( array_unique( array_filter( array_map( 'intval', (array) $request->get_param( 'user_ids' ) ) ) ) );
		if ( empty( $user_ids ) ) {
			return new \WP_Error(
				'imgsig_no_people',
				__( 'Select at least one person.', 'imagina-signatures' ),
				[ 'status' => 400 ]
			);
		}

		$offset = max( 0, (int) $request->get_param( 'offset' ) );
		$batch  = array_slice( $user_ids, $offset, null === $selected ? null : self::APPROVE_BATCH );
		update_meta_cache( 'user', $batch );

		$approved = 0;
		foreach ( $batch as $user_id ) {
			$approved += DeployAddress::approve( $user_id ) ? 1 : 0;
		}

		$next = $offset + count( $batch );
		return rest_ensure_response(
			[
				'approved'    => $approved,
				'processed'   => count( $batch ),
				'total'       => count( $user_ids ),
				'next_offset' => $next < count( $user_ids ) ? $next : null,
			]
		);
	}

	/**
	 * The `search` / `group` / `state` filter of a request.
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return array{search: string, group: int, state: string}
	 */
	private static function filter_args( \WP_REST_Request $request ): array {
		$state  = $request->get_param( 'state' );
		$search = $request->get_param( 'search' );
		return [
			'search' => is_string( $search ) ? $search : '',
			'group'  => max( 0, (int) $request->get_param( 'group' ) ),
			'state'  => is_string( $state ) ? $state : TeamRows::STATE_ALL,
		];
	}

	/**
	 * `GET /admin/team`.
	 *
	 * @since 1.3.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response
	 */
	public function index( \WP_REST_Request $request ): \WP_REST_Response {
		$result = $this->directory->query(
			self::filter_args( $request ) + [
				'page'     => $this->read_int( $request, 'page', 1 ),
				'per_page' => min( TeamDirectory::MAX_PER_PAGE, $this->read_int( $request, 'per_page', TeamDirectory::PER_PAGE ) ),
			]
		);

		$response = rest_ensure_response( $result );
		$response->header( 'X-WP-Total', (string) $result['total'] );
		$response->header( 'X-WP-TotalPages', (string) $result['total_pages'] );
		return $response;
	}
}
