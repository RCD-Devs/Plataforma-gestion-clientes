<?php
/**
 * Plugin Name:       Monitor WP RCD
 * Plugin URI:        https://www.rompecabeza.cl
 * Description:       Envía una vez al día, firmado, el inventario técnico de este sitio (versiones de WordPress, PHP, base de datos, plugins y themes, y señales de configuración) a la plataforma RGC de Rompecabeza Agencia Digital. Solo lectura: no expone endpoints, no acepta órdenes remotas y no envía contenido ni datos de usuarios.
 * Version:           1.0.0
 * Requires at least: 5.0
 * Requires PHP:      7.4
 * Author:            Alexis Contreras en colaboración con Rompecabeza Agencia Digital
 * Author URI:        https://aledev.cl
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       rcd-monitor
 * Update URI:        https://www.rompecabeza.cl/rcd-monitor
 *
 * @package RCD_Monitor
 * @author  Alexis Contreras <https://aledev.cl>
 * @author  Rompecabeza Agencia Digital <https://www.rompecabeza.cl>
 *
 * "Update URI" impide que WordPress.org ofrezca como actualización un plugin
 * ajeno con el mismo slug, y deja listo el enganche para el servidor de
 * actualizaciones propio (fase 2: filtro update_plugins_www.rompecabeza.cl).
 */

defined( 'ABSPATH' ) || exit;

define( 'RCD_MONITOR_VERSION', '1.0.0' );
define( 'RCD_MONITOR_FILE', __FILE__ );
define( 'RCD_MONITOR_DIR', plugin_dir_path( __FILE__ ) );
define( 'RCD_MONITOR_URL', plugin_dir_url( __FILE__ ) );
define( 'RCD_MONITOR_SCHEMA', 1 );

require_once RCD_MONITOR_DIR . 'includes/class-rcd-monitor-config.php';
require_once RCD_MONITOR_DIR . 'includes/class-rcd-monitor-collector.php';
require_once RCD_MONITOR_DIR . 'includes/class-rcd-monitor-sender.php';
require_once RCD_MONITOR_DIR . 'includes/class-rcd-monitor-scheduler.php';

register_activation_hook( __FILE__, array( 'RCD_Monitor_Scheduler', 'activate' ) );
register_deactivation_hook( __FILE__, array( 'RCD_Monitor_Scheduler', 'deactivate' ) );

RCD_Monitor_Scheduler::init();

if ( is_admin() ) {
	require_once RCD_MONITOR_DIR . 'includes/class-rcd-monitor-admin.php';
	RCD_Monitor_Admin::init();
}

if ( defined( 'WP_CLI' ) && WP_CLI ) {
	require_once RCD_MONITOR_DIR . 'includes/class-rcd-monitor-cli.php';
	WP_CLI::add_command( 'rcd-monitor', 'RCD_Monitor_CLI' );
}
