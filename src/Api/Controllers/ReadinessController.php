<?php
/**
 * Review before deploying.
 *
 * @package ImaginaSignatures\Api\Controllers
 */

declare(strict_types=1);

namespace ImaginaSignatures\Api\Controllers;

use ImaginaSignatures\Api\BaseController;
use ImaginaSignatures\Api\Middleware\CapabilityCheck;
use ImaginaSignatures\Deployment\Gmail\GmailUserDirectory;
use ImaginaSignatures\Deployment\Readiness;
use ImaginaSignatures\Deployment\ReadinessReport;
use ImaginaSignatures\Directory\Groups;
use ImaginaSignatures\Setup\CapabilitiesInstaller;
use ImaginaSignatures\Team\TeamSelection;

defined( 'ABSPATH' ) || exit;

/**
 * `POST /admin/readiness` (`imgsig_manage_team`): are these people's
 * signatures fit to be sent out? Changes nothing.
 *
 * `{ user_ids[] | group_id | all, channel: gmail|install, offset }` →
 * ```
 * { people: [ { user_id, name, email, signature_id, issues } ],
 *   ready, warnings, errors, processed, total, next_offset }
 * ```
 * `people` only lists those with something to look at; the counters are
 * for this page of up to {@see PAGE_SIZE} people (`warnings` = no error,
 * but something to look at). Repeat with `next_offset` until it's null.
 * Issues: {@see Readiness::check()}.
 *
 * @since 1.4.0
 */
final class ReadinessController extends BaseController {

	/** People reviewed per request. */
	private const PAGE_SIZE = 100;

	/** Longest `user_ids` list (the same as a push). */
	private const MAX_IDS = 5000;

	/**
	 * @var ReadinessReport
	 */
	private ReadinessReport $report;

	/**
	 * @var GmailUserDirectory
	 */
	private GmailUserDirectory $owners;

	/**
	 * @param ReadinessReport    $report Review.
	 * @param GmailUserDirectory $owners Everyone with a signature.
	 */
	public function __construct( ReadinessReport $report, GmailUserDirectory $owners ) {
		$this->report = $report;
		$this->owners = $owners;
	}

	/**
	 * @inheritDoc
	 */
	public function register_routes(): void {
		register_rest_route(
			self::NAMESPACE,
			'/admin/readiness',
			[
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'review' ],
					'permission_callback' => CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_MANAGE_TEAM ),
					'args'                => [
						'user_ids'           => [
							'type'     => 'array',
							'items'    => [ 'type' => 'integer' ],
							'maxItems' => self::MAX_IDS,
						],
						'group_id'           => [
							'type'    => 'integer',
							'minimum' => 0,
						],
						'all'                => [ 'type' => 'boolean' ],
						// "Select all results" in the team console (1.5.0).
						TeamSelection::PARAM => TeamSelection::route_arg(),
						'channel'            => [
							'type'    => 'string',
							'enum'    => [ Readiness::CHANNEL_GMAIL, Readiness::CHANNEL_INSTALL ],
							'default' => Readiness::CHANNEL_GMAIL,
						],
						'offset'             => [
							'type'    => 'integer',
							'minimum' => 0,
							'default' => 0,
						],
					],
				],
			]
		);
	}

	/**
	 * `POST /admin/readiness`.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Request.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function review( \WP_REST_Request $request ) {
		$offset   = (int) $request->get_param( 'offset' );
		$selected = TeamSelection::from_request( $request );
		if ( is_wp_error( $selected ) ) {
			return $selected;
		}

		if ( null !== $selected ) {
			$total = count( $selected );
			$ids   = array_slice( $selected, $offset, self::PAGE_SIZE );
		} elseif ( rest_sanitize_boolean( $request->get_param( 'all' ) ?? false ) ) {
			$ids   = $this->owners->owner_ids_page( $offset, self::PAGE_SIZE );
			$total = $this->owners->count_owners();
		} else {
			$group = (int) $request->get_param( 'group_id' );
			$ids   = $group > 0 ? Groups::members( $group ) : (array) $request->get_param( 'user_ids' );
			$ids   = array_values( array_unique( array_filter( array_map( 'absint', $ids ) ) ) );
			$total = count( $ids );
			$ids   = array_slice( $ids, $offset, self::PAGE_SIZE );
		}

		$people = [];
		$counts = [
			'ready'    => 0,
			'warnings' => 0,
			'errors'   => 0,
		];
		foreach ( $this->report->for_users( $ids, (string) $request->get_param( 'channel' ) ) as $user_id => $review ) {
			if ( empty( $review['issues'] ) ) {
				++$counts['ready'];
				continue;
			}
			++$counts[ Readiness::has_errors( $review['issues'] ) ? 'errors' : 'warnings' ];
			$people[] = [
				'user_id'      => $user_id,
				'name'         => (string) $review['user']->display_name,
				'email'        => (string) $review['user']->user_email,
				'signature_id' => $review['signature_id'],
				'issues'       => $review['issues'],
			];
		}

		$next = $offset + count( $ids );
		return rest_ensure_response(
			[ 'people' => $people ] + $counts + [
				'processed'   => count( $ids ),
				'total'       => $total,
				'next_offset' => count( $ids ) > 0 && $next < $total ? $next : null,
			]
		);
	}
}
