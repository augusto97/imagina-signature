<?php
/**
 * Assets endpoints (list / delete).
 *
 * @package ImaginaSignatures\Api\Controllers
 */

declare(strict_types=1);

namespace ImaginaSignatures\Api\Controllers;

use ImaginaSignatures\Api\BaseController;
use ImaginaSignatures\Api\Middleware\CapabilityCheck;
use ImaginaSignatures\Api\Middleware\OwnershipCheck;
use ImaginaSignatures\Exceptions\ImaginaSignaturesException;
use ImaginaSignatures\Repositories\AssetRepository;
use ImaginaSignatures\Services\AssetUsage;
use ImaginaSignatures\Setup\CapabilitiesInstaller;
use ImaginaSignatures\Storage\StorageManager;

defined( 'ABSPATH' ) || exit;

/**
 * Asset endpoints (CLAUDE.md §16.2).
 *
 * Routes:
 *  - `GET    /assets`     — list assets owned by the calling user.
 *  - `DELETE /assets/:id` — delete an asset (DB row + backend object).
 *
 * Per CLAUDE.md §15.3 every operation enforces ownership at the SQL
 * level (`AssetRepository::find_owned_by`). DELETE additionally
 * removes the bytes from whichever storage backend wrote them; a
 * backend failure is non-fatal — the row is still removed so a
 * dangling reference can't keep the editor stuck (the next sweep
 * task can reconcile orphaned objects).
 *
 * @since 1.0.0
 */
final class AssetsController extends BaseController {

	/**
	 * @var AssetRepository
	 */
	private AssetRepository $repo;

	/**
	 * @var StorageManager
	 */
	private StorageManager $storage;

	/**
	 * @var AssetUsage
	 */
	private AssetUsage $usage;

	/**
	 * @param AssetRepository $repo    Asset repository.
	 * @param StorageManager  $storage Storage manager (active driver delete).
	 * @param AssetUsage|null $usage   Where an asset is shown.
	 */
	public function __construct( AssetRepository $repo, StorageManager $storage, ?AssetUsage $usage = null ) {
		$this->repo    = $repo;
		$this->storage = $storage;
		$this->usage   = $usage ?? new AssetUsage();
	}

	/**
	 * @inheritDoc
	 */
	public function register_routes(): void {
		$require_use = CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_USE );
		$ownership   = ( new OwnershipCheck(
			CapabilitiesInstaller::CAP_USE,
			[ $this, 'owns_asset' ]
		) )->callback();

		register_rest_route(
			self::NAMESPACE,
			'/assets',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'index' ],
					'permission_callback' => $require_use,
					'args'                => [
						'page'     => [
							'type'    => 'integer',
							'minimum' => 1,
							'default' => 1,
						],
						'per_page' => [
							'type'    => 'integer',
							'minimum' => 1,
							'maximum' => 200,
							'default' => 50,
						],
					],
				],
			]
		);

		register_rest_route(
			self::NAMESPACE,
			'/assets/(?P<id>\d+)',
			[
				[
					'methods'             => 'DELETE',
					'callback'            => [ $this, 'delete' ],
					'permission_callback' => $ownership,
					'args'                => [
						'force' => [
							'type'    => 'boolean',
							'default' => false,
						],
					],
				],
			]
		);
	}

	/**
	 * Ownership probe used by the OwnershipCheck middleware.
	 *
	 * @since 1.0.0
	 *
	 * @param int $asset_id Asset primary key.
	 * @param int $user_id  Caller's user ID.
	 *
	 * @return bool
	 */
	public function owns_asset( int $asset_id, int $user_id ): bool {
		return null !== $this->repo->find_owned_by( $asset_id, $user_id );
	}

	/**
	 * `GET /assets` — list assets owned by the calling user.
	 *
	 * @since 1.0.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response
	 */
	public function index( \WP_REST_Request $request ): \WP_REST_Response {
		$user_id  = get_current_user_id();
		$page     = $this->read_int( $request, 'page', 1 );
		$per_page = $this->read_int( $request, 'per_page', 50 );

		$assets = $this->repo->find_by_user(
			$user_id,
			[
				'page'     => $page,
				'per_page' => $per_page,
			]
		);
		$total  = $this->repo->count_by_user( $user_id );

		$payload = [];
		foreach ( $assets as $asset ) {
			$payload[] = $asset->to_array();
		}

		return $this->paginated_response( $payload, $total, $per_page );
	}

	/**
	 * `DELETE /assets/:id` — delete an asset.
	 *
	 * One that something still shows answers 409 `imgsig_asset_in_use`
	 * with `used_by` and `can_force`. The owner may insist (`force=1`)
	 * when only their own signatures use it; when templates, company
	 * settings or colleagues do, only a team manager may (1.4.0).
	 *
	 * Removes the DB row first, then asks the active driver to drop
	 * the underlying object. A driver failure does NOT roll back the
	 * row deletion: the user-visible state (the asset is gone from
	 * the editor) wins; orphaned bytes can be reconciled later.
	 *
	 * @since 1.0.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function delete( \WP_REST_Request $request ) {
		$user_id  = get_current_user_id();
		$asset_id = (int) $request['id'];

		$asset = $this->repo->find_owned_by( $asset_id, $user_id );
		if ( null === $asset ) {
			return new \WP_Error(
				'imgsig_not_found',
				__( 'Asset not found.', 'imagina-signatures' ),
				[ 'status' => 404 ]
			);
		}

		$uses = $this->usage->of( $asset );
		if ( $uses['company'] || $uses['others'] > 0 || $uses['own'] > 0 ) {
			$shared    = $uses['company'] || $uses['others'] > 0;
			$can_force = ! $shared || current_user_can( CapabilitiesInstaller::CAP_MANAGE_TEAM );
			if ( ! $can_force || ! rest_sanitize_boolean( $request->get_param( 'force' ) ) ) {
				return new \WP_Error(
					'imgsig_asset_in_use',
					$shared
						? __( 'This image is used by company templates, settings or other people\'s signatures. Deleting it would break it in emails already sent.', 'imagina-signatures' )
						: __( 'Your signatures use this image. Deleting it would break it there and in emails already sent.', 'imagina-signatures' ),
					[
						'status'    => 409,
						'used_by'   => $uses,
						'can_force' => $can_force,
					]
				);
			}
		}

		$this->repo->delete( $asset_id );

		// Best-effort: ask the active driver to drop the bytes. We
		// only call it if the asset claims to live on the active
		// driver (otherwise we'd be calling an unrelated backend).
		try {
			$driver = $this->storage->active_driver();
			if ( $driver->get_id() === $asset->storage_driver ) {
				$driver->delete( $asset->storage_key );
			}
		} catch ( ImaginaSignaturesException $e ) {
			// Row is gone; surfacing a 500 here would confuse the
			// editor (deletion already succeeded from the user's
			// perspective). Log via the action hook for ops.
			do_action( 'imgsig/asset/delete_backend_failed', $asset, $e );
		}

		/** This action is documented in CLAUDE.md §26. */
		do_action( 'imgsig/asset/deleted', $asset_id, $asset );

		return rest_ensure_response( [ 'deleted' => true ] );
	}
}
