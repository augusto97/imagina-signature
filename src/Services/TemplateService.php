<?php
/**
 * Template service.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Exceptions\ConflictException;
use ImaginaSignatures\Exceptions\ValidationException;
use ImaginaSignatures\Hooks\Actions;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Setup\DefaultTemplatesSeeder;

defined( 'ABSPATH' ) || exit;

/**
 * Domain operations on templates.
 *
 * Templates are global, so there's no ownership layer — only an admin
 * capability check (enforced at the controller level). The service
 * still owns:
 *
 *  - Slug uniqueness checks before insert (the DB has a UNIQUE
 *    constraint, but catching the duplicate up here gives a typed
 *    error the REST layer can render as a clean 400).
 *  - Refusal to delete `is_system = 1` rows (seeded defaults must
 *    survive plugin updates).
 *
 * @since 1.0.0
 */
final class TemplateService {

	/**
	 * @var TemplateRepository
	 */
	private TemplateRepository $repo;

	/**
	 * @var JsonSchemaValidator
	 */
	private JsonSchemaValidator $validator;

	/**
	 * @var SchemaSanitizer
	 */
	private SchemaSanitizer $sanitizer;

	/**
	 * Notes produced by the sanitizer during the last create / update.
	 *
	 * @var array<int, array{path: string, message: string}>
	 */
	private array $last_notes = [];

	/**
	 * Version history (1.4.0). Null keeps none (unit tests of other flows).
	 *
	 * @var VersionHistory|null
	 */
	private ?VersionHistory $history;

	/**
	 * Attempts to apply a save that isn't based on a known revision while
	 * others are saving too.
	 */
	private const MAX_ATTEMPTS = 3;

	/**
	 * Templates are kses'd exactly like signatures — even for admins
	 * with `unfiltered_html` — because every user who applies a
	 * template inherits its content.
	 *
	 * @param TemplateRepository   $repo      Template repository.
	 * @param JsonSchemaValidator  $validator Schema validator.
	 * @param SchemaSanitizer|null $sanitizer Recursive schema sanitizer (defaults to a fresh one).
	 * @param VersionHistory|null  $history   Version history (1.4.0).
	 */
	public function __construct( TemplateRepository $repo, JsonSchemaValidator $validator, ?SchemaSanitizer $sanitizer = null, ?VersionHistory $history = null ) {
		$this->repo      = $repo;
		$this->validator = $validator;
		$this->sanitizer = $sanitizer ?? new SchemaSanitizer( new HtmlSanitizer() );
		$this->history   = $history;
	}

	/**
	 * Returns the sanitisation notes from the last create / update.
	 *
	 * @since 1.0.40
	 *
	 * @return array<int, array{path: string, message: string}>
	 */
	public function last_sanitization_notes(): array {
		return $this->last_notes;
	}

	/**
	 * Creates a new template.
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $data Field map.
	 *
	 * @return Template
	 *
	 * @throws ValidationException On schema or uniqueness failure.
	 */
	public function create( array $data ): Template {
		$prepared = $this->prepare_for_save( $data );

		if ( null !== $this->repo->find_by_slug( (string) $prepared['slug'] ) ) {
			throw new ValidationException(
				__( 'Slug already exists.', 'imagina-signatures' ),
				[
					[
						'path'    => 'slug',
						'message' => __( 'A template with this slug already exists.', 'imagina-signatures' ),
					],
				]
			);
		}

		$template = $this->repo->insert( $prepared );

		do_action( 'imgsig/template/created', $template );

		return $template;
	}

	/**
	 * Updates an existing template.
	 *
	 * @since 1.0.0
	 *
	 * With `expected_revision` (1.4.0), a new design is only written while
	 * the stored one is still that version; otherwise the caller gets a
	 * {@see ConflictException}. Every design that is replaced goes to the
	 * history. Metadata never conflicts.
	 *
	 * @param int                  $template_id Primary key.
	 * @param array<string, mixed> $changes     Partial field map, plus `expected_revision` (1.4.0).
	 *
	 * @return Template
	 *
	 * @throws ValidationException When the source row is missing or the
	 *                             new payload fails schema validation.
	 * @throws ConflictException   When the design changed since `expected_revision` (1.4.0).
	 */
	public function update( int $template_id, array $changes ): Template {
		$expected  = isset( $changes['expected_revision'] ) ? (int) $changes['expected_revision'] : 0;
		$sanitized = null;

		for ( $attempt = 1; ; $attempt++ ) {
			$existing   = $this->find_existing( $template_id );
			$sanitized  = $sanitized ?? $this->prepare_for_save( $changes );
			$prepared   = $this->apply_save_rules( $existing, $sanitized );
			$new_design = array_key_exists( 'json_content', $prepared )
				&& ! VersionHistory::same_design( (string) $prepared['json_content'], $existing->json_content );

			if ( ! $new_design ) {
				unset( $prepared['json_content'], $prepared['schema_version'] );
			} elseif ( $expected > 0 && $expected !== $existing->revision ) {
				throw $this->conflict( $existing );
			}

			$updated = $this->repo->update( $template_id, $prepared, $new_design ? $existing->revision : null );
			if ( null !== $updated ) {
				break;
			}
			// Someone else saved (or deleted it) since: look again.
			if ( $attempt >= self::MAX_ATTEMPTS ) {
				throw $this->conflict( $existing );
			}
		}

		if ( $new_design && null !== $this->history ) {
			$this->history->record( VersionHistory::TEMPLATE, $existing->id, $existing->name, $existing->json_content, $existing->revision, true );
		}

		/**
		 * Fires after a template was saved.
		 *
		 * @since 1.4.0
		 *
		 * @param Template $updated  The template as saved.
		 * @param Template $previous The template before.
		 */
		do_action( Actions::TEMPLATE_UPDATED, $updated, $existing );

		return $updated;
	}

	/**
	 * Puts a stored version of the design back. The replaced one goes to
	 * the history, so restoring can itself be undone.
	 *
	 * @since 1.4.0
	 *
	 * @param int    $template_id Primary key.
	 * @param string $json        Stored content of the version.
	 *
	 * @return Template
	 *
	 * @throws ValidationException When the template is missing or the version can't be used any more.
	 */
	public function restore_version( int $template_id, string $json ): Template {
		return $this->update( $template_id, [ 'json_content' => $json ] );
	}

	/**
	 * The template, or the "not found" error.
	 *
	 * @param int  $template_id  Primary key.
	 * @param bool $with_trashed Also when it is in the trash.
	 *
	 * @return Template
	 *
	 * @throws ValidationException When there is no such template.
	 */
	private function find_existing( int $template_id, bool $with_trashed = false ): Template {
		$existing = $this->repo->find( $template_id, $with_trashed );
		if ( null === $existing ) {
			throw new ValidationException(
				__( 'Template not found.', 'imagina-signatures' ),
				[
					[
						'path'    => 'id',
						'message' => __( 'No template with this id.', 'imagina-signatures' ),
					],
				]
			);
		}
		return $existing;
	}

	/**
	 * The save is based on a version that isn't the current one any more.
	 *
	 * @param Template $current Row as it is now.
	 *
	 * @return ConflictException
	 */
	private function conflict( Template $current ): ConflictException {
		$message = __( 'This template was changed somewhere else while you were working on it.', 'imagina-signatures' );
		$row     = DefaultTemplatesSeeder::localize( $current->to_array() );
		return null === $this->history
			? new ConflictException( $message, [ 'current' => $row ] )
			: $this->history->conflict( VersionHistory::TEMPLATE, $message, $row );
	}

	/**
	 * What a sanitised change set may write on this row.
	 *
	 * @param Template             $existing Stored row.
	 * @param array<string, mixed> $prepared Sanitised change set.
	 *
	 * @return array<string, mixed>
	 *
	 * @throws ValidationException When the slug belongs to another template.
	 */
	private function apply_save_rules( Template $existing, array $prepared ): array {

		// The REST layer shows seeded templates' name / description
		// translated; saving the metadata form unchanged must keep the
		// English source in the DB (see DefaultTemplatesSeeder::localize()).
		$prepared = DefaultTemplatesSeeder::delocalize( $existing->slug, $existing->is_system, $prepared );

		// Slug change must not collide with another row.
		if ( isset( $prepared['slug'] ) && $prepared['slug'] !== $existing->slug ) {
			$collision = $this->repo->find_by_slug( (string) $prepared['slug'] );
			if ( null !== $collision && $collision->id !== $existing->id ) {
				throw new ValidationException(
					__( 'Slug already exists.', 'imagina-signatures' ),
					[
						[
							'path'    => 'slug',
							'message' => __( 'A template with this slug already exists.', 'imagina-signatures' ),
						],
					]
				);
			}
		}

		return $prepared;
	}

	/**
	 * Moves a template to the trash. Nobody can pick or assign it any
	 * more; signatures that follow it stay as they are, with its rules.
	 * It is deleted for good after {@see VersionHistory::TRASH_DAYS} days.
	 *
	 * @since 1.4.0
	 *
	 * @param int $template_id Primary key.
	 *
	 * @return Template The trashed row.
	 *
	 * @throws ValidationException When the row is system-protected or missing.
	 */
	public function trash( int $template_id ): Template {
		$existing = $this->find_deletable( $template_id );
		if ( null !== $existing->deleted_at ) {
			return $existing;
		}

		$trashed = $this->repo->trash( $existing ) ?? $existing;

		/**
		 * Fires after a template was moved to the trash.
		 *
		 * @since 1.4.0
		 *
		 * @param Template $template The trashed template.
		 * @param int      $actor_id Who did it.
		 */
		do_action( 'imgsig/template/trashed', $trashed, get_current_user_id() );

		return $trashed;
	}

	/**
	 * Takes a template out of the trash.
	 *
	 * @since 1.4.0
	 *
	 * @param int $template_id Primary key.
	 *
	 * @return Template
	 *
	 * @throws ValidationException When there is no such template.
	 */
	public function restore( int $template_id ): Template {
		$existing = $this->find_existing( $template_id, true );
		if ( null === $existing->deleted_at ) {
			return $existing;
		}

		$restored = $this->repo->untrash( $existing );
		if ( null === $restored ) {
			return $this->find_existing( $template_id );
		}

		/**
		 * Fires after a template was taken out of the trash.
		 *
		 * @since 1.4.0
		 *
		 * @param Template $template The restored template.
		 * @param int      $actor_id Who did it.
		 */
		do_action( 'imgsig/template/restored', $restored, get_current_user_id() );

		return $restored;
	}

	/**
	 * Deletes a template for good, in the trash or not, with its history;
	 * refuses to remove `is_system` rows.
	 *
	 * @since 1.0.0
	 *
	 * @param int $template_id Primary key.
	 *
	 * @return void
	 *
	 * @throws ValidationException When the row is system-protected or missing.
	 */
	public function delete( int $template_id ): void {
		$this->purge( $this->find_deletable( $template_id ) );
	}

	/**
	 * Deletes for good what was in the trash before `$cutoff` (daily cron).
	 *
	 * @since 1.4.0
	 *
	 * @param string $cutoff UTC time, `Y-m-d H:i:s`.
	 * @param int    $limit  Most rows to delete in this call.
	 *
	 * @return int Rows deleted.
	 */
	public function purge_trash( string $cutoff, int $limit = 100 ): int {
		$rows = $this->repo->find_trashed_before( $cutoff, $limit );
		foreach ( $rows as $template ) {
			$this->purge( $template );
		}
		return count( $rows );
	}

	/**
	 * Deletes a row and its history.
	 *
	 * @param Template $template Row to delete.
	 *
	 * @return void
	 */
	private function purge( Template $template ): void {
		$this->repo->delete( $template->id );
		if ( null !== $this->history ) {
			$this->history->forget( VersionHistory::TEMPLATE, $template->id );
		}

		/**
		 * Fires after a template was deleted for good.
		 *
		 * @since 1.0.0
		 * @since 1.4.0 Also passes the template and who deleted it.
		 *
		 * @param int      $template_id Its id.
		 * @param Template $template    The row as it was.
		 * @param int      $actor_id    Who did it (0 = the daily clean-up).
		 */
		do_action( 'imgsig/template/deleted', $template->id, $template, get_current_user_id() );
	}

	/**
	 * The template, in the trash or not, if it may be deleted.
	 *
	 * @param int $template_id Primary key.
	 *
	 * @return Template
	 *
	 * @throws ValidationException When the row is system-protected or missing.
	 */
	private function find_deletable( int $template_id ): Template {
		$existing = $this->find_existing( $template_id, true );

		if ( $existing->is_system ) {
			throw new ValidationException(
				__( 'System templates cannot be deleted.', 'imagina-signatures' ),
				[
					[
						'path'    => 'id',
						'message' => __( 'This template is shipped with the plugin.', 'imagina-signatures' ),
					],
				]
			);
		}

		return $existing;
	}

	/**
	 * Sanitises and validates a template payload.
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $data Raw input.
	 *
	 * @return array<string, mixed>
	 *
	 * @throws ValidationException On schema failure.
	 */
	private function prepare_for_save( array $data ): array {
		$prepared         = [];
		$this->last_notes = [];

		if ( array_key_exists( 'slug', $data ) ) {
			$prepared['slug'] = sanitize_title( (string) $data['slug'] );
		}

		foreach ( [ 'name', 'category', 'description' ] as $field ) {
			if ( array_key_exists( $field, $data ) ) {
				$prepared[ $field ] = sanitize_text_field( (string) $data[ $field ] );
			}
		}

		if ( array_key_exists( 'preview_url', $data ) ) {
			$prepared['preview_url'] = esc_url_raw( (string) $data['preview_url'] );
		}

		if ( array_key_exists( 'sort_order', $data ) ) {
			$prepared['sort_order'] = (int) $data['sort_order'];
		}

		if ( array_key_exists( 'visible_to_roles', $data ) ) {
			$roles                        = $data['visible_to_roles'];
			$prepared['visible_to_roles'] = is_array( $roles )
				? array_values( array_filter( array_map( 'sanitize_key', array_map( 'strval', $roles ) ) ) )
				: [];
		}

		if ( array_key_exists( 'json_content', $data ) ) {
			$json    = $data['json_content'];
			$decoded = is_array( $json ) ? $json : json_decode( (string) $json, true );

			if ( ! is_array( $decoded ) ) {
				throw new ValidationException(
					__( 'json_content must be a JSON object.', 'imagina-signatures' ),
					[
						[
							'path'    => 'json_content',
							'message' => __( 'Could not decode payload.', 'imagina-signatures' ),
						],
					]
				);
			}

			$this->validator->validate( $decoded );
			$decoded          = $this->sanitizer->sanitize( $decoded );
			$this->last_notes = $this->sanitizer->notes();

			// An employee's text overrides belong to their linked
			// signature, never to the template saved from it (1.3.0).
			unset( $decoded['overrides'] );

			$prepared['json_content']   = (string) wp_json_encode( $decoded );
			$prepared['schema_version'] = (string) ( $decoded['schema_version'] ?? '1.0' );
		}

		return $prepared;
	}
}
