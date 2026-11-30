<?php
/**
 * Recolector del inventario técnico.
 *
 * Esta clase define EXACTAMENTE qué sale del sitio. Solo versiones, nombres
 * de componentes y valores de configuración. Nunca: contenido, correos,
 * nombres de usuario, contraseñas, claves de wp-config, ni nada de la base
 * de datos fuera de las opciones listadas abajo.
 *
 * @package RCD_Monitor
 */

defined( 'ABSPATH' ) || exit;

final class RCD_Monitor_Collector {

	const MAX_PLUGINS = 500;
	const MAX_THEMES  = 200;

	/**
	 * Arma el reporte completo.
	 *
	 * @param bool $network Si es true, refresca los datos de actualizaciones
	 *                      vencidos (>24 h) y verifica el certificado SSL.
	 *                      La vista previa usa false: no hace conexiones.
	 * @return array
	 */
	public static function collect( $network = true ) {
		self::load_admin_functions();
		if ( $network ) {
			self::refresh_update_data();
		}

		return array(
			'schema'         => RCD_MONITOR_SCHEMA,
			'plugin_version' => RCD_MONITOR_VERSION,
			'collected_at'   => gmdate( 'c' ),
			'site'           => self::site(),
			'core'           => self::core(),
			'server'         => self::server(),
			'plugins'        => self::plugins(),
			'themes'         => self::themes(),
			'config'         => self::config( $network ),
		);
	}

	/**
	 * Funciones de wp-admin que no están cargadas en WP-Cron ni en WP-CLI.
	 */
	private static function load_admin_functions() {
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}
		if ( ! function_exists( 'get_core_updates' ) ) {
			require_once ABSPATH . 'wp-admin/includes/update.php';
		}
	}

	/**
	 * Si WordPress no revisó actualizaciones en 24 h (sitio sin visitas),
	 * le pide que lo haga: son las mismas consultas a wordpress.org que el
	 * core ya hace dos veces al día.
	 */
	private static function refresh_update_data() {
		$stale = static function ( $transient ) {
			$data = get_site_transient( $transient );
			return ! is_object( $data ) || empty( $data->last_checked ) || ( time() - (int) $data->last_checked ) > DAY_IN_SECONDS;
		};
		if ( $stale( 'update_core' ) && function_exists( 'wp_version_check' ) ) {
			wp_version_check();
		}
		if ( $stale( 'update_plugins' ) && function_exists( 'wp_update_plugins' ) ) {
			wp_update_plugins();
		}
		if ( $stale( 'update_themes' ) && function_exists( 'wp_update_themes' ) ) {
			wp_update_themes();
		}
	}

	/**
	 * Texto seguro: sin caracteres de control y con largo máximo.
	 *
	 * @param mixed $value Valor.
	 * @param int   $max   Largo máximo.
	 * @return string
	 */
	public static function text( $value, $max ) {
		$value = preg_replace( '/[\x00-\x1F\x7F]/u', '', (string) $value );
		$value = is_string( $value ) ? trim( $value ) : '';
		return function_exists( 'mb_substr' ) ? mb_substr( $value, 0, $max ) : substr( $value, 0, $max );
	}

	/**
	 * Texto opcional: null si está vacío.
	 *
	 * @param mixed $value Valor.
	 * @param int   $max   Largo máximo.
	 * @return string|null
	 */
	private static function maybe_text( $value, $max ) {
		if ( null === $value || false === $value || '' === $value ) {
			return null;
		}
		$text = self::text( $value, $max );
		return '' === $text ? null : $text;
	}

	private static function site() {
		return array(
			'url'              => self::text( site_url(), 300 ),
			'home'             => self::text( home_url(), 300 ),
			'name'             => self::text( wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ), 200 ),
			'multisite'        => is_multisite(),
			'locale'           => self::text( get_locale(), 20 ),
			'environment_type' => function_exists( 'wp_get_environment_type' ) ? self::text( wp_get_environment_type(), 20 ) : 'production',
		);
	}

	private static function core() {
		global $wp_version, $wp_db_version;

		$available = null;
		$updates   = get_site_transient( 'update_core' );
		if ( is_object( $updates ) && ! empty( $updates->updates ) && is_array( $updates->updates ) ) {
			foreach ( $updates->updates as $offer ) {
				$offer = (object) $offer;
				if ( isset( $offer->response, $offer->current ) && 'upgrade' === $offer->response
					&& version_compare( (string) $offer->current, $wp_version, '>' )
					&& ( null === $available || version_compare( (string) $offer->current, $available, '>' ) ) ) {
					$available = (string) $offer->current;
				}
			}
		}

		$db_version = get_option( 'db_version' );
		return array(
			'version'             => self::text( $wp_version, 64 ),
			'update'              => self::maybe_text( $available, 64 ),
			'db_version'          => is_numeric( $db_version ) ? (int) $db_version : null,
			'db_version_expected' => isset( $wp_db_version ) ? (int) $wp_db_version : null,
		);
	}

	private static function server() {
		global $wpdb;

		$software = null;
		if ( isset( $_SERVER['SERVER_SOFTWARE'] ) ) {
			$software = sanitize_text_field( wp_unslash( $_SERVER['SERVER_SOFTWARE'] ) );
		}
		$timezone = function_exists( 'wp_timezone_string' ) ? wp_timezone_string() : get_option( 'timezone_string' );
		$max_exec = ini_get( 'max_execution_time' );

		return array(
			'php'                 => self::text( PHP_VERSION, 64 ),
			'db_version'          => self::maybe_text( $wpdb->db_version(), 100 ),
			'db_server'           => method_exists( $wpdb, 'db_server_info' ) ? self::maybe_text( $wpdb->db_server_info(), 200 ) : null,
			'software'            => self::maybe_text( $software, 200 ),
			'memory_limit'        => self::maybe_text( ini_get( 'memory_limit' ), 20 ),
			'wp_memory_limit'     => defined( 'WP_MEMORY_LIMIT' ) ? self::maybe_text( WP_MEMORY_LIMIT, 20 ) : null,
			'max_execution_time'  => is_numeric( $max_exec ) ? (int) $max_exec : null,
			'upload_max_filesize' => self::maybe_text( ini_get( 'upload_max_filesize' ), 20 ),
			'post_max_size'       => self::maybe_text( ini_get( 'post_max_size' ), 20 ),
			'timezone'            => self::maybe_text( $timezone, 64 ),
			'server_time'         => gmdate( 'c' ),
		);
	}

	/**
	 * Origen según los datos de actualización de WordPress: "repo" si lo
	 * conoce wordpress.org, "external" si lo actualiza un tercero (premium),
	 * "unknown" si nadie lo actualiza (a medida o sin licencia).
	 *
	 * @param object|array|null $item Entrada del transient de updates.
	 * @return string
	 */
	private static function source_of( $item ) {
		if ( null === $item ) {
			return 'unknown';
		}
		$item    = (object) $item;
		$id      = isset( $item->id ) ? (string) $item->id : '';
		$package = isset( $item->package ) ? (string) $item->package : '';
		$url     = isset( $item->url ) ? (string) $item->url : '';
		if ( 0 === strpos( $id, 'w.org/' ) || false !== strpos( $package, 'downloads.wordpress.org' ) || false !== strpos( $url, 'wordpress.org/themes/' ) ) {
			return 'repo';
		}
		return 'external';
	}

	private static function plugins() {
		$updates   = get_site_transient( 'update_plugins' );
		$response  = is_object( $updates ) && isset( $updates->response ) ? (array) $updates->response : array();
		$no_update = is_object( $updates ) && isset( $updates->no_update ) ? (array) $updates->no_update : array();
		$auto      = (array) get_site_option( 'auto_update_plugins', array() );
		$out       = array();

		foreach ( get_plugins() as $file => $data ) {
			if ( count( $out ) >= self::MAX_PLUGINS ) {
				break;
			}
			$slug   = false !== strpos( $file, '/' ) ? dirname( $file ) : basename( $file, '.php' );
			$update = isset( $response[ $file ] ) ? (object) $response[ $file ] : null;
			$known  = $update ? $update : ( isset( $no_update[ $file ] ) ? (object) $no_update[ $file ] : null );

			$out[] = array(
				'slug'           => self::text( $slug, 190 ),
				'name'           => self::text( isset( $data['Name'] ) ? $data['Name'] : $slug, 200 ),
				'version'        => self::text( isset( $data['Version'] ) ? $data['Version'] : '', 64 ),
				'active'         => is_plugin_active( $file ),
				'network_active' => is_multisite() && is_plugin_active_for_network( $file ),
				'must_use'       => false,
				'auto_update'    => in_array( $file, $auto, true ),
				'source'         => self::source_of( $known ),
				'update'         => $update && ! empty( $update->new_version ) ? self::maybe_text( $update->new_version, 64 ) : null,
				'tested'         => $known && ! empty( $known->tested ) ? self::maybe_text( $known->tested, 64 ) : null,
			);
		}

		// Must-use: siempre activos y fuera del sistema de actualizaciones.
		foreach ( get_mu_plugins() as $file => $data ) {
			if ( count( $out ) >= self::MAX_PLUGINS ) {
				break;
			}
			$slug  = basename( $file, '.php' );
			$out[] = array(
				'slug'           => self::text( $slug, 190 ),
				'name'           => self::text( ! empty( $data['Name'] ) ? $data['Name'] : $slug, 200 ),
				'version'        => self::text( isset( $data['Version'] ) ? $data['Version'] : '', 64 ),
				'active'         => true,
				'network_active' => false,
				'must_use'       => true,
				'auto_update'    => false,
				'source'         => 'unknown',
				'update'         => null,
				'tested'         => null,
			);
		}

		return $out;
	}

	private static function themes() {
		$updates    = get_site_transient( 'update_themes' );
		$response   = is_object( $updates ) && isset( $updates->response ) ? (array) $updates->response : array();
		$no_update  = is_object( $updates ) && isset( $updates->no_update ) ? (array) $updates->no_update : array();
		$auto       = (array) get_site_option( 'auto_update_themes', array() );
		$stylesheet = get_stylesheet();
		$out        = array();

		foreach ( wp_get_themes() as $slug => $theme ) {
			if ( count( $out ) >= self::MAX_THEMES ) {
				break;
			}
			$update = isset( $response[ $slug ] ) ? (object) $response[ $slug ] : null;
			$known  = $update ? $update : ( isset( $no_update[ $slug ] ) ? (object) $no_update[ $slug ] : null );
			$parent = $theme->parent() ? $theme->get_template() : null;

			$out[] = array(
				'slug'        => self::text( $slug, 190 ),
				'name'        => self::text( $theme->get( 'Name' ) ? $theme->get( 'Name' ) : $slug, 200 ),
				'version'     => self::text( $theme->get( 'Version' ), 64 ),
				'active'      => $slug === $stylesheet,
				'parent'      => $parent ? self::text( $parent, 190 ) : null,
				'auto_update' => in_array( $slug, $auto, true ),
				'source'      => self::source_of( $known ),
				'update'      => $update && ! empty( $update->new_version ) ? self::maybe_text( $update->new_version, 64 ) : null,
			);
		}

		return $out;
	}

	private static function config( $network ) {
		$wp_debug   = defined( 'WP_DEBUG' ) && WP_DEBUG;
		$display    = strtolower( (string) ini_get( 'display_errors' ) );
		$php_shows  = in_array( $display, array( '1', 'on', 'true', 'stdout' ), true );
		$wp_display = $wp_debug && ( ! defined( 'WP_DEBUG_DISPLAY' ) || WP_DEBUG_DISPLAY );

		$admins = new WP_User_Query(
			array(
				'role'        => 'administrator',
				'fields'      => 'ID',
				'number'      => 1,
				'count_total' => true,
			)
		);

		return array(
			'wp_debug'              => $wp_debug,
			// Efectivo: WordPress o PHP muestran errores a los visitantes.
			'wp_debug_display'      => $wp_display || $php_shows,
			'wp_debug_log'          => defined( 'WP_DEBUG_LOG' ) && (bool) WP_DEBUG_LOG,
			'disallow_file_edit'    => defined( 'DISALLOW_FILE_EDIT' ) && DISALLOW_FILE_EDIT,
			'disallow_file_mods'    => defined( 'DISALLOW_FILE_MODS' ) && DISALLOW_FILE_MODS,
			// Solo si existe: nunca se envían nombres de usuario.
			'admin_username_exists' => (bool) username_exists( 'admin' ),
			'admin_count'           => (int) $admins->get_total(),
			'users_can_register'    => (bool) get_option( 'users_can_register' ),
			'default_role'          => self::maybe_text( get_option( 'default_role' ), 64 ),
			/** Mismo filtro que usa xmlrpc.php para decidir si responde. */
			'xmlrpc_enabled'        => (bool) apply_filters( 'xmlrpc_enabled', true ),
			'blog_public'           => '0' !== (string) get_option( 'blog_public' ),
			'disable_wp_cron'       => defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON,
			'https'                 => 'https' === wp_parse_url( home_url(), PHP_URL_SCHEME ),
			'force_ssl_admin'       => force_ssl_admin(),
			'ssl'                   => $network ? self::ssl() : array(
				'checked'  => false,
				'valid_to' => null,
				'issuer'   => null,
				'error'    => null,
			),
		);
	}

	/**
	 * Vencimiento del certificado del propio sitio (solo lectura del
	 * certificado público, igual que lo haría un navegador).
	 *
	 * @return array
	 */
	private static function ssl() {
		$result = array(
			'checked'  => true,
			'valid_to' => null,
			'issuer'   => null,
			'error'    => null,
		);
		$host = wp_parse_url( home_url(), PHP_URL_HOST );
		$port = wp_parse_url( home_url(), PHP_URL_PORT );
		if ( 'https' !== wp_parse_url( home_url(), PHP_URL_SCHEME ) || ! is_string( $host ) ) {
			$result['checked'] = false;
			return $result;
		}
		if ( ! function_exists( 'stream_socket_client' ) || ! function_exists( 'openssl_x509_parse' ) ) {
			$result['error'] = __( 'El servidor no tiene la extensión OpenSSL de PHP.', 'rcd-monitor' );
			return $result;
		}

		$context = stream_context_create(
			array(
				'ssl' => array(
					'capture_peer_cert' => true,
					// Solo se lee la fecha; la validez la juzga RGC con la fecha.
					'verify_peer'       => false,
					'verify_peer_name'  => false,
					'SNI_enabled'       => true,
					'peer_name'         => $host,
				),
			)
		);
		$errno  = 0;
		$errstr = '';
		// phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged -- un fallo de red se informa como dato, no como warning.
		$client = @stream_socket_client( 'ssl://' . $host . ':' . ( $port ? (int) $port : 443 ), $errno, $errstr, 5, STREAM_CLIENT_CONNECT, $context );
		if ( ! $client ) {
			$result['error'] = self::text( sprintf( /* translators: %s: error de red */ __( 'No se pudo conectar al propio sitio por HTTPS: %s', 'rcd-monitor' ), $errstr ? $errstr : (string) $errno ), 300 );
			return $result;
		}
		$params = stream_context_get_params( $client );
		fclose( $client ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose
		$cert = isset( $params['options']['ssl']['peer_certificate'] ) ? openssl_x509_parse( $params['options']['ssl']['peer_certificate'] ) : false;
		if ( ! is_array( $cert ) || empty( $cert['validTo_time_t'] ) ) {
			$result['error'] = __( 'No se pudo leer el certificado.', 'rcd-monitor' );
			return $result;
		}
		$result['valid_to'] = gmdate( 'c', (int) $cert['validTo_time_t'] );
		$issuer = isset( $cert['issuer'] ) && is_array( $cert['issuer'] ) ? $cert['issuer'] : array();
		foreach ( array( 'O', 'CN' ) as $field ) {
			if ( ! empty( $issuer[ $field ] ) && is_string( $issuer[ $field ] ) ) {
				$result['issuer'] = self::text( $issuer[ $field ], 200 );
				break;
			}
		}
		return $result;
	}
}
