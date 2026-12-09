import Link from "next/link";
import { prisma } from "@/lib/db";
import { canOnClient } from "@/lib/permissions";
import type { SessionUser } from "@/lib/session";
import { isClosed, launchBlockers, PLATFORMS, roleIdForArea } from "@/lib/protocols";
import { shortDate } from "@/lib/format";
import { toDateInput } from "@/lib/dates";
import { saveProjectProfile, startRun } from "@/app/(app)/protocolos/actions";
import { SubmitButton } from "@/components/SubmitButton";

const inputCls = "rounded-lg border border-[#e4e8ec] bg-white px-2.5 py-2 text-sm outline-none focus:border-[#0bdbcf]";
const labelCls = "text-xs text-[#5d6b77]";

// Sección «Protocolos» de la ficha del proyecto: perfil (plataforma,
// fecha de lanzamiento, líder, persona por rol), corridas y «Correr protocolo».
export async function ProjectProtocols({
  projectId,
  client,
  user,
  teamUsers,
}: {
  projectId: string;
  client: { id: string; accountManagerId: string | null };
  user: SessionUser;
  teamUsers: { id: string; name: string }[];
}) {
  const canRun = canOnClient(user.capabilities, "protocols.run", user.id, client, user.ownClientIds);
  const [project, runs, protocols, itemRoles, allocated] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, include: { roleOwners: true } }),
    prisma.protocolRun.findMany({
      where: { projectId },
      include: { version: { include: { protocol: { select: { code: true, title: true } } } }, items: { select: { status: true, level: true, moment: true, dueDate: true } } },
      orderBy: { startedAt: "desc" },
    }),
    canRun
      ? prisma.protocol.findMany({
          where: { status: { not: "OBSOLETO" }, versions: { some: { publishedAt: { not: null } } } },
          select: { id: true, code: true, title: true },
          orderBy: [{ priority: "asc" }, { code: "asc" }],
        })
      : [],
    // Roles que usan los protocolos publicados (por id, o por área si el rol
    // se creó después de cargar el protocolo): son los que necesitan persona.
    Promise.all([
      prisma.role.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.protocolItem.findMany({
        where: { version: { publishedAt: { not: null } } },
        select: { roleId: true, area: true },
        distinct: ["roleId", "area"],
      }),
    ]).then(([roles, used]) => {
      const ids = new Set(used.map((u) => u.roleId ?? roleIdForArea(u.area, roles)));
      return roles.filter((r) => ids.has(r.id));
    }),
    prisma.user.findMany({
      where: { isActive: true, stageAllocations: { some: { stage: { projectId } } } },
      select: { id: true, roles: { select: { roleId: true } } },
    }),
  ]);
  const owners = new Map(project.roleOwners.map((o) => [o.roleId, o.userId]));
  // Sugerencia: quien tiene horas cubicadas en el proyecto con ese rol.
  const suggested = (roleId: string) => allocated.find((u) => u.roles.some((r) => r.roleId === roleId))?.id;
  const now = Date.now();

  return (
    <section className="rounded-xl border border-[#e4e8ec] bg-white p-5">
      <h2 className="mb-1 text-sm font-semibold">Protocolos</h2>
      <p className="mb-3 text-xs text-[#5d6b77]">
        Cada protocolo se corre como una planilla con estado, responsable y notas por ítem. El checklist de lanzamiento
        es PRT-LAN.
      </p>

      {runs.length > 0 && (
        <ul className="mb-4 divide-y divide-[#f1f3f5] text-sm">
          {runs.map((r) => {
            const done = r.items.filter((i) => isClosed(i.status)).length;
            const overdue = r.items.filter((i) => i.dueDate && i.dueDate.getTime() < now && !isClosed(i.status)).length;
            const blockers = launchBlockers(r.items).length;
            const hasGate = r.items.some((i) => i.level && i.moment);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <Link href={`/protocolos/corridas/${r.id}`} className="font-medium text-[#08a89f] hover:underline">
                  <span className="font-mono">{r.version.protocol.code}</span> · {r.version.protocol.title}
                  {r.name && ` · ${r.name}`}
                </Link>
                <span className="text-xs text-[#5d6b77]">
                  {done} de {r.items.length} cerrados
                  {overdue > 0 && <span className="font-semibold text-[#d21f3c]"> · {overdue} vencidos</span>}
                  {hasGate && !r.closedAt && (r.readyAt ? " · lista para lanzar" : ` · ${blockers} bloquean el lanzamiento`)}
                  {r.closedAt ? ` · cerrada el ${shortDate(r.closedAt)}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {canRun && (
        <div className="space-y-3">
          {protocols.length > 0 && (
            <form action={startRun.bind(null, projectId)} className="flex flex-wrap items-end gap-2">
              <label className={labelCls}>
                Protocolo
                <select name="protocolId" required className={`mt-1 block ${inputCls}`}>
                  {protocols.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelCls}>
                Nombre (opcional)
                <input name="name" placeholder="Ej.: Incidente 12-03" className={`mt-1 block w-48 ${inputCls}`} />
              </label>
              <SubmitButton className="rounded-md bg-[#0bdbcf] px-3 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]">
                Correr protocolo
              </SubmitButton>
            </form>
          )}

          <details className="rounded-lg border border-[#e4e8ec] p-3" open={!project.launchDate && runs.length === 0}>
            <summary className="cursor-pointer text-sm font-semibold">Perfil del proyecto para protocolos</summary>
            <form action={saveProjectProfile.bind(null, projectId)} className="mt-3 space-y-3">
              <p className="text-xs text-[#5d6b77]">
                Configúralo antes de correr un protocolo: la plataforma y las casillas eligen los ítems que aplican, y la
                fecha de lanzamiento da las fechas límite.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <label className={labelCls}>
                  Plataforma
                  <select name="platform" defaultValue={project.platform ?? ""} className={`mt-1 block ${inputCls}`}>
                    <option value="">Sin definir</option>
                    {PLATFORMS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelCls}>
                  Fecha de lanzamiento
                  <input
                    type="date"
                    name="launchDate"
                    defaultValue={project.launchDate ? toDateInput(project.launchDate) : ""}
                    className={`mt-1 block ${inputCls}`}
                  />
                </label>
                <label className={labelCls}>
                  Líder del proyecto
                  <select name="leaderId" defaultValue={project.leaderId ?? ""} className={`mt-1 block ${inputCls}`}>
                    <option value="">Sin definir</option>
                    {teamUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                {(
                  [
                    ["ecommerce", "Tiene venta en línea", project.ecommerce],
                    ["migration", "Reemplaza un sitio existente", project.migration],
                    ["multilang", "Más de un idioma o país", project.multilang],
                  ] as const
                ).map(([name, label, checked]) => (
                  <label key={name} className="flex items-center gap-1.5">
                    <input type="checkbox" name={name} value="1" defaultChecked={checked} />
                    {label}
                  </label>
                ))}
              </div>
              {itemRoles.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-[#5d6b77]">Persona por rol</p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {itemRoles.map((r) => {
                      const current = owners.get(r.id);
                      const sug = current ? undefined : suggested(r.id);
                      return (
                        <label key={r.id} className={labelCls}>
                          {r.name}
                          {sug && " (sugerido por la cubicación)"}
                          <select name={`role_${r.id}`} defaultValue={current ?? sug ?? ""} className={`mt-1 block w-full ${inputCls}`}>
                            <option value="">Sin persona</option>
                            {teamUsers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-xs text-[#7f7f7f]">
                    Los ítems de cada rol quedan a cargo de esa persona. Si la cambias, sus ítems abiertos pasan a la nueva.
                  </p>
                </div>
              )}
              <SubmitButton className="rounded-md border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">
                Guardar perfil
              </SubmitButton>
            </form>
          </details>
        </div>
      )}
      {!canRun && runs.length === 0 && <p className="text-sm text-[#7f7f7f]">Todavía no se corre ningún protocolo en este proyecto.</p>}
    </section>
  );
}
