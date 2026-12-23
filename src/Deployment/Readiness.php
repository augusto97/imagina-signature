<?php
/**
 * Is this person's signature fit to be sent out?
 *
 * @package ImaginaSignatures\Deployment
 */

declare(strict_types=1);

namespace ImaginaSignatures\Deployment;

defined( 'ABSPATH' ) || exit;

/**
 * Reviews one person's primary signature before it reaches their mailbox:
 * missing details, sample data left from a template, broken links and
 * images, HTML that Gmail would reject.
 *
 * {@see check()} is a pure function over arrays: no queries, no options.
 * {@see ReadinessReport} loads the data for hundreds of people at once.
 *
 * Levels: an `error` means recipients would see something wrong (or
 * nothing could be delivered), so the person is left out by default; a
 * `warning` is worth a look and blocks nothing.
 *
 * `fix` says where the problem is solved: `profile`, `signature`,
 * `brand_kit`, `address` or `user`.
 *
 * @since 1.4.0
 */
final class Readiness {

	public const LEVEL_ERROR   = 'error';
	public const LEVEL_WARNING = 'warning';

	/** Channel: Gmail push. */
	public const CHANNEL_GMAIL = 'gmail';

	/** Channel: install link sent by email. */
	public const CHANNEL_INSTALL = 'install';

	private const TOKEN = '/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/';

	/**
	 * Hosts nobody outside the company can open (same list as the
	 * editor's compiler).
	 */
	private const LOCAL_HOST = '/^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[?::1\]?|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})$|\.(?:local|localhost|test|internal|lan)$/i';

	/**
	 * Text that only ever appears as an example. Phrases that are normal
	 * in a sentence ("grow your company") must not match.
	 */
	private const SAMPLE_TEXT = '/\b(?:jane|john)\s+doe\b|\blorem\s+ipsum\b|\b(?:[\w-]+\.)*example\.(?:com|org|net)\b|\b(?:tu|your)-?(?:empresa|company|domain|dominio|hotel|inmobiliaria|organizacion|portfolio|restaurante|sitio|site|web)\.(?:com|org|net|es|co)\b|\/(?:tu|your)-?(?:perfil|profile|agenda|calendar|empresa|company|usuario|username)\b/iu';

	/**
	 * North American numbers reserved for fiction: 555 as area code, or
	 * 555-01xx. Only with the country code or the usual grouping — a
	 * Mexico City number (55 5123 4567) also starts with 555.
	 */
	private const SAMPLE_PHONE = '/^\+?1[\s.-]*\(?555\)?[\s.-]*\d{3}[\s.-]*\d{4}$|^\+1[\s.-]*\(?\d{3}\)?[\s.-]*555[\s.-]*01\d{2}$|^\(?555\)?[\s.-]+\d{3}[\s.-]*\d{4}$/';

	/**
	 * Reviews a signature.
	 *
	 * Keys of `$input`:
	 *  - `display_name`, `login`, `email` (string): who it is; an empty email = none valid.
	 *  - `address_held` (bool): the address waits for approval.
	 *  - `domain_ok` (bool, default true): false when Google Workspace doesn't manage the address.
	 *  - `signature` (array|null): `status`, `linked` (bool), `html` (string|null), `stale` (bool),
	 *    `schema` (array). Null = this person has none.
	 *  - `variables` (array): the owner's system variables.
	 *  - `profile` (array): profile field key => label.
	 *  - `samples` (array): profile field key => example values of the shipped templates.
	 *  - `assets_url` (string): the plugin's `assets/` URL.
	 *  - `channel` (string): one of the `CHANNEL_*` constants.
	 *  - `max_html` (int): longest HTML the channel accepts, in characters (0 = no limit).
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, mixed> $input See above.
	 *
	 * @return array<int, array{code: string, level: string, message: string, fix: string, field?: string, value?: string}> Errors first.
	 */
	public static function check( array $input ): array {
		$issues = [];
		$gmail  = self::CHANNEL_GMAIL === ( $input['channel'] ?? '' );

		if ( '' === (string) ( $input['email'] ?? '' ) ) {
			self::add( $issues, 'no_email', self::LEVEL_ERROR, __( 'This person has no valid email address.', 'imagina-signatures' ), 'user' );
		} elseif ( ! empty( $input['address_held'] ) ) {
			self::add( $issues, 'address_held', self::LEVEL_ERROR, __( 'They changed their own email address and nobody has approved it yet.', 'imagina-signatures' ), 'address' );
		} elseif ( false === ( $input['domain_ok'] ?? true ) ) {
			self::add( $issues, 'domain_not_allowed', self::LEVEL_ERROR, __( 'Their email address isn’t in one of the domains of your Google Workspace.', 'imagina-signatures' ), 'user' );
		}

		$signature = $input['signature'] ?? null;
		if ( ! is_array( $signature ) ) {
			self::add( $issues, 'no_signature', self::LEVEL_ERROR, __( 'This person has no signature yet. Assign them a template.', 'imagina-signatures' ), 'signature' );
			return $issues;
		}

		self::check_name( $issues, trim( (string) ( $input['display_name'] ?? '' ) ), (string) ( $input['login'] ?? '' ) );
		self::check_html( $issues, $signature, $gmail, (int) ( $input['max_html'] ?? 0 ) );

		if ( 'archived' === ( $signature['status'] ?? '' ) ) {
			self::add( $issues, 'archived', self::LEVEL_WARNING, __( 'The signature is archived.', 'imagina-signatures' ), 'signature' );
		} elseif ( 'draft' === ( $signature['status'] ?? '' ) && empty( $signature['linked'] ) ) {
			self::add( $issues, 'draft', self::LEVEL_WARNING, __( 'The signature is still marked as a draft.', 'imagina-signatures' ), 'signature' );
		}

		$schema = is_array( $signature['schema'] ?? null ) ? $signature['schema'] : [];
		self::check_design( $issues, $schema, $input );

		// The stored HTML also holds the legal footer and the campaigns.
		if ( empty( $signature['stale'] ) ) {
			self::check_markup( $issues, (string) ( $signature['html'] ?? '' ), $input );
		}

		$is_error = static function ( array $issue ): bool {
			return self::LEVEL_ERROR === $issue['level'];
		};
		return array_merge(
			array_filter( $issues, $is_error ),
			array_filter(
				$issues,
				static function ( array $issue ) use ( $is_error ): bool {
					return ! $is_error( $issue );
				}
			)
		);
	}

	/**
	 * @param array<int, array<string, string>> $issues Issues.
	 *
	 * @return bool Whether any of them is an error.
	 */
	public static function has_errors( array $issues ): bool {
		return in_array( self::LEVEL_ERROR, array_column( $issues, 'level' ), true );
	}

	/**
	 * Whether a host can only be opened from inside a network.
	 *
	 * @since 1.4.0
	 *
	 * @param string $host Host name or IP address.
	 *
	 * @return bool
	 */
	public static function is_local_host( string $host ): bool {
		return 1 === preg_match( self::LOCAL_HOST, $host );
	}

	/**
	 * The values a design is rendered with — same rules as the editor's
	 * `resolvedVariables()`: the signature's own variables override the
	 * system ones, except that a filled-in profile field always wins.
	 *
	 * @since 1.4.0
	 *
	 * @param array<string, string> $system       System variables.
	 * @param array<string, mixed>  $own          The signature's `variables`.
	 * @param string[]              $profile_keys Profile field keys.
	 *
	 * @return array<string, string>
	 */
	public static function resolve_variables( array $system, array $own, array $profile_keys ): array {
		$merged = $system;
		foreach ( $own as $key => $value ) {
			if ( is_scalar( $value ) ) {
				$merged[ (string) $key ] = self::fill( (string) $value, $system );
			}
		}
		foreach ( $profile_keys as $key ) {
			if ( '' !== (string) ( $system[ $key ] ?? '' ) ) {
				$merged[ $key ] = (string) $system[ $key ];
			}
		}
		return $merged;
	}

	/**
	 * @param array<int, array<string, string>> $issues Issues (by reference).
	 * @param string                            $name   Display name.
	 * @param string                            $login  Username.
	 *
	 * @return void
	 */
	private static function check_name( array &$issues, string $name, string $login ): void {
		if ( '' === $name ) {
			self::add( $issues, 'missing_name', self::LEVEL_ERROR, __( 'Their name is empty.', 'imagina-signatures' ), 'user', 'wp_display_name' );
		} elseif ( 1 === preg_match( self::SAMPLE_TEXT, $name, $match ) ) {
			self::sample( $issues, '', $match[0], '', 'user' );
		} elseif ( self::looks_like_email( $name ) || ( 0 === strcasecmp( $name, $login ) && false === strpos( $name, ' ' ) ) ) {
			self::add( $issues, 'name_is_username', self::LEVEL_WARNING, __( 'The name shown is their username, not their real name.', 'imagina-signatures' ), 'user', 'wp_display_name', $name );
		}
	}

	/**
	 * @param array<int, array<string, string>> $issues    Issues (by reference).
	 * @param array<string, mixed>              $signature Signature.
	 * @param bool                              $gmail     Whether it goes to Gmail.
	 * @param int                               $max       Longest HTML accepted (0 = no limit).
	 *
	 * @return void
	 */
	private static function check_html( array &$issues, array $signature, bool $gmail, int $max ): void {
		$html = trim( (string) ( $signature['html'] ?? '' ) );
		if ( '' === $html ) {
			self::add( $issues, 'not_compiled', self::LEVEL_ERROR, __( 'The signature has never been generated. Open it in the editor and save it once.', 'imagina-signatures' ), 'signature' );
			return;
		}
		if ( ! empty( $signature['stale'] ) ) {
			// Gmail waits for the new HTML; the install page serves the last one.
			self::add( $issues, 'outdated', $gmail ? self::LEVEL_ERROR : self::LEVEL_WARNING, __( 'The signature changed and its latest version hasn’t been generated yet.', 'imagina-signatures' ), 'signature' );
		}

		$length = function_exists( 'mb_strlen' ) ? mb_strlen( $html, 'UTF-8' ) : strlen( $html );
		if ( $max > 0 && $length > $max ) {
			self::add(
				$issues,
				'too_long',
				$gmail ? self::LEVEL_ERROR : self::LEVEL_WARNING,
				sprintf(
					/* translators: 1: length of the signature, 2: the most Gmail accepts. */
					__( 'The signature is too long for Gmail: %1$s characters, and the limit is %2$s. Remove a block or shorten the text.', 'imagina-signatures' ),
					number_format_i18n( $length ),
					number_format_i18n( $max )
				),
				'signature'
			);
		}
	}

	/**
	 * Walks the visible blocks.
	 *
	 * @param array<int, array<string, string>> $issues Issues (by reference).
	 * @param array<string, mixed>              $schema Decoded schema.
	 * @param array<string, mixed>              $input  {@see check()} input.
	 *
	 * @return void
	 */
	private static function check_design( array &$issues, array $schema, array $input ): void {
		$system  = array_map( 'strval', (array) ( $input['variables'] ?? [] ) );
		$profile = (array) ( $input['profile'] ?? [] );
		$own     = is_array( $schema['variables'] ?? null ) ? $schema['variables'] : [];
		$context = [
			'values'     => self::resolve_variables( $system, $own, array_keys( $profile ) ),
			'system'     => $system,
			'profile'    => $profile,
			'samples'    => (array) ( $input['samples'] ?? [] ),
			'assets_url' => (string) ( $input['assets_url'] ?? '' ),
			'reported'   => [],
		];
		foreach ( self::visible_blocks( (array) ( $schema['blocks'] ?? [] ) ) as $block ) {
			self::check_block( $issues, $block, $context );
		}
	}

	/**
	 * Every block that is shown, containers flattened.
	 *
	 * @param array<int, mixed> $blocks Blocks.
	 * @param int               $depth  Nesting level.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function visible_blocks( array $blocks, int $depth = 0 ): array {
		$out = [];
		foreach ( $depth > 6 ? [] : $blocks as $block ) {
			if ( ! is_array( $block ) || false === ( $block['visible'] ?? true ) ) {
				continue;
			}
			$out[] = $block;
			foreach ( [ 'children', 'right_children' ] as $list ) {
				$out = array_merge( $out, self::visible_blocks( (array) ( $block[ $list ] ?? [] ), $depth + 1 ) );
			}
			foreach ( (array) ( $block['columns'] ?? [] ) as $column ) {
				if ( is_array( $column ) ) {
					$out = array_merge( $out, self::visible_blocks( (array) ( $column['children'] ?? [] ), $depth + 1 ) );
				}
			}
		}
		return $out;
	}

	/**
	 * @param array<int, array<string, string>> $issues  Issues (by reference).
	 * @param array<string, mixed>              $block   Block.
	 * @param array<string, mixed>              $context Resolved values (by reference: `reported`).
	 *
	 * @return void
	 */
	private static function check_block( array &$issues, array $block, array &$context ): void {
		$text = static function ( string $key ) use ( $block ): string {
			return is_scalar( $block[ $key ] ?? null ) ? (string) $block[ $key ] : '';
		};

		switch ( (string) ( $block['type'] ?? '' ) ) {
			case 'text':
			case 'heading':
			case 'disclaimer':
				$content = '' !== $text( 'content_html' ) ? $text( 'content_html' ) : $text( 'content' );
				self::check_text( $issues, wp_strip_all_tags( self::use_value( $issues, $content, $context ) ) );
				if ( preg_match_all( '/<a\s[^>]*?href\s*=\s*(["\'])(.*?)\1/is', $content, $links ) ) {
					foreach ( $links[2] as $href ) {
						$href = html_entity_decode( $href, ENT_QUOTES, 'UTF-8' );
						self::check_link( $issues, self::fill( $href, $context['values'] ), self::is_literal( $href ) );
					}
				}
				break;

			case 'image':
			case 'avatar':
			case 'banner':
				$raw = $text( 'src' );
				$src = self::use_value( $issues, $raw, $context );
				if ( '' === trim( $src ) ) {
					if ( '' === trim( $raw ) ) {
						self::add( $issues, 'empty_image', self::LEVEL_WARNING, __( 'An image block has no picture, so it is left out.', 'imagina-signatures' ), 'signature' );
					}
					break;
				}
				self::check_image( $issues, $src, $context['assets_url'], isset( $context['reported']['sample:photo'] ) );
				if ( '' !== trim( $text( 'link' ) ) ) {
					self::check_link( $issues, self::use_value( $issues, $text( 'link' ), $context ), self::is_literal( $text( 'link' ) ) );
				}
				break;

			case 'button_cta':
				self::check_text( $issues, self::use_value( $issues, $text( 'label' ), $context ) );
				self::check_link( $issues, self::use_value( $issues, $text( 'href' ), $context ), self::is_literal( $text( 'href' ) ) );
				break;

			case 'social_icons':
				// Networks without an address are left out by design.
				foreach ( (array) ( $block['items'] ?? $block['networks'] ?? [] ) as $item ) {
					$url = is_array( $item ) && is_scalar( $item['url'] ?? null ) ? (string) $item['url'] : '';
					$url = trim( self::fill( $url, $context['values'] ) );
					if ( '' !== $url ) {
						self::check_link( $issues, preg_match( '/^[\w.-]+\.[a-z]{2,}(?:[\/?#]|$)/i', $url ) ? 'https://' . $url : $url, false );
						self::check_text( $issues, $url );
					}
				}
				break;

			case 'contact_row':
				foreach ( (array) ( $block['items'] ?? $block['rows'] ?? [] ) as $item ) {
					if ( is_array( $item ) ) {
						self::check_contact( $issues, $item, $context );
					}
				}
				break;

			case 'qr_code':
				self::check_text( $issues, self::use_value( $issues, $text( 'data' ), $context ) );
				break;

			case 'vcard':
				foreach ( [ 'full_name', 'organization', 'title', 'email', 'phone', 'website' ] as $key ) {
					self::check_text( $issues, self::use_value( $issues, $text( $key ), $context ) );
				}
				break;
		}
	}

	/**
	 * One row of a contact block. A row without a value is left out of
	 * the signature, so it only counts as a missing detail.
	 *
	 * @param array<int, array<string, string>> $issues  Issues (by reference).
	 * @param array<string, mixed>              $item    Row (current or legacy shape).
	 * @param array<string, mixed>              $context Resolved values (by reference).
	 *
	 * @return void
	 */
	private static function check_contact( array &$issues, array $item, array &$context ): void {
		$type  = (string) ( $item['type'] ?? $item['icon'] ?? '' );
		$raw   = $item['value'] ?? $item['label'] ?? '';
		$raw   = is_scalar( $raw ) ? (string) $raw : '';
		$fix   = self::fix_for( $raw, $context );
		$value = trim( self::use_value( $issues, $raw, $context ) );
		if ( '' === $value || 1 === preg_match( self::TOKEN, $value ) ) {
			return;
		}

		if ( in_array( $type, [ 'phone', 'mobile', 'whatsapp', 'fax' ], true ) ) {
			$digits = (string) preg_replace( '/\D/', '', $value );
			if ( self::is_sample_phone( $value, $context['samples'] ) ) {
				self::sample( $issues, '', $value, '', $fix );
			} elseif ( strlen( $digits ) < 3 ) {
				self::add(
					$issues,
					'invalid_phone',
					self::LEVEL_WARNING,
					/* translators: %s: the phone number as written. */
					sprintf( __( '“%s” doesn’t look like a phone number.', 'imagina-signatures' ), self::short( $value ) ),
					$fix,
					'',
					$value
				);
			}
			return;
		}

		self::check_text( $issues, $value, $fix );
		if ( 'email' === $type && ! self::looks_like_email( $value ) ) {
			self::add(
				$issues,
				'invalid_email',
				self::LEVEL_ERROR,
				/* translators: %s: the email address as written. */
				sprintf( __( '“%s” is not an email address.', 'imagina-signatures' ), self::short( $value ) ),
				$fix,
				'',
				$value
			);
		} elseif ( 'website' === $type ) {
			$has_scheme = 1 === preg_match( '#^[a-z][a-z0-9+-]*:#i', $value );
			self::check_link( $issues, $has_scheme ? $value : 'https://' . $value, false );
		}
	}

	/**
	 * Images, links and leftover variables of the stored HTML.
	 *
	 * @param array<int, array<string, string>> $issues Issues (by reference).
	 * @param string                            $html   Stored HTML.
	 * @param array<string, mixed>              $input  {@see check()} input.
	 *
	 * @return void
	 */
	private static function check_markup( array &$issues, string $html, array $input ): void {
		if ( preg_match_all( self::TOKEN, $html, $tokens ) ) {
			foreach ( array_unique( $tokens[1] ) as $name ) {
				self::unresolved( $issues, $name );
			}
		}
		if ( preg_match_all( '/<img\s[^>]*?\bsrc\s*=\s*(["\'])(.*?)\1/is', $html, $images ) ) {
			foreach ( array_unique( $images[2] ) as $src ) {
				self::check_image( $issues, html_entity_decode( $src, ENT_QUOTES, 'UTF-8' ), (string) ( $input['assets_url'] ?? '' ), true );
			}
		}
	}

	/**
	 * Resolves the variables of `$raw`, reporting the ones that are
	 * unknown, empty, or still hold a template's example.
	 *
	 * @param array<int, array<string, string>> $issues  Issues (by reference).
	 * @param string                            $raw     Text with `{{tokens}}`.
	 * @param array<string, mixed>              $context Resolved values (by reference).
	 *
	 * @return string
	 */
	private static function use_value( array &$issues, string $raw, array &$context ): string {
		if ( ! preg_match_all( self::TOKEN, $raw, $tokens ) ) {
			return $raw;
		}
		foreach ( array_unique( $tokens[1] ) as $name ) {
			if ( isset( $context['reported'][ $name ] ) ) {
				continue;
			}
			$context['reported'][ $name ] = true;
			if ( ! array_key_exists( $name, $context['values'] ) ) {
				self::unresolved( $issues, $name );
				continue;
			}

			$value      = trim( $context['values'][ $name ] );
			$is_profile = array_key_exists( $name, $context['profile'] );
			if ( '' === $value ) {
				if ( $is_profile ) {
					self::add(
						$issues,
						'missing_field',
						self::LEVEL_WARNING,
						/* translators: %s: name of a profile field, e.g. "Job title". */
						sprintf( __( 'The design uses “%s”, and it is empty.', 'imagina-signatures' ), (string) $context['profile'][ $name ] ),
						'profile',
						$name
					);
				} elseif ( 'company_name' === $name ) {
					self::add( $issues, 'missing_company', self::LEVEL_WARNING, __( 'The design shows your company name, and it is empty in the brand kit.', 'imagina-signatures' ), 'brand_kit', $name );
				}
				continue;
			}

			// The employee left the field blank, so the template's example shows.
			if ( $is_profile
				&& '' === trim( (string) ( $context['system'][ $name ] ?? '' ) )
				&& in_array( $value, array_map( 'trim', self::filled_samples( $name, $context ) ), true )
			) {
				if ( 'photo_url' === $name ) {
					$context['reported']['sample:photo'] = true;
				}
				self::sample( $issues, $name, 'photo_url' === $name ? '' : $value, (string) $context['profile'][ $name ] );
			}
		}
		return self::fill( $raw, $context['values'] );
	}

	/**
	 * The shipped examples of a field, with their own variables resolved
	 * (`{{imgsig_assets_url}}/templates/avatar-1.png`).
	 *
	 * @param string               $name    Field key.
	 * @param array<string, mixed> $context Context.
	 *
	 * @return string[]
	 */
	private static function filled_samples( string $name, array $context ): array {
		return array_map(
			static function ( $sample ) use ( $context ): string {
				return self::fill( (string) $sample, $context['system'] );
			},
			(array) ( $context['samples'][ $name ] ?? [] )
		);
	}

	/**
	 * @param array<int, array<string, string>> $issues Issues (by reference).
	 * @param string                            $text   Visible text, variables resolved.
	 * @param string                            $fix    Where it's solved.
	 *
	 * @return void
	 */
	private static function check_text( array &$issues, string $text, string $fix = 'signature' ): void {
		if ( preg_match( self::SAMPLE_TEXT, $text, $match ) ) {
			self::sample( $issues, '', ltrim( $match[0], '/' ), '', $fix );
		}
		// "+1 555 123 4567" anywhere in the text.
		if ( preg_match_all( '/\+?\d[\d\s().-]{7,}\d/', $text, $numbers ) ) {
			foreach ( $numbers[0] as $number ) {
				if ( self::is_sample_phone( $number, [] ) ) {
					self::sample( $issues, '', trim( $number ), '', $fix );
				}
			}
		}
	}

	/**
	 * @param array<int, array<string, string>> $issues   Issues (by reference).
	 * @param string                            $url      Address, variables resolved.
	 * @param bool                              $required Whether an empty one is a problem (false when it came from an empty variable, already reported).
	 *
	 * @return void
	 */
	private static function check_link( array &$issues, string $url, bool $required ): void {
		$url = trim( $url );
		if ( 1 === preg_match( self::TOKEN, $url ) ) {
			return; // Reported as an unresolved variable.
		}
		if ( '' === $url || '#' === $url ) {
			if ( $required || '#' === $url ) {
				self::add( $issues, 'empty_link', self::LEVEL_WARNING, __( 'A link or button goes nowhere.', 'imagina-signatures' ), 'signature' );
			}
			return;
		}
		if ( 1 === preg_match( '/^(?:mailto|tel):./i', $url ) ) {
			return;
		}
		$host = 1 === preg_match( '#^https?://#i', $url ) ? (string) wp_parse_url( $url, PHP_URL_HOST ) : '';
		if ( '' === $host || ( false === strpos( $host, '.' ) && 'localhost' !== strtolower( $host ) ) ) {
			self::add(
				$issues,
				'invalid_link',
				self::LEVEL_ERROR,
				/* translators: %s: the link as written. */
				sprintf( __( 'The link “%s” is not a complete web address.', 'imagina-signatures' ), self::short( $url ) ),
				'signature',
				'',
				$url
			);
		} elseif ( self::is_local_host( $host ) ) {
			self::add(
				$issues,
				'local_link',
				self::LEVEL_ERROR,
				/* translators: %s: host name, e.g. "localhost". */
				sprintf( __( 'A link points to %s, which nobody outside your network can open.', 'imagina-signatures' ), $host ),
				'signature',
				'',
				$host
			);
		} elseif ( 1 === preg_match( self::SAMPLE_TEXT, $url, $match ) ) {
			self::sample( $issues, '', ltrim( $match[0], '/' ) );
		}
	}

	/**
	 * @param array<int, array<string, string>> $issues     Issues (by reference).
	 * @param string                            $src        Image address, variables resolved.
	 * @param string                            $assets_url The plugin's `assets/` URL.
	 * @param bool                              $sample_ok  The example picture was already reported (or can't be judged here).
	 *
	 * @return void
	 */
	private static function check_image( array &$issues, string $src, string $assets_url, bool $sample_ok ): void {
		$src        = trim( $src );
		$is_example = '' !== $assets_url && 0 === strpos( $src, $assets_url . '/templates/' );
		if ( $is_example && $sample_ok ) {
			return;
		}
		if ( 0 === stripos( $src, 'data:' ) ) {
			self::add( $issues, 'data_image', self::LEVEL_ERROR, __( 'An image is embedded in the signature instead of uploaded: Gmail and Outlook don’t show it. Upload it in the editor.', 'imagina-signatures' ), 'signature' );
			return;
		}
		if ( 1 !== preg_match( '#^https?://#i', $src ) ) {
			return; // Unresolved variable, already reported.
		}
		$host = (string) wp_parse_url( $src, PHP_URL_HOST );
		if ( self::is_local_host( $host ) ) {
			self::add(
				$issues,
				'local_image',
				self::LEVEL_ERROR,
				/* translators: %s: host name, e.g. "localhost". */
				sprintf( __( 'An image is stored on %s, which nobody outside your network can open.', 'imagina-signatures' ), $host ),
				'signature',
				'',
				$host
			);
		} elseif ( 0 === stripos( $src, 'http://' ) ) {
			self::add( $issues, 'insecure_image', self::LEVEL_WARNING, __( 'An image is loaded without https, and some email programs block it.', 'imagina-signatures' ), 'signature', '', $host );
		}

		if ( $is_example ) {
			self::add( $issues, 'sample_image', self::LEVEL_ERROR, __( 'The signature still shows the template’s example image.', 'imagina-signatures' ), 'signature' );
		}
	}

	/**
	 * @param string               $phone   Number as written.
	 * @param array<string, mixed> $samples Shipped examples by field.
	 *
	 * @return bool
	 */
	private static function is_sample_phone( string $phone, array $samples ): bool {
		if ( 1 === preg_match( self::SAMPLE_PHONE, trim( $phone ) ) ) {
			return true;
		}
		$digits = (string) preg_replace( '/\D/', '', $phone );
		foreach ( [ 'phone', 'mobile' ] as $key ) {
			foreach ( (array) ( $samples[ $key ] ?? [] ) as $sample ) {
				if ( '' !== $digits && preg_replace( '/\D/', '', (string) $sample ) === $digits ) {
					return true;
				}
			}
		}
		return false;
	}

	/**
	 * Reports example data that would reach recipients.
	 *
	 * @param array<int, array<string, string>> $issues Issues (by reference).
	 * @param string                            $field  Profile field that is empty ('' = text of the design).
	 * @param string                            $value  The example ('' when it's a picture).
	 * @param string                            $label  Field label.
	 * @param string                            $fix    Where it's solved, when no field is given.
	 *
	 * @return void
	 */
	private static function sample( array &$issues, string $field, string $value, string $label = '', string $fix = 'signature' ): void {
		foreach ( $issues as $issue ) {
			// The same example was reported through its profile field.
			if ( 'sample_data' === $issue['code'] && '' !== $value && false !== stripos( (string) ( $issue['value'] ?? '' ), $value ) ) {
				return;
			}
		}
		if ( '' === $field ) {
			/* translators: %s: example text, e.g. "Jane Doe". */
			$message = sprintf( __( 'It still says “%s”, which is example text.', 'imagina-signatures' ), self::short( $value ) );
		} elseif ( '' === $value ) {
			$message = __( 'They have no photo, so the template’s example person would be shown.', 'imagina-signatures' );
		} else {
			/* translators: 1: field name, e.g. "Job title", 2: the example shown instead. */
			$message = sprintf( __( '“%1$s” is empty, so the template’s example would be sent: “%2$s”.', 'imagina-signatures' ), $label, self::short( $value ) );
		}
		self::add( $issues, 'sample_data', self::LEVEL_ERROR, $message, '' === $field ? $fix : 'profile', $field, $value );
	}

	/**
	 * @param array<int, array<string, string>> $issues Issues (by reference).
	 * @param string                            $name   Variable name.
	 *
	 * @return void
	 */
	private static function unresolved( array &$issues, string $name ): void {
		self::add(
			$issues,
			'unresolved_variable',
			self::LEVEL_ERROR,
			/* translators: %s: a variable as written, e.g. "{{nickname}}". */
			sprintf( __( 'Recipients would read “%s”: that detail doesn’t exist.', 'imagina-signatures' ), '{{' . $name . '}}' ),
			'signature',
			$name
		);
	}

	/**
	 * Adds an issue once.
	 *
	 * @param array<int, array<string, string>> $issues  Issues (by reference).
	 * @param string                            $code    Machine code.
	 * @param string                            $level   Level.
	 * @param string                            $message Sentence for the administrator.
	 * @param string                            $fix     Where it's solved.
	 * @param string                            $field   Variable concerned ('' = none).
	 * @param string                            $value   Offending value ('' = none).
	 *
	 * @return void
	 */
	private static function add( array &$issues, string $code, string $level, string $message, string $fix, string $field = '', string $value = '' ): void {
		foreach ( $issues as $issue ) {
			if ( $issue['message'] === $message ) {
				return;
			}
		}
		$issue = [
			'code'    => $code,
			'level'   => $level,
			'message' => $message,
			'fix'     => $fix,
		];
		if ( '' !== $field ) {
			$issue['field'] = $field;
		}
		if ( '' !== $value ) {
			$issue['value'] = self::short( $value );
		}
		$issues[] = $issue;
	}

	/**
	 * Replaces known tokens; unknown ones stay as written.
	 *
	 * @param string                $text   Text.
	 * @param array<string, string> $values Values.
	 *
	 * @return string
	 */
	private static function fill( string $text, array $values ): string {
		return (string) preg_replace_callback(
			self::TOKEN,
			static function ( array $match ) use ( $values ): string {
				return array_key_exists( $match[1], $values ) ? (string) $values[ $match[1] ] : $match[0];
			},
			$text
		);
	}

	/**
	 * Where a contact value is corrected: wherever its variable comes
	 * from, else the design.
	 *
	 * @param string               $raw     Value as stored in the design.
	 * @param array<string, mixed> $context Context.
	 *
	 * @return string
	 */
	private static function fix_for( string $raw, array $context ): string {
		if ( 1 !== preg_match( self::TOKEN, $raw, $match ) ) {
			return 'signature';
		}
		if ( array_key_exists( $match[1], $context['profile'] ) ) {
			return '' !== trim( (string) ( $context['system'][ $match[1] ] ?? '' ) ) ? 'profile' : 'signature';
		}
		if ( 0 === strpos( $match[1], 'company_' ) ) {
			return 'brand_kit';
		}
		return 0 === strpos( $match[1], 'wp_' ) ? 'user' : 'signature';
	}

	/**
	 * @param string $value Raw value.
	 *
	 * @return bool Whether it has no variables.
	 */
	private static function is_literal( string $value ): bool {
		return 1 !== preg_match( self::TOKEN, $value );
	}

	/**
	 * @param string $value Text.
	 *
	 * @return bool
	 */
	private static function looks_like_email( string $value ): bool {
		return 1 === preg_match( '/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/', $value );
	}

	/**
	 * @param string $value Text.
	 *
	 * @return string At most 80 characters.
	 */
	private static function short( string $value ): string {
		return function_exists( 'mb_strimwidth' ) ? mb_strimwidth( $value, 0, 80, '…', 'UTF-8' ) : substr( $value, 0, 80 );
	}
}
