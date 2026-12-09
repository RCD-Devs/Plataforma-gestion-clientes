# Funcionalidad: protocolos en RGC

v0.3 · 2026-12-09 · Implementado en la rama `feature/protocolos` · Qué tiene que permitir RGC, apoyado en lo que ya
tiene. El contenido de los protocolos está en [`protocolos.md`](./protocolos.md)
y el del checklist de lanzamiento, en
[`checklist-lanzamiento.md`](./checklist-lanzamiento.md).

## La idea

- **Un protocolo es una plantilla:** el procedimiento (objetivo, cuándo se
  aplica, roles, etc.) más su **lista de ítems**, que son las partes que hay
  que cumplir. Se crea y se edita dentro de RGC.
- **Un protocolo se corre en un proyecto.** Si el cliente X tiene el proyecto
  «Hola», alguien elige «Correr `PRT-QA`» y RGC arma una **planilla** con los
  ítems del protocolo. En cada fila se elige el estado, se asigna un
  responsable, se dejan notas y evidencia, o se marca «No aplica».
- **El checklist de lanzamiento es un protocolo más:** `PRT-LAN`, con sus 15
  bloques como secciones y sus IDs de siempre (`GOB-01`, `QA-03`…). Correrlo
  en un proyecto es hacer el checklist de lanzamiento de ese proyecto. Cada
  ítem verifica un resultado y vale aunque su protocolo todavía no esté
  escrito: el enlace al protocolo que explica cómo se hace aparece recién
  cuando ese protocolo está «Vigente». Así hay un solo motor, y lo que sirve para un protocolo (planilla, notas, derivar)
  sirve para todos.
- **Derivar:** el responsable de un ítem puede pasarle el trabajo a cualquier
  persona del equipo, sin importar su rol. Por ejemplo, el Líder Técnico le
  asigna a una diseñadora el recorrido de navegación del sitio.
- **Nada de esto es una solicitud.** Protocolos, corridas e ítems son
  entidades propias, y RGC nunca crea solicitudes por su cuenta. Una
  solicitud aparece solo cuando alguien deriva trabajo de un ítem, y siempre
  es **interna**: no aparece en el portal del cliente ni le envía correos.

## Permisos

Dos acciones nuevas en el catálogo (`lib/permissions.ts`), editables por rol
desde `/admin/roles` como las demás:

| Acción | Qué permite | Alcances | Por defecto |
| --- | --- | --- | --- |
| `protocols.manage` | Crear y editar protocolos y sus ítems, y publicar versiones | Todo · Sin acceso | Admin |
| `protocols.run` | Correr protocolos en un proyecto, configurar el perfil del proyecto (incluida la persona por rol), reasignar y derivar cualquier ítem, marcar «No aplica» y cerrar corridas | Todo · Solo sus clientes · Sin acceso | Admin, Líder de área, Coordinador de cuenta |

No hacen falta más permisos. Ver protocolos queda abierto a todo el equipo;
ver las corridas de un proyecto, a quien ya ve el proyecto (`projects.view`);
y quien recibe una tarea derivada la ve por ser su responsable
(`requests.access` con alcance «Solo asignadas/colabora»).

Las reglas sobre un ítem dependen de la persona y del proyecto, así que no
son permisos:

| Acción sobre un ítem | Quién puede |
| --- | --- |
| Cambiar el estado y la evidencia | El responsable del ítem, o quien tenga `protocols.run` |
| Escribir notas | Lo anterior, y además quien ejecuta una tarea derivada del ítem |
| Derivar (crear tareas para otras personas) | El responsable del ítem, o quien tenga `protocols.run` |
| Reasignar el responsable | Quien tenga `protocols.run` |
| Marcar «No aplica» (la nota con el motivo es obligatoria) | Quien tenga `protocols.run` |
| Aprobar una excepción (solo ítems de nivel «I») | El líder del proyecto; en los ítems SEG de `PRT-LAN`, el dueño de `PRT-SEG` |
| Ejecutar una tarea derivada | Quien la recibe: carga horas, comenta y registra fallas. **No** puede marcar el ítem como «Listo»; eso lo hace el responsable después de revisar |

Derivar no exige `requests.assign`: ser responsable del ítem alcanza, porque
solo permite asignar trabajo de ese ítem y no reasignar solicitudes ajenas.

### Roles

El responsable de cada ítem se elige de la lista de roles que ya existen en
RGC. Los roles y sus permisos se crean a mano en `/admin/roles`; los
protocolos no traen roles propios ni los crean. La carga inicial de `PRT-LAN`
asigna así las áreas del checklist, y se puede cambiar después:

| Área del checklist | Rol en RGC |
| --- | --- |
| Coordinación | Coordinador de cuenta |
| Diseño | Diseñador UX/UI |
| Desarrollo | Desarrollador |
| SEO | SEO |
| QA | Líder Técnico |
| Contenido | El rol que se cree para Contenido |
| Analítica | El rol que se cree para Analítica |
| Cliente | No es un rol: el ítem depende del cliente y lo sigue Coordinación |

Si al cargar un protocolo un rol todavía no existe, el ítem queda sin rol y
se asigna después.

## Vista de protocolos

1. **Mapa.** Lista con código, título, estado (Por crear · En construcción ·
   Vigente · Obsoleto), prioridad (P0 · P1 · P2), dueño, versión vigente,
   cantidad de ítems y en cuántos proyectos se está corriendo.
2. **Detalle.** El procedimiento, la lista de ítems por sección, las
   corridas abiertas (en qué proyectos y con qué avance) y el historial de
   versiones.
3. **Crear y editar** (`protocols.manage`):
   - El procedimiento, con un campo por sección de la plantilla común de
     `protocolos.md`, para que todos se vean igual.
   - Los ítems, en un editor tipo planilla: sección, texto, rol responsable
     y evidencia esperada. Hay cuatro columnas opcionales, que usa
     `PRT-LAN` y cualquier protocolo que las necesite: nivel (B · I · D),
     momento (Inicio … Post), «Aplica a» (`WP`, `ECOM`, `MIG`…) y protocolo
     de referencia.
   - El código del protocolo (`PRT-QA`) no se puede cambiar después de
     crearlo. El código de un ítem es único dentro de su protocolo y tampoco
     cambia: por defecto es el número de paso, y `PRT-LAN` usa los IDs del
     checklist. Un ítem retirado queda obsoleto y su código no se reutiliza.
4. **Versiones.** Se edita un borrador y se publica como versión nueva, con
   número y «qué cambió y por qué». Una corrida queda fijada a la versión con
   la que empezó: editar el protocolo no cambia los proyectos en curso ni los
   cerrados. Si la versión nueva se publica marcada como **cambio de
   seguridad**, las corridas abiertas muestran un aviso.

## Perfil del proyecto

Son datos que comparten todas las corridas de un proyecto, así que se
configuran una vez, en la ficha del proyecto (`protocols.run`):

- Plataforma (WordPress, Shopify, a medida u otra) y tres casillas: venta en
  línea, reemplaza un sitio y varios idiomas. Con eso, cada corrida trae solo
  los ítems que aplican según su columna «Aplica a».
- Fecha de lanzamiento: de ella salen las fechas límite de los ítems que
  tienen momento.
- Líder del proyecto (`GOB-13`).
- Una persona por rol: Líder Técnico, Diseñador, Desarrollador, etc. RGC
  sugiere a quienes tienen horas cubicadas en el proyecto con ese rol.

Si cambia la fecha de lanzamiento, se recalculan las fechas límite. Si cambia
la persona de un rol, se reasignan los ítems abiertos de ese rol en todas las
corridas.

## Correr un protocolo

En la ficha del proyecto, la pestaña **Protocolos** lista las corridas
(protocolo, versión, avance, ítems vencidos y estado) y tiene un botón
**Correr protocolo**:

1. Se elige un protocolo vigente y, opcionalmente, un nombre para la
   corrida. Un protocolo puede correrse más de una vez en el mismo proyecto:
   «Incidente 12-03», «Mantención enero».
2. RGC arma la planilla con los ítems de la versión vigente que aplican al
   proyecto. Cada uno queda con la persona de su rol como responsable y, si
   el ítem tiene momento, con su fecha límite.
3. La corrida se cierra cuando ya no quedan ítems pendientes ni en curso.

### La planilla

Una fila por ítem, agrupada por sección, con un contador por sección
(«12 de 22 listos»):

| Columna | Qué tiene |
| --- | --- |
| ID | Código del ítem |
| Ítem | Texto, con enlace al protocolo de referencia si tiene y está vigente |
| Responsable | Persona; se cambia desde la misma celda |
| Estado | Lista: Pendiente · En curso · Listo · No aplica · Excepción |
| Nivel y Momento | Solo si el protocolo los usa |
| Fecha límite | Calculada, en rojo si está vencida |
| Notas | Texto libre, editable en la celda |
| Evidencia | Enlace |
| Tareas | Tareas derivadas y fallas abiertas («2/3 · 4 fallas»), y el botón «Derivar» |

- Se edita directo en la celda y se guarda solo, como en una planilla.
- Filtros: estado, responsable, sección y «solo vencidos».
- «No aplica» exige una nota con el motivo. «Excepción», solo en ítems de
  nivel «I», exige motivo, quién la aprobó y fecha comprometida: el mismo
  criterio de Monitor WP, donde un hallazgo solo se ignora con motivo
  escrito.
- Al abrir una fila se ve el historial del ítem: cada cambio de estado,
  responsable, nota o evidencia, con quién lo hizo y cuándo.
- Se pueden agregar **ítems propios** al final de una sección, para
  requisitos particulares del cliente. Solo existen en esa corrida.

### Derivar trabajo

El caso del QA, de punta a punta:

1. En la corrida de `PRT-LAN` del proyecto Hola, `QA-01` («QA funcional
   completo») queda a cargo del Líder Técnico, con fecha límite una semana
   antes del lanzamiento.
2. El Líder Técnico elige **Derivar** en esa fila y crea una o más tareas,
   cada una con título, persona y, opcionalmente, una fecha anterior a la del
   ítem. Por ejemplo, «Recorrido de navegación: menús, enlaces, buscador y
   404» para una diseñadora, y «Formularios e integraciones» para un
   desarrollador. Puede elegir a cualquier persona del equipo, de cualquier
   rol.
3. Cada tarea es una **solicitud interna** de RGC:
   - Cliente y proyecto del proyecto; etapa «QA» si existe.
   - Tipo «QA» (nuevo, para que las horas de QA se vean en los reportes), o
     el que corresponda al trabajo: «Diseño UX/UI», «SEO», «Contenido»,
     «Analítica», «Desarrollo». Se puede cambiar.
   - Descripción con el texto del ítem y el enlace al protocolo.
   - Vínculo al ítem de la corrida.
   - La persona la recibe como cualquier solicitud asignada: campana, correo
     interno y «Mi espacio».
4. La diseñadora recorre el sitio y carga sus horas en esa tarea; cuentan
   contra la cubicación del proyecto. Cada falla la registra como
   **subtarea** de tipo «Bug / Corrección», con captura, pasos para
   reproducirla, navegador, dispositivo y **Severidad** (un campo
   personalizado de tipo lista: Bloqueante · Crítico · Mayor · Menor, que se
   crea en `/admin` sin código).
5. Quien corrige deja la falla «En revisión». Quien la reportó la verifica y
   la finaliza (`QA-09`).
6. La fila muestra el avance. Cuando todo está cerrado, el Líder Técnico
   revisa y marca `QA-01` como «Listo», con el informe como evidencia.

Funciona igual en cualquier protocolo y con cualquier ítem.

**Por qué las tareas derivadas tienen que ser internas.** Hoy el portal del
cliente muestra todas las solicitudes del cliente, y las subtareas heredan
los correos al solicitante. Sin un cambio, el cliente vería las fallas de QA
en su portal y recibiría un correo por cada una. Se agrega una marca
`internal` en la solicitud, que heredan sus subtareas: las internas no
aparecen en el portal y no envían correos al cliente. Sus horas sí cuentan en
el consumo del proyecto, porque son trabajo del proyecto.

### Puerta de lanzamiento

Aplica a las corridas cuyos ítems tienen nivel y momento; hoy, la de
`PRT-LAN`. La corrida no puede pasar a «Lista para lanzar» si, con momento anterior a
«Día 0», queda abierto algún «B», o algún «I» sin excepción aprobada (la
regla de niveles del checklist). Los de «Día 0» se cierran durante el
lanzamiento, y los de «Post», antes de cerrar la corrida.

## Dónde vive en la navegación

- **Protocolos:** una entrada en el sidebar, dentro del grupo «Calidad y
  sitios». Ahí están el mapa, el detalle y el editor.
- **Corridas y perfil del proyecto:** sección «Protocolos» en la ficha del
  proyecto. Cada corrida se abre en `/protocolos/corridas/{id}`. No suman
  entradas al sidebar.
- **Lanzamientos** (la vista general del equipo, Fase 2): otra entrada en el
  grupo «Calidad y sitios».

## Orden de implementación

Los pasos 0 a 6 están implementados (2026-12-09). Cada paso se puede
publicar por separado:

0. **Sidebar agrupado.** Va primero porque no depende de nada y porque las
   entradas nuevas tienen que caber en una pantalla de 1366×768.
1. **Permisos** `protocols.manage` y `protocols.run` en el catálogo.
2. **Solicitudes internas:** marca `internal` heredada por las subtareas,
   filtrada en todas las consultas del portal y sin correos al cliente, más
   el tipo «QA». Va antes de derivar, porque derivar sin esto expone las
   fallas de QA en el portal del cliente. Necesita pruebas del portal.
3. **Protocolos:** modelo, mapa, detalle, editor de procedimiento e ítems,
   y versiones. La carga inicial trae `PRT-LAN` con sus 185 ítems, desde
   `checklist-lanzamiento.md`, publicada. Los 29 protocolos de
   `protocolos.md` entran como **borrador** con su procedimiento; los 10 P0,
   además, con los ítems de [`protocolos-items-p0.md`](./protocolos-items-p0.md)
   (164, primer borrador). Cada dueño revisa su borrador y lo publica; recién
   ahí se puede correr. La carga corre en cada deploy y solo crea los
   protocolos que faltan, así que lo editado en RGC nunca se pisa.
4. **Perfil del proyecto y corridas:** perfil, persona por rol, «Correr
   protocolo» y la planilla con estados, notas, evidencia, historial e ítems
   propios.
5. **Derivar:** crear solicitudes internas desde un ítem y mostrar en la fila
   el avance de las tareas y las fallas abiertas.
6. **Puerta de lanzamiento.**

Con los pasos 0 a 6 se pueden correr los dos lanzamientos piloto dentro de
RGC, en vez de una planilla.

## Después de la primera entrega

1. **Fase 2:** vista general de lanzamientos (avance por bloque, con 12A y
   12B por separado, e ítems vencidos por proyecto), informe de excepciones
   abiertas y vencidas, hoja imprimible del día del lanzamiento (filtro «Día
   0»), alertas de ítems que pasan su fecha límite, exportar una corrida a
   Excel, y actualizar una corrida abierta a la versión nueva de su protocolo
   (por código de ítem: conserva el estado de los que siguen, agrega los
   nuevos y marca obsoletos los que salieron).
2. **Fase 3:** ítems que se marcan solos. En WordPress, con Monitor WP:
   SEG-01, SEG-06, SEG-07 (salvo el límite de intentos de login), SEG-08 y
   GOL-06. Después, RYA-01 (API de PageSpeed), DEV-06 (código de la 404),
   SEO-09 (`robots.txt`), SEO-08 (sitemap) y QA-06 (fallas bloqueantes o
   críticas abiertas, calculado desde las subtareas con Severidad).

Quedan fuera, aunque el checklist los nombra como evidencia: la ficha técnica
del sitio de `TRA-03` (en WordPress, parte ya está en Monitor WP), las URLs de
los ambientes y el repositorio en la ficha del proyecto, y los adjuntos a
nivel de proyecto (hoy solo las solicitudes tienen adjuntos). Mientras tanto,
esa evidencia es un enlace.

## Modelo de datos

Lo implementado (`prisma/schema.prisma`). Respecto de la propuesta: el
procedimiento es un solo campo de texto con formato simple, el perfil vive en
`Project`, y las filas de una corrida copian el ítem (lo publicado no cambia,
así que copiar evita joins y deja los ítems propios igual que los demás).

| Modelo | Para qué | Campos principales |
| --- | --- | --- |
| `Protocol` | Un protocolo | `code` (único, inmutable), `title`, `status`, `priority`, `area`, `ownerId` |
| `ProtocolVersion` | Una versión publicada o el borrador | `protocolId`, `version`, `body`, `changelog`, `securityChange`, `publishedAt` (null = borrador), `publishedByName` |
| `ProtocolItem` | Ítem de una versión | `versionId`, `code`, `section`, `text`, `area`, `roleId` (null = Cliente o rol aún no creado), `evidence`, `sortOrder`; opcionales: `level`, `moment`, `appliesTo[]`, `refCode` |
| `Project` (cambio) | Perfil del proyecto | `platform`, `ecommerce`, `migration`, `multilang`, `launchDate`, `leaderId` |
| `ProjectRoleOwner` | Persona por rol en el proyecto | `projectId`, `roleId`, `userId` |
| `ProtocolRun` | Una corrida | `projectId`, `versionId`, `name`, `startedAt`, `startedByName`, `readyAt`, `closedAt` |
| `RunItem` | Una fila de la planilla | copia del ítem (`code`, `section`, `text`, `area`, `roleId`, `evidenceHint`, `level`, `moment`, `refCode`), `custom`, `status`, `responsibleId`, `notes` (también el motivo de «No aplica» o de la excepción), `evidenceUrl`, `dueDate`, `exceptionApprovedBy`, `exceptionDueDate` |
| `RunItemEvent` | Historial de una fila | `runItemId`, `actorName`, `message`, `createdAt` |
| `Request` (cambio) | Tarea derivada | `runItemId` (opcional) e `internal` (heredado por las subtareas) |

El rol de un ítem se guarda por id, y si el rol todavía no existía al cargar
el protocolo, se busca por el nombre del área al correrlo. Así, crear después
el rol «Líder Técnico» en `/admin/roles` basta para que sus ítems lo tomen.

## Anexo técnico: Monitor WP

La verificación automática en WordPress de la Fase 3 sale de
`lib/monitor/evaluate.ts`:

- `configFindings()`: HTTPS y vencimiento del certificado (SEG-01), usuario
  `admin`, editor de archivos, XML-RPC y `WP_DEBUG` (SEG-07), e indexación
  según el tipo de ambiente (GOL-06). **No** revisa el límite de intentos de
  login de SEG-07.
- Hallazgos de fin de soporte de PHP, MySQL y MariaDB (SEG-08).
- Vulnerabilidades, plugins abandonados, cerrados o desactualizados, y
  componentes inactivos (SEG-06, DEV-14).
