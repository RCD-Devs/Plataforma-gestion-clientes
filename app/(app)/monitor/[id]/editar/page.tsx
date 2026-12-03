import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { SubmitButton } from "@/components/SubmitButton";
import { SiteFields, SITE_FORM_ERRORS } from "@/components/monitor/SiteFields";
import { archiveMonitoredSite, updateMonitoredSite } from "../../actions";

export const dynamic = "force-dynamic";

export default async function EditarSitioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasAccess(user.capabilities, "monitor.manage")) redirect(`/monitor/${id}`);

  const [site, clients, hostingRows] = await Promise.all([
    prisma.monitoredSite.findUnique({
      where: { id },
      select: { id: true, name: true, url: true, clientId: true, hosting: true, notes: true, monitoringEnabled: true, archivedAt: true },
    }),
    prisma.client.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.monitoredSite.findMany({ where: { hosting: { not: null } }, distinct: ["hosting"], select: { hosting: true } }),
  ]);
  if (!site) notFound();
  if (site.archivedAt) redirect(`/monitor/${id}`);

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e4e8ec] bg-white px-6 py-3">
        <Link href={`/monitor/${id}`} className="text-xs text-[#5d6b77] hover:underline">
          ← {site.name}
        </Link>
        <h1 className="mt-1 font-brand text-base font-semibold">Editar sitio</h1>
      </header>

      <div className="relative flex-1 space-y-8 overflow-y-auto p-6">
        <form action={updateMonitoredSite} className="max-w-xl space-y-4">
          <input type="hidden" name="id" value={site.id} />
          {error && SITE_FORM_ERRORS[error] && (
            <div className="rounded-lg border border-[#fda565] bg-[#feede6] px-3 py-2 text-sm text-[#9a4a1e]">{SITE_FORM_ERRORS[error]}</div>
          )}
          <SiteFields clients={clients} hostings={hostingRows.map((h) => h.hosting!).sort()} site={site} />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="monitoringEnabled" defaultChecked={site.monitoringEnabled} className="mt-0.5" />
            <span>
              Monitoreo activo
              <span className="block text-xs text-[#7f7f7f]">
                En pausa, RGC rechaza sus reportes y el sitio no cuenta como silencioso (útil durante una migración).
              </span>
            </span>
          </label>
          <SubmitButton className="rounded-lg bg-[#0bdbcf] px-4 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]">
            Guardar cambios
          </SubmitButton>
        </form>

        <section className="max-w-xl rounded-2xl border border-[#f3c2cb] bg-white p-4">
          <h2 className="text-sm font-semibold text-[#a01830]">Dar de baja</h2>
          <p className="mt-1 text-sm text-[#4b5563]">
            Úsalo cuando dejamos de administrar el sitio. RGC deja de aceptar sus reportes y revoca su secreto de inmediato; el historial
            queda archivado y se puede eliminar después. Recuerda pedir que desinstalen el plugin y quiten el bloque del wp-config.php.
          </p>
          <form action={archiveMonitoredSite} className="mt-3">
            <input type="hidden" name="id" value={site.id} />
            <SubmitButton
              pendingLabel="Dando de baja…"
              className="rounded-lg border border-[#d21f3c] bg-white px-3 py-2 text-sm font-semibold text-[#a01830] hover:bg-[#fdeef0]"
            >
              Dar de baja el sitio
            </SubmitButton>
          </form>
        </section>
      </div>
    </div>
  );
}
