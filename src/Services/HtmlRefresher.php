<?php
/**
 * Draws outdated signatures again in the background.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Core\BackgroundWork;
use ImaginaSignatures\Core\WorkLock;
use ImaginaSignatures\Repositories\SignatureRepository;

defined( 'ABSPATH' ) || exit;

/**
 * When something many signatures show changes (the company's phone number,
 * the legal footer, a campaign), {@see StaleHtmlMarker} marks them and this
 * goes through them, so Gmail receives the change and the team console
 * tells the truth. The install page and Outlook don't wait for it: they
 * draw what they need when asked.
 *
 * The queue is the signatures table itself, so nothing is lost when a
 * batch is interrupted.
 *
 * @since 1.4.0
 */
class HtmlRefresher {

	/**
	 * Event that draws one batch. Argument: id to continue after.
	 */
	public const CRON_HOOK = 'imgsig_refresh_html';

	/**
	 * Signatures read at a time.
	 */
	private const PAGE = 50;

	/**
	 * Seconds one batch may work.
	 */
	private const TIME_BUDGET = 15.0;

	/** Lock held while a batch runs, and its lifetime in seconds. */
	private const LOCK     = 'refresh_html';
	private const LOCK_TTL = 120;

	/**
	 * Signatures table.
	 *
	 * @var SignatureRepository
	 */
	private SignatureRepository $repo;

	/**
	 * Draws and announces each one.
	 *
	 * @var SignatureService
	 */
	private SignatureService $signatures;

	/**
	 * @since 1.4.0
	 *
	 * @param SignatureRepository $repo       Signatures table.
	 * @param SignatureService    $signatures Draws and announces each one.
	 */
	public function __construct( SignatureRepository $repo, SignatureService $signatures ) {
		$this->repo       = $repo;
		$this->signatures = $signatures;
	}

	/**
	 * Hooks.
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( self::CRON_HOOK, [ $this, 'handle_event' ], 10, 1 );
		add_action( 'imgsig/signature/html_outdated', [ $this, 'schedule' ], 10, 0 );
	}

	/**
	 * `imgsig_refresh_html` event.
	 *
	 * @since 1.4.0
	 *
	 * @param mixed $after_id Id to continue after.
	 *
	 * @return void
	 */
	public function handle_event( $after_id = 0 ): void {
		BackgroundWork::guard(
			BackgroundWork::KIND_HTML,
			function () use ( $after_id ): void {
				WorkLock::run(
					self::LOCK,
					self::LOCK_TTL,
					function () use ( $after_id ): void {
						$this->run_batch( (int) $after_id );
					}
				);
			}
		);
	}

	/**
	 * Draws outdated signatures until the time is up, then leaves the rest
	 * for the next event.
	 *
	 * @since 1.4.0
	 *
	 * @param int $after_id Id to continue after.
	 *
	 * @return int How many were drawn.
	 */
	public function run_batch( int $after_id = 0 ): int {
		$deadline = BackgroundWork::deadline( self::TIME_BUDGET );
		$drawn    = 0;

		do {
			$ids = $this->repo->stale_ids( $after_id, self::PAGE );
			foreach ( $ids as $after_id ) {
				try {
					$signature = $this->repo->find( $after_id );
					if ( null !== $signature ) {
						$this->signatures->current( $signature );
						++$drawn;
					}
				} catch ( \Throwable $e ) {
					// One broken signature must not hold up everyone else's.
					$this->repo->postpone_html( $after_id );
					// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
					error_log( '[imagina-signatures] could not draw signature ' . $after_id . ': ' . $e->getMessage() );
				}
				if ( microtime( true ) >= $deadline ) {
					$this->schedule( $after_id );
					return $drawn;
				}
			}
		} while ( self::PAGE === count( $ids ) );

		return $drawn;
	}

	/**
	 * How many signatures are waiting.
	 *
	 * @since 1.4.0
	 *
	 * @return int
	 */
	public function pending(): int {
		return $this->repo->count_stale();
	}

	/**
	 * Schedules a batch.
	 *
	 * @since 1.4.0
	 *
	 * @param int $after_id Id to continue after.
	 *
	 * @return void
	 */
	public function schedule( int $after_id = 0 ): void {
		if ( false === wp_next_scheduled( self::CRON_HOOK, [ $after_id ] ) ) {
			wp_schedule_single_event( time(), self::CRON_HOOK, [ $after_id ] );
		}
	}

	/**
	 * Schedules a batch if signatures wait and none is coming (killed PHP
	 * process, cleared cron list).
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function ensure_scheduled(): void {
		if ( $this->pending() > 0 && ! WorkLock::is_held( self::LOCK ) ) {
			$this->schedule();
		}
	}
}
