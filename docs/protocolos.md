# Protocolos de Experiencia Digital

Borrador v0.2 · 2026-12-09 · Propuesta del mapa completo de protocolos para
revisar con el equipo. Incorpora la revisión de la v0.1: tres protocolos
nuevos (`PRT-COM`, `PRT-REQ` y `PRT-SOP`), temas agregados a protocolos que ya
existían, la fecha corregida de la Ley 21.719 y un nuevo orden para
escribirlos.

> **Alcance.** Este documento es la carga inicial de los protocolos en RGC.
> Allí, cada protocolo tiene su procedimiento y una lista de ítems, y se
> corre en un proyecto como una planilla: estado, responsable y notas por
> ítem, o «No aplica». El checklist de lanzamiento es un protocolo más
> (`PRT-LAN`). Los protocolos los crea y edita Admin o quien tenga el permiso
> `protocols.manage`. Cómo funciona dentro de RGC está en
> [`funcional-checklist-y-protocolos.md`](./funcional-checklist-y-protocolos.md).
> Los ítems de los protocolos P0 (primer borrador) están en
> [`protocolos-items-p0.md`](./protocolos-items-p0.md).

## Protocolo y checklist: en qué se diferencian

| | Protocolo | Checklist |
| --- | --- | --- |
| Qué es | El procedimiento estándar: cómo se hace, quién lo hace, con qué herramientas y qué evidencia deja | El registro, proyecto por proyecto, de que se cumplió |
| Cuántos hay | Uno por tema, compartido por todos los proyectos | Uno por proyecto |
| Cuándo cambia | Poco, y siempre con una versión nueva | Todos los días, mientras avanza el proyecto |
| Dónde vive | Vista de protocolos | [`checklist-lanzamiento.md`](./checklist-lanzamiento.md) → vista de lanzamiento |

Cada bloque del checklist indica qué protocolo lo respalda. Así, quien marca un
ítem sabe exactamente cómo debió hacerse, y quien audita puede comparar lo
hecho contra el estándar vigente en ese momento.

## Plantilla común

Conviene que **todos** los protocolos usen la misma estructura, incluido el de
seguridad que ya se está construyendo, para que la vista de protocolos los
muestre de forma uniforme.

1. **Código y versión.** Por ejemplo, `PRT-GOL v1.0`.
2. **Dueño.** La persona que lo mantiene al día.
3. **Objetivo.** Qué problema evita, en una o dos frases.
4. **Cuándo se aplica.** El evento que lo dispara.
5. **Alcance.** WordPress, Shopify, a medida o todos.
6. **Roles.** Quién ejecuta, quién revisa y quién aprueba.
7. **Requisitos previos.** Qué tiene que estar listo antes de empezar.
8. **Pasos.** Numerados, verificables y sin ambigüedad.
9. **Evidencia.** Qué queda registrado y dónde.
10. **Ítems del checklist que cubre.** Por ejemplo, `GOL-01` a `GOL-12`.
11. **Errores frecuentes.** Lo que ya nos pasó, para que no se repita.
12. **Historial de cambios.** Fecha, versión, qué cambió y por qué.

## Mapa de protocolos

**Prioridad.** **P0**: necesario antes del próximo lanzamiento. **P1**: en los
próximos tres meses. **P2**: cuando lo anterior esté funcionando.

| Código | Protocolo | Estado | Prioridad | Dueño sugerido | Bloques del checklist |
| --- | --- | --- | --- | --- | --- |
| **Transversal** | | | | | |
| `PRT-COM` | Comunicación, registro y trazabilidad | Por crear | P0 | Coordinación | GOB-14, QA-10, GOL-12, y toda evidencia «correo o acta» |
| `PRT-REQ` | Requerimientos y control de cambios de alcance | Por crear | P0 | Coordinación | GOB-01, QA-10 |
| **Inicio** | | | | | |
| `PRT-INI` | Inicio de proyecto y levantamiento de accesos | Por crear | P1 | Coordinación | GOB |
| `PRT-CRE` | Gestión de credenciales y accesos | Por crear | P0 | Coordinación + Desarrollo | GOB-09, SEG-03 a SEG-05 |
| `PRT-LIC` | Licencias y suscripciones | Por crear | P2 | Coordinación | GOB-12, LEG-06 |
| **Construcción** | | | | | |
| `PRT-DIS` | Entregables de diseño y handoff | Por crear | P0 | Diseño | DIS |
| `PRT-CON` | Recepción y carga de contenido | Por crear | P1 | Contenido | CON |
| `PRT-AMB` | Ambientes, repositorio y despliegue | Por crear | P1 | Desarrollo | GOB-10, GOB-11 |
| `PRT-WP` | Estándar de construcción en WordPress | Por crear | P1 | Desarrollo | DEV, ECO (WooCommerce) |
| `PRT-SHOP` | Estándar de construcción y configuración en Shopify | Por crear | P1 | Desarrollo | DEV-16, ECO |
| `PRT-SEO` | SEO para sitios nuevos | Por crear | P1 | SEO | SEO |
| `PRT-MIG-SEO` | SEO en migraciones y rediseños | Por crear | P0 | SEO | SEO-01 a SEO-03, GOL-07, POS-02, POS-04 |
| `PRT-ANA` | Plan de medición y etiquetado | Por crear | P1 | Analítica | ANA |
| `PRT-RYA` | Rendimiento y accesibilidad | Por crear | P2 | Desarrollo | RYA |
| `PRT-LEG` | Legal, privacidad y cookies | Por crear | P1 | Coordinación | LEG, DIS-10, DIS-11 |
| **Calidad y seguridad** | | | | | |
| `PRT-SEG` | Blindaje de seguridad | **En construcción** | P0 | Desarrollo | SEG |
| `PRT-QA` | QA previo a producción | Por crear | P0 | Líder Técnico | QA 12A, DEV-07 |
| `PRT-UAT` | Aprobaciones del cliente | Por crear | P0 | Coordinación | DIS-22, CON-08, QA 12B |
| **Salida a producción** | | | | | |
| `PRT-GOL` | Paso a producción y plan de reversa | Por crear | P0 | Desarrollo | GOL |
| `PRT-DNS` | Dominios, DNS y correo | Por crear | P0 | Desarrollo | INF-02 a INF-05, GOL-05 |
| `PRT-BAK` | Respaldos y restauración | Por crear | P1 | Desarrollo | INF-06, INF-07, GOL-01, GOL-02 |
| **Después del lanzamiento** | | | | | |
| `PRT-POS` | Acompañamiento post-lanzamiento | Por crear | P1 | Coordinación | POS |
| `PRT-TRA` | Traspaso, capacitación y garantía | Por crear | P1 | Coordinación | TRA |
| `PRT-SOP` | Soporte post-lanzamiento y niveles de servicio | Por crear | P1 | Coordinación | TRA-05, TRA-06 |
| `PRT-MAN` | Mantención periódica | Por crear | P1 | Desarrollo | — (recurrente) |
| `PRT-CAM` | Cambios en producción | Por crear | P1 | Desarrollo | — (recurrente) |
| `PRT-INC` | Respuesta a incidentes | Por crear | P1 | Desarrollo + Coordinación | — (por evento) |
| `PRT-CIE` | Cierre de proyecto y retrospectiva | Por crear | P2 | Coordinación | POS-06, POS-07 |
| `PRT-OFF` | Término de servicio con un cliente | Por crear | P2 | Coordinación | — (por evento) |

En total son 29 protocolos: 10 en P0 (uno de ellos, el de seguridad, ya en
construcción), 15 en P1 y 4 en P2. No todo tema merece un protocolo propio:
los que caben en media página van como sección de uno existente, porque un
protocolo que nadie encuentra vale menos que un párrafo en uno que sí se lee.

---

## Detalle por protocolo

### Transversal

#### `PRT-COM` — Comunicación, registro y trazabilidad

- **Objetivo:** que toda solicitud, decisión y compromiso quede por escrito y
  se pueda rastrear, para que nadie tenga que reconstruir después quién pidió
  qué, cuándo y con qué alcance. Es el protocolo que vuelve confiable la
  evidencia de los demás: un ítem cuya evidencia es «correo o acta» depende de
  que ese correo exista y se pueda encontrar.
- **Cuándo:** siempre, desde la reunión de inicio hasta el término del
  servicio.
- **Debe cubrir:**
  - **Jerarquía de canales**, definida al inicio y comunicada al cliente por
    escrito (`GOB-14`): RGC es la única fuente de solicitudes; el correo es
    donde se cierran acuerdos y aprobaciones; WhatsApp y el teléfono sirven
    para coordinar y avisar urgencias, nunca como fuente de verdad; las
    reuniones sirven para decidir, y toda decisión sale en una minuta.
  - **Regla de entrada:** nada entra a desarrollo sin una solicitud en RGC.
    Si el pedido llegó por otro canal, quien lo recibe crea la solicitud y le
    responde al cliente con el número. No se le pide que cambie de canal: se
    le registra el pedido y se le confirma dónde quedó. Esa diferencia es la
    que hace que la regla sobreviva al contacto con el cliente real.
  - **Minuta de toda reunión,** incluidas las de improviso. La emite quien
    convocó, dentro de 24 horas hábiles, con formato fijo: asistentes,
    contexto, decisiones, compromisos (qué, quién y cuándo), pendientes y lo
    que **no** se acordó. Grabar o transcribir es opcional mientras no haya una
    herramienta oficial, y siempre con aviso previo a los participantes,
    anotado en la minuta.
  - **Correo de confirmación** después de toda conversación informal: «Como
    conversamos por WhatsApp el [fecha], entendemos que [alcance concreto]»,
    el impacto en plazo y en horas si lo hay, y un plazo para recibir
    observaciones.
  - **Discrepancias:** si el cliente refuta, se responde con la evidencia y
    se cierra por escrito antes de seguir. Una discrepancia abierta reaparece
    el día del lanzamiento.
  - **Cambios de alcance:** nunca se absorben en la conversación; se derivan a
    `PRT-REQ`. El correo de confirmación prueba qué se dijo, pero no
    reemplaza la aprobación de una cubicación adicional.
  - **Escalamiento:** qué se hace y quién decide cuando el cliente no
    responde, la fecha está en riesgo o hay un desacuerdo abierto. Hoy solo
    `PRT-GOL` define quién decide, y solo para revertir un lanzamiento.
  - **Retención:** minutas, transcripciones y correos quedan en RGC, adjuntos
    a la solicitud que corresponde, no en el buzón de una persona. Lo que no
    tiene solicitud va a la carpeta del proyecto (RGC todavía no tiene
    adjuntos a nivel de proyecto).
  - **Número de la empresa:** WhatsApp con el cliente desde un número de la
    agencia, no desde el celular personal de quien desarrolla. Si esa persona
    deja el equipo, el historial del cliente se va con ella.
- **Errores frecuentes:** el pedido por WhatsApp que nadie registra y que
  vuelve como reclamo tres semanas después; dos personas del cliente pidiendo
  cosas contradictorias, aunque `GOB-03` exige una contraparte única; «ya lo
  habíamos conversado», sin un lugar donde buscarlo.
- **Evidencia:** correo de canales al cliente, minutas enviadas y
  solicitudes en RGC.

#### `PRT-REQ` — Requerimientos y control de cambios de alcance

- **Objetivo:** que el alcance se escriba y se apruebe antes de construir, y
  que cada cambio se reconozca como cambio. Es donde una agencia pierde más
  horas.
- **Cuándo:** al levantar el proyecto, y cada vez que llega un pedido que
  podría no estar en la cubicación.
- **Debe cubrir:** plantilla de levantamiento por tipo de proyecto; quién
  escribe el requerimiento y quién lo aprueba; criterio de «listo para
  empezar» antes de que una solicitud entre a desarrollo; cómo se detecta un
  cambio de alcance (la pregunta operativa es una: ¿esto estaba en la
  cubicación confirmada?); qué se hace con los cambios chicos, que son el
  problema real, porque uno no se nota y veinte se comen la cubicación; quién
  autoriza absorber un cambio sin cubicación adicional; cómo se registra el
  impacto en la fecha de lanzamiento.
- **Evidencia:** requerimiento aprobado por escrito y etapas adicionales en
  RGC (las etapas que se agregan después de confirmar la cubicación ya quedan
  marcadas como adicionales).

### Inicio

#### `PRT-INI` — Inicio de proyecto y levantamiento de accesos

- **Objetivo:** que ningún proyecto se trabe semanas después por un acceso que
  nadie pidió a tiempo (el clásico: el DNS lo maneja un proveedor que el
  cliente no ubica).
- **Cuándo:** al confirmar la cubicación.
- **Debe cubrir:** reunión de inicio con agenda fija; formulario de accesos
  para el cliente (registrador, DNS, hosting, Shopify, Google, píxeles);
  definición del líder del proyecto, de los responsables y de la contraparte;
  terceros del proyecto con nombre, rol y contacto (proveedor de DNS, TI del
  cliente, agencia de medios); fecha tentativa de lanzamiento; cómo se estima
  la cubicación, para que la comparación con las horas reales del cierre
  mejore la siguiente estimación; configuración del proyecto en RGC
  (plataforma, e-commerce, migración, idiomas).
- **Evidencia:** acta de inicio y ficha del proyecto completa en RGC.

#### `PRT-CRE` — Gestión de credenciales y accesos

- **Objetivo:** que las claves estén en un solo lugar, que cada persona use la
  suya y que nadie conserve accesos que ya no le corresponden.
- **Cuándo:** siempre. Se revisa al lanzar, cuando alguien deja el equipo y
  cuando un cliente termina el servicio.
- **Debe cubrir:** gestor de contraseñas oficial y estructura de bóvedas por
  cliente; prohibición de compartir claves por chat o correo; cuentas
  nominativas; 2FA obligatorio en cuentas de administración; qué accesos
  recibe una persona que entra al equipo; cómo se traspasa un proyecto en
  curso de una persona a otra; qué hacer cuando una persona sale del equipo
  (rotación de claves y baja de cuentas en todos los sitios); revisión
  periódica de usuarios administradores.
- **Evidencia:** bóveda del cliente al día y registro de bajas de accesos.

#### `PRT-LIC` — Licencias y suscripciones

- **Objetivo:** que ningún sitio se caiga o pierda funciones porque venció una
  licencia o una tarjeta, y que quede claro quién paga qué.
- **Debe cubrir:** inventario de plugins premium, apps de Shopify,
  tipografías, imágenes de stock, hosting y dominios; a nombre de quién va
  cada una (cliente o agencia) según el contrato; fechas de vencimiento y
  aviso previo; qué pasa con las licencias de la agencia si el cliente se va.
- **Evidencia:** planilla o ficha de licencias por cliente, con vencimientos.

### Construcción

#### `PRT-DIS` — Entregables de diseño y handoff

- **Objetivo:** que desarrollo reciba todo lo necesario de una sola vez y no
  tenga que inventar piezas como la 404, el favicon o los estados de error.
- **Cuándo:** antes de pasar el diseño a desarrollo, y de nuevo en la QA
  visual.
- **Debe cubrir:**
  - **Identidad:** logo en SVG con todas sus variantes; favicon en todos los
    tamaños; imagen Open Graph por defecto y por plantilla si aplica.
  - **Sistema:** paleta con contraste AA verificado, tipografías con
    licencia, espaciados, grilla y componentes con todos sus estados.
  - **Plantillas obligatorias:** home, página interior, listado, detalle,
    contacto, 404, gracias por cada formulario, resultados de búsqueda (con y
    sin resultados), páginas legales y banner de cookies.
  - **Según el tipo de proyecto:** blog (listado, detalle, categoría, autor);
    tienda (producto, colección, carrito, producto agotado, cuenta de cliente,
    checkout y correos transaccionales); página de mantenimiento o contraseña.
  - **Responsive:** mobile y desktop siempre; tablet cuando cambia el layout.
  - **Handoff:** Figma ordenado por páginas, componentes con nombre,
    anotaciones de comportamiento (animaciones, interacciones), assets
    exportados en SVG, WebP o AVIF.
  - **Imágenes:** origen y licencia de cada imagen de stock.
- **Evidencia:** link a Figma, carpeta de assets y aprobación escrita del
  cliente.

#### `PRT-CON` — Recepción y carga de contenido

- **Objetivo:** que el contenido no sea el cuello de botella del lanzamiento.
- **Debe cubrir:** plantilla de entrega para el cliente (qué, en qué formato,
  con qué plazo); qué pasa si el cliente no entrega a tiempo; reglas de
  optimización de imágenes y texto alternativo; revisión de textos;
  congelamiento de contenido en las migraciones; aprobación final del cliente.
- **Evidencia:** planilla de contenido por página con su estado.

#### `PRT-AMB` — Ambientes, repositorio y despliegue

- **Objetivo:** que nadie trabaje directo en producción y que todo cambio
  pueda rastrearse y revertirse.
- **Debe cubrir:** convención de ambientes (desarrollo, staging, producción) y
  de URLs; staging siempre con clave y `noindex`; qué va al repositorio y qué
  no (subidas, secretos); ramas; revisión de código antes de integrar a la
  rama principal (cuándo, quién revisa y contra qué: el estándar de `PRT-WP`
  o de `PRT-SHOP`); cómo se despliega a
  staging y a producción en WordPress, Shopify y sitios a medida;
  sincronización de la base de datos entre ambientes.
- **Evidencia:** URLs de los ambientes y link al repositorio en la ficha.

#### `PRT-WP` — Estándar de construcción en WordPress

- **Objetivo:** que todos los sitios WordPress se construyan igual, para que
  cualquier persona del equipo pueda mantener cualquiera.
- **Debe cubrir:** tema base o constructor aprobado; lista de plugins
  aprobados por necesidad (formularios, SEO, caché, SMTP, seguridad,
  respaldos); plugins prohibidos o desaconsejados; tema hijo; versión mínima
  de PHP; roles de usuario; instalación del Monitor WP RCD desde el día uno;
  configuración de WooCommerce cuando aplica.
- **Evidencia:** ficha del sitio en Monitor WP sin desviaciones del estándar.

#### `PRT-SHOP` — Estándar de construcción y configuración en Shopify

- **Objetivo:** lo mismo que `PRT-WP`, para Shopify, más todo lo propio de una
  tienda.
- **Debe cubrir:** tema base y conexión a GitHub; apps aprobadas por necesidad
  y regla de aprobación de su costo mensual por el cliente; cuentas de staff y
  permisos; pasarelas de pago locales; despachos y operadores logísticos;
  impuestos; Markets e idiomas; políticas de la tienda; correos
  transaccionales; pedido de prueba con pago real y reembolso, y uno por cada
  medio de pago habilitado; moneda y redondeo en CLP; boleta o
  factura electrónica.
- **Evidencia:** listado de apps con costos aprobados y número del pedido de
  prueba.

#### `PRT-SEO` — SEO para sitios nuevos

- **Objetivo:** que el sitio salga indexable y bien estructurado desde el
  primer día.
- **Debe cubrir:** arquitectura y URLs; títulos, descripciones y encabezados;
  canonical; sitemap y `robots.txt`; datos estructurados por tipo de sitio;
  Open Graph; `hreflang` en sitios multiidioma; Search Console y Bing; revisión
  completa de staging con un crawler antes de lanzar.
- **Evidencia:** informe del crawler sobre staging.

#### `PRT-MIG-SEO` — SEO en migraciones y rediseños

- **Objetivo:** no perder el tráfico orgánico que el cliente ya tiene. Es el
  error más caro y más difícil de revertir de un relanzamiento.
- **Cuándo:** en todo proyecto que reemplaza un sitio existente, desde el
  inicio, no la semana del lanzamiento.
- **Debe cubrir:** inventario de URLs (rastreo, Search Console, Analytics y
  enlaces externos), incluidos los PDF y otros descargables, que suelen ser
  las URLs con más enlaces del sitio antiguo; escaneo de malware del sitio
  anterior antes de migrar nada (`SEG-14`); línea base de tráfico y
  posiciones; mapa de redirecciones 301 uno a uno; contenido que se conserva o se fusiona;
  carga de las redirecciones (servidor, plugin o redirecciones de URL en
  Shopify); prueba con una muestra; seguimiento de errores 404 la primera
  semana; comparación con la línea base a los 30 días.
- **Evidencia:** planilla de redirecciones, informe de línea base e informe a
  los 30 días.

#### `PRT-ANA` — Plan de medición y etiquetado

- **Objetivo:** que el cliente pueda medir resultados desde el día del
  lanzamiento, sin datos perdidos ni duplicados.
- **Debe cubrir:** plantilla de plan de medición (objetivos, conversiones,
  eventos); propiedad de las cuentas, siempre del cliente, incluido el
  contenedor de Tag Manager (el error de propiedad más común y el más difícil
  de revertir); convención de nombres en GTM y GA4; errores de formulario
  medidos como evento; comercio electrónico; píxeles publicitarios;
  Consent Mode v2; exclusión de tráfico interno; cómo probar (Tag Assistant,
  DebugView); qué hacer en una migración para no cortar la serie de datos.
- **Evidencia:** plan de medición aprobado y capturas de las pruebas.

#### `PRT-RYA` — Rendimiento y accesibilidad

- **Objetivo:** fijar mínimos de velocidad y accesibilidad iguales para todos
  los proyectos y una forma única de medirlos.
- **Debe cubrir:** umbrales (Core Web Vitals, puntaje mínimo de Lighthouse);
  qué plantillas se miden y con qué herramienta; técnicas estándar (imágenes,
  fuentes, caché, scripts de terceros); nivel de accesibilidad objetivo
  (WCAG 2.2 AA) y pruebas mínimas (teclado, contraste, formularios, revisión
  automática).
- **Evidencia:** informes de PageSpeed y de accesibilidad adjuntos al
  proyecto.

#### `PRT-LEG` — Legal, privacidad y cookies

- **Objetivo:** que todo sitio cumpla la ley de datos personales y la Ley del
  Consumidor, dejando claro qué hace la agencia y qué valida el cliente.
- **Debe cubrir:** textos legales mínimos por tipo de sitio; quién los
  redacta y quién los aprueba (siempre el cliente o su asesor legal); banner
  de cookies y bloqueo previo al consentimiento; consentimiento en
  formularios; información obligatoria en tiendas; cambios que trae la
  Ley 21.719 (por ejemplo, la notificación de filtraciones de datos, que se
  conecta con `PRT-INC`); y el tratamiento de datos personales por parte de
  la propia agencia: copias de bases de datos reales en equipos locales,
  exportaciones, respaldos con datos de terceros y qué se borra al terminar.
- **Fechas:** la Ley 21.855 postergó la entrada en vigencia de la Ley 21.719
  del 1 de diciembre de 2026 al **15 de octubre de 2027**. Hasta entonces rige
  la Ley 19.628 en su versión original, sin la Agencia de Protección de Datos
  y sin el régimen de multas; los principios, derechos y obligaciones de la
  21.719 no cambiaron. Se construye a su estándar desde ahora, pero el
  protocolo tiene que decir qué es obligatorio hoy y qué lo será desde esa
  fecha.
- **Evidencia:** URLs publicadas y aprobación escrita del cliente.

### Calidad y seguridad

#### `PRT-SEG` — Blindaje de seguridad (en construcción)

Lo está armando el equipo. Desde el checklist, lo que se espera que cubra es:

- Cuentas nominativas, 2FA y mínimo privilegio (SEG-03 a SEG-05).
- Blindaje de WordPress: usuario `admin`, editor de archivos, XML-RPC,
  `WP_DEBUG`, límite de intentos de login, versiones de PHP y base de datos
  (SEG-07, SEG-08). El Monitor WP ya revisa todo esto salvo el límite de
  intentos de login, así que el protocolo puede apoyarse en su ficha como
  evidencia (detalle en el anexo técnico de
  [`funcional-checklist-y-protocolos.md`](./funcional-checklist-y-protocolos.md)).
- Migraciones: escaneo de malware del sitio anterior y sin plugins ni temas
  pirateados heredados (SEG-14, SEG-15).
- HTTPS, cabeceras de seguridad y WAF (SEG-01, SEG-02, SEG-09).
- Equivalente para Shopify: cuentas de staff y permisos de apps (SEG-13).
- Equivalente para sitios a medida: secretos y dependencias (SEG-10, SEG-11).

Se sugiere adoptar la plantilla común de este documento.

#### `PRT-QA` — QA previo a producción

- **Objetivo:** que el cliente nunca sea quien encuentre los errores.
- **Cuándo:** con staging completo (diseño implementado y contenido final
  cargado), antes del UAT del cliente. Se repite una prueba de humo después
  del lanzamiento.
- **Debe cubrir:**
  - **QA por entregable,** antes de la puerta final: el handoff de diseño se
    revisa contra una lista antes de construir, el código se revisa antes de
    integrarse (`PRT-AMB`) y el contenido, al cargarlo. Un problema de
    arquitectura descubierto en staging cuesta rehacer trabajo ya aprobado.
  - **Listo para empezar y listo para cerrar:** dos definiciones de media
    página, una para cuando una solicitud entra a desarrollo y otra para
    cuando sale.
  - **Matriz de pruebas:** navegadores (Chrome, Safari, Firefox, Edge) y
    dispositivos reales (iPhone, Android, tablet y una pantalla de 375 px o
    menos).
  - **Funcional:** cada formulario, integración, buscador, descarga y flujo
    de compra.
  - **Visual:** comparación contra Figma, hecha por el diseñador.
  - **Técnica:** enlaces rotos, contenido mixto, 404, URLs de staging.
  - **SEO y analítica:** revisión cruzada con los bloques 6 y 7 del checklist.
  - **Severidades:** bloqueante, crítico, mayor y menor, con un criterio
    escrito para cada una.
  - **Registro:** cada bug como solicitud en RGC, con captura, pasos para
    reproducirlo, navegador y dispositivo.
  - **Re-test:** un bug se cierra cuando quien lo reportó verifica la
    corrección y que no rompió otra cosa, no cuando el desarrollador dice
    «corregido» (`QA-09`).
  - **Quién la ejecuta:** el Líder Técnico del proyecto, que puede derivar
    partes a cualquier persona del equipo, sin importar su rol (por ejemplo,
    el recorrido de navegación a un diseñador). Quien recibe la tarea
    registra las fallas; el Líder Técnico revisa y da el ítem por cumplido.
    Conviene que quien construyó una parte no sea quien la prueba.
  - **Criterio de salida:** cero bloqueantes y cero críticos abiertos.
- **Evidencia:** informe de QA con la matriz completa y el listado de bugs
  en RGC.

#### `PRT-UAT` — Aprobaciones del cliente

- **Objetivo:** que cada etapa quede aprobada por escrito y que las
  observaciones tardías no se conviertan en retrabajo sin costo.
- **Debe cubrir:** qué se aprueba y en qué momento (diseño, contenido, staging
  y publicación); el UAT empieza solo cuando cerró la QA interna; formato del
  acta o correo; plazo para que el cliente responda; minuta de la sesión de
  UAT con cada observación clasificada en el momento como corrección o cambio
  de alcance (`QA-10`), porque las observaciones llegan mezcladas y, si nadie
  las clasifica, todas se ejecutan sin cubicación; los cambios de alcance
  siguen `PRT-REQ`.
- **Evidencia:** actas o correos adjuntos al proyecto.

### Salida a producción

#### `PRT-GOL` — Paso a producción y plan de reversa

- **Objetivo:** un lanzamiento predecible, con pasos conocidos, responsables
  presentes y una forma probada de volver atrás.
- **Cuándo:** el día del lanzamiento, con el checklist en verde salvo el
  bloque GOL.
- **Debe cubrir:**
  - **Antes:** ventana acordada (nunca viernes ni vísperas de feriado);
    quiénes participan y quién decide; TTL bajado; congelamiento de
    contenido y de despliegues desde 24 horas antes; equipo de medios avisado
    si hay campañas activas; respaldos del sitio anterior y de staging.
  - **Durante, en WordPress o a medida:** migración de archivos y base de
    datos; reemplazo de URLs respetando los datos serializados; DNS; SSL;
    indexación habilitada; redirecciones; caché.
  - **Durante, en Shopify:** dominio principal, redirecciones de URL, quitar
    la contraseña de la tienda y revisar que el plan esté activo.
  - **Prueba de humo:** lista corta y fija de lo que se prueba apenas el
    sitio queda en línea, incluida la propagación de DNS desde varias redes.
  - **Primeras horas:** una persona asignada a monitorear las dos primeras
    horas, con el equipo disponible.
  - **Hoja de una página:** lo que se usa ese día es el filtro «Día 0» del
    checklist, impreso, en orden de ejecución.
  - **Plan de reversa:** qué condiciones gatillan volver atrás, quién lo
    decide, pasos para volver (DNS y respaldo) y tiempo máximo antes de
    decidir.
  - **Comunicación:** aviso al cliente y al equipo al empezar, al terminar y
    si hay que revertir.
- **Evidencia:** bloque GOL del checklist completo, con hora de inicio y de
  término.

#### `PRT-DNS` — Dominios, DNS y correo

- **Objetivo:** cambiar dónde apunta el sitio sin romper el correo del
  cliente ni dejar el dominio sin servicio.
- **Debe cubrir:** exportar la zona antes de cambiarla; qué registros se tocan
  y cuáles jamás (MX, SPF, DKIM, DMARC, verificaciones de terceros); TTL;
  versión canónica (www o sin www); SSL; prueba de correo antes del cambio y
  después (sin la prueba previa, si el correo del cliente ya estaba mal, la
  culpa va a ser de la agencia); propiedad del dominio y renovación
  automática; hosting anterior mantenido 30 días.
- **Evidencia:** zona exportada antes y después, y prueba de correo antes y
  después.

#### `PRT-BAK` — Respaldos y restauración

- **Objetivo:** que un error, un hackeo o una mala actualización no signifique
  perder el sitio.
- **Debe cubrir:** frecuencia y retención por tipo de sitio; dónde se guardan
  (siempre fuera del servidor); respaldo manual antes de cada cambio
  importante; restauración de prueba periódica; respaldo en Shopify (tema y
  datos).
- **Evidencia:** registro de la última restauración probada.

### Después del lanzamiento

#### `PRT-POS` — Acompañamiento post-lanzamiento

- **Objetivo:** detectar en días, no en meses, lo que el lanzamiento rompió.
- **Debe cubrir:** revisiones a las 24 horas, a la semana y a los 30 días
  (errores, 404, Search Console, analítica, conversiones, rendimiento real);
  quién revisa cada cosa; informe de cierre para el cliente.
- **Evidencia:** bloque POS del checklist completo.

#### `PRT-TRA` — Traspaso, capacitación y garantía

- **Objetivo:** que el cliente pueda usar su sitio y que esté claro qué cubre
  la garantía y qué pasa a la bolsa de horas.
- **Debe cubrir:** capacitación estándar grabada; manual de uso; ficha
  técnica; entrega de accesos por un medio seguro (gestor o enlace que
  expira, nunca en el cuerpo de un correo, la misma regla de `GOB-09`);
  duración y alcance de la garantía; paso a mantención en RGC (bolsa de horas
  y tareas recurrentes).
- **Evidencia:** grabación, manual y cliente configurado en RGC.

#### `PRT-SOP` — Soporte post-lanzamiento y niveles de servicio

- **Objetivo:** que después del lanzamiento no vuelva el desorden de canales,
  y que el cliente sepa qué cuenta como urgencia y cuánto tarda la respuesta.
- **Cuándo:** desde el lanzamiento, durante la garantía y la mantención.
- **Debe cubrir:** canal único de soporte y qué pasa con lo que llega por
  fuera (la regla de entrada de `PRT-COM`); clasificación de urgencia con
  ejemplos concretos (sitio caído o checkout roto sí; un texto mal escrito,
  no); tiempos de respuesta y de resolución comprometidos por clasificación
  (RGC ya tiene reporte de SLA); horario de cobertura y qué pasa fuera de
  horario; qué entra en la garantía, qué en la bolsa de horas y qué se cubica
  aparte; cuándo una solicitud pasa a ser un incidente de `PRT-INC`.
- **Evidencia:** canal y tiempos informados por escrito al cliente, y
  solicitudes de soporte en RGC.

#### `PRT-MAN` — Mantención periódica

- **Objetivo:** que los sitios en producción no se degraden con el tiempo.
- **Debe cubrir:** frecuencia de actualizaciones (core, plugins, temas y
  apps) y cómo se prueban antes; revisión periódica del Monitor WP y de sus
  hallazgos; verificación de respaldos; renovaciones de dominios, SSL y
  licencias; revisión de usuarios administradores.
- **Evidencia:** tareas recurrentes en RGC con su registro.

#### `PRT-CAM` — Cambios en producción

- **Objetivo:** que los cambios después del lanzamiento no tumben el sitio.
- **Debe cubrir:** qué cambios requieren pasar por staging; ventanas
  permitidas; quién autoriza; respaldo previo; cambios urgentes (hotfix) y su
  registro posterior.
- **Evidencia:** solicitud en RGC asociada a cada cambio.

#### `PRT-INC` — Respuesta a incidentes

- **Objetivo:** saber qué hacer en los primeros minutos si un sitio se cae, es
  hackeado o filtra datos.
- **Debe cubrir:** tipos de incidente y su severidad; a quién se avisa y en
  qué orden (equipo, líder, cliente); primeros pasos por tipo (sitio caído,
  sitio infectado, pérdida de datos, filtración); restauración desde respaldo;
  obligaciones de notificación cuando hay datos personales comprometidos
  (exigibles desde el 15 de octubre de 2027 con la Ley 21.719; conviene
  aplicarlas desde ya); informe posterior con causa y acciones.
- **Evidencia:** informe del incidente en RGC.

#### `PRT-CIE` — Cierre de proyecto y retrospectiva

- **Objetivo:** cerrar formalmente y aprender de cada lanzamiento.
- **Debe cubrir:** acta de cierre; comparación de horas cubicadas contra
  horas reales (ya disponible en RGC); retrospectiva con el equipo; cambios
  propuestos a los protocolos; retención de la evidencia (cuánto tiempo se
  guardan minutas, transcripciones, respaldos y evidencia del checklist, y
  quién puede borrarlos).
- **Evidencia:** acta y notas de la retrospectiva.

#### `PRT-OFF` — Término de servicio con un cliente

- **Objetivo:** salir ordenadamente cuando termina la relación con un
  cliente.
- **Debe cubrir:** entrega de accesos, respaldos y documentación; traspaso de
  licencias que estén a nombre de la agencia; baja de todos los accesos de la
  agencia; baja del sitio en Monitor WP; cierre del cliente en RGC.
- **Evidencia:** acta de término y registro de bajas.

---

## Cómo se mantienen los protocolos

- Cada protocolo tiene un dueño y se revisa al menos una vez por semestre.
- Toda retrospectiva (`POS-06`) termina con una de dos respuestas: «ningún
  protocolo cambia» o «cambia el protocolo X», con la propuesta concreta.
- Un cambio genera una versión nueva. Los proyectos en curso siguen con la
  versión con la que partieron, salvo que el cambio sea de seguridad.
- Los crea, edita y publica Admin o quien tenga el permiso
  `protocols.manage`, asignable a cualquier rol desde `/admin/roles`.
- La vista de protocolos muestra la versión vigente y el historial. La vista
  de lanzamiento enlaza cada ítem con el protocolo que lo respalda.

## Orden sugerido para escribirlos

1. `PRT-COM`. No requiere construir nada (una plantilla de minuta y una de
   correo de confirmación) y rinde desde el primer día. Va junto con los
   ítems nuevos y la columna Momento del checklist v0.2.
2. Terminar `PRT-SEG` con la plantilla común. Sirve de ejemplo para el resto.
3. `PRT-GOL` y `PRT-DNS` juntos, porque son los que más riesgo concentran el
   día del lanzamiento.
4. `PRT-QA`, `PRT-UAT` y `PRT-REQ`, que definen cuándo un sitio está listo y
   qué es un cambio de alcance. `PRT-REQ` va aquí porque, sin él, `PRT-COM` no
   tiene a dónde derivar los cambios.
5. `PRT-DIS`, para cortar el retrabajo entre diseño y desarrollo.
6. `PRT-MIG-SEO`, antes del próximo rediseño de un sitio que ya tenga
   tráfico.
7. `PRT-CRE`.
8. Los P1, idealmente uno por semana, cuando lo anterior funcione de verdad:
   medido por la tasa de excepciones del checklist, no por el calendario.

## Preguntas abiertas

- **Uso de IA.** ¿Qué se puede pegar en una herramienta de IA externa? Por
  ejemplo, el `wp-config.php` de un cliente o un export de su base de datos
  con datos de sus clientes. Si la respuesta es «depende» o «nunca lo hemos
  hablado», hace falta una regla, y los contratos de clientes grandes ya lo
  están preguntando. Puede ser media página dentro de `PRT-CRE`: herramientas
  aprobadas, qué nunca sale del entorno del cliente, y que lo que genera la
  herramienta se revisa antes de llegar a producción.