<?php
/**
 * Keeps the HTML of signatures current.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Render\Signature as Renderer;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Settings\SystemVariables;
use ImaginaSignatures\Storage\AssetStore;

defined( 'ABSPATH' ) || exit;

/**
 * Draws signatures on the server from the design and the owner's current
 * details, and stores the result with the fingerprint of those details.
 *
 * Until 1.4.0 the HTML came from whichever browser saved last, so a new
 * phone number or campaign needed an administrator to "recompile" with
 * the page open.
 *
 * @since 1.4.0
 */
class SignatureHtml {

	/**
	 * Raise it when the drawn HTML changes: every signature is then drawn
	 * again after the update.
	 */
	public const VERSION = 1;

	/**
	 * Signatures.
	 *
	 * @var SignatureRepository
	 */
	private SignatureRepository $repo;

	/**
	 * Where QR codes and contact cards go.
	 *
	 * @var AssetStore
	 */
	private AssetStore $store;

	/**
	 * @since 1.4.0
	 *
	 * @param SignatureRepository $repo  Signatures.
	 * @param AssetStore          $store Where QR codes and contact cards go.
	 */
	public function __construct( SignatureRepository $repo, AssetStore $store ) {
		$this->repo  = $repo;
		$this->store = $store;
	}

	/**
	 * The signature with HTML that matches its design and its owner's
	 * details right now; drawn and stored again only when something changed.
	 *
	 * @since 1.4.0
	 *
	 * @param Signature $signature Signature (with its design loaded).
	 *
	 * @return Signature
	 */
	public function ensure_current( Signature $signature ): Signature {
		$owner = get_userdata( $signature->user_id );
		if ( ! $owner instanceof \WP_User ) {
			return $signature;
		}
		$inputs      = RenderInputs::for_user( $owner );
		$fingerprint = self::fingerprint( $inputs );

		for ( $attempt = 0; $attempt < 3; $attempt++ ) {
			if ( ! $signature->is_html_stale() && $signature->inputs_hash === $fingerprint ) {
				return $signature;
			}
			$drawn = $this->draw( $signature, $inputs );
			if ( ! $drawn['complete'] && ! $signature->is_html_stale() && hash( 'sha256', $drawn['html'] ) === $signature->html_hash ) {
				return $signature; // The storage still fails: nothing new to keep.
			}
			$saved = $this->repo->store_html( $signature, $drawn['html'], $drawn['text'], $drawn['complete'] ? $fingerprint : null );
			if ( null !== $saved ) {
				return $saved;
			}
			// Someone saved another design meanwhile: draw that one.
			$fresh = $this->repo->find( $signature->id );
			if ( null === $fresh ) {
				return $signature;
			}
			$signature = $fresh;
		}
		return $signature;
	}

	/**
	 * Draws a signature without storing it.
	 *
	 * @since 1.4.0
	 *
	 * @param Signature            $signature Signature.
	 * @param array<string, mixed> $inputs    {@see RenderInputs::for_user()}.
	 *
	 * @return array{html: string, text: string, complete: bool} `complete` is false when a QR code
	 *                                                           or contact card couldn't be stored:
	 *                                                           it is left out and tried again later.
	 */
	public function draw( Signature $signature, array $inputs ): array {
		$design = json_decode( $signature->json_content, true );
		$design = is_array( $design ) ? SchemaMigration::to_current( $design ) : [];
		$files  = new SignatureFiles( $this->store, $signature->user_id );

		// "QR code", "Save my contact"… in the owner's language, not in the
		// one of whoever triggered this.
		$locale   = (string) ( $inputs['locale'] ?? '' );
		$switched = '' !== $locale && determine_locale() !== $locale && switch_to_locale( $locale );
		try {
			$out = Renderer::render( $design, $inputs, SystemVariables::plugin_url(), $files );
		} finally {
			if ( $switched ) {
				restore_previous_locale();
			}
		}

		/** This filter is documented in src/Hooks/Filters.php */
		$html = apply_filters( 'imgsig/signature/compiled_html', $out['html'], $signature );

		return [
			'html'     => is_string( $html ) ? $html : $out['html'],
			'text'     => $out['text'],
			'complete' => '' === $files->error(),
		];
	}

	/**
	 * Fingerprint of what the HTML is drawn from besides the design.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $inputs {@see RenderInputs::for_user()}.
	 *
	 * @return string
	 */
	public static function fingerprint( array $inputs ): string {
		return hash( 'sha256', self::VERSION . '|' . RenderInputs::fingerprint( $inputs ) );
	}
}
