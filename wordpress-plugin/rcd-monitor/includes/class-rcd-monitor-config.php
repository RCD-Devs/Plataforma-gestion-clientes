<?php
/**
 * Lectura y validación de la configuración del plugin.
 *
 * La configuración vive SOLO en wp-config.php (constantes), nunca en la base
 * de datos: si la base del sitio se filtra —el escenario más común en un
 * sitio comprometido— el secreto no se va con ella. El plugin jamás muestra
 * ni registra el secreto.
 *
 * @package RCD_Monitor
 */

defined( 'ABSPATH' ) || exit;

final class RCD_Monitor_Config {

	/**
	 * Identificador público del sitio (RCD_MONITOR_SITE_ID).
	 *
	 * @return string
	 */
	public static function site_id() {
		return defined( 'RCD_MONITOR_SITE_ID' ) ? trim( (string) RCD_MONITOR_SITE_ID ) : '';
	}

	/**
	 * Secreto HMAC (RCD_MONITOR_SECRET). Solo lo usa el firmador.
	 *
	 * @return string
	 */
	public static function secret() {
		return defined( 'RCD_MONITOR_SECRET' ) ? trim( (string) RCD_MONITOR_SECRET ) : '';
	}

	/**
	 * URL de ingesta de RGC (RCD_MONITOR_ENDPOINT).
	 *
	 * @return string
	 */
	public static function endpoint() {
		return defined( 'RCD_MONITOR_ENDPOINT' ) ? trim( (string) RCD_MONITOR_ENDPOINT ) : '';
	}

	/**
	 * Host del endpoint, para mostrar a dónde se envían los datos.
	 *
	 * @return string
	 */
	public static function endpoint_host() {
		$host = wp_parse_url( self::endpoint(), PHP_URL_HOST );
		return is_string( $host ) ? $host : '';
	}

	/**
	 * Problemas de configuración, en lenguaje claro. Vacío = listo.
	 *
	 * @return string[]
	 */
	public static function problems() {
		$problems = array();

		$site_id = self::site_id();
		if ( '' === $site_id ) {
			$problems[] = __( 'Falta la constante RCD_MONITOR_SITE_ID en wp-config.php.', 'rcd-monitor' );
		} elseif ( ! preg_match( '/^ws_[a-f0-9]{24}$/', $site_id ) ) {
			$problems[] = __( 'RCD_MONITOR_SITE_ID no tiene el formato esperado (ws_ seguido de 24 caracteres). Cópialo de nuevo desde RGC.', 'rcd-monitor' );
		}

		$secret = self::secret();
		if ( '' === $secret ) {
			$problems[] = __( 'Falta la constante RCD_MONITOR_SECRET en wp-config.php.', 'rcd-monitor' );
		} elseif ( strlen( $secret ) < 32 || ! preg_match( '/^[A-Za-z0-9_\-]+$/', $secret ) ) {
			$problems[] = __( 'RCD_MONITOR_SECRET no tiene el formato esperado. Cópialo de nuevo desde RGC, sin espacios ni comillas extra.', 'rcd-monitor' );
		}

		$endpoint = self::endpoint();
		if ( '' === $endpoint ) {
			$problems[] = __( 'Falta la constante RCD_MONITOR_ENDPOINT en wp-config.php.', 'rcd-monitor' );
		} else {
			$parts = wp_parse_url( $endpoint );
			if ( ! is_array( $parts ) || empty( $parts['host'] ) || empty( $parts['scheme'] ) ) {
				$problems[] = __( 'RCD_MONITOR_ENDPOINT no es una URL válida.', 'rcd-monitor' );
			} elseif ( 'https' !== strtolower( $parts['scheme'] ) && ! self::is_local_environment() ) {
				$problems[] = __( 'RCD_MONITOR_ENDPOINT debe usar https:// (solo se permite http en entornos locales).', 'rcd-monitor' );
			}
		}

		return $problems;
	}

	/**
	 * ¿Está todo listo para enviar?
	 *
	 * @return bool
	 */
	public static function is_ready() {
		return empty( self::problems() );
	}

	/**
	 * Entornos de desarrollo local (permiten un endpoint http).
	 *
	 * @return bool
	 */
	public static function is_local_environment() {
		return function_exists( 'wp_get_environment_type' ) && in_array( wp_get_environment_type(), array( 'local', 'development' ), true );
	}
}
