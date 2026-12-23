<?php
/**
 * Holds on addresses people set themselves.
 *
 * @package ImaginaSignatures\Tests\Unit\Deployment
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Deployment;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Deployment\DeployAddress;
use PHPUnit\Framework\TestCase;

final class DeployAddressTest extends TestCase {

	/** @var array<string, mixed> */
	private array $meta = [];

	/** @var string */
	private string $email = 'mallory@acme.example';

	/** @var bool */
	private bool $manager = false;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( 'wp_doing_cron' )->justReturn( false );
		Functions\when( 'wp_unslash' )->returnArg( 1 );
		Functions\when( 'sanitize_text_field' )->returnArg( 1 );
		Functions\when( 'current_user_can' )->alias(
			function (): bool {
				return $this->manager;
			}
		);
		Functions\when( 'get_userdata' )->alias(
			function ( $id ) {
				return new \WP_User( [ 'ID' => (int) $id, 'user_email' => $this->email ] );
			}
		);
		Functions\when( 'get_user_meta' )->alias(
			function ( $id, $key ) {
				return $this->meta[ $key ] ?? '';
			}
		);
		Functions\when( 'update_user_meta' )->alias(
			function ( $id, $key, $value ): bool {
				$this->meta[ $key ] = $value;
				return true;
			}
		);
		Functions\when( 'delete_user_meta' )->alias(
			function ( $id, $key ): bool {
				unset( $this->meta[ $key ] );
				return true;
			}
		);
	}

	protected function tearDown(): void {
		unset( $_GET['newuseremail'] );
		Monkey\tearDown();
		parent::tearDown();
	}

	private function change_to( string $email ): void {
		$old         = new \WP_User( [ 'ID' => 7, 'user_email' => $this->email ] );
		$this->email = $email;
		DeployAddress::on_profile_update( 7, $old );
	}

	public function test_a_user_changing_their_own_address_is_put_on_hold(): void {
		$this->change_to( 'ceo@acme.example' );

		$this->assertTrue( DeployAddress::is_held( 7 ) );
		$held = DeployAddress::get( 7 );
		$this->assertSame( 'mallory@acme.example', $held['from'] );
		$this->assertSame( 'ceo@acme.example', $held['to'] );
	}

	public function test_hopping_through_addresses_never_launders_one(): void {
		$this->change_to( 'ceo@acme.example' );
		$this->change_to( 'cfo@acme.example' );
		$this->change_to( 'ceo@acme.example' );
		$this->assertSame( 'mallory@acme.example', DeployAddress::get( 7 )['from'] );
		$this->assertTrue( DeployAddress::is_held( 7 ) );
	}

	public function test_going_back_to_the_trusted_address_lifts_the_hold(): void {
		$this->change_to( 'ceo@acme.example' );
		$this->change_to( 'Mallory@Acme.example' );
		$this->assertFalse( DeployAddress::is_held( 7 ) );
	}

	public function test_an_administrator_change_is_trusted_and_lifts_a_hold(): void {
		$this->change_to( 'ceo@acme.example' );
		$this->manager = true;
		$this->change_to( 'new@acme.example' );
		$this->assertFalse( DeployAddress::is_held( 7 ) );
	}

	public function test_only_the_mailed_confirmation_link_proves_ownership(): void {
		// Asking for the change stores the pending hash; it isn't enough.
		$this->meta['_new_email'] = [ 'hash' => 'secret-in-the-mail', 'newemail' => 'ceo@acme.example' ];
		$this->change_to( 'ceo@acme.example' );
		$this->assertTrue( DeployAddress::is_held( 7 ) );

		$_GET['newuseremail'] = 'guess';
		$this->change_to( 'x@acme.example' );
		$this->assertTrue( DeployAddress::is_held( 7 ) );

		$_GET['newuseremail'] = 'secret-in-the-mail';
		$this->change_to( 'ceo@acme.example' );
		$this->assertFalse( DeployAddress::is_held( 7 ) );
	}

	public function test_self_registered_accounts_start_on_hold(): void {
		DeployAddress::on_user_register( 7 );
		$this->assertTrue( DeployAddress::is_held( 7 ) );

		$this->meta    = [];
		$this->manager = true;
		DeployAddress::on_user_register( 7 );
		$this->assertFalse( DeployAddress::is_held( 7 ) );
	}

	public function test_approving_trusts_the_current_address(): void {
		$this->change_to( 'ceo@acme.example' );
		$this->assertTrue( DeployAddress::approve( 7 ) );
		$this->assertFalse( DeployAddress::is_held( 7 ) );
		$this->assertFalse( DeployAddress::approve( 7 ), 'Nothing left to approve.' );
	}
}
