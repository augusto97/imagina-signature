<?php
/**
 * Unit tests for the team console row model.
 *
 * @package ImaginaSignatures\Tests\Unit\Team
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Team;

use ImaginaSignatures\Models\Signature;
use ImaginaSignatures\Team\TeamRows;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Team\TeamRows
 */
final class TeamRowsTest extends TestCase {

	/**
	 * @param array<string, mixed> $row Column overrides.
	 */
	private static function sig( array $row ): Signature {
		return Signature::from_row(
			$row + [
				'user_id'     => 7,
				'name'        => 'Main',
				'status'      => 'draft',
				'has_html'    => 1,
				'html_hash'   => 'h-' . ( $row['id'] ?? 0 ),
				'compiled_at' => '2026-11-05 10:00:00',
				'updated_at'  => '2026-11-05 10:00:00',
			]
		);
	}

	public function test_primary_follows_the_same_rule_as_the_signature_service(): void {
		$newest_draft = self::sig( [ 'id' => 3 ] );
		$older_ready  = self::sig(
			[
				'id'     => 2,
				'status' => 'ready',
			]
		);
		$oldest       = self::sig( [ 'id' => 1 ] );
		$list         = [ $newest_draft, $older_ready, $oldest ];

		$this->assertSame( 1, TeamRows::primary_of( $list, 1 )->id, 'The marked one wins.' );
		$this->assertSame( 2, TeamRows::primary_of( $list, 99 )->id, 'A deleted marked one falls back to the newest ready.' );
		$this->assertSame( 3, TeamRows::primary_of( [ $newest_draft, $oldest ], 0 )->id, 'Else the newest.' );
		$this->assertNull( TeamRows::primary_of( [], 0 ) );
	}

	public function test_row_describes_the_primary_signature_and_its_link(): void {
		$linked = self::sig(
			[
				'id'          => 4,
				'template_id' => 9,
				'link_mode'   => 'linked',
			]
		);
		$row    = TeamRows::state( 7, [ $linked ], 4, null, [] );

		$this->assertSame( 1, $row['signature_count'] );
		$this->assertSame( 'linked', $row['primary']['link'] );
		$this->assertTrue( $row['primary']['marked'] );
		$this->assertSame( 9, $row['primary']['template_id'] );

		$copy = self::sig(
			[
				'id'          => 4,
				'template_id' => 9,
			]
		);
		$this->assertSame( 'copy', TeamRows::state( 7, [ $copy ], 0, null, [] )['primary']['link'] );
		$this->assertSame( 'none', TeamRows::state( 7, [ self::sig( [ 'id' => 4 ] ) ], 0, null, [] )['primary']['link'] );
		$this->assertFalse( TeamRows::state( 7, [ $copy ], 0, null, [] )['primary']['marked'] );
	}

	public function test_gmail_column(): void {
		$primary = self::sig( [ 'id' => 1 ] );

		$this->assertSame( 'not_configured', TeamRows::gmail_state( [ 'hash' => 'h-1' ], $primary, false )['state'] );
		$this->assertSame( 'never', TeamRows::gmail_state( null, $primary, true )['state'] );

		$pushed = TeamRows::gmail_state(
			[
				'hash'   => 'h-1',
				'at'     => '2026-11-05 10:05:00',
				'status' => 'pushed',
			],
			$primary,
			true
		);
		$this->assertSame( [ 'state' => 'pushed', 'at' => '2026-11-05 10:05:00', 'message' => '' ], $pushed );

		$behind = TeamRows::gmail_state(
			[
				'hash'    => 'h-old',
				'at'      => '2026-11-01 10:05:00',
				'status'  => 'not_ready',
				'message' => 'Has a problem',
			],
			$primary,
			true
		);
		$this->assertSame( 'outdated', $behind['state'] );
		$this->assertSame( 'Has a problem', $behind['message'] );

		$failed = TeamRows::gmail_state(
			[
				'hash'       => 'h-1',
				'error'      => 'Delegation is not set up.',
				'checked_at' => '2026-11-05 10:06:00',
			],
			$primary,
			true
		);
		$this->assertSame( [ 'state' => 'failed', 'at' => '2026-11-05 10:06:00', 'message' => 'Delegation is not set up.' ], $failed );

		$skipped = TeamRows::gmail_state(
			[
				'status'  => 'domain_not_allowed',
				'message' => 'acme.org is not allowed',
			],
			$primary,
			true
		);
		$this->assertSame( 'skipped', $skipped['state'] );
		$this->assertSame( 'acme.org is not allowed', $skipped['message'] );
	}

	public function test_outlook_column(): void {
		$primary = self::sig( [ 'id' => 1 ] );

		$this->assertSame( 'not_configured', TeamRows::outlook_state( [ 'hash' => 'h-1' ], $primary, false )['state'] );
		$this->assertSame( 'never', TeamRows::outlook_state( null, $primary, true )['state'] );
		$this->assertSame(
			[
				'state' => 'delivered',
				'at'    => '2026-11-05 09:00:00',
			],
			TeamRows::outlook_state(
				[
					'hash' => 'h-1',
					'at'   => '2026-11-05 09:00:00',
				],
				$primary,
				true
			)
		);
		$this->assertSame( 'outdated', TeamRows::outlook_state( [ 'hash' => 'h-0' ], $primary, true )['state'] );
	}

	public function test_install_column(): void {
		$primary = self::sig( [ 'id' => 1 ] );

		$this->assertSame( 'none', TeamRows::install_state( null, $primary )['state'] );
		$this->assertSame( 'invited', TeamRows::install_state( [ 'invited_at' => '2026-11-01 08:00:00' ], $primary )['state'] );
		$this->assertSame(
			'opened',
			TeamRows::install_state(
				[
					'invited_at' => '2026-11-01 08:00:00',
					'opened_at'  => '2026-11-01 09:00:00',
				],
				$primary
			)['state']
		);
		$installed = TeamRows::install_state(
			[
				'installed_at' => '2026-11-02 08:00:00',
				'hash'         => 'h-1',
				'client'       => 'gmail',
				'reminders'    => 2,
			],
			$primary
		);
		$this->assertSame( 'installed', $installed['state'] );
		$this->assertSame( 'gmail', $installed['client'] );
		$this->assertSame( 2, $installed['reminders'] );
		$this->assertSame(
			'outdated',
			TeamRows::install_state(
				[
					'installed_at' => '2026-11-02 08:00:00',
					'hash'         => 'h-0',
				],
				$primary
			)['state']
		);
	}

	public function test_deploy_meta_of_unknown_shape_is_ignored(): void {
		$row = TeamRows::state(
			7,
			[ self::sig( [ 'id' => 1 ] ) ],
			0,
			[
				'gmail' => 'garbage',
				'other' => [ 'hash' => 'x' ],
			],
			[
				'gmail'   => true,
				'outlook' => true,
			]
		);
		$this->assertSame( 'never', $row['gmail']['state'] );
		$this->assertSame( 'never', $row['outlook']['state'] );
	}

	public function test_state_filters_and_counters(): void {
		$channels = [
			'gmail'   => true,
			'outlook' => true,
		];
		$rows     = [
			// No signature.
			TeamRows::state( 1, [], 0, null, $channels ),
			// Pushed, installed.
			TeamRows::state(
				2,
				[ self::sig( [ 'id' => 20 ] ) ],
				0,
				[
					'gmail'   => [ 'hash' => 'h-20' ],
					'outlook' => [ 'hash' => 'h-20' ],
					'install' => [
						'installed_at' => '2026-11-02 08:00:00',
						'hash'         => 'h-20',
					],
				],
				$channels
			),
			// Gmail failed, install outdated.
			TeamRows::state(
				3,
				[ self::sig( [ 'id' => 30, 'compiled_at' => null ] ) ],
				0,
				[
					'gmail'   => [ 'error' => 'boom' ],
					'install' => [
						'installed_at' => '2026-11-02 08:00:00',
						'hash'         => 'h-old',
					],
				],
				$channels
			),
			// Invited only.
			TeamRows::state( 4, [ self::sig( [ 'id' => 40 ] ) ], 0, [ 'install' => [ 'invited_at' => '2026-11-01 08:00:00' ] ], $channels ),
		];

		$ids = static function ( string $state ) use ( $rows ): array {
			return array_values(
				array_map(
					static fn( array $row ): int => $row['user_id'],
					array_filter( $rows, static fn( array $row ): bool => TeamRows::matches( $row, $state ) )
				)
			);
		};

		$this->assertSame( [ 1, 2, 3, 4 ], $ids( 'all' ) );
		$this->assertSame( [ 1 ], $ids( 'no_signature' ) );
		$this->assertSame( [ 3 ], $ids( 'gmail_failed' ) );
		$this->assertSame( [ 4 ], $ids( 'not_installed' ) );
		$this->assertSame( [ 3 ], $ids( 'install_outdated' ) );

		$this->assertSame(
			[
				'users'             => 4,
				'with_signature'    => 3,
				'without_signature' => 1,
				'gmail_pushed'      => 1,
				'gmail_failed'      => 1,
				'outlook_delivered' => 1,
				'installed'         => 1,
				'install_outdated'  => 1,
				'not_installed'     => 1,
				'address_held'      => 0,
				'attention'         => 4,
				'draft'             => 3,
				'outdated'          => 0,
				'not_in_use'        => 0,
				'up_to_date'        => 0,
			],
			TeamRows::summarize( $rows )
		);
	}

	/**
	 * @return array<string, array{0: string, 1: array<string, mixed>, 2: mixed, 3?: mixed, 4?: array<string, bool>}>
	 */
	public static function statuses(): array {
		$current = [
			'installed_at' => '2026-11-02 08:00:00',
			'hash'         => 'h-20',
		];
		$old     = [
			'installed_at' => '2026-11-02 08:00:00',
			'hash'         => 'h-old',
		];
		$ready   = [ 'status' => 'ready' ];
		$hold    = [
			'from' => 'a@acme.test',
			'to'   => 'b@acme.test',
			'at'   => '2026-11-01 08:00:00',
		];
		return [
			'a held address comes before everything'    => [ 'address_held', $ready, [ 'gmail' => [ 'error' => 'x' ] ], $hold ],
			'a draft is never deployed'                 => [ 'draft', [ 'status' => 'draft' ], [ 'install' => $current ] ],
			'Gmail refused it'                          => [ 'gmail_failed', $ready, [ 'gmail' => [ 'error' => 'x' ], 'install' => $current ] ],
			'Gmail has it, the old link does not count' => [ 'up_to_date', $ready, [ 'gmail' => [ 'hash' => 'h-20' ], 'install' => $old ] ],
			'installed by hand'                         => [ 'up_to_date', $ready, [ 'install' => $current ] ],
			'add-in fetched it'                         => [ 'up_to_date', $ready, [ 'outlook' => [ 'hash' => 'h-20' ] ] ],
			'installed by hand before the change'       => [ 'outdated', $ready, [ 'install' => $old ] ],
			'Gmail behind, updated by a button'         => [ 'outdated', $ready, [ 'gmail' => [ 'hash' => 'h-old' ] ] ],
			'Gmail behind, updates on its own'          => [ 'waiting', $ready, [ 'gmail' => [ 'hash' => 'h-old' ] ], null, [ 'gmail_auto' => true ] ],
			'add-in fetches it with the next message'   => [ 'waiting', $ready, [ 'outlook' => [ 'hash' => 'h-old' ] ] ],
			'invited'                                   => [ 'waiting', $ready, [ 'install' => [ 'invited_at' => '2026-11-01 08:00:00' ] ] ],
			'opened the link'                           => [ 'waiting', $ready, [ 'install' => [ 'opened_at' => '2026-11-01 08:00:00' ] ] ],
			'nothing sent yet'                          => [ 'not_installed', $ready, null ],
			'Gmail skipped it, never sent'              => [ 'not_installed', $ready, [ 'gmail' => [ 'status' => 'domain_not_allowed' ] ] ],
		];
	}

	/**
	 * @dataProvider statuses
	 *
	 * @param string               $expected Status.
	 * @param array<string, mixed> $primary  Primary signature fields.
	 * @param mixed                $deploy   Deployment records.
	 * @param mixed                $hold     Address hold.
	 * @param array<string, bool>  $extra    Extra channel flags.
	 */
	public function test_each_person_has_one_status( string $expected, array $primary, $deploy, $hold = null, array $extra = [] ): void {
		$row = TeamRows::state(
			2,
			[ self::sig( $primary + [ 'id' => 20 ] ) ],
			0,
			$deploy,
			$extra + [
				'gmail'   => true,
				'outlook' => true,
			],
			$hold
		);
		$this->assertSame( $expected, $row['status'] );

		// "Needs attention", "not in use" and "up to date" split the team
		// with nobody missing and nobody counted twice.
		$summary = TeamRows::summarize( [ $row ] );
		$this->assertSame( 1, $summary['attention'] + $summary['not_in_use'] + $summary['up_to_date'] );
	}

	public function test_nobody_without_a_signature_is_lost(): void {
		$row = TeamRows::state( 1, [], 0, null, [] );
		$this->assertSame( 'no_signature', $row['status'] );
		$this->assertTrue( TeamRows::matches( $row, 'attention' ) );
		$this->assertFalse( TeamRows::matches( $row, 'draft' ) );
		foreach ( TeamRows::STATES as $state ) {
			$this->assertIsBool( TeamRows::matches( $row, $state ) );
		}
	}
}
