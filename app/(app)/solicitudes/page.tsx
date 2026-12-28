import Link from "next/link";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { requestVisibilityWhere } from "@/lib/authz";
import { Filters } from "@/components/Filters";
import { EditableTitle } from "@/components/EditableTitle";
import { avatarSrc, Avatar, PriorityTag, ClientTag } from "@/components/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { hoursLabel, relative } from "@/lib/format";
import { getUnreadRequestIds } from "@/lib/commentReads";
import { requestFilterWhere, filterOptions, canSeeArchived } from "@/lib/requestFilters";

export const dynamic = "force-dynamic";

export default async function SolicitudesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const sp = await searchParams;

  const where: Prisma.RequestWhereInput = {
    AND: [requestVisibilityWhere(user), await requestFilterWhere(sp, user)],
  };

  const [requests, { clients, users, teams, projects, statuses }] = await Promise.all([
    prisma.request.findMany({
      where,
      include: {
        client: true,
        assignee: true,
        timeEntries: { select: { hours: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    filterOptions(user),
  ]);

  const unreadIds =
    user.role === "CLIENTE"
      ? new Set<string>()
      : await getUnreadRequestIds(user.id, requests.map((r) => r.id));

  const totalHours = requests.reduce(
    (a, r) => a + r.timeEntries.reduce((x, t) => x + t.hours, 0),
    0,
  );

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e6e8eb] bg-white px-6 py-3">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-xs text-[#6b7280]">Espacio · Mantención</div>
            <h1 className="font-brand text-base font-semibold">Solicitudes</h1>
          </div>
          <Link
            href="/solicitar"
            className="rounded-lg bg-[#0bdbcf] px-3 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]"
          >
            + Nueva solicitud
          </Link>
        </div>
        <Filters
          clients={clients}
          users={users}
          teams={teams}
          projects={projects}
          statuses={statuses}
          hide={canSeeArchived(user) ? [] : ["archivadas"]}
        />
      </header>

      <div className="relative flex-1 overflow-y-auto p-6">
        <div className="mb-3 text-sm text-[#6b7280]">
          {requests.length} solicitudes · {hoursLabel(totalHours)} cargadas
        </div>
        <div className="overflow-hidden rounded-xl border border-[#e6e8eb] bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#e6e8eb] text-left text-xs text-[#6b7280]">
                <th className="w-10 py-2.5 pl-4 pr-0 text-right font-medium">#</th>
                <th className="px-4 py-2.5 font-medium">Solicitud</th>
                <th className="px-4 py-2.5 font-medium">Responsable</th>
                <th className="px-4 py-2.5 font-medium">Estado</th>
                <th className="px-4 py-2.5 font-medium">Prioridad</th>
                <th className="px-4 py-2.5 font-medium">Horas</th>
                <th className="px-4 py-2.5 font-medium">Actualizado</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r, i) => {
                const hrs = r.timeEntries.reduce((a, t) => a + t.hours, 0);
                return (
                  <tr
                    key={r.id}
                    className="border-b border-[#f3f4f6] last:border-0 hover:bg-[#f9fafb]"
                  >
                    <td className="py-3 pl-4 pr-0 text-right align-top text-xs tabular-nums text-[#9ca3af]">{i + 1}</td>
                    <td className="relative px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <ClientTag name={r.client.code || r.client.name} />
                        <span className="text-xs text-[#6b7280]">{r.key}</span>
                        {unreadIds.has(r.id) && (
                          <span
                            title="El cliente respondió y nadie lo ha visto"
                            className="relative z-10 h-1.5 w-1.5 shrink-0 rounded-full bg-[#d21f3c]"
                          />
                        )}
                      </div>
                      <div className="mt-0.5">
                        <EditableTitle
                          requestId={r.id}
                          href={`/solicitudes/${r.key}`}
                          title={r.title}
                          canEdit={!r.archivedAt}
                          className="font-medium"
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {r.assignee ? (
                        <span className="inline-flex items-center gap-2">
                          <Avatar
                            name={r.assignee.name} photo={avatarSrc(r.assignee)}
                            color={r.assignee.color}
                            size={22}
                          />
                          {r.assignee.name}
                        </span>
                      ) : (
                        <span className="text-[#6b7280]">Sin asignar</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3">
                      <PriorityTag priority={r.priority} />
                    </td>
                    <td className="px-4 py-3">
                      {hrs > 0 ? hoursLabel(hrs) : "—"}
                    </td>
                    <td className="px-4 py-3 text-[#6b7280]">
                      {relative(r.updatedAt)}
                    </td>
                  </tr>
                );
              })}
              {requests.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-[#6b7280]"
                  >
                    No hay solicitudes con esos filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
