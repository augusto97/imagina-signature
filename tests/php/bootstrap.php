<?php
/**
 * PHPUnit bootstrap.
 *
 * Loads Brain Monkey for WP function mocking and the plugin's own PSR-4
 * autoloader so tests can resolve `ImaginaSignatures\` classes without
 * touching Composer autoload at runtime.
 *
 * @package ImaginaSignatures
 */

declare(strict_types=1);

// Composer dev dependencies (Brain Monkey, PHPUnit).
require_once __DIR__ . '/../../vendor/autoload.php';

// Minimal stand-ins for the WordPress core classes used in type
// hints / return values. Brain Monkey patches functions but not
// classes, so the controllers need these to even autoload.
require_once __DIR__ . '/wp-stubs.php';
require_once __DIR__ . '/fixtures/wp-user-stub.php';
defined( 'ARRAY_A' ) || define( 'ARRAY_A', 'ARRAY_A' );
defined( 'IMGSIG_FILE' ) || define( 'IMGSIG_FILE', '/srv/wp/wp-content/plugins/imagina-signatures/imagina-signatures.php' );

// The plugin's own PSR-4 autoloader.
require_once __DIR__ . '/../../src/Core/Autoloader.php';
\ImaginaSignatures\Core\Autoloader::register( __DIR__ . '/../../src' );

// Shared test helpers (kses loader, fake $wpdb).
require_once __DIR__ . '/helpers.php';

// WordPress' real kses, loaded once and up front. Loading it lazily from
// the first test that needs it made the suite depend on the order files
// are listed: when another test had already stubbed one of its functions
// (Brain Monkey declares missing functions globally), the later include
// was a fatal "Cannot redeclare". Defined here, Patchwork can still
// redefine them per test.
require_once __DIR__ . '/../../vendor/antecedent/patchwork/Patchwork.php';
require_once __DIR__ . '/fixtures/wordpress/kses.php';
