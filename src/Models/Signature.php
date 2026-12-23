<?php
/**
 * Signature model.
 *
 * @package ImaginaSignatures\Models
 */

declare(strict_types=1);

namespace ImaginaSignatures\Models;

use ImaginaSignatures\Services\SchemaShape;

defined( 'ABSPATH' ) || exit;

/**
 * One row of `imgsig_signatures` (CLAUDE.md §7.1).
 *
 * Status set is enforced at this layer (the DB column is VARCHAR(20)
 * for dbDelta-friendliness; the canonical values live as constants
 * here).
 *
 * @since 1.0.0
 */
final class Signature extends BaseModel {

	public const STATUS_DRAFT    = 'draft';
	public const STATUS_READY    = 'ready';
	public const STATUS_ARCHIVED = 'archived';

	/**
	 * All allowed values for the `status` column.
	 */
	public const STATUSES = [ self::STATUS_DRAFT, self::STATUS_READY, self::STATUS_ARCHIVED ];

	/**
	 * The design always comes from `template_id` (1.3.0).
	 */
	public const LINK_LINKED = 'linked';

	/**
	 * The signature is its own design (default).
	 */
	public const LINK_DETACHED = 'detached';

	/**
	 * All allowed values for the `link_mode` column.
	 */
	public const LINK_MODES = [ self::LINK_LINKED, self::LINK_DETACHED ];

	/**
	 * Owner user ID.
	 *
	 * @var int
	 */
	public int $user_id = 0;

	/**
	 * Display name.
	 *
	 * @var string
	 */
	public string $name = '';

	/**
	 * JSON-encoded signature schema (LONGTEXT in the DB).
	 *
	 * Stored as a raw string; services decode it as needed.
	 *
	 * @var string
	 */
	public string $json_content = '';

	/**
	 * Cached compiled HTML, or null when not yet compiled.
	 *
	 * @var string|null
	 */
	public ?string $html_cache = null;

	/**
	 * Plain-text alternative of the compiled signature (1.3.0).
	 *
	 * @var string|null
	 */
	public ?string $html_text = null;

	/**
	 * SHA-256 of `html_cache` (1.3.0).
	 *
	 * @var string|null
	 */
	public ?string $html_hash = null;

	/**
	 * UTC time the HTML was last compiled (1.3.0). Older than
	 * `updated_at` means the stored HTML is stale.
	 *
	 * @var string|null
	 */
	public ?string $compiled_at = null;

	/**
	 * Whether compiled HTML exists. Set from the summary projection,
	 * which doesn't load the `html_cache` blob itself.
	 *
	 * @var bool
	 */
	public bool $has_html = false;

	/**
	 * URL to a preview image, or null.
	 *
	 * @var string|null
	 */
	public ?string $preview_url = null;

	/**
	 * Source template, or null when the signature was built from scratch.
	 *
	 * @var int|null
	 */
	public ?int $template_id = null;

	/**
	 * `linked` (design follows `template_id`) or `detached` — one of
	 * {@see LINK_MODES} (1.3.0).
	 *
	 * @var string
	 */
	public string $link_mode = self::LINK_DETACHED;

	/**
	 * Status — one of {@see STATUSES}.
	 *
	 * @var string
	 */
	public string $status = self::STATUS_DRAFT;

	/**
	 * Schema version this row was written with.
	 *
	 * @var string
	 */
	public string $schema_version = '1.0';

	/**
	 * UTC last-update timestamp.
	 *
	 * @var string
	 */
	public string $updated_at = '';

	/**
	 * Bumped on every content write; a save naming an older one is a
	 * conflict (1.4.0).
	 *
	 * @var int
	 */
	public int $revision = 1;

	/**
	 * Revision of the template the stored design was built from (1.4.0).
	 *
	 * @var int
	 */
	public int $template_revision = 0;

	/**
	 * Fingerprint of everything the stored HTML was rendered from (1.4.0).
	 *
	 * @var string|null
	 */
	public ?string $inputs_hash = null;

	/**
	 * UTC time it was moved to the trash, or null (1.4.0).
	 *
	 * @var string|null
	 */
	public ?string $deleted_at = null;

	/**
	 * Hydrates a model from a raw DB row.
	 *
	 * @since 1.0.0
	 *
	 * @param array<string, mixed> $row Row from `$wpdb->get_row(..., ARRAY_A)`.
	 *
	 * @return self
	 */
	public static function from_row( array $row ): self {
		$model                 = new self();
		$model->id             = isset( $row['id'] ) ? (int) $row['id'] : 0;
		$model->user_id        = isset( $row['user_id'] ) ? (int) $row['user_id'] : 0;
		$model->name           = isset( $row['name'] ) ? (string) $row['name'] : '';
		$model->json_content   = isset( $row['json_content'] ) ? (string) $row['json_content'] : '';
		$model->html_cache     = isset( $row['html_cache'] ) && null !== $row['html_cache'] ? (string) $row['html_cache'] : null;
		$model->html_text      = isset( $row['html_text'] ) && null !== $row['html_text'] ? (string) $row['html_text'] : null;
		$model->html_hash      = isset( $row['html_hash'] ) && null !== $row['html_hash'] ? (string) $row['html_hash'] : null;
		$model->compiled_at    = isset( $row['compiled_at'] ) && null !== $row['compiled_at'] ? (string) $row['compiled_at'] : null;
		$model->has_html       = array_key_exists( 'has_html', $row )
			? (bool) (int) $row['has_html']
			: ( null !== $model->html_cache && '' !== $model->html_cache );
		$model->preview_url    = isset( $row['preview_url'] ) && null !== $row['preview_url'] ? (string) $row['preview_url'] : null;
		$model->template_id    = isset( $row['template_id'] ) && null !== $row['template_id'] ? (int) $row['template_id'] : null;
		$model->link_mode      = isset( $row['link_mode'] ) && self::LINK_LINKED === $row['link_mode'] && null !== $model->template_id
			? self::LINK_LINKED
			: self::LINK_DETACHED;
		$model->status         = isset( $row['status'] ) ? (string) $row['status'] : self::STATUS_DRAFT;
		$model->schema_version = isset( $row['schema_version'] ) ? (string) $row['schema_version'] : '1.0';
		$model->created_at     = isset( $row['created_at'] ) ? (string) $row['created_at'] : '';
		$model->updated_at     = isset( $row['updated_at'] ) ? (string) $row['updated_at'] : '';

		$model->revision          = isset( $row['revision'] ) ? max( 1, (int) $row['revision'] ) : 1;
		$model->template_revision = isset( $row['template_revision'] ) ? (int) $row['template_revision'] : 0;
		$model->inputs_hash       = isset( $row['inputs_hash'] ) && '' !== $row['inputs_hash'] ? (string) $row['inputs_hash'] : null;
		$model->deleted_at        = isset( $row['deleted_at'] ) && '' !== $row['deleted_at'] ? (string) $row['deleted_at'] : null;
		return $model;
	}

	/**
	 * Summary projection for list responses: every column except the
	 * heavy `json_content` / `html_cache` blobs.
	 *
	 * @since 1.0.40
	 *
	 * @return array<string, mixed>
	 */
	public function to_summary_array(): array {
		return [
			'id'             => $this->id,
			'user_id'        => $this->user_id,
			'name'           => $this->name,
			'preview_url'    => $this->preview_url,
			'template_id'    => $this->template_id,
			'link_mode'      => $this->link_mode,
			'status'         => $this->status,
			'schema_version' => $this->schema_version,
			'revision'       => $this->revision,
			'compiled_at'    => $this->compiled_at,
			'html_stale'     => $this->is_html_stale(),
			'created_at'     => $this->created_at,
			'updated_at'     => $this->updated_at,
			'deleted_at'     => $this->deleted_at,
		];
	}

	/**
	 * Whether the signature may reach a mailbox. "Draft" and "Archived"
	 * mean what they say since 1.4.0: only "Ready" ones are sent, served
	 * or offered for installation.
	 *
	 * @since 1.4.0
	 *
	 * @return bool
	 */
	public function is_ready(): bool {
		return self::STATUS_READY === $this->status;
	}

	/**
	 * True when there is no compiled HTML, or it predates the last edit.
	 *
	 * @since 1.3.0
	 *
	 * @return bool
	 */
	public function is_html_stale(): bool {
		if ( ! $this->has_html || null === $this->compiled_at ) {
			return true;
		}
		return strcmp( $this->compiled_at, $this->updated_at ) < 0;
	}

	/**
	 * @inheritDoc
	 *
	 * `json_content` is decoded so REST clients receive structured JSON
	 * rather than a string-encoded blob. Decoding failures fall back
	 * to an empty array — the field stays present so client code never
	 * has to handle a missing key.
	 */
	public function to_array(): array {
		$decoded = json_decode( $this->json_content, true );

		return [
			'id'             => $this->id,
			'user_id'        => $this->user_id,
			'name'           => $this->name,
			'json_content'   => is_array( $decoded ) ? SchemaShape::restore_objects( $decoded ) : [],
			'html_cache'     => $this->html_cache,
			'html_text'      => $this->html_text,
			'compiled_at'    => $this->compiled_at,
			'html_stale'     => $this->is_html_stale(),
			'preview_url'    => $this->preview_url,
			'template_id'    => $this->template_id,
			'link_mode'      => $this->link_mode,
			'status'         => $this->status,
			'schema_version' => $this->schema_version,
			'revision'       => $this->revision,
			'created_at'     => $this->created_at,
			'updated_at'     => $this->updated_at,
			'deleted_at'     => $this->deleted_at,
		];
	}

	/**
	 * Whether the design follows a template (1.3.0).
	 *
	 * @since 1.3.0
	 *
	 * @return bool
	 */
	public function is_linked(): bool {
		return self::LINK_LINKED === $this->link_mode && null !== $this->template_id;
	}
}
