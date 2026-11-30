<?php
/**
 * Programación del envío diario y de los reintentos (WP-Cron).
 *
 * Cada sitio queda con su propia hora aleatoria, para no tener toda la
 * cartera golpeando RGC en el mismo minuto. WP-Cron depende de las visitas:
 * en sitios con poco tráfico conviene un cron real del sistema (ver la
 * pestaña "Instalación" del plugin o `wp rcd-monitor send`).
 *
 * @package RCD_Monitor
 */

defined( 'ABSPATH' ) || exit;

final class RCD_Monitor_Scheduler {

	const DAILY_HOOK  = 'rcd_monitor_daily';
	const RETRY_HOOK  = 'rcd_monitor_retry';
	const MAX_RETRIES = 3;

	public static function init() {
		add_action( self::DAILY_HOOK, array( __CLASS__, 'run_daily' ) );
		add_action( self::RETRY_HOOK, array( __CLASS__, 'run_retry' ) );
		// Autorreparación: si alguien limpió los eventos de cron, se reprograma.
		add_action( 'admin_init', array( __CLASS__, 'ensure_scheduled' ) );
	}

	public static function activate() {
		self::ensure_scheduled();
		// Primer reporte pocos minutos después de activar (si ya está configurado).
		if ( RCD_Monitor_Config::is_ready() && ! wp_next_scheduled( self::RETRY_HOOK ) ) {
			wp_schedule_single_event( time() + 2 * MINUTE_IN_SECONDS, self::RETRY_HOOK );
		}
	}

	public static function deactivate() {
		wp_clear_scheduled_hook( self::DAILY_HOOK );
		wp_clear_scheduled_hook( self::RETRY_HOOK );
	}

	public static function ensure_scheduled() {
		if ( ! wp_next_scheduled( self::DAILY_HOOK ) ) {
			wp_schedule_event( time() + wp_rand( 5 * MINUTE_IN_SECONDS, DAY_IN_SECONDS ), 'daily', self::DAILY_HOOK );
		}
	}

	public static function run_daily() {
		RCD_Monitor_Sender::send( 'cron' );
	}

	public static function run_retry() {
		RCD_Monitor_Sender::send( 'retry' );
	}

	/**
	 * Reintento con espera creciente: 15 min, 1 h, 4 h. Después se espera
	 * al siguiente ciclo diario.
	 *
	 * @param int $attempt Número de reintento (1..MAX_RETRIES).
	 */
	public static function schedule_retry( $attempt ) {
		$delays = array( 1 => 15 * MINUTE_IN_SECONDS, 2 => HOUR_IN_SECONDS, 3 => 4 * HOUR_IN_SECONDS );
		if ( ! isset( $delays[ $attempt ] ) || wp_next_scheduled( self::RETRY_HOOK ) ) {
			return;
		}
		wp_schedule_single_event( time() + $delays[ $attempt ], self::RETRY_HOOK );
	}

	/**
	 * Próximo envío programado (timestamp o null).
	 *
	 * @return int|null
	 */
	public static function next_run() {
		$daily = wp_next_scheduled( self::DAILY_HOOK );
		$retry = wp_next_scheduled( self::RETRY_HOOK );
		$times = array_filter( array( $daily, $retry ) );
		return $times ? (int) min( $times ) : null;
	}
}
