<?php
/**
 * Review of a signature before it is deployed.
 *
 * @package ImaginaSignatures\Tests\Unit\Deployment
 */

declare(strict_types=1);

namespace ImaginaSignatures\Tests\Unit\Deployment;

use Brain\Monkey;
use Brain\Monkey\Functions;
use ImaginaSignatures\Deployment\Readiness;
use PHPUnit\Framework\TestCase;

/**
 * @covers \ImaginaSignatures\Deployment\Readiness
 */
final class ReadinessTest extends TestCase {

	private const ASSETS = 'https://acme.co/wp-content/plugins/imagina-signatures/assets';

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'number_format_i18n' )->returnArg( 1 );
		Functions\when( 'wp_strip_all_tags' )->alias( 'strip_tags' );
		Functions\when( 'wp_parse_url' )->alias( 'parse_url' );
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * Codes found, errors marked with "!".
	 *
	 * @param array<int, array<string, mixed>> $blocks    Blocks.
	 * @param array<string, mixed>             $input     Changes to the input.
	 * @param array<string, mixed>             $signature Changes to the signature.
	 * @param array<string, string>            $own       The signature's variables.
	 *
	 * @return string[]
	 */
	private function codes( array $blocks, array $input = [], array $signature = [], array $own = [] ): array {
		$issues = Readiness::check(
			$input + [
				'display_name' => 'Ana Ruiz',
				'login'        => 'ana',
				'email'        => 'ana@acme.co',
				'signature'    => $signature + [
					'status' => 'ready',
					'html'   => '<p>Ana Ruiz</p>',
					'stale'  => false,
					'schema' => [ 'blocks' => $blocks, 'variables' => $own ],
				],
				'variables'    => [
					'wp_display_name' => 'Ana Ruiz',
					'job_title'       => 'CEO',
					'phone'           => '+34 910 111 222',
					'mobile'          => '',
					'photo_url'       => '',
					'company_name'    => '',
				],
				'profile'      => [ 'job_title' => 'Job title', 'phone' => 'Phone', 'mobile' => 'Mobile', 'photo_url' => 'Photo' ],
				'samples'      => [ 'job_title' => [ 'Directora de Marketing' ], 'mobile' => [ '+57 300 123 4567' ] ],
				'assets_url'   => self::ASSETS,
				'channel'      => Readiness::CHANNEL_GMAIL,
				'max_html'     => 10000,
			]
		);
		return array_map(
			static function ( array $issue ): string {
				return ( 'error' === $issue['level'] ? '!' : '' ) . $issue['code'];
			},
			$issues
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	private static function text( string $html ): array {
		return [ 'type' => 'text', 'content' => $html ];
	}

	/**
	 * @return array<string, mixed>
	 */
	private static function contact( string $type, string $value ): array {
		return [ 'type' => 'contact_row', 'items' => [ [ 'type' => $type, 'value' => $value ] ] ];
	}

	public function test_a_complete_signature_has_nothing_to_fix(): void {
		$this->assertSame(
			[],
			$this->codes(
				[
					self::text( '<strong>{{wp_display_name}}</strong> {{job_title}} <a href="https://acme.co">Acme</a>' ),
					self::contact( 'phone', '{{phone}}' ),
					self::contact( 'email', 'ana@acme.co' ),
					[ 'type' => 'image', 'src' => 'https://cdn.acme.co/logo.png' ],
				]
			)
		);
	}

	public function test_a_template_example_in_an_empty_detail_blocks_it(): void {
		// The template fills an empty profile field with its own example.
		$variables = [ 'wp_display_name' => 'Ana Ruiz', 'job_title' => '' ];
		$this->assertSame(
			[ '!sample_data' ],
			$this->codes( [ self::text( '{{job_title}}' ) ], [ 'variables' => $variables ], [], [ 'job_title' => 'Directora de Marketing' ] )
		);
		// What the person wrote themselves is never a sample, even if it matches one.
		$variables['job_title'] = 'Directora de Marketing';
		$this->assertSame( [], $this->codes( [ self::text( '{{job_title}}' ) ], [ 'variables' => $variables ] ) );
	}

	/**
	 * @return array<string, array{0: array<string, mixed>, 1: string[]}>
	 */
	public function blocks(): array {
		return [
			'demo name'          => [ self::text( 'Jane Doe' ), [ '!sample_data' ] ],
			'demo domain'        => [ self::contact( 'email', 'ana@example.com' ), [ '!sample_data' ] ],
			'fictional phone'    => [ self::contact( 'phone', '+1 555 123 4567' ), [ '!sample_data' ] ],
			'555 in Mexico City' => [ self::contact( 'phone', '+52 55 5512 3456' ), [] ],
			'unknown variable'   => [ self::text( 'Hi {{nope}}' ), [ '!unresolved_variable' ] ],
			'empty detail'       => [ self::contact( 'mobile', '{{mobile}}' ), [ 'missing_field' ] ],
			'empty company'      => [ self::text( '{{company_name}}' ), [ 'missing_company' ] ],
			'bad email'          => [ self::contact( 'email', 'ana.acme.co' ), [ '!invalid_email' ] ],
			'not a phone'        => [ self::contact( 'phone', 'call me' ), [ 'invalid_phone' ] ],
			'local link'         => [ self::text( '<a href="http://192.168.1.4/x">x</a>' ), [ '!local_link' ] ],
			'link to nowhere'    => [ [ 'type' => 'button_cta', 'label' => 'Call', 'href' => '#' ], [ 'empty_link' ] ],
			'embedded image'     => [ [ 'type' => 'image', 'src' => 'data:image/png;base64,AA' ], [ '!data_image' ] ],
			'local image'        => [ [ 'type' => 'image', 'src' => 'https://intranet.local/a.png' ], [ '!local_image' ] ],
			'http image'         => [ [ 'type' => 'image', 'src' => 'http://acme.co/a.png' ], [ 'insecure_image' ] ],
			'example image'      => [ [ 'type' => 'image', 'src' => self::ASSETS . '/templates/logo.png' ], [ '!sample_image' ] ],
			'hidden block'       => [ [ 'type' => 'image', 'src' => 'data:x', 'visible' => false ], [] ],
			'inside a column'    => [
				[ 'type' => 'container', 'columns' => [ [ 'children' => [ self::text( 'John Doe' ) ] ] ] ],
				[ '!sample_data' ],
			],
		];
	}

	/**
	 * @dataProvider blocks
	 *
	 * @param array<string, mixed> $block    Block.
	 * @param string[]             $expected Codes.
	 */
	public function test_finds_each_problem( array $block, array $expected ): void {
		$this->assertSame( $expected, $this->codes( [ $block ] ) );
	}

	public function test_what_blocks_each_channel(): void {
		$stale = [ 'stale' => true ];
		$long  = [ 'html' => str_repeat( 'ñ', 10001 ) ];
		$mail  = [ 'channel' => Readiness::CHANNEL_INSTALL ];

		$this->assertSame( [ '!outdated' ], $this->codes( [], [], $stale ) );
		$this->assertSame( [ 'outdated' ], $this->codes( [], $mail, $stale ) );
		$this->assertSame( [ '!too_long' ], $this->codes( [], [], $long ) );
		$this->assertSame( [], $this->codes( [], [], [ 'html' => str_repeat( 'ñ', 10000 ) ] ) );
		$this->assertSame( [ 'too_long' ], $this->codes( [], $mail, $long ) );
		$this->assertSame( [ '!not_compiled' ], $this->codes( [], [], [ 'html' => '' ] ) );
		$this->assertSame( [ '!draft' ], $this->codes( [], [], [ 'status' => 'draft' ] ) );
		$this->assertSame( [ '!archived' ], $this->codes( [], [], [ 'status' => 'archived' ] ) );
	}

	public function test_who_it_goes_to(): void {
		$this->assertSame( [ '!no_email' ], $this->codes( [], [ 'email' => '' ] ) );
		$this->assertSame( [ '!address_held' ], $this->codes( [], [ 'address_held' => true ] ) );
		$this->assertSame( [ '!domain_not_allowed' ], $this->codes( [], [ 'domain_ok' => false ] ) );
		$this->assertSame( [ '!no_signature' ], $this->codes( [], [ 'signature' => null ] ) );
		$this->assertSame( [ '!missing_name' ], $this->codes( [], [ 'display_name' => ' ' ] ) );
		$this->assertSame( [ 'name_is_username' ], $this->codes( [], [ 'display_name' => 'ana' ] ) );
	}

	public function test_errors_come_first(): void {
		$codes = $this->codes( [ self::text( '{{company_name}}' ), self::text( 'Lorem ipsum' ) ] );
		$this->assertSame( [ '!sample_data', 'missing_company' ], $codes );
	}
}
