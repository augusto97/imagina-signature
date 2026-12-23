<?php
/**
 * Loads what {@see Readiness} needs, for one person or hundreds.
 *
 * @package ImaginaSignatures\Deployment
 */

declare(strict_types=1);

namespace ImaginaSignatures\Deployment;

use ImaginaSignatures\Deployment\Gmail\GmailPusher;
use ImaginaSignatures\Deployment\Gmail\GmailSettings;
use ImaginaSignatures\Directory\ProfileFields;
use ImaginaSignatures\Hooks\Filters;
use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Repositories\SignatureRepository;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Settings\BrandKit;
use ImaginaSignatures\Settings\SystemVariables;
use ImaginaSignatures\Team\TeamRows;

defined( 'ABSPATH' ) || exit;

/**
 * The review shown before a Gmail push or an invitation, and the check
 * automatic deployments make for each person. {@see for_users()} costs
 * the same handful of queries for one person or a whole page of them.
 *
 * Not `final` so PHPUnit can double it.
 *
 * @since 1.4.0
 */
class ReadinessReport {

	/**
	 * Example values of the shipped templates, by variable.
	 *
	 * @var array<string, string[]>|null
	 */
	private static ?array $samples = null;

	/**
	 * @var SignatureRepository
	 */
	private SignatureRepository $signatures;

	/**
	 * @var GmailSettings|null
	 */
	private ?GmailSettings $gmail;

	/**
	 * Values that are the same for everyone, loaded once per request.
	 *
	 * @var array{kit: array<string, mixed>, profile: array<string, string>, config: array<string, mixed>}|null
	 */
	private ?array $shared = null;

	/**
	 * Brings each signature up to date before it is reviewed.
	 *
	 * @var SignatureService|null
	 */
	private ?SignatureService $service;

	/**
	 * @param SignatureRepository   $signatures Signatures.
	 * @param SignatureService|null $service    Brings each one up to date before it is reviewed.
	 * @param GmailSettings|null    $gmail      Google Workspace settings (allowed domains).
	 */
	public function __construct( SignatureRepository $signatures, ?SignatureService $service = null, ?GmailSettings $gmail = null ) {
		$this->signatures = $signatures;
		$this->service    = $service;
		$this->gmail      = $gmail;
	}

	/**
	 * Reviews several people.
	 *
	 * @since 1.4.0
	 *
	 * @param int[]  $user_ids People, in the order wanted.
	 * @param string $channel  {@see Readiness::CHANNEL_GMAIL} or `CHANNEL_INSTALL`.
	 *
	 * @return array<int, array{user: \WP_User, signature_id: int, issues: array<int, array<string, string>>}> By user id; deleted users are absent.
	 */
	public function for_users( array $user_ids, string $channel ): array {
		$user_ids = array_values( array_unique( array_filter( array_map( 'intval', $user_ids ) ) ) );
		if ( empty( $user_ids ) ) {
			return [];
		}

		cache_users( $user_ids );
		$owned   = $this->signatures->summaries_for_users( $user_ids );
		$primary = [];
		foreach ( $user_ids as $user_id ) {
			$signature = TeamRows::primary_of( $owned[ $user_id ] ?? [], (int) get_user_meta( $user_id, SignatureService::PRIMARY_META_KEY, true ) );
			if ( null !== $signature ) {
				$primary[ $user_id ] = $signature->id;
			}
		}
		$rows = $this->signatures->find_many( array_values( $primary ) );

		$out = [];
		foreach ( $user_ids as $user_id ) {
			$user = get_userdata( $user_id );
			if ( ! $user instanceof \WP_User ) {
				continue;
			}
			$signature = $rows[ $primary[ $user_id ] ?? 0 ] ?? null;
			if ( null !== $signature && null !== $this->service ) {
				$signature = $this->service->current( $signature );
			}
			$out[ $user_id ] = [
				'user'         => $user,
				'signature_id' => null !== $signature ? $signature->id : 0,
				'issues'       => $this->check( $user, $signature, $channel ),
			];
		}
		return $out;
	}

	/**
	 * Reviews one person whose signature is already loaded.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_User       $user      Person.
	 * @param Signature|null $signature Their primary signature (full row).
	 * @param string         $channel   Channel.
	 *
	 * @return array<int, array<string, string>> {@see Readiness::check()}.
	 */
	public function check( \WP_User $user, ?Signature $signature, string $channel ): array {
		$shared  = $this->shared();
		$user_id = (int) $user->ID;
		$gmail   = Readiness::CHANNEL_GMAIL === $channel;
		$email   = $gmail ? GmailPusher::email_for( $user ) : ( is_email( (string) $user->user_email ) ? (string) $user->user_email : '' );
		$issues  = Readiness::check(
			[
				'display_name' => (string) $user->display_name,
				'login'        => (string) $user->user_login,
				'email'        => $email,
				'domain_ok'    => ! $gmail || null === $this->gmail || ! $this->gmail->is_configured() || $this->gmail->is_domain_allowed( $email ),
				'address_held' => DeployAddress::is_held( $user_id ),
				'signature'    => null === $signature ? null : [
					'status' => $signature->status,
					'html'   => $signature->is_html_stale() ? '' : $signature->html_cache,
					'schema' => (array) json_decode( $signature->json_content, true ),
				],
				'variables'    => SystemVariables::for_user( $user, $shared['kit'], ProfileFields::values_for( $user_id, $shared['config'] ) ),
				'profile'      => $shared['profile'],
				'samples'      => self::samples(),
				'assets_url'   => SystemVariables::assets_url(),
				'channel'      => $channel,
				'max_html'     => GmailPusher::max_signature_length(),
			]
		);

		/**
		 * Filters what the review found for one person.
		 *
		 * @since 1.4.0
		 *
		 * @param array<int, array<string, string>> $issues  `code`, `level` (error|warning), `message`, `fix`, `field?`, `value?`.
		 * @param int                               $user_id Person.
		 * @param string                            $channel `gmail` | `install`.
		 */
		$filtered = apply_filters( Filters::DEPLOY_READINESS_ISSUES, $issues, $user_id, $channel );
		return is_array( $filtered ) ? array_values( array_filter( $filtered, 'is_array' ) ) : $issues;
	}

	/**
	 * The first problem that keeps this person out of an automatic
	 * deployment, or null when there is none.
	 *
	 * @since 1.4.0
	 *
	 * @param \WP_User  $user      Person.
	 * @param Signature $signature Their primary signature.
	 * @param string    $channel   Channel.
	 *
	 * @return array<string, string>|null
	 */
	public function first_error( \WP_User $user, Signature $signature, string $channel ): ?array {
		foreach ( $this->check( $user, $signature, $channel ) as $issue ) {
			if ( Readiness::LEVEL_ERROR === ( $issue['level'] ?? '' ) ) {
				return $issue;
			}
		}
		return null;
	}

	/**
	 * Example values the shipped templates fill in, by variable: what a
	 * person sees in their signature until their profile is completed.
	 *
	 * @since 1.4.0
	 *
	 * @return array<string, string[]>
	 */
	public static function samples(): array {
		if ( null !== self::$samples ) {
			return self::$samples;
		}
		$samples = [];
		$files   = defined( 'IMGSIG_PATH' ) ? glob( trailingslashit( IMGSIG_PATH ) . 'templates/*.json' ) : [];
		foreach ( is_array( $files ) ? $files : [] as $file ) {
			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local file of the plugin.
			$schema = json_decode( (string) file_get_contents( $file ), true );
			foreach ( is_array( $schema['variables'] ?? null ) ? $schema['variables'] : [] as $key => $value ) {
				if ( is_string( $value ) && '' !== $value ) {
					$samples[ (string) $key ][ $value ] = $value;
				}
			}
		}
		self::$samples = array_map( 'array_values', $samples );
		return self::$samples;
	}

	/**
	 * Company data and profile field definitions.
	 *
	 * @return array{kit: array<string, mixed>, profile: array<string, string>, config: array<string, mixed>}
	 */
	private function shared(): array {
		if ( null === $this->shared ) {
			$config       = ProfileFields::config();
			$this->shared = [
				'kit'     => BrandKit::current(),
				'profile' => array_column( ProfileFields::public_definitions( $config ), 'label', 'key' ),
				'config'  => $config,
			];
		}
		return $this->shared;
	}
}
