// Reglas puras de protocolos y corridas (sin base de datos: lo importan
// también componentes de cliente). Ver docs/funcional-checklist-y-protocolos.md.

export const PROTOCOL_STATUSES = [
  { key: "POR_CREAR", label: "Por crear" },
  { key: "EN_CONSTRUCCION", label: "En construcción" },
  { key: "VIGENTE", label: "Vigente" },
  { key: "OBSOLETO", label: "Obsoleto" },
] as const;

export const ITEM_STATUSES = [
  { key: "PENDIENTE", label: "Pendiente", color: "#6b7280", bg: "#f3f4f6" },
  { key: "EN_CURSO", label: "En curso", color: "#1d4ed8", bg: "#dbeafe" },
  { key: "LISTO", label: "Listo", color: "#047857", bg: "#d1fae5" },
  { key: "NO_APLICA", label: "No aplica", color: "#5d6b77", bg: "#e5e7eb" },
  { key: "EXCEPCION", label: "Excepción", color: "#b45309", bg: "#fef3c7" },
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number]["key"];
export const itemStatus = (key: string) => ITEM_STATUSES.find((s) => s.key === key) ?? ITEM_STATUSES[0];
// Cerrado: ya no se trabaja (Listo, No aplica o con excepción aprobada).
export const isClosed = (status: string) => status === "LISTO" || status === "NO_APLICA" || status === "EXCEPCION";

export const PLATFORMS = [
  { key: "WP", label: "WordPress" },
  { key: "SHOP", label: "Shopify" },
  { key: "MED", label: "A medida o headless" },
  { key: "OTRO", label: "Otra" },
] as const;

export const MOMENTS = ["Inicio", "−4 sem", "−2 sem", "−1 sem", "−3 días", "Día 0", "Post"];
// Días respecto de la fecha de lanzamiento. Inicio y Post no tienen fecha
// fija: Inicio depende del arranque y Post del plazo que diga el ítem.
const MOMENT_DAYS: Record<string, number> = { "−4 sem": -28, "−2 sem": -14, "−1 sem": -7, "−3 días": -3, "Día 0": 0 };
const PRE_LAUNCH = new Set(["Inicio", "−4 sem", "−2 sem", "−1 sem", "−3 días"]);

export function dueDateFor(moment: string | null | undefined, launchDate: Date | null | undefined): Date | null {
  if (!moment || !launchDate || !(moment in MOMENT_DAYS)) return null;
  return new Date(launchDate.getTime() + MOMENT_DAYS[moment] * 86400000);
}

export type ProjectProfile = {
  platform: string | null;
  ecommerce: boolean;
  migration: boolean;
  multilang: boolean;
};

// «Aplica a»: vacío = todos. Las plataformas se suman entre sí (`WP` `MED`
// = WordPress o a medida) y las casillas se exigen todas (`WP` `MIG` =
// WordPress que reemplaza un sitio). Sin plataforma elegida, no se descarta
// por plataforma: es mejor marcar «No aplica» que perder un ítem.
const PLATFORM_KEYS = new Set(["WP", "SHOP", "MED"]);
export function itemApplies(appliesTo: string[], p: ProjectProfile): boolean {
  const platforms = appliesTo.filter((t) => PLATFORM_KEYS.has(t));
  const flags = appliesTo.filter((t) => !PLATFORM_KEYS.has(t));
  if (platforms.length > 0 && p.platform && p.platform !== "OTRO" && !platforms.includes(p.platform)) return false;
  if (platforms.length > 0 && p.platform === "OTRO") return false;
  const flagOn: Record<string, boolean> = { ECOM: p.ecommerce, MIG: p.migration, MULTI: p.multilang };
  return flags.every((f) => flagOn[f] ?? true);
}

// Área del documento → nombre del rol en RGC. Lo que no está en el mapa se
// busca tal cual (los ítems de los P0 ya traen el nombre del rol).
const AREA_ROLE: Record<string, string> = {
  Coordinación: "Coordinador de cuenta",
  Diseño: "Diseñador UX/UI",
  Desarrollo: "Desarrollador",
};
export function roleIdForArea(area: string, roles: { id: string; name: string }[]): string | null {
  if (!area || area === "Cliente") return null;
  const name = (AREA_ROLE[area] ?? area).toLocaleLowerCase("es");
  return roles.find((r) => r.name.toLocaleLowerCase("es") === name)?.id ?? null;
}

// Puerta de lanzamiento: con momento anterior a «Día 0», un «B» abierto
// bloquea, y un «I» también salvo que tenga excepción aprobada.
export function launchBlockers<T extends { level: string | null; moment: string | null; status: string }>(items: T[]): T[] {
  return items.filter((i) => {
    if (!i.moment || !PRE_LAUNCH.has(i.moment)) return false;
    if (i.level === "B") return i.status !== "LISTO" && i.status !== "NO_APLICA";
    if (i.level === "I") return !isClosed(i.status);
    return false;
  });
}

// Siguiente código libre de un protocolo: el mayor número usado en
// cualquier versión + 1 (un código retirado no se reutiliza).
export function nextItemCode(usedCodes: string[]): string {
  const max = usedCodes.reduce((m, c) => Math.max(m, Number(c.match(/(\d+)$/)?.[1] ?? 0)), 0);
  return String(max + 1).padStart(2, "0");
}
