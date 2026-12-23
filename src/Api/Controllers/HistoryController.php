<?php
/**
 * Version history endpoints.
 *
 * @package ImaginaSignatures\Api\Controllers
 */

declare(strict_types=1);

namespace ImaginaSignatures\Api\Controllers;

use ImaginaSignatures\Api\BaseController;
use ImaginaSignatures\Api\Middleware\CapabilityCheck;
use ImaginaSignatures\Api\Middleware\OwnershipCheck;
use ImaginaSignatures\Api\Middleware\RateLimiter;
use ImaginaSignatures\Exceptions\ImaginaSignaturesException;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Repositories\TemplateRepository;
use ImaginaSignatures\Services\SchemaShape;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Services\TemplatePropagator;
use ImaginaSignatures\Services\TemplateService;
use ImaginaSignatures\Services\VersionHistory;
use ImaginaSignatures\Setup\CapabilitiesInstaller;
use ImaginaSignatures\Setup\DefaultTemplatesSeeder;
use ImaginaSignatures\Team\OnBehalf;

defined( 'ABSPATH' ) || exit;

/**
 * Earlier versions of signatures and templates (1.4.0).
 *
 *  - `GET  /signatures/:id/revisions`               list, newest first
 *  - `POST /signatures/:id/revisions`               keep unsaved work there
 *  - `GET  /signatures/:id/revisions/:rid`          one, with its content
 *  - `POST /signatures/:id/revisions/:rid/restore`  put it back
 *  - the same (but the second) under `/templates/:id/revisions`
 *
 * Whoever may read and save a signature may use its history: the owner,
 * or a team manager on their behalf. Template history needs
 * `imgsig_manage_templates`.
 *
 * @since 1.4.0
 */
final class HistoryController extends BaseController {

	/**
	 * Restores and set-aside copies, per user and hour.
	 */
	private const RL_ACTION = 'history_write';
	private const RL_MAX    = 120;

	/**
	 * @var VersionHistory
	 */
	private VersionHistory $history;

	/**
	 * @var SignatureService
	 */
	private SignatureService $signatures;

	/**
	 * @var SignatureRepository
	 */
	private SignatureRepository $signature_repo;

	/**
	 * @var TemplateService
	 */
	private TemplateService $templates;

	/**
	 * @var TemplateRepository
	 */
	private TemplateRepository $template_repo;

	/**
	 * @var TemplatePropagator
	 */
	private TemplatePropagator $propagator;

	/**
	 * @var RateLimiter
	 */
	private RateLimiter $rate_limiter;

	/**
	 * @param VersionHistory      $history        Version history.
	 * @param SignatureService    $signatures     Signature service.
	 * @param SignatureRepository $signature_repo Signature repository.
	 * @param TemplateService     $templates      Template service.
	 * @param TemplateRepository  $template_repo  Template repository.
	 * @param TemplatePropagator  $propagator     Sends a restored design to the signatures that follow it.
	 * @param RateLimiter         $rate_limiter   Rate limiter.
	 */
	public function __construct(
		VersionHistory $history,
		SignatureService $signatures,
		SignatureRepository $signature_repo,
		TemplateService $templates,
		TemplateRepository $template_repo,
		TemplatePropagator $propagator,
		RateLimiter $rate_limiter
	) {
		$this->history        = $history;
		$this->signatures     = $signatures;
		$this->signature_repo = $signature_repo;
		$this->templates      = $templates;
		$this->template_repo  = $template_repo;
		$this->propagator     = $propagator;
		$this->rate_limiter   = $rate_limiter;
	}

	/**
	 * @inheritDoc
	 */
	public function register_routes(): void {
		$repo           = $this->signature_repo;
		$signature_gate = ( new OwnershipCheck(
			CapabilitiesInstaller::CAP_USE,
			static function ( int $signature_id, int $user_id ) use ( $repo ): bool {
				return $repo->exists_owned_by( $signature_id, $user_id );
			},
			'id',
			static function ( int $signature_id ) use ( $repo ): bool {
				return OnBehalf::current_user_can_edit( $repo->owner_of( $signature_id ) );
			}
		) )->callback();
		$template_gate  = CapabilityCheck::require_capability( CapabilitiesInstaller::CAP_MANAGE_TEMPLATES );

		register_rest_route(
			self::NAMESPACE,
			'/signatures/(?P<id>\d+)/revisions',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'signature_versions' ],
					'permission_callback' => $signature_gate,
				],
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'set_aside' ],
					'permission_callback' => $signature_gate,
					'args'                => [
						'name'         => [
							'type'              => 'string',
							'sanitize_callback' => 'sanitize_text_field',
						],
						// Validated and sanitised like a save.
						'json_content' => [
							'type'     => 'object',
							'required' => true,
						],
					],
				],
			]
		);
		register_rest_route(
			self::NAMESPACE,
			'/signatures/(?P<id>\d+)/revisions/(?P<rid>\d+)',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'signature_version' ],
					'permission_callback' => $signature_gate,
				],
			]
		);
		register_rest_route(
			self::NAMESPACE,
			'/signatures/(?P<id>\d+)/revisions/(?P<rid>\d+)/restore',
			[
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'restore_signature' ],
					'permission_callback' => $signature_gate,
				],
			]
		);

		register_rest_route(
			self::NAMESPACE,
			'/templates/(?P<id>\d+)/revisions',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'template_versions' ],
					'permission_callback' => $template_gate,
				],
			]
		);
		register_rest_route(
			self::NAMESPACE,
			'/templates/(?P<id>\d+)/revisions/(?P<rid>\d+)',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'template_version' ],
					'permission_callback' => $template_gate,
				],
			]
		);
		register_rest_route(
			self::NAMESPACE,
			'/templates/(?P<id>\d+)/revisions/(?P<rid>\d+)/restore',
			[
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'restore_template' ],
					'permission_callback' => $template_gate,
				],
			]
		);
	}

	/**
	 * `GET /signatures/:id/revisions`.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response
	 */
	public function signature_versions( \WP_REST_Request $request ): \WP_REST_Response {
		return rest_ensure_response( $this->history->list( VersionHistory::SIGNATURE, (int) $request['id'] ) );
	}

	/**
	 * `GET /signatures/:id/revisions/:rid` — `json_content` is what
	 * restoring it would put back; `partial` tells that it isn't the whole
	 * version, because the company controls the design.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function signature_version( \WP_REST_Request $request ) {
		$signature_id = (int) $request['id'];
		$signature    = $this->signature_repo->find( $signature_id );
		$version      = $this->history->find( VersionHistory::SIGNATURE, $signature_id, (int) $request['rid'] );
		if ( null === $signature || null === $version ) {
			return self::version_not_found();
		}

		$content = $this->signatures->restorable_content( $signature, (string) $version['json_content'] );
		return rest_ensure_response(
			VersionHistory::present( $version ) + [
				'json_content' => SchemaShape::restore_objects( $content ),
				'partial'      => $this->signatures->is_company_managed( $signature ),
			]
		);
	}

	/**
	 * `POST /signatures/:id/revisions/:rid/restore`. Answers the saved
	 * signature, like `PATCH /signatures/:id`.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function restore_signature( \WP_REST_Request $request ) {
		$signature_id = (int) $request['id'];
		$editor_id    = get_current_user_id();
		$owner        = OnBehalf::acting_owner( $this->signature_repo, $signature_id );
		$version      = $this->history->find( VersionHistory::SIGNATURE, $signature_id, (int) $request['rid'] );
		if ( null === $version ) {
			return self::version_not_found();
		}

		try {
			$this->rate_limiter->check( self::RL_ACTION, $editor_id, self::RL_MAX, HOUR_IN_SECONDS );
			$signature = $this->signatures->restore_version( $signature_id, $owner, (string) $version['json_content'] );
		} catch ( ImaginaSignaturesException $e ) {
			return $this->exception_to_wp_error( $e );
		} catch ( \RuntimeException $e ) {
			return self::write_failed( $e );
		}

		$response = $signature->to_array();
		if ( $owner !== $editor_id ) {
			OnBehalf::announce( $signature, $editor_id, [ 'json_content' ] );
			$response['on_behalf'] = true;
		}
		return rest_ensure_response( $response );
	}

	/**
	 * `POST /signatures/:id/revisions` — keeps a design that could not be
	 * saved, because the user chose the version somebody else saved.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function set_aside( \WP_REST_Request $request ) {
		$signature_id = (int) $request['id'];
		$data         = [ 'json_content' => $request->get_param( 'json_content' ) ];
		if ( is_string( $request->get_param( 'name' ) ) && '' !== $request->get_param( 'name' ) ) {
			$data['name'] = $request->get_param( 'name' );
		}

		try {
			$this->rate_limiter->check( self::RL_ACTION, get_current_user_id(), self::RL_MAX, HOUR_IN_SECONDS );
			$kept = $this->signatures->set_aside( $signature_id, OnBehalf::acting_owner( $this->signature_repo, $signature_id ), $data );
		} catch ( ImaginaSignaturesException $e ) {
			return $this->exception_to_wp_error( $e );
		}
		if ( ! $kept ) {
			return self::write_failed( null );
		}

		$response = rest_ensure_response( [ 'kept' => true ] );
		$response->set_status( 201 );
		return $response;
	}

	/**
	 * `GET /templates/:id/revisions`.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function template_versions( \WP_REST_Request $request ) {
		if ( null === $this->template_repo->find( (int) $request['id'] ) ) {
			return self::template_not_found();
		}
		return rest_ensure_response( $this->history->list( VersionHistory::TEMPLATE, (int) $request['id'] ) );
	}

	/**
	 * `GET /templates/:id/revisions/:rid`.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function template_version( \WP_REST_Request $request ) {
		$template_id = (int) $request['id'];
		if ( null === $this->template_repo->find( $template_id ) ) {
			return self::template_not_found();
		}
		$version = $this->history->find( VersionHistory::TEMPLATE, $template_id, (int) $request['rid'] );
		$content = null !== $version ? json_decode( (string) $version['json_content'], true ) : null;
		if ( null === $version || ! is_array( $content ) ) {
			return self::version_not_found();
		}
		return rest_ensure_response(
			VersionHistory::present( $version ) + [
				'json_content' => SchemaShape::restore_objects( $content ),
				'partial'      => false,
			]
		);
	}

	/**
	 * `POST /templates/:id/revisions/:rid/restore`. Answers the saved
	 * template with `propagation`, like `PATCH /templates/:id`.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function restore_template( \WP_REST_Request $request ) {
		$template_id = (int) $request['id'];
		$version     = $this->history->find( VersionHistory::TEMPLATE, $template_id, (int) $request['rid'] );
		if ( null === $version ) {
			return self::version_not_found();
		}

		try {
			$this->rate_limiter->check( self::RL_ACTION, get_current_user_id(), self::RL_MAX, HOUR_IN_SECONDS );
			$template = $this->templates->restore_version( $template_id, (string) $version['json_content'] );
		} catch ( ImaginaSignaturesException $e ) {
			return $this->exception_to_wp_error( $e );
		} catch ( \RuntimeException $e ) {
			return self::write_failed( $e );
		}

		$response                = DefaultTemplatesSeeder::localize( $template->to_array() );
		$response['propagation'] = $this->propagator->propagate( $template->id );
		return rest_ensure_response( $response );
	}

	/**
	 * 404: no such version of this signature / template.
	 *
	 * @return \WP_Error
	 */
	private static function version_not_found(): \WP_Error {
		return new \WP_Error(
			'imgsig_not_found',
			__( 'That version is not available any more. Only the latest ones are kept.', 'imagina-signatures' ),
			[ 'status' => 404 ]
		);
	}

	/**
	 * 404: no such template.
	 *
	 * @return \WP_Error
	 */
	private static function template_not_found(): \WP_Error {
		return new \WP_Error(
			'imgsig_not_found',
			__( 'Template not found.', 'imagina-signatures' ),
			[ 'status' => 404 ]
		);
	}

	/**
	 * 500: the database refused the write (the detail goes to the log).
	 *
	 * @param \RuntimeException|null $e What happened.
	 *
	 * @return \WP_Error
	 */
	private static function write_failed( ?\RuntimeException $e ): \WP_Error {
		if ( null !== $e ) {
			// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
			error_log( '[imagina-signatures] history write failed: ' . $e->getMessage() );
		}
		return new \WP_Error(
			'imgsig_persistence_failed',
			__( 'The version could not be saved because of a server error. Please try again.', 'imagina-signatures' ),
			[ 'status' => 500 ]
		);
	}
}
