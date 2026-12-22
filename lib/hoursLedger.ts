import { prisma } from "./db";

// Rec. #36 — bolsa de horas con ciclos automáticos, arrastre con
// vencimiento y horas extra sin bloqueo. Ver docs/integracion-codiatask
// y el roadmap para el detalle de la regla de negocio.
//
// Los ciclos automáticos NUNCA se guardan en la base — se derivan al
// vuelo a partir de contractedHours/cycleMonths/cycleStartDate. Así el
// saldo es siempre exacto sin depender de que un cron se haya ejecutado.
// Lo único que sí es un dato real son los ajustes manuales
// (HoursAdjustment): los positivos suman horas que no vencen; los
// negativos descuentan del saldo como si fueran horas consumidas.
//
// Arrastre: lo que SOBRA de un ciclo se puede usar durante los
// carryoverMonths meses siguientes. Por eso cada hora se descuenta
// primero de la bolsa de SU ciclo y solo el exceso toma del arrastre
// (el más antiguo primero) — si no, el arrastre pasaría la bolsa entera.
//
// Horas extra: se miden POR CICLO. Son las horas de un ciclo que no
// alcanzó a cubrir ni su bolsa, ni el arrastre, ni un ajuste manual. Las
// pantallas muestran solo las del ciclo vigente (currentExtra); las de
// ciclos anteriores quedan en el historial (cycles[].extra). Lo registrado
// antes del inicio del contrato no consume bolsa ni cuenta como extra.

const EPS = 1e-6;

function addMonths(date: Date, months: number) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

type ClientCycleFields = {
  id: string;
  contractedHours: number;
  cycleMonths: number;
  carryoverMonths: number;
  cycleStartDate: Date | null;
  createdAt: Date;
};

type Grant = {
  hours: number;
  grantedAt: Date;
  periodEnd: Date | null; // fin del ciclo propio; null = ajuste manual
  expiresAt: Date | null; // null = ajuste manual, nunca vence
  label: string;
};

export function cycleGrants(client: ClientCycleFields, uptoDate: Date): Grant[] {
  const perCycle = client.contractedHours;
  if (perCycle <= 0) return [];
  const months = Math.max(1, Math.floor(client.cycleMonths) || 1);
  const carryover = Math.max(0, Math.floor(client.carryoverMonths) || 0);
  const anchor = client.cycleStartDate ?? client.createdAt;

  const grants: Grant[] = [];
  let cursor = new Date(anchor);
  let guard = 0;
  while (cursor <= uptoDate && guard < 1000) {
    grants.push({
      hours: perCycle,
      grantedAt: new Date(cursor),
      periodEnd: addMonths(cursor, months),
      expiresAt: addMonths(cursor, months + carryover),
      label: `Ciclo desde ${cursor.toISOString().slice(0, 10)}`,
    });
    cursor = addMonths(cursor, months);
    guard++;
  }
  return grants;
}

export type CycleSummary = {
  start: Date;
  end: Date;
  granted: number;
  logged: number; // horas registradas dentro del período (lo que "se consumió" ese mes)
  remaining: number; // lo que queda hoy de la bolsa de ese ciclo
  extra: number; // horas del ciclo que nada alcanzó a cubrir
  expiresAt: Date;
  expired: boolean;
};

export type LedgerResult = {
  available: number;
  currentExtra: number; // horas extra del ciclo vigente (0 si no hay bolsa)
  expiring: { hours: number; expiresAt: Date }[];
  cycles: CycleSummary[]; // del más antiguo al vigente
};

const expiryTime = (g: Grant) => g.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;

export function computeLedger(opts: {
  grants: Grant[];
  adjustments: { hours: number; createdAt: Date }[];
  timeEntries: { hours: number; date: Date }[];
  asOf: Date;
}): LedgerResult {
  const manual: Grant[] = opts.adjustments.filter((a) => a.hours > 0).map((a) => ({
    hours: a.hours,
    grantedAt: a.createdAt,
    periodEnd: null,
    expiresAt: null,
    label: "Ajuste manual",
  }));
  const grants = [...opts.grants, ...manual].sort(
    (a, b) => a.grantedAt.getTime() - b.grantedAt.getTime(),
  );
  const remaining = grants.map((g) => g.hours);
  const extra = grants.map(() => 0);

  // Índice del ciclo automático que contiene la fecha (-1 si ninguno).
  const cycleOf = (date: Date) =>
    grants.findIndex((g) => g.periodEnd && g.grantedAt <= date && date < g.periodEnd);

  // Un ajuste manual positivo sirve desde el inicio del ciclo en que se
  // cargó: así regulariza un exceso de ese ciclo aunque las horas se hayan
  // registrado antes que el ajuste.
  const usableFrom = grants.map((g) => {
    if (g.periodEnd) return g.grantedAt;
    const own = cycleOf(g.grantedAt);
    return own < 0 ? g.grantedAt : grants[own].grantedAt;
  });

  // Fuera del ciclo propio se gasta primero lo que vence antes; los ajustes
  // manuales (no vencen) quedan al final para no perder arrastre.
  const fallback = [...grants.keys()].sort(
    (a, b) =>
      expiryTime(grants[a]) - expiryTime(grants[b]) || usableFrom[a].getTime() - usableFrom[b].getTime(),
  );

  // Lo registrado antes del primer ciclo es previo al contrato: ni consume
  // bolsa ni cuenta como extra.
  const contractStart = grants.find((g) => g.periodEnd)?.grantedAt ?? null;
  const deductions = opts.adjustments
    .filter((a) => a.hours < 0)
    .map((a) => ({ hours: -a.hours, date: a.createdAt }));
  const entries = [...opts.timeEntries, ...deductions]
    .filter((e) => !contractStart || e.date >= contractStart)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  for (const entry of entries) {
    let need = entry.hours;
    const own = cycleOf(entry.date);
    const order = own < 0 ? fallback : [own, ...fallback.filter((i) => i !== own)];
    for (const i of order) {
      if (need <= EPS) break;
      if (remaining[i] <= EPS) continue;
      const g = grants[i];
      if (usableFrom[i] > entry.date) continue;
      if (g.expiresAt && g.expiresAt < entry.date) continue;
      const take = Math.min(need, remaining[i]);
      remaining[i] -= take;
      need -= take;
    }
    // Sin ciclo propio (cliente sin bolsa) no hay contra qué medir el exceso.
    if (need > EPS && own >= 0) extra[own] += need;
  }

  let available = 0;
  const expiring: { hours: number; expiresAt: Date }[] = [];
  grants.forEach((g, i) => {
    if (remaining[i] <= EPS) return;
    if (g.expiresAt && g.expiresAt < opts.asOf) return; // venció sin usarse, se pierde
    available += remaining[i];
    if (g.expiresAt) expiring.push({ hours: remaining[i], expiresAt: g.expiresAt });
  });
  expiring.sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());

  const cycles: CycleSummary[] = [];
  grants.forEach((g, i) => {
    if (!g.periodEnd || !g.expiresAt) return;
    const logged = opts.timeEntries
      .filter((e) => g.grantedAt <= e.date && e.date < g.periodEnd!)
      .reduce((a, e) => a + e.hours, 0);
    cycles.push({
      start: g.grantedAt,
      end: g.periodEnd,
      granted: g.hours,
      logged,
      remaining: Math.max(0, remaining[i]),
      extra: extra[i],
      expiresAt: g.expiresAt,
      expired: g.expiresAt < opts.asOf,
    });
  });

  const current = cycles.find((c) => c.start <= opts.asOf && opts.asOf < c.end);
  return { available, currentExtra: current?.extra ?? 0, expiring, cycles };
}

function groupBy<T, K extends string>(items: T[], key: (item: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const item of items) {
    const k = key(item);
    (out[k] ??= []).push(item);
  }
  return out;
}

// Punto de entrada único para las pantallas: recibe uno o varios
// clientes ya cargados (evita duplicar el fetch de Client) y devuelve
// el ledger de cada uno con solo 2 queries en total, sin importar
// cuántos clientes sean.
export async function getHoursSummaries(
  clients: ClientCycleFields[],
  asOf: Date = new Date(),
): Promise<Map<string, LedgerResult & { nextRenewalAt: Date | null }>> {
  const ids = clients.map((c) => c.id);
  const [adjustments, timeEntries] = ids.length
    ? await Promise.all([
        prisma.hoursAdjustment.findMany({
          where: { clientId: { in: ids } },
          select: { clientId: true, hours: true, createdAt: true },
        }),
        prisma.timeEntry.findMany({
          where: { request: { clientId: { in: ids } } },
          select: { hours: true, date: true, request: { select: { clientId: true } } },
        }),
      ])
    : [[], []];

  const adjByClient = groupBy(adjustments, (a) => a.clientId);
  const entriesByClient = groupBy(timeEntries, (t) => t.request.clientId);

  const result = new Map<string, LedgerResult & { nextRenewalAt: Date | null }>();
  for (const client of clients) {
    const grants = cycleGrants(client, asOf);
    const ledger = computeLedger({
      grants,
      adjustments: (adjByClient[client.id] ?? []).map((a) => ({
        hours: a.hours,
        createdAt: a.createdAt,
      })),
      timeEntries: (entriesByClient[client.id] ?? []).map((t) => ({
        hours: t.hours,
        date: t.date,
      })),
      asOf,
    });
    const lastGrant = grants[grants.length - 1];
    const months = Math.max(1, Math.floor(client.cycleMonths) || 1);
    const nextRenewalAt = lastGrant ? addMonths(lastGrant.grantedAt, months) : null;
    result.set(client.id, { ...ledger, nextRenewalAt });
  }
  return result;
}
