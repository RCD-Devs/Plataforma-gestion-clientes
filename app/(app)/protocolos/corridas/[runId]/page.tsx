import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { canOnClient } from "@/lib/permissions";
import { getStatuses } from "@/lib/statuses";
import { isClosed, launchBlockers } from "@/lib/protocols";
import { vigenteCodes } from "@/lib/protocolRefs";
import { shortDate } from "@/lib/format";
import { projectHref } from "@/lib/projectInsights";
import { RunSheet, RunStateButtons } from "@/components/protocols/RunSheet";

export const dynamic = "force-dynamic";

export default async function CorridaPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [run, statuses] = await Promise.all([
    prisma.protocolRun.findUnique({
      where: { id: runId },
      include: {
        project: { include: { client: { select: { id: true, name: true, slug: true, accountManagerId: true } } } },
        version: { include: { protocol: true } },
        items: {
          orderBy: { sortOrder: "asc" },
          include: {
            responsible: { select: { id: true, name: true } },
            events: { orderBy: { createdAt: "desc" }, take: 20 },
            requests: {
              where: { deletedAt: null },
              select: {
                key: true,
                title: true,
                status: true,
                assigneeId: true,
                assignee: { select: { name: true } },
                collaborators: { select: { userId: true } },
                subtasks: {
                  where: { deletedAt: null, type: "Bug / Corrección" },
                  select: { status: true, customFieldValues: { select: { value: true, field: { select: { label: true } } } } },
                },
              },
            },
          },
        },
      },
    }),
    getStatuses(),
  ]);
  if (!run) notFound();
  const { project } = run;
  const canView = canOnClient(user.capabilities, "projects.view", user.id, project.client, user.ownClientIds);
  const canRun = canOnClient(user.capabilities, "protocols.run", user.id, project.client, user.ownClientIds);
  const involved = run.items.some(
    (i) =>
      i.responsibleId === user.id ||
      i.requests.some((r) => r.assigneeId === user.id || r.collaborators.some((c) => c.userId === user.id)),
  );
  if (!canView && !canRun && !involved) redirect("/protocolos");

  const users = await prisma.user.findMany({
    where: { isActive: true, role: { not: "CLIENTE" } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const newer = await prisma.protocolVersion.findFirst({
    where: { protocolId: run.version.protocolId, publishedAt: { not: null }, version: { gt: run.version.version } },
    orderBy: { version: "desc" },
    select: { version: true, securityChange: true },
  });

  // El ítem verifica igual; el enlace al «cómo» aparece recién cuando ese protocolo está vigente.
  const vigentes = await vigenteCodes(run.items.map((i) => i.refCode));
  const finalCodes = new Set(statuses.filter((s) => s.isFinal).map((s) => s.code));
  const now = Date.now();
  const items = run.items.map((i) => {
    const bugs = i.requests.flatMap((r) => r.subtasks).filter((b) => !finalCodes.has(b.status));
    const severity = (b: (typeof bugs)[number]) => b.customFieldValues.find((v) => v.field.label === "Severidad")?.value ?? "";
    return {
      id: i.id,
      code: i.code,
      section: i.section,
      text: i.text,
      area: i.area,
      evidenceHint: i.evidenceHint,
      level: i.level,
      moment: i.moment,
      refCode: i.refCode && vigentes.has(i.refCode) ? i.refCode : null,
      custom: i.custom,
      status: i.status,
      responsibleId: i.responsibleId,
      responsibleName: i.responsible?.name ?? null,
      notes: i.notes,
      evidenceUrl: i.evidenceUrl,
      dueDate: i.dueDate ? i.dueDate.toISOString().slice(0, 10) : null,
      overdue: !!i.dueDate && i.dueDate.getTime() < now && !isClosed(i.status),
      exceptionApprovedBy: i.exceptionApprovedBy,
      exceptionDueDate: i.exceptionDueDate ? i.exceptionDueDate.toISOString().slice(0, 10) : null,
      updatedAt: i.updatedAt.toISOString(),
      canEdit: canRun || i.responsibleId === user.id,
      canNote:
        canRun ||
        i.responsibleId === user.id ||
        i.requests.some((r) => r.assigneeId === user.id || r.collaborators.some((c) => c.userId === user.id)),
      tasks: i.requests.map((r) => ({ key: r.key, title: r.title, assignee: r.assignee?.name ?? "—", done: finalCodes.has(r.status) })),
      openBugs: bugs.length,
      blockingBugs: bugs.filter((b) => ["Bloqueante", "Crítico"].includes(severity(b))).length,
      events: i.events.map((e) => ({ id: e.id, actor: e.actorName, message: e.message, at: e.createdAt.toISOString() })),
    };
  });
  const closedCount = run.items.filter((i) => isClosed(i.status)).length;
  const blockers = launchBlockers(run.items);
  const hasGate = run.items.some((i) => i.level && i.moment);
  const protocol = run.version.protocol;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e4e8ec] bg-white px-6 py-3">
        <div>
          <Link href={projectHref(project, project.client)} className="text-xs text-[#6b7280] hover:underline">
            ← {project.client.name} · {project.name}
          </Link>
          <h1 className="font-brand text-base font-semibold">
            <Link href={`/protocolos/${protocol.code}`} className="font-mono text-[#08a89f] hover:underline">
              {protocol.code}
            </Link>{" "}
            · {protocol.title}
            {run.name && <span className="font-normal text-[#5d6b77]"> · {run.name}</span>}
          </h1>
          <p className="text-xs text-[#5d6b77]">
            Versión {run.version.version} · empezó el {shortDate(run.startedAt)}
            {run.startedByName && ` por ${run.startedByName}`} · {closedCount} de {run.items.length} cerrados
            {project.launchDate && ` · lanzamiento ${shortDate(project.launchDate)}`}
            {run.readyAt && " · lista para lanzar"}
            {run.closedAt && ` · cerrada el ${shortDate(run.closedAt)}`}
          </p>
        </div>
        {canRun && (
          <RunStateButtons runId={run.id} ready={!!run.readyAt} closed={!!run.closedAt} hasGate={hasGate} blockers={blockers.length} />
        )}
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-6">
        {newer && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              newer.securityChange ? "border-[#d21f3c] bg-[#fdeef0] text-[#a01830]" : "border-[#e4e8ec] bg-white text-[#5d6b77]"
            }`}
          >
            Hay una versión más nueva de {protocol.code} (v{newer.version})
            {newer.securityChange ? ", publicada como cambio de seguridad: revísala y aplica lo que corresponda en esta corrida." : "."}{" "}
            <Link href={`/protocolos/${protocol.code}`} className="underline">
              Ver el protocolo
            </Link>
          </div>
        )}
        {!project.launchDate && hasGate && (
          <div className="rounded-xl border border-[#fda565] bg-[#feede6] px-4 py-3 text-sm text-[#9a4a1e]">
            El proyecto no tiene fecha de lanzamiento, así que los ítems no tienen fecha límite. Se define en el perfil del
            proyecto, en su ficha.
          </div>
        )}
        {hasGate && blockers.length > 0 && !run.closedAt && (
          <details className="rounded-xl border border-[#e4e8ec] bg-white px-4 py-3 text-sm">
            <summary className="cursor-pointer">
              <strong>{blockers.length}</strong> ítems bloquean el lanzamiento (B abiertos, o I sin excepción, con momento
              anterior al Día 0)
            </summary>
            <p className="mt-2 font-mono text-xs text-[#5d6b77]">{blockers.map((b) => b.code).join(" · ")}</p>
          </details>
        )}
        <RunSheet runId={run.id} items={items} users={users} canRun={canRun && !run.closedAt} closed={!!run.closedAt} />
      </div>
    </div>
  );
}
