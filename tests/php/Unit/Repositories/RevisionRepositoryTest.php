<?php
/**
 * Version history storage, on a real (SQLite) table.
 *
 * @package ImaginaSignatures\Tests\Unit\Repositories
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Repositories;

use ImaginaSignatures\Repositories\RevisionRepository;
use PHPUnit\Framework\TestCase;

require_once dirname( __DIR__, 2 ) . '/sqlite-wpdb.php';

/**
 * @covers \ImaginaSignatures\Repositories\RevisionRepository
 */
final class RevisionRepositoryTest extends TestCase {

	private \Imgsig_Sqlite_Wpdb $wpdb;

	private RevisionRepository $repo;

	protected function setUp(): void {
		parent::setUp();
		$this->wpdb = new \Imgsig_Sqlite_Wpdb();
		$this->repo = new RevisionRepository( $this->wpdb );
	}

	private function record( string $json, int $author, bool $force = false, int $revision = 1, int $id = 5 ): bool {
		return $this->repo->record(
			RevisionRepository::TYPE_SIGNATURE,
			$id,
			[
				'name'         => 'Work',
				'json_content' => $json,
				'revision'     => $revision,
			],
			$author,
			$force
		);
	}

	private function age( int $seconds ): void {
		$this->wpdb->query( $this->wpdb->prepare( 'UPDATE wp_imgsig_revisions SET created_at = %s', gmdate( 'Y-m-d H:i:s', time() - $seconds ) ) );
	}

	/**
	 * @return int[]
	 */
	private function stored_revisions( int $id = 5 ): array {
		return array_column( $this->repo->list( RevisionRepository::TYPE_SIGNATURE, $id ), 'revision' );
	}

	public function test_autosaves_by_one_person_share_the_version_from_before_they_started(): void {
		$this->assertTrue( $this->record( '{"v":1}', 7, false, 1 ) );
		$this->assertFalse( $this->record( '{"v":2}', 7, false, 2 ) );
		$this->assertFalse( $this->record( '{"v":3}', 7, false, 3 ) );
		$this->assertSame( [ 1 ], $this->stored_revisions() );

		$this->age( RevisionRepository::COALESCE_SECONDS + 5 );
		$this->assertTrue( $this->record( '{"v":4}', 7, false, 4 ) );
		$this->assertSame( [ 4, 1 ], $this->stored_revisions() );
	}

	public function test_another_person_or_force_always_keeps_the_replaced_version(): void {
		$this->record( '{"v":1}', 7, false, 1 );
		$this->assertTrue( $this->record( '{"v":2}', 8, false, 2 ) );
		$this->assertTrue( $this->record( '{"v":3}', 8, true, 3 ) );
		$this->assertSame( [ 3, 2, 1 ], $this->stored_revisions() );
	}

	public function test_the_same_content_is_not_stored_twice_in_a_row(): void {
		$this->record( '{"v":1}', 7, true );
		$this->assertFalse( $this->record( '{"v":1}', 7, true ) );
		// …but a different author's row is, or the history would blame the wrong person.
		$this->assertTrue( $this->record( '{"v":1}', 8, true ) );
		$this->assertSame( 8, $this->repo->last_author( RevisionRepository::TYPE_SIGNATURE, 5 ) );
	}

	public function test_empty_content_and_missing_rows_are_ignored(): void {
		$this->assertFalse( $this->record( '', 7 ) );
		$this->assertFalse( $this->record( '{"v":1}', 7, false, 1, 0 ) );
	}

	public function test_only_the_newest_versions_are_kept_per_object(): void {
		$this->record( '{"other":true}', 7, true, 1, 6 );
		for ( $i = 1; $i <= RevisionRepository::KEEP + 5; $i++ ) {
			$this->record( '{"v":' . $i . '}', 7, true, $i );
		}
		$kept = $this->stored_revisions();
		$this->assertCount( RevisionRepository::KEEP, $kept );
		$this->assertSame( RevisionRepository::KEEP + 5, $kept[0] );
		$this->assertSame( 6, end( $kept ) );
		$this->assertSame( [ 1 ], $this->stored_revisions( 6 ) );
	}

	public function test_set_aside_work_is_listed_but_does_not_count_as_a_save(): void {
		$this->record( '{"v":1}', 8, false, 1 );
		$this->assertTrue( $this->repo->set_aside( RevisionRepository::TYPE_SIGNATURE, 5, 'Mine', '{"mine":true}', 7 ) );

		$this->assertSame( [ 0, 1 ], $this->stored_revisions() );
		$this->assertSame( 8, $this->repo->last_author( RevisionRepository::TYPE_SIGNATURE, 5 ) );
		// The next save by the same person still keeps what it replaces.
		$this->assertTrue( $this->record( '{"v":2}', 7, false, 2 ) );
	}

	public function test_a_version_is_only_found_through_its_own_object(): void {
		$this->record( '{"v":1}', 7 );
		$id = $this->repo->list( RevisionRepository::TYPE_SIGNATURE, 5 )[0]['id'];

		$this->assertSame( '{"v":1}', $this->repo->find( RevisionRepository::TYPE_SIGNATURE, 5, $id )['json_content'] );
		$this->assertNull( $this->repo->find( RevisionRepository::TYPE_SIGNATURE, 6, $id ) );
		$this->assertNull( $this->repo->find( RevisionRepository::TYPE_TEMPLATE, 5, $id ) );
	}

	public function test_history_is_deleted_with_its_objects(): void {
		foreach ( [ 5, 6, 7 ] as $id ) {
			$this->record( '{"v":1}', 7, false, 1, $id );
		}
		$this->repo->delete_for( RevisionRepository::TYPE_SIGNATURE, 5 );
		$this->assertSame( [], $this->stored_revisions( 5 ) );
		$this->repo->delete_for_many( RevisionRepository::TYPE_TEMPLATE, [ 6, 7 ] );
		$this->assertSame( [ 1 ], $this->stored_revisions( 6 ) );
		$this->repo->delete_for_many( RevisionRepository::TYPE_SIGNATURE, [ 6, 7 ] );
		$this->assertSame( [], $this->stored_revisions( 6 ) );
		$this->assertSame( [], $this->stored_revisions( 7 ) );
	}
}
