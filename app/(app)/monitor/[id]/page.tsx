import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { clientIp } from "@/lib/rateLimit";
import { relative, shortDate } from "@/lib/format";
import { swKey } from "@/lib/monitor/evaluate";
import type { SiteEnvironment } from "@/lib/monitor/schema";
import {
  countsOf,
  daysSince,
  FINDING_KIND_LABEL,
  REPORT_META,
  reportState,
  scoreTone,
  SEVERITY_META,
  severityOf,
} from "@/lib/monitor/labels";
import { SubmitButton } from "@/components/SubmitButton";
import { WpConfigPanel } from "@/components/monitor/WpConfigPanel";
import { deleteMonitoredSite, ignoreFinding, reopenFinding, restoreMonitoredSite } from "../actions";

export const dynamic = "force-dynamic";

const card = "rounded-2xl border border-[#e4e8ec] bg-white";
const h2 = "text-sm font-semibold";

export default async function MonitorSitePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nuevo?: string; error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasAccess(user.capabilities, "monitor.view")) redirect("/mi-espacio");
  const canManage = hasAccess(user.capabilities, "monitor.manage");

  const site = await prisma.monitoredSite.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, name: true } },
      components: { orderBy: [{ type: "asc" }, { name: "asc" }] },
      findings: { orderBy: { detectedAt: "desc" } },
      events: { orderBy: { at: "desc" }, take: 60 },
      snapshots: { orderBy: { receivedAt: "desc" }, take: 60, select: { receivedAt: true, healthScore: true } },
    },
  });
  if (!site) notFound();

  // Sección 10: "quién vio qué y cuándo".
  await logAudit({ type: "monitor_site_viewed", actorId: user.id, actorEmail: user.email, ip: await clientIp(), detail: `siteId=${site.id}` });

  const slugs = site.components.filter((c) => c.type !== "core");
  const [software, ignoredBy] = await Promise.all([
    prisma.monitorSoftwareInfo.findMany({
      where: {
        OR: [
          { type: "plugin", slug: { in: slugs.filter((c) => c.type === "plugin").map((c) => c.slug) } },
          { type: "theme", slug: { in: slugs.filter((c) => c.type === "theme").map((c) => c.slug) } },
        ],
      },
    }),
    prisma.user.findMany({
      where: { id: { in: site.findings.map((f) => f.ignoredById).filter((x): x is string => !!x) } },
      select: { id: true, name: true },
    }),
  ]);
  const swInfo = new Map(software.map((s) => [swKey(s.type, s.slug), s]));
  const userName = new Map(ignoredBy.map((u) => [u.id, u.name]));

  const now = new Date();
  const env = site.environment as unknown as SiteEnvironment | null;
  const counts = countsOf(site.findingCounts);
  const state = reportState(site, now);
  const tone = scoreTone(site.healthScore, counts);
  const bySeverity = (a: { severity: string }, b: { severity: string }) =>
    SEVERITY_META[severityOf(b.severity)].weight - SEVERITY_META[severityOf(a.severity)].weight;
  const open = site.findings.filter((f) => f.status === "open").sort(bySeverity);
  const ignored = site.findings.filter((f) => f.status === "ignored").sort(bySeverity);
  const resolved = site.findings.filter((f) => f.status === "resolved" && f.resolvedAt && daysSince(f.resolvedAt, now)! <= 90);
  const resolvedVulns = resolved.filter((f) => f.kind === "vulnerability");
  const avgFixDays = resolvedVulns.length
    ? resolvedVulns.reduce((a, f) => a + (f.resolvedAt!.getTime() - f.detectedAt.getTime()) / 86_400_000, 0) / resolvedVulns.length
    : null;
  const plugins = site.components.filter((c) => c.type === "plugin");
  const themes = site.components.filter((c) => c.type === "theme");
  const updates = site.components.filter((c) => c.updateVersion).sort((a, b) => (a.updateSeenAt?.getTime() ?? 0) - (b.updateSeenAt?.getTime() ?? 0));
  const uncovered = slugs.filter((c) => {
    const i = swInfo.get(swKey(c.type, c.slug));
    return i ? !i.inRepo : c.source !== "repo";
  });
  const showOnboarding = !site.archivedAt && (sp.nuevo === "1" || !site.lastSeenAt);
  const reportedHost = site.reportedUrl ? hostOf(site.reportedUrl) : null;
  const hostMismatch = reportedHost && hostOf(site.url) && reportedHost !== hostOf(site.url);

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e4e8ec] bg-white px-6 py-3">
        <Link href="/monitor" className="text-xs text-[#5d6b77] hover:underline">
          ← Monitor WP
        </Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-brand text-base font-semibold">{site.name}</h1>
              <span title="Score de salud (para priorizar)" className={`rounded-full px-2 py-0.5 text-xs font-bold ${tone.cls}`}>
                {tone.label}
              </span>
              <span title={REPORT_META[state].hint} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${REPORT_META[state].cls}`}>
                {REPORT_META[state].label}
              </span>
              {site.archivedAt && <span className="rounded-full bg-[#f1f3f4] px-2 py-0.5 text-[11px] font-semibold text-[#5d6b77]">Dado de baja</span>}
            </div>
            <p className="mt-0.5 text-xs text-[#5d6b77]">
              <a href={site.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">
                {site.url.replace(/^https?:\/\//, "")} ↗
              </a>
              {site.client && <> · {site.client.name}</>}
              {site.hosting && <> · {site.hosting}</>}
              {" · "}
              {site.lastSeenAt ? `último reporte ${relative(site.lastSeenAt)}` : "sin reportes todavía"}
            </p>
          </div>
          {canManage && !site.archivedAt && (
            <Link href={`/monitor/${site.id}/editar`} className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">
              Editar
            </Link>
          )}
        </div>
      </header>

      <div className="relative flex-1 space-y-5 overflow-y-auto p-6">
        {site.archivedAt && (
          <section className={`${card} border-[#d5dbe1] p-4`}>
            <p className="text-sm text-[#4b5563]">
              Este sitio se dio de baja el {shortDate(site.archivedAt)}. RGC rechaza sus reportes y su secreto fue revocado. El historial se
              conserva hasta que lo elimines.
            </p>
            {canManage && (
              <div className="mt-3 flex flex-wrap items-end gap-4">
                <form action={restoreMonitoredSite}>
                  <input type="hidden" name="id" value={site.id} />
                  <SubmitButton className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">
                    Reactivar (con secreto nuevo)
                  </SubmitButton>
                </form>
                <form action={deleteMonitoredSite} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={site.id} />
                  <label className="text-xs text-[#5d6b77]">
                    Para eliminar todo el historial escribe el nombre del sitio:
                    <input name="confirm" required className="mt-1 block w-64 rounded-lg border border-[#e4e8ec] px-3 py-2 text-sm" />
                  </label>
                  <SubmitButton className="rounded-lg border border-[#d21f3c] bg-white px-3 py-2 text-sm font-semibold text-[#a01830] hover:bg-[#fdeef0]">
                    Eliminar definitivamente
                  </SubmitButton>
                </form>
              </div>
            )}
            {sp.error === "confirmar" && <p className="mt-2 text-sm text-[#a01830]">El nombre no coincide; no se eliminó nada.</p>}
          </section>
        )}

        {showOnboarding && (
          <section className={`${card} border-[#0bdbcf] p-5`}>
            <h2 className="font-semibold">{sp.nuevo === "1" ? "Sitio registrado: conéctalo en 4 pasos" : "Este sitio aún no envía su primer reporte"}</h2>
            <ol className="mt-3 grid gap-3 text-sm md:grid-cols-4">
              <Step n={1} title="Copia la configuración">
                Abajo: «Ver bloque para wp-config.php» y «Copiar».
              </Step>
              <Step n={2} title="Pégala en wp-config.php">
                Por FTP o el administrador de archivos del hosting, antes de <code>{"/* That's all, stop editing! */"}</code>.
              </Step>
              <Step n={3} title="Instala el plugin">
                <a href="/api/monitor/plugin" className="font-semibold text-[#08a89f] hover:underline">
                  Descarga el .zip
                </a>{" "}
                y súbelo en Plugins → Añadir nuevo → Subir plugin. Actívalo.
              </Step>
              <Step n={4} title="Envía el primer reporte">
                En Ajustes → Monitor WP RCD, «Enviar ahora». Recarga esta página.
              </Step>
            </ol>
            <div className="mt-4 border-t border-[#f1f3f4] pt-4">
              <WpConfigPanel siteId={site.id} canManage={canManage} autoOpen />
            </div>
            <p className="mt-3 text-xs text-[#7f7f7f]">
              Sitios con poco tráfico: configura un cron real para que el reporte diario no dependa de las visitas.{" "}
              <Link href="/monitor/guia#cron" className="underline">
                Cómo hacerlo
              </Link>
            </p>
          </section>
        )}

        {(site.deliveryIssue || hostMismatch || env?.site.multisite) && !site.archivedAt && (
          <div className="space-y-2">
            {site.deliveryIssue && <Banner tone="amber">El plugin informó problemas de envío: {site.deliveryIssue}</Banner>}
            {hostMismatch && (
              <Banner tone="amber">
                El sitio reporta la URL <strong>{site.reportedUrl}</strong>, distinta a la registrada. Si se migró, actualiza la URL; si no,
                revisa que el bloque de wp-config.php no se haya copiado a otro sitio.
              </Banner>
            )}
            {env?.site.multisite && <Banner tone="amber">Instalación multisite: en esta versión solo se inventaría el sitio principal.</Banner>}
          </div>
        )}

        {env && (
          <div className="grid gap-5 xl:grid-cols-3">
            <section className={`${card} p-4 xl:col-span-2`}>
              <h2 className={h2}>Entorno</h2>
              <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <Item label="WordPress" value={env.core.version} sub={env.core.update ? `Disponible ${env.core.update}` : "Al día según el sitio"} warn={!!env.core.update} />
                <Item label="PHP" value={env.server.php} />
                <Item label="Base de datos" value={env.server.db_version ?? "—"} sub={env.server.db_server ?? undefined} />
                <Item label="Servidor web" value={env.server.software ?? "No detectable"} />
                <Item label="Memoria PHP" value={env.server.memory_limit ?? "—"} sub={env.server.wp_memory_limit ? `WP_MEMORY_LIMIT ${env.server.wp_memory_limit}` : undefined} />
                <Item
                  label="Límites"
                  value={`${env.server.max_execution_time ?? "—"} s`}
                  sub={`Subida ${env.server.upload_max_filesize ?? "—"} · POST ${env.server.post_max_size ?? "—"}`}
                />
                <Item label="Certificado SSL" value={sslLabel(env, now)} warn={sslWarn(env, now)} sub={env.config.ssl.issuer ?? undefined} />
                <Item label="Zona horaria" value={env.server.timezone ?? "—"} sub={env.site.environment_type ? `Entorno: ${env.site.environment_type}` : undefined} />
                <Item label="Plugin de monitoreo" value={site.pluginVersion ?? "—"} sub={site.lastCollectAt ? `Recolectado ${relative(site.lastCollectAt)}` : undefined} />
              </dl>
            </section>
            <section className={`${card} p-4`}>
              <h2 className={h2}>Tendencia del score</h2>
              <Sparkline points={[...site.snapshots].reverse().map((s) => s.healthScore)} />
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#5d6b77]">Hallazgos abiertos</dt>
                  <dd className="font-semibold">{counts.critical + counts.high + counts.medium + counts.low}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5d6b77]">Vulnerabilidades resueltas (90 días)</dt>
                  <dd className="font-semibold">{resolvedVulns.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5d6b77]">Tiempo medio de parcheo</dt>
                  <dd className="font-semibold">{avgFixDays === null ? "—" : `${avgFixDays.toFixed(1)} días`}</dd>
                </div>
              </dl>
            </section>
          </div>
        )}

        <section id="hallazgos" className={`${card} p-4`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={h2}>Hallazgos abiertos ({open.length})</h2>
            {uncovered.length > 0 && (
              <span className="text-xs text-[#9a4a1e]">
                {uncovered.length} componente{uncovered.length === 1 ? "" : "s"} fuera del repositorio: sin cobertura garantizada del feed
              </span>
            )}
          </div>
          {sp.error === "motivo" && <p className="mt-2 text-sm text-[#a01830]">Para ignorar un hallazgo escribe un motivo de al menos 10 caracteres.</p>}
          {open.length === 0 ? (
            <p className="mt-3 text-sm text-[#5d6b77]">
              {site.lastSeenAt ? "Sin hallazgos abiertos." : "Los hallazgos aparecen después del primer reporte."}
              {site.lastSeenAt && uncovered.length > 0 && " Ojo: los componentes sin cobertura no se pueden verificar contra el feed."}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#f1f3f4]">
              {open.map((f) => (
                <FindingRow key={f.id} f={f}>
                  {canManage && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-[#5d6b77] hover:underline">Marcar como revisado / no aplica…</summary>
                      <form action={ignoreFinding} className="mt-2 flex flex-wrap items-start gap-2">
                        <input type="hidden" name="findingId" value={f.id} />
                        <textarea
                          name="reason"
                          required
                          minLength={10}
                          maxLength={500}
                          rows={2}
                          placeholder="Motivo (obligatorio): ej. falso positivo, el sitio usa la rama 3.x parchada…"
                          className="w-full max-w-lg rounded-lg border border-[#e4e8ec] px-3 py-2 text-sm outline-none focus:border-[#0bdbcf]"
                        />
                        <SubmitButton className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">
                          Ignorar con este motivo
                        </SubmitButton>
                      </form>
                    </details>
                  )}
                </FindingRow>
              ))}
            </ul>
          )}

          {ignored.length > 0 && (
            <details className="mt-4 border-t border-[#f1f3f4] pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-[#5d6b77]">Ignorados ({ignored.length})</summary>
              <ul className="mt-2 divide-y divide-[#f1f3f4]">
                {ignored.map((f) => (
                  <FindingRow key={f.id} f={f} muted>
                    <p className="mt-1 text-xs text-[#4b5563]">
                      <strong>Motivo:</strong> {f.ignoredReason} — {userName.get(f.ignoredById ?? "") ?? "alguien"}, {f.ignoredAt ? relative(f.ignoredAt) : ""}
                    </p>
                    {canManage && (
                      <form action={reopenFinding} className="mt-1">
                        <input type="hidden" name="findingId" value={f.id} />
                        <SubmitButton className="text-xs text-[#08a89f] hover:underline">Volver a abrir</SubmitButton>
                      </form>
                    )}
                  </FindingRow>
                ))}
              </ul>
            </details>
          )}
          {resolved.length > 0 && (
            <details className="mt-4 border-t border-[#f1f3f4] pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-[#5d6b77]">Resueltos en los últimos 90 días ({resolved.length})</summary>
              <ul className="mt-2 divide-y divide-[#f1f3f4]">
                {resolved.map((f) => (
                  <FindingRow key={f.id} f={f} muted>
                    <p className="mt-1 text-xs text-[#0a7a52]">
                      Resuelto {relative(f.resolvedAt!)} · tardó {Math.max(0, Math.round((f.resolvedAt!.getTime() - f.detectedAt.getTime()) / 86_400_000))} días
                    </p>
                  </FindingRow>
                ))}
              </ul>
            </details>
          )}
        </section>

        {updates.length > 0 && (
          <section className={`${card} p-4`}>
            <h2 className={h2}>Actualizaciones pendientes ({updates.length})</h2>
            <ul className="mt-3 divide-y divide-[#f1f3f4] text-sm">
              {updates.map((c) => {
                const days = daysSince(c.updateSeenAt, now) ?? 0;
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium">{c.name}</span>{" "}
                      <span className="font-mono text-xs text-[#5d6b77]">
                        {c.version} → {c.updateVersion}
                      </span>
                    </span>
                    <span className={`text-xs ${days > 30 ? "font-semibold text-[#9a4a1e]" : "text-[#5d6b77]"}`}>
                      {days === 0 ? "disponible desde hoy" : `disponible desde hace ${days} día${days === 1 ? "" : "s"}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {env && (
          <section className={`${card} p-4`}>
            <h2 className={h2}>Señales de configuración</h2>
            <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <Check ok={!env.config.wp_debug_display} label="Errores no visibles en pantalla" bad="WP_DEBUG_DISPLAY activo" />
              <Check ok={!env.config.wp_debug} label="WP_DEBUG desactivado" bad="WP_DEBUG activo" />
              <Check ok={env.config.disallow_file_edit || env.config.disallow_file_mods} label="Editor de archivos deshabilitado" bad="Editor de archivos habilitado" />
              <Check ok={!env.config.admin_username_exists} label="Sin usuario «admin»" bad="Existe el usuario «admin»" />
              <Check ok={env.config.admin_count <= 3} label={`${env.config.admin_count} administrador(es)`} bad={`${env.config.admin_count} administradores`} />
              <Check
                ok={!env.config.users_can_register}
                label="Registro de usuarios cerrado"
                bad={`Registro abierto (rol: ${env.config.default_role ?? "—"})`}
              />
              <Check ok={!env.config.xmlrpc_enabled} label="XML-RPC deshabilitado" bad="XML-RPC habilitado" />
              <Check ok={env.config.https} label="HTTPS" bad="Sin HTTPS" />
              <Check ok={env.config.blog_public} label="Indexable por buscadores" bad="No indexable" neutral />
              <Check ok={!env.config.disable_wp_cron} label="WP-Cron por visitas" bad="DISABLE_WP_CRON (requiere cron del sistema)" neutral />
              <Check
                ok={env.core.db_version === null || env.core.db_version_expected === null || env.core.db_version >= env.core.db_version_expected}
                label="Base de datos de WordPress al día"
                bad="Actualización de BD pendiente"
              />
            </ul>
          </section>
        )}

        {plugins.length > 0 && (
          <section className={`${card} overflow-hidden`}>
            <h2 className={`${h2} px-4 pt-4`}>Plugins ({plugins.length})</h2>
            <ComponentTable rows={plugins} info={swInfo} now={now} />
          </section>
        )}
        {themes.length > 0 && (
          <section className={`${card} overflow-hidden`}>
            <h2 className={`${h2} px-4 pt-4`}>Themes ({themes.length})</h2>
            <ComponentTable rows={themes} info={swInfo} now={now} />
          </section>
        )}

        <div className="grid gap-5 xl:grid-cols-2">
          <section className={`${card} p-4`}>
            <h2 className={h2}>Qué cambió (timeline)</h2>
            {site.events.length === 0 ? (
              <p className="mt-3 text-sm text-[#5d6b77]">Los cambios aparecen a partir del segundo reporte.</p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-sm">
                {site.events.map((e) => (
                  <li key={e.id} className="flex gap-3">
                    <span className="w-20 shrink-0 text-xs text-[#7f7f7f]">{shortDate(e.at)}</span>
                    <span className={EVENT_CLS[e.kind] ?? ""}>{e.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {!site.archivedAt && (
            <section className={`${card} p-4`}>
              <h2 className={h2}>Configuración del sitio (wp-config.php)</h2>
              <p className="mb-3 mt-1 text-xs text-[#5d6b77]">
                ID público <code className="rounded bg-[#f1f3f4] px-1">{site.publicId}</code> · secreto generado {relative(site.secretRotatedAt)}. Rótalo si
                sospechas que se filtró o si cambia quién administra el sitio.
              </p>
              <WpConfigPanel siteId={site.id} canManage={canManage} />
            </section>
          )}
        </div>

        {site.notes && (
          <section className={`${card} p-4`}>
            <h2 className={h2}>Notas internas</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-[#4b5563]">{site.notes}</p>
          </section>
        )}
      </div>
    </div>
  );
}

const EVENT_CLS: Record<string, string> = {
  removed: "text-[#5d6b77] line-through decoration-[#9ca3af]",
  downgraded: "text-[#9a4a1e]",
  added: "text-[#0a7a52]",
};

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function sslDays(env: SiteEnvironment, now: Date): number | null {
  return env.config.ssl.valid_to ? Math.floor((Date.parse(env.config.ssl.valid_to) - now.getTime()) / 86_400_000) : null;
}
function sslLabel(env: SiteEnvironment, now: Date): string {
  if (!env.config.https) return "Sin HTTPS";
  const d = sslDays(env, now);
  if (d === null) return env.config.ssl.checked ? "No verificable" : "Sin verificar";
  return d < 0 ? `Vencido hace ${-d} días` : `Vence en ${d} días`;
}
function sslWarn(env: SiteEnvironment, now: Date): boolean {
  const d = sslDays(env, now);
  return !env.config.https || (d !== null && d < 21);
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="rounded-xl bg-[#f8fafb] p-3">
      <div className="flex items-center gap-2 font-semibold">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#081826] text-xs text-white">{n}</span>
        {title}
      </div>
      <p className="mt-1.5 text-xs text-[#4b5563]">{children}</p>
    </li>
  );
}

function Banner({ tone, children }: { tone: "amber" | "red"; children: ReactNode }) {
  const cls = tone === "red" ? "border-[#d21f3c] bg-[#fdeef0] text-[#a01830]" : "border-[#fda565] bg-[#feede6] text-[#9a4a1e]";
  return <div className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>{children}</div>;
}

function Item({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-[#5d6b77]">{label}</dt>
      <dd className={`font-medium ${warn ? "text-[#9a4a1e]" : ""}`}>{value}</dd>
      {sub && <dd className="truncate text-[11px] text-[#7f7f7f]" title={sub}>{sub}</dd>}
    </div>
  );
}

function Check({ ok, label, bad, neutral }: { ok: boolean; label: string; bad: string; neutral?: boolean }) {
  return (
    <li className="flex items-start gap-2">
      <span aria-hidden className={ok ? "text-[#0a7a52]" : neutral ? "text-[#5d6b77]" : "text-[#d21f3c]"}>
        {ok ? "✓" : neutral ? "•" : "✗"}
      </span>
      <span className={ok ? "" : neutral ? "text-[#4b5563]" : "font-medium"}>{ok ? label : bad}</span>
    </li>
  );
}

type FindingLike = {
  severity: string;
  kind: string;
  title: string;
  detail: string | null;
  componentName: string | null;
  installed: string | null;
  fixedIn: string | null;
  cve: string | null;
  cvss: number | null;
  referenceUrl: string | null;
  detectedAt: Date;
};

function FindingRow({ f, muted, children }: { f: FindingLike; muted?: boolean; children?: ReactNode }) {
  const sev = SEVERITY_META[severityOf(f.severity)];
  return (
    <li className={`py-3 ${muted ? "opacity-75" : ""}`}>
      <div className="flex flex-wrap items-start gap-2">
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold ${sev.cls}`}>{sev.label}</span>
        <span className="shrink-0 rounded bg-[#f1f3f4] px-1.5 py-0.5 text-[11px] text-[#5d6b77]">{FINDING_KIND_LABEL[f.kind] ?? f.kind}</span>
        <span className="min-w-0 flex-1 text-sm font-medium">{f.title}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5d6b77]">
        {f.componentName && (
          <span>
            {f.componentName}
            {f.installed && <span className="font-mono"> {f.installed}</span>}
            {f.fixedIn && (
              <>
                {" → "}
                <span className="font-mono font-semibold text-[#0a7a52]">corregido en {f.fixedIn}</span>
              </>
            )}
          </span>
        )}
        {f.cvss !== null && <span>CVSS {f.cvss.toFixed(1)}</span>}
        {f.cve && (
          <a href={`https://www.cve.org/CVERecord?id=${encodeURIComponent(f.cve)}`} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">
            {f.cve} ↗
          </a>
        )}
        {f.referenceUrl && (
          <a href={f.referenceUrl} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">
            Referencia ↗
          </a>
        )}
        <span>detectado {relative(f.detectedAt)}</span>
      </div>
      {f.detail && <p className="mt-1 text-xs text-[#4b5563]">{f.detail}</p>}
      {children}
    </li>
  );
}

type ComponentLike = {
  id: string;
  type: string;
  slug: string;
  name: string;
  version: string;
  isActive: boolean;
  isMustUse: boolean;
  parentSlug: string | null;
  autoUpdate: boolean;
  source: string;
  updateVersion: string | null;
};
type InfoLike = { inRepo: boolean; closed: boolean; lastUpdated: Date | null };

function ComponentTable({ rows, info, now }: { rows: ComponentLike[]; info: Map<string, InfoLike>; now: Date }) {
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-y border-[#e4e8ec] bg-[#f8fafb] text-left text-xs text-[#5d6b77]">
          <tr>
            <th className="px-4 py-2 font-semibold">Nombre</th>
            <th className="px-3 py-2 font-semibold">Versión</th>
            <th className="px-3 py-2 font-semibold">Estado</th>
            <th className="px-3 py-2 font-semibold">Origen</th>
            <th className="px-3 py-2 font-semibold">Última versión del autor</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const i = info.get(swKey(c.type, c.slug));
            const months = i?.lastUpdated ? Math.floor((now.getTime() - i.lastUpdated.getTime()) / (30.44 * 86_400_000)) : null;
            return (
              <tr key={c.id} className="border-b border-[#f1f3f4] last:border-0">
                <td className="px-4 py-2">
                  <div className="font-medium">{c.name}</div>
                  <div className="font-mono text-[11px] text-[#7f7f7f]">
                    {c.slug}
                    {c.parentSlug && ` · hijo de ${c.parentSlug}`}
                  </div>
                </td>
                <td className="px-3 py-2 font-mono text-xs">
                  {c.version}
                  {c.updateVersion && <span className="ml-1 rounded bg-[#fdf1e3] px-1 text-[#9a4a1e]">→ {c.updateVersion}</span>}
                </td>
                <td className="px-3 py-2 text-xs">
                  {c.isMustUse ? "Must-use" : c.isActive ? <span className="text-[#0a7a52]">Activo</span> : <span className="text-[#7f7f7f]">Inactivo</span>}
                  {c.autoUpdate && <span className="ml-1 text-[#7f7f7f]">· auto-update</span>}
                </td>
                <td className="px-3 py-2 text-xs">
                  {i?.closed ? (
                    <span className="font-semibold text-[#a01830]">Retirado del repositorio</span>
                  ) : i?.inRepo || (!i && c.source === "repo") ? (
                    "wordpress.org"
                  ) : (
                    <span className="text-[#9a4a1e]" title="Premium o a medida: puede no estar en el feed de vulnerabilidades.">
                      {c.source === "external" ? "Externo (premium)" : "Fuera del repositorio"} · sin cobertura
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-xs">
                  {months === null ? (
                    <span className="text-[#9ca3af]">—</span>
                  ) : (
                    <span className={months > 24 ? "font-semibold text-[#a01830]" : months > 12 ? "text-[#9a4a1e]" : ""}>
                      {months === 0 ? "este mes" : `hace ${months} mes${months === 1 ? "" : "es"}`}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Sparkline({ points }: { points: (number | null)[] }) {
  const values = points.filter((p): p is number => p !== null);
  if (values.length < 2) return <p className="mt-3 text-sm text-[#5d6b77]">Se dibuja a partir del segundo reporte.</p>;
  const w = 280;
  const h = 64;
  const step = w / (values.length - 1);
  const y = (v: number) => h - (v / 100) * h;
  const d = values.map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = values.at(-1)!;
  return (
    <svg viewBox={`0 0 ${w} ${h + 4}`} className="mt-3 h-20 w-full" role="img" aria-label={`Score de los últimos ${values.length} reportes; actual ${last}`}>
      <line x1="0" x2={w} y1={y(75)} y2={y(75)} stroke="#e4e8ec" strokeDasharray="3 3" />
      <line x1="0" x2={w} y1={y(50)} y2={y(50)} stroke="#f3c2cb" strokeDasharray="3 3" />
      <path d={d} fill="none" stroke="#08a89f" strokeWidth="2" strokeLinejoin="round" />
      <circle cx={(values.length - 1) * step} cy={y(last)} r="3" fill="#08a89f" />
    </svg>
  );
}
