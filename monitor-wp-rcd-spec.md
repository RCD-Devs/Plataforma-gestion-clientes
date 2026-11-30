# Monitor de Salud WordPress — Especificación de construcción

**Contexto:** solicitud interna RCD / Rompecabeza
**Tipo:** herramienta interna (no comercializable en esta etapa)
**Estado:** definición previa a desarrollo
**Fecha:** 30-11-2026

---

## 1. Objetivo

Centralizar en un solo panel el estado de salud técnica y de seguridad de todos los sitios WordPress que administramos, de modo que el equipo deje de revisar sitio por sitio y pase a trabajar por excepción: solo se interviene lo que el panel marca.

El sistema debe responder cuatro preguntas en menos de diez segundos:

1. ¿Cuáles de nuestros sitios tienen una vulnerabilidad conocida sin parchar, y qué tan grave es?
2. ¿Cuáles están corriendo software fuera de soporte (PHP, WordPress, plugins abandonados)?
3. ¿Cuáles tienen actualizaciones pendientes y desde cuándo?
4. ¿Cuáles dejaron de reportar (y por lo tanto no sabemos en qué estado están)?

**No es** un reemplazo de un WAF, de un antivirus, ni de un sistema de backups. Es una capa de observabilidad e inventario.

---

## 2. Alcance

### Dentro del alcance (v1)

- Plugin propio instalable en cada sitio WordPress administrado.
- Recolección diaria automática del inventario técnico de cada sitio.
- Cruce de ese inventario contra bases públicas de vulnerabilidades de WordPress.
- Detección de software fuera de soporte y de plugins/themes abandonados.
- Nueva sección en la plataforma interna con listado, detalle por sitio e historial.
- Alertas automáticas ante hallazgos críticos.

### Fuera del alcance (v1) — explícitamente postergado

- **Actualización remota de plugins/core desde el panel.** Ver sección 10; esto cambia radicalmente el perfil de riesgo y no debe entrar en la primera versión.
- Backups y restauración.
- Monitoreo de uptime y de performance (Core Web Vitals).
- Escaneo de malware o de integridad de archivos.
- Reportes white label para clientes.
- Soporte para CMS distintos de WordPress (nota: FSC Chile es Drupal, queda fuera).

Dejar esto fuera no es falta de ambición, es lo que permite tener algo funcionando y en uso real en semanas en vez de meses. Cada uno de esos puntos es un proyecto en sí mismo.

---

## 3. Supuestos a confirmar antes de empezar

Estos puntos cambian decisiones de arquitectura, así que conviene cerrarlos primero:

| # | Supuesto | Por qué importa |
|---|---|---|
| 1 | La "sección dentro de la plataforma" es RGC | Define stack, modelo de auth y convenciones de datos |
| 2 | Cantidad aproximada de sitios a monitorear (¿10? ¿50? ¿150?) | Define si basta un cron secuencial o se necesita cola de trabajos |
| 3 | Todos los sitios son WordPress estándar (no multisite) | Multisite requiere lógica distinta de inventario |
| 4 | Tenemos acceso de administrador a todos los sitios | Sin esto no se puede instalar el plugin |
| 5 | Diversidad de hostings (cPanel, VPS propios, hosting del cliente) | Define cuánto defensivo debe ser el plugin ante restricciones |
| 6 | Quién recibe las alertas y por qué canal | Define el módulo de notificaciones |
| 7 | Resolución del punto legal/contractual para instalar en sitios de clientes | Bloqueante para el despliegue, no para el desarrollo |

---

## 4. Arquitectura general

### Decisión central: modelo *push*, no *pull*

El sitio WordPress **envía** su inventario al servidor. El servidor **nunca** consulta un endpoint del sitio para pedirle datos.

```
┌─────────────────────┐
│  Sitio WP #1        │
│  ┌───────────────┐  │   POST firmado (HMAC)
│  │ Plugin propio │──┼──────────────┐
│  └───────────────┘  │              │
└─────────────────────┘              │
┌─────────────────────┐              ▼
│  Sitio WP #2        │      ┌──────────────────┐
│  ┌───────────────┐  │      │  API de ingesta  │
│  │ Plugin propio │──┼─────▶│  (valida firma)  │
│  └───────────────┘  │      └────────┬─────────┘
└─────────────────────┘               │
         (... n sitios)               ▼
                             ┌──────────────────┐
                             │  Base de datos   │
                             │  - sitios        │
                             │  - inventarios   │
                             │  - hallazgos     │
                             └────────┬─────────┘
                                      ▲
                             ┌────────┴─────────┐
                             │ Motor de cruce   │
                             │ (job diario)     │
                             └────────┬─────────┘
                                      ▲
                      ┌───────────────┴──────────────┐
                      │  Feed de vulnerabilidades    │
                      │  (descarga 1 vez al día)     │
                      └──────────────────────────────┘
                                      │
                             ┌────────▼─────────┐
                             │ Sección en la    │
                             │ plataforma + 🔔  │
                             └──────────────────┘
```

**Por qué push y no pull:**

- Si el servidor consulta a los sitios, cada sitio necesita un endpoint público que, ante el request correcto, entrega su radiografía completa de versiones y vulnerabilidades. Eso es un endpoint que un atacante querrá encontrar.
- Con push, el sitio no expone nada nuevo. Solo sale tráfico.
- Push funciona con sitios detrás de firewall, con IP dinámica o en hostings que bloquean requests entrantes raros.
- Contra: si un sitio deja de reportar no sabemos si está caído, si el plugin se desactivó o si el cron de WP no está corriendo. Se resuelve con detección de silencio (sección 8).

### Decisión central: el cruce de vulnerabilidades se hace en el servidor

Cada sitio reporta **solo su inventario de versiones**. No consulta ninguna API de vulnerabilidades por su cuenta.

El servidor mantiene una copia local del feed de vulnerabilidades (actualizada una vez al día) y hace el cruce contra todos los sitios de una vez.

**Por qué:** si cada sitio consultara la API por cada uno de sus ~25 plugins, con 50 sitios serían 1.250 requests diarios a una API externa. Con el feed local son 1 request diario, sin importar si tenemos 10 o 500 sitios. Esto es lo que hace que el proyecto sea viable sin costos de API.

---

## 5. Componente A — Plugin WordPress

### Responsabilidad única

Recolectar el inventario del sitio y enviarlo. Nada más.

### Lo que debe recolectar

**Entorno:**
- Versión de WordPress (y si hay update de core disponible, a qué versión)
- Versión de PHP
- Versión de MySQL/MariaDB
- Servidor web (si es detectable)
- Límite de memoria PHP, `max_execution_time`, `upload_max_filesize`
- Zona horaria y hora del servidor

**Plugins (por cada uno):**
- Slug (carpeta), nombre, versión instalada
- Activo / inactivo
- Versión disponible en el repositorio, si hay update pendiente
- Si proviene del repositorio oficial o es premium/custom
- Fecha de último update del plugin en el repositorio (`last_updated`)
- `tested up to` declarado por el autor
- Si está marcado como cerrado/retirado del repositorio

**Themes:**
- Lo mismo que plugins, más: cuál está activo, y si el activo es un theme hijo, cuál es el padre

**Configuración y señales de riesgo:**
- `WP_DEBUG` y `WP_DEBUG_DISPLAY` activos en producción
- `DISALLOW_FILE_EDIT` presente o ausente
- Si existe un usuario con login `admin`
- Cantidad de usuarios con rol administrador
- Si el registro de usuarios está abierto (`users_can_register`)
- Si XML-RPC está habilitado
- Estado y vencimiento del certificado SSL
- Si el sitio es indexable (`blog_public`) — útil para detectar sitios de desarrollo expuestos
- Si WP-Cron está deshabilitado (`DISABLE_WP_CRON`)
- Versión de la base de datos vs. la esperada por el core

**Metadatos:**
- URL del sitio, nombre del sitio
- Versión del propio plugin de monitoreo
- Timestamp de la recolección

### Lo que el plugin NO debe hacer (v1)

- No debe exponer ningún endpoint REST que devuelva esta información.
- No debe aceptar comandos desde el servidor.
- No debe poder actualizar, instalar, activar ni desactivar nada.
- No debe enviar contenido del sitio, datos de usuarios, correos, ni nada de la base de datos más allá de las opciones de configuración listadas arriba.
- No debe guardar el inventario histórico en la base de datos del sitio (solo el último envío, para debug).

Este punto es importante: el plugin debe ser **auditable en una tarde**. Si alguien del equipo o un cliente pregunta qué hace, la respuesta tiene que ser verificable leyendo 300 líneas de código.

### Mecanismo de envío

- Cron diario vía WP-Cron, con hora aleatorizada por sitio (para no tener 50 sitios golpeando el endpoint al mismo minuto).
- Reintento con backoff si el POST falla (3 intentos, luego espera al próximo ciclo).
- Envío manual forzado desde una página de ajustes mínima, para debug.
- Timeout corto (10s) y ejecución no bloqueante: si el servidor de monitoreo está caído, el sitio del cliente no debe verse afectado en nada.

**Consideración:** WP-Cron depende de que el sitio reciba visitas. En sitios con poco tráfico puede no ejecutarse por días. Para sitios críticos conviene configurar un cron real del sistema (`wp-cron.php` vía crontab o un cron de cPanel). Esto hay que documentarlo como parte del procedimiento de instalación.

### Autenticación

- Un token único por sitio, generado en el panel al momento de registrar el sitio.
- El token se define en `wp-config.php` con `define()`, **no** en la base de datos del sitio. Si la base de datos se filtra (que es el escenario más común en un sitio comprometido), el token no se va con ella.
- Cada POST va firmado con HMAC-SHA256 sobre el cuerpo del mensaje, usando el token como clave secreta. El token nunca viaja en el request.
- Incluir timestamp en la firma y rechazar en el servidor cualquier request con más de 5 minutos de desfase (protección contra replay).

### Distribución y actualización del plugin

No va al repositorio de WordPress. Opciones:

1. **Instalación manual** (subir el .zip). Simple, pero actualizar 50 sitios a mano es insostenible.
2. **Servidor de actualizaciones propio.** El plugin consulta un endpoint nuestro para saber si hay versión nueva y se actualiza como cualquier plugin. Es el camino correcto a mediano plazo, pero implica construir ese endpoint.

**Recomendación:** manual en la v1 (serán pocos sitios piloto), servidor de actualizaciones en la fase 2. Pero **diseñar el plugin desde el día uno pensando en que se va a actualizar solo**, porque retrofittearlo después es más caro.

### Requisitos de compatibilidad

- PHP 7.4 como mínimo (vamos a encontrar sitios legacy; si el plugin explota en PHP 7.4 no sirve justamente donde más se necesita).
- WordPress 5.0 como mínimo.
- Cero dependencias de Composer. Solo funciones nativas de WP y PHP.
- Debe funcionar sin errores con `WP_DEBUG` activo.

---

## 6. Componente B — API de ingesta

### Endpoint único

`POST /api/monitor/ingest`

### Validaciones obligatorias, en este orden

1. ¿Existe un sitio registrado con ese identificador? Si no → 404 genérico, sin detalle.
2. ¿La firma HMAC es válida? Si no → 401 genérico.
3. ¿El timestamp está dentro de la ventana? Si no → 401.
4. ¿El payload cumple el esquema esperado? Si no → 422 con el campo inválido.
5. Rate limit por sitio: máximo N envíos por hora (evita que un plugin con bug o un atacante con un token válido nos inunde).

**Importante:** los códigos de error no deben distinguir entre "sitio no existe" y "firma inválida" de forma que permita enumerar sitios registrados.

### Tratamiento del payload

El inventario que llega es **dato no confiable**. Viene de un sitio WordPress que podría estar comprometido. Por lo tanto:

- Validar tipos y longitudes de todos los campos antes de persistir.
- Escapar todo al renderizar en el panel (un nombre de plugin podría contener un payload XSS).
- Nunca interpretar nada del payload como instrucción o como ruta de archivo.
- Limitar el tamaño del request (un sitio con 400 plugins es sospechoso, pero no debe tumbar el endpoint).

### Persistencia

- Guardar el inventario completo como snapshot con timestamp (permite historial y diffs).
- Actualizar el estado "actual" del sitio.
- Registrar `last_seen_at` para la detección de silencio.
- Política de retención: snapshots diarios por 90 días, luego uno semanal. Definir según volumen.

---

## 7. Componente C — Motor de vulnerabilidades y obsolescencia

### Fuentes de datos

| Fuente | Costo | Límite | Veredicto |
|---|---|---|---|
| **Wordfence Intelligence** | Gratis, sin token de API | Sin restricciones | **Fuente principal** |
| **Patchstack** (Threat Intelligence API) | Requiere plan Developer/Business | 500 requests / 24h | Fuente secundaria, opcional |
| **WPScan** | Licencia comercial pagada | No permite cachear los datos | **Descartada** |
| **endoflife.date** | Gratis | — | Para fechas de fin de soporte de PHP, MySQL, WordPress |

**Sobre WPScan:** queda fuera por dos razones independientes, cada una suficiente. Primero, la API requiere licencia pagada para uso comercial. Segundo, y más determinante, sus términos no permiten cachear los datos — y nuestra arquitectura se basa justamente en cachear el feed localmente. No hay forma de usarla sin romper el diseño o los términos.

**Sobre Patchstack:** la API para desarrolladores está limitada a 500 requests cada 24 horas y el acceso se otorga por solicitud describiendo el caso de uso. Como fuente complementaria para enriquecer hallazgos puntuales sirve; como fuente principal no, por el límite.

### Job diario de sincronización del feed

1. Descargar el feed completo de Wordfence a una tabla local.
2. Normalizar: slug, tipo (core/plugin/theme), rangos de versiones afectadas, versión donde se corrige, CVSS, CVE, tipo de vulnerabilidad, fecha de publicación.
3. Marcar el timestamp de la última sincronización exitosa.
4. **Alertar si el feed no se sincroniza por más de 48 horas.** Un panel que muestra todo en verde porque el feed quedó congelado hace tres semanas es peor que no tener panel.

### Lógica de cruce

Para cada sitio, para cada plugin/theme/core reportado:

1. Buscar el slug en el feed.
2. Si existe, evaluar si la versión instalada cae dentro de algún rango afectado.
3. Si cae, generar un hallazgo con la severidad del CVSS y la versión de corrección.

### Problemas de matching que hay que resolver (acá está la dificultad real)

Esta es la parte donde estos sistemas fallan y generan desconfianza. Hay que decidir el comportamiento para cada caso:

- **Comparación de versiones.** No sirve comparar strings. Hay que usar comparación semántica que tolere formatos como `1.2`, `1.2.0`, `1.2.0.1`, `2.0-beta`, `3.1.4-rc2`. PHP tiene `version_compare()`, que ayuda pero no cubre todo.
- **Plugins premium y custom.** No están en el repositorio oficial y muchos no están en los feeds. Un plugin premium vulnerable va a pasar como "sin hallazgos", que es un falso negativo silencioso. Mitigación: marcarlos explícitamente en el panel como "sin cobertura de feed" en vez de mostrarlos en verde.
- **Slugs que no coinciden.** La carpeta del plugin puede haber sido renombrada, o el slug del feed puede diferir del de la carpeta. Habrá que mantener una tabla de alias manual.
- **Plugins renombrados o adquiridos.** Un plugin que cambió de dueño y de nombre puede tener vulnerabilidades registradas bajo el nombre antiguo.
- **Themes hijos.** La vulnerabilidad está en el padre, pero el activo es el hijo. Hay que evaluar ambos.
- **Plugins desactivados.** Un plugin desactivado pero presente en el servidor sigue siendo explotable en varios escenarios. No ignorarlos, pero sí distinguirlos en la severidad.
- **Vulnerabilidades sin versión de corrección.** Existen y hay que mostrarlas de forma distinta ("sin parche disponible" exige otra decisión: desinstalar o mitigar).

### Detección de obsolescencia (los "deprecados")

Reglas independientes del feed de vulnerabilidades:

- **PHP:** comparar contra las fechas de fin de soporte. No hardcodear las fechas en el código; consumir `endoflife.date` o mantener una tabla de configuración actualizable. Distinguir entre "sin soporte activo" (ya no recibe mejoras) y "sin soporte de seguridad" (ya no recibe parches), que es la grave.
- **WordPress core:** más de una versión menor por detrás.
- **Plugins abandonados:** `last_updated` en el repositorio con más de 12 meses de antigüedad. Más de 24 meses → crítico.
- **Plugins retirados del repositorio:** cerrados por el equipo de WordPress, a veces justamente por motivos de seguridad. Esto es siempre crítico.
- **`tested up to`** muy por debajo de la versión de WP instalada.

---

## 8. Componente D — Sección en la plataforma

### Vista 1: Listado de sitios (la pantalla principal)

Tabla ordenada por criticidad descendente, no alfabéticamente. Lo que arde arriba.

Columnas: sitio, cliente, score de salud, cantidad de hallazgos por severidad (crítico/alto/medio/bajo), updates pendientes, último reporte.

Filtros: por cliente, por severidad, por estado de reporte, por hosting.

**Estados de reporte:**

| Estado | Condición |
|---|---|
| Al día | Reportó en las últimas 48h |
| Atrasado | Sin reportar entre 2 y 7 días |
| **Silencioso** | Sin reportar más de 7 días |

El estado "silencioso" es tan importante como un hallazgo crítico. Un sitio que no reporta es un sitio del que no sabemos nada, y la causa puede ser que está caído, que alguien desactivó el plugin, o que fue comprometido. Debe aparecer en rojo, no en gris.

### Vista 2: Detalle de sitio

- Resumen del entorno (WP, PHP, MySQL, SSL con días hasta el vencimiento).
- Hallazgos de seguridad: qué vulnerabilidad, en qué plugin, qué severidad, en qué versión se corrige, link a la referencia pública.
- Updates pendientes con antigüedad ("este plugin tiene update disponible desde hace 47 días").
- Señales de configuración (los chequeos de la sección 5).
- Timeline: qué cambió en los últimos reportes. Esto es oro para diagnóstico — "el sitio empezó a fallar el 12, y el 11 se actualizó WooCommerce".

### Vista 3: Historial y tendencia

- Evolución del score en el tiempo, por sitio y agregado.
- Tiempo promedio desde que aparece una vulnerabilidad hasta que se parcha. Esta métrica es la que justifica la existencia del sistema ante la jefatura.

### Score de salud

Un número de 0 a 100 por sitio. Advertencia: **el score es para priorizar, no para reportar al cliente.** Un score de 85 que esconde una vulnerabilidad crítica es peligroso. La regla debe ser: si hay un hallazgo crítico, el sitio se marca en rojo independientemente del score.

Propuesta de ponderación inicial (ajustable):

- Vulnerabilidades conocidas: 40%
- Software fuera de soporte de seguridad: 25%
- Updates pendientes y su antigüedad: 20%
- Señales de configuración: 15%

### Permisos

Definir quién ve qué. Como mínimo: quién puede ver el panel, quién puede registrar/dar de baja sitios, y quién puede ver los tokens. Los tokens no deberían ser visibles después de la generación inicial (se muestran una vez y se guarda solo el hash).

---

## 9. Modelo de datos (propuesta)

```
sites
  id, name, url, client_id, hosting, token_hash, created_at,
  last_seen_at, status, monitoring_enabled

inventory_snapshots
  id, site_id, collected_at, received_at, payload (JSON), plugin_version

site_components
  id, site_id, type (core|plugin|theme), slug, name, version,
  is_active, update_available, available_version, source (repo|premium|custom),
  repo_last_updated, tested_up_to, is_closed

findings
  id, site_id, component_slug, vulnerability_id, severity, cvss,
  type (vulnerability|eol|abandoned|config), detected_at, resolved_at,
  status (open|resolved|ignored), ignored_reason

vulnerabilities           -- feed local
  id, source, external_id, cve, slug, component_type,
  affected_from, affected_to, fixed_in, cvss, title, reference_url, published_at

feed_syncs
  id, source, started_at, finished_at, status, records_count, error
```

Dos campos que parecen menores y no lo son:

- `findings.resolved_at` — permite medir tiempo de respuesta, que es la métrica que justifica el proyecto.
- `findings.status = ignored` con `ignored_reason` — sin esto, el panel acumula ruido de falsos positivos que nadie puede silenciar, y en dos meses el equipo deja de mirarlo. Que un hallazgo se pueda descartar con justificación escrita es un requisito, no un nice to have.

---

## 10. Consideraciones de seguridad

Esta sección es la más importante del documento.

### El sistema es, por diseño, un mapa de ataque consolidado

Lo que estamos construyendo es una base de datos que contiene, para cada sitio que administramos, la lista exacta de vulnerabilidades conocidas sin parchar, ordenadas por severidad. Es exactamente el documento que un atacante necesitaría para comprometer nuestra cartera completa de clientes.

Eso significa que **el panel es un activo más crítico que cualquiera de los sitios que monitorea**. No se puede tratar como una herramienta interna inofensiva.

### Medidas mínimas no negociables

1. **El panel no es público.** Autenticación obligatoria, y además una capa de acceso por red o IP si la infraestructura lo permite. No debe ser alcanzable desde internet abierto.
2. **Sin ejecución remota en el plugin.** El plugin solo lee y envía. No recibe comandos. Esto es lo que impide que un panel comprometido se convierta en control total sobre todos los sitios.
3. **Un token por sitio, nunca uno compartido.** Un token filtrado debe comprometer un sitio, no la flota.
4. **Tokens en `wp-config.php`, no en la base de datos.** Y en el servidor, solo el hash.
5. **Rotación de tokens posible desde el panel**, con procedimiento documentado.
6. **Los datos del panel no salen del panel.** Nada de exportar el listado completo de vulnerabilidades a un Excel que termina en un correo o en un Drive compartido. Si se necesita reportar a un cliente, se reporta solo lo de ese cliente y sin el detalle explotable.
7. **Logs de acceso al panel.** Quién vio qué y cuándo.
8. **El payload entrante es no confiable.** Validación y escape estrictos (sección 6).

### Sobre la actualización remota (fase futura)

La tentación natural, una vez que el panel muestre los problemas, va a ser agregar un botón "actualizar". Hay que entender qué implica: el plugin pasaría a aceptar instrucciones del servidor y a ejecutar instalación de código. En ese momento el plugin es, funcionalmente, un backdoor autorizado presente en todos nuestros sitios, y el panel es la llave.

Eso se puede hacer bien, pero exige: autenticación mutua, firma de comandos, lista blanca estricta de acciones permitidas, bitácora inmutable de cada acción ejecutada, confirmación humana por acción, y backup previo obligatorio. Es un proyecto propio, con su propio diseño y su propia revisión de seguridad. No es "una feature más del panel".

**Para la v1: el panel detecta y notifica. El equipo actualiza a mano.**

---

## 11. Consideraciones operativas

- **Sitios en hostings restrictivos.** Algunos bloquean peticiones salientes desde PHP. El plugin debe fallar de forma silenciosa y visible: no romper el sitio, pero sí quedar registrado como "no pudo enviar". El panel debe poder distinguir "no envió por bloqueo" de "no envió porque el sitio está caído".
- **WP-Cron no confiable.** Ya mencionado: sitios de bajo tráfico pueden no ejecutar el cron por días. Documentar la configuración de cron real como parte del onboarding de cada sitio.
- **Fatiga de alertas.** Si el panel manda 40 correos el primer día, el equipo crea un filtro y el proyecto muere. Reglas: alertar solo por hallazgos críticos y altos nuevos; agrupar el resto en un digest diario o semanal; nunca re-alertar por un hallazgo ya notificado y aún abierto.
- **Falsos positivos.** Van a ocurrir, especialmente por matching de versiones. Tener desde el día uno la capacidad de marcar un hallazgo como "revisado, no aplica" con justificación.
- **Onboarding de un sitio nuevo.** Definir el procedimiento: registrar en el panel → generar token → instalar plugin → agregar `define()` en `wp-config.php` → forzar primer envío → verificar que aparece. Debe estar escrito, porque lo va a ejecutar cualquiera del equipo.
- **Baja de un sitio.** Qué pasa cuando dejamos de administrar un cliente: desactivar monitoreo, revocar token, decidir si se borra el histórico o se archiva.

---

## 12. Plan por fases

### Fase 1 — MVP

**Objetivo:** ver el estado real de los sitios en un panel, con hallazgos de seguridad confiables.

- Plugin: recolección de entorno, plugins, themes y envío firmado.
- API de ingesta con validación de firma.
- Sincronización diaria del feed de Wordfence.
- Motor de cruce básico (vulnerabilidades + PHP/WP fuera de soporte).
- Vista de listado con semáforo y vista de detalle.
- Detección de silencio.
- Alerta por correo ante hallazgos críticos.
- Despliegue en 5 sitios piloto de distinto hosting.

**Criterio de salida:** los 5 sitios piloto reportan automáticamente por 7 días seguidos sin intervención, y los hallazgos fueron verificados manualmente uno por uno contra la realidad del sitio.

Ese último punto es el que no se puede saltar: si el equipo no confía en los hallazgos, el panel no se usa.

### Fase 2 — Operación

- Chequeos de configuración y SSL.
- Score de salud e historial con timeline de cambios.
- Gestión de hallazgos (resolver, ignorar con justificación).
- Servidor de actualizaciones del plugin.
- Tabla de alias para resolver problemas de matching.
- Despliegue a la cartera completa.
- Digest semanal.

### Fase 3 — Valor agregado

- Métricas de tiempo de respuesta para reportería interna.
- Reportes por cliente (filtrados, sin detalle explotable).
- Integración con el flujo de tareas de la plataforma: un hallazgo crítico genera una tarea asignada automáticamente.
- Evaluación de actualización remota, con diseño de seguridad propio.

### Fase 4 — Evaluar, no asumir

Monitoreo de uptime, backups, performance. Antes de construir cualquiera de estos, evaluar si no es más barato integrar una herramienta existente que ya lo resuelve. No todo tiene que ser propio.

---

## 13. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Falsos positivos erosionan la confianza del equipo | Alto — el panel deja de usarse | Verificación manual en el piloto; capacidad de ignorar hallazgos |
| Falsos negativos en plugins premium | Alto — sensación falsa de seguridad | Marcar explícitamente "sin cobertura de feed" |
| El feed se cae o cambia de formato sin aviso | Alto — panel verde y ciego | Alerta por feed desactualizado >48h; no depender de una sola fuente a mediano plazo |
| El panel mismo es comprometido | Crítico | Acceso restringido; sin ejecución remota en el plugin |
| El plugin afecta el rendimiento de un sitio de cliente | Alto — problema comercial | Ejecución no bloqueante, timeout corto, pruebas en staging |
| Fatiga de alertas | Medio — abandono gradual | Política de alertas restrictiva desde el día uno |
| Alcance que crece sin control | Alto — nunca se termina | Fases cerradas; lo de la sección 2 queda fuera y se respeta |

---

## 14. Decisiones pendientes

1. ¿La sección va en RGC o en una plataforma aparte? → define stack
2. ¿Cuántos sitios y con qué diversidad de hosting? → define arquitectura del job de cruce
3. ¿Quién es el dueño del proceso? Es decir, cuando el panel muestre un crítico, ¿quién tiene la responsabilidad de actuar y en qué plazo? Sin esto el panel es un adorno informativo.
4. ¿Se monitorean solo sitios con contrato de mantención vigente, o todos los que administramos?
5. ¿Qué canal de alertas usa el equipo hoy? (correo, Slack, Teams, el propio sistema de tareas)
6. Resolución del punto contractual para instalar en sitios de clientes.

La número 3 es la que determina si esto genera valor o no. Un panel que detecta vulnerabilidades que nadie tiene asignado parchar no mejora la seguridad de nada; solo documenta mejor el problema.

---

## Fuentes consultadas

- Wordfence — Threat Intelligence Vulnerability Feed API (acceso gratuito, sin token requerido)
- Patchstack — documentación de la API de base de vulnerabilidades (límite 500 req/24h, planes Developer/Business)
- WPScan — condiciones de la API (licencia comercial, prohibición de cacheo)
- endoflife.date — fechas de fin de soporte de PHP, MySQL y WordPress
