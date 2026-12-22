import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { requestFilterWhere, filterOptions, isArchivedFilter, canSeeArchived } from "@/lib/requestFilters";
import { Filters } from "@/components/Filters";
import { StatusSelect } from "@/components/controls";
import { StatusBadge } from "@/components/StatusBadge";
import { PriorityTag, ClientTag } from "@/components/ui";
import { HandoffPanel } from "@/components/Handoff";
import { NotificationBell } from "@/components/NotificationBell";
import { hoursLabel, relative, shortDate } from "@/lib/format";
import { dueInfo } from "@/lib/dates";
import { getUnreadRequestIds } from "@/lib/commentReads";
import { getPendingNudge } from "@/lib/nudges";
import { DragColumns } from "@/components/Board";
import { DeliveriesPopover } from "@/components/DeliveriesPopover";
import { escalateSlaAlerts } from "@/lib/slaAlerts";
import { alertDueFollowUps } from "@/lib/followUpAlerts";
import { chileDateKey } from "@/lib/dates";

export const dynamic = "force-dynamic";

const toneCls = {
  late: "border-[#f7c3c9] bg-[#fdeef0] text-[#a01830]",
  today: "border-[#fb693b] bg-[#feede6] text-[#9a4a1e]",
  soon: "border-[#fda565] bg-[#fdf1e3] text-[#9a5a25]",
};

export default async function MiEspacioPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  // Responsable/equipo/rol no aplican (son siempre mis tareas). Las
  // archivadas solo aparecen eligiendo "Archivadas" en Estado, y en modo
  // lectura: son histórico (requestLocked rechaza cambios).
  const { vista, ...sp } = await searchParams;
  for (const k of ["responsable", "equipo", "rol"]) delete sp[k];
  const asList = vista === "lista";
  const archivedView = isArchivedFilter(sp, user);
  const filterQs = new URLSearchParams(sp as Record<string, string>).toString();
  const viewHref = (v?: string) => {
    const qs = [v && `vista=${v}`, filterQs].filter(Boolean).join("&");
    return qs ? `/mi-espacio?${qs}` : "/mi-espacio";
  };

  // Antes del Promise.all (no en paralelo): si la solicitud vencida es de
  // este mismo usuario, así la notificación recién creada ya aparece en
  // "alerts" más abajo, sin esperar a la siguiente carga de página.
  await escalateSlaAlerts().catch(() => {});
  await alertDueFollowUps().catch(() => {});

  const [tasks, teammates, alerts, unread, opts, nudgeItems, followUpRows, leadToday] = await Promise.all([
    prisma.request.findMany({
      where: {
        AND: [
          { OR: [{ assigneeId: user.id }, { collaborators: { some: { userId: user.id } } }] },
          await requestFilterWhere(sp, user),
        ],
      },
      include: {
        client: true,
        attachments: { select: { id: true } },
        comments: { select: { id: true } },
        timeEntries: { select: { hours: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.user.findMany({
      where: { role: { not: "CLIENTE" }, isActive: true, id: { not: user.id } },
      orderBy: { name: "asc" },
    }),
    prisma.notification.findMany({
      where: { recipientEmail: user.email, channel: "team" },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
    prisma.notification.count({
      where: { recipientEmail: user.email, channel: "team", read: false },
    }),
    filterOptions(user),
    getPendingNudge(user.id),
    // Seguimientos que vencen hoy o antes (cota gruesa; el corte exacto
    // por día Chile se hace abajo).
    prisma.followUp.findMany({
      where: {
        OR: [{ assigneeId: user.id }, { participants: { some: { userId: user.id } } }],
        doneAt: null,
        dueDate: { lte: new Date(Date.now() + 86400000) },
      },
      select: { dueDate: true },
    }),
    // ¿Me toca liderar la daily hoy?
    prisma.meeting.findFirst({
      where: { facilitatorId: user.id, dayKey: chileDateKey(new Date()), cancelledAt: null, seriesId: { not: null } },
      select: { time: true, series: { select: { time: true, team: { select: { name: true } } } } },
    }),
  ]);
  const todayKey = chileDateKey(new Date());
  const followUpsDue = followUpRows.filter((f) => chileDateKey(f.dueDate) <= todayKey).length;
  const { statuses } = opts;
  const finalCodes = new Set(statuses.filter((s) => s.isFinal).map((s) => s.code));

  const unreadIds = await getUnreadRequestIds(user.id, tasks.map((t) => t.id));
  // Link de cada notificación a su tarea (las de la papelera no vuelven: sin link).
  const alertKeys = new Map(
    (
      await prisma.request.findMany({
        where: { id: { in: alerts.flatMap((n) => (n.requestId ? [n.requestId] : [])) } },
        select: { id: true, key: true },
      })
    ).map((r) => [r.id, r.key]),
  );

  const reminders = tasks
    .filter((t) => !t.archivedAt)
    .map((t) => ({ t, due: dueInfo(t.dueDate, finalCodes.has(t.status)) }))
    .filter((x) => x.due)
    .sort((a, b) => (a.t.dueDate!.getTime() ?? 0) - (b.t.dueDate!.getTime() ?? 0));

  const open = tasks.filter((t) => !finalCodes.has(t.status)).length;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e8ec] bg-white px-6 py-3">
        <div>
          <h1 className="font-brand text-base font-semibold">Mi espacio</h1>
          <p className="text-xs text-[#5d6b77]">
            {user.name} · {archivedView ? `${tasks.length} tareas archivadas` : `${open} tareas abiertas`}
          </p>
        </div>
        <div className="flex items-center gap-3">
        {leadToday?.series && (
          <Link
            href="/seguimientos"
            className="rounded-lg border border-[#0bdbcf] bg-[#e0fbf9] px-3 py-1.5 text-xs font-semibold text-[#08766f] hover:bg-[#ccf7f3]"
          >
            ★ Hoy lideras la daily de {leadToday.series.team.name} · {leadToday.time ?? leadToday.series.time}
          </Link>
        )}
        {followUpsDue > 0 && (
          <Link
            href="/seguimientos"
            className="rounded-lg border border-[#fb693b] bg-[#feede6] px-3 py-1.5 text-xs font-semibold text-[#9a4a1e] hover:bg-[#fddccd]"
          >
            ✓ {followUpsDue} seguimiento{followUpsDue === 1 ? "" : "s"} para hoy
          </Link>
        )}
        <DeliveriesPopover
          items={reminders.map(({ t, due }) => ({
            id: t.id,
            key: t.key,
            title: t.title,
            client: t.client.name,
            tone: due!.tone,
            text: due!.text,
          }))}
        />
        <NotificationBell
          unread={unread}
          initialNudges={nudgeItems ?? []}
          items={alerts.map((n) => ({
            id: n.id,
            title: n.title,
            body: n.body,
            read: n.read,
            when: relative(n.createdAt),
            href: n.url ?? (n.requestId && alertKeys.has(n.requestId) ? `/solicitudes/${alertKeys.get(n.requestId)}` : undefined),
          }))}
        />
        <div className="flex items-center gap-1 rounded-lg border border-[#e4e8ec] p-1">
          <Link
            href={viewHref()}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              !asList ? "bg-[#081826] text-white" : "text-[#5d6b77]"
            }`}
          >
            ▦ Tablero
          </Link>
          <Link
            href={viewHref("lista")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              asList ? "bg-[#081826] text-white" : "text-[#5d6b77]"
            }`}
          >
            ☰ Lista
          </Link>
        </div>
        </div>
        <div className="w-full">
          <Filters
            {...opts}
            hide={["responsable", "equipo", "rol", ...(canSeeArchived(user) ? [] : ["archivadas"])]}
          />
        </div>
      </header>

        {asList ? (
          <div className="relative flex-1 overflow-y-auto p-6">
            <div className="overflow-x-auto rounded-xl border border-[#e4e8ec] bg-white">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-[#e4e8ec] text-left text-xs text-[#5d6b77]">
                    <th className="px-4 py-2.5 font-semibold">Tarea</th>
                    <th className="px-4 py-2.5 font-semibold">Cliente</th>
                    <th className="px-4 py-2.5 font-semibold">Prioridad</th>
                    <th className="px-4 py-2.5 font-semibold">Entrega</th>
                    <th className="px-4 py-2.5 font-semibold">Estado</th>
                    <th className="px-4 py-2.5 font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((t) => {
                    const due = dueInfo(t.dueDate, finalCodes.has(t.status));
                    const hrs = t.timeEntries.reduce((a, e) => a + e.hours, 0);
                    return (
                      <tr
                        key={t.id}
                        className="border-b border-[#f1f3f4] align-top last:border-0"
                      >
                        <td className="px-4 py-3">
                          <Link href={`/solicitudes/${t.key}`}>
                            <div className="flex items-center gap-1.5 text-xs text-[#7f7f7f]">
                              {t.key} · {t.type}
                              {unreadIds.has(t.id) && (
                                <span
                                  title="El cliente respondió y nadie lo ha visto"
                                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#d21f3c]"
                                />
                              )}
                            </div>
                            <div className="font-semibold">{t.title}</div>
                            <div className="mt-0.5 line-clamp-1 max-w-md text-xs text-[#5d6b77]">
                              {t.description}
                            </div>
                            <div className="mt-1 flex items-center gap-3 text-[11px] text-[#7f7f7f]">
                              <span>📎 {t.attachments.length}</span>
                              <span>💬 {t.comments.length}</span>
                              {hrs > 0 && <span>◷ {hoursLabel(hrs)}</span>}
                              {t.clientPriority && (
                                <span>★ {t.clientPriority}/5 cliente</span>
                              )}
                            </div>
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{t.client.name}</div>
                          <div className="text-xs text-[#7f7f7f]">
                            {t.requesterEmail || "—"}
                          </div>
                          <div className="text-xs text-[#7f7f7f]">
                            Ingreso {shortDate(t.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <PriorityTag priority={t.priority} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {shortDate(t.dueDate)}
                          {due && (
                            <div
                              className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${toneCls[due.tone]}`}
                            >
                              {due.text}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {t.archivedAt ? (
                            <div className="space-y-1">
                              <StatusBadge status={t.status} />
                              <ArchivedTag at={t.archivedAt} />
                            </div>
                          ) : (
                            <StatusSelect requestId={t.id} value={t.status} statuses={statuses} />
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {t.archivedAt ? (
                            <span className="text-xs text-[#7f7f7f]">Solo lectura</span>
                          ) : (
                            <HandoffPanel
                              requestId={t.id}
                              teammates={teammates.map((m) => ({
                                id: m.id,
                                name: m.name,
                                role: m.role,
                              }))}
                              statuses={statuses}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {tasks.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-[#7f7f7f]"
                      >
                        {filterQs ? "No hay tareas con esos filtros." : "No tienes tareas asignadas."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <DragColumns
            statuses={statuses}
            className="flex min-h-[60vh] flex-1 gap-4 overflow-x-auto p-6"
            columnClassName="w-80"
            columnBg="bg-[#eef1f4]"
            listClassName="min-h-0 flex-1 gap-2.5 overflow-y-auto"
            emptyLabel="Sin tareas"
            cards={tasks.map((t) => {
              const due = dueInfo(t.dueDate, finalCodes.has(t.status));
              const hrs = t.timeEntries.reduce((a, e) => a + e.hours, 0);
              return {
                id: t.id,
                status: t.status,
                // Son mis tareas (asignado/colaborador): canActOnRequest da
                // true; changeStatus igual revalida en el servidor. Las
                // archivadas no se mueven (histórico de solo lectura).
                canDrag: !t.archivedAt,
                node: (
                <div
                  className="relative rounded-xl border border-[#e4e8ec] bg-white p-3 transition hover:border-[#0bdbcf] hover:shadow-sm"
                >
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <ClientTag name={t.client.code || t.client.name} />
                    <PriorityTag priority={t.priority} />
                    {unreadIds.has(t.id) && (
                      <span
                        title="El cliente respondió y nadie lo ha visto"
                        className="relative z-10 h-1.5 w-1.5 shrink-0 rounded-full bg-[#d21f3c]"
                      />
                    )}
                    {t.clientPriority && (
                      <span className="text-[11px] text-[#c97416]">
                        ★{t.clientPriority}/5
                      </span>
                    )}
                  </div>
                  {/* El ::after estira el enlace a toda la tarjeta; draggable=false
                      para que se arrastre la tarjeta y no el enlace. */}
                  <Link
                    href={`/solicitudes/${t.key}`}
                    draggable={false}
                    className="block after:absolute after:inset-0 hover:underline"
                  >
                    <div className="text-sm font-semibold leading-snug">
                      {t.title}
                    </div>
                  </Link>
                  <div className="mt-1 line-clamp-2 text-xs text-[#5d6b77]">
                    {t.description}
                  </div>
                  <div className="mt-2 space-y-0.5 text-[11px] text-[#7f7f7f]">
                    <div>
                      {t.key} · ingreso {shortDate(t.createdAt)} ·
                      entrega {shortDate(t.dueDate)}
                    </div>
                    <div className="truncate">
                      ✉ {t.requesterEmail || "—"} · 📎{" "}
                      {t.attachments.length} · 💬 {t.comments.length}
                      {hrs > 0 && <> · ◷ {hoursLabel(hrs)}</>}
                    </div>
                  </div>
                  {due && (
                    <div
                      className={`mt-2 rounded-md border px-2 py-1 text-[11px] font-semibold ${toneCls[due.tone]}`}
                    >
                      ⏰ {due.text}
                    </div>
                  )}
                  {t.archivedAt ? (
                    <div className="mt-2 border-t border-[#f1f3f4] pt-2">
                      <ArchivedTag at={t.archivedAt} />
                    </div>
                  ) : (
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#f1f3f4] pt-2">
                      {/* relative sin z-index: sobre el enlace, y el popover de
                          Enviar sigue tapando las tarjetas de abajo. */}
                      <div className="relative">
                        <StatusSelect requestId={t.id} value={t.status} statuses={statuses} />
                      </div>
                      <HandoffPanel
                        requestId={t.id}
                        teammates={teammates.map((m) => ({
                          id: m.id,
                          name: m.name,
                          role: m.role,
                        }))}
                        statuses={statuses}
                      />
                    </div>
                  )}
                </div>
                ),
              };
            })}
          />
        )}
    </div>
  );
}

// Mismo distintivo que la ficha de la solicitud.
function ArchivedTag({ at }: { at: Date }) {
  return (
    <span className="inline-block rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-medium text-[#6b7280]">
      Archivada · {shortDate(at)}
    </span>
  );
}
