// Persistencia de Monitor WP: guardar un reporte, recalcular hallazgos y
// score de un sitio (o de todos tras sincronizar el feed).
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { environmentOf, type Report, type SiteEnvironment } from "./schema";
import {
  countFindings,
  evaluateSite,
  healthScore,
  swKey,
  type EvalComponent,
  type EvalEol,
  type EvalSoftware,
  type EvalVuln,
} from "./evaluate";
import { severityOf } from "./labels";
import { compareVersions, type VersionRange } from "./version";

type ComponentRow = {
  type: string;
  slug: string;
  name: string;
  version: string;
  isActive: boolean;
  isMustUse: boolean;
  parentSlug: string | null;
  autoUpdate: boolean;
  source: string;
  testedUpTo: string | null;
  updateVersion: string | null;
};

export function componentsFromReport(r: Report): ComponentRow[] {
  const rows: ComponentRow[] = [
    {
      type: "core",
      slug: "wordpress",
      name: "WordPress",
      version: r.core.version,
      isActive: true,
      isMustUse: false,
      parentSlug: null,
      autoUpdate: false,
      source: "repo",
      testedUpTo: null,
      updateVersion: r.core.update,
    },
  ];
  const seen = new Set<string>();
  for (const p of r.plugins) {
    const k = swKey("plugin", p.slug);
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push({
      type: "plugin",
      slug: p.slug,
      name: p.name || p.slug,
      version: p.version,
      isActive: p.active || p.network_active || p.must_use,
      isMustUse: p.must_use,
      parentSlug: null,
      autoUpdate: p.auto_update,
      source: p.source,
      testedUpTo: p.tested,
      updateVersion: p.update,
    });
  }
  for (const t of r.themes) {
    const k = swKey("theme", t.slug);
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push({
      type: "theme",
      slug: t.slug,
      name: t.name || t.slug,
      version: t.version,
      isActive: t.active,
      isMustUse: false,
      parentSlug: t.parent,
      autoUpdate: t.auto_update,
      source: t.source,
      testedUpTo: null,
      updateVersion: t.update,
    });
  }
  return rows;
}

const TYPE_LABEL: Record<string, string> = { core: "WordPress", plugin: "Plugin", theme: "Theme" };

// Diferencias entre el inventario anterior y el nuevo → timeline.
export function diffInventory(
  before: Pick<ComponentRow, "type" | "slug" | "name" | "version" | "isActive">[],
  after: ComponentRow[],
): { kind: string; detail: string }[] {
  const events: { kind: string; detail: string }[] = [];
  const prev = new Map(before.map((c) => [swKey(c.type, c.slug), c]));
  const next = new Map(after.map((c) => [swKey(c.type, c.slug), c]));
  for (const [k, c] of next) {
    const p = prev.get(k);
    const label = c.type === "core" ? "WordPress" : `${TYPE_LABEL[c.type]} ${c.name}`;
    if (!p) {
      events.push({ kind: "added", detail: `${label} ${c.version} instalado` });
      continue;
    }
    if (p.version !== c.version) {
      const up = compareVersions(c.version, p.version) > 0;
      events.push({ kind: up ? "updated" : "downgraded", detail: `${label}: ${p.version} → ${c.version}` });
    }
    if (c.type !== "core" && p.isActive !== c.isActive) {
      events.push({ kind: c.isActive ? "activated" : "deactivated", detail: `${label} ${c.isActive ? "activado" : "desactivado"}` });
    }
  }
  for (const [k, p] of prev) {
    if (!next.has(k)) events.push({ kind: "removed", detail: `${TYPE_LABEL[p.type]} ${p.name} ${p.version} desinstalado` });
  }
  return events;
}

function envEvents(before: SiteEnvironment | null, after: SiteEnvironment): { kind: string; detail: string }[] {
  if (!before) return [];
  const out: { kind: string; detail: string }[] = [];
  const cmp = (label: string, a: unknown, b: unknown) => {
    if (a !== b && (a || b)) out.push({ kind: "env", detail: `${label}: ${a ?? "—"} → ${b ?? "—"}` });
  };
  cmp("PHP", before.server?.php, after.server.php);
  cmp("Base de datos", before.server?.db_version, after.server.db_version);
  cmp("URL del sitio", before.site?.home, after.site.home);
  cmp("Indexable", before.config?.blog_public, after.config.blog_public);
  cmp("WP_DEBUG", before.config?.wp_debug, after.config.wp_debug);
  return out;
}

// Guarda un reporte ya validado y firmado. Devuelve el id del snapshot.
export async function storeReport(siteId: string, report: Report, signedAt: Date): Promise<void> {
  const now = new Date();
  const env = environmentOf(report);
  const rows = componentsFromReport(report);

  const site = await prisma.monitoredSite.findUniqueOrThrow({
    where: { id: siteId },
    select: { environment: true, components: true },
  });
  const prevByKey = new Map(site.components.map((c) => [swKey(c.type, c.slug), c]));
  const events = site.components.length > 0 ? [...diffInventory(site.components, rows), ...envEvents(site.environment as SiteEnvironment | null, env)] : [];

  const delivery = report.delivery;
  const deliveryIssue =
    delivery.failed_attempts > 0
      ? `${delivery.failed_attempts} intento(s) fallido(s) antes de este envío${delivery.last_error ? `: ${delivery.last_error}` : ""}`
      : null;

  await prisma.$transaction([
    prisma.monitorSnapshot.create({
      data: {
        siteId,
        collectedAt: new Date(report.collected_at),
        pluginVersion: report.plugin_version,
        payload: report as unknown as Prisma.InputJsonValue,
      },
    }),
    prisma.monitorComponent.deleteMany({ where: { siteId } }),
    prisma.monitorComponent.createMany({
      data: rows.map((c) => {
        const prev = prevByKey.get(swKey(c.type, c.slug));
        // La antigüedad del update se mide desde la primera vez que lo vimos.
        const updateSeenAt = c.updateVersion
          ? prev?.updateVersion && prev.updateSeenAt
            ? prev.updateSeenAt
            : now
          : null;
        return { ...c, siteId, updateSeenAt };
      }),
    }),
    ...(events.length
      ? [prisma.monitorEvent.createMany({ data: events.map((e) => ({ ...e, siteId, at: now })) })]
      : []),
    prisma.monitoredSite.update({
      where: { id: siteId },
      data: {
        lastSeenAt: now,
        lastSignedAt: signedAt,
        lastCollectAt: new Date(report.collected_at),
        reportedUrl: report.site.home,
        pluginVersion: report.plugin_version,
        wpVersion: report.core.version,
        phpVersion: report.server.php,
        dbVersion: report.server.db_version,
        dbServer: report.server.db_server,
        environment: env as unknown as Prisma.InputJsonValue,
        pendingUpdates: rows.filter((c) => c.updateVersion).length,
        deliveryIssue,
      },
    }),
  ]);

  await evaluateSites([siteId]);
}

// ── Cruce ──────────────────────────────────────────────────────────────

async function loadReference(slugKeys: { type: string; slug: string }[]) {
  const byType = (t: string) => [...new Set(slugKeys.filter((k) => k.type === t).map((k) => k.slug))];
  const or = ["core", "plugin", "theme"]
    .map((t) => ({ componentType: t, slug: { in: byType(t) } }))
    .filter((w) => w.slug.in.length > 0);
  const [vulnRows, swRows, eolRows] = await Promise.all([
    or.length ? prisma.monitorVulnerability.findMany({ where: { syncId: { in: await activeSyncIds() }, OR: or } }) : [],
    prisma.monitorSoftwareInfo.findMany({
      where: { OR: [{ type: "plugin", slug: { in: byType("plugin") } }, { type: "theme", slug: { in: byType("theme") } }] },
    }),
    prisma.monitorEolCycle.findMany(),
  ]);
  const vulns = new Map<string, EvalVuln[]>();
  for (const v of vulnRows) {
    const k = swKey(v.componentType, v.slug);
    const list = vulns.get(k) ?? [];
    list.push({
      externalId: v.externalId,
      componentType: v.componentType,
      slug: v.slug,
      title: v.title,
      cve: v.cve,
      cvssScore: v.cvssScore,
      cvssRating: v.cvssRating,
      ranges: (Array.isArray(v.ranges) ? v.ranges : []) as unknown as VersionRange[],
      patched: v.patched,
      patchedVersions: v.patchedVersions,
      referenceUrl: v.referenceUrl,
    });
    vulns.set(k, list);
  }
  const software = new Map<string, EvalSoftware>(swRows.map((s) => [swKey(s.type, s.slug), s]));
  const eol: EvalEol[] = eolRows;
  return { vulns, software, eol };
}

// La sincronización exitosa más reciente por fuente (las filas de una
// sincronización a medias no cuentan).
async function activeSyncIds(): Promise<string[]> {
  const last = await prisma.monitorFeedSync.findFirst({
    where: { source: "wordfence", status: "success" },
    orderBy: { finishedAt: "desc" },
    select: { id: true },
  });
  return last ? [last.id] : [];
}

export async function evaluateSites(siteIds: string[]): Promise<number> {
  if (siteIds.length === 0) return 0;
  const sites = await prisma.monitoredSite.findMany({
    where: { id: { in: siteIds } },
    select: { id: true, environment: true, components: true, findings: true },
  });
  const withEnv = sites.filter((s) => s.environment !== null);
  const ref = await loadReference(withEnv.flatMap((s) => s.components.map((c) => ({ type: c.type, slug: c.slug }))));
  const now = new Date();

  for (const s of withEnv) {
    const components: EvalComponent[] = s.components;
    const drafts = evaluateSite({ env: s.environment as unknown as SiteEnvironment, components, ...ref, now });
    const existing = new Map(s.findings.map((f) => [f.key, f]));
    const ops: Prisma.PrismaPromise<unknown>[] = [];

    for (const d of drafts) {
      const prev = existing.get(d.key);
      if (!prev) {
        ops.push(prisma.monitorFinding.create({ data: { ...d, siteId: s.id, detectedAt: now, lastSeenAt: now } }));
        continue;
      }
      // Ignorado sigue ignorado mientras exista; uno resuelto que vuelve a
      // aparecer se reabre con fecha nueva de detección.
      const reopened = prev.status === "resolved";
      ops.push(
        prisma.monitorFinding.update({
          where: { id: prev.id },
          data: {
            ...d,
            lastSeenAt: now,
            ...(reopened ? { status: "open", resolvedAt: null, detectedAt: now } : {}),
          },
        }),
      );
    }
    const current = new Set(drafts.map((d) => d.key));
    const gone = s.findings.filter((f) => !current.has(f.key) && f.status !== "resolved").map((f) => f.id);
    if (gone.length) {
      ops.push(prisma.monitorFinding.updateMany({ where: { id: { in: gone } }, data: { status: "resolved", resolvedAt: now } }));
    }

    const ignored = new Set(s.findings.filter((f) => f.status === "ignored").map((f) => f.key));
    const effective = drafts.filter((d) => !ignored.has(d.key)).map((d) => ({ kind: d.kind, severity: severityOf(d.severity) }));
    const score = healthScore(effective, components.filter((c) => c.updateVersion), now);
    ops.push(
      prisma.monitoredSite.update({
        where: { id: s.id },
        data: { healthScore: score, findingCounts: countFindings(effective), evaluatedAt: now },
      }),
    );
    await prisma.$transaction(ops);

    // El score del día queda también en el último snapshot (tendencia).
    const lastSnap = await prisma.monitorSnapshot.findFirst({
      where: { siteId: s.id },
      orderBy: { receivedAt: "desc" },
      select: { id: true },
    });
    if (lastSnap) await prisma.monitorSnapshot.update({ where: { id: lastSnap.id }, data: { healthScore: score } });
  }
  return withEnv.length;
}

export async function evaluateAllSites(): Promise<number> {
  const sites = await prisma.monitoredSite.findMany({
    where: { archivedAt: null, lastSeenAt: { not: null } },
    select: { id: true },
  });
  let n = 0;
  // De a 20 para no armar consultas gigantes con cientos de sitios.
  for (let i = 0; i < sites.length; i += 20) n += await evaluateSites(sites.slice(i, i + 20).map((s) => s.id));
  return n;
}

// ── Retención: 90 días diarios, después uno por semana por sitio ───────
export async function pruneSnapshots(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 90 * 86_400_000);
  const old = await prisma.monitorSnapshot.findMany({
    where: { receivedAt: { lt: cutoff } },
    select: { id: true, siteId: true, receivedAt: true },
    orderBy: { receivedAt: "desc" },
  });
  const keep = new Set<string>();
  const toDelete: string[] = [];
  for (const s of old) {
    const d = s.receivedAt;
    // Semana ISO aproximada: lunes de esa semana en UTC.
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
    const k = `${s.siteId}:${monday.toISOString().slice(0, 10)}`;
    if (keep.has(k)) toDelete.push(s.id);
    else keep.add(k);
  }
  for (let i = 0; i < toDelete.length; i += 500) {
    await prisma.monitorSnapshot.deleteMany({ where: { id: { in: toDelete.slice(i, i + 500) } } });
  }
  // Timeline: un año alcanza para diagnóstico.
  await prisma.monitorEvent.deleteMany({ where: { at: { lt: new Date(now.getTime() - 365 * 86_400_000) } } });
  return toDelete.length;
}
