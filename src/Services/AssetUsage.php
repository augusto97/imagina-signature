<?php
/**
 * Finds out who still needs an uploaded file.
 *
 * @package ImaginaSignatures\Services
 */

declare(strict_types=1);

namespace ImaginaSignatures\Services;

use ImaginaSignatures\Api\Controllers\SiteSettingsController;
use ImaginaSignatures\Directory\Groups;
use ImaginaSignatures\Directory\ProfileFields;
use ImaginaSignatures\Models\Asset;
use ImaginaSignatures\Settings\BrandKit;

defined( 'ABSPATH' ) || exit;

/**
 * An upload belongs to one user, but its URL travels: into company
 * templates, colleagues' signatures, the brand kit, campaigns, the legal
 * footer and profile fields — and into every email already sent. Files
 * others rely on must outlive their uploader (1.4.0).
 *
 * Not `final` so PHPUnit can double it.
 *
 * @since 1.4.0
 */
class AssetUsage {

	/**
	 * Uses of one asset.
	 *
	 * @since 1.4.0
	 *
	 * @param Asset $asset Asset.
	 *
	 * @return array{own: int, others: int, company: bool} Signatures of its
	 *         owner, signatures of other people, and whether a template or
	 *         a company setting shows it.
	 */
	public function of( Asset $asset ): array {
		global $wpdb;

		$match = self::match( $asset );
		if ( null === $match ) {
			return [
				'own'     => 0,
				'others'  => 0,
				'company' => false,
			];
		}

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery -- plugin tables.
		$row = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT SUM( user_id = %d ) AS own, SUM( user_id <> %d ) AS others
				 FROM {$wpdb->prefix}imgsig_signatures
				 WHERE json_content LIKE %s OR json_content LIKE %s OR html_cache LIKE %s",
				$asset->user_id,
				$asset->user_id,
				$match['escaped'],
				$match['plain'],
				$match['plain']
			),
			ARRAY_A
		);
		// phpcs:enable

		return [
			'own'     => (int) ( $row['own'] ?? 0 ),
			'others'  => (int) ( $row['others'] ?? 0 ),
			'company' => $this->used_by_company( $asset, $match ),
		];
	}

	/**
	 * Whether anyone but its owner relies on the asset.
	 *
	 * @since 1.4.0
	 *
	 * @param Asset $asset Asset.
	 *
	 * @return bool
	 */
	public function is_shared( Asset $asset ): bool {
		$uses = $this->of( $asset );
		return $uses['company'] || $uses['others'] > 0;
	}

	/**
	 * Templates, company settings, group footers and other people's
	 * profile fields.
	 *
	 * @param Asset                                 $asset Asset.
	 * @param array{plain: string, escaped: string} $match LIKE patterns.
	 *
	 * @return bool
	 */
	private function used_by_company( Asset $asset, array $match ): bool {
		global $wpdb;

		$options = [
			SiteSettingsController::OPT_BANNER_CAMPAIGNS,
			SiteSettingsController::OPT_COMPLIANCE_FOOTER,
			BrandKit::OPTION,
		];
		$holders = implode( ',', array_fill( 0, count( $options ), '%s' ) );

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQLPlaceholders -- plugin tables; placeholders built above.
		$queries = [
			$wpdb->prepare(
				"SELECT 1 FROM {$wpdb->prefix}imgsig_templates WHERE json_content LIKE %s OR json_content LIKE %s LIMIT 1",
				$match['escaped'],
				$match['plain']
			),
			$wpdb->prepare(
				"SELECT 1 FROM {$wpdb->options} WHERE option_name IN ({$holders}) AND ( option_value LIKE %s OR option_value LIKE %s ) LIMIT 1",
				...array_merge( $options, [ $match['escaped'], $match['plain'] ] )
			),
			$wpdb->prepare(
				"SELECT 1 FROM {$wpdb->termmeta} WHERE meta_key = %s AND ( meta_value LIKE %s OR meta_value LIKE %s ) LIMIT 1",
				Groups::META_FOOTER,
				$match['escaped'],
				$match['plain']
			),
			$wpdb->prepare(
				"SELECT 1 FROM {$wpdb->usermeta} WHERE meta_key = %s AND user_id <> %d AND ( meta_value LIKE %s OR meta_value LIKE %s ) LIMIT 1",
				ProfileFields::META_KEY,
				$asset->user_id,
				$match['escaped'],
				$match['plain']
			),
		];
		foreach ( $queries as $query ) {
			if ( null !== $wpdb->get_var( $query ) ) { // phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- each one is prepared above.
				return true;
			}
		}
		// phpcs:enable

		return false;
	}

	/**
	 * LIKE patterns for the asset's URL as stored in HTML / options and in
	 * JSON (where slashes may be escaped). The last folder plus the file
	 * name identify it: hosts and schemes change with migrations and CDNs.
	 *
	 * @param Asset $asset Asset.
	 *
	 * @return array{plain: string, escaped: string}|null
	 */
	private static function match( Asset $asset ): ?array {
		global $wpdb;

		$path     = (string) wp_parse_url( $asset->public_url, PHP_URL_PATH );
		$segments = array_slice( array_values( array_filter( explode( '/', $path ), 'strlen' ) ), -2 );
		if ( [] === $segments ) {
			return null;
		}
		return [
			'plain'   => '%' . $wpdb->esc_like( implode( '/', $segments ) ) . '%',
			'escaped' => '%' . $wpdb->esc_like( implode( '\\/', $segments ) ) . '%',
		];
	}
}
