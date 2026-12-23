<?php
/**
 * What the static analysis needs to find the plugin's classes and constants.
 *
 * @package ImaginaSignatures\Tests
 */

declare(strict_types=1);

defined( 'ABSPATH' ) || define( 'ABSPATH', __DIR__ . '/' );
define( 'IMGSIG_VERSION', '0' );
define( 'IMGSIG_FILE', dirname( __DIR__, 2 ) . '/imagina-signatures.php' );
define( 'IMGSIG_PATH', dirname( __DIR__, 2 ) . '/' );
define( 'IMGSIG_URL', '' );
define( 'IMGSIG_MIN_PHP', '7.4' );
define( 'IMGSIG_MIN_WP', '6.0' );
define( 'IMGSIG_BASENAME', 'imagina-signatures/imagina-signatures.php' );

require_once dirname( __DIR__, 2 ) . '/src/Core/Autoloader.php';
\ImaginaSignatures\Core\Autoloader::register( dirname( __DIR__, 2 ) . '/src/' );
