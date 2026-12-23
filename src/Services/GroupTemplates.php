<?php
/**
 * Gives a group's template to its members.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Core\BackgroundWork;
use ImaginaSignatures\Core\WorkLock;
use ImaginaSignatures\Directory\Groups;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Setup\CapabilitiesInstaller;

defined( 'ABSPATH' ) || exit;

/**
 * A group can have a template (Groups → edit). Whoever joins the group
 * gets a signature linked to it, and so do its current members when the
 * administrator asks for it while choosing the template.
 *
 * It happens in the background, a few people per event, and nobody loses
 * anything:
 *
 *  - Someone who redesigned their signature from this template keeps it.
 *  - The new signature becomes a person's main one only when they had no
 *    finished one, or theirs came from the group's previous template or
 *    from a group they have left ({@see becomes_main()}).
 *
 * Leaving a group changes nothing: the signature stays until the next
 * group's one replaces it.
 *
 * @since 1.5.0
 */
final class GroupTemplates {

	/**
	 * Args: group id, the group's previous template (0 = none), people.
	 */
	public const CRON_HOOK = 'imgsig_group_template';

	/** People per event. */
	private const CHUNK = 25;

	private const LOCK = 'group_templates';

	/** Lifetime of the lock, in seconds. */
	private const LOCK_TTL = 300;

	/** How long one event works, in seconds. */
	private const TIME_BUDGET = 15.0;

	/** When an event that was cut short is tried again, in seconds. */
	private const RETRY = 600;

	/**
	 * People who joined each group during this request.
	 *
	 * @var array<int, array<int, int>>
	 */
	private array $joined = [];

	/**
	 * @var TemplateAssignmentService
	 */
	private TemplateAssignmentService $assignment;

	/**
	 * @var TemplateRepository
	 */
	private TemplateRepository $templates;

	/**
	 * @var SignatureRepository
	 */
	private SignatureRepository $signatures;

	/**
	 * @var SignatureService
	 */
	private SignatureService $service;

	/**
	 * @since 1.5.0
	 *
	 * @param TemplateAssignmentService $assignment Creates the signatures.
	 * @param TemplateRepository        $templates  Templates.
	 * @param SignatureRepository       $signatures Signatures.
	 * @param SignatureService          $service    Main signatures.
	 */
	public function __construct( TemplateAssignmentService $assignment, TemplateRepository $templates, SignatureRepository $signatures, SignatureService $service ) {
		$this->assignment = $assignment;
		$this->templates  = $templates;
		$this->signatures = $signatures;
		$this->service    = $service;
	}

	/**
	 * Hooks.
	 *
	 * @since 1.5.0
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'imgsig/group/members_changed', [ $this, 'on_members_changed' ], 10, 2 );
		add_action( self::CRON_HOOK, [ $this, 'handle_event' ], 10, 3 );
	}

	/**
	 * Remembers who joined. An import adds people one by one: they are
	 * scheduled together when the request ends.
	 *
	 * @since 1.5.0
	 *
	 * @param mixed $group_id Group.
	 * @param mixed $added    Users added.
	 *
	 * @return void
	 */
	public function on_members_changed( $group_id, $added = [] ): void {
		$added = array_filter( array_map( 'intval', (array) $added ) );
		if ( [] === $added ) {
			return;
		}
		if ( [] === $this->joined ) {
			add_action( 'shutdown', [ $this, 'schedule_joined' ], 5 );
		}
		foreach ( $added as $user_id ) {
			$this->joined[ (int) $group_id ][ $user_id ] = $user_id;
		}
	}

	/**
	 * Schedules the people who joined a group with a template.
	 *
	 * @since 1.5.0
	 *
	 * @return void
	 */
	public function schedule_joined(): void {
		$joined       = $this->joined;
		$this->joined = [];
		foreach ( $joined as $group_id => $user_ids ) {
			$this->give( $group_id, $user_ids );
		}
	}

	/**
	 * Schedules giving the group's template to these people.
	 *
	 * @since 1.5.0
	 *
	 * @param int   $group_id          Group.
	 * @param int[] $user_ids          People.
	 * @param int   $previous_template The template the group had until now (0 = none).
	 *
	 * @return int How many people were scheduled.
	 */
	public function give( int $group_id, array $user_ids, int $previous_template = 0 ): int {
		$user_ids = array_values( array_unique( array_filter( array_map( 'intval', $user_ids ) ) ) );
		if ( [] === $user_ids || null === $this->template_of( $group_id ) ) {
			return 0;
		}
		sort( $user_ids );
		foreach ( array_chunk( $user_ids, self::CHUNK ) as $chunk ) {
			self::schedule( time(), $group_id, $previous_template, $chunk );
		}
		return count( $user_ids );
	}

	/**
	 * `imgsig_group_template` event.
	 *
	 * @since 1.5.0
	 *
	 * @param mixed $group_id          Group.
	 * @param mixed $previous_template The template it had before.
	 * @param mixed $user_ids          People.
	 *
	 * @return void
	 */
	public function handle_event( $group_id = 0, $previous_template = 0, $user_ids = [] ): void {
		$group_id = (int) $group_id;
		$previous = (int) $previous_template;
		$people   = array_values( array_map( 'intval', (array) $user_ids ) );

		// If the process dies halfway, the same people come back later;
		// whoever has the template by then is skipped.
		$retry = time() + self::RETRY;
		self::schedule( $retry, $group_id, $previous, $people );

		$left = $people;
		$ok   = BackgroundWork::guard(
			BackgroundWork::KIND_GROUPS,
			function () use ( $group_id, $previous, $people, &$left ): void {
				WorkLock::run(
					self::LOCK,
					self::LOCK_TTL,
					function () use ( $group_id, $previous, $people, &$left ): void {
						$left = $this->run( $group_id, $previous, $people );
					}
				);
			}
		);

		if ( $ok && $left !== $people ) {
			wp_unschedule_event( $retry, self::CRON_HOOK, [ $group_id, $previous, $people ] );
			if ( [] !== $left ) {
				self::schedule( time(), $group_id, $previous, $left );
			}
		}
	}

	/**
	 * Gives the template to as many people as fit in the time.
	 *
	 * @since 1.5.0
	 *
	 * @param int   $group_id Group.
	 * @param int   $previous The template it had before.
	 * @param int[] $people   People.
	 *
	 * @return int[] Who is left.
	 */
	public function run( int $group_id, int $previous, array $people ): array {
		$template = $this->template_of( $group_id );
		if ( null === $template ) {
			return [];
		}
		$members = array_flip( Groups::members( $group_id ) );
		$holders = [];
		foreach ( Groups::all() as $group ) {
			$holders[ (int) $group['template_id'] ][] = (int) $group['id'];
		}
		$deadline = BackgroundWork::deadline( self::TIME_BUDGET );

		foreach ( $people as $position => $user_id ) {
			if ( $position > 0 && microtime( true ) >= $deadline ) {
				return array_slice( $people, $position );
			}
			if ( ! isset( $members[ $user_id ] ) || ! user_can( $user_id, CapabilitiesInstaller::CAP_USE ) ) {
				continue;
			}
			$existing = $this->signatures->find_latest_by_user_and_template( $user_id, $template->id );
			if ( null !== $existing && ! $existing->is_linked() ) {
				continue;
			}
			$this->assignment->assign(
				$template,
				[
					'user_ids'     => [ $user_id ],
					'mode'         => TemplateAssignmentService::MODE_LINKED,
					'make_primary' => $this->becomes_main( $user_id, $template->id, $previous, $holders ),
				]
			);
		}
		return [];
	}

	/**
	 * Whether the group's signature should be this person's main one:
	 * they have no finished signature, or the company gave them the
	 * current one through this group (its previous template) or through a
	 * group they no longer belong to.
	 *
	 * @param int               $user_id     Person.
	 * @param int               $template_id The group's template.
	 * @param int               $previous    The template the group had before.
	 * @param array<int, int[]> $holders     Groups that have each template.
	 *
	 * @return bool
	 */
	private function becomes_main( int $user_id, int $template_id, int $previous, array $holders ): bool {
		$main = $this->service->primary_for_user( $user_id );
		if ( null === $main || ! $main->is_ready() ) {
			return true;
		}
		$current = (int) $main->template_id;
		if ( ! $main->is_linked() || $current === $template_id ) {
			return false;
		}
		if ( $current === $previous ) {
			return true;
		}
		return isset( $holders[ $current ] ) && [] === array_intersect( $holders[ $current ], Groups::for_user( $user_id ) );
	}

	/**
	 * People waiting, and since when.
	 *
	 * @since 1.5.0
	 *
	 * @return array{pending: int, since: int} `since`: Unix time (0 = nobody).
	 */
	public static function waiting(): array {
		$people = [];
		$since  = 0;
		$cron   = _get_cron_array();
		foreach ( is_array( $cron ) ? $cron : [] as $timestamp => $hooks ) {
			foreach ( (array) ( $hooks[ self::CRON_HOOK ] ?? [] ) as $event ) {
				// A template changed twice schedules the same people twice.
				foreach ( (array) ( $event['args'][2] ?? [] ) as $user_id ) {
					$people[ (int) ( $event['args'][0] ?? 0 ) . ':' . (int) $user_id ] = true;
				}
				$since = 0 === $since ? (int) $timestamp : min( $since, (int) $timestamp );
			}
		}
		return [
			'pending' => count( $people ),
			'since'   => $since,
		];
	}

	/**
	 * The group's template, if it has one that can be used.
	 *
	 * @param int $group_id Group.
	 *
	 * @return Template|null
	 */
	private function template_of( int $group_id ): ?Template {
		$group = Groups::get( $group_id );
		$id    = (int) ( $group['template_id'] ?? 0 );
		return $id > 0 ? $this->templates->find( $id ) : null;
	}

	/**
	 * @param int   $at       Unix time.
	 * @param int   $group_id Group.
	 * @param int   $previous The template it had before.
	 * @param int[] $people   People.
	 *
	 * @return void
	 */
	private static function schedule( int $at, int $group_id, int $previous, array $people ): void {
		wp_schedule_single_event( $at, self::CRON_HOOK, [ $group_id, $previous, $people ] );
	}
}
