<?php
/**
 * Template service.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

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
	 * Templates are kses'd exactly like signatures — even for admins
	 * with `unfiltered_html` — because every user who applies a
	 * template inherits its content.
	 *
	 * @param TemplateRepository   $repo      Template repository.
	 * @param JsonSchemaValidator  $validator Schema validator.
	 * @param SchemaSanitizer|null $sanitizer Recursive schema sanitizer (defaults to a fresh one).
	 */
	public function __construct( TemplateRepository $repo, JsonSchemaValidator $validator, ?SchemaSanitizer $sanitizer = null ) {
		$this->repo      = $repo;
		$this->validator = $validator;
		$this->sanitizer = $sanitizer ?? new SchemaSanitizer( new HtmlSanitizer() );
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
	 * @param int                  $template_id Primary key.
	 * @param array<string, mixed> $changes     Partial field map.
	 *
	 * @return Template
	 *
	 * @throws ValidationException When the source row is missing or the
	 *                             new payload fails schema validation.
	 */
	public function update( int $template_id, array $changes ): Template {
		$existing = $this->repo->find( $template_id );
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

		$prepared = $this->prepare_for_save( $changes );

		// The REST layer shows seeded templates' name / description
		// translated; saving the metadata form unchanged must keep the
		// English source in the DB (see DefaultTemplatesSeeder::localize()).
		$prepared = DefaultTemplatesSeeder::delocalize( $existing->slug, $existing->is_system, $prepared );

		// Slug change must not collide with another row.
		if ( isset( $prepared['slug'] ) && $prepared['slug'] !== $existing->slug ) {
			$collision = $this->repo->find_by_slug( (string) $prepared['slug'] );
			if ( null !== $collision && $collision->id !== $template_id ) {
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

		$updated = $this->repo->update( $template_id, $prepared );
		if ( null === $updated ) {
			return $existing;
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
	 * Deletes a template, refusing to remove `is_system` rows.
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
		$existing = $this->repo->find( $template_id );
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

		$this->repo->delete( $template_id );

		do_action( 'imgsig/template/deleted', $template_id, $existing );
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
