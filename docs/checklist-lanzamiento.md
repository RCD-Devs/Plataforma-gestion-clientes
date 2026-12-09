# Checklist de lanzamiento de sitios — Experiencia Digital

Borrador v0.2 · 2026-12-09 · Propuesta para revisar con el equipo **antes** de
construir la vista. Incorpora la revisión de la v0.1.

## Para qué sirve

Es una lista única de todo lo que tiene que estar listo antes de publicar un
sitio, sea WordPress, Shopify o desarrollo a medida. Cada proyecto activa solo
los ítems que le aplican según su plataforma y su tipo. Cada ítem queda con
responsable, estado, evidencia y el momento en que tiene que estar cumplido,
para saber en cualquier momento qué falta, quién lo tiene y quién lo dio por
cumplido.

Complementa a [`protocolos.md`](./protocolos.md): el **protocolo** dice *cómo*
se hace algo; el **checklist** registra *que se hizo* en un proyecto concreto.
Cada bloque indica el protocolo que lo respalda.

## Cambios respecto de la v0.1

- Columna **Momento**: cada ítem dice hasta cuándo tiene que estar cumplido.
  Así el checklist es un plan y no una lista que se revisa la noche anterior.
- 17 ítems nuevos: los que atrapan errores que ya pasaron y que la v0.1 no
  cubría (16 bloqueantes y 1 importante). El resto de lo que propuso la
  revisión quedó como [candidatos](#ítems-candidatos-no-activos), para
  evaluarlo después del piloto.
- Ítems corregidos: `LEG-01` (la Ley 21.719 rige desde el 15 de octubre de
  2027), `DEV-04` (no probar con datos reales en los sistemas del cliente),
  `CON-01`, `CON-04`, `DEV-09`, `SEG-02`, `INF-03`, `ANA-03`, `QA-03`,
  `SEO-01`, `SEO-02` y `TRA-04`.
- El bloque 12 se divide en **12A QA interna** y **12B Aprobación del
  cliente**, para ver cuál de las dos frena el lanzamiento.
- Se definen el líder del proyecto (`GOB-13`), quién aprueba las excepciones
  de seguridad, la evidencia mínima de una captura y las reglas para mantener
  el checklist.
- El QA lo ejecuta el **Líder Técnico**, que puede derivar partes a cualquier
  persona del equipo. Cómo funciona dentro de RGC (permisos, responsables,
  derivación y vista) está en
  [`funcional-checklist-y-protocolos.md`](./funcional-checklist-y-protocolos.md).
- Lo comercial y la facturación quedan fuera: no se manejan en RGC. Están
  anotados en [posibles mejoras](#posibles-mejoras-fuera-de-rgc-por-ahora).

## Cómo leer las tablas

**Nivel**

| Código | Significa |
| --- | --- |
| **B** — Bloqueante | Sin esto no se lanza. En los ítems con Momento «Post», sin esto no se cierra el proyecto. |
| **I** — Importante | Solo se lanza sin esto con una excepción aprobada por el líder del proyecto (`GOB-13`), con motivo y fecha comprometida. Las excepciones de los ítems SEG las aprueba el dueño de `PRT-SEG`, no el líder: el riesgo de seguridad no lo debe absorber quien tiene la presión de la fecha. |
| **D** — Deseable | Suma calidad, pero no frena el lanzamiento. |

**Momento:** hasta cuándo tiene que estar cumplido el ítem. Puede cerrarse
antes; si pasa su momento sin cerrarse, es una alerta aunque el lanzamiento
esté lejos.

| Código | Significa |
| --- | --- |
| Inicio | Al confirmar la cubicación, en la primera semana del proyecto |
| −4 sem | Cuatro semanas antes del lanzamiento |
| −2 sem | Dos semanas antes: staging completo, empieza la QA interna |
| −1 sem | Una semana antes: QA interna cerrada |
| −3 días | Aprobación del cliente cerrada y preparativos del cambio |
| Día 0 | El día del lanzamiento |
| Post | Después del lanzamiento, en el plazo que indica el ítem |

**Aplica a** (si la celda está vacía, aplica a todos los proyectos)

| Código | Significa |
| --- | --- |
| `WP` | WordPress (incluye WooCommerce) |
| `SHOP` | Shopify |
| `MED` | Desarrollo a medida o headless (Next.js u otro) |
| `ECOM` | Tiene venta en línea (Shopify o WooCommerce) |
| `MIG` | Reemplaza un sitio que ya existe (rediseño o cambio de plataforma) |
| `MULTI` | Más de un idioma o país |

Si un ítem no corresponde a un proyecto puntual (por ejemplo, un sitio sin
buscador), se marca **No aplica** con el motivo escrito.

**Responsable:** el área que ejecuta (Coordinación, Diseño, Desarrollo,
Contenido, SEO, Analítica, Líder Técnico). En cada proyecto, cada área tiene
una persona, y esa persona puede derivar el trabajo de un ítem a cualquiera
del equipo, sin importar su rol; el ítem lo sigue marcando como cumplido el
responsable. *Cliente* significa que depende de que el cliente entregue o
apruebe algo. En esos casos, Coordinación hace el seguimiento.

**Evidencia:** lo que se adjunta o enlaza para dar el ítem por cumplido. Una
captura vale como evidencia solo si muestra la fecha, la URL o el ambiente y
quién la tomó, y si es de producción cuando el ítem habla de producción.

Lo que es una conducta permanente (registrar las solicitudes, emitir minutas,
mantener las claves en el gestor) no se marca una sola vez: vive en los
protocolos (`PRT-COM`, `PRT-CRE`) y se audita en la retrospectiva (`POS-06`).

---

## 1. GOB — Alcance, gobierno y accesos

Protocolos: `PRT-INI`, `PRT-CRE`, `PRT-LIC`, `PRT-COM`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| GOB-01 | Alcance y cubicación confirmados: plantillas, funcionalidades, integraciones e idiomas | Coordinación | | B | Inicio | Cubicación confirmada en RGC |
| GOB-02 | Responsable asignado por área: diseño, desarrollo, contenido, SEO, analítica y QA | Coordinación | | B | Inicio | Ficha del proyecto |
| GOB-03 | Contraparte del cliente con poder de aprobación identificada | Coordinación | | B | Inicio | Ficha del proyecto |
| GOB-04 | Fecha y ventana de lanzamiento acordadas (evitar viernes, vísperas de feriado y campañas activas) | Coordinación | | B | −4 sem | Correo o acta |
| GOB-05 | Acceso al registrador del dominio (NIC Chile u otro) y al DNS | Cliente | | B | Inicio | Registrado en el gestor de contraseñas |
| GOB-06 | Acceso al hosting, o cuenta de colaborador en la tienda Shopify | Cliente | | B | Inicio | Registrado en el gestor de contraseñas |
| GOB-07 | Acceso a Google Analytics, Tag Manager y Search Console del cliente (o cuentas creadas a nombre del cliente) | Cliente | | B | Inicio | Registrado en el gestor de contraseñas |
| GOB-08 | Acceso a cuentas publicitarias y píxeles (Meta, Google Ads, LinkedIn, TikTok) si el sitio recibirá tráfico pagado | Cliente | | I | Inicio | Registrado en el gestor de contraseñas |
| GOB-09 | Todas las credenciales del proyecto en el gestor de contraseñas del equipo, nunca en chat ni correo | Coordinación | | B | Inicio | Bóveda del proyecto |
| GOB-10 | Ambientes definidos: desarrollo, staging (con clave y sin indexar) y producción | Desarrollo | | B | Inicio | URLs en la ficha |
| GOB-11 | Código propio (tema, plugins a medida, tema de Shopify, app) versionado en el repositorio de la agencia | Desarrollo | | B | Inicio | Link al repositorio |
| GOB-12 | Licencias necesarias identificadas (plugins premium, apps, tipografías, imágenes), con quién las paga y a nombre de quién | Coordinación | | I | Inicio | Planilla de licencias |
| GOB-13 | Líder del proyecto designado: aprueba las excepciones de los ítems «I» (salvo las de seguridad) y decide el día del lanzamiento | Coordinación | | B | Inicio | Ficha del proyecto |
| GOB-14 | Canales oficiales definidos y comunicados al cliente por escrito: dónde se piden cosas, dónde se aprueban y qué pasa con lo que llega por WhatsApp | Coordinación | | B | Inicio | Correo al cliente |

## 2. DIS — Entregables de diseño

Protocolo: `PRT-DIS`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| DIS-01 | Logo del cliente en vector (SVG) con variantes: principal, horizontal, isotipo, positivo y negativo | Diseño | | B | −4 sem | Carpeta de assets |
| DIS-02 | Favicon completo: SVG, `favicon.ico` 32×32, PNG 192×192 y 512×512, `apple-touch-icon` 180×180 | Diseño | | B | −4 sem | Carpeta de assets |
| DIS-03 | Imagen por defecto para compartir en redes (Open Graph), 1200×630 | Diseño | | B | −4 sem | Carpeta de assets |
| DIS-04 | Guía de estilo: paleta, tipografías, espaciados, componentes y sus estados (hover, foco, deshabilitado, error) | Diseño | | B | −4 sem | Link a Figma |
| DIS-05 | Tipografías con licencia web válida (o de Google Fonts / Adobe Fonts) | Diseño | | B | −4 sem | Licencia o enlace |
| DIS-06 | Todas las plantillas diseñadas en mobile y desktop (tablet si cambia el layout) | Diseño | | B | −4 sem | Link a Figma |
| DIS-07 | Página 404 | Diseño | | B | −4 sem | Link a Figma |
| DIS-08 | Página de gracias o confirmación para cada formulario | Diseño | | B | −4 sem | Link a Figma |
| DIS-09 | Estados de formulario: error de validación, envío en curso, éxito y falla de envío | Diseño | | B | −4 sem | Link a Figma |
| DIS-10 | Páginas legales (privacidad, términos, cookies) con un diseño de texto largo legible | Diseño | | B | −4 sem | Link a Figma |
| DIS-11 | Banner o modal de consentimiento de cookies | Diseño | | B | −4 sem | Link a Figma |
| DIS-12 | Resultados de búsqueda, incluido el estado «sin resultados» | Diseño | | I | −4 sem | Link a Figma |
| DIS-13 | Blog: listado, detalle, categoría y autor | Diseño | `WP` | I | −4 sem | Link a Figma |
| DIS-14 | Tienda: producto, colección, carrito, producto agotado y cuenta de cliente (registro, login, pedidos) | Diseño | `ECOM` | B | −4 sem | Link a Figma |
| DIS-15 | Branding del checkout y de los correos de la tienda (pedido confirmado, despacho, carrito abandonado) | Diseño | `ECOM` | B | −2 sem | Capturas |
| DIS-16 | Página de mantenimiento o «próximamente» (en Shopify, la página con contraseña) | Diseño | | D | −4 sem | Link a Figma |
| DIS-17 | Plantilla de correo para notificaciones de formularios (al cliente y al usuario) | Diseño | | D | −4 sem | Link a Figma |
| DIS-18 | Imágenes y videos con derechos de uso (stock con licencia o material entregado por el cliente) | Diseño | | B | −2 sem | Licencias |
| DIS-19 | Íconos en SVG y assets exportados en formatos web (SVG, WebP, AVIF) | Diseño | | I | −4 sem | Carpeta de assets |
| DIS-20 | Contraste de color AA verificado en el diseño | Diseño | | I | −4 sem | Captura del verificador |
| DIS-21 | Handoff a desarrollo: Figma ordenado, componentes con nombre, especificaciones y assets listos | Diseño | | B | −4 sem | Link a Figma |
| DIS-22 | Diseño aprobado por el cliente por escrito | Cliente | | B | −4 sem | Correo o acta |

## 3. CON — Contenido

Protocolo: `PRT-CON`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| CON-01 | Contenido final en todas las páginas: sin lorem ipsum, textos de ejemplo («Hola mundo», «Página de ejemplo», «Entrada de ejemplo», «test», «asdf») ni imágenes de relleno (`imagen-1.jpg` y similares) | Contenido | | B | −2 sem | Búsqueda de esos términos sin resultados |
| CON-02 | Textos revisados: ortografía, redacción y tono | Contenido | | B | −2 sem | Registro de revisión |
| CON-03 | Datos de contacto, direcciones, teléfonos, horarios y redes sociales verificados con el cliente | Contenido | | B | −2 sem | Correo de confirmación |
| CON-04 | Imágenes optimizadas: dimensiones correctas, en formato web y bajo el umbral de peso (propuesto: 200 KB por imagen y 400 KB las de portada) | Contenido | | I | −2 sem | Informe de peso |
| CON-05 | Texto alternativo en las imágenes con información (vacío en las decorativas) | Contenido | | I | −2 sem | Revisión |
| CON-06 | Contenido del sitio anterior migrado (páginas, posts, descargables), o descarte acordado con el cliente | Contenido | `MIG` | B | −2 sem | Planilla de contenido |
| CON-07 | Traducciones completas y revisadas por un hablante del idioma | Contenido | `MULTI` | B | −2 sem | Registro de revisión |
| CON-08 | Contenido aprobado por el cliente | Cliente | | B | −2 sem | Correo o acta |
| CON-09 | Congelamiento de contenido acordado para los días del lanzamiento | Coordinación | `MIG` | I | −1 sem | Correo |
| CON-10 | Footer revisado: razón social, año dinámico (no escrito a mano), enlaces legales y datos de contacto correctos | Contenido | | B | −2 sem | Captura |

## 4. DEV — Desarrollo y funcionalidad

Protocolos: `PRT-AMB`, `PRT-WP`, `PRT-SHOP`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| DEV-01 | Todos los formularios envían, llegan a los destinatarios correctos y muestran la confirmación | Desarrollo | | B | −2 sem | Registro de prueba |
| DEV-02 | Formularios validados en el servidor y protegidos contra spam (Turnstile, reCAPTCHA o honeypot) | Desarrollo | | B | −2 sem | Registro de prueba |
| DEV-03 | Correo saliente por SMTP o servicio transaccional (no `mail()` de PHP), con SPF y DKIM | Desarrollo | `WP` | B | −2 sem | Correo de prueba recibido |
| DEV-04 | Integraciones (CRM, ERP, newsletter, etc.) probadas de punta a punta con datos de prueba identificables (prefijo «PRUEBA», correo de la agencia), acordado antes con el cliente y con los registros de prueba eliminados después | Desarrollo | | B | −1 sem | Registro de prueba y de limpieza |
| DEV-05 | Claves de producción configuradas (pasarelas, APIs, reCAPTCHA); ninguna clave de prueba activa | Desarrollo | | B | −1 sem | Revisión |
| DEV-06 | La página 404 responde con el código HTTP 404 (no 200) | Desarrollo | | B | −2 sem | Captura de cabeceras |
| DEV-07 | Sin enlaces internos rotos ni recursos que fallen (imágenes, scripts, descargas) | Líder Técnico | | B | −1 sem | Informe del crawler |
| DEV-08 | Sin contenido mixto (recursos `http://` dentro de páginas `https://`) | Desarrollo | | B | −1 sem | Informe del crawler |
| DEV-09 | Sin URLs de staging o desarrollo en contenido, menús, configuración ni base de datos, incluidos los campos serializados, las plantillas de correo y las URLs absolutas escritas en los archivos del tema | Desarrollo | | B | Día 0 | Búsqueda en la BD y en el código |
| DEV-10 | Buscador interno funcionando | Desarrollo | | I | −2 sem | Registro de prueba |
| DEV-11 | Usuario del cliente creado con el rol mínimo necesario (Editor en WordPress, staff con permisos acotados en Shopify) | Desarrollo | | B | −1 sem | Captura |
| DEV-12 | Selector de idioma o país, y URLs por idioma, funcionando | Desarrollo | `MULTI` | B | −2 sem | Registro de prueba |
| DEV-13 | WordPress: tema hijo o tema propio, sin modificaciones al core ni a plugins de terceros | Desarrollo | `WP` | B | −2 sem | Repositorio |
| DEV-14 | WordPress: solo plugins necesarios, actualizados y con licencia; los inactivos, eliminados | Desarrollo | `WP` | B | −1 sem | Ficha en Monitor WP |
| DEV-15 | WordPress: comentarios, pingbacks y registro de usuarios desactivados si no se usan | Desarrollo | `WP` | I | −2 sem | Captura |
| DEV-16 | Shopify: tema conectado a GitHub y apps instaladas revisadas, con su costo mensual aprobado por el cliente | Desarrollo | `SHOP` | B | −2 sem | Listado de apps |
| DEV-17 | Notificaciones de formularios probadas contra los dominios reales del cliente, revisando también la carpeta de spam | Desarrollo | | B | −1 sem | Capturas de recepción |
| DEV-18 | Contenido, usuarios y datos de prueba eliminados: páginas borrador, usuarios demo y envíos de formulario de prueba | Desarrollo | | B | −3 días | Revisión |

`DEV-17` atrapa el caso que `DEV-01` no ve: el formulario envía bien, pero el
correo cae en el spam del cliente y nadie lo nota hasta que reclama por los
leads que no llegaron.

## 5. ECO — E-commerce

Protocolo: `PRT-SHOP` (y `PRT-WP` para WooCommerce).

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| ECO-01 | Catálogo cargado: precios, SKU, stock, variantes, imágenes, y peso y dimensiones para calcular despachos | Contenido | `ECOM` | B | −2 sem | Exportación del catálogo |
| ECO-02 | Impuestos configurados (IVA incluido en el precio) | Desarrollo | `ECOM` | B | −2 sem | Captura |
| ECO-03 | Pasarela de pago local en modo producción (Webpay, Mercado Pago, Flow u otra) | Desarrollo | `ECOM` | B | −1 sem | Captura |
| ECO-04 | Despachos: zonas, tarifas, retiro en tienda y operadores logísticos configurados | Desarrollo | `ECOM` | B | −2 sem | Captura |
| ECO-05 | Pedido real de punta a punta con pago real, seguido de reembolso | Líder Técnico | `ECOM` | B | −1 sem | Número de pedido |
| ECO-06 | Correos transaccionales probados: confirmación, despacho, cancelación, carrito abandonado | Líder Técnico | `ECOM` | B | −1 sem | Capturas |
| ECO-07 | Notificaciones internas de pedidos nuevos llegan al equipo del cliente | Desarrollo | `ECOM` | B | −1 sem | Correo de prueba |
| ECO-08 | Políticas publicadas: despachos, cambios y devoluciones, derecho a retracto, términos de venta | Cliente | `ECOM` | B | −2 sem | URLs |
| ECO-09 | Emisión de boleta o factura electrónica definida (integración o proceso manual) | Cliente | `ECOM` | B | −4 sem | Acuerdo escrito |
| ECO-10 | Cupones, descuentos y precios tachados probados | Líder Técnico | `ECOM` | I | −1 sem | Registro de prueba |
| ECO-11 | Comportamiento sin stock acordado y probado (aviso, ocultar o permitir reserva) | Desarrollo | `ECOM` | I | −1 sem | Registro de prueba |
| ECO-12 | Cuenta de cliente: registro, login, recuperación de contraseña e historial de pedidos | Líder Técnico | `ECOM` | I | −1 sem | Registro de prueba |
| ECO-13 | Shopify: plan pagado activo, fuera del período de prueba | Cliente | `SHOP` | B | −3 días | Captura de facturación |
| ECO-14 | Productos, pedidos, cupones y clientes de prueba eliminados antes de abrir la tienda | Desarrollo | `ECOM` | B | Día 0 | Revisión |
| ECO-15 | Moneda y redondeo correctos (CLP sin decimales) en catálogo, carrito, checkout y correos | Desarrollo | `ECOM` | B | −2 sem | Captura |
| ECO-16 | Un pedido de prueba por cada medio de pago habilitado, no solo por uno | Líder Técnico | `ECOM` | B | −1 sem | Números de pedido |

`ECO-15` es el error más clásico de WooCommerce en Chile: un redondeo mal
configurado deja diferencias de uno o dos pesos entre el carrito, el checkout
y la boleta, y lo descubre el contador del cliente.

## 6. SEO

Protocolos: `PRT-SEO` (sitios nuevos) y `PRT-MIG-SEO` (cuando se reemplaza un sitio).

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| SEO-01 | Inventario de URLs del sitio anterior: rastreo completo, más las URLs con tráfico y con enlaces externos (Search Console y Analytics), incluidos los PDF y otros descargables | SEO | `MIG` | B | −4 sem | Planilla |
| SEO-02 | Mapa de redirecciones 301 de cada URL antigua, páginas y descargables, a la nueva más cercana (no todo a la home) | SEO | `MIG` | B | −2 sem | Planilla |
| SEO-03 | Línea base antes del lanzamiento: tráfico orgánico, palabras clave principales y páginas más visitadas | SEO | `MIG` | B | −1 sem | Informe |
| SEO-04 | Title y meta description únicos en todas las páginas indexables | SEO | | B | −2 sem | Informe del crawler |
| SEO-05 | Un solo H1 por página y jerarquía de encabezados coherente | SEO | | I | −2 sem | Informe del crawler |
| SEO-06 | URLs legibles y definitivas | SEO | | I | −2 sem | Informe del crawler |
| SEO-07 | Canonical correcto en todas las páginas, incluidos filtros y paginación | SEO | | B | −2 sem | Informe del crawler |
| SEO-08 | `sitemap.xml` generado, sin URLs bloqueadas, redirigidas ni con error | SEO | | B | −2 sem | URL del sitemap |
| SEO-09 | `robots.txt` de producción revisado (sin el `Disallow: /` heredado de staging) | SEO | | B | Día 0 | Captura |
| SEO-10 | Una sola versión del dominio: http→https y www/sin www redirigen con 301 a la versión canónica | SEO | | B | Día 0 | Prueba de redirecciones |
| SEO-11 | Datos estructurados según el tipo de sitio (Organization, LocalBusiness, Product, Article, BreadcrumbList), validados | SEO | | I | −2 sem | Informe del validador |
| SEO-12 | Open Graph y Twitter Cards en todas las plantillas | SEO | | I | −2 sem | Vista previa |
| SEO-13 | `hreflang` correcto entre idiomas o países | SEO | `MULTI` | B | −2 sem | Informe del crawler |
| SEO-14 | Search Console verificado como propiedad de dominio (y Bing Webmaster Tools) | SEO | | B | −2 sem | Captura |
| SEO-15 | Enlazado interno revisado: menús, migas de pan y páginas sin enlaces entrantes | SEO | | D | −2 sem | Informe del crawler |

## 7. ANA — Analítica y medición

Protocolo: `PRT-ANA`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| ANA-01 | Plan de medición: conversiones y eventos clave acordados con el cliente | Analítica | | B | −4 sem | Documento |
| ANA-02 | Google Tag Manager instalado en todas las páginas | Analítica | | B | −2 sem | Captura de Tag Assistant |
| ANA-03 | GA4 y el contenedor de Tag Manager en cuentas del cliente, con acceso de la agencia. Si GTM queda en una cuenta de la agencia, el cliente no se puede llevar su medición | Analítica | | B | −2 sem | Captura de permisos |
| ANA-04 | Conversiones probadas: formularios, clics a WhatsApp, teléfono y correo, descargas | Analítica | | B | −1 sem | Captura de DebugView |
| ANA-05 | Comercio electrónico medido: vista de producto, carrito, checkout y compra con valor | Analítica | `ECOM` | B | −1 sem | Captura de DebugView |
| ANA-06 | Píxeles publicitarios instalados y verificados (Meta, Google Ads, LinkedIn, TikTok) | Analítica | | I | −1 sem | Captura |
| ANA-07 | Consent Mode v2 conectado al banner de cookies | Analítica | | I | −1 sem | Captura de Tag Assistant |
| ANA-08 | Tráfico interno y de staging excluido de los informes | Analítica | | I | −1 sem | Captura |
| ANA-09 | Continuidad de datos: se mantiene la propiedad GA4 o queda anotada la fecha del cambio | Analítica | `MIG` | I | −1 sem | Anotación |
| ANA-10 | Mapas de calor o grabaciones (Clarity, Hotjar), si se acordaron | Analítica | | D | −1 sem | Captura |
| ANA-11 | Errores de formulario medidos como evento, para detectar formularios rotos sin depender de que el cliente avise | Analítica | | I | −1 sem | Captura de DebugView |

## 8. RYA — Rendimiento y accesibilidad

Protocolo: `PRT-RYA`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| RYA-01 | Core Web Vitals en mobile dentro del rango «bueno» (LCP < 2,5 s, INP < 200 ms, CLS < 0,1) en las plantillas principales | Desarrollo | | I | −1 sem | Informe de PageSpeed |
| RYA-02 | Caché de página y de navegador activos; CDN si el tráfico lo justifica | Desarrollo | `WP` `MED` | I | −1 sem | Captura |
| RYA-03 | Imágenes con carga diferida y dimensiones declaradas | Desarrollo | | I | −1 sem | Informe de PageSpeed |
| RYA-04 | Fuentes optimizadas: precarga, `font-display` y solo los pesos que se usan | Desarrollo | | D | −1 sem | Informe de PageSpeed |
| RYA-05 | Sin scripts de terceros innecesarios ni duplicados | Desarrollo | | I | −1 sem | Informe de PageSpeed |
| RYA-06 | Navegación completa con teclado y foco visible | Desarrollo | | I | −1 sem | Registro de prueba |
| RYA-07 | Formularios con etiquetas y mensajes de error asociados a cada campo | Desarrollo | | I | −1 sem | Registro de prueba |
| RYA-08 | Idioma declarado (`lang`) y estructura semántica (encabezados, regiones) | Desarrollo | | I | −1 sem | Revisión |
| RYA-09 | Revisión automática de accesibilidad (axe o Lighthouse) sin errores críticos | Líder Técnico | | I | −1 sem | Informe |

## 9. SEG — Seguridad

Protocolo: `PRT-SEG` (blindaje, en construcción por el equipo). En WordPress,
los ítems que dicen *Monitor WP* en la evidencia los verifica solo el plugin
de inventario (detalle en el anexo técnico de [`funcional-checklist-y-protocolos.md`](./funcional-checklist-y-protocolos.md)). En
Shopify y en los sitios a medida no hay verificación automática: la evidencia
es una captura con los requisitos mínimos de arriba.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| SEG-01 | HTTPS en todo el sitio, con certificado válido y renovación automática | Desarrollo | | B | Día 0 | Monitor WP / captura |
| SEG-02 | Cabeceras de seguridad básicas: HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy y protección contra embebido (directiva `frame-ancestors` de `Content-Security-Policy`, o `X-Frame-Options`). Una CSP completa no se exige | Desarrollo | `WP` `MED` | I | −1 sem | Informe de cabeceras |
| SEG-03 | Una cuenta nominativa por persona; sin cuentas compartidas | Desarrollo | | B | −1 sem | Listado de usuarios |
| SEG-04 | Doble factor (2FA) en todas las cuentas con permisos de administración | Desarrollo | | B | −1 sem | Captura |
| SEG-05 | Cuentas temporales, de prueba y de desarrollo eliminadas | Desarrollo | | B | −3 días | Listado de usuarios |
| SEG-06 | Monitor WP RCD instalado y reportando, sin hallazgos críticos ni altos abiertos | Desarrollo | `WP` | B | −1 sem | Ficha en `/monitor` |
| SEG-07 | Blindaje aplicado: sin usuario `admin`, editor de archivos desactivado, XML-RPC bloqueado si no se usa, `WP_DEBUG` apagado, límite de intentos de login | Desarrollo | `WP` | B | −1 sem | Monitor WP (el límite de intentos de login, con captura) |
| SEG-08 | PHP y base de datos en versiones con soporte de seguridad | Desarrollo | `WP` | B | −2 sem | Monitor WP |
| SEG-09 | Firewall de aplicación (WAF) o protección en el CDN | Desarrollo | `WP` `MED` | I | −1 sem | Captura |
| SEG-10 | Secretos y claves fuera del repositorio | Desarrollo | `WP` `MED` | B | −2 sem | Revisión del repositorio |
| SEG-11 | Dependencias sin vulnerabilidades conocidas altas o críticas (`npm audit` o equivalente) | Desarrollo | `MED` | I | −1 sem | Informe |
| SEG-12 | Subida de archivos (si existe) restringida por tipo y tamaño | Desarrollo | | B | −2 sem | Registro de prueba |
| SEG-13 | Shopify: permisos de cada cuenta de staff y de cada app revisados al mínimo necesario | Desarrollo | `SHOP` | B | −1 sem | Captura |
| SEG-14 | Sitio anterior escaneado en busca de malware antes de migrar contenido o base de datos | Desarrollo | `MIG` | B | −4 sem | Informe del escaneo |
| SEG-15 | Sin plugins ni temas pirateados heredados del sitio anterior | Desarrollo | `WP` `MIG` | B | −4 sem | Listado de plugins |

`SEG-14` y `SEG-15` cubren el peor escenario de una migración: heredar un
sitio infectado, lanzarlo con el nombre de la agencia y que el problema
aparezca semanas después como si lo hubiéramos causado. El escaneo, además,
deja evidencia del estado en que se recibió el sitio.

## 10. INF — Infraestructura, dominio y correo

Protocolos: `PRT-DNS`, `PRT-BAK`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| INF-01 | Hosting de producción contratado y dimensionado para el tráfico esperado | Desarrollo | `WP` `MED` | B | −4 sem | Ficha técnica |
| INF-02 | Zona DNS actual exportada o documentada antes de tocar nada (A, CNAME, MX, TXT) | Desarrollo | | B | −1 sem | Exportación de la zona |
| INF-03 | Correo del cliente probado antes del cambio (línea base) y después: registros MX, SPF, DKIM y DMARC intactos, y envío y recepción funcionando | Desarrollo | | B | Día 0 | Prueba de envío y recepción, antes y después |
| INF-04 | TTL de los registros que van a cambiar bajado 24 a 48 horas antes | Desarrollo | `MIG` | I | −3 días | Captura |
| INF-05 | Dominio a nombre del cliente, con renovación automática y fecha de vencimiento registrada | Coordinación | | I | −4 sem | Ficha técnica |
| INF-06 | Respaldos automáticos diarios guardados fuera del servidor, con al menos una restauración probada | Desarrollo | `WP` `MED` | B | −1 sem | Registro de restauración |
| INF-07 | Shopify: respaldo del tema y de los datos de la tienda (exportación o app de respaldo) | Desarrollo | `SHOP` | I | −1 sem | Captura |
| INF-08 | Monitoreo de disponibilidad (uptime) con alerta al equipo | Desarrollo | | B | Día 0 | Captura |
| INF-09 | Tareas programadas (cron) funcionando en producción | Desarrollo | `WP` `MED` | I | Día 0 | Registro |
| INF-10 | Staging se conserva después del lanzamiento, con clave y sin indexar | Desarrollo | | I | Post | URL en la ficha |
| INF-11 | Hosting o plan anterior mantenido al menos 30 días después del lanzamiento antes de darlo de baja | Coordinación | `MIG` | B | −2 sem | Confirmación escrita del cliente |

`INF-11` es lo que mantiene vivo el plan de reversa de `GOL-03`: si el hosting
antiguo se da de baja antes de confirmar que todo funciona, ya no hay a dónde
volver.

## 11. LEG — Legal y privacidad

Protocolo: `PRT-LEG`. La agencia implementa; el contenido legal lo valida el
cliente o su asesor legal.

Hasta el 15 de octubre de 2027 rige la Ley 19.628 en su versión original: la
Ley 21.855 postergó la entrada en vigencia de la Ley 21.719, que estaba
prevista para el 1 de diciembre de 2026. Se construye al estándar de la
21.719 desde ahora, pero no se le dice a un cliente que algo ya es
obligatorio cuando todavía no lo es.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| LEG-01 | Política de privacidad publicada y validada por el cliente, conforme a la Ley 19.628 y al estándar de la Ley 21.719, que entra en vigencia el 15 de octubre de 2027 | Cliente | | B | −2 sem | URL y aprobación |
| LEG-02 | Términos y condiciones de uso publicados | Cliente | | I | −2 sem | URL |
| LEG-03 | Banner de cookies que no carga cookies no esenciales antes de que el usuario acepte | Desarrollo | | B | −2 sem | Prueba en navegador limpio |
| LEG-04 | Casilla de consentimiento en los formularios que piden datos personales, con enlace a la política | Desarrollo | | B | −2 sem | Captura |
| LEG-05 | Tiendas: datos del proveedor visibles (razón social, RUT, domicilio, contacto) según la Ley del Consumidor | Cliente | `ECOM` | B | −2 sem | URL |
| LEG-06 | Licencias de tipografías, imágenes, plugins y apps registradas a nombre de quien corresponda según contrato | Coordinación | | I | −2 sem | Planilla de licencias |

## 12A. QA — Calidad interna

Protocolo: `PRT-QA`. Es la puerta de la agencia: tiene que cerrar antes de
que empiece la 12B.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| QA-01 | QA funcional completo en staging según el protocolo, con los bugs registrados en RGC | Líder Técnico | | B | −1 sem | Informe de QA |
| QA-02 | Revisión en navegadores: Chrome, Safari, Firefox y Edge (versiones actuales) | Líder Técnico | | B | −1 sem | Informe de QA |
| QA-03 | Revisión en dispositivos reales: iPhone (Safari), Android (Chrome), una tablet y al menos una pantalla de 375 px de ancho o menos | Líder Técnico | | B | −1 sem | Informe de QA |
| QA-04 | Revisión visual contra el diseño, hecha por el diseñador responsable | Diseño | | B | −1 sem | Listado de observaciones |
| QA-05 | Revisión SEO de staging (bloque 6 completo) | SEO | | B | −1 sem | Informe |
| QA-06 | Cero bugs bloqueantes o críticos abiertos; los menores registrados con fecha comprometida | Líder Técnico | | B | −1 sem | Listado en RGC |
| QA-09 | Cada corrección verificada por quien reportó el bug antes de cerrarlo (re-test) | Líder Técnico | | B | −1 sem | Estado de la solicitud en RGC |

## 12B. QA — Aprobación del cliente

Protocolo: `PRT-UAT`. Es la puerta del cliente: empieza cuando cierra la 12A.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| QA-07 | Prueba de aceptación del cliente (UAT) en staging | Cliente | | B | −3 días | Observaciones del cliente |
| QA-08 | Aprobación del cliente para publicar, por escrito | Cliente | | B | −3 días | Acta o correo |
| QA-10 | Minuta de la sesión de UAT, con las observaciones clasificadas en corrección o cambio de alcance | Coordinación | | B | −3 días | Minuta enviada |

`QA-10` es donde se tocan `PRT-COM` y `PRT-UAT`: las observaciones del UAT
llegan mezcladas, y si nadie las clasifica en el momento, todas terminan
ejecutándose sin cubicación.

## 13. TRA — Traspaso y capacitación

Protocolo: `PRT-TRA`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| TRA-01 | Capacitación al cliente para administrar el contenido, grabada | Coordinación | | I | Post | Link a la grabación |
| TRA-02 | Manual de uso del sitio entregado | Contenido | | I | Post | Documento |
| TRA-03 | Ficha técnica del sitio en RGC: hosting, dominio, DNS, plugins o apps, integraciones, licencias y vencimientos | Desarrollo | | B | Post | Ficha en RGC |
| TRA-04 | Accesos de administración entregados al cliente por un medio seguro (gestor de contraseñas o enlace que expira), nunca en el cuerpo de un correo | Coordinación | | B | Post | Registro de la entrega |
| TRA-05 | Período de garantía post-lanzamiento definido: qué cubre y cuánto dura | Coordinación | | B | −2 sem | Contrato o correo |
| TRA-06 | Paso a mantención acordado: bolsa de horas y tareas recurrentes (actualizaciones, respaldos, revisión del Monitor) | Coordinación | | I | −1 sem | Cliente configurado en RGC |

## 14. GOL — Día del lanzamiento

Protocolos: `PRT-GOL` y `PRT-DNS`. Se registra la hora de inicio y de término.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| GOL-01 | Respaldo completo del sitio anterior (archivos y base de datos) guardado fuera del servidor | Desarrollo | `MIG` | B | Día 0 | Ubicación del respaldo |
| GOL-02 | Respaldo de staging tomado justo antes de migrar | Desarrollo | `WP` `MED` | B | Día 0 | Ubicación del respaldo |
| GOL-03 | Plan de reversa escrito: cómo volver al sitio anterior, quién decide y en cuánto tiempo | Desarrollo | `MIG` | B | −1 sem | Documento |
| GOL-04 | Migración ejecutada (en WordPress, reemplazo de URLs que respete los datos serializados) | Desarrollo | `WP` `MED` | B | Día 0 | Registro |
| GOL-05 | Dominio apuntado o conectado (en Shopify, dominio principal definido) y certificado SSL emitido | Desarrollo | | B | Día 0 | Captura |
| GOL-06 | Indexación habilitada: sin `noindex`, sin «Disuadir a los motores de búsqueda» en WordPress, sin contraseña de tienda en Shopify | Desarrollo | | B | Día 0 | Monitor WP / captura |
| GOL-07 | Redirecciones 301 cargadas y probadas con una muestra de URLs antiguas | SEO | `MIG` | B | Día 0 | Informe de prueba |
| GOL-08 | Caché activada y purgada | Desarrollo | `WP` `MED` | I | Día 0 | Registro |
| GOL-09 | Prueba de humo en producción: home, plantillas principales, formularios y compra (si aplica), en mobile y desktop | Líder Técnico | | B | Día 0 | Registro de prueba |
| GOL-10 | Analítica recibiendo datos de producción en tiempo real | Analítica | | B | Día 0 | Captura |
| GOL-11 | Sitemap enviado en Search Console | SEO | | B | Día 0 | Captura |
| GOL-12 | Aviso al cliente y al equipo de que el sitio está en línea | Coordinación | | B | Día 0 | Correo |
| GOL-13 | Congelamiento de despliegues desde 24 horas antes, salvo correcciones aprobadas por el líder del proyecto | Desarrollo | | B | −3 días | Registro |
| GOL-14 | Propagación de DNS verificada desde varias ubicaciones y redes, no solo desde la oficina | Desarrollo | | B | Día 0 | Captura |
| GOL-15 | Equipo de medios avisado antes del cambio para revisar campañas activas, enlaces y páginas de destino | Coordinación | `MIG` | B | −3 días | Correo |

`GOL-15` es el que más se olvida cuando hay campañas pagadas: las URLs
cambian, los anuncios siguen apuntando a las antiguas y, aunque las
redirecciones funcionen, los parámetros de seguimiento se rompen el mismo día
del lanzamiento.

## 15. POS — Post-lanzamiento

Protocolo: `PRT-POS`.

| ID | Ítem | Responsable | Aplica a | Nivel | Momento | Evidencia |
| --- | --- | --- | --- | --- | --- | --- |
| POS-01 | Primeras 24 horas: errores del servidor, formularios y conversiones revisados | Desarrollo | | B | Post | Registro |
| POS-02 | Primera semana: errores 404 y de rastreo en Search Console revisados; redirecciones faltantes corregidas | SEO | | B | Post | Captura |
| POS-03 | Primera semana: sitio disponible y sin alertas nuevas en Monitor WP | Desarrollo | | I | Post | Captura |
| POS-04 | A los 30 días: comparación contra la línea base (tráfico, posiciones y conversiones) | SEO | `MIG` | I | Post | Informe |
| POS-05 | A los 30 días: rendimiento revisado con datos de usuarios reales (Core Web Vitals de campo) | Desarrollo | | D | Post | Informe |
| POS-06 | Retrospectiva interna: qué funcionó, qué falló y qué cambia en los protocolos | Coordinación | | I | Post | Notas |
| POS-07 | Proyecto cerrado en RGC y sitio pasado a mantención | Coordinación | | B | Post | Estado en RGC |

---

## Cómo se mantiene el checklist

- **Versión.** El checklist tiene versión, y cada proyecto guarda la versión
  con la que partió. Si mañana se agrega un ítem, no cambia lo que ya se
  aprobó en proyectos cerrados.
- **IDs inmutables.** Un ítem retirado se marca obsoleto y su ID nunca se
  reutiliza; si no, un `DEV-12` cumplido en un proyecto cerrado significaría
  otra cosa en la versión nueva. Los candidatos reciben ID recién cuando se
  activan.
- **Dueño y revisión.** Por definir (ver preguntas abiertas). La propuesta es
  la misma regla de los protocolos: un dueño y una revisión por semestre,
  alimentada por las retrospectivas y por el informe de excepciones.
- **Dónde se edita.** En RGC, el checklist es el protocolo `PRT-LAN`, y lo
  edita Admin o quien tenga el permiso `protocols.manage`. Este documento es
  la carga inicial.

## Cómo se usa en RGC

El checklist se corre en cada proyecto como cualquier protocolo: una
planilla con estado, responsable, notas y evidencia por ítem. La
funcionalidad (permisos, responsables por rol, derivación de trabajo, puerta
de lanzamiento y fases) está en
[`funcional-checklist-y-protocolos.md`](./funcional-checklist-y-protocolos.md).

## Preguntas abiertas

Cada una trae la propuesta de la revisión de la v0.1, para discutirla con el
equipo.

- **QA — decidido (2026-12-09).** Lo ejecuta el Líder Técnico, que puede
  derivar partes a cualquier persona del equipo; por ejemplo, el recorrido de
  navegación del sitio a un diseñador. Siguen valiendo dos recomendaciones de
  la revisión: que quien construyó una parte no sea quien la prueba, y que
  las horas de QA se cubiquen de forma explícita (en RGC quedan visibles con
  el tipo de solicitud «QA»).
- **Analítica: ¿quién la ve?** *Propuesta:* la implementación técnica (GTM,
  GA4, eventos, Consent Mode) la ejecuta SEO; qué se mide lo define medios
  junto al cliente (`ANA-01`). Lo importante es que haya un nombre: hoy
  «Analítica» es responsable de doce ítems y no tiene dueño.
- **Rendimiento: ¿los Core Web Vitals deberían ser bloqueantes?**
  *Propuesta:* un piso bloqueante (LCP bajo 4 segundos en mobile en la home y
  en la plantilla principal, sin regresiones groseras) y el rango «bueno»
  como «I», con el umbral acordado al inicio. Dependen de scripts que a veces
  impone el cliente, y un bloqueo ahí termina en excepción permanente.
- **Licencias: ¿a nombre del cliente o de la agencia?** *Propuesta:* todo lo
  que el sitio necesita para seguir funcionando va a nombre del cliente y con
  su medio de pago (el dominio, siempre). Las herramientas de la agencia van
  a nombre de la agencia y se declaran por escrito al cliente. Las licencias
  multisitio de la agencia que cubren a varios clientes son legítimas, pero
  tienen que quedar escritas en `PRT-OFF`: es lo que más conflictos genera
  cuando termina una relación.
- **Garantía: ¿hay un período estándar?** *Propuesta:* 30 días corridos desde
  el lanzamiento. Cubre defectos de lo construido según el alcance aprobado.
  No cubre contenido nuevo, cambios de alcance, caídas del hosting del
  cliente, fallas de plugins o apps de terceros, ni cambios que el propio
  cliente haga en el administrador.
- **Landings y micrositios: ¿basta con «No aplica»?** *Propuesta:* un perfil
  `LAND` que active unos 35 ítems, definido por los ítems que **activa** y no
  por los que excluye; así, cada ítem nuevo entra al perfil completo por
  defecto y a `LAND` solo si alguien lo decide. Además, dos códigos nuevos en
  «Aplica a»: `PUB` para clientes del Estado (la accesibilidad pasa a ser
  exigible) y `MEM` para sitios con área privada o cuentas de usuario (sube
  la exigencia legal y de seguridad).
- **¿Qué pasa cuando el cliente se niega a un bloqueante que depende de él?**
  Por ejemplo `GOB-05`, `QA-08`, `ECO-13` o `LEG-01`. *Propuesta:* el mismo
  mecanismo de excepción, aprobada por gerencia y no por el líder, y
  notificada por escrito al cliente.
- **¿Qué pasa con los sitios que ya están en producción?** *Propuesta:* un
  perfil de auditoría de unos 40 ítems de SEG, INF, LEG y SEO, apoyado en
  Monitor WP. Da el inventario real de lo que se mantiene hoy, y sirve como
  servicio para clientes que llegan con un sitio heredado.
- **¿Solo Experiencia Digital, o también proyectos a medida de otras
  áreas?** El código `MED` existe, pero el título acota el alcance a un área.
  Si otras áreas lo van a usar, cambian los responsables.
- **¿Quién es el dueño del checklist?**
- **¿El cliente ve alguna parte?** Un extracto con los ítems que dependen de
  él y sus plazos explica por qué se le pide el acceso al DNS semanas antes.
  Pero un checklist compartido es una promesa auditable: después va a
  preguntar por los ítems que quedaron en excepción.

## Posibles mejoras (fuera de RGC por ahora)

Decisión del 2026-12-09: lo comercial y la facturación no se manejan en RGC,
así que la puerta de lanzamiento es solo técnica. Quedan anotados para cuando
eso cambie:

- Contrato o cotización aceptada por escrito: alcance, plazos, condiciones de
  pago, garantía y propiedad del código y de los entregables.
- Acuerdo de confidencialidad, y anexo de tratamiento de datos personales
  cuando la agencia accede a datos de terceros (conviene revisarlo antes de
  octubre de 2027).
- Hito de pago previo al lanzamiento al día, o excepción aprobada por
  gerencia.
- Hito final de facturación emitido.
- Quién absorbe la comisión de la pasarela en el pedido real de `ECO-05`,
  avisado al cliente antes de la prueba.
- Encuesta de satisfacción, autorización para publicar el proyecto como caso
  o testimonio, y propuesta de siguiente etapa a 90 días, en la semana en que
  el cliente está contento con su sitio nuevo.

## Ítems candidatos (no activos)

La revisión de la v0.1 propuso cerca de 100 ítems. Se activaron los 17 que
están en las tablas; el resto queda aquí para evaluarlo después de los dos
lanzamientos piloto. Entre paréntesis, el nivel sugerido. Antes de activar uno
como «B», mirar el total: si la puerta crece demasiado, la salida no va a ser
cumplir, sino inventar excepciones.

- **GOB:** terceros del proyecto identificados con rol y contacto: proveedor
  de DNS, TI del cliente, agencia de medios (I) · registro de riesgos con
  responsable por riesgo (I) · cubicación registrada por bloque para
  contrastarla con las horas reales (D; hoy RGC cubica por etapa).
- **DIS:** revisión del handoff contra una lista antes de construir (I) ·
  estados vacíos de listados (I) · comportamiento responsive de tablas y
  comparativas (I) · página de error 500 y aviso de mantención por caída (D) ·
  foco visible, área de toque de 44×44 px y ningún estado comunicado solo por
  color (I) · microcopy definido por Contenido: errores, validaciones,
  confirmaciones y botones (I) · imagen Open Graph por plantilla (D) · modo
  oscuro, o decisión explícita de no soportarlo (D) · botón flotante de
  WhatsApp y otros widgets diseñados para mobile (I).
- **CON:** revisión del contenido al cargarlo, no al final (I) · sin datos que
  caducan escritos a mano: años, precios, «nuevo 2026» (I) · textos de los
  correos transaccionales redactados y revisados (B) · descargables revisados
  (I) · consentimiento de uso de imagen de las personas que aparecen (I) ·
  contenido duplicado heredado resuelto, en `MIG` (I).
- **DEV:** revisión de código antes de integrar a la rama principal (I) ·
  página 500 configurada y registro de errores accesible (I) · zona horaria,
  idioma, formato de fecha y moneda configurados (B) · `noindex` en gracias,
  búsqueda, carrito, cuenta y checkout (I) · enlaces de WhatsApp, teléfono y
  correo probados uno por uno (B) · `rel="noopener"` en enlaces externos (D) ·
  usuarios o miembros migrados del sitio anterior, en `MIG` (I).
- **ECO:** sin productos en $0, sin precio o sin imagen (B) · pago rechazado
  probado (I) · RUT, giro y razón social en el checkout si se emite factura
  (B) · aceptación de los términos de venta en el checkout (B) · stock
  sincronizado con el sistema del cliente (B) · compra como invitado o con
  registro, decidido y probado (I) · boleta o factura emitida en el pedido de
  prueba cuando la emisión es automática (B).
- **SEO:** migas de pan (I) · regla de indexación para parámetros y filtros
  (I) · Google Business vinculado y con datos idénticos (I) · `x-default` en
  `hreflang`, en `MULTI` (I).
- **ANA:** retención de datos de GA4 al máximo (D) · GA4 enlazado con Search
  Console y con Google Ads (I).
- **RYA:** enlace para saltar al contenido y orden de tabulación (I) ·
  `prefers-reduced-motion` respetado (D) · contraste verificado en el sitio
  construido (I) · sin autoplay con sonido y con subtítulos cuando hay voz
  (I) · `autocomplete` en campos de datos personales (D) · presupuesto de peso
  por plantilla (D).
- **SEG:** registro de actividad en el administrador (I) · listado de
  directorios desactivado y archivos de configuración protegidos (I) ·
  enumeración de usuarios bloqueada (I) · respaldos con acceso restringido y
  cifrados (I) · credenciales compartidas durante el proyecto rotadas después
  del lanzamiento (I) · staging sin datos personales reales (I) · apps de
  terceros con acceso delegado revisadas (I).
- **INF:** bloqueo de transferencia del dominio (I) · límites del servidor
  ajustados (I) · WP-Cron reemplazado por cron del servidor (I) · monitoreo de
  errores de aplicación (I) · reglas del CDN y del WAF revisadas después del
  cambio, en Día 0 (I) · buzones migrados y probados si cambia el proveedor de
  correo (B).
- **LEG:** registro de consentimientos recuperable · canal para ejercer los
  derechos sobre datos personales · finalidad y plazo de conservación
  declarados (los tres I hoy, B desde el 15 de octubre de 2027) · doble
  confirmación en el newsletter y baja en un clic (I) · fecha de última
  actualización en los textos legales (D).
- **QA:** correos revisados en Gmail, Outlook y móvil (I) · contenido real en
  casos límite: nombres largos, imágenes verticales (I) · revisión con
  bloqueador de anuncios y en ventana privada (D) · revisión ortográfica
  final después de la carga (I).
- **TRA:** acta de recepción conforme firmada (B) · accesos temporales de la
  agencia y de terceros dados de baja (B) · canal de soporte y tiempos de
  respuesta informados por escrito (B; depende de `PRT-SOP`) · archivos fuente
  entregados si se acordó (I) · sesión de dudas a los 15 días (D).
- **GOL:** persona asignada a monitorear las dos primeras horas (B) · enlaces
  actualizados fuera del sitio: redes, Google Business, firmas de correo (I) ·
  sitemap enviado también en Bing (D).
- **POS:** formularios recibidos y pedidos reales conciliados con el cliente
  en las primeras 48 horas (B) · spam en formularios revisado la primera
  semana (I) · respaldos automáticos verificados corriendo en producción la
  primera semana (B).

