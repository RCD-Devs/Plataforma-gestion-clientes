// Recepción del feed de vulnerabilidades y metadatos que procesa la
// GitHub Action (.github/workflows/monitor-feed.yml). Lo pesado (bajar el
// feed completo de Wordfence, consultar wordpress.org y endoflife.date)
// pasa en GitHub; acá solo llegan, por lotes, los registros que afectan a
// slugs que tenemos instalados. Autenticado con MONITOR_FEED_TOKEN.
import { z } from "zod";
import { prisma } from "@/lib/db";
import { evaluateAllSites, pruneSnapshots } from "./store";

const txt = (max: number) => z.string().max(max);
const optTxt = (max: number) => txt(max).nullable().optional().transform((v) => v ?? null);
const optDate = txt(40)
  .nullable()
  .optional()
  .transform((v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : null));

const range = z.object({
  from: txt(64),
  fromInclusive: z.boolean(),
  to: txt(64),
  toInclusive: z.boolean(),
});

const vulnerability = z.object({
  externalId: txt(100).min(1),
  componentType: z.enum(["core", "plugin", "theme"]),
  slug: txt(190).min(1),
  title: txt(500),
  cve: optTxt(40),
  cvssScore: z.number().min(0).max(10).nullable().optional().transform((v) => v ?? null),
  cvssRating: optTxt(20),
  ranges: z.array(range).max(50),
  patched: z.boolean(),
  patchedVersions: z.array(txt(64)).max(50),
  referenceUrl: optTxt(500).transform((v) => (v && /^https:\/\//.test(v) ? v : null)),
  publishedAt: optDate,
});

const software = z.object({
  type: z.enum(["plugin", "theme"]),
  slug: txt(190).min(1),
  inRepo: z.boolean(),
  closed: z.boolean(),
  closedReason: optTxt(200),
  closedAt: optDate,
  lastUpdated: optDate,
  testedUpTo: optTxt(64),
  latestVersion: optTxt(64),
});

const eolCycle = z.object({
  product: z.enum(["php", "wordpress", "mysql", "mariadb"]),
  cycle: txt(20).min(1),
  latest: optTxt(64),
  supportUntil: optDate,
  eolAt: optDate,
  isEol: z.boolean(),
});

export const feedRequestSchema = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("begin"), source: z.literal("wordfence") }),
  z.object({ phase: z.literal("chunk"), syncId: txt(40), vulnerabilities: z.array(vulnerability).max(1000) }),
  z.object({
    phase: z.literal("finish"),
    syncId: txt(40),
    slugsCount: z.number().int().nonnegative(),
    software: z.array(software).max(5000),
    eol: z.array(eolCycle).max(1000),
  }),
  z.object({ phase: z.literal("fail"), syncId: txt(40).optional(), error: txt(500) }),
]);
export type FeedRequest = z.infer<typeof feedRequestSchema>;

const SOURCE = "wordfence";

export async function installedSlugs(): Promise<{ plugins: string[]; themes: string[] }> {
  const rows = await prisma.monitorComponent.findMany({
    where: { type: { in: ["plugin", "theme"] }, site: { archivedAt: null } },
    select: { type: true, slug: true, parentSlug: true },
    distinct: ["type", "slug"],
  });
  const plugins = new Set<string>();
  const themes = new Set<string>();
  for (const r of rows) {
    if (r.type === "plugin") plugins.add(r.slug);
    else {
      themes.add(r.slug);
      if (r.parentSlug) themes.add(r.parentSlug);
    }
  }
  return { plugins: [...plugins].sort(), themes: [...themes].sort() };
}

async function runningSync(syncId: string) {
  return prisma.monitorFeedSync.findFirst({ where: { id: syncId, status: "running" } });
}

export async function handleFeedRequest(req: FeedRequest): Promise<{ status: number; body: Record<string, unknown> }> {
  if (req.phase === "begin") {
    // Una sincronización colgada (la Action murió a medias) se da por fallida.
    await prisma.monitorFeedSync.updateMany({
      where: { source: SOURCE, status: "running", startedAt: { lt: new Date(Date.now() - 2 * 3600_000) } },
      data: { status: "failed", finishedAt: new Date(), error: "Sin finalizar después de 2 horas" },
    });
    const sync = await prisma.monitorFeedSync.create({ data: { source: SOURCE, status: "running" } });
    return { status: 200, body: { syncId: sync.id } };
  }

  if (req.phase === "fail") {
    if (req.syncId) {
      await prisma.monitorFeedSync.updateMany({
        where: { id: req.syncId, status: "running" },
        data: { status: "failed", finishedAt: new Date(), error: req.error },
      });
    } else {
      await prisma.monitorFeedSync.create({
        data: { source: SOURCE, status: "failed", finishedAt: new Date(), error: req.error },
      });
    }
    return { status: 200, body: { ok: true } };
  }

  const sync = await runningSync(req.syncId);
  if (!sync) return { status: 409, body: { error: "Sincronización inexistente o ya cerrada" } };

  if (req.phase === "chunk") {
    if (req.vulnerabilities.length) {
      await prisma.monitorVulnerability.createMany({
        data: req.vulnerabilities.map((v) => ({ ...v, syncId: sync.id, source: SOURCE })),
      });
    }
    await prisma.monitorFeedSync.update({
      where: { id: sync.id },
      data: { recordsCount: { increment: req.vulnerabilities.length } },
    });
    return { status: 200, body: { ok: true } };
  }

  // finish
  const now = new Date();
  for (let i = 0; i < req.software.length; i += 100) {
    await prisma.$transaction(
      req.software.slice(i, i + 100).map((s) =>
        prisma.monitorSoftwareInfo.upsert({
          where: { type_slug: { type: s.type, slug: s.slug } },
          create: { ...s, checkedAt: now },
          update: { ...s, checkedAt: now },
        }),
      ),
    );
  }
  for (let i = 0; i < req.eol.length; i += 100) {
    await prisma.$transaction(
      req.eol.slice(i, i + 100).map((e) =>
        prisma.monitorEolCycle.upsert({
          where: { product_cycle: { product: e.product, cycle: e.cycle } },
          create: e,
          update: e,
        }),
      ),
    );
  }
  await prisma.monitorFeedSync.update({
    where: { id: sync.id },
    data: { status: "success", finishedAt: now, slugsCount: req.slugsCount },
  });
  // Recién ahora se reemplaza la copia anterior: si algo falló antes,
  // seguía vigente la última sincronización completa.
  await prisma.monitorVulnerability.deleteMany({ where: { source: SOURCE, syncId: { not: sync.id } } });

  const evaluated = await evaluateAllSites();
  const pruned = await pruneSnapshots(now);
  return { status: 200, body: { ok: true, evaluated, pruned } };
}

export async function lastFeedSync() {
  const [success, last] = await Promise.all([
    prisma.monitorFeedSync.findFirst({
      where: { source: SOURCE, status: "success" },
      orderBy: { finishedAt: "desc" },
    }),
    prisma.monitorFeedSync.findFirst({ where: { source: SOURCE }, orderBy: { startedAt: "desc" } }),
  ]);
  return { success, last };
}
