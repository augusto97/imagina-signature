<?php
/**
 * Files a signature links to and that are made from its data.
 *
 * @package ImaginaSignatures\Render
 */

declare(strict_types=1);

namespace ImaginaSignatures\Render;

defined( 'ABSPATH' ) || exit;

/**
 * Gives the address of a QR code picture or a contact card, making and
 * storing the file when it doesn't exist yet.
 *
 * @since 1.4.0
 */
interface HostedFiles {

	/**
	 * Address of a QR code picture.
	 *
	 * @since 1.4.0
	 *
	 * @param string $data       What the code opens.
	 * @param int    $size       Displayed size in pixels.
	 * @param string $dark       Colour of the code.
	 * @param string $background Colour behind it.
	 *
	 * @return string '' when it couldn't be made.
	 */
	public function qr_code( string $data, int $size, string $dark, string $background ): string;

	/**
	 * Address of a contact card.
	 *
	 * @since 1.4.0
	 *
	 * @param string $card vCard text.
	 * @param string $name File name without extension.
	 *
	 * @return string '' when it couldn't be made.
	 */
	public function contact_card( string $card, string $name ): string;
}
