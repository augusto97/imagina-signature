<?php
/**
 * Turns the plugin's own actions into activity log entries.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Deployment\Gmail\PushResult;
use ImaginaSignatures\Directory\Groups;
use ImaginaSignatures\Hooks\Actions;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;

defined( 'ABSPATH' ) || exit;

/**
 * Listens to the actions in {@see Actions} and writes who did what to
 * {@see ActivityLog}: names, counts and which settings changed — never
 * signature content, credentials, keys, or links that carry a token.
 *
 * What a person does to their own signature is not logged; the log is
 * about what one person does to others, or to everyone.
 *
 * @since 1.4.0
 */
final class ActivityRecorder {

	/**
	 * Repeated events by the same person on the same object within this
	 * many seconds become one entry.
	 */
	private const WINDOW = 600;

	/**
	 * A task that keeps failing is logged once per hour.
	 */
	private const FAILURE_WINDOW = 3600;

	/**
	 * @var SignatureRepository
	 */
	private SignatureRepository $signatures;

	/**
	 * @var TemplateRepository
	 */
	private TemplateRepository $templates;

	/**
	 * Owner and name of signatures about to be deleted, by id.
	 *
	 * @var array<int, array{0: int, 1: string}>
	 */
	private array $deleting = [];

	/**
	 * Gmail push outcomes of this request, by the person who asked.
	 *
	 * @var array<int, array{counts: array<string, int>, reasons: array<string, int>, users: array<int, true>}>
	 */
	private array $pushes = [];

	/**
	 * @param SignatureRepository $signatures Signatures (owner of a trashed one).
	 * @param TemplateRepository  $templates  Templates (names).
	 */
	public function __construct( SignatureRepository $signatures, TemplateRepository $templates ) {
		$this->signatures = $signatures;
		$this->templates  = $templates;
	}

	/**
	 * Hooks the listeners.
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function register(): void {
		// Signatures.
		add_action( 'imgsig/signature/edited_on_behalf', [ $this, 'on_edited_on_behalf' ], 10, 2 );
		add_action( 'imgsig/signature/before_delete', [ $this, 'before_signature_deleted' ] );
		foreach ( [ 'trashed', 'restored', 'deleted' ] as $event ) {
			add_action(
				'imgsig/signature/' . $event,
				function ( $signature ) use ( $event ): void {
					$this->on_signature_event( $event, $signature );
				}
			);
			add_action(
				'imgsig/template/' . $event,
				function ( $template, $existing = null ) use ( $event ): void {
					$this->on_template_event( $event, $template, $existing );
				},
				10,
				2
			);
		}

		// Templates.
		add_action(
			'imgsig/template/created',
			function ( $template ): void {
				$this->on_template_event( 'created', $template );
			}
		);
		add_action( Actions::TEMPLATE_UPDATED, [ $this, 'on_template_updated' ], 10, 2 );
		add_action( 'imgsig/template/assigned', [ $this, 'on_template_assigned' ], 10, 4 );

		// Settings.
		add_action( Actions::SITE_SETTINGS_CHANGED, [ $this, 'on_site_settings_changed' ] );
		add_action( Actions::STORAGE_CONFIG_SAVED, [ $this, 'on_storage_saved' ], 10, 2 );
		add_action( Actions::FRONTEND_ACCESS_CHANGED, [ $this, 'on_frontend_changed' ], 10, 2 );
		add_action( 'imgsig/profile/fields_changed', [ $this, 'on_profile_fields_changed' ] );

		// Deployment.
		add_action( Actions::GMAIL_SETTINGS_CHANGED, [ $this, 'on_gmail_settings_changed' ], 10, 2 );
		add_action( 'imgsig/gmail/push_completed', [ $this, 'on_gmail_push' ] );
		add_action( Actions::OUTLOOK_TOGGLED, [ $this, 'on_outlook_toggled' ] );
		add_action( 'imgsig/outlook/key_regenerated', [ $this, 'on_outlook_key' ] );
		add_action( Actions::DEPLOY_ADDRESS_HELD, [ $this, 'on_address_held' ] );
		add_action( Actions::DEPLOY_ADDRESS_APPROVED, [ $this, 'on_address_approved' ] );
		add_action( 'imgsig/install/invitations_finished', [ $this, 'on_invitations_finished' ] );

		// People.
		add_action( 'imgsig/group/saved', [ $this, 'on_group_saved' ], 10, 2 );
		add_action( 'imgsig/group/deleted', [ $this, 'on_group_deleted' ], 10, 2 );
		add_action( 'imgsig/group/members_changed', [ $this, 'on_group_members_changed' ], 10, 3 );
		add_action( Actions::PROFILES_IMPORTED, [ $this, 'on_profiles_imported' ] );

		add_action( Actions::BACKGROUND_FAILED, [ $this, 'on_background_failed' ] );
	}

	/**
	 * @param mixed $signature Saved signature.
	 * @param mixed $editor_id Who saved it.
	 *
	 * @return void
	 */
	public function on_edited_on_behalf( $signature, $editor_id = 0 ): void {
		if ( ! $signature instanceof Signature ) {
			return;
		}
		ActivityLog::record_merged(
			'signature.edited_on_behalf',
			[
				'object_type' => 'signature',
				'object_id'   => $signature->id,
				'subject_id'  => $signature->user_id,
				'actor_id'    => (int) $editor_id,
				'context'     => [ 'name' => $signature->name ],
			],
			self::WINDOW
		);
	}

	/**
	 * @param mixed $signature Signature about to be deleted.
	 *
	 * @return void
	 */
	public function before_signature_deleted( $signature ): void {
		if ( $signature instanceof Signature ) {
			$this->deleting[ $signature->id ] = [ $signature->user_id, $signature->name ];
		}
	}

	/**
	 * Trashed / restored / deleted by someone other than the owner.
	 *
	 * @param string $event     `trashed` | `restored` | `deleted`.
	 * @param mixed  $signature Signature, or its id.
	 *
	 * @return void
	 */
	private function on_signature_event( string $event, $signature ): void {
		$id    = $signature instanceof Signature ? $signature->id : ( is_numeric( $signature ) ? (int) $signature : 0 );
		$actor = get_current_user_id();
		if ( $id <= 0 || $actor <= 0 ) {
			return; // The trash emptying itself is not news.
		}

		if ( isset( $this->deleting[ $id ] ) ) {
			list( $owner, $name ) = $this->deleting[ $id ];
			unset( $this->deleting[ $id ] );
		} else {
			$row   = $signature instanceof Signature ? $signature : $this->signatures->find( $id );
			$owner = null !== $row ? $row->user_id : 0;
			$name  = null !== $row ? $row->name : '';
		}
		if ( 0 === $owner || $owner === $actor ) {
			return;
		}

		ActivityLog::record(
			'signature.' . $event,
			[
				'object_type' => 'signature',
				'object_id'   => $id,
				'subject_id'  => $owner,
				'context'     => [ 'name' => $name ],
			]
		);
	}

	/**
	 * Created / trashed / restored / deleted.
	 *
	 * @param string $event    Event.
	 * @param mixed  $template Template, or its id.
	 * @param mixed  $existing Template as it was, when only the id is left.
	 *
	 * @return void
	 */
	private function on_template_event( string $event, $template, $existing = null ): void {
		if ( ! $template instanceof Template && $existing instanceof Template ) {
			$template = $existing;
		}
		$id = $template instanceof Template ? $template->id : ( is_numeric( $template ) ? (int) $template : 0 );
		if ( $id <= 0 || get_current_user_id() <= 0 ) {
			return;
		}
		ActivityLog::record(
			'template.' . $event,
			[
				'object_type' => 'template',
				'object_id'   => $id,
				'context'     => [ 'name' => $template instanceof Template ? $template->name : $this->template_name( $id ) ],
			]
		);
	}

	/**
	 * @param mixed $updated  Template as saved.
	 * @param mixed $previous Template before.
	 *
	 * @return void
	 */
	public function on_template_updated( $updated, $previous = null ): void {
		if ( ! $updated instanceof Template || ! $previous instanceof Template ) {
			return;
		}
		$design = $updated->json_content !== $previous->json_content;
		if ( ! $design
			&& $updated->name === $previous->name
			&& $updated->category === $previous->category
			&& $updated->description === $previous->description
			&& $updated->visible_to_roles === $previous->visible_to_roles
		) {
			return;
		}
		ActivityLog::record_merged(
			$design ? 'template.design_changed' : 'template.updated',
			[
				'object_type' => 'template',
				'object_id'   => $updated->id,
				'context'     => [ 'name' => $updated->name ],
			],
			self::WINDOW
		);
	}

	/**
	 * @param mixed $template_id Template.
	 * @param mixed $user_ids    People of this chunk.
	 * @param mixed $mode        `linked` or `copy`.
	 * @param mixed $result      Counters of this chunk.
	 *
	 * @return void
	 */
	public function on_template_assigned( $template_id, $user_ids = [], $mode = '', $result = [] ): void {
		$result = (array) $result;
		$ids    = (array) $user_ids;
		ActivityLog::record_merged(
			'template.assigned',
			[
				'object_type' => 'template',
				'object_id'   => (int) $template_id,
				'subject_id'  => 1 === count( $ids ) ? (int) reset( $ids ) : 0,
				'context'     => [
					'name'    => $this->template_name( (int) $template_id ),
					'mode'    => (string) $mode,
					'done'    => (int) ( $result['created'] ?? 0 ) + (int) ( $result['updated'] ?? 0 ),
					'skipped' => (int) ( $result['skipped'] ?? 0 ),
					'failed'  => (int) ( $result['failed'] ?? 0 ),
				],
			],
			self::WINDOW,
			[ self::class, 'add_up' ]
		);
	}

	/**
	 * @param mixed $changed Keys: `compliance_footer`, `banner_campaigns`, `brand_kit`.
	 *
	 * @return void
	 */
	public function on_site_settings_changed( $changed ): void {
		foreach ( array_intersect( [ 'brand_kit', 'compliance_footer', 'banner_campaigns' ], (array) $changed ) as $setting ) {
			ActivityLog::record_merged( 'settings.' . $setting, [ 'object_type' => 'settings' ], self::WINDOW );
		}
	}

	/**
	 * @param mixed $driver   Driver now active.
	 * @param mixed $previous Driver before.
	 *
	 * @return void
	 */
	public function on_storage_saved( $driver, $previous = '' ): void {
		ActivityLog::record(
			'settings.storage',
			[
				'object_type' => 'settings',
				'context'     => [
					'from' => (string) $previous,
					'to'   => (string) $driver,
				],
			]
		);
	}

	/**
	 * @param mixed $before Before.
	 * @param mixed $after  After.
	 *
	 * @return void
	 */
	public function on_frontend_changed( $before, $after = [] ): void {
		$before  = (array) $before;
		$after   = (array) $after;
		$changed = array_values(
			array_filter(
				[ 'enabled', 'slug', 'roles' ],
				static function ( string $key ) use ( $before, $after ): bool {
					return ( $before[ $key ] ?? null ) !== ( $after[ $key ] ?? null );
				}
			)
		);
		ActivityLog::record(
			'settings.frontend_access',
			[
				'object_type' => 'settings',
				'context'     => [
					'changed' => $changed,
					'enabled' => ! empty( $after['enabled'] ),
				],
			]
		);
	}

	/**
	 * @return void
	 */
	public function on_profile_fields_changed(): void {
		ActivityLog::record_merged( 'settings.profile_fields', [ 'object_type' => 'settings' ], self::WINDOW );
	}

	/**
	 * @param mixed $before Public view before.
	 * @param mixed $after  Public view after.
	 *
	 * @return void
	 */
	public function on_gmail_settings_changed( $before, $after = [] ): void {
		$before = (array) $before;
		$after  = (array) $after;
		$was    = ! empty( $before['configured'] );
		$is     = ! empty( $after['configured'] );

		$action = 'gmail.settings_changed';
		if ( $is && ( ! $was || ( $before['client_email'] ?? '' ) !== ( $after['client_email'] ?? '' ) ) ) {
			$action = 'gmail.connected';
		} elseif ( $was && ! $is ) {
			$action = 'gmail.disconnected';
		}

		ActivityLog::record(
			$action,
			[
				'object_type' => 'gmail',
				'context'     => 'gmail.settings_changed' === $action
					? [
						'changed' => array_values(
							array_filter(
								[ 'key_fingerprint', 'domains', 'auto_push', 'daily_sync', 'push_aliases' ],
								static function ( string $key ) use ( $before, $after ): bool {
									return ( $before[ $key ] ?? null ) !== ( $after[ $key ] ?? null );
								}
							)
						),
					]
					: [],
			]
		);
	}

	/**
	 * Counts one push; {@see flush_pushes()} writes the batch.
	 *
	 * @param mixed $result Outcome.
	 *
	 * @return void
	 */
	public function on_gmail_push( $result ): void {
		if ( ! $result instanceof PushResult ) {
			return;
		}
		if ( empty( $this->pushes ) ) {
			add_action( 'shutdown', [ $this, 'flush_pushes' ] );
		}

		$actor = get_current_user_id();
		$batch = $this->pushes[ $actor ] ?? [
			'counts'  => [
				'pushed'  => 0,
				'failed'  => 0,
				'skipped' => 0,
			],
			'reasons' => [],
			'users'   => [],
		];

		if ( PushResult::PUSHED === $result->status ) {
			++$batch['counts']['pushed'];
		} elseif ( $result->attempted() ) {
			++$batch['counts']['failed'];
			$reason                      = null !== $result->exception ? $result->exception->reason() : $result->status;
			$batch['reasons'][ $reason ] = ( $batch['reasons'][ $reason ] ?? 0 ) + 1;
		} elseif ( PushResult::UP_TO_DATE !== $result->status ) {
			++$batch['counts']['skipped'];
			$batch['reasons'][ $result->status ] = ( $batch['reasons'][ $result->status ] ?? 0 ) + 1;
		} else {
			return;
		}
		$batch['users'][ $result->user_id ] = true;
		$this->pushes[ $actor ]             = $batch;
	}

	/**
	 * Writes the pushes counted in this request.
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function flush_pushes(): void {
		$pushes       = $this->pushes;
		$this->pushes = [];
		foreach ( $pushes as $actor => $batch ) {
			ActivityLog::record_merged(
				'gmail.pushed',
				[
					'object_type' => 'gmail',
					'actor_id'    => $actor,
					'subject_id'  => 1 === count( $batch['users'] ) ? (int) key( $batch['users'] ) : 0,
					'context'     => $batch['counts'] + [ 'reasons' => $batch['reasons'] ],
				],
				self::WINDOW,
				[ self::class, 'add_up' ]
			);
		}
	}

	/**
	 * @param mixed $enabled New state.
	 *
	 * @return void
	 */
	public function on_outlook_toggled( $enabled ): void {
		ActivityLog::record( $enabled ? 'outlook.enabled' : 'outlook.disabled', [ 'object_type' => 'outlook' ] );
	}

	/**
	 * @return void
	 */
	public function on_outlook_key(): void {
		ActivityLog::record( 'outlook.key_regenerated', [ 'object_type' => 'outlook' ] );
	}

	/**
	 * The addresses themselves are not stored: the Team page shows them
	 * while they wait for approval.
	 *
	 * @param mixed $user_id User.
	 *
	 * @return void
	 */
	public function on_address_held( $user_id ): void {
		ActivityLog::record(
			'address.held',
			[
				'object_type' => 'user',
				'object_id'   => (int) $user_id,
				'subject_id'  => (int) $user_id,
				// A self-registration has nobody signed in yet.
				'actor_id'    => get_current_user_id() > 0 ? get_current_user_id() : (int) $user_id,
			]
		);
	}

	/**
	 * @param mixed $user_id User.
	 *
	 * @return void
	 */
	public function on_address_approved( $user_id ): void {
		ActivityLog::record(
			'address.approved',
			[
				'object_type' => 'user',
				'object_id'   => (int) $user_id,
				'subject_id'  => (int) $user_id,
			]
		);
	}

	/**
	 * @param mixed $progress Final progress of the run.
	 *
	 * @return void
	 */
	public function on_invitations_finished( $progress ): void {
		$progress = (array) $progress;
		$reasons  = [];
		foreach ( (array) ( $progress['report'] ?? [] ) as $row ) {
			$reason             = (string) ( $row['reason'] ?? '' );
			$reasons[ $reason ] = ( $reasons[ $reason ] ?? 0 ) + 1;
		}
		ActivityLog::record(
			'reminder' === ( $progress['kind'] ?? '' ) ? 'invitations.reminders_sent' : 'invitations.sent',
			[
				'object_type' => 'invitations',
				'actor_id'    => (int) ( $progress['created_by'] ?? 0 ),
				'context'     => [
					'sent'      => (int) ( $progress['sent'] ?? 0 ),
					'skipped'   => (int) ( $progress['skipped'] ?? 0 ),
					'failed'    => (int) ( $progress['failed'] ?? 0 ),
					'reasons'   => $reasons,
					'cancelled' => 'cancelled' === ( $progress['status'] ?? '' ),
				],
			]
		);
	}

	/**
	 * @param mixed $group_id Group.
	 * @param mixed $event    `created` | `updated`.
	 *
	 * @return void
	 */
	public function on_group_saved( $group_id, $event = 'updated' ): void {
		ActivityLog::record_merged(
			'created' === $event ? 'group.created' : 'group.updated',
			[
				'object_type' => 'group',
				'object_id'   => (int) $group_id,
				'context'     => [ 'name' => self::group_name( (int) $group_id ) ],
			],
			self::WINDOW
		);
	}

	/**
	 * @param mixed $group_id Group.
	 * @param mixed $name     Its name.
	 *
	 * @return void
	 */
	public function on_group_deleted( $group_id, $name = '' ): void {
		ActivityLog::record(
			'group.deleted',
			[
				'object_type' => 'group',
				'object_id'   => (int) $group_id,
				'context'     => [ 'name' => (string) $name ],
			]
		);
	}

	/**
	 * @param mixed $group_id Group.
	 * @param mixed $added    Users added.
	 * @param mixed $removed  Users removed.
	 *
	 * @return void
	 */
	public function on_group_members_changed( $group_id, $added = [], $removed = [] ): void {
		$people = array_merge( (array) $added, (array) $removed );
		ActivityLog::record_merged(
			'group.members_changed',
			[
				'object_type' => 'group',
				'object_id'   => (int) $group_id,
				'subject_id'  => 1 === count( $people ) ? (int) $people[0] : 0,
				'context'     => [
					'name'    => self::group_name( (int) $group_id ),
					'added'   => count( (array) $added ),
					'removed' => count( (array) $removed ),
				],
			],
			self::WINDOW,
			[ self::class, 'add_up' ]
		);
	}

	/**
	 * @param mixed $result Counters of one imported chunk.
	 *
	 * @return void
	 */
	public function on_profiles_imported( $result ): void {
		$result = (array) $result;
		ActivityLog::record_merged(
			'profile.imported',
			[
				'object_type' => 'profile',
				'context'     => [
					'rows'    => (int) ( $result['rows'] ?? 0 ),
					'updated' => (int) ( $result['users_changed'] ?? 0 ),
					'created' => (int) ( $result['created'] ?? 0 ),
				],
			],
			self::WINDOW,
			[ self::class, 'add_up' ]
		);
	}

	/**
	 * The technical message stays on the Status page, for those who can
	 * read it: it may name database users or paths.
	 *
	 * @param mixed $task Task.
	 *
	 * @return void
	 */
	public function on_background_failed( $task ): void {
		ActivityLog::record_merged(
			'background.failed',
			[
				'object_type' => 'background',
				'object_id'   => (int) hexdec( substr( md5( (string) $task ), 0, 7 ) ),
				'actor_id'    => 0,
				'context'     => [ 'task' => sanitize_key( (string) $task ) ],
			],
			self::FAILURE_WINDOW
		);
	}

	/**
	 * Merges two contexts: numbers are added (also inside lists of
	 * reasons), the rest is taken from the newest.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $stored Stored context.
	 * @param array<string, mixed> $next   New context.
	 *
	 * @return array<string, mixed>
	 */
	public static function add_up( array $stored, array $next ): array {
		foreach ( $next as $key => $value ) {
			if ( is_int( $value ) ) {
				$stored[ $key ] = (int) ( $stored[ $key ] ?? 0 ) + $value;
			} elseif ( is_array( $value ) ) {
				$stored[ $key ] = self::add_up( (array) ( $stored[ $key ] ?? [] ), $value );
			} else {
				$stored[ $key ] = $value;
			}
		}
		return $stored;
	}

	/**
	 * @param int $template_id Template.
	 *
	 * @return string
	 */
	private function template_name( int $template_id ): string {
		return $this->templates->names_by_ids( [ $template_id ] )[ $template_id ] ?? '';
	}

	/**
	 * @param int $group_id Group.
	 *
	 * @return string
	 */
	private static function group_name( int $group_id ): string {
		$group = Groups::get( $group_id );
		return is_array( $group ) ? (string) $group['name'] : '';
	}
}
