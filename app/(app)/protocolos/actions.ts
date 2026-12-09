"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser, type SessionUser } from "@/lib/session";
import { canOnClient, hasAccess } from "@/lib/permissions";
import {
  dueDateFor,
  isClosed,
  ITEM_STATUSES,
  itemApplies,
  itemStatus,
  launchBlockers,
  nextItemCode,
  PLATFORMS,
  PROTOCOL_STATUSES,
  roleIdForArea,
} from "@/lib/protocols";

// Reglas: docs/funcional-checklist-y-protocolos.md. protocols.manage edita
// protocolos; protocols.run (por cliente) corre y administra corridas; el
// responsable de un ítem lo trabaja aunque no tenga protocols.run.

const str = (v: FormDataEntryValue | null, max = 2000) => String(v ?? "").trim().slice(0, max);
const dateOrNull = (v: FormDataEntryValue | null) => {
  const s = str(v, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`) : null;
};

async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user || user.role === "CLIENTE") redirect("/login");
  return user;
}

async function requireManager(): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasAccess(user.capabilities, "protocols.manage")) redirect("/protocolos");
  return user;
}

function canRun(user: SessionUser, client: { id: string; accountManagerId: string | null }) {
  return canOnClient(user.capabilities, "protocols.run", user.id, client, user.ownClientIds);
}

async function projectForRun(projectId: string) {
  return prisma.project.findUnique({
    where: { id: projectId },
    include: { client: { select: { id: true, accountManagerId: true } }, roleOwners: true },
  });
}

// ---------- Protocolos (protocols.manage) ----------

export async function createProtocol(formData: FormData) {
  const user = await requireManager();
  const code = str(formData.get("code"), 30).toUpperCase();
  const title = str(formData.get("title"), 200);
  if (!/^PRT-[A-Z0-9-]+$/.test(code) || !title) redirect("/protocolos?error=codigo");
  if (await prisma.protocol.findUnique({ where: { code } })) redirect("/protocolos?error=existe");
  await prisma.protocol.create({
    data: {
      code,
      title,
      priority: ["P0", "P1", "P2"].includes(str(formData.get("priority"))) ? str(formData.get("priority")) : "P1",
      area: str(formData.get("area"), 100),
      ownerId: user.id,
      status: "EN_CONSTRUCCION",
      versions: { create: { version: 1 } },
    },
  });
  revalidatePath("/protocolos");
  redirect(`/protocolos/${code}/editar`);
}

export async function updateProtocolMeta(protocolId: string, formData: FormData) {
  await requireManager();
  const status = str(formData.get("status"));
  const priority = str(formData.get("priority"));
  const p = await prisma.protocol.update({
    where: { id: protocolId },
    data: {
      title: str(formData.get("title"), 200) || undefined,
      status: PROTOCOL_STATUSES.some((s) => s.key === status) ? status : undefined,
      priority: ["P0", "P1", "P2"].includes(priority) ? priority : undefined,
      area: str(formData.get("area"), 100),
      ownerId: str(formData.get("ownerId")) || null,
    },
  });
  revalidatePath("/protocolos");
  revalidatePath(`/protocolos/${p.code}`);
}

// Abre (o retoma) el borrador: copia la última versión publicada.
export async function startDraft(protocolId: string) {
  await requireManager();
  const protocol = await prisma.protocol.findUnique({
    where: { id: protocolId },
    include: { versions: { orderBy: { version: "desc" }, include: { items: { orderBy: { sortOrder: "asc" } } } } },
  });
  if (!protocol) redirect("/protocolos");
  const draft = protocol.versions.find((v) => !v.publishedAt);
  if (!draft) {
    const base = protocol.versions.find((v) => v.publishedAt);
    await prisma.protocolVersion.create({
      data: {
        protocolId,
        version: (protocol.versions[0]?.version ?? 0) + 1,
        body: base?.body ?? "",
        items: {
          create: (base?.items ?? []).map((i) => ({
            code: i.code,
            section: i.section,
            text: i.text,
            area: i.area,
            roleId: i.roleId,
            evidence: i.evidence,
            sortOrder: i.sortOrder,
            level: i.level,
            moment: i.moment,
            appliesTo: i.appliesTo,
            refCode: i.refCode,
          })),
        },
      },
    });
  }
  redirect(`/protocolos/${protocol.code}/editar`);
}

export async function saveDraft(versionId: string, formData: FormData): Promise<{ error?: string }> {
  const user = await requireManager();
  const version = await prisma.protocolVersion.findUnique({
    where: { id: versionId },
    include: { protocol: { include: { versions: { include: { items: { select: { code: true } } } } } } },
  });
  if (!version || version.publishedAt) return { error: "Esta versión ya está publicada; abre un borrador nuevo." };

  const roles = await prisma.role.findMany({ where: { archivedAt: null }, select: { id: true, name: true } });
  const used = version.protocol.versions.flatMap((v) => v.items.map((i) => i.code));
  const texts = formData.getAll("itemText").map((v) => str(v, 1000));
  const seen = new Set<string>();
  const items = [];
  for (let i = 0; i < texts.length; i++) {
    if (!texts[i]) continue;
    const at = (name: string, max = 500) => str(formData.getAll(name)[i] ?? null, max);
    let code = at("itemCode", 20).toUpperCase();
    if (!code) {
      code = nextItemCode([...used, ...seen]);
    }
    if (seen.has(code)) return { error: `El código ${code} está repetido.` };
    seen.add(code);
    const roleValue = at("itemRole");
    const role = roles.find((r) => r.id === roleValue);
    items.push({
      versionId,
      code,
      section: at("itemSection", 120),
      text: texts[i],
      area: role ? role.name : roleValue === "__cliente" ? "Cliente" : "",
      roleId: role?.id ?? null,
      evidence: at("itemEvidence"),
      sortOrder: items.length,
      level: ["B", "I", "D"].includes(at("itemLevel")) ? at("itemLevel") : null,
      moment: at("itemMoment") || null,
      appliesTo: at("itemAppliesTo").toUpperCase().match(/[A-Z]+/g) ?? [],
      refCode: at("itemRefCode", 30).toUpperCase() || null,
    });
  }

  const publish = formData.get("publish") === "1";
  const changelog = str(formData.get("changelog"), 2000);
  if (publish && version.version > 1 && !changelog) return { error: "Para publicar, escribe qué cambió y por qué." };
  if (publish && items.length === 0) return { error: "Un protocolo necesita al menos un ítem para publicarse." };

  await prisma.$transaction([
    prisma.protocolItem.deleteMany({ where: { versionId } }),
    prisma.protocolItem.createMany({ data: items }),
    prisma.protocolVersion.update({
      where: { id: versionId },
      data: {
        body: str(formData.get("body"), 50000),
        changelog,
        securityChange: formData.get("securityChange") === "1",
        ...(publish && { publishedAt: new Date(), publishedByName: user.name }),
      },
    }),
    ...(publish && ["POR_CREAR", "EN_CONSTRUCCION"].includes(version.protocol.status)
      ? [prisma.protocol.update({ where: { id: version.protocolId }, data: { status: "VIGENTE" } })]
      : []),
  ]);
  revalidatePath("/protocolos");
  revalidatePath(`/protocolos/${version.protocol.code}`);
  if (publish) redirect(`/protocolos/${version.protocol.code}`);
  return {};
}

export async function discardDraft(versionId: string) {
  await requireManager();
  const v = await prisma.protocolVersion.findUnique({ where: { id: versionId }, include: { protocol: true } });
  if (!v || v.publishedAt) return;
  // El único borrador de un protocolo nunca publicado se queda (si no, el protocolo quedaría vacío).
  const published = await prisma.protocolVersion.count({ where: { protocolId: v.protocolId, publishedAt: { not: null } } });
  if (published > 0) await prisma.protocolVersion.delete({ where: { id: versionId } });
  redirect(`/protocolos/${v.protocol.code}`);
}

// ---------- Perfil del proyecto y corridas (protocols.run) ----------

export async function saveProjectProfile(projectId: string, formData: FormData) {
  const user = await requireUser();
  const project = await projectForRun(projectId);
  if (!project || !canRun(user, project.client)) return;

  const platform = str(formData.get("platform"));
  const launchDate = dateOrNull(formData.get("launchDate"));
  await prisma.project.update({
    where: { id: projectId },
    data: {
      platform: PLATFORMS.some((p) => p.key === platform) ? platform : null,
      ecommerce: formData.get("ecommerce") === "1",
      migration: formData.get("migration") === "1",
      multilang: formData.get("multilang") === "1",
      launchDate,
      leaderId: str(formData.get("leaderId")) || null,
    },
  });

  // Fechas límite de las corridas abiertas, si cambió la fecha de lanzamiento.
  if ((launchDate?.getTime() ?? null) !== (project.launchDate?.getTime() ?? null)) {
    const openItems = await prisma.runItem.findMany({
      where: { run: { projectId, closedAt: null }, moment: { not: null } },
      select: { moment: true },
      distinct: ["moment"],
    });
    for (const { moment } of openItems) {
      await prisma.runItem.updateMany({
        where: { run: { projectId, closedAt: null }, moment },
        data: { dueDate: dueDateFor(moment, launchDate) },
      });
    }
  }

  // Persona por rol: si cambia, sus ítems abiertos pasan a la persona nueva.
  const owners = new Map(project.roleOwners.map((o) => [o.roleId, o.userId]));
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("role_")) continue;
    const roleId = key.slice(5);
    const userId = String(value);
    const before = owners.get(roleId) ?? null;
    if ((userId || null) === before) continue;
    if (userId) {
      await prisma.projectRoleOwner.upsert({
        where: { projectId_roleId: { projectId, roleId } },
        update: { userId },
        create: { projectId, roleId, userId },
      });
    } else {
      await prisma.projectRoleOwner.delete({ where: { projectId_roleId: { projectId, roleId } } });
    }
    await prisma.runItem.updateMany({
      where: {
        run: { projectId, closedAt: null },
        roleId,
        status: { in: ["PENDIENTE", "EN_CURSO"] },
        OR: [{ responsibleId: before }, { responsibleId: null }],
      },
      data: { responsibleId: userId || null },
    });
  }
  revalidatePath("/proyectos", "layout");
}

export async function startRun(projectId: string, formData: FormData) {
  const user = await requireUser();
  const project = await projectForRun(projectId);
  if (!project || !canRun(user, project.client)) return;
  const version = await prisma.protocolVersion.findFirst({
    where: { protocolId: str(formData.get("protocolId")), publishedAt: { not: null } },
    orderBy: { version: "desc" },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  if (!version) return;
  const roles = await prisma.role.findMany({ where: { archivedAt: null }, select: { id: true, name: true } });
  const owners = new Map(project.roleOwners.map((o) => [o.roleId, o.userId]));
  const run = await prisma.protocolRun.create({
    data: {
      projectId,
      versionId: version.id,
      name: str(formData.get("name"), 120),
      startedByName: user.name,
      items: {
        create: version.items
          .filter((i) => itemApplies(i.appliesTo, project))
          .map((i) => {
            // El rol se vuelve a buscar por área: pudo crearse después de cargar el protocolo.
            const roleId = i.roleId ?? roleIdForArea(i.area, roles);
            return {
              code: i.code,
              section: i.section,
              text: i.text,
              area: i.area,
              roleId,
              evidenceHint: i.evidence,
              level: i.level,
              moment: i.moment,
              refCode: i.refCode,
              sortOrder: i.sortOrder,
              responsibleId: (roleId && owners.get(roleId)) || null,
              dueDate: dueDateFor(i.moment, project.launchDate),
            };
          }),
      },
    },
  });
  revalidatePath("/proyectos", "layout");
  redirect(`/protocolos/corridas/${run.id}`);
}

async function loadRunItem(itemId: string) {
  return prisma.runItem.findUnique({
    where: { id: itemId },
    include: {
      run: {
        include: {
          project: { include: { client: { select: { id: true, accountManagerId: true } } } },
          version: { include: { protocol: { select: { code: true } } } },
        },
      },
      requests: { select: { assigneeId: true, collaborators: { select: { userId: true } } } },
    },
  });
}

export type RunItemPatch = {
  status?: string;
  notes?: string;
  evidenceUrl?: string;
  responsibleId?: string | null;
  exceptionDueDate?: string | null;
};

export async function updateRunItem(itemId: string, patch: RunItemPatch): Promise<{ error?: string }> {
  const user = await requireUser();
  const item = await loadRunItem(itemId);
  if (!item) return { error: "El ítem ya no existe." };
  if (item.run.closedAt) return { error: "La corrida está cerrada." };
  const runner = canRun(user, item.run.project.client);
  const responsible = item.responsibleId === user.id;
  const worksOnIt = item.requests.some((r) => r.assigneeId === user.id || r.collaborators.some((c) => c.userId === user.id));

  const onlyNotes = Object.keys(patch).every((k) => k === "notes");
  if (!runner && !responsible && !(onlyNotes && worksOnIt)) return { error: "No tienes permiso para editar este ítem." };

  const data: Record<string, unknown> = { updatedAt: new Date() };
  const events: string[] = [];
  const notes = patch.notes !== undefined ? str(patch.notes, 5000) : item.notes;

  if (patch.notes !== undefined && notes !== item.notes) {
    data.notes = notes;
    events.push(notes ? `Nota: ${notes.slice(0, 200)}` : "Borró la nota");
  }
  if (patch.evidenceUrl !== undefined) {
    const url = str(patch.evidenceUrl, 1000);
    if (url && !/^https?:\/\//i.test(url)) return { error: "La evidencia tiene que ser un enlace (https://…)." };
    if (url !== item.evidenceUrl) {
      data.evidenceUrl = url;
      events.push(url ? `Evidencia: ${url}` : "Quitó la evidencia");
    }
  }
  if (patch.responsibleId !== undefined && (patch.responsibleId || null) !== item.responsibleId) {
    if (!runner) return { error: "Solo quien administra la corrida puede reasignar un ítem." };
    const to = patch.responsibleId ? await prisma.user.findUnique({ where: { id: patch.responsibleId } }) : null;
    data.responsibleId = to?.id ?? null;
    events.push(to ? `Asignó a ${to.name}` : "Quitó el responsable");
  }
  if (patch.exceptionDueDate !== undefined) {
    data.exceptionDueDate = patch.exceptionDueDate ? dateOrNull(patch.exceptionDueDate) : null;
  }
  if (patch.status !== undefined && patch.status !== item.status) {
    const status = patch.status;
    if (!ITEM_STATUSES.some((s) => s.key === status)) return { error: "Estado desconocido." };
    if (status === "NO_APLICA") {
      if (!runner) return { error: "Solo quien administra la corrida puede marcar «No aplica»." };
      if (!notes) return { error: "Para marcar «No aplica», escribe el motivo en Notas." };
    }
    if (status === "EXCEPCION") {
      if (item.level !== "I") return { error: "Solo los ítems de nivel «I» admiten excepción." };
      if (!(await canApproveException(user, item))) {
        return { error: "La excepción la aprueba el líder del proyecto (en los ítems SEG, el dueño de PRT-SEG)." };
      }
      const due = data.exceptionDueDate ?? item.exceptionDueDate;
      if (!notes || !due) return { error: "Para la excepción, escribe el motivo en Notas y la fecha comprometida." };
      data.exceptionApprovedBy = user.name;
    }
    data.status = status;
    events.push(`Cambió el estado a «${itemStatus(status).label}»`);
  }

  await prisma.runItem.update({ where: { id: itemId }, data });
  if (events.length) {
    await prisma.runItemEvent.createMany({
      data: events.map((message) => ({ runItemId: itemId, actorName: user.name, message })),
    });
  }
  revalidatePath(`/protocolos/corridas/${item.runId}`);
  return {};
}

async function canApproveException(user: SessionUser, item: NonNullable<Awaited<ReturnType<typeof loadRunItem>>>) {
  if (item.run.version.protocol.code === "PRT-LAN" && item.code.startsWith("SEG-")) {
    const seg = await prisma.protocol.findUnique({ where: { code: "PRT-SEG" }, select: { ownerId: true } });
    return seg?.ownerId === user.id;
  }
  const leaderId = item.run.project.leaderId;
  return leaderId ? leaderId === user.id : canRun(user, item.run.project.client);
}

export async function addCustomItem(runId: string, formData: FormData) {
  const user = await requireUser();
  const run = await prisma.protocolRun.findUnique({
    where: { id: runId },
    include: { project: { include: { client: { select: { id: true, accountManagerId: true } } } }, items: { select: { code: true, custom: true, sortOrder: true } } },
  });
  const text = str(formData.get("text"), 1000);
  if (!run || run.closedAt || !text || !canRun(user, run.project.client)) return;
  const code = `P-${nextItemCode(run.items.filter((i) => i.custom).map((i) => i.code))}`;
  const item = await prisma.runItem.create({
    data: {
      runId,
      code,
      custom: true,
      section: str(formData.get("section"), 120) || "Ítems propios",
      text,
      sortOrder: Math.max(0, ...run.items.map((i) => i.sortOrder)) + 1,
      responsibleId: str(formData.get("responsibleId")) || null,
    },
  });
  await prisma.runItemEvent.create({ data: { runItemId: item.id, actorName: user.name, message: "Agregó el ítem propio" } });
  revalidatePath(`/protocolos/corridas/${runId}`);
}

export async function setRunState(runId: string, action: "ready" | "unready" | "close" | "reopen"): Promise<{ error?: string }> {
  const user = await requireUser();
  const run = await prisma.protocolRun.findUnique({
    where: { id: runId },
    include: { project: { include: { client: { select: { id: true, accountManagerId: true } } } }, items: true },
  });
  if (!run || !canRun(user, run.project.client)) return { error: "No tienes permiso." };
  if (action === "ready") {
    const blockers = launchBlockers(run.items);
    if (blockers.length) return { error: `Faltan ${blockers.length} ítems que bloquean el lanzamiento.` };
    await prisma.protocolRun.update({ where: { id: runId }, data: { readyAt: new Date() } });
  } else if (action === "unready") {
    await prisma.protocolRun.update({ where: { id: runId }, data: { readyAt: null } });
  } else if (action === "close") {
    const open = run.items.filter((i) => !isClosed(i.status)).length;
    if (open) return { error: `Quedan ${open} ítems pendientes o en curso.` };
    await prisma.protocolRun.update({ where: { id: runId }, data: { closedAt: new Date() } });
  } else {
    await prisma.protocolRun.update({ where: { id: runId }, data: { closedAt: null } });
  }
  revalidatePath(`/protocolos/corridas/${runId}`);
  revalidatePath("/proyectos", "layout");
  return {};
}
