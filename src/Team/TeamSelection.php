<?php
/**
 * People picked with "select all results" in the team console.
 *
 * @package ImaginaSignatures\Team
 */

declare(strict_types=1);

namespace ImaginaSignatures\Team;

defined( 'ABSPATH' ) || exit;

/**
 * A fixed list of people, resolved once on the server from the filter the
 * administrator sees.
 *
 * An action on 2,000 people runs in many small requests, and the action
 * itself changes who matches the filter: assigning a template to everybody
 * "without a signature" empties that filter batch by batch, so asking for
 * "the next page" would skip half of them. The list is therefore taken
 * once, when the action starts, and every request (also a repeated one,
 * after an error) walks the same list with an offset.
 *
 * The browser only holds a random reference. It works for the person who
 * created it and expires after {@see LIFETIME}.
 *
 * @since 1.5.0
 */
final class TeamSelection {

	/** How long a selection can be used: longer than any run, short enough to stay true. */
	public const LIFETIME = 6 * HOUR_IN_SECONDS;

	/** REST parameter that carries the reference. */
	public const PARAM = 'selection';

	/** Most people that can be taken out of a selection by hand. */
	public const MAX_EXCLUDED = 5000;

	private const PREFIX = 'imgsig_sel_';

	/**
	 * Keeps a list of people.
	 *
	 * @since 1.5.0
	 *
	 * @param int[] $user_ids People, in the order they will be processed.
	 * @param int   $owner    Who may use it.
	 *
	 * @return string Reference.
	 */
	public static function create( array $user_ids, int $owner ): string {
		$reference = wp_generate_password( 32, false );
		set_transient(
			self::key( $reference ),
			[
				'owner' => $owner,
				'ids'   => implode( ',', self::clean( $user_ids ) ),
			],
			self::LIFETIME
		);
		return $reference;
	}

	/**
	 * The people behind a reference.
	 *
	 * @since 1.5.0
	 *
	 * @param string $reference {@see create()}.
	 * @param int    $owner     Who asks.
	 *
	 * @return int[]|null Null when it expired, never existed or belongs to somebody else.
	 */
	public static function get( string $reference, int $owner ): ?array {
		if ( 1 !== preg_match( '/^[A-Za-z0-9]{32}$/', $reference ) ) {
			return null;
		}
		$stored = get_transient( self::key( $reference ) );
		if ( ! is_array( $stored ) || $owner <= 0 || (int) ( $stored['owner'] ?? 0 ) !== $owner ) {
			return null;
		}
		return self::clean( explode( ',', (string) ( $stored['ids'] ?? '' ) ) );
	}

	/**
	 * The people of a request's `selection` parameter.
	 *
	 * @since 1.5.0
	 *
	 * @param \WP_REST_Request $request Inbound.
	 *
	 * @return int[]|\WP_Error|null Null when the request carries none.
	 */
	public static function from_request( \WP_REST_Request $request ) {
		$reference = $request->get_param( self::PARAM );
		if ( ! is_string( $reference ) || '' === $reference ) {
			return null;
		}
		$user_ids = self::get( $reference, get_current_user_id() );
		if ( null === $user_ids ) {
			return new \WP_Error(
				'imgsig_selection_expired',
				__( 'This selection is no longer available. Close this window, select the people again and repeat the action.', 'imagina-signatures' ),
				[ 'status' => 410 ]
			);
		}
		return $user_ids;
	}

	/**
	 * Schema of the `selection` argument, for routes that accept one.
	 *
	 * @since 1.5.0
	 *
	 * @return array<string, mixed>
	 */
	public static function route_arg(): array {
		return [
			'type'      => 'string',
			'maxLength' => 32,
		];
	}

	/**
	 * Option names are readable by other plugins: the reference itself is
	 * never one.
	 *
	 * @param string $reference Reference.
	 *
	 * @return string
	 */
	private static function key( string $reference ): string {
		return self::PREFIX . md5( $reference );
	}

	/**
	 * @param array<int, mixed> $user_ids Ids.
	 *
	 * @return int[] Positive, unique, same order.
	 */
	private static function clean( array $user_ids ): array {
		return array_values( array_unique( array_filter( array_map( 'intval', $user_ids ) ) ) );
	}
}
