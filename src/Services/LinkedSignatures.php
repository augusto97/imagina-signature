<?php
/**
 * Keeps signatures that follow a template on its current design.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Models\Template;
use ImaginaSignatures\Repositories\RevisionRepository;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;

defined( 'ABSPATH' ) || exit;

/**
 * Every template has a `revision` that moves when its design changes, and
 * every linked signature stores the revision its design was built from.
 * An older one is rebuilt the moment it is read — opened in the editor,
 * saved, rendered or deployed — so nothing depends on a background run
 * having finished: {@see TemplatePropagator} only does the same work
 * ahead of time.
 *
 * Writes are conditional on the signature's own `revision`, so two
 * requests (or a save happening meanwhile) can't undo each other.
 *
 * @since 1.4.0
 */
class LinkedSignatures {

	/**
	 * Block fields the editor fills in by itself from the other fields;
	 * they don't make a design "customised".
	 */
	private const DERIVED_FIELDS = [ 'image_url', 'image_hash', 'vcf_url', 'vcf_hash', 'processed' ];

	/**
	 * Signature repository.
	 *
	 * @var SignatureRepository
	 */
	private SignatureRepository $signatures;

	/**
	 * Template repository.
	 *
	 * @var TemplateRepository
	 */
	private TemplateRepository $templates;

	/**
	 * Earlier template versions.
	 *
	 * @var RevisionRepository|null
	 */
	private ?RevisionRepository $revisions;

	/**
	 * Decoded templates of this request, by id.
	 *
	 * @var array<int, array{template: Template, schema: array<string, mixed>}|null>
	 */
	private array $cache = [];

	/**
	 * @param SignatureRepository     $signatures Signature repository.
	 * @param TemplateRepository      $templates  Template repository.
	 * @param RevisionRepository|null $revisions  Earlier template versions.
	 */
	public function __construct( SignatureRepository $signatures, TemplateRepository $templates, ?RevisionRepository $revisions = null ) {
		$this->signatures = $signatures;
		$this->templates  = $templates;
		$this->revisions  = $revisions;
	}

	/**
	 * The signature on its template's current design; rebuilt and stored
	 * first when it was made from an older one.
	 *
	 * @since 1.4.0
	 *
	 * @param Signature $signature Any signature.
	 *
	 * @return Signature
	 */
	public function ensure_current( Signature $signature ): Signature {
		if ( ! $signature->is_linked() ) {
			return $signature;
		}
		$source = $this->template( (int) $signature->template_id );
		if ( null === $source || $signature->template_revision >= $source['template']->revision ) {
			return $signature;
		}

		for ( $attempt = 0; $attempt < 3; $attempt++ ) {
			$design = $this->design_to_follow( $signature, $source );
			if ( null === $design ) {
				$this->signatures->set_template_revision( $signature->id, $source['template']->revision, true );
				$signature->link_mode         = Signature::LINK_DETACHED;
				$signature->template_revision = $source['template']->revision;
				return $signature;
			}
			$updated = $this->refresh( $signature, $design, $source['schema'], $source['template']->revision );
			if ( null !== $updated ) {
				return $updated;
			}
			// Someone saved in between: start again from their version.
			$fresh = $this->signatures->find( $signature->id );
			if ( null === $fresh || ! $fresh->is_linked() || $fresh->template_revision >= $source['template']->revision ) {
				return $fresh ?? $signature;
			}
			$signature = $fresh;
		}
		return $signature;
	}

	/**
	 * Whether the owner changed more than the texts of a signature that
	 * follows a template employees may change freely. Rebuilding it would
	 * throw that work away, so such a signature stops following.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $template Template schema the signature was built from.
	 * @param array<string, mixed> $design   Signature schema.
	 *
	 * @return bool
	 */
	public static function is_customised( array $template, array $design ): bool {
		$expected = TemplateLink::with_text_changes( $template, $design );
		// Both in the current format: column widths that don't add up, older
		// containers… are written differently there, not redesigned.
		return ! TemplateLink::equivalent( self::design_of( $expected ), self::design_of( SchemaMigration::to_current( $design ) ) );
	}

	/**
	 * The stored schema a signature is rebuilt from, or null when it must
	 * keep its design instead.
	 *
	 * Signatures linked before 1.4.0 don't say which template version they
	 * were built from, nor whether their owner redesigned them. Where
	 * employees may change the design, they are compared with the version
	 * the template had before the upgrade (revision 1): other texts are
	 * carried over; anything else is the owner's work, which must not be
	 * replaced.
	 *
	 * @param Signature                                               $signature Signature.
	 * @param array{template: Template, schema: array<string, mixed>} $source    Its template.
	 *
	 * @return array<string, mixed>|null
	 */
	private function design_to_follow( Signature $signature, array $source ): ?array {
		$design = json_decode( $signature->json_content, true );
		$design = is_array( $design ) ? $design : [];
		if ( $signature->template_revision > 0 || [] === $design || TemplateLink::MODE_FREE !== TemplateLink::employee_mode( $source['schema'] ) ) {
			return $design;
		}

		$base = $source['schema'];
		if ( $source['template']->revision > 1 ) {
			$row  = null !== $this->revisions ? $this->revisions->find_by_number( RevisionRepository::TYPE_TEMPLATE, $source['template']->id, 1 ) : null;
			$base = null !== $row ? json_decode( (string) $row['json_content'], true ) : null;
			if ( ! is_array( $base ) ) {
				return null; // Can't tell: keep what the owner has.
			}
		}
		return self::is_customised( $base, $design ) ? null : TemplateLink::with_text_changes( $base, $design );
	}

	/**
	 * Current revision of a template (0 when it doesn't exist).
	 *
	 * @since 1.4.0
	 *
	 * @param int $template_id Template.
	 *
	 * @return int
	 */
	public function template_revision( int $template_id ): int {
		$source = $this->template( $template_id );
		return null === $source ? 0 : $source['template']->revision;
	}

	/**
	 * Decoded schema of a template, or null.
	 *
	 * @since 1.4.0
	 *
	 * @param int $template_id Template.
	 *
	 * @return array<string, mixed>|null
	 */
	public function template_schema( int $template_id ): ?array {
		$source = $this->template( $template_id );
		return null === $source ? null : $source['schema'];
	}

	/**
	 * Forgets cached templates (one was just saved).
	 *
	 * @since 1.4.0
	 *
	 * @return void
	 */
	public function reset(): void {
		$this->cache = [];
	}

	/**
	 * Rebuilds and stores one signature.
	 *
	 * @param Signature            $signature Linked signature.
	 * @param array<string, mixed> $design    Schema with what is the owner's (variables, texts, meta).
	 * @param array<string, mixed> $template  Current template schema.
	 * @param int                  $revision  Its revision.
	 *
	 * @return Signature|null Null when the row changed meanwhile.
	 */
	private function refresh( Signature $signature, array $design, array $template, int $revision ): ?Signature {
		$next = TemplateLink::refresh( $template, $design, gmdate( 'Y-m-d\TH:i:s\Z' ) );

		if ( TemplateLink::equivalent( $next, json_decode( $signature->json_content, true ), true ) ) {
			// Same design already (only its number was behind).
			$this->signatures->set_template_revision( $signature->id, $revision );
			$signature->template_revision = $revision;
			return $signature;
		}

		$updated = $this->signatures->update(
			$signature->id,
			[
				'json_content'      => TemplateLink::encode( $next ),
				'schema_version'    => (string) ( $next['schema_version'] ?? SchemaMigration::CURRENT_VERSION ),
				'template_revision' => $revision,
			],
			$signature->revision
		);

		if ( null !== $updated ) {
			/** This action is documented in CLAUDE.md §26.1. */
			do_action( 'imgsig/signature/updated', $updated );
		}
		return $updated;
	}

	/**
	 * A template with its decoded schema.
	 *
	 * @param int $template_id Template.
	 *
	 * @return array{template: Template, schema: array<string, mixed>}|null
	 */
	private function template( int $template_id ): ?array {
		if ( ! array_key_exists( $template_id, $this->cache ) ) {
			$template = $this->templates->find( $template_id );
			$schema   = null !== $template ? json_decode( $template->json_content, true ) : null;

			$this->cache[ $template_id ] = null !== $template && is_array( $schema )
				? [
					'template' => $template,
					'schema'   => $schema,
				]
				: null;
		}
		return $this->cache[ $template_id ];
	}

	/**
	 * What makes up the look of a schema: canvas and blocks, without the
	 * fields the editor derives.
	 *
	 * @param array<string, mixed> $schema Schema.
	 *
	 * @return array<string, mixed>
	 */
	private static function design_of( array $schema ): array {
		return [
			'canvas' => $schema['canvas'] ?? [],
			'blocks' => self::without_derived( isset( $schema['blocks'] ) && is_array( $schema['blocks'] ) ? $schema['blocks'] : [] ),
		];
	}

	/**
	 * Drops derived fields at any depth, and empty optional values, so a
	 * block the editor only tidied up compares equal.
	 *
	 * @param array<int|string, mixed> $value Blocks.
	 *
	 * @return array<int|string, mixed>
	 */
	private static function without_derived( array $value ): array {
		// A rendered avatar: `src` is the masked copy of `source_url`.
		if ( 'avatar' === ( $value['type'] ?? '' ) && ! empty( $value['processed'] ) && ! empty( $value['source_url'] ) ) {
			$value['src'] = $value['source_url'];
			unset( $value['source_url'] );
		}
		$out = [];
		foreach ( $value as $key => $item ) {
			if ( null === $item || ( is_string( $key ) && in_array( $key, self::DERIVED_FIELDS, true ) ) ) {
				continue;
			}
			$out[ $key ] = is_array( $item ) ? self::without_derived( $item ) : $item;
		}
		return $out;
	}
}
