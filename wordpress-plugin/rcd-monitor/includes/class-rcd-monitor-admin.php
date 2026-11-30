<?php
/**
 * Pantalla de administración: Ajustes → Monitor WP RCD.
 *
 * Tres pestañas: Estado (conexión y último envío), Datos que se envían
 * (transparencia + vista previa exacta) e Instalación (wp-config, cron real
 * y procedimientos). Solo para administradores (manage_options); toda
 * acción usa nonce y toda salida se escapa.
 *
 * @package RCD_Monitor
 */

defined( 'ABSPATH' ) || exit;

final class RCD_Monitor_Admin {

	const PAGE   = 'rcd-monitor';
	const ACTION = 'rcd_monitor_send';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_post_' . self::ACTION, array( __CLASS__, 'handle_send' ) );
		add_action( 'admin_notices', array( __CLASS__, 'notices' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( RCD_MONITOR_FILE ), array( __CLASS__, 'action_links' ) );
		add_filter( 'plugin_row_meta', array( __CLASS__, 'row_meta' ), 10, 2 );
	}

	public static function menu() {
		add_options_page(
			__( 'Monitor WP RCD', 'rcd-monitor' ),
			__( 'Monitor WP RCD', 'rcd-monitor' ),
			'manage_options',
			self::PAGE,
			array( __CLASS__, 'render' )
		);
	}

	private static function page_url( $tab = 'estado', array $args = array() ) {
		return add_query_arg( array_merge( array( 'page' => self::PAGE, 'tab' => $tab ), $args ), admin_url( 'options-general.php' ) );
	}

	public static function assets( $hook ) {
		if ( 'settings_page_' . self::PAGE !== $hook ) {
			return;
		}
		wp_enqueue_style( 'rcd-monitor-admin', RCD_MONITOR_URL . 'assets/admin.css', array(), RCD_MONITOR_VERSION );
		wp_enqueue_script( 'rcd-monitor-admin', RCD_MONITOR_URL . 'assets/admin.js', array(), RCD_MONITOR_VERSION, true );
		wp_localize_script(
			'rcd-monitor-admin',
			'rcdMonitor',
			array(
				'copied' => __( 'Copiado', 'rcd-monitor' ),
				'copy'   => __( 'Copiar', 'rcd-monitor' ),
			)
		);
	}

	public static function action_links( $links ) {
		array_unshift( $links, '<a href="' . esc_url( self::page_url() ) . '">' . esc_html__( 'Estado y datos', 'rcd-monitor' ) . '</a>' );
		return $links;
	}

	public static function row_meta( $meta, $file ) {
		if ( plugin_basename( RCD_MONITOR_FILE ) === $file ) {
			$meta[] = '<a href="https://aledev.cl" target="_blank" rel="noopener noreferrer">Alexis Contreras</a> &amp; <a href="https://www.rompecabeza.cl" target="_blank" rel="noopener noreferrer">Rompecabeza Agencia Digital</a>';
		}
		return $meta;
	}

	public static function notices() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( $screen && in_array( $screen->id, array( 'plugins', 'dashboard' ), true ) && ! RCD_Monitor_Config::is_ready() ) {
			printf(
				'<div class="notice notice-warning"><p><strong>%1$s</strong> %2$s <a href="%3$s">%4$s</a></p></div>',
				esc_html__( 'Monitor WP RCD:', 'rcd-monitor' ),
				esc_html__( 'falta la configuración en wp-config.php, así que todavía no se envían reportes.', 'rcd-monitor' ),
				esc_url( self::page_url( 'instalacion' ) ),
				esc_html__( 'Ver cómo configurarlo', 'rcd-monitor' )
			);
		}
	}

	public static function handle_send() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'No tienes permisos para esta acción.', 'rcd-monitor' ), '', array( 'response' => 403 ) );
		}
		check_admin_referer( self::ACTION );
		$result = RCD_Monitor_Sender::send( 'manual' );
		set_transient( 'rcd_monitor_notice_' . get_current_user_id(), $result, MINUTE_IN_SECONDS );
		wp_safe_redirect( self::page_url() );
		exit;
	}

	public static function render() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- solo navegación entre pestañas.
		$tab  = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : 'estado';
		$tabs = array(
			'estado'      => __( 'Estado', 'rcd-monitor' ),
			'datos'       => __( 'Datos que se envían', 'rcd-monitor' ),
			'instalacion' => __( 'Instalación', 'rcd-monitor' ),
		);
		if ( ! isset( $tabs[ $tab ] ) ) {
			$tab = 'estado';
		}
		?>
		<div class="wrap rcdm">
			<h1 class="rcdm-title">
				<span class="rcdm-logo" aria-hidden="true">◉</span>
				<?php esc_html_e( 'Monitor WP RCD', 'rcd-monitor' ); ?>
				<span class="rcdm-version">v<?php echo esc_html( RCD_MONITOR_VERSION ); ?></span>
			</h1>
			<p class="rcdm-lead">
				<?php esc_html_e( 'Envía una vez al día el inventario técnico de este sitio a RGC, la plataforma de Rompecabeza, para detectar a tiempo vulnerabilidades, software sin soporte y actualizaciones pendientes. Solo lectura: no cambia nada en tu sitio.', 'rcd-monitor' ); ?>
			</p>

			<?php self::render_notice(); ?>

			<nav class="nav-tab-wrapper rcdm-tabs" aria-label="<?php esc_attr_e( 'Secciones', 'rcd-monitor' ); ?>">
				<?php foreach ( $tabs as $key => $label ) : ?>
					<a href="<?php echo esc_url( self::page_url( $key ) ); ?>" class="nav-tab <?php echo $key === $tab ? 'nav-tab-active' : ''; ?>" <?php echo $key === $tab ? 'aria-current="page"' : ''; ?>>
						<?php echo esc_html( $label ); ?>
					</a>
				<?php endforeach; ?>
			</nav>

			<div class="rcdm-body">
				<?php
				if ( 'datos' === $tab ) {
					self::tab_data();
				} elseif ( 'instalacion' === $tab ) {
					self::tab_install();
				} else {
					self::tab_status();
				}
				?>
			</div>

			<p class="rcdm-credits">
				<?php
				printf(
					/* translators: 1: autor, 2: agencia */
					esc_html__( 'Desarrollado por %1$s en colaboración con %2$s.', 'rcd-monitor' ),
					'<a href="https://aledev.cl" target="_blank" rel="noopener noreferrer">Alexis Contreras</a>',
					'<a href="https://www.rompecabeza.cl" target="_blank" rel="noopener noreferrer">Rompecabeza Agencia Digital</a>'
				);
				?>
			</p>
		</div>
		<?php
	}

	private static function render_notice() {
		$key    = 'rcd_monitor_notice_' . get_current_user_id();
		$result = get_transient( $key );
		if ( ! is_array( $result ) ) {
			return;
		}
		delete_transient( $key );
		printf(
			'<div class="notice %1$s is-dismissible"><p>%2$s</p></div>',
			! empty( $result['ok'] ) ? 'notice-success' : 'notice-error',
			esc_html( isset( $result['message'] ) ? (string) $result['message'] : '' )
		);
	}

	private static function when( $timestamp ) {
		if ( ! $timestamp ) {
			return __( 'Nunca', 'rcd-monitor' );
		}
		$diff = human_time_diff( (int) $timestamp, time() );
		$format = get_option( 'date_format' ) . ' ' . get_option( 'time_format' );
		$date   = function_exists( 'wp_date' ) ? wp_date( $format, (int) $timestamp ) : date_i18n( $format, (int) $timestamp + (int) ( get_option( 'gmt_offset' ) * HOUR_IN_SECONDS ) );
		/* translators: 1: fecha, 2: tiempo relativo */
		return sprintf( (int) $timestamp > time() ? __( '%1$s (en %2$s)', 'rcd-monitor' ) : __( '%1$s (hace %2$s)', 'rcd-monitor' ), $date, $diff );
	}

	private static function tab_status() {
		$problems = RCD_Monitor_Config::problems();
		$state    = RCD_Monitor_Sender::state();
		$ready    = empty( $problems );

		if ( ! $ready ) {
			$status = array( 'warn', __( 'Falta configurar', 'rcd-monitor' ), __( 'El plugin está activo pero todavía no puede enviar reportes.', 'rcd-monitor' ) );
		} elseif ( 'ok' === $state['last_status'] ) {
			$status = array( 'ok', __( 'Conectado', 'rcd-monitor' ), __( 'El último envío fue aceptado por RGC.', 'rcd-monitor' ) );
		} elseif ( null === $state['last_status'] ) {
			$status = array( 'idle', __( 'Listo para el primer envío', 'rcd-monitor' ), __( 'La configuración está completa. Envía el primer reporte para verificar la conexión.', 'rcd-monitor' ) );
		} else {
			$status = array( 'error', __( 'Con errores', 'rcd-monitor' ), (string) $state['last_error'] );
		}
		?>
		<section class="rcdm-hero rcdm-hero--<?php echo esc_attr( $status[0] ); ?>">
			<div>
				<span class="rcdm-pill rcdm-pill--<?php echo esc_attr( $status[0] ); ?>"><?php echo esc_html( $status[1] ); ?></span>
				<p class="rcdm-hero-text"><?php echo esc_html( $status[2] ); ?></p>
				<?php if ( $problems ) : ?>
					<ul class="rcdm-problems">
						<?php foreach ( $problems as $problem ) : ?>
							<li><?php echo esc_html( $problem ); ?></li>
						<?php endforeach; ?>
					</ul>
					<p><a class="button" href="<?php echo esc_url( self::page_url( 'instalacion' ) ); ?>"><?php esc_html_e( 'Ver cómo configurarlo', 'rcd-monitor' ); ?></a></p>
				<?php endif; ?>
			</div>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="rcdm-hero-action">
				<input type="hidden" name="action" value="<?php echo esc_attr( self::ACTION ); ?>">
				<?php wp_nonce_field( self::ACTION ); ?>
				<button type="submit" class="button button-primary button-hero" <?php disabled( ! $ready ); ?>>
					<?php esc_html_e( 'Enviar ahora', 'rcd-monitor' ); ?>
				</button>
				<span class="rcdm-muted"><?php esc_html_e( 'Tarda unos segundos.', 'rcd-monitor' ); ?></span>
			</form>
		</section>

		<div class="rcdm-grid">
			<section class="rcdm-card">
				<h2><?php esc_html_e( 'Conexión', 'rcd-monitor' ); ?></h2>
				<table class="rcdm-table">
					<tr>
						<th scope="row"><?php esc_html_e( 'Destino', 'rcd-monitor' ); ?></th>
						<td><?php echo RCD_Monitor_Config::endpoint_host() ? '<code>' . esc_html( RCD_Monitor_Config::endpoint_host() ) . '</code>' : '—'; ?></td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'ID del sitio', 'rcd-monitor' ); ?></th>
						<td><?php echo RCD_Monitor_Config::site_id() ? '<code>' . esc_html( RCD_Monitor_Config::site_id() ) . '</code>' : '—'; ?></td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Secreto', 'rcd-monitor' ); ?></th>
						<td>
							<?php
							echo RCD_Monitor_Config::secret()
								? esc_html__( 'Definido en wp-config.php (nunca se muestra ni se guarda en la base de datos)', 'rcd-monitor' )
								: esc_html__( 'No definido', 'rcd-monitor' );
							?>
						</td>
					</tr>
				</table>
			</section>

			<section class="rcdm-card">
				<h2><?php esc_html_e( 'Envíos', 'rcd-monitor' ); ?></h2>
				<table class="rcdm-table">
					<tr>
						<th scope="row"><?php esc_html_e( 'Último envío exitoso', 'rcd-monitor' ); ?></th>
						<td><?php echo esc_html( self::when( $state['last_success_at'] ) ); ?></td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Último intento', 'rcd-monitor' ); ?></th>
						<td><?php echo esc_html( self::when( $state['last_attempt_at'] ) ); ?></td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Próximo envío', 'rcd-monitor' ); ?></th>
						<td><?php echo esc_html( self::when( RCD_Monitor_Scheduler::next_run() ) ); ?></td>
					</tr>
					<?php if ( (int) $state['failed_attempts'] > 0 ) : ?>
						<tr>
							<th scope="row"><?php esc_html_e( 'Fallas seguidas', 'rcd-monitor' ); ?></th>
							<td><?php echo esc_html( (string) (int) $state['failed_attempts'] ); ?></td>
						</tr>
					<?php endif; ?>
				</table>
				<?php if ( defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON ) : ?>
					<p class="rcdm-note"><?php esc_html_e( 'WP-Cron está deshabilitado (DISABLE_WP_CRON). Verifica que exista un cron del sistema: sin él, el reporte diario no se envía.', 'rcd-monitor' ); ?></p>
				<?php elseif ( $state['last_success_at'] && ( time() - (int) $state['last_success_at'] ) > 2 * DAY_IN_SECONDS ) : ?>
					<p class="rcdm-note"><?php esc_html_e( 'Hace más de 2 días que no se envía un reporte. Si el sitio tiene pocas visitas, configura un cron real (pestaña Instalación).', 'rcd-monitor' ); ?></p>
				<?php endif; ?>
			</section>
		</div>

		<section class="rcdm-card rcdm-promises">
			<h2><?php esc_html_e( 'Qué hace y qué no hace este plugin', 'rcd-monitor' ); ?></h2>
			<ul>
				<li><?php esc_html_e( 'Solo lee y envía: no instala, actualiza, activa ni desactiva nada.', 'rcd-monitor' ); ?></li>
				<li><?php esc_html_e( 'No crea endpoints ni rutas REST: nadie puede pedirle datos a tu sitio.', 'rcd-monitor' ); ?></li>
				<li><?php esc_html_e( 'No acepta órdenes de RGC: la comunicación va en un solo sentido.', 'rcd-monitor' ); ?></li>
				<li><?php esc_html_e( 'Cada envío va firmado (HMAC-SHA256) por HTTPS; el secreto nunca viaja.', 'rcd-monitor' ); ?></li>
				<li><?php esc_html_e( 'No envía contenido, correos, nombres de usuario ni contraseñas.', 'rcd-monitor' ); ?></li>
			</ul>
			<p><a href="<?php echo esc_url( self::page_url( 'datos' ) ); ?>"><?php esc_html_e( 'Ver exactamente qué datos se envían →', 'rcd-monitor' ); ?></a></p>
		</section>
		<?php
	}

	private static function tab_data() {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- vista previa de solo lectura.
		$preview = isset( $_GET['preview'] ) && current_user_can( 'manage_options' );
		$last    = get_option( RCD_Monitor_Sender::OPTION_LAST_PAYLOAD, '' );
		$sent    = array(
			__( 'Sitio', 'rcd-monitor' )            => __( 'URL, nombre del sitio, idioma, tipo de entorno y si es multisitio.', 'rcd-monitor' ),
			__( 'WordPress', 'rcd-monitor' )        => __( 'Versión instalada, actualización disponible y versión de la base de datos de WordPress.', 'rcd-monitor' ),
			__( 'Servidor', 'rcd-monitor' )         => __( 'Versión de PHP, de MySQL/MariaDB y del servidor web; límites de memoria, tiempo de ejecución y subida; zona horaria.', 'rcd-monitor' ),
			__( 'Plugins y themes', 'rcd-monitor' ) => __( 'Carpeta (slug), nombre, versión, si está activo, si tiene actualización disponible, si se actualiza solo y si viene de wordpress.org.', 'rcd-monitor' ),
			__( 'Configuración', 'rcd-monitor' )    => __( 'Si WP_DEBUG y la visualización de errores están activos; si el editor de archivos está bloqueado; si existe un usuario llamado «admin» (sí/no) y cuántos administradores hay; si el registro está abierto y con qué rol; XML-RPC; indexación; HTTPS y fecha de vencimiento del certificado; si WP-Cron está deshabilitado.', 'rcd-monitor' ),
			__( 'Envíos', 'rcd-monitor' )           => __( 'Versión de este plugin, fecha de la recolección y cuántos envíos anteriores fallaron.', 'rcd-monitor' ),
		);
		$never = array(
			__( 'Contenido: entradas, páginas, comentarios, productos, pedidos ni archivos.', 'rcd-monitor' ),
			__( 'Datos de personas: nombres de usuario, correos, contraseñas ni datos de clientes.', 'rcd-monitor' ),
			__( 'Claves de wp-config.php (base de datos, salts) ni el propio secreto del monitor.', 'rcd-monitor' ),
			__( 'Registros de errores, código fuente ni configuración de otros plugins.', 'rcd-monitor' ),
		);
		?>
		<div class="rcdm-grid">
			<section class="rcdm-card">
				<h2><?php esc_html_e( 'Qué se envía, una vez al día', 'rcd-monitor' ); ?></h2>
				<dl class="rcdm-dl">
					<?php foreach ( $sent as $title => $description ) : ?>
						<dt><?php echo esc_html( $title ); ?></dt>
						<dd><?php echo esc_html( $description ); ?></dd>
					<?php endforeach; ?>
				</dl>
			</section>
			<section class="rcdm-card rcdm-card--never">
				<h2><?php esc_html_e( 'Qué no se envía nunca', 'rcd-monitor' ); ?></h2>
				<ul class="rcdm-never">
					<?php foreach ( $never as $item ) : ?>
						<li><?php echo esc_html( $item ); ?></li>
					<?php endforeach; ?>
				</ul>
				<p class="rcdm-muted">
					<?php esc_html_e( 'Por qué se envía esto: RGC cruza las versiones con bases públicas de vulnerabilidades (Wordfence Intelligence) y de fin de soporte, para avisar al equipo de Rompecabeza qué hay que actualizar o corregir.', 'rcd-monitor' ); ?>
				</p>
			</section>
		</div>

		<section class="rcdm-card">
			<h2><?php esc_html_e( 'Vista previa exacta', 'rcd-monitor' ); ?></h2>
			<p><?php esc_html_e( 'Genera el reporte tal como se enviaría ahora, sin enviarlo. (La vista previa no verifica el certificado SSL; el envío real sí lo hace.)', 'rcd-monitor' ); ?></p>
			<?php if ( $preview ) : ?>
				<?php $json = wp_json_encode( RCD_Monitor_Collector::collect( false ), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ); ?>
				<div class="rcdm-code-wrap">
					<button type="button" class="button rcdm-copy" data-target="rcdm-preview"><?php esc_html_e( 'Copiar', 'rcd-monitor' ); ?></button>
					<pre id="rcdm-preview" class="rcdm-code"><?php echo esc_html( (string) $json ); ?></pre>
				</div>
			<?php else : ?>
				<p><a class="button" href="<?php echo esc_url( self::page_url( 'datos', array( 'preview' => 1 ) ) ); ?>"><?php esc_html_e( 'Generar vista previa', 'rcd-monitor' ); ?></a></p>
			<?php endif; ?>

			<?php if ( is_string( $last ) && '' !== $last ) : ?>
				<details class="rcdm-details">
					<summary><?php esc_html_e( 'Ver el último reporte enviado (se guarda solo el último, para diagnóstico)', 'rcd-monitor' ); ?></summary>
					<?php $decoded = json_decode( $last, true ); ?>
					<pre class="rcdm-code"><?php echo esc_html( (string) ( is_array( $decoded ) ? wp_json_encode( $decoded, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) : '' ) ); ?></pre>
				</details>
			<?php endif; ?>
		</section>
		<?php
	}

	private static function tab_install() {
		$cron_url = add_query_arg( 'doing_wp_cron', '', site_url( 'wp-cron.php' ) );
		$wget     = 'wget -q -O - "' . $cron_url . '" >/dev/null 2>&1';
		$wpcli    = 'cd ' . untrailingslashit( ABSPATH ) . ' && wp rcd-monitor send --quiet';
		?>
		<section class="rcdm-card">
			<h2><?php esc_html_e( '1. Configuración en wp-config.php', 'rcd-monitor' ); ?></h2>
			<p><?php esc_html_e( 'En RGC, entra a Monitor WP → el sitio → «Ver bloque para wp-config.php» y cópialo. Pégalo en el archivo wp-config.php de este sitio, justo antes de la línea:', 'rcd-monitor' ); ?></p>
			<pre class="rcdm-code rcdm-code--short">/* That's all, stop editing! Happy publishing. */</pre>
			<p><?php esc_html_e( 'El bloque tiene esta forma (los valores reales vienen de RGC, son únicos para este sitio):', 'rcd-monitor' ); ?></p>
			<pre class="rcdm-code rcdm-code--short">define( 'RCD_MONITOR_SITE_ID', 'ws_…' );
define( 'RCD_MONITOR_SECRET', '…' );
define( 'RCD_MONITOR_ENDPOINT', 'https://…/api/monitor/ingest' );</pre>
			<p class="rcdm-note"><?php esc_html_e( 'No guardes estos valores en la base de datos ni los compartas por correo o chat. Si sospechas que se filtraron, rota el secreto en RGC y reemplaza el bloque.', 'rcd-monitor' ); ?></p>
		</section>

		<section class="rcdm-card" id="cron">
			<h2><?php esc_html_e( '2. Cron real (recomendado en sitios con poco tráfico)', 'rcd-monitor' ); ?></h2>
			<p><?php esc_html_e( 'WP-Cron solo se ejecuta cuando alguien visita el sitio. Para que el reporte diario no dependa de las visitas, crea una tarea programada en el hosting (cPanel → Trabajos de cron) cada 15 minutos o cada hora:', 'rcd-monitor' ); ?></p>
			<div class="rcdm-code-wrap">
				<button type="button" class="button rcdm-copy" data-target="rcdm-cron-wget"><?php esc_html_e( 'Copiar', 'rcd-monitor' ); ?></button>
				<pre id="rcdm-cron-wget" class="rcdm-code rcdm-code--short"><?php echo esc_html( $wget ); ?></pre>
			</div>
			<p><?php esc_html_e( 'Si el servidor tiene WP-CLI, también puedes enviar el reporte directamente una vez al día:', 'rcd-monitor' ); ?></p>
			<div class="rcdm-code-wrap">
				<button type="button" class="button rcdm-copy" data-target="rcdm-cron-cli"><?php esc_html_e( 'Copiar', 'rcd-monitor' ); ?></button>
				<pre id="rcdm-cron-cli" class="rcdm-code rcdm-code--short"><?php echo esc_html( $wpcli ); ?></pre>
			</div>
			<p class="rcdm-muted"><?php esc_html_e( 'Con un cron real configurado, puedes agregar define( \'DISABLE_WP_CRON\', true ); en wp-config.php para que las visitas no disparen WP-Cron.', 'rcd-monitor' ); ?></p>
		</section>

		<section class="rcdm-card">
			<h2><?php esc_html_e( '3. Verificar', 'rcd-monitor' ); ?></h2>
			<p><?php esc_html_e( 'En la pestaña Estado, presiona «Enviar ahora». Si aparece «Conectado», el sitio ya figura en RGC con su inventario.', 'rcd-monitor' ); ?></p>
			<h3><?php esc_html_e( 'Requisitos', 'rcd-monitor' ); ?></h3>
			<ul class="rcdm-list">
				<li><?php esc_html_e( 'PHP 7.4 o superior y WordPress 5.0 o superior.', 'rcd-monitor' ); ?></li>
				<li><?php esc_html_e( 'Conexiones HTTPS salientes permitidas hacia el dominio de RGC.', 'rcd-monitor' ); ?></li>
				<li><?php esc_html_e( 'Hora del servidor sincronizada (se aceptan hasta 5 minutos de desfase).', 'rcd-monitor' ); ?></li>
			</ul>
			<h3><?php esc_html_e( 'Dar de baja', 'rcd-monitor' ); ?></h3>
			<p><?php esc_html_e( 'Desactiva y elimina el plugin, y borra el bloque de wp-config.php. Al eliminarlo, el plugin borra su estado y el último reporte guardado. En RGC, da de baja el sitio para revocar su secreto.', 'rcd-monitor' ); ?></p>
		</section>
		<?php
	}
}
