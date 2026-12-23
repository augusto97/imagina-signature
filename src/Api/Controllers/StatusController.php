<?php
/**
 * System status and queued work.
 *
 * @package ImaginaSignatures\Api\Controllers
 */

declare(strict_types=1);

namespace ImaginaSignatures\Api\Controllers;

use ImaginaSignatures\Admin\SystemStatus;
use ImaginaSignatures\Api\BaseController;
use ImaginaSignatures\Api\Middleware\CapabilityCheck;
use ImaginaSignatures\Api\Middleware\RateLimiter;
use ImaginaSignatures\Core\BackgroundWork;
use ImaginaSignatures\Core\Cron;
use ImaginaSignatures\Core\Upgrader;
use ImaginaSignatures\Exceptions\ImaginaSignaturesException;
use ImaginaSignatures\Setup\CapabilitiesInstaller;

defined( 'ABSPATH' ) || exit;

/**
 * Behind "Activity & status" and the background runner of every admin
 * page:
 *
 *  - `GET  /admin/status`               [manage_team] → `{ checks, checked_at, cron }`. Server and
 *                                       storage checks, technical details and the cron command only
 *                                       with `imgsig_manage_storage`.
 *  - `POST /admin/status/run`           [manage_storage] runs the checks that need the network.
 *  - `POST /admin/status/retry-upgrade` [manage_storage] tries a failed database update again.
 *  - `GET  /admin/work`                 [manage_team] → `{ cron, items, overdue }`.
 *  - `POST /admin/work/run`             [manage_team] processes overdue queued work for a few
 *                                       seconds → `{ busy, ran, cron, items, overdue }`.
 *  - `GET  /status/echo`                public: `{ ok, header }`, the site's own test that visitors
 *                                       and their headers get through. Says nothing about the site.
 *
 * @since 1.4.0
 */
final class StatusController extends BaseController {

	/** Network checks per user and hour. */
	private const CHECKS_MAX = 30;

	/** Work batches per user and hour (one every ~5 s while there is work). */
	private const WORK_MAX = 900;

	/**
	 * @var SystemStatus
	 */
	private SystemStatus $status;

	/**
	 * @var BackgroundWork
	 */
	private BackgroundWork $work;

	/**
	 * @var RateLimiter
	 */
	private RateLimiter $rate_limiter;

	/**
	 * @param SystemStatus   $status       Checks.
	 * @param BackgroundWork $work         Queued work.
	 * @param RateLimiter    $rate_limiter Rate limiter.
	 */
	public function __construct( SystemStatus $status, BackgroundWork $work, RateLimiter $rate_limiter ) {
		$this->status       = $status;
		$this->work         = $work;
		$this->rate_limiter = $rate_limiter;
	}

	/**
	 * @inheritDoc
	 */
	public function register_routes(): void {
		$team    = CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_MANAGE_TEAM );
		$storage = CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_MANAGE_STORAGE );
		$routes  = [
			[ '/admin/status', 'GET', 'show', $team ],
			[ '/admin/status/run', 'POST', 'run_checks', $storage ],
			[ '/admin/status/retry-upgrade', 'POST', 'retry_upgrade', $storage ],
			[ '/admin/work', 'GET', 'show_work', $team ],
			[ '/admin/work/run', 'POST', 'run_work', $team ],
			[ '/status/echo', 'GET', 'echo_request', '__return_true' ],
		];
		foreach ( $routes as list( $path, $method, $callback, $permission ) ) {
			register_rest_route(
				self::NAMESPACE,
				$path,
				[
					[
						'methods'             => $method,
						'callback'            => [ $this, $callback ],
						'permission_callback' => $permission,
						'args'                => [],
					],
				]
			);
		}
	}

	/**
	 * `GET /admin/status`.
	 *
	 * @since 1.4.0
	 *
	 * @return \WP_REST_Response
	 */
	public function show(): \WP_REST_Response {
		return rest_ensure_response(
			[
				'checks'     => $this->status->checks( self::sees_system() ),
				'checked_at' => SystemStatus::remote_checked_at(),
				'cron'       => self::cron_view( Cron::health() ),
			]
		);
	}

	/**
	 * `POST /admin/status/run`.
	 *
	 * @since 1.4.0
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function run_checks() {
		try {
			$this->rate_limiter->check( 'status_checks', get_current_user_id(), self::CHECKS_MAX, HOUR_IN_SECONDS );
		} catch ( ImaginaSignaturesException $e ) {
			return $this->exception_to_wp_error( $e );
		}
		$this->status->run_remote_checks();
		return $this->show();
	}

	/**
	 * `POST /admin/status/retry-upgrade`. The answer is the new status,
	 * whether it worked or not.
	 *
	 * @since 1.4.0
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function retry_upgrade() {
		try {
			$this->rate_limiter->check( 'status_checks', get_current_user_id(), self::CHECKS_MAX, HOUR_IN_SECONDS );
		} catch ( ImaginaSignaturesException $e ) {
			return $this->exception_to_wp_error( $e );
		}
		Upgrader::run( true );
		return $this->show();
	}

	/**
	 * `GET /admin/work`.
	 *
	 * @since 1.4.0
	 *
	 * @return \WP_REST_Response
	 */
	public function show_work(): \WP_REST_Response {
		return rest_ensure_response( $this->work_view() );
	}

	/**
	 * `POST /admin/work/run`.
	 *
	 * @since 1.4.0
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function run_work() {
		try {
			$this->rate_limiter->check( 'background_work', get_current_user_id(), self::WORK_MAX, HOUR_IN_SECONDS );
		} catch ( ImaginaSignaturesException $e ) {
			return $this->exception_to_wp_error( $e );
		}
		return rest_ensure_response( $this->work->run() + $this->work_view() );
	}

	/**
	 * `GET /status/echo`.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Request.
	 *
	 * @return \WP_REST_Response
	 */
	public function echo_request( \WP_REST_Request $request ): \WP_REST_Response {
		$response = rest_ensure_response(
			[
				'ok'     => true,
				'header' => '' !== (string) $request->get_header( SystemStatus::TEST_HEADER ),
			]
		);
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * @return array<string, mixed>
	 */
	private function work_view(): array {
		$overview         = $this->work->overview();
		$overview['cron'] = self::cron_view( $overview['cron'] );
		return $overview;
	}

	/**
	 * The commands show the server path: only for whoever runs it.
	 *
	 * @param array{state: string, last_run: int, late_since: int} $health {@see Cron::health()}.
	 *
	 * @return array<string, mixed>
	 */
	private static function cron_view( array $health ): array {
		if ( Cron::STATE_STOPPED === $health['state'] && self::sees_system() ) {
			$health['commands'] = Cron::system_commands();
		}
		return $health;
	}

	/**
	 * @return bool
	 */
	private static function sees_system(): bool {
		return current_user_can( CapabilitiesInstaller::CAP_MANAGE_STORAGE );
	}
}
