<?php
/**
 * Firma y envía el reporte a RGC.
 *
 * Firma: HMAC-SHA256 de "<timestamp>.<cuerpo>" con RCD_MONITOR_SECRET como
 * clave. El secreto nunca viaja; RGC rechaza firmas con más de 5 minutos de
 * desfase y timestamps repetidos (anti-replay).
 *
 * Nunca bloquea el sitio: corre en WP-Cron (fuera de la carga de páginas),
 * con timeout de 10 s, y cualquier error queda registrado como dato.
 *
 * @package RCD_Monitor
 */

defined( 'ABSPATH' ) || exit;

final class RCD_Monitor_Sender {

	const OPTION_STATE        = 'rcd_monitor_state';
	const OPTION_LAST_PAYLOAD = 'rcd_monitor_last_payload';
	const LOCK                = 'rcd_monitor_sending';
	const TIMEOUT             = 10;

	/**
	 * Estado de envíos (sin datos sensibles).
	 *
	 * @return array
	 */
	public static function state() {
		$defaults = array(
			'last_attempt_at' => null,
			'last_success_at' => null,
			'last_status'     => null,
			'last_error'      => null,
			'last_trigger'    => null,
			'failed_attempts' => 0,
			'retry_count'     => 0,
		);
		$state    = get_option( self::OPTION_STATE, array() );
		return array_merge( $defaults, is_array( $state ) ? $state : array() );
	}

	private static function save_state( array $state ) {
		update_option( self::OPTION_STATE, $state, false );
	}

	/**
	 * Recolecta, firma y envía.
	 *
	 * @param string $trigger cron | retry | manual | cli.
	 * @return array{ok: bool, message: string}
	 */
	public static function send( $trigger ) {
		$state = self::state();

		if ( ! RCD_Monitor_Config::is_ready() ) {
			$state['last_attempt_at'] = time();
			$state['last_status']     = 'not_configured';
			$state['last_error']      = implode( ' ', RCD_Monitor_Config::problems() );
			$state['last_trigger']    = $trigger;
			self::save_state( $state );
			return array(
				'ok'      => false,
				'message' => $state['last_error'],
			);
		}

		// Evita dos envíos simultáneos (cron + botón manual).
		if ( get_transient( self::LOCK ) ) {
			return array(
				'ok'      => false,
				'message' => __( 'Ya hay un envío en curso. Intenta de nuevo en un minuto.', 'rcd-monitor' ),
			);
		}
		set_transient( self::LOCK, 1, MINUTE_IN_SECONDS );

		$payload             = RCD_Monitor_Collector::collect( true );
		$payload['delivery'] = array(
			'failed_attempts' => (int) $state['failed_attempts'],
			'last_error'      => $state['last_error'] ? RCD_Monitor_Collector::text( $state['last_error'], 300 ) : null,
			'last_success_at' => $state['last_success_at'] ? gmdate( 'c', (int) $state['last_success_at'] ) : null,
		);
		$body                = wp_json_encode( $payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
		$timestamp           = (string) time();
		$signature           = hash_hmac( 'sha256', $timestamp . '.' . $body, RCD_Monitor_Config::secret() );

		$response = wp_remote_post(
			RCD_Monitor_Config::endpoint(),
			array(
				'timeout'     => self::TIMEOUT,
				'redirection' => 0,
				'sslverify'   => true,
				'user-agent'  => 'RCD-Monitor/' . RCD_MONITOR_VERSION,
				'headers'     => array(
					'Content-Type'    => 'application/json; charset=utf-8',
					'X-RCD-Site'      => RCD_Monitor_Config::site_id(),
					'X-RCD-Timestamp' => $timestamp,
					'X-RCD-Signature' => $signature,
				),
				'body'        => $body,
			)
		);

		delete_transient( self::LOCK );

		$state['last_attempt_at'] = time();
		$state['last_trigger']    = $trigger;
		$code                     = is_wp_error( $response ) ? 0 : (int) wp_remote_retrieve_response_code( $response );

		if ( 200 === $code ) {
			$state['last_success_at'] = time();
			$state['last_status']     = 'ok';
			$state['last_error']      = null;
			$state['failed_attempts'] = 0;
			$state['retry_count']     = 0;
			self::save_state( $state );
			// Solo el último envío, para depurar (no se guarda historial).
			update_option( self::OPTION_LAST_PAYLOAD, $body, false );
			return array(
				'ok'      => true,
				'message' => __( 'Reporte enviado y aceptado por RGC.', 'rcd-monitor' ),
			);
		}

		$message                  = self::explain( $response, $code );
		$state['last_status']     = $code ? 'http_' . $code : 'network_error';
		$state['last_error']      = $message;
		$state['failed_attempts'] = (int) $state['failed_attempts'] + 1;

		// Reintentos automáticos solo para envíos programados y errores que
		// un reintento puede resolver (red, caída de RGC, replay).
		$retryable = 0 === $code || 409 === $code || $code >= 500;
		if ( in_array( $trigger, array( 'cron', 'retry' ), true ) && $retryable && (int) $state['retry_count'] < RCD_Monitor_Scheduler::MAX_RETRIES ) {
			$state['retry_count'] = (int) $state['retry_count'] + 1;
			RCD_Monitor_Scheduler::schedule_retry( (int) $state['retry_count'] );
		} elseif ( 'retry' === $trigger || 'cron' === $trigger ) {
			$state['retry_count'] = 0; // Se espera al próximo ciclo diario.
		}
		self::save_state( $state );

		return array(
			'ok'      => false,
			'message' => $message,
		);
	}

	/**
	 * Traduce la respuesta a un mensaje útil. Del cuerpo de RGC solo se leen
	 * los campos conocidos "error" y "field", saneados.
	 *
	 * @param array|WP_Error $response Respuesta.
	 * @param int            $code     Código HTTP (0 = sin respuesta).
	 * @return string
	 */
	private static function explain( $response, $code ) {
		if ( is_wp_error( $response ) ) {
			return RCD_Monitor_Collector::text(
				sprintf(
					/* translators: %s: error de conexión */
					__( 'No se pudo conectar con RGC (¿el hosting bloquea conexiones salientes?): %s', 'rcd-monitor' ),
					$response->get_error_message()
				),
				300
			);
		}

		$data  = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		$error = is_array( $data ) && isset( $data['error'] ) && is_string( $data['error'] ) ? sanitize_key( $data['error'] ) : '';
		$field = is_array( $data ) && isset( $data['field'] ) && is_string( $data['field'] ) ? RCD_Monitor_Collector::text( $data['field'], 80 ) : '';

		switch ( true ) {
			case 401 === $code && 'timestamp_out_of_window' === $error:
				return __( 'El reloj de este servidor está desfasado más de 5 minutos. Pide al hosting que sincronice la hora (NTP).', 'rcd-monitor' );
			case 401 === $code:
				return __( 'RGC rechazó las credenciales. Revisa que RCD_MONITOR_SITE_ID y RCD_MONITOR_SECRET sean los de este sitio (si se rotó el secreto, pega el bloque nuevo) y que el sitio no esté en pausa o dado de baja en RGC.', 'rcd-monitor' );
			case 409 === $code:
				return __( 'RGC ya había recibido un envío con esta marca de tiempo. Se reintentará.', 'rcd-monitor' );
			case 413 === $code:
				return __( 'El reporte superó el tamaño máximo aceptado por RGC.', 'rcd-monitor' );
			case 422 === $code:
				/* translators: %s: campo rechazado */
				return sprintf( __( 'RGC rechazó el formato del reporte (campo: %s). Actualiza el plugin a la última versión.', 'rcd-monitor' ), $field ? $field : '—' );
			case 429 === $code:
				return __( 'Demasiados envíos en la última hora. Espera antes de volver a enviar.', 'rcd-monitor' );
			case $code >= 300 && $code < 400:
				return __( 'RGC respondió con una redirección. Revisa que RCD_MONITOR_ENDPOINT sea la URL exacta (https y sin barra final).', 'rcd-monitor' );
			case $code >= 500:
				/* translators: %d: código HTTP */
				return sprintf( __( 'RGC no está disponible en este momento (HTTP %d). Se reintentará.', 'rcd-monitor' ), $code );
			default:
				/* translators: %d: código HTTP */
				return sprintf( __( 'Respuesta inesperada de RGC (HTTP %d).', 'rcd-monitor' ), $code );
		}
	}
}
