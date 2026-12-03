import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { SubmitButton } from "@/components/SubmitButton";
import { SiteFields, SITE_FORM_ERRORS } from "@/components/monitor/SiteFields";
import { createMonitoredSite } from "../actions";

export const dynamic = "force-dynamic";

export default async function NuevoSitioPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasAccess(user.capabilities, "monitor.manage")) redirect("/monitor");

  const [clients, hostingRows] = await Promise.all([
    prisma.client.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.monitoredSite.findMany({ where: { hosting: { not: null } }, distinct: ["hosting"], select: { hosting: true } }),
  ]);

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e4e8ec] bg-white px-6 py-3">
        <Link href="/monitor" className="text-xs text-[#5d6b77] hover:underline">
          ← Monitor WP
        </Link>
        <h1 className="mt-1 font-brand text-base font-semibold">Agregar sitio</h1>
      </header>

      <div className="relative flex-1 overflow-y-auto p-6">
        <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_320px]">
          <form action={createMonitoredSite} className="space-y-4">
            {error && SITE_FORM_ERRORS[error] && (
              <div className="rounded-lg border border-[#fda565] bg-[#feede6] px-3 py-2 text-sm text-[#9a4a1e]">{SITE_FORM_ERRORS[error]}</div>
            )}
            <SiteFields clients={clients} hostings={hostingRows.map((h) => h.hosting!).sort()} />
            <SubmitButton
              pendingLabel="Registrando…"
              className="rounded-lg bg-[#0bdbcf] px-4 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]"
            >
              Registrar y generar configuración
            </SubmitButton>
          </form>

          <aside className="h-fit rounded-2xl border border-[#e4e8ec] bg-white p-4 text-sm">
            <h2 className="font-semibold">Qué pasa después</h2>
            <ol className="mt-2 list-decimal space-y-2 pl-4 text-[#4b5563]">
              <li>RGC genera un identificador y un secreto únicos para este sitio.</li>
              <li>
                Copias el bloque de 3 líneas en el <code className="rounded bg-[#f1f3f4] px-1">wp-config.php</code> del sitio.
              </li>
              <li>Instalas y activas el plugin (lo descargas desde Monitor WP).</li>
              <li>En Ajustes → Monitor WP RCD aprietas «Enviar ahora» y el sitio aparece acá.</li>
            </ol>
            <p className="mt-3 text-xs text-[#7f7f7f]">
              El secreto queda cifrado en RGC. Puedes volver a verlo o rotarlo desde la ficha del sitio; cada vista queda registrada.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
