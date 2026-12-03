import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { relative } from "@/lib/format";
import { lastFeedSync } from "@/lib/monitor/feed";
import { isMonitorConfigured } from "@/lib/monitor/crypto";
import {
  countsOf,
  FEED_STALE_HOURS,
  REPORT_META,
  reportState,
  scoreTone,
  SEVERITY_META,
  urgencyOf,
  type ReportState,
} from "@/lib/monitor/labels";

export const dynamic = "force-dynamic";

const selectCls = "rounded-lg border border-[#e4e8ec] bg-white px-2.5 py-2 text-sm outline-none focus:border-[#0bdbcf]";

export default async function MonitorPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; cliente?: string; reporte?: string; severidad?: string; hosting?: string; estado?: string }>;
}) {
  const sp = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasAccess(user.capabilities, "monitor.view")) redirect("/mi-espacio");
  const canManage = hasAccess(user.capabilities, "monitor.manage");
  const archived = sp.estado === "baja";

  const [sites, clients, feed] = await Promise.all([
    prisma.monitoredSite.findMany({
      where: { archivedAt: archived ? { not: null } : null },
      select: {
        id: true,
        name: true,
        url: true,
        hosting: true,
        createdAt: true,
        lastSeenAt: true,
        monitoringEnabled: true,
        wpVersion: true,
        phpVersion: true,
        pendingUpdates: true,
        healthScore: true,
        findingCounts: true,
        deliveryIssue: true,
        client: { select: { id: true, name: true } },
      },
    }),
    prisma.client.findMany({ where: { monitoredSites: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    lastFeedSync(),
  ]);

  const now = new Date();
  const rows = sites.map((s) => {
    const counts = countsOf(s.findingCounts);
    const state = reportState(s, now);
    return { s, counts, state, urgency: urgencyOf(state, counts, s.healthScore) };
  });
  const hostings = [...new Set(sites.map((s) => s.hosting).filter(Boolean))].sort() as string[];

  const term = (sp.q ?? "").trim().toLowerCase();
  const filtered = rows
    .filter(({ s }) => !term || `${s.name} ${s.url} ${s.client?.name ?? ""}`.toLowerCase().includes(term))
    .filter(({ s }) => !sp.cliente || (sp.cliente === "sin" ? !s.client : s.client?.id === sp.cliente))
    .filter(({ s }) => !sp.hosting || s.hosting === sp.hosting)
    .filter(({ state }) => !sp.reporte || state === sp.reporte)
    .filter(({ counts }) =>
      !sp.severidad
        ? true
        : sp.severidad === "critical"
          ? counts.critical > 0
          : sp.severidad === "high"
            ? counts.critical + counts.high > 0
            : counts.critical + counts.high + counts.medium + counts.low === 0,
    )
    .sort((a, b) => b.urgency - a.urgency || a.s.name.localeCompare(b.s.name));

  const active = rows.filter((r) => r.state !== "paused");
  const summary = {
    total: rows.length,
    critical: active.filter((r) => r.counts.critical > 0).length,
    silent: active.filter((r) => r.state === "silent").length,
    late: active.filter((r) => r.state === "late").length,
    updates: active.reduce((a, r) => a + r.s.pendingUpdates, 0),
  };

  const feedAgeH = feed.success?.finishedAt ? (now.getTime() - feed.success.finishedAt.getTime()) / 3600_000 : null;
  const feedStale = feedAgeH === null || feedAgeH > FEED_STALE_HOURS;
  const filtering = !!(term || sp.cliente || sp.hosting || sp.reporte || sp.severidad);

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e8ec] bg-white px-6 py-3">
        <div>
          <h1 className="font-brand text-base font-semibold">Monitor WP</h1>
          <p className="text-xs text-[#5d6b77]">
            {archived ? "Sitios dados de baja" : "Estado técnico y de seguridad de los sitios WordPress · ordenado por urgencia"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/monitor/guia" className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">
            Guía de instalación
          </Link>
          <a href="/api/monitor/plugin" className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">
            ↓ Descargar plugin
          </a>
          {canManage && !archived && (
            <Link
              href="/monitor/nuevo"
              className="rounded-lg bg-[#0bdbcf] px-3 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]"
            >
              + Agregar sitio
            </Link>
          )}
        </div>
      </header>

      <div className="relative flex-1 space-y-5 overflow-y-auto p-6">
        {!isMonitorConfigured() && (
          <div className="rounded-xl border border-[#fda565] bg-[#feede6] px-4 py-3 text-sm text-[#9a4a1e]">
            <strong>Falta configurar MONITOR_ENCRYPTION_KEY</strong> en las variables de entorno. Sin ella no se pueden registrar sitios
            ni verificar sus reportes. Revisa la <Link href="/monitor/guia#rgc" className="underline">guía</Link>.
          </div>
        )}
        {!archived && feedStale && (
          <div className="rounded-xl border border-[#d21f3c] bg-[#fdeef0] px-4 py-3 text-sm text-[#a01830]">
            <strong>
              {feedAgeH === null
                ? "El feed de vulnerabilidades nunca se ha sincronizado."
                : `El feed de vulnerabilidades no se sincroniza hace ${Math.floor(feedAgeH / 24)} días.`}
            </strong>{" "}
            Mientras tanto, un sitio «sin hallazgos» puede tener vulnerabilidades que no estamos viendo.
            {feed.last?.status === "failed" && feed.last.error && <> Último error: {feed.last.error}</>}
          </div>
        )}

        {!archived && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Sitios monitoreados" value={summary.total} />
            <Stat label="Con hallazgos críticos" value={summary.critical} tone={summary.critical ? "red" : undefined} />
            <Stat
              label="Silenciosos / atrasados"
              value={`${summary.silent} / ${summary.late}`}
              tone={summary.silent ? "red" : summary.late ? "amber" : undefined}
            />
            <Stat label="Actualizaciones pendientes" value={summary.updates} />
          </div>
        )}

        <form className="flex flex-wrap items-center gap-2">
          {archived && <input type="hidden" name="estado" value="baja" />}
          <input
            name="q"
            defaultValue={sp.q}
            placeholder="Buscar sitio, URL o cliente…"
            className="w-60 rounded-lg border border-[#e4e8ec] px-3 py-2 text-sm outline-none focus:border-[#0bdbcf]"
          />
          <select name="cliente" defaultValue={sp.cliente ?? ""} className={selectCls} aria-label="Cliente">
            <option value="">Todos los clientes</option>
            <option value="sin">Sin cliente</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select name="severidad" defaultValue={sp.severidad ?? ""} className={selectCls} aria-label="Severidad">
            <option value="">Cualquier severidad</option>
            <option value="critical">Con críticos</option>
            <option value="high">Con críticos o altos</option>
            <option value="none">Sin hallazgos</option>
          </select>
          <select name="reporte" defaultValue={sp.reporte ?? ""} className={selectCls} aria-label="Estado de reporte">
            <option value="">Cualquier estado de reporte</option>
            {(Object.keys(REPORT_META) as ReportState[]).map((k) => (
              <option key={k} value={k}>
                {REPORT_META[k].label}
              </option>
            ))}
          </select>
          {hostings.length > 0 && (
            <select name="hosting" defaultValue={sp.hosting ?? ""} className={selectCls} aria-label="Hosting">
              <option value="">Todos los hostings</option>
              {hostings.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          )}
          <button className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">Filtrar</button>
          {filtering && (
            <Link href={archived ? "/monitor?estado=baja" : "/monitor"} className="text-xs text-[#5d6b77] hover:underline">
              Limpiar
            </Link>
          )}
          <Link href={archived ? "/monitor" : "/monitor?estado=baja"} className="ml-auto text-xs text-[#5d6b77] hover:underline">
            {archived ? "← Volver a los sitios activos" : "Ver dados de baja"}
          </Link>
        </form>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#d5dbe1] bg-white px-6 py-14 text-center">
            <p className="font-semibold">
              {filtering ? "Ningún sitio coincide con los filtros" : archived ? "No hay sitios dados de baja" : "Aún no hay sitios registrados"}
            </p>
            {!filtering && !archived && (
              <p className="mx-auto mt-1 max-w-md text-sm text-[#5d6b77]">
                Agrega un sitio, instala el plugin y pega su bloque en wp-config.php. En unos minutos aparece acá con su inventario.
              </p>
            )}
            {canManage && !filtering && !archived && (
              <Link
                href="/monitor/nuevo"
                className="mt-4 inline-block rounded-lg bg-[#0bdbcf] px-4 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]"
              >
                + Agregar sitio
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#e4e8ec] bg-white">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="border-b border-[#e4e8ec] bg-[#f8fafb] text-left text-xs text-[#5d6b77]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Sitio</th>
                  <th className="px-3 py-2.5 font-semibold">Cliente</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Score</th>
                  <th className="px-3 py-2.5 font-semibold">Hallazgos</th>
                  <th className="px-3 py-2.5 font-semibold">WordPress</th>
                  <th className="px-3 py-2.5 font-semibold">PHP</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Updates</th>
                  <th className="px-3 py-2.5 font-semibold">Último reporte</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ s, counts, state }) => {
                  const tone = scoreTone(s.healthScore, counts);
                  return (
                    <tr key={s.id} className="border-b border-[#f1f3f4] last:border-0 hover:bg-[#f8fafb]">
                      <td className="px-4 py-3">
                        <Link href={`/monitor/${s.id}`} className="font-semibold hover:text-[#08a89f] hover:underline">
                          {s.name}
                        </Link>
                        <div className="max-w-[260px] truncate text-xs text-[#5d6b77]">{s.url.replace(/^https?:\/\//, "")}</div>
                      </td>
                      <td className="px-3 py-3 text-[#4b5563]">{s.client?.name ?? <span className="text-[#9ca3af]">—</span>}</td>
                      <td className="px-3 py-3 text-center">
                        <span className={`inline-block min-w-9 rounded-full px-2 py-0.5 text-xs font-bold ${tone.cls}`}>{tone.label}</span>
                      </td>
                      <td className="px-3 py-3">
                        <SeverityChips counts={counts} />
                      </td>
                      <td className="px-3 py-3 font-mono text-xs">{s.wpVersion ?? "—"}</td>
                      <td className="px-3 py-3 font-mono text-xs">{s.phpVersion ?? "—"}</td>
                      <td className="px-3 py-3 text-center">
                        {s.pendingUpdates > 0 ? (
                          <span className="rounded bg-[#fdf1e3] px-1.5 py-0.5 text-xs font-semibold text-[#9a4a1e]">{s.pendingUpdates}</span>
                        ) : (
                          <span className="text-xs text-[#9ca3af]">0</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          title={REPORT_META[state].hint}
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${REPORT_META[state].cls}`}
                        >
                          {REPORT_META[state].label}
                        </span>
                        <div className="mt-0.5 text-[11px] text-[#7f7f7f]">
                          {s.lastSeenAt ? relative(s.lastSeenAt) : "nunca"}
                          {s.deliveryIssue && (
                            <span className="ml-1 text-[#9a4a1e]" title={s.deliveryIssue}>
                              · con fallas
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-[11px] text-[#7f7f7f]">
          Datos de vulnerabilidades: Wordfence Intelligence (Defiant, Inc.) · Fin de soporte: endoflife.date · Metadatos de plugins y
          themes: wordpress.org. Esta información es confidencial: no la exportes ni la compartas fuera de RGC.
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "red" | "amber" }) {
  const cls = tone === "red" ? "text-[#a01830]" : tone === "amber" ? "text-[#9a4a1e]" : "";
  return (
    <div className="rounded-xl border border-[#e4e8ec] bg-white p-4">
      <div className="text-sm text-[#6b7280]">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${cls}`}>{value}</div>
    </div>
  );
}

function SeverityChips({ counts }: { counts: ReturnType<typeof countsOf> }) {
  const items = (["critical", "high", "medium", "low"] as const).filter((k) => counts[k] > 0);
  if (items.length === 0) return <span className="text-xs text-[#0a7a52]">Sin hallazgos</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((k) => (
        <span key={k} title={SEVERITY_META[k].label} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${SEVERITY_META[k].cls}`}>
          {counts[k]} {SEVERITY_META[k].label.toLowerCase()}
          {counts[k] === 1 ? "" : "s"}
        </span>
      ))}
    </div>
  );
}
