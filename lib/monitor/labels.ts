// Etiquetas y reglas de presentación de Monitor WP. Sin imports de BD:
// se usa desde páginas de servidor y componentes de cliente.

export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SEVERITY_META: Record<Severity, { label: string; short: string; cls: string; dot: string; weight: number }> = {
  critical: { label: "Crítico", short: "C", cls: "bg-[#fdeef0] text-[#a01830]", dot: "#d21f3c", weight: 4 },
  high: { label: "Alto", short: "A", cls: "bg-[#fdf1e3] text-[#9a4a1e]", dot: "#e0661d", weight: 3 },
  medium: { label: "Medio", short: "M", cls: "bg-[#fdf7dc] text-[#7a5d00]", dot: "#c9a100", weight: 2 },
  low: { label: "Bajo", short: "B", cls: "bg-[#eef2ff] text-[#3730a3]", dot: "#6366f1", weight: 1 },
  info: { label: "Info", short: "i", cls: "bg-[#f1f3f4] text-[#5d6b77]", dot: "#9ca3af", weight: 0 },
};

export function severityOf(s: string): Severity {
  return (SEVERITIES as readonly string[]).includes(s) ? (s as Severity) : "info";
}

export type FindingCounts = { critical: number; high: number; medium: number; low: number };
export const EMPTY_COUNTS: FindingCounts = { critical: 0, high: 0, medium: 0, low: 0 };

export function countsOf(v: unknown): FindingCounts {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const n = (k: string) => (typeof o[k] === "number" ? (o[k] as number) : 0);
  return { critical: n("critical"), high: n("high"), medium: n("medium"), low: n("low") };
}

export const FINDING_KIND_LABEL: Record<string, string> = {
  vulnerability: "Vulnerabilidad",
  eol: "Fuera de soporte",
  abandoned: "Abandonado",
  closed: "Retirado del repositorio",
  outdated: "Desactualizado",
  config: "Configuración",
};

// ── Estado de reporte (sección 8 de la especificación) ─────────────────
export type ReportState = "ok" | "late" | "silent" | "never" | "paused";

export const REPORT_META: Record<ReportState, { label: string; cls: string; hint: string }> = {
  ok: { label: "Al día", cls: "bg-[#e3f6ee] text-[#0a7a52]", hint: "Reportó en las últimas 48 h" },
  late: { label: "Atrasado", cls: "bg-[#fdf1e3] text-[#9a4a1e]", hint: "Sin reportar entre 2 y 7 días" },
  // Silencioso va en ROJO, no en gris: un sitio del que no sabemos nada
  // puede estar caído, con el plugin desactivado o comprometido.
  silent: { label: "Silencioso", cls: "bg-[#d21f3c] text-white", hint: "Sin reportar hace más de 7 días" },
  never: { label: "Sin primer reporte", cls: "bg-[#f1f3f4] text-[#5d6b77]", hint: "Registrado, aún no envía datos" },
  paused: { label: "En pausa", cls: "bg-[#f1f3f4] text-[#5d6b77]", hint: "Monitoreo desactivado" },
};

const HOUR = 3600_000;

export function reportState(
  site: { lastSeenAt: Date | null; monitoringEnabled: boolean; createdAt: Date },
  now = new Date(),
): ReportState {
  if (!site.monitoringEnabled) return "paused";
  if (!site.lastSeenAt) {
    // Recién registrado: unos días de gracia para instalar el plugin.
    return now.getTime() - site.createdAt.getTime() > 7 * 24 * HOUR ? "silent" : "never";
  }
  const age = now.getTime() - site.lastSeenAt.getTime();
  if (age <= 48 * HOUR) return "ok";
  if (age <= 7 * 24 * HOUR) return "late";
  return "silent";
}

// Orden del listado: lo que arde arriba. Un crítico o un silencioso va
// primero independientemente del score.
export function urgencyOf(state: ReportState, counts: FindingCounts, score: number | null): number {
  let u = 0;
  if (counts.critical > 0) u += 10_000 + counts.critical * 100;
  if (state === "silent") u += 9_000;
  if (state === "late") u += 3_000;
  u += counts.high * 50 + counts.medium * 5 + counts.low;
  u += 100 - (score ?? 100);
  if (state === "paused") u -= 50_000;
  return u;
}

// Rojo si hay un crítico abierto aunque el score sea alto (un 85 que
// esconde un crítico es peligroso, sección 8).
export function scoreTone(score: number | null, counts: FindingCounts): { cls: string; label: string } {
  if (score === null) return { cls: "bg-[#f1f3f4] text-[#5d6b77]", label: "—" };
  if (counts.critical > 0 || score < 50) return { cls: "bg-[#d21f3c] text-white", label: String(score) };
  if (counts.high > 0 || score < 75) return { cls: "bg-[#fdf1e3] text-[#9a4a1e]", label: String(score) };
  return { cls: "bg-[#e3f6ee] text-[#0a7a52]", label: String(score) };
}

export function daysSince(d: Date | null | undefined, now = new Date()): number | null {
  if (!d) return null;
  return Math.floor((now.getTime() - new Date(d).getTime()) / (24 * HOUR));
}

export const FEED_STALE_HOURS = 48;
