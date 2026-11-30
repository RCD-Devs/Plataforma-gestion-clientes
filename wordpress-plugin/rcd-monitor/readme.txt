=== Monitor WP RCD ===
Contributors: aledev
Tags: monitoring, security, inventory, maintenance
Requires at least: 5.0
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Envía una vez al día, firmado, el inventario técnico del sitio a RGC, la plataforma de Rompecabeza Agencia Digital.

== Description ==

Desarrollado por Alexis Contreras (https://aledev.cl) en colaboración con Rompecabeza Agencia Digital (https://www.rompecabeza.cl).

Herramienta interna de mantención. Recolecta el inventario técnico del sitio y lo envía a RGC, que lo cruza con bases públicas de vulnerabilidades (Wordfence Intelligence) y de fin de soporte (endoflife.date) para avisar al equipo qué hay que actualizar o corregir.

**Qué envía:** versiones de WordPress, PHP, MySQL/MariaDB y del servidor web; límites de PHP; plugins y themes instalados (slug, nombre, versión, si están activos, actualizaciones disponibles, origen); señales de configuración (WP_DEBUG, editor de archivos, existencia de un usuario «admin» y cantidad de administradores, registro abierto, XML-RPC, indexación, HTTPS y vencimiento del certificado, WP-Cron).

**Qué no envía nunca:** contenido, datos de usuarios (nombres, correos, contraseñas), claves de wp-config.php ni el secreto del monitor.

**Cómo protege al sitio:**

* Modelo push: el sitio envía; no se crea ningún endpoint ni ruta REST, así que nadie puede pedirle datos.
* No acepta órdenes remotas: no instala, actualiza ni desactiva nada.
* Cada envío va por HTTPS firmado con HMAC-SHA256; el secreto vive en wp-config.php (nunca en la base de datos) y nunca viaja.
* Protección contra repetición: marca de tiempo con ventana de 5 minutos.
* Ejecución en WP-Cron con timeout de 10 segundos: si RGC no responde, el sitio no se entera.

No se distribuye por el directorio de WordPress.org: se instala subiendo el .zip.

== Installation ==

1. En RGC: Monitor WP → «Agregar sitio». Copia el bloque de wp-config.php que se genera.
2. Pega el bloque en wp-config.php, antes de `/* That's all, stop editing! */`.
3. Sube el .zip en Plugins → Añadir nuevo → Subir plugin, y actívalo.
4. En Ajustes → Monitor WP RCD, presiona «Enviar ahora».
5. Sitios con poco tráfico: configura un cron real (instrucciones en la pestaña «Instalación»).

WP-CLI: `wp rcd-monitor send`, `wp rcd-monitor status`, `wp rcd-monitor preview`.

== Frequently Asked Questions ==

= ¿Puede RGC cambiar algo en mi sitio? =

No. El plugin no recibe instrucciones: solo envía su reporte y lee la respuesta «aceptado/rechazado».

= ¿Qué pasa si se filtra la base de datos del sitio? =

El secreto no está en la base de datos, así que no se puede suplantar al sitio ante RGC con ella.

= ¿Dónde veo exactamente lo que se envía? =

En Ajustes → Monitor WP RCD → «Datos que se envían» → «Generar vista previa».

== Changelog ==

= 1.0.0 =
* Versión inicial: inventario de entorno, plugins, themes y señales de configuración; envío diario firmado con reintentos; pantalla de estado y transparencia; comandos WP-CLI.
