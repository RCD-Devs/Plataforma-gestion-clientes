// Los estados de tablero (antes hardcodeados acá) ahora son editables por
// Admin — ver lib/statuses.ts (getStatuses/getStatusMap, respaldados en la
// tabla Status) y /admin/estados.

// Vercel corta las peticiones sobre 4,5 MB antes de llegar a la app: subir
// este tope exige también subir bodySizeLimit (next.config.ts) y dejar de
// pasar los archivos por la función.
// Opción "Archivadas" del filtro de Estado (?estado=archivadas). No es un
// estado real sino archivedAt; en minúsculas para no chocar nunca con un
// código de Status (siempre MAYÚSCULAS, ver createStatus).
export const ARCHIVED_FILTER = "archivadas";

export const MAX_FILE_SIZE_MB = 4;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

// Etiqueta de Attachment.kind; lo que no esté acá se muestra como "FILE".
export const ATTACHMENT_LABEL: Record<string, string> = {
  pdf: "PDF",
  png: "IMG",
  docx: "WORD",
  url: "URL",
};

export const PRIORITIES = [
  { key: "BAJA", label: "Baja", color: "#7f7f7f" },
  { key: "MEDIA", label: "Media", color: "#08a89f" },
  { key: "ALTA", label: "Alta", color: "#e2532a" },
  { key: "URGENTE", label: "Urgente", color: "#d21f3c" },
];
export const PRIORITY_MAP: Record<string, (typeof PRIORITIES)[number]> =
  Object.fromEntries(PRIORITIES.map((p) => [p.key, p]));

export const ROLES = [
  { key: "ADMIN", label: "Admin" },
  { key: "LIDER_AREA", label: "Líder de área" },
  { key: "COORDINADOR_CUENTA", label: "Coordinador de cuenta" },
  { key: "DISENADOR_UXUI", label: "Diseñador UX/UI" },
  { key: "SEO", label: "SEO" },
  { key: "DESARROLLADOR", label: "Desarrollador" },
  { key: "CLIENTE", label: "Cliente" },
];
export const ROLE_MAP: Record<string, (typeof ROLES)[number]> =
  Object.fromEntries(ROLES.map((r) => [r.key, r]));

export const REQUEST_TYPES = [
  "Desarrollo",
  "Diseño UX/UI",
  "SEO",
  "Contenido",
  "Bug / Corrección",
  "QA",
  "Analítica",
  "Otro",
];
