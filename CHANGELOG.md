# Changelog

Formato libre, en español, agrupado por fecha — no todos los commits, los
hitos. Para el detalle línea por línea, `git log`. El roadmap completo
(checklist, decisiones, pendientes) vive en el artifact publicado, no acá.

## 2026-12-28

- **Proyectos, gestión completa**: la ficha abre con «Ficha del proyecto» (de
  qué se trata, responsables, equipo, plazo) y desde ahí se edita, archiva o
  reactiva; Admin puede eliminarlo (sus tareas y horas quedan en el cliente).
  `/proyectos` suma la vista «Archivados».
- **Calendario personal**: el buscador de tareas incluye las finalizadas; al
  crear un bloque se escribe la duración en horas y minutos y se puede
  registrar como horas trabajadas en el mismo paso.
- **Título editable desde los listados**: un lápiz junto al título en Tablero,
  Solicitudes y Mi espacio lo cambia sin entrar a la tarea; queda en su historial.
- **Proyecto completado + garantía**: en la ficha, «Marcar como completado»
  deja el proyecto al 100% (`Project.completedAt`) y abre 30 días de garantía,
  que se ven aparte en `/proyectos`, en el Gantt y en el portal. Las tareas que
  entran después no bajan el avance.
- **Links y Word en las solicitudes**: los enlaces escritos en la descripción
  quedan clickeables (equipo y portal) y los adjuntos aceptan `.docx`.

## 2026-12-22

- **Rediseño de Clientes y Proyectos**: `/clientes` separa a quienes tienen
  bolsa de horas de quienes no, con buscador y filtro Mantención (con bolsa) /
  Proyectos (con proyectos sin archivar). `/proyectos` se ordena por urgencia
  (Requieren atención, En marcha, Finalizados) y se puede ver por cliente.

## 2026-12-09

- **Protocolos** (`docs/funcional-checklist-y-protocolos.md`): cada protocolo
  es una plantilla versionada (procedimiento + ítems) que se corre en un
  proyecto como una planilla: estado, responsable, notas, evidencia e
  historial por ítem, «No aplica» con motivo, excepciones en ítems «I» e ítems
  propios. El checklist de lanzamiento es el protocolo `PRT-LAN`, con puerta
  de lanzamiento. Vista `/protocolos` (mapa, ficha, editor de borrador) y
  sección «Protocolos» en la ficha del proyecto (perfil, persona por rol,
  corridas). Carga inicial desde `docs/` en cada deploy, solo de lo que falta
  (`scripts/seed-protocols.ts`). Permisos `protocols.manage` y `protocols.run`.
- **Derivar** un ítem crea una **solicitud interna** (`Request.internal`,
  heredado por las subtareas): no aparece en el portal ni envía correos al
  cliente; sus horas sí cuentan. Tipo de solicitud «QA».
- **Sidebar agrupado** (Clientes y proyectos · Calidad y sitios · Equipo y
  reportes) para que quepa en 1366×768; «Nueva solicitud» como botón y
  Administración y «Cerrar sesión» como íconos.

## 2026-11-30

- **Monitor WP** (`monitor-wp-rcd-spec.md`): inventario técnico y de seguridad
  de los sitios WordPress que administramos. Plugin propio "Monitor WP RCD"
  (`wordpress-plugin/rcd-monitor`, por Alexis Contreras en colaboración con
  Rompecabeza) que envía una vez al día un reporte firmado con HMAC a
  `POST /api/monitor/ingest`; secreto por sitio en su wp-config.php, cifrado en
  RGC con `MONITOR_ENCRYPTION_KEY`. Vista `/monitor` (listado por urgencia,
  ficha con entorno, hallazgos, updates, plugins/themes, señales de
  configuración, timeline y tendencia del score) y guía `/monitor/guia`.
  Cruce con Wordfence Intelligence, wordpress.org y endoflife.date vía GitHub
  Action diaria (`.github/workflows/monitor-feed.yml`). Permisos
  `monitor.view` y `monitor.manage` (Admin y Desarrollador por defecto).

## 2026-09-16

- Estado `SIN_TRIAGE` para solicitudes recién llegadas del formulario público y
  del portal (Nuevo #13); `Status.isOptional` para que estados como "En pausa"
  no generen alertas de SLA ni nudges de vencida/sin-movimiento (Nuevo #14).
- Drag-and-drop de tarjetas en `/tablero` (HTML5 nativo, sin librería) para
  cambiar de estado arrastrando (Nuevo #20).
- Nudges en tiempo real vía SSE (`/api/nudges/stream`) en `/mi-espacio`, en vez
  de solo al cargar la página (Nuevo #16).
- Decisiones registradas: arquitectura de integración cerrada (un solo
  Next.js, ADR-006/Nuevo #1); SSO de Google queda en espera mientras el alta
  de usuarios sea manual; luz verde para el CRUD de roles + permisos
  granulares (ADR-011/Nuevo #3, diseño pendiente); asistente IA con voz en
  stand-by (Nuevo #19).
- Error boundaries (`error.tsx`/`global-error.tsx`) + monitoreo con Rollbar.
- Aviso de privacidad preliminar en `/privacidad`.
- Aviso de responsables inactivos en `/admin/usuarios` (Nuevo #12).
- `loading.tsx` / `not-found.tsx` con identidad de marca.
- Los selects de estado/asignado/prioridad revierten y avisan si la acción falla.
- Validación de correo en formularios públicos y de administración.
- Tests de autorización (`lib/authz.ts`) y de integración con Postgres real en CI.
- Vista de auditoría (`/admin/auditoria`), Vercel Analytics, logging de fallos de correo a Rollbar.

## 2026-09-02

- ESLint real (dejó de ignorarse en el build) y CI con lint+typecheck+tests.
- Tests unitarios de `lib/sla.ts` y `lib/dates.ts`.
- Buscador extendido a clientes y comentarios; alertas de bolsa de horas y SLA.
- Sidebar responsive; corrección de contraste (accesibilidad).
- Editar/eliminar comentarios y adjuntos propios.

## 2026-09-01

- Fusión con Codia Task: proyectos/subtareas/colaboradores/campos personalizados,
  estados de solicitud editables, asistente IA de solo lectura, export de
  reportes a Excel/PDF, nudges de comportamiento.
- Contador atómico de folios (fin a la condición de carrera).
- Administración de clientes, usuarios y equipos.
- Bolsa de horas con ciclos automáticos y arrastre.
- Correo transaccional real vía Resend.
- Storage de archivos persistente (Supabase Storage), URLs firmadas.

## 2026-08-31

- Fase 0 de seguridad: login real, cookies firmadas, autorización por rol,
  protección de subida/descarga de archivos, rate limiting, bitácora de
  auditoría, cabeceras de seguridad.

## 2026-08-18 a 2026-08-20

- Bootstrap inicial del proyecto (Next.js + Prisma + Postgres).
