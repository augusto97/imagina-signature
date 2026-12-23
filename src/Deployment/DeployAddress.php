<?php
/**
 * Which address a person's signature may be deployed to.
 *
 * @package ImaginaSignatures\Deployment
 */

declare(strict_types=1);

namespace ImaginaSignatures\Deployment;

use ImaginaSignatures\Setup\CapabilitiesInstaller;

defined( 'ABSPATH' ) || exit;

/**
 * Gmail and the Outlook add-in find a mailbox by the WordPress account's
 * email address — and WordPress lets every user change their own
 * (`POST /wp/v2/users/me` doesn't even ask for confirmation), or register
 * with any address on sites with open registration. Trusting it blindly
 * would let an employee place their signature in somebody else's mailbox.
 *
 * So an address set by anyone who doesn't manage users is put ON HOLD:
 * nothing is deployed to it until a team manager approves it in the Team
 * console. What is trusted without a hold:
 *
 *  - an address set by a team manager or a user administrator;
 *  - an address set from WP-CLI or WP-Cron (imports, directory sync);
 *  - a change the user confirmed through the link WordPress emails to
 *    the NEW address (they can read that mailbox);
 *  - going back to the address that was trusted before.
 *
 * The hold lives in the user meta {@see self::META_KEY}; accounts without
 * it are trusted.
 *
 * @since 1.3.2
 */
final class DeployAddress {

	/**
	 * User meta: `{from, to, at}` while the current address is on hold.
	 */
	public const META_KEY = 'imgsig_address_hold';

	/**
	 * Registers the hooks.
	 *
	 * @since 1.3.2
	 *
	 * @return void
	 */
	public static function boot(): void {
		add_action( 'user_register', [ self::class, 'on_user_register' ], 10, 1 );
		add_action( 'profile_update', [ self::class, 'on_profile_update' ], 10, 2 );
	}

	/**
	 * A new account: hold its address unless someone trusted created it.
	 *
	 * @since 1.3.2
	 *
	 * @param int $user_id New user.
	 *
	 * @return void
	 */
	public static function on_user_register( $user_id ): void {
		$user = get_userdata( (int) $user_id );
		if ( ! $user instanceof \WP_User || self::actor_is_trusted( (int) $user_id ) ) {
			return;
		}
		self::hold( (int) $user_id, '', (string) $user->user_email );
	}

	/**
	 * An existing account: react to a changed email address.
	 *
	 * @since 1.3.2
	 *
	 * @param int           $user_id  User.
	 * @param \WP_User|null $old_user User data before the update.
	 *
	 * @return void
	 */
	public static function on_profile_update( $user_id, $old_user = null ): void {
		$user_id = (int) $user_id;
		$user    = get_userdata( $user_id );
		if ( ! $user instanceof \WP_User || ! is_object( $old_user ) || ! isset( $old_user->user_email ) ) {
			return;
		}
		$new = (string) $user->user_email;
		$old = (string) $old_user->user_email;
		if ( 0 === strcasecmp( $new, $old ) ) {
			return;
		}

		$held = self::get( $user_id );
		// The last trusted address: the one before the first untrusted change.
		$trusted = null !== $held ? $held['from'] : $old;

		if (
			( '' !== $trusted && 0 === strcasecmp( $new, $trusted ) )
			|| self::actor_is_trusted( $user_id )
			|| self::confirmed_by_email( $user_id, $new )
		) {
			self::approve( $user_id );
			return;
		}
		self::hold( $user_id, $trusted, $new );
	}

	/**
	 * Whether deployment to the user's current address is on hold.
	 *
	 * @since 1.3.2
	 *
	 * @param int $user_id User.
	 *
	 * @return bool
	 */
	public static function is_held( int $user_id ): bool {
		return null !== self::get( $user_id );
	}

	/**
	 * The hold of a user, or null when their address is trusted.
	 *
	 * @since 1.3.2
	 *
	 * @param int $user_id User.
	 *
	 * @return array{from: string, to: string, at: string}|null
	 */
	public static function get( int $user_id ): ?array {
		return self::parse( get_user_meta( $user_id, self::META_KEY, true ) );
	}

	/**
	 * Reads a raw meta value (the team console loads them in bulk).
	 *
	 * @since 1.3.2
	 *
	 * @param mixed $raw Meta value.
	 *
	 * @return array{from: string, to: string, at: string}|null
	 */
	public static function parse( $raw ): ?array {
		if ( ! is_array( $raw ) || empty( $raw['to'] ) ) {
			return null;
		}
		return [
			'from' => (string) ( $raw['from'] ?? '' ),
			'to'   => (string) $raw['to'],
			'at'   => (string) ( $raw['at'] ?? '' ),
		];
	}

	/**
	 * Trusts the user's current address.
	 *
	 * @since 1.3.2
	 *
	 * @param int $user_id User.
	 *
	 * @return bool True when a hold was lifted.
	 */
	public static function approve( int $user_id ): bool {
		$held = self::get( $user_id );
		if ( null === $held ) {
			return false;
		}
		delete_user_meta( $user_id, self::META_KEY );

		/**
		 * Fires when a held address becomes trusted again.
		 *
		 * @since 1.3.2
		 *
		 * @param int                                          $user_id User.
		 * @param array{from: string, to: string, at: string} $held    The lifted hold.
		 */
		do_action( 'imgsig/deploy/address_approved', $user_id, $held );
		return true;
	}

	/**
	 * Puts an address on hold.
	 *
	 * @param int    $user_id User.
	 * @param string $from    Last trusted address ('' for a new account).
	 * @param string $to      Address awaiting approval.
	 *
	 * @return void
	 */
	private static function hold( int $user_id, string $from, string $to ): void {
		update_user_meta(
			$user_id,
			self::META_KEY,
			[
				'from' => $from,
				'to'   => $to,
				'at'   => gmdate( 'Y-m-d H:i:s' ),
			]
		);

		/**
		 * Fires when deployment to a user's address is put on hold.
		 *
		 * @since 1.3.2
		 *
		 * @param int    $user_id User.
		 * @param string $from    Last trusted address ('' for a new account).
		 * @param string $to      Address awaiting approval.
		 */
		do_action( 'imgsig/deploy/address_held', $user_id, $from, $to );
	}

	/**
	 * Whether whoever is making this change may set deployment addresses.
	 *
	 * @param int $user_id Account being created or changed.
	 *
	 * @return bool
	 */
	private static function actor_is_trusted( int $user_id ): bool {
		$trusted = ( defined( 'WP_CLI' ) && WP_CLI )
			|| wp_doing_cron()
			|| current_user_can( CapabilitiesInstaller::CAP_MANAGE_TEAM )
			|| current_user_can( 'edit_users' );

		/**
		 * Filters whether the current request may set the address a
		 * signature is deployed to without approval. Return true for a
		 * single-sign-on or directory plugin that provisions accounts
		 * with verified addresses.
		 *
		 * @since 1.3.2
		 *
		 * @param bool $trusted Default decision.
		 * @param int  $user_id Account being created or changed.
		 */
		return (bool) apply_filters( 'imgsig/deploy/address_is_trusted', $trusted, $user_id );
	}

	/**
	 * Whether this request is the confirmation link WordPress emails to a
	 * NEW address (`profile.php?newuseremail=<hash>`). The stored hash is
	 * compared with the one in the request: having asked for the change
	 * is not enough, the link must have been opened.
	 *
	 * @param int    $user_id User.
	 * @param string $email   New address.
	 *
	 * @return bool
	 */
	private static function confirmed_by_email( int $user_id, string $email ): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- compared against the secret WordPress mailed.
		$sent    = isset( $_GET['newuseremail'] ) && is_string( $_GET['newuseremail'] ) ? sanitize_text_field( wp_unslash( $_GET['newuseremail'] ) ) : '';
		$pending = get_user_meta( $user_id, '_new_email', true );
		return '' !== $sent
			&& is_array( $pending )
			&& ! empty( $pending['hash'] )
			&& hash_equals( (string) $pending['hash'], $sent )
			&& 0 === strcasecmp( (string) ( $pending['newemail'] ?? '' ), $email );
	}
}
