<?php
/**
 * Pushes a user's primary signature to Gmail.
 *
 * @package ImaginaSignatures\Deployment\Gmail
 */

declare(strict_types=1);

namespace ImaginaSignatures\Deployment\Gmail;

use ImaginaSignatures\Deployment\DeployAddress;
use ImaginaSignatures\Deployment\DeploymentStatus;
use ImaginaSignatures\Deployment\Readiness;
use ImaginaSignatures\Deployment\ReadinessReport;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Setup\CapabilitiesInstaller;

defined( 'ABSPATH' ) || exit;

/**
 * Writes one user's primary signature, drawn by the server from its
 * design and their current details, into their Gmail send-as settings.
 *
 * Skip rules, in order:
 *  1. no service account stored              → `not_configured`
 *  2. no such user / no valid email          → `user_not_found` / `no_email`
 *  3. address outside the allowed domains    → `domain_not_allowed`
 *  4. no signature                           → `no_signature`
 *  5. empty, or it couldn't be drawn         → `not_drawn`
 *  6. same `html_hash` already pushed OK     → `up_to_date` (unless forced)
 *
 * Then the HTML is PATCHed onto the user's own address (the primary
 * send-as) and, with the "aliases" toggle, onto every verified alias in
 * an allowed domain. The outcome is recorded in
 * {@see DeploymentStatus} channel `gmail`:
 * `{at, hash, error|null, error_code, status, message, checked_at, send_as, signature_id, retries}`
 * — `at` / `hash` only move on success, so the team console can always
 * compare the deployed hash with the current one.
 *
 * Every outcome fires `imgsig/gmail/push_completed` (the scheduler uses
 * it to retry temporary failures).
 *
 * Not `final` so PHPUnit can double it.
 *
 * @since 1.3.0
 */
class GmailPusher {

	/** DeploymentStatus channel. */
	public const CHANNEL = 'gmail';

	/** Gmail's signature limit (characters, HTML included). */
	public const MAX_SIGNATURE_LENGTH = 10000;

	/**
	 * @var GmailSettings
	 */
	private GmailSettings $settings;

	/**
	 * @var GmailApi
	 */
	private GmailApi $api;

	/**
	 * @var SignatureService
	 */
	private SignatureService $signatures;

	/**
	 * @var ReadinessReport|null
	 */
	private ?ReadinessReport $readiness;

	/**
	 * User being pushed right now (0 = none).
	 *
	 * @var int
	 */
	private int $pushing = 0;

	/**
	 * @param GmailSettings        $settings   Settings.
	 * @param GmailApi             $api        Gmail API client.
	 * @param SignatureService     $signatures Resolves each user's primary signature.
	 * @param ReadinessReport|null $readiness  Review made before each push (null: none).
	 */
	public function __construct( GmailSettings $settings, GmailApi $api, SignatureService $signatures, ?ReadinessReport $readiness = null ) {
		$this->settings   = $settings;
		$this->api        = $api;
		$this->signatures = $signatures;
		$this->readiness  = $readiness;
	}

	/**
	 * Pushes one user's primary signature.
	 *
	 * @since 1.3.0
	 *
	 * @param int  $user_id          User.
	 * @param bool $force            Push even when the same HTML was already pushed.
	 * @param bool $include_problems Push even when the review finds errors (1.4.0): only when
	 *                               an administrator saw them and chose to.
	 *
	 * @return PushResult
	 */
	public function push_user( int $user_id, bool $force = false, bool $include_problems = false ): PushResult {
		$this->pushing = $user_id;
		try {
			$result = $this->run( $user_id, $force, $include_problems );
		} finally {
			$this->pushing = 0;
		}

		/**
		 * Fires after every Gmail push attempt (including skips).
		 *
		 * @since 1.3.0
		 *
		 * @param PushResult $result Outcome.
		 */
		do_action( 'imgsig/gmail/push_completed', $result );

		return $result;
	}

	/**
	 * Whether this user's signature is on its way right now: drawing it
	 * for the push announces that it changed, which needn't queue another.
	 *
	 * @since 1.4.0
	 *
	 * @param int $user_id User.
	 *
	 * @return bool
	 */
	public function is_pushing( int $user_id ): bool {
		return $user_id > 0 && $user_id === $this->pushing;
	}

	/**
	 * Push implementation.
	 *
	 * @param int  $user_id          User.
	 * @param bool $force            Ignore the same-hash rule.
	 * @param bool $include_problems Ignore the review.
	 *
	 * @return PushResult
	 */
	private function run( int $user_id, bool $force, bool $include_problems ): PushResult {
		if ( ! $this->settings->is_configured() ) {
			return new PushResult( $user_id, PushResult::NOT_CONFIGURED, __( 'Google Workspace is not connected.', 'imagina-signatures' ) );
		}

		$user = $user_id > 0 ? get_userdata( $user_id ) : false;
		if ( ! $user ) {
			return new PushResult( $user_id, PushResult::USER_NOT_FOUND, __( 'This user no longer exists.', 'imagina-signatures' ) );
		}

		$email = self::email_for( $user );
		$name  = (string) $user->display_name;

		if ( '' === $email ) {
			return $this->skip( $user_id, $email, $name, PushResult::NO_EMAIL, __( 'This user has no valid email address.', 'imagina-signatures' ) );
		}

		if ( ! user_can( $user, CapabilitiesInstaller::CAP_USE ) ) {
			return $this->skip( $user_id, $email, $name, PushResult::NO_ACCESS, __( 'This person can no longer use signatures, so nothing is sent to their mailbox.', 'imagina-signatures' ) );
		}

		if ( DeployAddress::is_held( $user_id ) ) {
			return $this->skip( $user_id, $email, $name, PushResult::ADDRESS_HELD, __( 'This person changed their own email address. Approve it on the Team page before anything is sent to it.', 'imagina-signatures' ) );
		}

		if ( ! $this->settings->is_domain_allowed( $email ) ) {
			return $this->skip(
				$user_id,
				$email,
				$name,
				PushResult::DOMAIN_NOT_ALLOWED,
				sprintf(
					/* translators: %s: email domain. */
					__( '%s is not one of the allowed Google Workspace domains.', 'imagina-signatures' ),
					GmailSettings::domain_of( $email )
				)
			);
		}

		$signature = $this->signatures->current_primary( $user_id );
		if ( null === $signature ) {
			return $this->skip( $user_id, $email, $name, PushResult::NO_SIGNATURE, __( 'This user has no signature yet.', 'imagina-signatures' ) );
		}
		if ( ! $signature->is_ready() ) {
			return $this->skip( $user_id, $email, $name, PushResult::DRAFT, __( 'The signature is still a draft. Mark it as ready to send it.', 'imagina-signatures' ) );
		}

		$html = (string) $signature->html_cache;
		if ( '' === trim( $html ) || $signature->is_html_stale() ) {
			return $this->skip( $user_id, $email, $name, PushResult::NOT_DRAWN, __( 'The signature is empty or couldn’t be generated. Open it in the editor to check it.', 'imagina-signatures' ) );
		}

		$hash    = null !== $signature->html_hash && '' !== $signature->html_hash ? $signature->html_hash : hash( 'sha256', $html );
		$current = DeploymentStatus::get( $user_id )[ self::CHANNEL ] ?? [];

		if ( ! $force && is_string( $current['hash'] ?? null ) && hash_equals( $current['hash'], $hash ) && empty( $current['error'] ) ) {
			$result        = new PushResult( $user_id, PushResult::UP_TO_DATE, __( 'Already up to date in Gmail.', 'imagina-signatures' ) );
			$result->email = $email;
			$result->name  = $name;
			return $result;
		}

		// Nobody gets a signature with sample data or broken links in it
		// unless an administrator insists.
		$problem = $include_problems || null === $this->readiness ? null : $this->readiness->first_error( $user, $signature, Readiness::CHANNEL_GMAIL );
		if ( null !== $problem ) {
			$result         = $this->skip( $user_id, $email, $name, PushResult::NOT_READY, (string) $problem['message'] );
			$result->reason = (string) $problem['code'];
			return $result;
		}

		/**
		 * Filters the HTML written to a user's Gmail signature.
		 *
		 * @since 1.3.0
		 *
		 * @param string                                $html      Compiled signature fragment.
		 * @param int                                   $user_id   User.
		 * @param \ImaginaSignatures\Models\Signature $signature Primary signature.
		 */
		$html = (string) apply_filters( 'imgsig/gmail/signature_html', $html, $user_id, $signature );

		try {
			$this->assert_length( $html );

			$targets = [ $email ];
			if ( $this->settings->push_aliases() ) {
				foreach ( $this->api->list_send_as( $email ) as $address ) {
					$verified = $address['is_primary'] || 'accepted' === strtolower( $address['verification_status'] );
					if ( $verified && $this->settings->is_domain_allowed( $address['email'] ) ) {
						$targets[] = $address['email'];
					}
				}
			}
			$targets = array_values( array_unique( array_map( 'strtolower', $targets ) ) );

			foreach ( $targets as $target ) {
				$this->api->update_signature( $email, $target, $html );
			}
		} catch ( GmailException $e ) {
			$result          = PushResult::failed( $user_id, $e );
			$result->email   = $email;
			$result->name    = $name;
			$result->retries = $e->is_retryable() ? (int) ( $current['retries'] ?? 0 ) + 1 : 0;

			DeploymentStatus::set(
				$user_id,
				self::CHANNEL,
				[
					'status'     => $result->status,
					'error'      => $e->getMessage(),
					'error_code' => $e->reason(),
					'message'    => '',
					'checked_at' => gmdate( 'Y-m-d H:i:s' ),
					'retries'    => $result->retries,
				]
			);
			return $result;
		}

		$now = gmdate( 'Y-m-d H:i:s' );
		DeploymentStatus::set(
			$user_id,
			self::CHANNEL,
			[
				'at'           => $now,
				'hash'         => $hash,
				'error'        => null,
				'error_code'   => null,
				'status'       => PushResult::PUSHED,
				'message'      => '',
				'checked_at'   => $now,
				'signature_id' => $signature->id,
				'send_as'      => $targets,
				'retries'      => 0,
			]
		);

		$result          = new PushResult( $user_id, PushResult::PUSHED );
		$result->email   = $email;
		$result->name    = $name;
		$result->send_as = $targets;
		return $result;
	}

	/**
	 * Records a skip (only when it differs from what is recorded, so a
	 * daily sync doesn't rewrite the same status every day) and returns
	 * the result.
	 *
	 * @param int    $user_id User.
	 * @param string $email   Address.
	 * @param string $name    Display name.
	 * @param string $status  Skip status.
	 * @param string $message Explanation.
	 *
	 * @return PushResult
	 */
	private function skip( int $user_id, string $email, string $name, string $status, string $message ): PushResult {
		$current = DeploymentStatus::get( $user_id )[ self::CHANNEL ] ?? [];
		if ( ( $current['status'] ?? '' ) !== $status || ( $current['message'] ?? '' ) !== $message || ! empty( $current['error'] ) ) {
			DeploymentStatus::set(
				$user_id,
				self::CHANNEL,
				[
					'status'     => $status,
					'message'    => $message,
					'error'      => null,
					'error_code' => null,
					'checked_at' => gmdate( 'Y-m-d H:i:s' ),
				]
			);
		}

		$result        = new PushResult( $user_id, $status, $message );
		$result->email = $email;
		$result->name  = $name;
		return $result;
	}

	/**
	 * Address used for Gmail ('' when invalid).
	 *
	 * @since 1.4.0 Public and static: the review needs it too.
	 *
	 * @param \WP_User $user User.
	 *
	 * @return string
	 */
	public static function email_for( $user ): string {
		/**
		 * Filters the Google Workspace address a user's signature is
		 * pushed to (default: their WordPress email). Useful when
		 * WordPress emails differ from Workspace primary addresses.
		 *
		 * @since 1.3.0
		 *
		 * @param string   $email   Address.
		 * @param \WP_User $user    User.
		 */
		$email = strtolower( trim( (string) apply_filters( 'imgsig/gmail/user_email', (string) $user->user_email, $user ) ) );
		return '' !== $email && is_email( $email ) ? $email : '';
	}

	/**
	 * Longest signature sent to Gmail, in characters (0 = no limit).
	 *
	 * @since 1.4.0
	 *
	 * @return int
	 */
	public static function max_signature_length(): int {
		/**
		 * Filters the longest signature (characters, HTML included) the
		 * plugin sends to Gmail. Return 0 to disable the check.
		 *
		 * @since 1.3.0
		 *
		 * @param int $max Default 10000 (Gmail's limit).
		 */
		return max( 0, (int) apply_filters( 'imgsig/gmail/max_signature_length', self::MAX_SIGNATURE_LENGTH ) );
	}

	/**
	 * Refuses HTML longer than Gmail accepts.
	 *
	 * @param string $html Signature HTML.
	 *
	 * @return void
	 *
	 * @throws GmailException When too long.
	 */
	private function assert_length( string $html ): void {
		$max    = self::max_signature_length();
		$length = function_exists( 'mb_strlen' ) ? mb_strlen( $html, 'UTF-8' ) : strlen( $html );

		if ( $max > 0 && $length > $max ) {
			throw new GmailException(
				GmailException::TOO_LONG,
				sprintf(
					/* translators: 1: signature length, 2: Gmail's maximum. */
					__( 'The signature HTML is %1$d characters long; Gmail accepts at most %2$d. Simplify the signature (fewer blocks or shorter texts) and save it again.', 'imagina-signatures' ),
					$length,
					$max
				)
			);
		}
	}
}
