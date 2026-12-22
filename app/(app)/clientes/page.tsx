import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { clientParam } from "@/lib/requestFilters";
import { getSessionUser } from "@/lib/session";
import { isManager, clientVisibilityWhere } from "@/lib/authz";
import { withSlug } from "@/lib/slug";
import { Bar } from "@/components/ui";
import { hoursLabel } from "@/lib/format";
import { getHoursSummaries } from "@/lib/hoursLedger";
import { getStatuses } from "@/lib/statuses";

export const dynamic = "force-dynamic";

export default async function ClientesPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!isManager(user)) redirect("/mi-espacio");

  const clients = await prisma.client.findMany({
    where: clientVisibilityWhere(user),
    include: {
      requests: { where: { deletedAt: null }, select: { id: true, status: true } },
    },
    orderBy: { name: "asc" },
  });
  const summaries = await getHoursSummaries(clients);
  const statuses = await getStatuses();
  const finalCodes = new Set(statuses.filter((s) => s.isFinal).map((s) => s.code));

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e6e8eb] bg-white px-6 py-3">
        <h1 className="font-brand text-base font-semibold">Clientes</h1>
        <p className="text-xs text-[#6b7280]">
          {clients.length} clientes · bolsa de horas y solicitudes
        </p>
      </header>
      <div className="relative flex-1 overflow-y-auto p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {clients.map((c) => {
            const ledger = summaries.get(c.id)!;
            const pctRemaining =
              c.contractedHours > 0
                ? Math.min(100, (ledger.available / c.contractedHours) * 100)
                : 0;
            const open = c.requests.filter(
              (r) => !finalCodes.has(r.status),
            ).length;
            return (
              <div
                key={c.id}
                className="rounded-xl border border-[#e6e8eb] bg-white p-4"
              >
                <div className="flex items-center justify-between">
                  <Link href={`/clientes/${c.slug ?? withSlug(c.id, c.name)}`} className="font-semibold hover:text-[#08a89f] hover:underline">
                    {c.name}
                  </Link>
                  {c.code && (
                    <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-xs text-[#6b7280]">
                      {c.code}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-[#6b7280]">
                  <span>
                    {c.requests.length} solicitudes · {open} abiertas
                  </span>
                  <span className="flex gap-3">
                    <Link
                      href={`/tablero?cliente=${clientParam(c)}`}
                      className="font-semibold text-[#08a89f] hover:underline"
                    >
                      Ver tareas →
                    </Link>
                    <Link
                      href={`/clientes/${c.slug ?? withSlug(c.id, c.name)}/reporte`}
                      className="font-semibold text-[#08a89f] hover:underline"
                    >
                      Ver reporte →
                    </Link>
                  </span>
                </div>
                {c.contractedHours > 0 ? (
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-[#6b7280]">Bolsa disponible</span>
                      <span className="font-medium">
                        {hoursLabel(ledger.available)} / {hoursLabel(c.contractedHours)}{" "}
                        <span className="text-[#6b7280]">
                          cada {c.cycleMonths === 1 ? "mes" : `${c.cycleMonths} meses`}
                        </span>
                      </span>
                    </div>
                    <Bar
                      pct={pctRemaining}
                      color={
                        pctRemaining < 10 ? "#d21f3c" : pctRemaining < 30 ? "#c97416" : "#0e9f6e"
                      }
                    />
                    {ledger.currentExtra > 0 && (
                      <div className="mt-1 text-xs font-semibold text-[#d21f3c]">
                        +{hoursLabel(ledger.currentExtra)} extra este ciclo
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 text-xs text-[#6b7280]">
                    Sin bolsa configurada
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
