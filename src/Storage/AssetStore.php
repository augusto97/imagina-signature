<?php
/**
 * Stores a file and registers it as somebody's asset.
 *
 * @package ImaginaSignatures\Storage
 */

declare(strict_types=1);

namespace ImaginaSignatures\Storage;

use ImaginaSignatures\Exceptions\StorageException;
use ImaginaSignatures\Models\Asset;
use ImaginaSignatures\Repositories\AssetRepository;

defined( 'ABSPATH' ) || exit;

/**
 * Puts files in the active storage and in the asset table: the ones people
 * upload through the server and the ones the server makes itself.
 *
 * @since 1.4.0
 */
class AssetStore {

	/**
	 * Storage.
	 *
	 * @var StorageManager
	 */
	private StorageManager $storage;

	/**
	 * Assets.
	 *
	 * @var AssetRepository
	 */
	private AssetRepository $assets;

	/**
	 * @since 1.4.0
	 *
	 * @param StorageManager  $storage Storage.
	 * @param AssetRepository $assets  Assets.
	 */
	public function __construct( StorageManager $storage, AssetRepository $assets ) {
		$this->storage = $storage;
		$this->assets  = $assets;
	}

	/**
	 * Stores a local file.
	 *
	 * @since 1.4.0
	 *
	 * @param string $path      Local file.
	 * @param string $mime_type Canonical MIME type ({@see UploadPolicy::canonical_mime()}).
	 * @param int    $user_id   Owner.
	 * @param string $hash      Hash to find it by later ('' = the one of the stored file,
	 *                          which differs when the storage optimises images).
	 *
	 * @return Asset
	 *
	 * @throws StorageException When it couldn't be stored.
	 */
	public function store_file( string $path, string $mime_type, int $user_id, string $hash = '' ): Asset {
		$driver = $this->storage->active_driver();

		// Media Library treats the key as a filename hint (it names files
		// after their content hash); object stores get a fresh
		// `u/{token}/{random}.{ext}` key.
		$destination = $driver->supports_presigned_uploads()
			? UploadPolicy::new_object_key( $user_id, $mime_type )
			: UploadPolicy::hashed_filename( (string) hash_file( 'sha256', $path ), $mime_type );

		$stored = $driver->upload(
			$path,
			$destination,
			[
				'user_id'   => $user_id,
				'mime_type' => $mime_type,
			]
		);

		$asset = $this->assets->insert(
			[
				'user_id'        => $user_id,
				'storage_driver' => $stored->driver,
				'storage_key'    => $stored->storage_key,
				'public_url'     => $stored->public_url,
				'mime_type'      => $stored->mime_type,
				'size_bytes'     => $stored->size_bytes,
				'width'          => $stored->width,
				'height'         => $stored->height,
				'hash_sha256'    => '' === $hash ? $stored->hash_sha256 : $hash,
			]
		);

		/** This action is documented in src/Hooks/Actions.php */
		do_action( 'imgsig/asset/uploaded', $asset );

		return $asset;
	}

	/**
	 * Address of the person's file with these contents, '' when there is none.
	 *
	 * @since 1.4.0
	 *
	 * @param string $bytes   Contents.
	 * @param int    $user_id Owner.
	 *
	 * @return string
	 */
	public function known_address( string $bytes, int $user_id ): string {
		$asset = $this->assets->find_by_hash( $user_id, hash( 'sha256', $bytes ) );
		return null === $asset ? '' : $asset->public_url;
	}

	/**
	 * Stores contents made by the server.
	 *
	 * @since 1.4.0
	 *
	 * @param string $bytes     Contents.
	 * @param string $mime_type Canonical MIME type.
	 * @param int    $user_id   Owner.
	 *
	 * @return Asset
	 *
	 * @throws StorageException When it couldn't be stored.
	 */
	public function store_bytes( string $bytes, string $mime_type, int $user_id ): Asset {
		$path = trailingslashit( get_temp_dir() ) . 'imgsig-' . bin2hex( random_bytes( 8 ) ) . '.' . UploadPolicy::extension_for( $mime_type );
		// phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- local temp file; failure is reported below.
		if ( strlen( $bytes ) !== @file_put_contents( $path, $bytes ) ) {
			throw new StorageException( 'Could not write a temporary file.' );
		}
		try {
			return $this->store_file( $path, $mime_type, $user_id, hash( 'sha256', $bytes ) );
		} finally {
			if ( file_exists( $path ) ) {
				wp_delete_file( $path );
			}
		}
	}
}
