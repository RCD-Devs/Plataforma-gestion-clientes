<?php
/**
 * Limpieza al eliminar el plugin: borra su estado, el último reporte
 * guardado y sus tareas programadas. No toca wp-config.php: el bloque
 * RCD_MONITOR_* se quita a mano.
 *
 * @package RCD_Monitor
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

/**
 * Limpia el sitio actual.
 */
function rcd_monitor_uninstall_site() {
	delete_option( 'rcd_monitor_state' );
	delete_option( 'rcd_monitor_last_payload' );
	delete_transient( 'rcd_monitor_sending' );
	wp_clear_scheduled_hook( 'rcd_monitor_daily' );
	wp_clear_scheduled_hook( 'rcd_monitor_retry' );
}

if ( is_multisite() && function_exists( 'get_sites' ) ) {
	foreach ( get_sites( array( 'fields' => 'ids', 'number' => 0 ) ) as $rcd_monitor_blog_id ) {
		switch_to_blog( (int) $rcd_monitor_blog_id );
		rcd_monitor_uninstall_site();
		restore_current_blog();
	}
} else {
	rcd_monitor_uninstall_site();
}
