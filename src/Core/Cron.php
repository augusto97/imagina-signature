<?php
/**
 * Scheduled maintenance.
 *
 * @package ImaginaSignatures\Core
 */

declare(strict_types=1);

namespace ImaginaSignatures\Core;

use ImaginaSignatures\Security\RateLimitStore;
use ImaginaSignatures\Services\ActivityLog;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Services\GroupTemplates;
use ImaginaSignatures\Services\HtmlRefresher;
use ImaginaSignatures\Services\TemplatePropagator;
use ImaginaSignatures\Services\TemplateService;
use ImaginaSignatures\Services\VersionHistory;

defined( 'ABSPATH' ) || exit;

/**
 * Owns the plugin's recurring WP-Cron events:
 *
 *  - a daily one that purges stale rate-limit buckets, old activity and what
 *    has been in the trash for a month;
 *  - an hourly heartbeat (1.4.0) that only writes down that WP-Cron ran.
 *    Many shared hosts disable WP-Cron: nothing fails loudly there, the
 *    queued work just never happens. {@see health()} notices.
 *
 * Scheduled from {@see Installer::install()} (activation + in-place
 * upgrades), cleared by {@see Deactivator}.
 *
 * @since 1.0.40
 */
final class Cron {

	/**
	 * Daily maintenance hook name.
	 */
	public const DAILY_HOOK = 'imgsig_daily_cleanup';

	/**
	 * Hourly heartbeat hook name.
	 */
	public const HEARTBEAT_HOOK = 'imgsig_cron_heartbeat';

	/**
	 * Option: `{last_run: int, noticed: int}` — Unix times of the last run
	 * and of the first check that found it late since then.
	 */
	public const HEARTBEAT_OPTION = 'imgsig_cron_heartbeat';

	/** WP-Cron runs. */
	public const STATE_OK = 'ok';

	/** Not enough information yet (just installed, or a quiet site that woke up a moment ago). */
	public const STATE_CHECKING = 'checking';

	/** Scheduled events are not being run. */
	public const STATE_STOPPED = 'stopped';

	/**
	 * A heartbeat this late means cron isn't running (seconds).
	 */
	public const LATE_SECONDS = 3 * HOUR_IN_SECONDS;

	/**
	 * A site nobody visited all night is late too, until the visit that
	 * notices triggers WP-Cron. Wait this long before believing it (seconds).
	 */
	private const CONFIRM_SECONDS = 120;

	/**
	 * Rate-limit rows older than this are purged (seconds). The longest
	 * window in use is one hour; a day keeps plenty of margin.
	 */
	private const RATE_LIMIT_RETENTION = DAY_IN_SECONDS;

	/**
	 * Trash purged per run, at most: batches × rows, per kind (1.4.0).
	 */
	private const PURGE_BATCHES    = 10;
	private const PURGE_BATCH_SIZE = 100;

	/**
	 * Registers the event handlers. Called on every boot (cheap).
	 *
	 * @since 1.0.40
	 *
	 * @return void
	 */
	public static function boot(): void {
		add_action( self::DAILY_HOOK, [ self::class, 'run_daily' ] );
		add_action( self::HEARTBEAT_HOOK, [ self::class, 'beat' ] );
		// Sites that had the plugin before 1.4.0, or whose cron list was
		// cleared by another tool, get their events (back).
		add_action( 'admin_init', [ self::class, 'schedule' ] );
	}

	/**
	 * Schedules the recurring events that aren't scheduled yet.
	 *
	 * @since 1.0.40
	 *
	 * @return void
	 */
	public static function schedule(): void {
		if ( ! wp_next_scheduled( self::DAILY_HOOK ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', self::DAILY_HOOK );
		}
		if ( ! wp_next_scheduled( self::HEARTBEAT_HOOK ) ) {
			wp_schedule_event( time(), 'hourly', self::HEARTBEAT_HOOK );
		}
	}

	/**
	 * Removes every scheduled occurrence of the plugin's events.
	 *
	 * @since 1.0.40
	 *
	 * @return void
	 */
	public static function unschedule(): void {
		wp_clear_scheduled_hook( self::DAILY_HOOK );
		wp_clear_scheduled_hook( self::HEARTBEAT_HOOK );
		delete_option( self::HEARTBEAT_OPTION );
		// Pending template propagation batches (1.3.0); a template saved
		// again after reactivation restarts its run.
		if ( function_exists( 'wp_unschedule_hook' ) ) {
			wp_unschedule_hook( TemplatePropagator::CRON_HOOK );
			wp_unschedule_hook( HtmlRefresher::CRON_HOOK );
			wp_unschedule_hook( GroupTemplates::CRON_HOOK );
		}
	}

	/**
	 * Heartbeat handler.
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public static function beat(): void {
		update_option(
			self::HEARTBEAT_OPTION,
			[
				'last_run' => time(),
				'noticed'  => 0,
			],
			false
		);
	}

	/**
	 * Whether WP-Cron is really running.
	 *
	 * The heartbeat event moves an hour ahead every time cron runs it, so
	 * one that stays in the past for {@see LATE_SECONDS} was never run.
	 *
	 * @since 1.4.0
	 *
	 * @return array{state: string, last_run: int, late_since: int} State constant and Unix times (0 = never).
	 */
	public static function health(): array {
		$raw    = get_option( self::HEARTBEAT_OPTION, [] );
		$raw    = is_array( $raw ) ? $raw : [];
		$health = [
			'state'      => self::STATE_OK,
			'last_run'   => (int) ( $raw['last_run'] ?? 0 ),
			'late_since' => 0,
		];

		$now  = time();
		$next = wp_next_scheduled( self::HEARTBEAT_HOOK );
		if ( false === $next || (int) $next > $now - self::LATE_SECONDS ) {
			if ( 0 === $health['last_run'] ) {
				$health['state'] = self::STATE_CHECKING;
			}
			return $health;
		}

		$health['late_since'] = (int) $next;

		// With DISABLE_WP_CRON a visit never triggers it: no need to wait.
		if ( defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON ) {
			$health['state'] = self::STATE_STOPPED;
			return $health;
		}

		$noticed = (int) ( $raw['noticed'] ?? 0 );
		if ( $noticed <= 0 ) {
			$noticed = $now;
			update_option( self::HEARTBEAT_OPTION, [ 'noticed' => $now ] + $raw, false );
		}
		$health['state'] = $now - $noticed >= self::CONFIRM_SECONDS ? self::STATE_STOPPED : self::STATE_CHECKING;
		return $health;
	}

	/**
	 * The line to paste in the hosting panel's "Cron jobs" so scheduled
	 * work runs on time, for this site.
	 *
	 * @since 1.4.0
	 *
	 * @return array{schedule: string, url: string, php: string} Schedule expression and the two equivalent commands.
	 */
	public static function system_commands(): array {
		$quote = static function ( string $value ): string {
			// `%` starts a new line in a crontab.
			return str_replace( '%', '\%', "'" . str_replace( "'", "'\\''", $value ) . "'" );
		};
		return [
			'schedule' => '*/5 * * * *',
			'url'      => 'wget -q -O /dev/null ' . $quote( site_url( 'wp-cron.php?doing_wp_cron' ) ),
			'php'      => 'php -q ' . $quote( ABSPATH . 'wp-cron.php' ),
		];
	}

	/**
	 * Daily maintenance.
	 *
	 * @since 1.0.40
	 *
	 * @return void
	 */
	public static function run_daily(): void {
		( new RateLimitStore() )->purge_expired( time() - self::RATE_LIMIT_RETENTION );
		ActivityLog::purge_expired();
		self::purge_trash();
	}

	/**
	 * Deletes for good what has been in the trash for
	 * {@see VersionHistory::TRASH_DAYS} days. A very large trash is
	 * finished over the next days.
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	private static function purge_trash(): void {
		$container = Plugin::instance()->container();
		$cutoff    = VersionHistory::trash_cutoff();
		foreach ( [ SignatureService::class, TemplateService::class ] as $service ) {
			for ( $batch = 0; $batch < self::PURGE_BATCHES; $batch++ ) {
				if ( $container->make( $service )->purge_trash( $cutoff, self::PURGE_BATCH_SIZE ) < self::PURGE_BATCH_SIZE ) {
					break;
				}
			}
		}
	}
}
