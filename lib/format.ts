export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? "")
    .join("");
}

const fmtShort = new Intl.DateTimeFormat("es-CL", {
  day: "2-digit",
  month: "short",
});
const fmtLong = new Intl.DateTimeFormat("es-CL", {
  day: "2-digit",
  month: "long",
  year: "numeric",
});

export function shortDate(d: Date | string | null | undefined) {
  if (!d) return "—";
  return fmtShort.format(new Date(d));
}

export function longDate(d: Date | string | null | undefined) {
  if (!d) return "—";
  return fmtLong.format(new Date(d));
}

export function relative(d: Date | string) {
  const date = new Date(d);
  const diff = Date.now() - date.getTime();
  const day = 86400000;
  if (diff < 60000) return "recién";
  if (diff < 3600000) return `hace ${Math.floor(diff / 60000)} min`;
  if (diff < day) return `hace ${Math.floor(diff / 3600000)} h`;
  if (diff < 2 * day) return "ayer";
  if (diff < 7 * day) return `hace ${Math.floor(diff / day)} días`;
  return fmtShort.format(date);
}

export function hoursLabel(h: number) {
  // 2 decimales: con 1, 45 min (0,75 h) se veía como 0,8 h.
  return `${Math.round(h * 100) / 100} h`;
}

// Duración escrita a mano ("16" min, "1.5" h) → minutos enteros, o null si no
// es válida. Menos de un día: el bloque que resulta debe caber en una fecha.
export function durationToMinutes(value: string, unit: string): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || (unit !== "min" && unit !== "h")) return null;
  const minutes = Math.round(unit === "min" ? n : n * 60);
  return minutes >= 1 && minutes < 24 * 60 ? minutes : null;
}

// "HH:mm" ↔ minutos desde medianoche.
export const clockToMinutes = (t: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
export const minutesToClock = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// Las horas se guardan en decimal con 2 cifras: 16 min = 0,27 h.
export const minutesToHours = (m: number) => Math.round((m / 60) * 100) / 100;
