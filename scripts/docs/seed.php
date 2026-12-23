<?php
/**
 * Fills a throwaway WordPress with the fictional company of the help
 * screenshots: Miralba, made-to-measure furniture.
 *
 * Run by `scripts/docs-screenshots.cjs`:
 *
 *   wp eval-file scripts/docs/seed.php <es|en> <image folder>
 *
 * It starts from a clean installation of the plugin, so every other user
 * and every signature of the site is lost. Whatever the plugin can do
 * through its REST API or its services is done that way. (No strict_types:
 * WP-CLI evaluates this file, and the declaration has to come first.)
 *
 * @package ImaginaSignatures\Docs
 */

use ImaginaSignatures\Api\Controllers\SiteSettingsController;
use ImaginaSignatures\Core\Activator;
use ImaginaSignatures\Core\Plugin;
use ImaginaSignatures\Core\Uninstaller;
use ImaginaSignatures\Deployment\DeployAddress;
use ImaginaSignatures\Deployment\DeploymentStatus;
use ImaginaSignatures\Deployment\Gmail\GmailPusher;
use ImaginaSignatures\Deployment\Gmail\GmailSettings;
use ImaginaSignatures\Deployment\Install\InstallService;
use ImaginaSignatures\Services\SignatureService;
use ImaginaSignatures\Services\TemplateAssignmentService;
use ImaginaSignatures\Services\TemplateService;
use ImaginaSignatures\Storage\AssetStore;

if ( ! defined( 'WP_CLI' ) || ! WP_CLI || count( $args ) < 2 ) {
	exit( 1 );
}

[ $lang, $media ] = $args;
$es     = 'es' === $lang;
$locale = $es ? 'es_ES' : 'en_US';
$pick   = static fn( string $spanish, string $english ): string => $es ? $spanish : $english;

// ---------------------------------------------------------------- A new site.

require_once ABSPATH . 'wp-admin/includes/user.php';
foreach ( get_users( [ 'fields' => 'ID' ] ) as $id ) {
	if ( 1 !== (int) $id ) {
		wp_delete_user( (int) $id );
	}
}
update_option( SiteSettingsController::OPT_DELETE_DATA_ON_UNINSTALL, 1 );
Uninstaller::uninstall();
wp_cache_flush();
Activator::activate();

update_option( 'blogname', 'Miralba' );
update_option( 'WPLANG', $es ? 'es_ES' : '' );
switch_to_locale( $locale );

// -------------------------------------------------------------------- People.

$people = [
	'lucia'  => [ 'Lucía Ferrer', $pick( 'Directora general', 'Managing director' ), '', '+34 910 000 101', '+34 600 000 101' ],
	'andres' => [ 'Andrés Molina', $pick( 'Director comercial', 'Sales director' ), 'sales', '+34 910 000 102', '+34 600 000 102' ],
	'carla'  => [ 'Carla Ríos', $pick( 'Asesora de ventas', 'Sales advisor' ), 'sales', '+34 910 000 103', '+34 600 000 103' ],
	'tomas'  => [ 'Tomás Vidal', $pick( 'Jefe de taller', 'Workshop manager' ), 'workshop', '+34 910 000 104', '' ],
	'marcos' => [ 'Marcos Peña', $pick( 'Diseñador de producto', 'Product designer' ), 'workshop', '', '' ],
	'ines'   => [ 'Inés Aguado', $pick( 'Atención al cliente', 'Customer care' ), 'office', '+34 910 000 106', '' ],
	'elena'  => [ 'Elena Soto', $pick( 'Responsable de administración', 'Office manager' ), 'office', '+34 910 000 107', '' ],
	'bruno'  => [ 'Bruno Lara', '', '', '', '' ],
];

$ids       = [];
$container = Plugin::instance()->container();
$store     = $container->make( AssetStore::class );
wp_set_current_user( 1 );

foreach ( $people as $key => [ $name, $job, $group, $phone, $mobile ] ) {
	[ $first, $last ] = explode( ' ', $name, 2 );
	$login            = remove_accents( strtolower( $first . '.' . $last ) );
	$user             = [
		'user_email'   => $login . '@miralba.example',
		'display_name' => $name,
		'first_name'   => $first,
		'last_name'    => $last,
		'locale'       => $locale,
		'user_url'     => '',
	];
	if ( 'lucia' === $key ) {
		$id = wp_update_user( $user + [ 'ID' => 1 ] );
	} else {
		$id = wp_insert_user(
			$user + [
				'user_login' => $login,
				'user_pass'  => wp_generate_password(),
				'role'       => 'subscriber',
			]
		);
	}
	if ( is_wp_error( $id ) ) {
		WP_CLI::error( $id );
	}
	$ids[ $key ] = (int) $id;
}

/** Calls the plugin's REST API as the administrator. */
$rest = static function ( string $method, string $route, array $body ) {
	$request = new WP_REST_Request( $method, '/imagina-signatures/v1' . $route );
	$request->set_header( 'content-type', 'application/json' );
	$request->set_body( (string) wp_json_encode( $body ) );
	$response = rest_do_request( $request );
	if ( $response->is_error() ) {
		WP_CLI::error( $method . ' ' . $route . ': ' . $response->as_error()->get_error_message() );
	}
	return $response->get_data();
};

$rest( 'PATCH', '/admin/frontend-access', [ 'enabled' => true, 'slug' => 'signatures', 'roles' => [ 'subscriber' ] ] ); // phpcs:ignore WordPress.Arrays.ArrayDeclarationSpacing.AssociativeArrayFound

foreach ( $people as $key => [ $name, $job, $group, $phone, $mobile ] ) {
	if ( 'bruno' === $key ) {
		continue;
	}
	$photo = $store->store_file( $media . '/' . $key . '.png', 'image/png', $ids[ $key ] );
	$rest(
		'PATCH',
		'/admin/users/' . $ids[ $key ] . '/profile',
		[
			'values' => array_filter(
				[
					'job_title' => $job,
					'phone'     => $phone,
					'mobile'    => $mobile,
					'photo_url' => $photo->public_url,
				]
			),
		]
	);
}

$groups = [
	'sales'    => [ $pick( 'Ventas', 'Sales' ), '#2563eb' ],
	'workshop' => [ $pick( 'Taller', 'Workshop' ), '#d97706' ],
	'office'   => [ $pick( 'Oficina', 'Office' ), '#16a34a' ],
];
foreach ( $groups as $slug => [ $name, $color ] ) {
	$created = $rest( 'POST', '/admin/groups', [ 'name' => $name, 'color' => $color ] ); // phpcs:ignore WordPress.Arrays.ArrayDeclarationSpacing.AssociativeArrayFound
	$members = array_keys( array_filter( $people, static fn( $person ) => $person[2] === $slug ) );
	$rest( 'PUT', '/admin/groups/' . $created['id'] . '/members', [ 'user_ids' => array_map( static fn( $key ) => $ids[ $key ], $members ) ] );
	$groups[ $slug ][] = (int) $created['id'];
}

// ------------------------------------------------------------------- Company.

$logo   = $store->store_file( $media . '/logo.png', 'image/png', 1 );
$banner = $store->store_file( $media . '/banner.png', 'image/png', 1 );

$rest(
	'PATCH',
	'/admin/site-settings',
	[
		'brand_palette'     => [ '#134e4a', '#115e59', '#0f766e', '#f59e0b', '#334155' ],
		'brand_kit'         => [
			'company' => [
				'name'       => 'Miralba',
				'tagline'    => $pick( 'Muebles a medida', 'Made-to-measure furniture' ),
				'website'    => 'https://miralba.example',
				'phone'      => '+34 910 000 100',
				'email'      => $pick( 'hola@miralba.example', 'hello@miralba.example' ),
				'address'    => 'Calle del Olmo 12, 28012 Madrid',
				'logo_url'   => $logo->public_url,
				'logo_width' => 130,
			],
			'social'  => [
				'linkedin'  => 'https://www.linkedin.com/company/miralba',
				'instagram' => 'https://www.instagram.com/miralba',
			],
		],
		'compliance_footer' => [
			'enabled' => true,
			'html'    => $pick(
				'<p>Este mensaje es confidencial y va dirigido solo a su destinatario. Si lo has recibido por error, avísanos y bórralo.</p>',
				'<p>This message is confidential and meant only for its recipient. If you received it by mistake, please tell us and delete it.</p>'
			),
		],
		'banner_campaigns'  => [
			[
				'id'         => 'workshop',
				'name'       => $pick( 'Visita el taller', 'Visit the workshop' ),
				'enabled'    => true,
				'image_url'  => $banner->public_url,
				'link_url'   => $pick( 'https://miralba.example/visita', 'https://miralba.example/visit' ),
				'alt'        => $pick( 'Visita el taller: jornada de puertas abiertas', 'Visit the workshop: open day' ),
				'width'      => 520,
				'start_date' => gmdate( 'Y-m-d', time() - 3 * DAY_IN_SECONDS ),
				'end_date'   => gmdate( 'Y-m-d', time() + 40 * DAY_IN_SECONDS ),
				'groups'     => [ $groups['sales'][2] ],
			],
		],
	]
);

// ------------------------------------------------------------- The template.

$flat    = [ 'top' => 0, 'right' => 0, 'bottom' => 0, 'left' => 0 ]; // phpcs:ignore WordPress.Arrays.ArrayDeclarationSpacing.AssociativeArrayFound
$line    = [
	'line_height' => 1.4,
	'text_align'  => 'left',
];
$details = [
	[
		'id'      => 'b-name',
		'type'    => 'heading',
		'content' => '{{wp_display_name}}',
		'style'   => [ 'font_size' => 20, 'font_weight' => 700, 'color' => '#134e4a' ] + $line, // phpcs:ignore WordPress.Arrays.ArrayDeclarationSpacing.AssociativeArrayFound
		'padding' => [ 'bottom' => 2 ] + $flat,
		'locked'  => true,
	],
	[
		'id'      => 'b-job',
		'type'    => 'text',
		'content' => '{{job_title}}',
		'style'   => [ 'font_size' => 13, 'color' => '#475569' ] + $line, // phpcs:ignore WordPress.Arrays.ArrayDeclarationSpacing.AssociativeArrayFound
		'padding' => [ 'bottom' => 10 ] + $flat,
	],
	[
		'id'         => 'b-contact',
		'type'       => 'contact_row',
		'items'      => [
			[
				'id'    => 'c-phone',
				'type'  => 'phone',
				'value' => '{{phone}}',
			],
			[
				'id'    => 'c-email',
				'type'  => 'email',
				'value' => '{{wp_email}}',
			],
			[
				'id'    => 'c-web',
				'type'  => 'website',
				'value' => '{{company_website}}',
			],
		],
		'layout'     => 'stacked',
		'separator'  => '  |  ',
		'show_icons' => true,
		'icon_shape' => 'circle',
		'icon_tone'  => 'dark',
		'icon_size'  => 16,
		'label_mode' => 'none',
		'row_gap'    => 5,
		'style'      => [ 'font_size' => 13, 'font_weight' => 400, 'color' => '#334155' ] + $line, // phpcs:ignore WordPress.Arrays.ArrayDeclarationSpacing.AssociativeArrayFound
		'padding'    => $flat,
	],
	[
		'id'      => 'b-logo',
		'type'    => 'image',
		'src'     => '{{company_logo}}',
		'alt'     => '{{company_name}}',
		'width'   => 130,
		'align'   => 'left',
		'padding' => [ 'top' => 12 ] + $flat,
		'locked'  => true,
	],
];

$design = [
	'schema_version' => '1.1',
	'meta'           => [
		'created_at'     => gmdate( 'c' ),
		'updated_at'     => gmdate( 'c' ),
		'editor_version' => IMGSIG_VERSION,
	],
	'canvas'         => [
		'width'            => 520,
		'background_color' => '#ffffff',
		'font_family'      => 'Arial, sans-serif',
		'font_size'        => 14,
		'text_color'       => '#0f172a',
		'link_color'       => '#0f766e',
	],
	'variables'      => (object) [],
	'settings'       => [ 'employee_mode' => 'fields_only' ],
	'blocks'         => [
		[
			'id'              => 'b-row',
			'type'            => 'container',
			'gap'             => 20,
			'stack_on_mobile' => true,
			'columns'         => [
				[
					'id'       => 'col-photo',
					'width'    => 24,
					'valign'   => 'top',
					'children' => [
						[
							'id'      => 'b-photo',
							'type'    => 'avatar',
							'src'     => '{{photo_url}}',
							'alt'     => '{{wp_display_name}}',
							'size'    => 104,
							'shape'   => 'circle',
							'align'   => 'left',
							'padding' => $flat,
						],
					],
				],
				[
					'id'       => 'col-text',
					'width'    => 76,
					'valign'   => 'middle',
					'children' => $details,
					'box'      => [
						'border_left' => [
							'width' => 3,
							'style' => 'solid',
							'color' => '#0f766e',
						],
						'padding'     => [
							'top'    => 2,
							'right'  => 0,
							'bottom' => 2,
							'left'   => 18,
						],
					],
				],
			],
		],
	],
];

// The first version of the design was blue; its history shows it.
$template = $container->make( TemplateService::class )->create(
	[
		'slug'         => 'miralba',
		'name'         => $pick( 'Firma de Miralba', 'Miralba signature' ),
		'category'     => 'corporate',
		'description'  => $pick( 'La firma de toda la empresa', 'The signature of the whole company' ),
		'json_content' => str_replace( [ '#134e4a', '#0f766e' ], [ '#1e3a8a', '#2563eb' ], (string) wp_json_encode( $design ) ),
	]
);
$template = $container->make( TemplateService::class )->update( $template->id, [ 'json_content' => (string) wp_json_encode( $design ) ] );

$team = array_values( array_diff_key( $ids, [ 'bruno' => 0 ] ) );
$container->make( TemplateAssignmentService::class )->assign(
	$template,
	[
		'user_ids'     => $team,
		'mode'         => 'linked',
		'make_primary' => true,
	]
);

$signatures = $container->make( SignatureService::class );
foreach ( $team as $id ) {
	$primary = $signatures->primary_for_user( $id );
	$signatures->update( $primary->id, $id, [ 'status' => 'ready' ], true );
	$signatures->current_primary( $id );
}

// A second signature of the administrator and a deleted one, for the list and the trash.
$design['settings'] = [ 'employee_mode' => 'free' ];
foreach ( [ $pick( 'Solo texto', 'Text only' ), $pick( 'Firma de verano', 'Summer signature' ) ] as $index => $name ) {
	$extra = $signatures->create(
		1,
		[
			'name'         => $name,
			'json_content' => (string) wp_json_encode( $design ),
			'status'       => 'draft',
		],
		true
	);
	if ( 1 === $index ) {
		$signatures->trash( $extra->id, 1 );
	}
}

// ---------------------------------------------------------------- Deployment.

$key = openssl_pkey_new(
	[
		'private_key_bits' => 2048,
		'private_key_type' => OPENSSL_KEYTYPE_RSA,
	]
);
openssl_pkey_export( $key, $pem );
$container->make( GmailSettings::class )->save(
	GmailSettings::parse_service_account(
		[
			'type'           => 'service_account',
			'project_id'     => 'miralba-firmas',
			'private_key_id' => str_repeat( '4f7a2c91', 5 ),
			'private_key'    => $pem,
			'client_email'   => 'firmas@miralba-firmas.iam.gserviceaccount.com',
			'client_id'      => '104820000000000000317',
		]
	),
	[
		'domains'   => [ 'miralba.example' ],
		'auto_push' => true,
	]
);

$pusher = $container->make( GmailPusher::class );
foreach ( [ 'lucia', 'andres', 'carla', 'tomas' ] as $key ) {
	$pusher->push_user( $ids[ $key ], true );
}
$install = $container->make( InstallService::class );
$install->mark_contacted( $ids['elena'], $signatures->primary_for_user( $ids['elena'] ), false );
$install->mark_installed( $ids['elena'], $signatures->primary_for_user( $ids['elena'] ), 'outlook' );
$install->mark_contacted( $ids['marcos'], $signatures->primary_for_user( $ids['marcos'] ), false );

// Inés changed her own address, so it waits for approval. (Changes made from
// WP-CLI are trusted: the hold is written as the plugin leaves it.)
wp_update_user(
	[
		'ID'         => $ids['ines'],
		'user_email' => 'ines@miralba.example',
	]
);
update_user_meta(
	$ids['ines'],
	DeployAddress::META_KEY,
	[
		'from' => 'ines.aguado@miralba.example',
		'to'   => 'ines@miralba.example',
		'at'   => gmdate( 'Y-m-d H:i:s', time() - 5 * HOUR_IN_SECONDS ),
	]
);
$signatures->current_primary( $ids['ines'] );

// Nothing of this happened in the last minute.
foreach ( [ 'lucia' => 50, 'andres' => 50, 'carla' => 50, 'tomas' => 50, 'elena' => 27, 'marcos' => 76 ] as $key => $hours ) { // phpcs:ignore WordPress.Arrays.ArrayDeclarationSpacing.AssociativeArrayFound
	$record = DeploymentStatus::get( $ids[ $key ] );
	array_walk_recursive(
		$record,
		static function ( &$value ) use ( $hours ): void {
			if ( is_string( $value ) && preg_match( '/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/', $value ) ) {
				$value = gmdate( 'Y-m-d H:i:s', strtotime( $value . ' UTC' ) - $hours * HOUR_IN_SECONDS );
			}
		}
	);
	update_user_meta( $ids[ $key ], DeploymentStatus::META_KEY, $record );
}

// The activity log writes its last line when the request ends.
add_action(
	'shutdown',
	static function (): void {
		global $wpdb;
		// phpcs:disable WordPress.DB
		$wpdb->query( "UPDATE {$wpdb->prefix}imgsig_revisions SET created_at = DATE_SUB( created_at, INTERVAL 75 HOUR )" );
		foreach ( $wpdb->get_col( "SELECT id FROM {$wpdb->prefix}imgsig_activity ORDER BY id DESC" ) as $index => $row ) {
			$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}imgsig_activity SET created_at = DATE_SUB( created_at, INTERVAL %d HOUR ) WHERE id = %d", 50 + 3 * $index, $row ) );
		}
		// phpcs:enable WordPress.DB
	},
	999
);

// ------------------------------------------------------------ For the script.

$cookies = [];
foreach ( $ids as $key => $id ) {
	$expires         = time() + DAY_IN_SECONDS;
	$token           = WP_Session_Tokens::get_instance( $id )->create( $expires );
	$cookies[ $key ] = [
		[ SECURE_AUTH_COOKIE, wp_generate_auth_cookie( $id, $expires, 'secure_auth', $token ), '/' ],
		[ LOGGED_IN_COOKIE, wp_generate_auth_cookie( $id, $expires, 'logged_in', $token ), '/' ],
	];
}
$links = [];
foreach ( [ 'carla', 'elena' ] as $key ) {
	$links[ $key ] = \ImaginaSignatures\Deployment\Install\InstallTokens::url_for_user( $ids[ $key ] );
}
$primary = [];
foreach ( $team as $id ) {
	$primary[ array_search( $id, $ids, true ) ] = $signatures->primary_id_for_user( $id );
}
echo "\nDOCS" . wp_json_encode(
	[
		'cookies'  => $cookies,
		'users'    => $ids,
		'links'    => $links,
		'primary'  => $primary,
		'template' => $template->id,
		'groups'   => array_combine( array_keys( $groups ), array_column( $groups, 2 ) ),
	]
) . "\n";
