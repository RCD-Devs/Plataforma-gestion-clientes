# Ítems de los protocolos P0 (borrador v0.1)

Primer borrador, 2026-12-09. Lo escribí a partir de [`protocolos.md`](./protocolos.md)
y de los ítems del [checklist de lanzamiento](./checklist-lanzamiento.md) que
respalda cada protocolo. Cada dueño lo revisa y lo ajusta en RGC.

- Cada ítem es un paso que se marca en la corrida del protocolo en un
  proyecto. Entre paréntesis va el ítem del checklist que cubre, si
  corresponde.
- Los pasos que dependen de la plataforma van en su propia sección
  (WordPress, Shopify, A medida). En una corrida, se marcan «No aplica»
  cuando no corresponden.
- `PRT-SEG` lo está armando el equipo. Su borrador sale solo de lo que pide
  el checklist y hay que conciliarlo con esa versión.

## `PRT-COM`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Inicio | Definir la jerarquía de canales del proyecto: RGC para solicitudes, correo para acuerdos y aprobaciones, WhatsApp y teléfono solo para coordinar y avisar urgencias | Coordinador de cuenta | Correo de canales |
| 02 | Inicio | Enviar al cliente por escrito los canales oficiales y qué pasa con lo que llega por WhatsApp (GOB-14) | Coordinador de cuenta | Correo al cliente |
| 03 | Inicio | Confirmar con el cliente una contraparte única con poder de aprobación (GOB-03) | Coordinador de cuenta | Ficha del proyecto |
| 04 | Inicio | Habilitar el WhatsApp del proyecto desde un número de la agencia, no desde un celular personal | Coordinador de cuenta | Número anotado en la ficha |
| 05 | Inicio | Crear la carpeta del proyecto para lo que no tiene solicitud en RGC | Coordinador de cuenta | Link a la carpeta |
| 06 | Inicio | Acordar con el cliente qué se hace y quién decide si el cliente no responde, la fecha está en riesgo o hay un desacuerdo abierto | Coordinador de cuenta | Correo o acta |
| 07 | Durante el proyecto | Registrar en RGC cada pedido que llegue por otro canal y responderle al cliente con el número de la solicitud | Coordinador de cuenta | Solicitudes en RGC |
| 08 | Durante el proyecto | Emitir la minuta de cada reunión dentro de 24 horas hábiles: asistentes, contexto, decisiones, compromisos, pendientes y lo que no se acordó | Coordinador de cuenta | Minuta adjunta en RGC |
| 09 | Durante el proyecto | Si una reunión se graba o se transcribe, avisar antes a los participantes y anotarlo en la minuta | Coordinador de cuenta | Minuta |
| 10 | Durante el proyecto | Después de cada conversación informal con acuerdos, enviar un correo de confirmación con el alcance, el impacto en plazo y horas, y un plazo para observaciones | Coordinador de cuenta | Correo de confirmación |
| 11 | Durante el proyecto | Cerrar por escrito cada discrepancia con el cliente antes de seguir, respondiendo con la evidencia | Coordinador de cuenta | Correo de cierre |
| 12 | Durante el proyecto | Derivar a `PRT-REQ` todo pedido que no estaba en la cubicación confirmada, sin absorberlo en la conversación | Coordinador de cuenta | Solicitud o etapa adicional en RGC |
| 13 | Durante el proyecto | Adjuntar minutas, transcripciones y correos de acuerdos a la solicitud que corresponde en RGC, no dejarlos en un buzón personal | Coordinador de cuenta | Adjuntos en RGC |
| 14 | Lanzamiento | Avisar al cliente y al equipo que el sitio está en línea (GOL-12) | Coordinador de cuenta | Correo |
| 15 | Cierre | Revisar que no queden discrepancias ni compromisos abiertos en las minutas antes de cerrar el proyecto | Coordinador de cuenta | Listado revisado |

## `PRT-REQ`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Levantamiento | Usar la plantilla de levantamiento del tipo de proyecto (sitio, tienda o a medida) | Coordinador de cuenta | Documento de levantamiento |
| 02 | Levantamiento | Escribir el requerimiento: plantillas, funcionalidades, integraciones, idiomas y lo que queda fuera | Coordinador de cuenta | Documento de levantamiento |
| 03 | Levantamiento | Revisar la factibilidad técnica y la estimación antes de cubicar | Líder Técnico | Comentario en el documento |
| 04 | Levantamiento | Confirmar la cubicación en RGC, con sus etapas (GOB-01) | Coordinador de cuenta | Cubicación confirmada en RGC |
| 05 | Aprobación | Obtener la aprobación escrita del cliente del requerimiento y la cubicación | Cliente | Correo o acta |
| 06 | Aprobación | Anotar quién aprobó y en qué fecha | Coordinador de cuenta | Ficha del proyecto |
| 07 | Antes de construir | Revisar que cada solicitud cumpla «listo para empezar» antes de entrar a desarrollo: descripción, criterio de aceptación, diseño y contenido disponibles | Líder Técnico | Solicitud en RGC |
| 08 | Control de cambios | Ante cada pedido nuevo, responder si estaba en la cubicación confirmada y dejar la respuesta en la solicitud | Coordinador de cuenta | Comentario en la solicitud |
| 09 | Control de cambios | Llevar un registro de los cambios chicos con sus horas estimadas, para que se vea cuánto suman | Coordinador de cuenta | Listado de cambios |
| 10 | Control de cambios | Cubicar cada cambio de alcance como etapa adicional en RGC y enviársela al cliente | Coordinador de cuenta | Etapa adicional en RGC |
| 11 | Control de cambios | Obtener la aprobación escrita del cliente de cada etapa adicional antes de construirla | Cliente | Correo |
| 12 | Control de cambios | Si un cambio se absorbe sin cubicación adicional, que lo autorice el líder del proyecto y quede anotado el motivo | Coordinador de cuenta | Comentario en RGC |
| 13 | Control de cambios | Registrar el impacto de cada cambio aprobado en la fecha de lanzamiento y avisarle al cliente | Coordinador de cuenta | Correo al cliente |
| 14 | UAT | Derivar a este protocolo las observaciones del UAT clasificadas como cambio de alcance (QA-10) | Coordinador de cuenta | Minuta del UAT |

## `PRT-CRE`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Inicio | Crear la bóveda del cliente en el gestor de contraseñas oficial | Coordinador de cuenta | Bóveda del cliente |
| 02 | Inicio | Guardar en la bóveda todas las credenciales recibidas del cliente: dominio, DNS, hosting, analítica y publicidad (GOB-05 a GOB-08) | Coordinador de cuenta | Bóveda del cliente |
| 03 | Inicio | Dar acceso a la bóveda solo a las personas del proyecto | Coordinador de cuenta | Listado de accesos |
| 04 | Inicio | Revisar que ninguna clave del proyecto haya circulado por chat o correo; si pasó, cambiarla (GOB-09) | Coordinador de cuenta | Registro de rotación |
| 05 | Construcción | Crear una cuenta nominativa por persona en cada sistema del proyecto, sin cuentas compartidas (SEG-03) | Desarrollador | Listado de usuarios |
| 06 | Construcción | Activar 2FA en todas las cuentas con permisos de administración (SEG-04) | Desarrollador | Captura |
| 07 | Construcción | Dar a cada cuenta solo el rol que necesita | Desarrollador | Listado de usuarios con su rol |
| 08 | Cambios de equipo | Cuando alguien entra al proyecto, entregarle por la bóveda los accesos que su rol necesita | Coordinador de cuenta | Registro de altas |
| 09 | Cambios de equipo | Cuando el proyecto pasa a otra persona, traspasar los accesos por la bóveda y dar de baja los de quien sale | Coordinador de cuenta | Registro de altas y bajas |
| 10 | Cambios de equipo | Cuando alguien deja el equipo, cambiar las claves compartidas que conocía y dar de baja sus cuentas en todos los sitios | Desarrollador | Registro de bajas |
| 11 | Lanzamiento | Eliminar las cuentas temporales, de prueba y de desarrollo (SEG-05) | Desarrollador | Listado de usuarios |
| 12 | Lanzamiento | Revisar los usuarios administradores y dejar solo los necesarios | Desarrollador | Listado de usuarios |
| 13 | Mantención | Revisar cada trimestre los administradores de los sitios en mantención | Desarrollador | Listado de usuarios |
| 14 | Término del servicio | Entregarle las credenciales al cliente y dar de baja los accesos de la agencia | Coordinador de cuenta | Correo de entrega y registro de bajas |

## `PRT-DIS`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Identidad | Exportar el logo en SVG con sus variantes: principal, horizontal, isotipo, positivo y negativo (DIS-01) | Diseñador UX/UI | Carpeta de assets |
| 02 | Identidad | Generar el favicon en todos los tamaños (DIS-02) | Diseñador UX/UI | Carpeta de assets |
| 03 | Identidad | Diseñar la imagen Open Graph por defecto, de 1200×630, y una por plantilla si aplica (DIS-03) | Diseñador UX/UI | Carpeta de assets |
| 04 | Sistema | Documentar paleta, tipografías, espaciados, grilla y componentes con todos sus estados: hover, foco, deshabilitado y error (DIS-04) | Diseñador UX/UI | Link a Figma |
| 05 | Sistema | Verificar el contraste AA de la paleta (DIS-20) | Diseñador UX/UI | Captura del verificador |
| 06 | Sistema | Confirmar que cada tipografía tiene licencia web válida (DIS-05) | Diseñador UX/UI | Licencia o enlace |
| 07 | Plantillas | Diseñar home, página interior, listado, detalle y contacto en mobile y desktop, y en tablet cuando cambia el layout (DIS-06) | Diseñador UX/UI | Link a Figma |
| 08 | Plantillas | Diseñar la 404 y la página de gracias de cada formulario (DIS-07, DIS-08) | Diseñador UX/UI | Link a Figma |
| 09 | Plantillas | Diseñar los estados de formulario: error de validación, envío en curso, éxito y falla de envío (DIS-09) | Diseñador UX/UI | Link a Figma |
| 10 | Plantillas | Diseñar los resultados de búsqueda, con y sin resultados (DIS-12) | Diseñador UX/UI | Link a Figma |
| 11 | Plantillas | Diseñar las páginas legales y el banner de cookies (DIS-10, DIS-11) | Diseñador UX/UI | Link a Figma |
| 12 | Según el proyecto | Diseñar el blog: listado, detalle, categoría y autor (DIS-13) | Diseñador UX/UI | Link a Figma |
| 13 | Según el proyecto | Diseñar la tienda: producto, colección, carrito, producto agotado, cuenta de cliente, checkout y correos transaccionales (DIS-14, DIS-15) | Diseñador UX/UI | Link a Figma |
| 14 | Según el proyecto | Diseñar la página de mantenimiento o, en Shopify, la de contraseña (DIS-16) | Diseñador UX/UI | Link a Figma |
| 15 | Imágenes | Registrar el origen y la licencia de cada imagen y video de stock (DIS-18) | Diseñador UX/UI | Planilla de licencias |
| 16 | Handoff | Ordenar Figma por páginas, nombrar los componentes y anotar los comportamientos: animaciones e interacciones (DIS-21) | Diseñador UX/UI | Link a Figma |
| 17 | Handoff | Exportar íconos y assets en SVG, WebP o AVIF (DIS-19) | Diseñador UX/UI | Carpeta de assets |
| 18 | Aprobación | Obtener la aprobación escrita del cliente del diseño (DIS-22) | Cliente | Correo o acta |
| 19 | Handoff | Revisar el handoff con desarrollo contra esta lista antes de empezar a construir y anotar lo que falta | Líder Técnico | Comentario en la solicitud |
| 20 | QA visual | Comparar staging contra Figma y registrar las diferencias (QA-04) | Diseñador UX/UI | Listado de observaciones |

## `PRT-MIG-SEO`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Inicio | Conseguir acceso a Search Console y Analytics del sitio actual (GOB-07) | Cliente | Registrado en el gestor de contraseñas |
| 02 | Inicio | Escanear el sitio anterior en busca de malware antes de migrar nada (SEG-14) | Desarrollador | Informe del escaneo |
| 03 | Inventario | Rastrear el sitio anterior completo | SEO | Exportación del rastreo |
| 04 | Inventario | Sumar las URLs con tráfico (Analytics) y con impresiones (Search Console) | SEO | Planilla de inventario |
| 05 | Inventario | Sumar las URLs con enlaces externos | SEO | Planilla de inventario |
| 06 | Inventario | Incluir en el inventario los PDF y otros descargables (SEO-01) | SEO | Planilla de inventario |
| 07 | Línea base | Registrar la línea base: tráfico orgánico, palabras clave principales y páginas más visitadas (SEO-03) | SEO | Informe de línea base |
| 08 | Contenido | Decidir qué páginas se conservan, cuáles se fusionan y cuáles se eliminan | SEO | Planilla de inventario |
| 09 | Redirecciones | Armar el mapa de redirecciones 301 uno a uno hacia la URL nueva más cercana, sin mandar todo a la home (SEO-02) | SEO | Planilla de redirecciones |
| 10 | Redirecciones | Revisar que el mapa no tenga cadenas ni bucles de redirección | SEO | Planilla de redirecciones |
| 11 | Redirecciones | Cargar las redirecciones en el servidor, en un plugin o en las redirecciones de URL de Shopify | Desarrollador | Registro de carga |
| 12 | Lanzamiento | Probar las redirecciones con una muestra de URLs antiguas (GOL-07) | SEO | Informe de prueba |
| 13 | Lanzamiento | Enviar el sitemap nuevo en Search Console (GOL-11) | SEO | Captura |
| 14 | Seguimiento | Revisar los 404 y los errores de rastreo durante la primera semana y agregar las redirecciones que falten (POS-02) | SEO | Captura de Search Console |
| 15 | Seguimiento | Comparar contra la línea base a los 30 días: tráfico, posiciones y conversiones (POS-04) | SEO | Informe a los 30 días |
| 16 | Seguimiento | Enviarle al cliente el informe a los 30 días | Coordinador de cuenta | Correo |

## `PRT-SEG`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Cuentas | Una cuenta nominativa por persona, sin cuentas compartidas (SEG-03) | Desarrollador | Listado de usuarios |
| 02 | Cuentas | 2FA en todas las cuentas con permisos de administración (SEG-04) | Desarrollador | Captura |
| 03 | Cuentas | Eliminar las cuentas temporales, de prueba y de desarrollo (SEG-05) | Desarrollador | Listado de usuarios |
| 04 | Migraciones | Escanear el sitio anterior en busca de malware antes de migrar (SEG-14) | Desarrollador | Informe del escaneo |
| 05 | Migraciones | Revisar que no se hereden plugins ni temas pirateados del sitio anterior (SEG-15) | Desarrollador | Listado de plugins |
| 06 | Servidor | HTTPS en todo el sitio, con renovación automática del certificado (SEG-01) | Desarrollador | Captura |
| 07 | Servidor | Configurar y verificar las cabeceras de seguridad básicas (SEG-02) | Desarrollador | Captura del verificador de cabeceras |
| 08 | Servidor | Restringir la subida de archivos por tipo y tamaño, si existe (SEG-12) | Desarrollador | Registro de prueba |
| 09 | WordPress | Instalar Monitor WP RCD y confirmar que reporta (SEG-06) | Desarrollador | Ficha en `/monitor` |
| 10 | WordPress | Resolver los hallazgos críticos y altos del Monitor WP (SEG-06) | Desarrollador | Ficha en `/monitor` |
| 11 | WordPress | Sin usuario `admin`, editor de archivos desactivado, XML-RPC bloqueado si no se usa y `WP_DEBUG` apagado (SEG-07) | Desarrollador | Ficha en `/monitor` |
| 12 | WordPress | Configurar y probar un límite de intentos de login; Monitor WP no lo revisa (SEG-07) | Desarrollador | Captura de la configuración |
| 13 | WordPress | PHP y base de datos en versiones con soporte de seguridad (SEG-08) | Desarrollador | Ficha en `/monitor` |
| 14 | WordPress | Activar un firewall de aplicación (WAF) o la protección del CDN (SEG-09) | Desarrollador | Captura |
| 15 | Shopify | Revisar los permisos de cada cuenta de staff y de cada app, al mínimo necesario (SEG-13) | Desarrollador | Captura |
| 16 | A medida | Revisar que los secretos y las claves estén fuera del repositorio (SEG-10) | Desarrollador | Revisión del repositorio |
| 17 | A medida | Correr `npm audit` o equivalente y resolver las vulnerabilidades altas y críticas (SEG-11) | Desarrollador | Informe |

## `PRT-QA`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Preparación | Confirmar que staging está completo: diseño implementado y contenido final cargado | Líder Técnico | Comentario en RGC |
| 02 | Preparación | Armar la matriz de pruebas: Chrome, Safari, Firefox y Edge; iPhone, Android, tablet y una pantalla de 375 px o menos | Líder Técnico | Matriz de pruebas |
| 03 | Preparación | Repartir las pruebas y derivarlas en RGC, cuidando que quien construyó una parte no sea quien la prueba | Líder Técnico | Tareas derivadas en RGC |
| 04 | QA por entregable | Revisar el handoff de diseño contra la lista de `PRT-DIS` antes de construir | Líder Técnico | Comentario en la solicitud |
| 05 | QA por entregable | Revisar el contenido al cargarlo | Contenido | Comentario en la solicitud |
| 06 | QA por entregable | Revisar que las solicitudes del proyecto cumplan «listo para cerrar» | Líder Técnico | Solicitudes en RGC |
| 07 | Funcional | Probar cada formulario: validaciones, envío, notificación y página de gracias | Líder Técnico | Informe de QA |
| 08 | Funcional | Probar integraciones, buscador, descargas y la navegación completa: menús, enlaces internos y footer | Líder Técnico | Informe de QA |
| 09 | Funcional | Probar el flujo de compra completo, si hay tienda | Líder Técnico | Informe de QA |
| 10 | Matriz | Revisar en navegadores: Chrome, Safari, Firefox y Edge (QA-02) | Líder Técnico | Informe de QA |
| 11 | Matriz | Revisar en dispositivos reales, incluida una pantalla de 375 px o menos (QA-03) | Líder Técnico | Informe de QA |
| 12 | Visual | Comparar contra Figma, hecho por el diseñador responsable (QA-04) | Diseñador UX/UI | Listado de observaciones |
| 13 | Técnica | Rastrear el sitio: enlaces rotos, recursos que fallan, contenido mixto y URLs de staging (DEV-07) | Líder Técnico | Informe del crawler |
| 14 | SEO y analítica | Revisar el SEO de staging, bloque 6 completo (QA-05) | SEO | Informe |
| 15 | SEO y analítica | Revisar que la analítica registre los eventos del plan de medición (bloque 7) | Analítica | Captura |
| 16 | Registro | Registrar cada falla en RGC con captura, pasos para reproducirla, navegador, dispositivo y severidad | Líder Técnico | Listado en RGC |
| 17 | Registro | Cerrar cada falla solo cuando quien la reportó verifica la corrección (QA-09) | Líder Técnico | Estado de la solicitud en RGC |
| 18 | Salida | Confirmar cero bloqueantes y cero críticos abiertos, y los menores con fecha comprometida (QA-06) | Líder Técnico | Listado en RGC |
| 19 | Salida | Emitir el informe de QA con la matriz completa (QA-01) | Líder Técnico | Informe de QA |
| 20 | Después del lanzamiento | Correr la prueba de humo en producción (GOL-09) | Líder Técnico | Registro de prueba |

## `PRT-UAT`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Preparación | Acordar con el cliente qué se aprueba en cada momento: diseño, contenido, staging y publicación | Coordinador de cuenta | Correo |
| 02 | Diseño | Obtener la aprobación escrita del diseño (DIS-22) | Cliente | Correo o acta |
| 03 | Contenido | Obtener la aprobación escrita del contenido (CON-08) | Cliente | Correo o acta |
| 04 | Staging | Confirmar que la QA interna cerró antes de invitar al cliente (QA-06) | Líder Técnico | Informe de QA |
| 05 | Staging | Enviarle al cliente el acceso a staging, qué revisar y el plazo para responder | Coordinador de cuenta | Correo |
| 06 | Staging | Hacer la sesión de UAT con el cliente (QA-07) | Coordinador de cuenta | Observaciones del cliente |
| 07 | Staging | Clasificar en la sesión cada observación como corrección o cambio de alcance (QA-10) | Coordinador de cuenta | Minuta |
| 08 | Staging | Enviar la minuta del UAT dentro de 24 horas hábiles | Coordinador de cuenta | Minuta enviada |
| 09 | Staging | Registrar las correcciones en RGC y derivar los cambios de alcance a `PRT-REQ` | Coordinador de cuenta | Solicitudes en RGC |
| 10 | Staging | Avisarle al cliente cuando las correcciones estén listas para revisar | Coordinador de cuenta | Correo |
| 11 | Staging | Si vence el plazo sin respuesta, escalar según `PRT-COM` | Coordinador de cuenta | Correo |
| 12 | Publicación | Obtener la aprobación escrita para publicar (QA-08) | Cliente | Acta o correo |
| 13 | Registro | Adjuntar las actas y los correos de aprobación en RGC | Coordinador de cuenta | Adjuntos en RGC |

## `PRT-GOL`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Antes | Acordar la ventana de lanzamiento, nunca un viernes ni una víspera de feriado (GOB-04) | Coordinador de cuenta | Correo o acta |
| 02 | Antes | Definir quiénes participan, quién decide y quién monitorea las dos primeras horas | Coordinador de cuenta | Correo al equipo |
| 03 | Antes | Escribir el plan de reversa: qué lo gatilla, quién decide, los pasos para volver y el tiempo máximo para decidir (GOL-03) | Desarrollador | Documento |
| 04 | Antes | Bajar el TTL de los registros que van a cambiar, 24 a 48 horas antes (INF-04) | Desarrollador | Captura |
| 05 | Antes | Congelar contenido y despliegues desde 24 horas antes (GOL-13) | Desarrollador | Registro |
| 06 | Antes | Avisar al equipo de medios si hay campañas activas (GOL-15) | Coordinador de cuenta | Correo |
| 07 | Antes | Imprimir la hoja del día: el filtro «Día 0» del checklist, en orden de ejecución | Coordinador de cuenta | Hoja del día |
| 08 | Antes | Respaldar el sitio anterior y staging fuera del servidor (GOL-01, GOL-02) | Desarrollador | Ubicación de los respaldos |
| 09 | Durante | Avisar al cliente y al equipo que empieza el lanzamiento, con la hora de inicio | Coordinador de cuenta | Correo |
| 10 | WordPress o a medida | Migrar archivos y base de datos, con un reemplazo de URLs que respete los datos serializados (GOL-04) | Desarrollador | Registro |
| 11 | WordPress o a medida | Apuntar el DNS y emitir el certificado SSL (GOL-05) | Desarrollador | Captura |
| 12 | Shopify | Definir el dominio principal, quitar la contraseña de la tienda y revisar que el plan esté activo (GOL-05, GOL-06) | Desarrollador | Captura |
| 13 | Durante | Habilitar la indexación (GOL-06) | Desarrollador | Captura |
| 14 | Durante | Cargar las redirecciones, y activar y purgar la caché (GOL-07, GOL-08) | Desarrollador | Registro |
| 15 | Prueba de humo | Correr la prueba de humo en producción (GOL-09) | Líder Técnico | Registro de prueba |
| 16 | Prueba de humo | Verificar la propagación de DNS desde varias redes (GOL-14) | Desarrollador | Captura |
| 17 | Prueba de humo | Confirmar que la analítica recibe datos de producción (GOL-10) | Analítica | Captura |
| 18 | Después | Monitorear las dos primeras horas: errores, formularios y conversiones | Desarrollador | Registro |
| 19 | Después | Avisar al cliente y al equipo que el sitio está en línea, con la hora de término (GOL-12) | Coordinador de cuenta | Correo |
| 20 | Reversa | Si se gatilla la reversa: decidir, ejecutar los pasos y avisar al cliente y al equipo | Desarrollador | Registro |

## `PRT-DNS`

| Código | Sección | Ítem | Rol | Evidencia |
| --- | --- | --- | --- | --- |
| 01 | Antes | Confirmar que el dominio está a nombre del cliente, con renovación automática y la fecha de vencimiento registrada (INF-05) | Coordinador de cuenta | Ficha técnica |
| 02 | Antes | Conseguir acceso al registrador y al DNS (GOB-05) | Cliente | Registrado en el gestor de contraseñas |
| 03 | Antes | Exportar la zona DNS actual antes de tocar nada (INF-02) | Desarrollador | Exportación de la zona |
| 04 | Antes | Listar los registros que van a cambiar y marcar los que no se tocan: MX, SPF, DKIM, DMARC y verificaciones de terceros | Desarrollador | Listado de registros |
| 05 | Antes | Probar el correo antes del cambio: envío, recepción y registros MX, SPF, DKIM y DMARC (INF-03) | Desarrollador | Prueba de correo previa |
| 06 | Antes | Si el correo ya tenía problemas, avisarle al cliente por escrito antes del cambio | Coordinador de cuenta | Correo |
| 07 | Antes | Definir la versión canónica: con o sin www | Desarrollador | Ficha técnica |
| 08 | Antes | Bajar el TTL de los registros que van a cambiar, 24 a 48 horas antes (INF-04) | Desarrollador | Captura |
| 09 | Durante | Cambiar solo los registros listados | Desarrollador | Captura |
| 10 | Durante | Emitir el certificado SSL de ambas versiones y redirigir a la canónica | Desarrollador | Captura |
| 11 | Después | Exportar la zona después del cambio y compararla con la anterior | Desarrollador | Exportación de la zona |
| 12 | Después | Probar el correo después del cambio (INF-03) | Desarrollador | Prueba de correo posterior |
| 13 | Después | Verificar la propagación desde varias redes (GOL-14) | Desarrollador | Captura |
| 14 | Después | Volver a subir el TTL una vez estable | Desarrollador | Captura |
| 15 | Después | Mantener el hosting anterior al menos 30 días, confirmado por escrito con el cliente (INF-11) | Coordinador de cuenta | Confirmación escrita del cliente |
