<?php
/**
 * The plugin's queued work: what is pending, and a way to run it when
 * WP-Cron doesn't.
 *
 * @package ImaginaSignatures\Core
 */

declare(strict_types=1);

namespace ImaginaSignatures\Core;

use ImaginaSignatures\Deployment\Gmail\GmailScheduler;
use ImaginaSignatures\Deployment\Install\InvitationQueue;
use ImaginaSignatures\Hooks\Actions;
use ImaginaSignatures\Services\GroupTemplates;
use ImaginaSignatures\Services\HtmlRefresher;
use ImaginaSignatures\Services\TemplatePropagator;

defined( 'ABSPATH' ) || exit;

/**
 * Gmail pushes, invitations and template propagation are chains of
 * WP-Cron events. On a host without a working WP-Cron they would wait
 * for ever, so an open admin page keeps them moving: `POST
 * /admin/work/run` calls {@see run()}, which takes the plugin's overdue
 * events and executes them exactly like `wp-cron.php` would — the event
 * is removed (or moved to its next date) first, then its own handler
 * runs. No queue logic is duplicated here.
 *
 *  - One call works for about {@see TIME_BUDGET} seconds; the batch
 *    handlers ask {@see deadline()} when to stop.
 *  - A lock keeps two tabs from running it at once, and each queue has
 *    its own lock against WP-Cron.
 *  - The heartbeat is never run from here: it must keep telling whether
 *    WP-Cron works.
 *
 * @since 1.4.0
 */
final class BackgroundWork {

	public const KIND_GMAIL_PUSH  = 'gmail_push';
	public const KIND_GMAIL_SYNC  = 'gmail_sync';
	public const KIND_INVITATIONS = 'invitations';
	public const KIND_TEMPLATES   = 'template_propagation';
	public const KIND_HTML        = 'html_refresh';
	public const KIND_GROUPS      = 'group_templates';
	public const KIND_MAINTENANCE = 'maintenance';

	/**
	 * Events this class may run => kind of work.
	 */
	private const HOOKS = [
		InvitationQueue::BATCH_HOOK   => self::KIND_INVITATIONS,
		TemplatePropagator::CRON_HOOK => self::KIND_TEMPLATES,
		HtmlRefresher::CRON_HOOK      => self::KIND_HTML,
		GroupTemplates::CRON_HOOK     => self::KIND_GROUPS,
		GmailScheduler::PUSH_HOOK     => self::KIND_GMAIL_PUSH,
		GmailScheduler::BATCH_HOOK    => self::KIND_GMAIL_SYNC,
		GmailScheduler::DAILY_HOOK    => self::KIND_GMAIL_SYNC,
		Cron::DAILY_HOOK              => self::KIND_MAINTENANCE,
	];

	/**
	 * Option with the last failure of each task that hasn't succeeded
	 * since: `{task: {at, message}}`.
	 */
	public const FAILURES_OPTION = 'imgsig_work_failures';

	/** How long one {@see run()} works, in seconds. */
	private const TIME_BUDGET = 8.0;

	/** Lifetime of the runner's lock, in seconds. */
	private const LOCK_TTL = 120;

	/**
	 * An event due longer ago than this was missed by WP-Cron (seconds).
	 * Not needed once cron is known to be stopped.
	 */
	private const GRACE_SECONDS = 120;

	/**
	 * A task that failed is left alone for this long (seconds).
	 */
	private const FAILURE_PAUSE = 900;

	/**
	 * When the current {@see run()} must stop; null under WP-Cron.
	 *
	 * @var float|null
	 */
	private static ?float $stop_at = null;

	/**
	 * @var InvitationQueue
	 */
	private InvitationQueue $invitations;

	/**
	 * @var GmailScheduler
	 */
	private GmailScheduler $gmail;

	/**
	 * @var TemplatePropagator
	 */
	private TemplatePropagator $templates;

	/**
	 * @var HtmlRefresher
	 */
	private HtmlRefresher $html;

	/**
	 * @param InvitationQueue    $invitations Invitations and reminders.
	 * @param GmailScheduler     $gmail       Gmail pushes.
	 * @param TemplatePropagator $templates   Template propagation.
	 * @param HtmlRefresher      $html        Signatures drawn again after a company change.
	 */
	public function __construct( InvitationQueue $invitations, GmailScheduler $gmail, TemplatePropagator $templates, HtmlRefresher $html ) {
		$this->invitations = $invitations;
		$this->gmail       = $gmail;
		$this->templates   = $templates;
		$this->html        = $html;
	}

	/**
	 * When a batch that may work for `$seconds` has to stop
	 * (`microtime( true )` clock): sooner when an administrator is
	 * waiting for the answer.
	 *
	 * @since 1.4.0
	 *
	 * @param float $seconds The batch's own budget.
	 *
	 * @return float
	 */
	public static function deadline( float $seconds ): float {
		$at = microtime( true ) + $seconds;
		return null === self::$stop_at ? $at : min( $at, self::$stop_at );
	}

	/**
	 * Runs a background handler so that a failure is remembered and
	 * reported instead of killing the rest of the cron run.
	 *
	 * @since 1.4.0
	 *
	 * @param string   $task Task (one of the `KIND_*` constants).
	 * @param callable $work Handler.
	 *
	 * @return bool False when it failed.
	 */
	public static function guard( string $task, callable $work ): bool {
		$failures = self::failures();
		try {
			$work();
		} catch ( \Throwable $e ) {
			$message           = substr( $e->getMessage(), 0, 500 );
			$failures          = self::failures();
			$failures[ $task ] = [
				'at'      => time(),
				'message' => $message,
			];
			update_option( self::FAILURES_OPTION, $failures, false );
			// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
			error_log( '[imagina-signatures] background task ' . $task . ' failed: ' . $message );

			/** This action is documented in src/Hooks/Actions.php. */
			do_action( Actions::BACKGROUND_FAILED, $task, $message );
			return false;
		}

		if ( isset( $failures[ $task ] ) ) {
			$failures = self::failures();
			unset( $failures[ $task ] );
			update_option( self::FAILURES_OPTION, $failures, false );
		}
		return true;
	}

	/**
	 * Tasks whose last run failed.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, array{at: int, message: string}>
	 */
	public static function failures(): array {
		$raw = get_option( self::FAILURES_OPTION, [] );
		$out = [];
		foreach ( is_array( $raw ) ? $raw : [] as $task => $failure ) {
			if ( is_array( $failure ) ) {
				$out[ (string) $task ] = [
					'at'      => (int) ( $failure['at'] ?? 0 ),
					'message' => (string) ( $failure['message'] ?? '' ),
				];
			}
		}
		return $out;
	}

	/**
	 * What is waiting. `overdue` is true when there is something
	 * {@see run()} would do now.
	 *
	 * @since 1.4.0
	 *
	 * @return array{cron: array{state: string, last_run: int, late_since: int}, items: array<int, array{kind: string, pending: int, since: int, overdue: bool}>, overdue: bool}
	 */
	public function overview(): array {
		$health = Cron::health();
		$limit  = time() - self::grace( $health );
		$items  = [];

		foreach ( $this->queues() as $kind => $queue ) {
			if ( $queue['pending'] <= 0 && self::KIND_GMAIL_SYNC !== $kind ) {
				continue;
			}
			$items[ $kind ] = [
				'kind'    => $kind,
				'pending' => $queue['pending'],
				'since'   => $queue['since'],
				'overdue' => false,
			];
		}

		$overdue = false;
		foreach ( self::events() as $event ) {
			$kind = self::HOOKS[ $event['hook'] ];
			$late = $event['timestamp'] <= $limit;
			if ( self::KIND_GMAIL_PUSH === $kind ) {
				if ( ! isset( $items[ $kind ] ) ) {
					$items[ $kind ] = [
						'kind'    => $kind,
						'pending' => 0,
						'since'   => $event['timestamp'],
						'overdue' => false,
					];
				}
				++$items[ $kind ]['pending'];
				$items[ $kind ]['since'] = min( $items[ $kind ]['since'], $event['timestamp'] );
			}
			if ( ! $late ) {
				continue;
			}
			$overdue = true;
			if ( isset( $items[ $kind ] ) ) {
				$items[ $kind ]['overdue'] = true;
			} else {
				$items[ $kind ] = [
					'kind'    => $kind,
					'pending' => 0,
					'since'   => $event['timestamp'],
					'overdue' => true,
				];
			}
		}

		return [
			'cron'    => $health,
			'items'   => array_values( $items ),
			'overdue' => $overdue,
		];
	}

	/**
	 * Runs overdue events for a few seconds.
	 *
	 * @since 1.4.0
	 *
	 * @return array{busy: bool, ran: string[]} `busy`: another request is already doing it. `ran`: kinds of work done.
	 */
	public function run(): array {
		$token = WorkLock::acquire( 'work', self::LOCK_TTL );
		if ( '' === $token ) {
			return [
				'busy' => true,
				'ran'  => [],
			];
		}

		// Handlers run as nobody, like under WP-Cron, whoever has the page open.
		$user_id       = get_current_user_id();
		self::$stop_at = microtime( true ) + self::TIME_BUDGET;
		$ran           = [];
		$done          = [];

		try {
			wp_set_current_user( 0 );
			$this->revive();
			$limit = time() - self::grace( Cron::health() );

			do {
				$event = self::next_event( $limit, $done );
				if ( null === $event ) {
					break;
				}
				$done[ self::event_key( $event ) ] = true;
				if ( ! self::claim( $event ) ) {
					continue;
				}
				$kind         = self::HOOKS[ $event['hook'] ];
				$ran[ $kind ] = $kind;
				self::guard(
					$kind,
					static function () use ( $event ): void {
						// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.DynamicHooknameFound -- one of self::HOOKS.
						do_action_ref_array( $event['hook'], $event['args'] );
					}
				);
			} while ( microtime( true ) < self::$stop_at );
		} finally {
			self::$stop_at = null;
			wp_set_current_user( $user_id );
			WorkLock::release( 'work', $token );
		}

		return [
			'busy' => false,
			'ran'  => array_values( $ran ),
		];
	}

	/**
	 * Schedules the next batch of queues whose chain broke (a killed PHP
	 * process, a cleared cron list).
	 *
	 * @return void
	 */
	private function revive(): void {
		$failures = self::failures();
		$paused   = static function ( string $kind ) use ( $failures ): bool {
			return isset( $failures[ $kind ] ) && $failures[ $kind ]['at'] > time() - self::FAILURE_PAUSE;
		};

		if ( ! $paused( self::KIND_INVITATIONS ) ) {
			$this->invitations->ensure_scheduled();
		}
		if ( ! $paused( self::KIND_GMAIL_SYNC ) ) {
			$this->gmail->ensure_batch_scheduled();
		}
		if ( ! $paused( self::KIND_TEMPLATES ) ) {
			$this->templates->ensure_scheduled();
		}
		if ( ! $paused( self::KIND_HTML ) ) {
			$this->html->ensure_scheduled();
		}
	}

	/**
	 * People (or signatures) left in each queue that keeps its own state.
	 * `gmail_sync` has no count: it walks everyone until it's done.
	 *
	 * @return array<string, array{pending: int, since: int}> `since`: Unix time.
	 */
	private function queues(): array {
		$out = [];

		$job = $this->invitations->progress();
		if ( null !== $job && $job['running'] ) {
			$out[ self::KIND_INVITATIONS ] = [
				'pending' => (int) $job['pending'],
				'since'   => (int) strtotime( $job['created_at'] . ' UTC' ),
			];
		}

		$left  = 0;
		$since = 0;
		foreach ( $this->templates->unfinished() as $progress ) {
			$left   += max( 1, (int) $progress['total'] - (int) $progress['processed'] );
			$started = (int) strtotime( $progress['started_at'] . ' UTC' );
			$since   = 0 === $since ? $started : min( $since, $started );
		}
		if ( $left > 0 ) {
			$out[ self::KIND_TEMPLATES ] = [
				'pending' => $left,
				'since'   => $since,
			];
		}

		$waiting = $this->html->pending();
		if ( $waiting > 0 ) {
			$next                   = wp_next_scheduled( HtmlRefresher::CRON_HOOK, [ 0 ] );
			$out[ self::KIND_HTML ] = [
				'pending' => $waiting,
				'since'   => false === $next ? time() : (int) $next,
			];
		}

		$joining = GroupTemplates::waiting();
		if ( $joining['pending'] > 0 ) {
			$out[ self::KIND_GROUPS ] = $joining;
		}

		$sync = $this->gmail->sync_state();
		if ( $sync['running'] ) {
			$out[ self::KIND_GMAIL_SYNC ] = [
				'pending' => 0,
				'since'   => (int) strtotime( $sync['started_at'] . ' UTC' ),
			];
		}
		return $out;
	}

	/**
	 * The plugin's scheduled events, soonest first.
	 *
	 * @return array<int, array{hook: string, timestamp: int, args: array<int, mixed>, schedule: string, interval: int}>
	 */
	private static function events(): array {
		$out  = [];
		$cron = _get_cron_array();
		foreach ( is_array( $cron ) ? $cron : [] as $timestamp => $hooks ) {
			foreach ( array_intersect_key( (array) $hooks, self::HOOKS ) as $hook => $events ) {
				foreach ( (array) $events as $event ) {
					$out[] = [
						'hook'      => (string) $hook,
						'timestamp' => (int) $timestamp,
						'args'      => array_values( (array) ( $event['args'] ?? [] ) ),
						'schedule'  => (string) ( $event['schedule'] ?? '' ),
						'interval'  => (int) ( $event['interval'] ?? 0 ),
					];
				}
			}
		}
		return $out;
	}

	/**
	 * The oldest overdue event that wasn't tried in this run.
	 *
	 * @param int                 $limit Events due at or before this time are overdue.
	 * @param array<string, bool> $done  Keys already tried.
	 *
	 * @return array{hook: string, timestamp: int, args: array<int, mixed>, schedule: string, interval: int}|null
	 */
	private static function next_event( int $limit, array $done ): ?array {
		foreach ( self::events() as $event ) {
			if ( $event['timestamp'] <= $limit && ! isset( $done[ self::event_key( $event ) ] ) ) {
				return $event;
			}
		}
		return null;
	}

	/**
	 * Takes an event off the schedule before running it, so WP-Cron won't.
	 *
	 * @param array{hook: string, timestamp: int, args: array<int, mixed>, schedule: string, interval: int} $event Event.
	 *
	 * @return bool False when someone else took it.
	 */
	private static function claim( array $event ): bool {
		if ( '' !== $event['schedule'] ) {
			wp_reschedule_event( $event['timestamp'], $event['schedule'], $event['hook'], $event['args'] );
		}
		return true === wp_unschedule_event( $event['timestamp'], $event['hook'], $event['args'] );
	}

	/**
	 * @param array{hook: string, timestamp: int, args: array<int, mixed>, schedule: string, interval: int} $event Event.
	 *
	 * @return string
	 */
	private static function event_key( array $event ): string {
		return $event['timestamp'] . '|' . $event['hook'] . '|' . md5( (string) wp_json_encode( $event['args'] ) );
	}

	/**
	 * How late an event must be before running it here.
	 *
	 * @param array{state: string, last_run: int, late_since: int} $health {@see Cron::health()}.
	 *
	 * @return int
	 */
	private static function grace( array $health ): int {
		return Cron::STATE_STOPPED === $health['state'] ? 0 : self::GRACE_SECONDS;
	}
}
