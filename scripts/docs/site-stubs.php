<?php
/**
 * Plugin Name: Imagina Signatures — help screenshots (temporary)
 *
 * `scripts/docs-screenshots.cjs` copies this file to the test site's
 * `mu-plugins/` folder and removes it when it ends. It keeps the site
 * inside this machine and lets it look like a published one:
 *
 *  - requests that arrive through the script's HTTPS proxy, and WP-CLI, count
 *    as HTTPS (the plugin's own images take their address from that);
 *  - requests to the site itself go to the local server;
 *  - Google answers like a well-configured Google Workspace, except for one
 *    person whose account doesn't exist there;
 *  - avatars are the photos of the plugin's profiles, not Gravatar's;
 *  - no other request and no email leaves the machine.
 *
 * @package ImaginaSignatures\Docs
 */

declare(strict_types=1);

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// phpcs:ignore WordPress.Security.ValidatedSanitizedInput
if ( defined( 'WP_CLI' ) || 'https' === ( $_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '' ) ) {
	$_SERVER['HTTPS'] = 'on';
}

add_filter( 'pre_wp_mail', '__return_true' );

add_filter(
	'get_avatar_url',
	static function ( $url, $who ) {
		$user    = $who instanceof WP_User ? $who->ID : ( is_numeric( $who ) ? (int) $who : (int) email_exists( is_string( $who ) ? $who : '' ) );
		$profile = get_user_meta( $user, 'imgsig_profile', true );
		return is_array( $profile ) && ! empty( $profile['photo_url'] ) ? $profile['photo_url'] : plugins_url( 'imagina-signatures/assets/templates/avatar-4.png' );
	},
	10,
	2
);

add_filter(
	'pre_http_request',
	static function ( $pre, $args, $url ) {
		$host = (string) wp_parse_url( $url, PHP_URL_HOST );
		$json = static function ( int $status, array $body ): array {
			return [
				'headers'  => [ 'content-type' => 'application/json' ],
				'body'     => (string) wp_json_encode( $body ),
				'response' => [
					'code'    => $status,
					'message' => '',
				],
				'cookies'  => [],
				'filename' => null,
			];
		};

		if ( 'oauth2.googleapis.com' === $host ) {
			$claims = explode( '.', (string) ( $args['body']['assertion'] ?? '' ) );
			// phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode
			$claims = json_decode( (string) base64_decode( strtr( $claims[1] ?? '', '-_', '+/' ) ), true );
			if ( 0 === strpos( (string) ( $claims['sub'] ?? '' ), 'tomas.' ) ) {
				return $json(
					400,
					[
						'error'             => 'invalid_grant',
						'error_description' => 'Invalid email or User ID',
					]
				);
			}
			return $json(
				200,
				[
					'access_token' => 'docs',
					'expires_in'   => 3599,
					'token_type'   => 'Bearer',
				]
			);
		}

		if ( 'gmail.googleapis.com' === $host ) {
			$path  = explode( '/', trim( (string) wp_parse_url( $url, PHP_URL_PATH ), '/' ) );
			$email = rawurldecode( $path[3] ?? '' );
			$alias = [
				'sendAsEmail' => $email,
				'isPrimary'   => true,
				'isDefault'   => true,
			];
			return $json( 200, 'GET' === $args['method'] ? [ 'sendAs' => [ $alias ] ] : $alias );
		}

		if ( wp_parse_url( home_url(), PHP_URL_HOST ) === $host && 'https' === wp_parse_url( $url, PHP_URL_SCHEME ) ) {
			$local                                = (string) get_option( 'docs_shots_backend' ) . substr( $url, strlen( 'https://' . $host ) );
			$args['headers']                      = (array) $args['headers'];
			$args['headers']['Host']              = $host;
			$args['headers']['X-Forwarded-Proto'] = 'https';
			return wp_remote_request( $local, $args );
		}

		return 0 === strpos( $url, (string) get_option( 'docs_shots_backend' ) )
			? $pre
			: new WP_Error( 'docs_offline', 'Offline: help screenshots.' );
	},
	10,
	3
);
