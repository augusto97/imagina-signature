<?php
/**
 * Pushes template updates to the signatures linked to it.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Core\BackgroundWork;
use ImaginaSignatures\Core\WorkLock;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;

defined( 'ABSPATH' ) || exit;

/**
 * Template propagation (1.3.0).
 *
 * When a template's design changes, every signature linked to it is
 * rebuilt server-side ({@see LinkedSignatures::ensure_current()}:
 * template design + the signature's variables and text overrides).
 *
 * Up to {@see BATCH_SIZE} linked signatures are refreshed in the
 * request that saved the template; larger sets by a chain of WP-Cron
 * single events. Which ones are left is read from the signatures
 * (`template_revision`), so runs may overlap, crash or be repeated.
 * {@see PROGRESS_OPTION} only remembers when a run started and ended.
 *
 * Not declared `final` so controller tests can mock it.
 *
 * @since 1.3.0
 */
class TemplatePropagator {

	/**
	 * WP-Cron hook of one batch (single event, arg: template id).
	 */
	public const CRON_HOOK = 'imgsig_propagate_template';

	/**
	 * Option holding the progress of each template's run.
	 */
	public const PROGRESS_OPTION = 'imgsig_template_propagation';

	/**
	 * Lock held while a batch event runs (1.4.0).
	 */
	private const LOCK = 'template_propagation';

	/**
	 * Signatures refreshed per batch (and the synchronous threshold).
	 */
	public const BATCH_SIZE = 100;

	/**
	 * @var SignatureRepository
	 */
	private SignatureRepository $signatures;

	/**
	 * @var TemplateRepository
	 */
	private TemplateRepository $templates;

	/**
	 * @var LinkedSignatures
	 */
	private LinkedSignatures $linked;

	/**
	 * Draws the refreshed signatures (null during an upgrade: they are
	 * drawn when served or by {@see HtmlRefresher}).
	 *
	 * @var SignatureService|null
	 */
	private ?SignatureService $service;

	/**
	 * @param SignatureRepository   $signatures Signature repository.
	 * @param TemplateRepository    $templates  Template repository.
	 * @param LinkedSignatures|null $linked     Refresher (built from the above when null).
	 * @param SignatureService|null $service    Draws the refreshed signatures.
	 */
	public function __construct( SignatureRepository $signatures, TemplateRepository $templates, ?LinkedSignatures $linked = null, ?SignatureService $service = null ) {
		$this->signatures = $signatures;
		$this->templates  = $templates;
		$this->linked     = $linked ?? new LinkedSignatures( $signatures, $templates );
		$this->service    = $service;
	}

	/**
	 * Hooks the cron batch handler and the template-deleted cleanup.
	 *
	 * @since 1.3.0
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( self::CRON_HOOK, [ $this, 'handle_event' ], 10, 1 );
		add_action( 'imgsig/template/deleted', [ $this, 'on_template_deleted' ], 10, 1 );
	}

	/**
	 * Batch event. The lock keeps WP-Cron and an open admin page
	 * ({@see BackgroundWork}) from refreshing the same rows twice.
	 *
	 * @since 1.4.0
	 *
	 * @param int|string $template_id Template id (cron passes the scheduled arg).
	 *
	 * @return void
	 */
	public function handle_event( $template_id = 0 ): void {
		BackgroundWork::guard(
			BackgroundWork::KIND_TEMPLATES,
			function () use ( $template_id ): void {
				$ran = WorkLock::run(
					self::LOCK,
					120,
					function () use ( $template_id ): void {
						$this->run_batch( $template_id );
					}
				);
				if ( ! $ran ) {
					// The lock is shared by every template: try this one again.
					$this->schedule_next( (int) $template_id );
				}
			}
		);
	}

	/**
	 * Progress of every run with signatures still to refresh and a chance
	 * of getting there (a run whose last batch got nowhere is over: those
	 * signatures are rebuilt when they are opened or deployed).
	 *
	 * @since 1.4.0
	 *
	 * @return array<int, array<string, mixed>> Template id => progress.
	 */
	public function unfinished(): array {
		$out = [];
		foreach ( (array) get_option( self::PROGRESS_OPTION, [] ) as $template_id => $run ) {
			if ( ! is_array( $run ) || ! empty( $run['finished_at'] ) || ! empty( $run['stalled'] ) ) {
				continue;
			}
			$progress = $this->progress( (int) $template_id );
			if ( null !== $progress && 'done' !== $progress['status'] ) {
				$out[ (int) $template_id ] = $progress;
			}
		}
		return $out;
	}

	/**
	 * Schedules the next batch of runs whose chain broke (killed PHP
	 * process, cleared cron list).
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function ensure_scheduled(): void {
		if ( WorkLock::is_held( self::LOCK ) ) {
			return;
		}
		foreach ( $this->unfinished() as $template_id => $progress ) {
			// Small templates are refreshed by the request that saved them:
			// leave a run that has just started alone.
			if ( strtotime( (string) $progress['started_at'] . ' UTC' ) < time() - 300 ) {
				$this->schedule_next( (int) $template_id );
			}
		}
	}

	/**
	 * Brings the signatures that follow `$template_id` onto its current
	 * design: right away when there are at most {@see BATCH_SIZE}, else in
	 * cron batches. Returns the progress record.
	 *
	 * Since 1.4.0 this only gets the work done ahead of time — a signature
	 * that is still behind is rebuilt when it is opened or deployed
	 * ({@see LinkedSignatures}) — so a missed cron run can't leave people
	 * on different designs.
	 *
	 * @since 1.3.0
	 *
	 * @param int $template_id Template that was updated.
	 * @param int $sync_limit  Most linked signatures refreshed in this request (up to {@see BATCH_SIZE}).
	 *
	 * @return array<string, mixed>
	 */
	public function propagate( int $template_id, int $sync_limit = self::BATCH_SIZE ): array {
		$this->linked->reset();
		$template = $this->templates->find( $template_id );
		$total    = null !== $template ? $this->signatures->count_behind_template( $template_id, $template->revision ) : 0;
		$this->save_run(
			$template_id,
			[
				'total'       => $total,
				'updated'     => 0,
				'started_at'  => gmdate( 'Y-m-d H:i:s' ),
				'finished_at' => null,
			]
		);

		if ( $total <= min( self::BATCH_SIZE, $sync_limit ) ) {
			return $this->run_batch( $template_id );
		}
		$this->schedule_next( $template_id );
		return (array) $this->progress( $template_id );
	}

	/**
	 * Propagates several templates at once (system templates refreshed by
	 * a plugin upgrade): synchronously while their linked signatures fit
	 * in one batch altogether, in the background beyond that.
	 *
	 * @since 1.3.2
	 *
	 * @param int[] $template_ids Templates that were updated.
	 *
	 * @return void
	 */
	public function propagate_many( array $template_ids ): void {
		$budget = self::BATCH_SIZE;
		foreach ( $template_ids as $template_id ) {
			$progress = $this->propagate( (int) $template_id, max( 0, $budget ) );
			$budget  -= (int) $progress['total'];
		}
	}

	/**
	 * Refreshes one batch (cron handler; also used for the synchronous
	 * case and by an open admin page when WP-Cron doesn't run). Safe to
	 * run twice at once: it asks the database which signatures are still
	 * behind, and each write is conditional.
	 *
	 * @since 1.3.0
	 *
	 * @param int|string $template_id Template id (cron passes the scheduled arg).
	 *
	 * @return array<string, mixed> The updated progress record.
	 */
	public function run_batch( $template_id ): array {
		$template_id = (int) $template_id;
		$template    = $this->templates->find( $template_id );
		$updated     = 0;
		$advanced    = 0;

		if ( null !== $template ) {
			$rows = $this->signatures->find_behind_template( $template_id, $template->revision, 0, self::BATCH_SIZE );
			foreach ( $rows as $signature ) {
				$before = $signature->revision;
				try {
					$current = null !== $this->service ? $this->service->current( $signature ) : $this->linked->ensure_current( $signature );
				} catch ( \Throwable $e ) {
					continue; // One bad row must not stop everyone else's update.
				}
				if ( $current->revision !== $before ) {
					++$updated;
				}
				if ( $current->template_revision >= $template->revision ) {
					++$advanced;
				}
			}
		}

		$run            = $this->run( $template_id );
		$run['updated'] = (int) ( $run['updated'] ?? 0 ) + $updated;
		$behind         = null !== $template ? $this->signatures->count_behind_template( $template_id, $template->revision ) : 0;
		if ( 0 === $behind && empty( $run['finished_at'] ) ) {
			$run['finished_at'] = gmdate( 'Y-m-d H:i:s' );
		}
		// A batch that got nowhere would repeat forever; those signatures are
		// rebuilt when they are opened or deployed.
		$run['stalled'] = $behind > 0 && 0 === $advanced;
		$this->save_run( $template_id, $run );

		if ( $behind > 0 && $advanced > 0 ) {
			$this->schedule_next( $template_id );
		}
		return (array) $this->progress( $template_id );
	}

	/**
	 * Progress of a template's last run, or null when none. Counted from
	 * the signatures themselves, not from stored numbers.
	 *
	 * @since 1.3.0
	 *
	 * @param int $template_id Template.
	 *
	 * @return array<string, mixed>|null
	 */
	public function progress( int $template_id ): ?array {
		$run = $this->run( $template_id );
		if ( [] === $run ) {
			return null;
		}
		$template = $this->templates->find( $template_id );
		$behind   = null !== $template ? $this->signatures->count_behind_template( $template_id, $template->revision ) : 0;
		$total    = max( (int) ( $run['total'] ?? 0 ), $behind );
		$done     = $total - $behind;

		return [
			'template_id' => $template_id,
			'status'      => 0 === $behind ? 'done' : ( $done > 0 ? 'running' : 'queued' ),
			'total'       => $total,
			'processed'   => $done,
			'updated'     => (int) ( $run['updated'] ?? 0 ),
			'started_at'  => $run['started_at'] ?? null,
			'finished_at' => 0 === $behind ? ( $run['finished_at'] ?? null ) : null,
		];
	}

	/**
	 * Templates with signatures still on an older design, with how many —
	 * for the status screen.
	 *
	 * @since 1.4.0
	 *
	 * @return array<int, int> Template id => signatures behind.
	 */
	public function pending(): array {
		$out = [];
		foreach ( array_keys( (array) get_option( self::PROGRESS_OPTION, [] ) ) as $template_id ) {
			$progress = $this->progress( (int) $template_id );
			if ( null !== $progress && 'done' !== $progress['status'] ) {
				$out[ (int) $template_id ] = $progress['total'] - $progress['processed'];
			}
		}
		return $out;
	}

	/**
	 * A deleted template can't be followed any more: its linked
	 * signatures keep their current design as detached copies.
	 *
	 * @since 1.3.0
	 *
	 * @param int|string $template_id Deleted template.
	 *
	 * @return void
	 */
	public function on_template_deleted( $template_id ): void {
		$template_id = (int) $template_id;
		$this->signatures->detach_all_from_template( $template_id );

		$all = get_option( self::PROGRESS_OPTION, [] );
		if ( is_array( $all ) && isset( $all[ $template_id ] ) ) {
			unset( $all[ $template_id ] );
			update_option( self::PROGRESS_OPTION, $all, false );
		}
		wp_clear_scheduled_hook( self::CRON_HOOK, [ $template_id ] );
	}

	/**
	 * Stored facts about a template's last run.
	 *
	 * @param int $template_id Template.
	 *
	 * @return array<string, mixed> Empty when none.
	 */
	private function run( int $template_id ): array {
		$all = get_option( self::PROGRESS_OPTION, [] );
		return is_array( $all ) && isset( $all[ $template_id ] ) && is_array( $all[ $template_id ] ) ? $all[ $template_id ] : [];
	}

	/**
	 * @param int                  $template_id Template.
	 * @param array<string, mixed> $run         Facts to store.
	 *
	 * @return void
	 */
	private function save_run( int $template_id, array $run ): void {
		$all = get_option( self::PROGRESS_OPTION, [] );
		$all = is_array( $all ) ? $all : [];

		$all[ $template_id ] = $run;
		update_option( self::PROGRESS_OPTION, $all, false );
	}

	/**
	 * Queues the next batch of a template's run.
	 *
	 * @param int $template_id Template.
	 *
	 * @return void
	 */
	private function schedule_next( int $template_id ): void {
		if ( false === wp_next_scheduled( self::CRON_HOOK, [ $template_id ] ) ) {
			wp_schedule_single_event( time(), self::CRON_HOOK, [ $template_id ] );
		}
	}
}
