<?php
/**
 * Comandos WP-CLI: útiles para un cron real del sistema y para diagnosticar.
 *
 *   wp rcd-monitor send      Envía el reporte ahora.
 *   wp rcd-monitor status    Muestra configuración y último envío.
 *   wp rcd-monitor preview   Imprime el reporte (JSON) sin enviarlo.
 *
 * @package RCD_Monitor
 */

defined( 'ABSPATH' ) || exit;

final class RCD_Monitor_CLI {

	/**
	 * Envía el reporte a RGC ahora.
	 *
	 * ## EXAMPLES
	 *
	 *     wp rcd-monitor send
	 *
	 * @param array $args       Argumentos posicionales.
	 * @param array $assoc_args Argumentos asociativos.
	 */
	public function send( $args, $assoc_args ) {
		$result = RCD_Monitor_Sender::send( 'cli' );
		if ( $result['ok'] ) {
			WP_CLI::success( $result['message'] );
		} else {
			WP_CLI::error( $result['message'] );
		}
	}

	/**
	 * Muestra el estado de la configuración y de los envíos.
	 *
	 * @param array $args       Argumentos posicionales.
	 * @param array $assoc_args Argumentos asociativos.
	 */
	public function status( $args, $assoc_args ) {
		$state    = RCD_Monitor_Sender::state();
		$problems = RCD_Monitor_Config::problems();
		$fmt      = static function ( $ts ) {
			return $ts ? gmdate( 'Y-m-d H:i:s', (int) $ts ) . ' UTC' : '—';
		};
		WP_CLI::log( 'Versión del plugin:   ' . RCD_MONITOR_VERSION );
		WP_CLI::log( 'Destino:              ' . ( RCD_Monitor_Config::endpoint_host() ? RCD_Monitor_Config::endpoint_host() : '—' ) );
		WP_CLI::log( 'ID del sitio:         ' . ( RCD_Monitor_Config::site_id() ? RCD_Monitor_Config::site_id() : '—' ) );
		WP_CLI::log( 'Secreto:              ' . ( RCD_Monitor_Config::secret() ? 'definido (oculto)' : 'no definido' ) );
		WP_CLI::log( 'Último envío exitoso: ' . $fmt( $state['last_success_at'] ) );
		WP_CLI::log( 'Último intento:       ' . $fmt( $state['last_attempt_at'] ) . ( $state['last_status'] ? ' (' . $state['last_status'] . ')' : '' ) );
		WP_CLI::log( 'Próximo envío:        ' . $fmt( RCD_Monitor_Scheduler::next_run() ) );
		if ( $state['last_error'] ) {
			WP_CLI::warning( $state['last_error'] );
		}
		foreach ( $problems as $problem ) {
			WP_CLI::warning( $problem );
		}
	}

	/**
	 * Imprime el reporte que se enviaría, sin enviarlo.
	 *
	 * @param array $args       Argumentos posicionales.
	 * @param array $assoc_args Argumentos asociativos.
	 */
	public function preview( $args, $assoc_args ) {
		WP_CLI::log( (string) wp_json_encode( RCD_Monitor_Collector::collect( false ), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) );
	}
}
