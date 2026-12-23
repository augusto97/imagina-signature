<?php
/**
 * QR codes and contact cards of one person's signatures.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Render\HostedFiles;
use ImaginaSignatures\Render\QrCode;
use ImaginaSignatures\Storage\AssetStore;
use ImaginaSignatures\Storage\UploadPolicy;

defined( 'ABSPATH' ) || exit;

/**
 * Makes the files a signature needs from the person's current details, so
 * nobody ever shows someone else's QR code or an old phone number.
 *
 * Emails already sent keep pointing at the files made before, which is why
 * those are never deleted from here.
 *
 * @since 1.4.0
 */
final class SignatureFiles implements HostedFiles {

	/**
	 * Pixels of the picture per pixel shown, for sharp screens.
	 */
	private const QR_SCALE = 2;

	/**
	 * While the storage fails it is left alone for a few minutes: a
	 * signature is drawn while Outlook or a visitor waits for it.
	 */
	private const PAUSE_TRANSIENT = 'imgsig_files_paused';
	private const PAUSE_SECONDS   = 300;

	/**
	 * Storage.
	 *
	 * @var AssetStore
	 */
	private AssetStore $store;

	/**
	 * Owner of the signature.
	 *
	 * @var int
	 */
	private int $user_id;

	/**
	 * Why a file couldn't be made ('' when all could).
	 *
	 * @var string
	 */
	private string $error = '';

	/**
	 * @since 1.4.0
	 *
	 * @param AssetStore $store   Storage.
	 * @param int        $user_id Owner of the signature.
	 */
	public function __construct( AssetStore $store, int $user_id ) {
		$this->store   = $store;
		$this->user_id = $user_id;
	}

	/**
	 * @inheritDoc
	 *
	 * @param string $data       What the code opens.
	 * @param int    $size       Displayed size in pixels.
	 * @param string $dark       Colour of the code.
	 * @param string $background Colour behind it.
	 */
	public function qr_code( string $data, int $size, string $dark, string $background ): string {
		$image = QrCode::png( $data, $size * self::QR_SCALE, $dark, $background );
		// Null: too long for any QR code. Trying again wouldn't help.
		return null === $image ? '' : $this->address_of( $image['png'], 'image/png' );
	}

	/**
	 * @inheritDoc
	 *
	 * @param string $card vCard text.
	 * @param string $name Unused: files are named after their contents.
	 */
	public function contact_card( string $card, string $name ): string {
		return $this->address_of( $card, UploadPolicy::VCARD_MIME );
	}

	/**
	 * Why a file couldn't be stored, '' when nothing failed.
	 *
	 * @since 1.4.0
	 *
	 * @return string
	 */
	public function error(): string {
		return $this->error;
	}

	/**
	 * Address of a file, '' when it can't be stored.
	 *
	 * @param string $bytes     Contents.
	 * @param string $mime_type MIME type.
	 *
	 * @return string
	 */
	private function address_of( string $bytes, string $mime_type ): string {
		$known = $this->store->known_address( $bytes, $this->user_id );
		if ( '' !== $known ) {
			return $known;
		}
		$paused = get_transient( self::PAUSE_TRANSIENT );
		if ( false !== $paused ) {
			$this->error = (string) $paused;
			return '';
		}
		try {
			return $this->store->store_bytes( $bytes, $mime_type, $this->user_id )->public_url;
		} catch ( \Throwable $e ) {
			$this->error = '' === $e->getMessage() ? get_class( $e ) : $e->getMessage();
			set_transient( self::PAUSE_TRANSIENT, $this->error, self::PAUSE_SECONDS );
			return '';
		}
	}
}
