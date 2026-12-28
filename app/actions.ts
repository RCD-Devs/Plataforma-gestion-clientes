"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSessionUser, createSession, destroySession, redirectForRole, loadAuthzUser } from "@/lib/session";
import {
  assertNewPasswordAllowed,
  rotateUserPassword,
  PasswordPolicyError,
} from "@/lib/password";
import { hashResetToken, tokenRecordProblem } from "@/lib/reset-token";
import { sendPasswordReset, sendWelcomeEmail } from "@/lib/email";
import {
  isTeamRole,
  canActOnRequest,
  canViewRequest,
  workClientsWhere,
  requestVisibilityWhere,
  followUpVisibilityWhere,
  canManageFollowUp,
  canManageDailyTeam,
} from "@/lib/authz";
import { hasAccess, canOnClient, canManageClients, ACTIONS, type ActionId, type Capabilities, type Scope } from "@/lib/permissions";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { logAudit } from "@/lib/audit";
import { storeUploadedFile } from "@/lib/attachments";
import { sniffFile } from "@/lib/files";
import { deleteFromStorage } from "@/lib/storage";
import crypto from "crypto";
import { notifyClient, notifyTeam, notifyMention, notifyReply, notifyNewTask } from "@/lib/email";
import { PRIORITY_MAP, REQUEST_TYPES } from "@/lib/constants";
import { getStatusMap, getStatuses } from "@/lib/statuses";
import { autoResolveFollowUps } from "@/lib/followUpAutoResolve";
import { isValidEmail, parseEmailList } from "@/lib/validate";
import { getPortalContext, canActAsClient, PORTAL_CLIENT_COOKIE } from "@/lib/portal";
import { stageDateIssue } from "@/lib/projectBudget";
import { parseLocalDate, zonedTimeToUtc, chileDateKey } from "@/lib/dates";
import { durationToMinutes, minutesToHours } from "@/lib/format";
import { addDaysKey, isDateKey } from "@/lib/followUps";
import { replanSeries } from "@/lib/dailyPlanner";
import { overlapsOf } from "@/lib/scheduleBlocks";
import { decryptToken, revokeToken } from "@/lib/googleCalendar";
import { uniqueSlug } from "@/lib/slug";
import { projectHref } from "@/lib/projectInsights";
import { uniqueClientCode } from "@/lib/clientCode";
import { syncDedicacion, timeEntrySnapshot } from "@/lib/dedicacion";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
// Invitaciones de usuarios nuevos: la persona puede tardar en abrir el correo.
const INVITE_TOKEN_TTL_MS = 72 * 60 * 60 * 1000;

// Usado tanto por "olvidé mi contraseña" como por el alta de usuarios desde
// /admin — en ambos casos la persona necesita un link para definir/cambiar
// su contraseña.
async function issuePasswordResetToken(userId: string, ttlMs = RESET_TOKEN_TTL_MS) {
  const rawToken = crypto.randomBytes(32).toString("hex");
  await prisma.passwordResetToken.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: new Date() },
  });
  await prisma.passwordResetToken.create({
    data: {
      userId,
      tokenHash: hashResetToken(rawToken),
      expiresAt: new Date(Date.now() + ttlMs),
    },
  });
  return rawToken;
}

// Contador atómico (Rec. #65/#67) — antes escaneaba todas las solicitudes
// y calculaba el máximo en memoria, lo que dos creaciones concurrentes
// (formulario público, portal y equipo interno son caminos separados)
// podían leer al mismo tiempo y generar el mismo folio. El UPDATE/INSERT
// de Counter es atómico en Postgres: dos transacciones concurrentes nunca
// obtienen el mismo valor.
// Contador propio POR CLIENTE (antes era uno solo global con "MBA" fijo,
// sin relación con el cliente real — ver lib/clientCode.ts). El id del
// Counter es directamente el código del cliente.
async function nextKey(clientCode: string) {
  const counter = await prisma.counter.upsert({
    where: { id: clientCode },
    create: { id: clientCode, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${clientCode}-${counter.value}`;
}

async function clientCodeTaken(code: string) {
  return (await prisma.client.count({ where: { code } })) > 0;
}

// Código de folio del cliente — si todavía no tiene uno (no debería pasar
// tras el backfill de scripts/seed-client-codes.ts, pero por si acaso lo
// pide una solicitud antes de que corra), se genera y se guarda al vuelo.
async function clientFolioCode(clientId: string): Promise<string> {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { code: true, name: true } });
  if (client?.code) return client.code;
  const code = await uniqueClientCode(client?.name ?? "Cliente", clientCodeTaken);
  if (client) await prisma.client.update({ where: { id: clientId }, data: { code } }).catch(() => {});
  return code;
}

// Rec. #66 — defensa adicional ante una colisión de Request.key (por
// ejemplo si alguna vez se inserta un folio a mano fuera del contador):
// reintenta con un folio nuevo en vez de fallar la creación completa.
async function withKeyRetry<T>(
  clientCode: string,
  create: (key: string) => Promise<T>,
  attempts = 3,
): Promise<T> {
  for (let i = 0; i < attempts; i++) {
    const key = await nextKey(clientCode);
    try {
      return await create(key);
    } catch (err) {
      const isKeyCollision =
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002" &&
        (err.meta?.target as string[] | undefined)?.includes("key");
      if (!isKeyCollision || i === attempts - 1) throw err;
    }
  }
  throw new Error("no se pudo generar un folio único");
}

// Destinatarios de alertas internas: el responsable, o los líderes de área
// si la tarea aún no tiene asignado (para que la alerta no se pierda).
async function teamAlertEmails(assigneeEmail?: string | null) {
  if (assigneeEmail) return [assigneeEmail];
  // Nuevo #3 — antes era role IN (LIDER_AREA, ADMIN); ahora es "quien
  // tenga team.view_load otorgado", data-driven en vez de nombres fijos.
  const leaders = await prisma.user.findMany({
    where: {
      roles: {
        some: {
          role: {
            archivedAt: null,
            permissions: { some: { action: "team.view_load", scope: "all" } },
          },
        },
      },
    },
    select: { email: true },
  });
  return leaders.map((l) => l.email);
}

function refreshLists(key?: string) {
  revalidatePath("/tablero");
  revalidatePath("/solicitudes");
  revalidatePath("/dashboard");
  revalidatePath("/mi-espacio");
  revalidatePath("/equipo");
  if (key) revalidatePath(`/solicitudes/${key}`);
}

export async function login(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  // Un solo login para equipo y clientes: la cuenta decide a dónde entra
  // (redirectForRole), no la pantalla desde la que se ingresó.
  const failPath = "/login";
  if (!email || !password) redirect(`${failPath}?error=credenciales`);

  const ip = await clientIp();
  if (!rateLimit(`login:${ip}`, 10, 10 * 60 * 1000)) {
    redirect(`${failPath}?error=rate_limit`);
  }

  const user = await prisma.user.findUnique({
    where: { email },
    include: { roles: { select: { role: { select: { code: true } } } } },
  });
  if (!user || !user.isActive || !user.passwordHash) {
    await logAudit({ type: "login_failed", actorEmail: email, ip, detail: "motivo=usuario" });
    redirect(`${failPath}?error=credenciales`);
  }

  let valid = false;
  try {
    valid = await bcrypt.compare(password, user.passwordHash);
  } catch {
    valid = false;
  }
  if (!valid) {
    await logAudit({ type: "login_failed", actorId: user.id, actorEmail: email, ip, detail: "motivo=password" });
    redirect(`${failPath}?error=credenciales`);
  }

  await createSession(user.id);
  await logAudit({ type: "login_success", actorId: user.id, actorEmail: user.email, ip });
  const roleCodes = user.roles.map((r) => r.role.code);
  redirect(user.mustChangePassword ? "/cambiar-clave" : redirectForRole({ ...user, roleCodes }));
}

export async function logout() {
  const user = await getSessionUser();
  await destroySession();
  if (user) await logAudit({ type: "logout", actorId: user.id, actorEmail: user.email });
  redirect("/login");
}

export async function changePassword(formData: FormData) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const currentPassword = String(formData.get("currentPassword") || "");
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (newPassword !== confirmPassword) {
    redirect("/cambiar-clave?error=no_coincide");
  }

  let currentValid = false;
  try {
    currentValid = await bcrypt.compare(currentPassword, user.passwordHash || "");
  } catch {
    currentValid = false;
  }
  // Si es el primer acceso y aún no tiene contraseña propia, no exigimos
  // la "actual". Si ya tiene una, sí debe demostrar que la conoce.
  if (user.passwordHash && !currentValid) {
    redirect("/cambiar-clave?error=actual_incorrecta");
  }

  try {
    await assertNewPasswordAllowed(
      newPassword,
      user.passwordHash,
      user.previousPasswordHash,
    );
  } catch (err) {
    if (err instanceof PasswordPolicyError) {
      redirect(`/cambiar-clave?error=${encodeURIComponent(err.message)}`);
    }
    throw err;
  }

  await rotateUserPassword(user.id, newPassword, user.passwordHash);
  await logAudit({ type: "password_changed", actorId: user.id, actorEmail: user.email });
  redirect(redirectForRole(user));
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const okPath = "/login?reset=enviado";
  if (!email) redirect(okPath);

  const ip = await clientIp();
  const allowed = rateLimit(`reset:${ip}`, 5, 10 * 60 * 1000);

  const user = allowed ? await prisma.user.findUnique({ where: { email } }) : null;
  await logAudit({
    type: "password_reset_requested",
    actorId: user?.id,
    actorEmail: email,
    ip,
    detail: !allowed ? "rate_limited" : user?.isActive ? "encontrado" : "no_encontrado",
  });
  if (user?.isActive) {
    const rawToken = await issuePasswordResetToken(user.id);
    await sendPasswordReset({
      to: user.email,
      name: user.name,
      resetUrl: `/restablecer-contrasena?token=${rawToken}`,
    });
  }
  // Siempre responde igual, exista o no el correo, para no filtrar cuentas.
  redirect(okPath);
}

export async function resetPassword(formData: FormData) {
  const token = String(formData.get("token") || "");
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");
  const fail = (error: string) =>
    redirect(`/restablecer-contrasena?token=${encodeURIComponent(token)}&error=${encodeURIComponent(error)}`);

  if (!token) fail("Falta el enlace. Abre el enlace completo del correo.");
  if (password !== confirmPassword) fail("Las contraseñas no coinciden");

  const tokenHash = hashResetToken(token);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  const problem = tokenRecordProblem(record);
  if (!record || problem) {
    fail(problem ?? "Este enlace no es válido.");
    return;
  }

  try {
    await assertNewPasswordAllowed(
      password,
      record.user.passwordHash,
      record.user.previousPasswordHash,
    );
  } catch (err) {
    if (err instanceof PasswordPolicyError) {
      fail(err.message);
      return;
    }
    throw err;
  }

  await rotateUserPassword(record.userId, password, record.user.passwordHash);
  await prisma.passwordResetToken.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });
  await logAudit({
    type: "password_reset_completed",
    actorId: record.userId,
    actorEmail: record.user.email,
  });
  redirect("/login?reset=ok");
}

// Rec. #90 — estos 4 controles (components/controls.tsx) son <select>/
// botones no controlados: si la acción falla en silencio, el elemento ya
// muestra visualmente el valor nuevo aunque la base no haya cambiado. El
// { ok } de retorno le permite a controls.tsx revertir el valor y avisar.
// Archivada = histórico de solo lectura: ninguna acción la modifica (solo
// Admin la restaura, ver unarchiveRequest). También da true si no existe,
// para que el llamador corte igual en ambos casos.
// Cliente archivado (isActive=false): no recibe solicitudes ni proyectos.
async function clientIsActive(clientId: string): Promise<boolean> {
  return (await prisma.client.count({ where: { id: clientId, isActive: true } })) > 0;
}

// ¿Va correo al solicitante? No si la solicitud tiene los correos apagados,
// ni si quien actúa es el propio solicitante (nadie necesita un correo por
// su propio cambio). La campana in-app se crea igual.
function emailsRequester(req: { requesterEmail: string; emailRequester: boolean }, actorEmail: string) {
  return req.emailRequester && req.requesterEmail.trim().toLowerCase() !== actorEmail.trim().toLowerCase();
}

// Avisos de estado (también el de creación): al solicitante y a los correos adicionales.
async function notifyStatusRecipients(
  req: { id: string; requesterEmail: string; notifyEmails: string[]; emailRequester: boolean; internal?: boolean },
  message: { title: string; body: string },
  actorEmail: string,
) {
  // Interna (derivada de un protocolo): el cliente no sabe que existe.
  if (req.internal) return;
  const requester = req.requesterEmail.trim();
  const others = req.notifyEmails.filter((e) => e !== requester.toLowerCase());
  for (const to of requester ? [requester, ...others] : others) {
    await notifyClient({
      to,
      requestId: req.id,
      ...message,
      email: emailsRequester({ requesterEmail: to, emailRequester: req.emailRequester }, actorEmail),
    });
  }
}

async function notifyStatusChange(
  req: Parameters<typeof notifyStatusRecipients>[0] & { key: string; title: string; client: { name: string } },
  label: string,
  actorEmail: string,
) {
  await notifyStatusRecipients(
    req,
    {
      title: `Tu solicitud ${req.key} ahora está "${label}"`,
      body: `El estado de tu solicitud "${req.title}" (${req.key}) para ${req.client.name} cambió a "${label}".`,
    },
    actorEmail,
  );
}

async function requestLocked(requestId: string): Promise<boolean> {
  const r = await prisma.request.findUnique({ where: { id: requestId }, select: { archivedAt: true } });
  return !r || !!r.archivedAt;
}

export async function changeStatus(
  requestId: string,
  status: string,
): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  const statusMap = await getStatusMap();
  if (!user || !statusMap[status]) return { ok: false };
  if (await requestLocked(requestId)) return { ok: false };
  const req = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  if (!req || req.status === status) return { ok: false };
  if (!canActOnRequest(user, req)) return { ok: false };
  // finalizedAt marca el cierre real de la solicitud — es la fecha que se
  // usa para calcular el SLA (finalizedAt − createdAt) en el reporte del
  // cliente. Se limpia si la solicitud se reabre.
  await prisma.request.update({
    where: { id: requestId },
    data: {
      status,
      finalizedAt: statusMap[status]?.isFinal ? new Date() : null,
      statusChanges: { create: { status, actorName: user.name } },
    },
  });
  const label = statusMap[status]?.label ?? status;
  await prisma.activity.create({
    data: {
      requestId,
      type: "status_change",
      message: `Cambió el estado a "${label}"`,
      actorName: user?.name ?? "Sistema",
    },
  });
  await notifyStatusChange(req, label, user.email);
  if (statusMap[status]?.isFinal) {
    await autoResolveFollowUps([requestId]);
    revalidateFollowUps();
  }
  refreshLists(req.key);
  revalidatePath("/portal");
  return { ok: true };
}

export async function assignRequest(
  requestId: string,
  assigneeId: string,
): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user || !hasAccess(user.capabilities, "requests.assign")) return { ok: false };
  if (await requestLocked(requestId)) return { ok: false };
  const assignee = assigneeId
    ? await prisma.user.findUnique({ where: { id: assigneeId } })
    : null;
  const before = await prisma.request.findUnique({ where: { id: requestId }, select: { assigneeId: true } });
  const req = await prisma.request.update({
    where: { id: requestId },
    data: {
      assigneeId: assigneeId || null,
      teamId: assignee?.teamId ?? undefined,
    },
    include: { client: { select: { name: true } } },
  });
  // Aviso al nuevo responsable (no si se la asigna a sí mismo ni si no cambió).
  if (assignee && assignee.id !== user.id && before?.assigneeId !== assignee.id) {
    await notifyNewTask({
      to: assignee.email,
      requestId,
      requestKey: req.key,
      title: `Tienes una nueva tarea: ${req.key}`,
      body: `${user.name} te asignó "${req.title}" (${req.client.name}).`,
    });
  }
  await prisma.activity.create({
    data: {
      requestId,
      type: "assigned",
      message: assignee ? `Asignó a ${assignee.name}` : "Quitó la asignación",
      actorName: user?.name ?? "Sistema",
    },
  });
  refreshLists(req.key);
  return { ok: true };
}

export async function updatePriority(
  requestId: string,
  priority: string,
): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user || !hasAccess(user.capabilities, "requests.set_priority") || !PRIORITY_MAP[priority]) {
    return { ok: false };
  }
  if (await requestLocked(requestId)) return { ok: false };
  const req = await prisma.request.update({
    where: { id: requestId },
    data: { priority },
  });
  refreshLists(req.key);
  return { ok: true };
}

// Prender/apagar los correos al solicitante de una solicitud ya creada.
// Cualquiera del equipo; la campana in-app sigue llegando igual.
export async function setEmailRequester(
  requestId: string,
  enabled: boolean,
): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return { ok: false };
  if (await requestLocked(requestId)) return { ok: false };
  const req = await prisma.request.update({
    where: { id: requestId },
    data: { emailRequester: enabled },
  });
  await prisma.activity.create({
    data: {
      requestId,
      type: "email_requester",
      message: enabled ? "Activó los correos al solicitante" : "Desactivó los correos al solicitante",
      actorName: user.name,
    },
  });
  refreshLists(req.key);
  return { ok: true };
}

// Corrige el cliente de una solicitud cargada por error (típico en las que
// crea el equipo interno). El folio es por cliente, así que toma uno nuevo
// del cliente destino (el viejo deja de existir). Proyecto/etapa son del
// cliente anterior y se sueltan. Las horas cuelgan del Request, así que
// pasan solas a la bolsa del cliente nuevo. Las subtareas siguen al padre
// (también con folio nuevo); una subtarea no se mueve sola.
export async function changeRequestClient(
  requestId: string,
  clientId: string,
): Promise<{ ok: boolean; key?: string }> {
  const user = await getSessionUser();
  if (!user || (await requestLocked(requestId))) return { ok: false };
  const [req, target] = await Promise.all([
    prisma.request.findUnique({
      where: { id: requestId },
      include: { client: true, collaborators: true, subtasks: { select: { id: true } } },
    }),
    prisma.client.findUnique({ where: { id: clientId } }),
  ]);
  if (!req || !target || !target.isActive || req.parentId || req.clientId === target.id) return { ok: false };
  const can = (c: { id: string; accountManagerId: string | null }) =>
    canOnClient(user.capabilities, "requests.change_client", user.id, c, user.ownClientIds);
  if (!canActOnRequest(user, req) || !can(req.client) || !can(target)) return { ok: false };

  const code = await clientFolioCode(target.id);
  const moved = await withKeyRetry(code, (key) =>
    prisma.request.update({
      where: { id: requestId },
      data: { key, clientId: target.id, projectId: null, stageId: null },
    }),
  );
  for (const s of req.subtasks) {
    await withKeyRetry(code, (key) =>
      prisma.request.update({
        where: { id: s.id },
        data: { key, clientId: target.id, projectId: null, stageId: null },
      }),
    );
  }
  await prisma.activity.create({
    data: {
      requestId,
      type: "client_changed",
      message: `Cambió el cliente de ${req.client.name} a ${target.name} (folio ${req.key} → ${moved.key})`,
      actorName: user.name,
    },
  });
  refreshLists(moved.key);
  revalidatePath("/portal");
  revalidatePath("/bolsa");
  revalidatePath("/clientes");
  return { ok: true, key: moved.key };
}

export async function updateRequestDetails(requestId: string, formData: FormData) {
  const user = await getSessionUser();
  if (await requestLocked(requestId)) return;
  if (!user) return;
  const existing = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  if (!existing || !canActOnRequest(user, existing)) return;

  const title = String(formData.get("title") || "").trim();
  if (!title) return;
  const description = String(formData.get("description") || "");
  const type = String(formData.get("type") || existing.type).trim() || existing.type;
  const dueStr = String(formData.get("dueDate") || "");
  const projectIdRaw = String(formData.get("projectId") || "");
  let projectId: string | null = null;
  if (projectIdRaw) {
    const project = await prisma.project.findUnique({ where: { id: projectIdRaw } });
    if (project && project.clientId === existing.clientId) projectId = project.id;
  }
  // La etapa solo vale si pertenece al proyecto elegido.
  const stageRaw = String(formData.get("stageId") || "");
  const stage =
    projectId && stageRaw
      ? await prisma.projectStage.findFirst({ where: { id: stageRaw, projectId }, select: { id: true } })
      : null;
  // Vacío = sin solicitante (hay solicitudes importadas así); uno inválido
  // solo llega saltándose el formulario, y se ignora.
  const rawRequester = String(formData.get("requesterEmail") || "").trim();
  const requesterEmail = !rawRequester || isValidEmail(rawRequester) ? rawRequester : existing.requesterEmail;
  const notifyEmails = parseEmailList(String(formData.get("notifyEmails") || "")).filter(
    (e) => e !== requesterEmail.toLowerCase(),
  );
  const recipientsChanged =
    requesterEmail !== existing.requesterEmail || notifyEmails.join() !== existing.notifyEmails.join();

  const req = await prisma.request.update({
    where: { id: requestId },
    data: {
      title,
      description,
      type,
      dueDate: dueStr ? parseLocalDate(dueStr) : null,
      projectId,
      stageId: stage?.id ?? null,
      requesterEmail,
      notifyEmails,
    },
  });
  await prisma.activity.create({
    data: {
      requestId,
      type: "edited",
      message: "Editó los detalles de la solicitud",
      actorName: user.name,
    },
  });
  if (recipientsChanged) {
    // Las subtareas también avisan al cambiar de estado: sin esto seguirían
    // escribiéndole al correo anterior.
    await prisma.request.updateMany({ where: { parentId: requestId }, data: { requesterEmail, notifyEmails } });
    await prisma.activity.create({
      data: {
        requestId,
        type: "edited",
        message: `Cambió los correos de aviso: ${[requesterEmail, ...notifyEmails].filter(Boolean).join(", ") || "ninguno"}`,
        actorName: user.name,
      },
    });
  }
  refreshLists(req.key);
}

// Solo el título, desde el lápiz de los listados (el resto se edita en la ficha).
export async function renameRequest(requestId: string, rawTitle: string): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user || (await requestLocked(requestId))) return { ok: false };
  const existing = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  const title = String(rawTitle ?? "").trim();
  if (!title || !existing || !canActOnRequest(user, existing)) return { ok: false };
  if (title === existing.title) return { ok: true };
  await prisma.$transaction([
    prisma.request.update({ where: { id: requestId }, data: { title } }),
    prisma.activity.create({
      data: {
        requestId,
        type: "edited",
        message: `Cambió el título: «${existing.title}» → «${title}»`,
        actorName: user.name,
      },
    }),
  ]);
  refreshLists(existing.key);
  return { ok: true };
}

export async function archiveRequest(requestId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const existing = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  if (!existing || !canActOnRequest(user, existing)) return;

  const req = await prisma.request.update({
    where: { id: requestId },
    data: { archivedAt: new Date() },
  });
  await prisma.activity.create({
    data: {
      requestId,
      type: "archived",
      message: "Archivó la solicitud",
      actorName: user.name,
    },
  });
  refreshLists(req.key);
}

export async function unarchiveRequest(requestId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const existing = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  // Restaurar un histórico pide requests.unarchive (Admin por defecto); y con
  // el cliente archivado no se restaura suelta (se reactiva el cliente, ver
  // setClientActive).
  if (
    !existing ||
    !canOnClient(user.capabilities, "requests.unarchive", user.id, existing.client, user.ownClientIds) ||
    !existing.client.isActive
  )
    return;

  const req = await prisma.request.update({
    where: { id: requestId },
    data: { archivedAt: null },
  });
  await prisma.activity.create({
    data: {
      requestId,
      type: "unarchived",
      message: "Restauró la solicitud archivada",
      actorName: user.name,
    },
  });
  refreshLists(req.key);
}

// Papelera: para lo creado por error (archivar es para trabajo real ya
// cerrado, que sigue contando en reportes). Mismo permiso que archivar.
// Con horas cargadas no se permite — eliminarla las sacaría de la bolsa.
// Las subtareas se van con el padre, marcadas con el mismo deletedAt para
// que restaurar el padre traiga de vuelta solo esas (no las que ya se
// habían eliminado antes por su cuenta).
export async function deleteRequest(
  requestId: string,
): Promise<{ ok: boolean; error?: string; redirectTo?: string }> {
  const user = await getSessionUser();
  if (!user || (await requestLocked(requestId))) return { ok: false };
  const existing = await prisma.request.findUnique({
    where: { id: requestId },
    include: {
      client: true,
      collaborators: true,
      parent: { select: { key: true } },
      subtasks: { where: { deletedAt: null }, select: { id: true } },
    },
  });
  if (!existing || !canActOnRequest(user, existing)) return { ok: false };
  const ids = [existing.id, ...existing.subtasks.map((s) => s.id)];
  if ((await prisma.timeEntry.count({ where: { requestId: { in: ids } } })) > 0) {
    return {
      ok: false,
      error: "Tiene horas cargadas (en ella o en sus subtareas). Quítalas primero o archívala.",
    };
  }

  const deletedAt = new Date();
  await prisma.request.updateMany({
    where: { id: { in: ids } },
    data: { deletedAt, deletedByName: user.name },
  });
  await prisma.activity.create({
    data: { requestId, type: "deleted", message: "Envió la solicitud a la papelera", actorName: user.name },
  });
  refreshLists(existing.key);
  if (existing.parent) revalidatePath(`/solicitudes/${existing.parent.key}`);
  revalidatePath("/portal");
  revalidatePath("/perfil");
  revalidatePath("/admin/papelera");
  return { ok: true, redirectTo: existing.parent ? `/solicitudes/${existing.parent.key}` : "/solicitudes" };
}

export async function restoreRequest(requestId: string) {
  const user = await getSessionUser();
  if (!user?.roleCodes.includes("ADMIN")) return;
  const existing = await prisma.request.findFirst({
    where: { id: requestId, deletedAt: { not: null } },
    include: { client: true, parent: { select: { deletedAt: true } } },
  });
  // Una subtarea con el padre en la papelera se restaura restaurando el
  // padre; con el cliente archivado, se reactiva el cliente primero.
  if (!existing?.deletedAt || existing.parent?.deletedAt || !existing.client.isActive) return;

  await prisma.request.updateMany({
    where: {
      OR: [{ id: existing.id }, { parentId: existing.id, deletedAt: existing.deletedAt }],
    },
    data: { deletedAt: null, deletedByName: null },
  });
  await prisma.activity.create({
    data: { requestId, type: "restored", message: "Restauró la solicitud desde la papelera", actorName: user.name },
  });
  refreshLists(existing.key);
  revalidatePath("/portal");
  revalidatePath("/perfil");
  revalidatePath("/admin/papelera");
}

// ---------- Motor de tareas: fusión con Codia Task, parte aditiva (2026-09-01) ----------

export async function createSubtask(parentId: string, formData: FormData) {
  const user = await getSessionUser();
  if (await requestLocked(parentId)) return;
  if (!user) return;
  const parent = await prisma.request.findUnique({
    where: { id: parentId },
    include: { client: true, collaborators: true },
  });
  if (!parent || !canActOnRequest(user, parent)) return;

  const title = String(formData.get("title") || "").trim();
  if (!title) return;

  const clientCode = await clientFolioCode(parent.clientId);
  const sub = await withKeyRetry(clientCode, (key) =>
    prisma.request.create({
      data: {
        key,
        title,
        type: parent.type,
        clientId: parent.clientId,
        projectId: parent.projectId,
        parentId: parent.id,
        requesterEmail: parent.requesterEmail,
        notifyEmails: parent.notifyEmails,
        emailRequester: parent.emailRequester,
        internal: parent.internal,
        status: "POR_HACER",
      },
    }),
  );
  await prisma.activity.create({
    data: {
      requestId: parent.id,
      type: "subtask_created",
      message: `Creó la subtarea "${title}" (${sub.key})`,
      actorName: user.name,
    },
  });
  refreshLists(parent.key);
  revalidatePath(`/solicitudes/${sub.key}`);
}

// Derivar trabajo de un ítem de protocolo (docs/funcional-checklist-y-protocolos.md):
// crea una solicitud INTERNA del proyecto, asignada a cualquier persona del
// equipo. Puede hacerlo el responsable del ítem o quien tenga protocols.run
// en el cliente, sin requests.assign. Quien deriva queda de colaborador
// para poder seguirla.
export async function deriveRunItem(runItemId: string, formData: FormData): Promise<{ error?: string; key?: string }> {
  const user = await getSessionUser();
  if (!user || user.role === "CLIENTE") return { error: "Sesión no válida." };
  const item = await prisma.runItem.findUnique({
    where: { id: runItemId },
    include: {
      run: {
        include: {
          project: { include: { client: true, stages: { select: { id: true, name: true } } } },
          version: { include: { protocol: { select: { code: true, title: true } } } },
        },
      },
    },
  });
  if (!item || item.run.closedAt) return { error: "La corrida está cerrada." };
  const { project } = item.run;
  const runner = canOnClient(user.capabilities, "protocols.run", user.id, project.client, user.ownClientIds);
  if (!runner && item.responsibleId !== user.id) return { error: "Solo el responsable del ítem puede derivarlo." };

  const title = String(formData.get("title") || "").trim().slice(0, 200);
  const assignee = await prisma.user.findFirst({
    where: { id: String(formData.get("assigneeId") || ""), isActive: true, role: { not: "CLIENTE" } },
  });
  if (!title || !assignee) return { error: "Falta el título o la persona." };
  const dueStr = String(formData.get("dueDate") || "");
  const type = String(formData.get("type") || "");
  const protocol = item.run.version.protocol;
  const stage = project.stages.find((s) => /\bqa\b/i.test(s.name));

  const req = await withKeyRetry(await clientFolioCode(project.clientId), (key) =>
    prisma.request.create({
      data: {
        key,
        title,
        type: REQUEST_TYPES.includes(type) ? type : "QA",
        description: `${protocol.code} · ${item.code}: ${item.text}\n\nDerivada desde la corrida del protocolo «${protocol.title}». Las fallas se registran como subtareas de tipo «Bug / Corrección».`,
        clientId: project.clientId,
        projectId: project.id,
        stageId: stage?.id ?? null,
        assigneeId: assignee.id,
        teamId: assignee.teamId,
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueStr) ? parseLocalDate(dueStr) : item.dueDate,
        internal: true,
        runItemId: item.id,
        emailRequester: false,
        status: "POR_HACER",
        ...(assignee.id !== user.id && { collaborators: { create: { userId: user.id } } }),
      },
    }),
  );
  await prisma.activity.create({
    data: {
      requestId: req.id,
      type: "created",
      message: `Creó la tarea interna desde ${protocol.code} · ${item.code} y la asignó a ${assignee.name}`,
      actorName: user.name,
    },
  });
  await prisma.runItemEvent.create({
    data: { runItemId: item.id, actorName: user.name, message: `Derivó «${title}» (${req.key}) a ${assignee.name}` },
  });
  if (item.status === "PENDIENTE") await prisma.runItem.update({ where: { id: item.id }, data: { status: "EN_CURSO" } });
  if (assignee.id !== user.id) {
    await notifyNewTask({
      to: assignee.email,
      requestId: req.id,
      requestKey: req.key,
      title: `Tienes una nueva tarea: ${req.key}`,
      body: `${user.name} te asignó "${title}" (${project.client.name} · ${protocol.code} ${item.code}).`,
    });
  }
  refreshLists(req.key);
  revalidatePath(`/protocolos/corridas/${item.runId}`);
  return { key: req.key };
}

export async function addCollaborator(requestId: string, userId: string) {
  const user = await getSessionUser();
  if (await requestLocked(requestId)) return;
  if (!user || !userId) return;
  const req = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  if (!req || !canActOnRequest(user, req)) return;
  if (req.collaborators.some((c) => c.userId === userId)) return;

  const collaborator = await prisma.user.findUnique({ where: { id: userId } });
  if (!collaborator) return;
  await prisma.requestCollaborator.create({ data: { requestId, userId } });
  await prisma.activity.create({
    data: {
      requestId,
      type: "collaborator_added",
      message: `Agregó a ${collaborator.name} como colaborador`,
      actorName: user.name,
    },
  });
  refreshLists(req.key);
}

export async function removeCollaborator(requestId: string, userId: string) {
  const user = await getSessionUser();
  if (await requestLocked(requestId)) return;
  if (!user) return;
  const req = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  if (!req || !canActOnRequest(user, req)) return;

  await prisma.requestCollaborator.deleteMany({ where: { requestId, userId } });
  refreshLists(req.key);
}

export async function saveCustomFieldValues(requestId: string, formData: FormData) {
  const user = await getSessionUser();
  if (await requestLocked(requestId)) return;
  if (!user) return;
  const req = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  if (!req || !canActOnRequest(user, req)) return;

  const fields = await prisma.customFieldDefinition.findMany({ where: { archivedAt: null } });
  for (const field of fields) {
    const key = `field_${field.id}`;
    if (field.type === "checkbox") {
      const value = formData.get(key) === "on" ? "true" : "false";
      await prisma.customFieldValue.upsert({
        where: { fieldId_requestId: { fieldId: field.id, requestId } },
        update: { value },
        create: { fieldId: field.id, requestId, value },
      });
      continue;
    }
    const value = String(formData.get(key) || "").trim();
    if (!value) {
      await prisma.customFieldValue.deleteMany({ where: { fieldId: field.id, requestId } });
    } else {
      await prisma.customFieldValue.upsert({
        where: { fieldId_requestId: { fieldId: field.id, requestId } },
        update: { value },
        create: { fieldId: field.id, requestId, value },
      });
    }
  }
  revalidatePath(`/solicitudes/${req.key}`);
}

export async function markCommentsRead(requestId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const req = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  if (!req) return;
  const allowed =
    user.role === "CLIENTE"
      ? user.clientId === req.clientId
      : canActOnRequest(user, req) || (!req.internal && (await canActAsClient(user, req.clientId)));
  if (!allowed) return;

  await prisma.commentRead.upsert({
    where: { userId_requestId: { userId: user.id, requestId } },
    update: { readAt: new Date() },
    create: { userId: user.id, requestId },
  });
}

// Permiso de proyectos sobre un cliente concreto (alcance "own_clients" =
// solo los clientes que el usuario coordina).
async function canProjectAction(
  user: { id: string; capabilities: Capabilities; ownClientIds?: string[] },
  action: ActionId,
  clientId: string,
) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { id: true, accountManagerId: true },
  });
  return !!client && canOnClient(user.capabilities, action, user.id, client, user.ownClientIds);
}

export async function createProject(clientId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user || !(await canProjectAction(user, "projects.manage", clientId))) return;
  if (!(await clientIsActive(clientId))) return;
  const name = String(formData.get("name") || "").trim();
  if (!name) return;
  const slug = await uniqueSlug(name, (s) => projectSlugTaken(s, clientId));
  const project = await prisma.project.create({ data: { name, clientId, slug } });
  await logAudit({
    type: "admin_project_created",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${project.id}, clientId=${clientId}`,
  });
  revalidatePath(`/admin/clientes/${clientId}`);
}

// Crear proyecto desde /proyectos/nuevo: nombre + cliente y, si el usuario
// puede cargar cubicación (projects.budget), fechas y horas estimadas.
export async function createNewProject(formData: FormData) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const clientId = String(formData.get("clientId") || "");
  const name = String(formData.get("name") || "").trim();
  const back = (error: string) => `/proyectos/nuevo?error=${error}${clientId ? `&cliente=${clientId}` : ""}`;
  if (!clientId) redirect(back("cliente"));
  if (!name) redirect(back("nombre"));
  if (!(await canProjectAction(user, "projects.manage", clientId))) redirect("/proyectos");
  if (!(await clientIsActive(clientId))) redirect(back("cliente"));

  const withBudget = await canProjectAction(user, "projects.budget", clientId);
  const startDate = withBudget ? optDate(formData.get("startDate")) : null;
  const endDate = withBudget ? optDate(formData.get("endDate")) : null;
  if (startDate && endDate && endDate < startDate) redirect(back("fechas"));

  const slug = await uniqueSlug(name, (s) => projectSlugTaken(s, clientId));
  const project = await prisma.project.create({
    data: {
      name,
      slug,
      clientId,
      description: String(formData.get("description") || "").trim(),
      startDate,
      endDate,
      estimatedHours: withBudget ? optHours(formData.get("estimatedHours")) : null,
    },
  });
  await logAudit({
    type: "admin_project_created",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${project.id}, clientId=${clientId}`,
  });
  revalidatePath("/proyectos");
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true, name: true, slug: true } });
  redirect(projectHref(project, client!));
}

// Único POR CLIENTE, no global — dos clientes pueden tener cada uno su
// propio "sitio-web" sin chocar (/proyectos/{cliente}/sitio-web).
async function projectSlugTaken(slug: string, clientId: string) {
  return (await prisma.project.count({ where: { slug, clientId } })) > 0;
}

// Nombre y descripción de la ficha. El slug no cambia, para no romper links.
export async function updateProjectDetails(projectId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user) return;
  const project = await projectForAction(user, projectId, "projects.manage");
  if (!project) return;
  const name = String(formData.get("name") || "").trim();
  if (!name) redirect(`/proyectos/${projectId}?error=nombre`);
  await prisma.project.update({
    where: { id: projectId },
    data: { name, description: String(formData.get("description") || "").trim() },
  });
  await logAudit({
    type: "project_details_updated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${projectId}${name !== project.name ? `, nombre: ${project.name} → ${name}` : ""}`,
  });
  // El nombre aparece en tablero, solicitudes, reportes y portal.
  revalidatePath("/", "layout");
}

// Borrado DEFINITIVO de un proyecto (solo ADMIN). Sus tareas no se borran:
// quedan en el cliente sin proyecto (projectId/stageId → null por la FK), así
// sus horas siguen contando en la bolsa. Etapas, reparto de horas y corridas
// de protocolos sí se van en cascada.
export async function deleteProject(projectId: string) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { name: true, clientId: true, requests: { select: { id: true } } },
  });
  if (!project) return;
  await prisma.$transaction([
    prisma.activity.createMany({
      data: project.requests.map((r) => ({
        requestId: r.id,
        type: "project_deleted",
        message: `Quedó sin proyecto: se eliminó "${project.name}"`,
        actorName: user.name,
      })),
    }),
    prisma.project.delete({ where: { id: projectId } }),
  ]);
  await logAudit({
    type: "admin_project_deleted",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${projectId} name=${project.name} clientId=${project.clientId} tareas=${project.requests.length}`,
  });
  revalidatePath("/", "layout");
  redirect("/proyectos");
}

export async function setProjectActive(projectId: string, isActive: boolean) {
  const user = await getSessionUser();
  const current = await prisma.project.findUnique({ where: { id: projectId }, select: { clientId: true } });
  if (!user || !current || !(await canProjectAction(user, "projects.manage", current.clientId))) return;
  if (isActive && !(await clientIsActive(current.clientId))) return;
  const now = new Date();
  const project = await prisma.project.update({
    where: { id: projectId },
    data: { archivedAt: isActive ? null : now },
  });
  // Cerrar un proyecto da por finalizadas sus tareas pendientes (subtareas
  // incluidas), sin avisar al cliente por cada una como haría changeStatus
  // (sería un correo por tarea). Reactivarlo no las reabre.
  let finalized = 0;
  if (!isActive) {
    const statuses = await getStatuses();
    const finalCodes = statuses.filter((s) => s.isFinal).map((s) => s.code);
    const open = await prisma.request.findMany({
      where: { projectId, archivedAt: null, status: { notIn: finalCodes } },
      select: { id: true },
    });
    const ids = open.map((r) => r.id);
    if (finalCodes.length && ids.length) {
      const status = finalCodes[0];
      await prisma.$transaction([
        prisma.request.updateMany({ where: { id: { in: ids } }, data: { status, finalizedAt: now } }),
        prisma.statusChange.createMany({
          data: ids.map((requestId) => ({ requestId, status, at: now, actorName: user.name })),
        }),
        prisma.activity.createMany({
          data: ids.map((requestId) => ({
            requestId,
            type: "status_change",
            message: "Finalizada al cerrar el proyecto",
            actorName: user.name,
          })),
        }),
      ]);
      await autoResolveFollowUps(ids);
      revalidateFollowUps();
      finalized = ids.length;
    }
  }
  await logAudit({
    type: isActive ? "admin_project_reactivated" : "admin_project_archived",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${projectId}${finalized ? ` finalizadas=${finalized}` : ""}`,
  });
  revalidatePath(`/admin/clientes/${project.clientId}`);
  revalidatePath("/proyectos", "layout");
  revalidatePath("/portal/proyectos", "layout");
  if (finalized) {
    revalidatePath("/tablero");
    revalidatePath("/solicitudes");
  }
}

// ── Proyecto como mini-ecosistema (etapa 1) ───────────────────

const optDate = (v: FormDataEntryValue | null) => {
  const s = String(v || "");
  return s ? parseLocalDate(s) : null;
};
const optHours = (v: FormDataEntryValue | null) => {
  const n = Number(String(v || "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

async function projectForAction(
  user: { id: string; capabilities: Capabilities; ownClientIds?: string[] },
  projectId: string,
  action: ActionId,
) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project || !(await canProjectAction(user, action, project.clientId))) return null;
  return project;
}

// Cubicación estimada inicial: horas y/o fechas (todo opcional).
export async function updateProjectBudget(projectId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user) return;
  const project = await projectForAction(user, projectId, "projects.budget");
  if (!project) return;
  const startDate = optDate(formData.get("startDate"));
  const endDate = optDate(formData.get("endDate"));
  if (startDate && endDate && endDate < startDate) redirect(`/proyectos/${projectId}?error=fechas`);
  // El marco no puede dejar afuera etapas ya definidas.
  const stages = await prisma.projectStage.findMany({ where: { projectId } });
  if (stages.some((s) => stageDateIssue(s, { startDate, endDate }) === "fuera_marco")) {
    redirect(`/proyectos/${projectId}?error=etapas_fuera`);
  }
  await prisma.project.update({
    where: { id: projectId },
    data: { startDate, endDate, estimatedHours: optHours(formData.get("estimatedHours")) },
  });
  await logAudit({
    type: "project_budget_updated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${projectId}`,
  });
  revalidatePath(`/proyectos/${projectId}`);
  revalidatePath("/proyectos");
}

// Marca el proyecto como completado (100%, empieza la garantía) o lo reabre si
// la fecha viene vacía. No cierra tareas: lo pendiente se sigue trabajando.
export async function setProjectCompleted(projectId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user) return;
  const project = await projectForAction(user, projectId, "projects.manage");
  if (!project) return;
  const raw = String(formData.get("completedAt") || "");
  const completedAt = optDate(raw);
  if (completedAt && (Number.isNaN(completedAt.getTime()) || raw > chileDateKey(new Date()))) {
    redirect(`/proyectos/${projectId}?error=fecha_completado`);
  }
  await prisma.project.update({ where: { id: projectId }, data: { completedAt } });
  await logAudit({
    type: completedAt ? "project_completed" : "project_reopened",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${projectId}${completedAt ? `, fecha=${raw}` : ""}`,
  });
  revalidatePath("/proyectos", "layout");
  revalidatePath("/portal/proyectos", "layout");
}

// Quién puede tocar una etapa: las propuestas son parte de la cubicación
// (projects.budget); las adicionales, creadas con el proyecto en curso,
// las gestiona projects.manage. Antes de confirmar la cubicación toda
// etapa nueva es propuesta.
function stageAction(project: { baselineAt: Date | null }, stage: { isAdditional: boolean } | null): ActionId {
  const additional = stage ? stage.isAdditional : !!project.baselineAt;
  return additional ? "projects.manage" : "projects.budget";
}

// Congela la cubicación: lo propuesto queda como referencia del comparativo.
export async function confirmProjectBudget(projectId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const project = await projectForAction(user, projectId, "projects.budget");
  if (!project || project.baselineAt) return;
  if (!project.estimatedHours && !(project.startDate && project.endDate)) {
    redirect(`/proyectos/${projectId}?error=cubicacion_vacia`);
  }
  // Lo adicional pasa a ser parte de la nueva referencia (si se reabrió antes).
  await prisma.$transaction([
    prisma.project.update({ where: { id: projectId }, data: { baselineAt: new Date() } }),
    prisma.projectStage.updateMany({ where: { projectId }, data: { isAdditional: false } }),
  ]);
  await logAudit({
    type: "project_budget_confirmed",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${projectId}`,
  });
  revalidatePath(`/proyectos/${projectId}`);
}

// Reabrir la cubicación (director / projects.budget): vuelve a permitir
// editar lo propuesto libremente hasta confirmarla de nuevo. Queda auditado
// porque cambia la referencia del comparativo.
export async function reopenProjectBudget(projectId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const project = await projectForAction(user, projectId, "projects.budget");
  if (!project || !project.baselineAt) return;
  await prisma.project.update({ where: { id: projectId }, data: { baselineAt: null } });
  await logAudit({
    type: "project_budget_reopened",
    actorId: user.id,
    actorEmail: user.email,
    detail: `projectId=${projectId}, confirmadaEl=${project.baselineAt.toISOString()}`,
  });
  revalidatePath(`/proyectos/${projectId}`);
}

export async function saveStage(projectId: string, stageId: string | null, formData: FormData) {
  const user = await getSessionUser();
  if (!user) return;
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) return;
  const stage = stageId ? await prisma.projectStage.findFirst({ where: { id: stageId, projectId } }) : null;
  if (stageId && !stage) return;
  const action = stageAction(project, stage);
  if (!(await canProjectAction(user, action, project.clientId))) return;

  const name = String(formData.get("name") || "").trim();
  if (!name) return;
  const startDate = optDate(formData.get("startDate"));
  const endDate = optDate(formData.get("endDate"));
  const issue = stageDateIssue({ startDate, endDate }, project);
  if (issue === "orden") redirect(`/proyectos/${projectId}?error=fechas`);
  if (issue === "fuera_marco") redirect(`/proyectos/${projectId}?error=fuera_marco`);
  // Con el proyecto en curso, una etapa adicional debe declarar sus fechas
  // para poder comprobar que cabe en el marco inicial.
  const isNewAdditional = !stage && !!project.baselineAt;
  if (isNewAdditional && project.startDate && project.endDate && (!startDate || !endDate)) {
    redirect(`/proyectos/${projectId}?error=fechas_requeridas`);
  }
  const data = { name, startDate, endDate, estimatedHours: optHours(formData.get("estimatedHours")) };
  if (stage) {
    await prisma.projectStage.update({ where: { id: stage.id }, data });
    if (!stage.isAdditional && project.baselineAt) {
      // Cambiar lo propuesto después de confirmar altera el comparativo: queda registrado.
      await logAudit({
        type: "project_baseline_stage_changed",
        actorId: user.id,
        actorEmail: user.email,
        detail: `projectId=${projectId}, stageId=${stage.id}`,
      });
    }
  } else {
    const last = await prisma.projectStage.aggregate({ where: { projectId }, _max: { sortOrder: true } });
    await prisma.projectStage.create({
      data: { ...data, projectId, sortOrder: (last._max.sortOrder ?? 0) + 1, isAdditional: isNewAdditional },
    });
  }
  revalidatePath(`/proyectos/${projectId}`);
}

export async function deleteStage(projectId: string, stageId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  const stage = await prisma.projectStage.findFirst({ where: { id: stageId, projectId } });
  if (!project || !stage) return;
  if (!(await canProjectAction(user, stageAction(project, stage), project.clientId))) return;
  // Las solicitudes de la etapa quedan sin etapa (onDelete: SetNull).
  await prisma.projectStage.delete({ where: { id: stage.id } });
  if (!stage.isAdditional && project.baselineAt) {
    await logAudit({
      type: "project_baseline_stage_deleted",
      actorId: user.id,
      actorEmail: user.email,
      detail: `projectId=${projectId}, stage=${stage.name}`,
    });
  }
  revalidatePath(`/proyectos/${projectId}`);
}

// Horas cubicadas de la etapa por persona (dedicación vendida del reporte).
// Reemplaza todo el reparto; una persona repetida suma sus horas. Mismo
// permiso que editar la etapa.
export async function saveStageAllocations(projectId: string, stageId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user) return;
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  const stage = await prisma.projectStage.findFirst({ where: { id: stageId, projectId } });
  if (!project || !stage) return;
  if (!(await canProjectAction(user, stageAction(project, stage), project.clientId))) return;
  const userIds = formData.getAll("allocUser").map(String);
  const hours = formData.getAll("allocHours").map((v) => optHours(v));
  const byUser = new Map<string, number>();
  userIds.forEach((id, i) => {
    if (id && hours[i]) byUser.set(id, (byUser.get(id) ?? 0) + hours[i]!);
  });
  const valid = await prisma.user.findMany({
    where: { id: { in: [...byUser.keys()] }, role: { not: "CLIENTE" } },
    select: { id: true },
  });
  await prisma.$transaction([
    prisma.stageAllocation.deleteMany({ where: { stageId } }),
    prisma.stageAllocation.createMany({ data: valid.map((u) => ({ stageId, userId: u.id, hours: byUser.get(u.id)! })) }),
  ]);
  if (!stage.isAdditional && project.baselineAt) {
    await logAudit({
      type: "project_baseline_stage_changed",
      actorId: user.id,
      actorEmail: user.email,
      detail: `projectId=${projectId}, stageId=${stageId}, reparto por persona`,
    });
  }
  revalidatePath(`/proyectos/${projectId}`);
}

// Asignar una tarea a una etapa desde la ficha del proyecto.
export async function setRequestStage(requestId: string, formData: FormData) {
  const user = await getSessionUser();
  if (await requestLocked(requestId)) return;
  if (!user) return;
  const req = await prisma.request.findUnique({ where: { id: requestId }, select: { projectId: true } });
  if (!req?.projectId || !(await projectForAction(user, req.projectId, "projects.manage"))) return;
  const raw = String(formData.get("stageId") || "");
  const stage = raw
    ? await prisma.projectStage.findFirst({ where: { id: raw, projectId: req.projectId }, select: { id: true } })
    : null;
  await prisma.request.update({ where: { id: requestId }, data: { stageId: stage?.id ?? null } });
  revalidatePath(`/proyectos/${req.projectId}`);
}

export async function createCustomField(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");
  const label = String(formData.get("label") || "").trim();
  const type = String(formData.get("type") || "text");
  if (!label) redirect("/admin/campos?error=nombre");

  const options =
    type === "select"
      ? String(formData.get("options") || "")
          .split(",")
          .map((o) => o.trim())
          .filter(Boolean)
      : [];

  const field = await prisma.customFieldDefinition.create({
    data: { label, type, options },
  });
  await logAudit({
    type: "admin_custom_field_created",
    actorId: user.id,
    actorEmail: user.email,
    detail: `fieldId=${field.id}, label=${label}`,
  });
  revalidatePath("/admin/campos");
  redirect("/admin/campos");
}

export async function setCustomFieldActive(fieldId: string, isActive: boolean) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return;
  await prisma.customFieldDefinition.update({
    where: { id: fieldId },
    data: { archivedAt: isActive ? null : new Date() },
  });
  await logAudit({
    type: isActive ? "admin_custom_field_reactivated" : "admin_custom_field_archived",
    actorId: user.id,
    actorEmail: user.email,
    detail: `fieldId=${fieldId}`,
  });
  revalidatePath("/admin/campos");
}

function statusFormValues(formData: FormData, fallbackSortOrder: number) {
  const label = String(formData.get("label") || "").trim();
  const color = String(formData.get("color") || "#7f7f7f").trim();
  const isFinal = formData.get("isFinal") === "on";
  const isOptional = formData.get("isOptional") === "on";
  const waitsOnClient = formData.get("waitsOnClient") === "on";
  const sortOrderRaw = formData.get("sortOrder");
  const sortOrder =
    sortOrderRaw !== null && sortOrderRaw !== ""
      ? Number(sortOrderRaw)
      : fallbackSortOrder;
  return { label, color, isFinal, isOptional, waitsOnClient, sortOrder };
}

export async function createStatus(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");

  const code = String(formData.get("code") || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const count = await prisma.status.count();
  const { label, color, isFinal, isOptional, waitsOnClient, sortOrder } = statusFormValues(formData, count);
  if (!code || !label) redirect("/admin/estados?error=datos");

  const existing = await prisma.status.findUnique({ where: { code } });
  if (existing) redirect("/admin/estados?error=code_existente");

  const status = await prisma.status.create({
    data: { code, label, color, isFinal, isOptional, waitsOnClient, sortOrder },
  });
  await logAudit({
    type: "admin_status_created",
    actorId: user.id,
    actorEmail: user.email,
    detail: `statusId=${status.id}, code=${status.code}`,
  });
  refreshLists();
  revalidatePath("/admin/estados");
  redirect("/admin/estados");
}

export async function updateStatus(statusId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");

  const { label, color, isFinal, isOptional, waitsOnClient, sortOrder } = statusFormValues(formData, 0);
  if (!label) redirect("/admin/estados?error=datos");

  await prisma.status.update({
    where: { id: statusId },
    data: { label, color, isFinal, isOptional, waitsOnClient, sortOrder },
  });
  await logAudit({
    type: "admin_status_updated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `statusId=${statusId}`,
  });
  refreshLists();
  revalidatePath("/admin/estados");
  redirect("/admin/estados");
}

export async function setStatusActive(statusId: string, isActive: boolean) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return;
  await prisma.status.update({
    where: { id: statusId },
    data: { archivedAt: isActive ? null : new Date() },
  });
  await logAudit({
    type: isActive ? "admin_status_reactivated" : "admin_status_archived",
    actorId: user.id,
    actorEmail: user.email,
    detail: `statusId=${statusId}`,
  });
  refreshLists();
  revalidatePath("/admin/estados");
}

// ---------- Administración: roles y permisos (Nuevo #3, ADR-011) ----------

export async function createRole(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");

  const name = String(formData.get("name") || "").trim();
  if (!name) redirect("/admin/roles?error=datos");

  const code = name
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // acentos
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const existing = await prisma.role.findUnique({ where: { code } });
  if (existing) redirect("/admin/roles?error=code_existente");

  const role = await prisma.role.create({ data: { code, name } });
  await logAudit({
    type: "admin_role_created",
    actorId: user.id,
    actorEmail: user.email,
    detail: `roleId=${role.id}, code=${role.code}`,
  });
  revalidatePath("/admin/roles");
  redirect(`/admin/roles/${role.id}`);
}

export async function updateRolePermissions(roleId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");

  const name = String(formData.get("name") || "").trim();
  if (!name) redirect(`/admin/roles/${roleId}?error=datos`);

  await prisma.$transaction([
    prisma.role.update({ where: { id: roleId }, data: { name } }),
    prisma.rolePermission.deleteMany({ where: { roleId } }),
    // "Sin acceso" se guarda como fila explícita (scope "none"), no como
    // ausencia: si no, la carga de roles del deploy (seed-roles, que crea
    // los permisos por defecto que faltan) se lo volvía a dar al rol.
    prisma.rolePermission.createMany({
      data: ACTIONS.map((a) => {
        const scope = String(formData.get(`scope__${a.key}`) || "none");
        return { roleId, action: a.key, scope: a.scopes.includes(scope as Scope) ? scope : "none" };
      }),
    }),
  ]);
  await logAudit({
    type: "admin_role_permissions_updated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `roleId=${roleId}`,
  });
  revalidatePath("/admin/roles");
  revalidatePath(`/admin/roles/${roleId}`);
  redirect("/admin/roles");
}

export async function setRoleActive(roleId: string, isActive: boolean) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return;
  await prisma.role.update({
    where: { id: roleId },
    data: { archivedAt: isActive ? null : new Date() },
  });
  await logAudit({
    type: isActive ? "admin_role_reactivated" : "admin_role_archived",
    actorId: user.id,
    actorEmail: user.email,
    detail: `roleId=${roleId}`,
  });
  revalidatePath("/admin/roles");
}

// Carga directa desde la ficha: siempre deja un bloque en el calendario de la
// persona ya confirmado (mismo resultado que confirmar un bloque desde
// /perfil) — antes solo creaba el TimeEntry y esas horas no aparecían en
// ningún horario del calendario. El fin llega escrito ("Hasta") o se calcula
// desde el inicio y la duración; el bloque no puede pasar a otro día.
export async function logHours(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return;
  const requestId = String(formData.get("requestId") || "");
  const note = String(formData.get("note") || "").trim();
  const dateStr = String(formData.get("date") || "");
  const start = parseDateTimeLocal(`${dateStr}T${formData.get("start") || ""}`);
  let end: Date | null;
  if (formData.has("duration")) {
    const minutes = durationToMinutes(String(formData.get("duration")), String(formData.get("unit")));
    end = start && minutes ? new Date(start.getTime() + minutes * 60_000) : null;
  } else {
    end = parseDateTimeLocal(`${dateStr}T${formData.get("end") || ""}`);
  }
  if (!requestId || !start || !end || end <= start || chileDateKey(end) !== chileDateKey(start)) return;
  const hours = Math.round(((end.getTime() - start.getTime()) / 3_600_000) * 100) / 100;
  if (await requestLocked(requestId)) return;
  await prisma.timeEntry.create({
    data: {
      requestId,
      userId: user.id,
      hours,
      note: note || null,
      date: parseLocalDate(dateStr),
      ...(await timeEntrySnapshot(user.id, requestId)),
      scheduleBlock: { create: { userId: user.id, requestId, start, end, note: note || null } },
    },
  });
  const req = await prisma.request.findUnique({ where: { id: requestId } });
  await prisma.activity.create({
    data: {
      requestId,
      type: "time_logged",
      message: `Cargó ${hours} h${note ? ` — ${note}` : ""}`,
      actorName: user.name,
    },
  });
  if (req) revalidatePath(`/solicitudes/${req.key}`);
  revalidatePath("/perfil");
  revalidatePath("/bolsa");
  revalidatePath("/dashboard");
}

// Corrección de horas ya cargadas (typo, fecha errada, etc.) — a
// diferencia de comentarios (donde solo el autor edita lo suyo), acá
// cualquiera con el permiso hours.manage puede corregir horas de
// cualquier persona, porque el problema típico es "alguien más se dio
// cuenta del error", no el propio autor.
async function timeEntryForAction(
  user: { id: string; capabilities: Capabilities; ownClientIds?: string[] },
  entryId: string,
) {
  const entry = await prisma.timeEntry.findUnique({
    where: { id: entryId },
    include: { request: { include: { client: true } } },
  });
  if (!entry) return null;
  return canOnClient(user.capabilities, "hours.manage", user.id, entry.request.client, user.ownClientIds)
    ? entry
    : null;
}

export async function updateTimeEntry(entryId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user) return;
  const entry = await timeEntryForAction(user, entryId);
  if (!entry || entry.request.archivedAt) return;
  const hours = parseFloat(String(formData.get("hours") || "0"));
  if (!hours || hours <= 0) return;
  const note = String(formData.get("note") || "").trim();
  const dateStr = String(formData.get("date") || "");

  await prisma.timeEntry.update({
    where: { id: entryId },
    data: { hours, note: note || null, ...(dateStr ? { date: parseLocalDate(dateStr) } : {}) },
  });
  // Si nació de un bloque del calendario, el bloque acompaña la corrección:
  // mismo inicio (en el nuevo día, si cambió la fecha) y término = inicio + horas.
  // Inversa de updateScheduleBlock, que ajusta las horas al estirar el bloque.
  const block = await prisma.scheduleBlock.findFirst({ where: { timeEntryId: entryId } });
  if (block) {
    const dayDiff = dateStr
      ? Math.round((Date.parse(dateStr) - Date.parse(chileDateKey(block.start))) / 86_400_000)
      : 0;
    // ponytail: corrimiento de días exactos; un cambio de horario (DST) entre medio lo corre 1 h.
    const start = new Date(block.start.getTime() + dayDiff * 86_400_000);
    await prisma.scheduleBlock.update({
      where: { id: block.id },
      data: { start, end: new Date(start.getTime() + hours * 3_600_000) },
    });
    revalidatePath("/perfil");
  }
  await prisma.activity.create({
    data: {
      requestId: entry.requestId,
      type: "time_edited",
      message: `Corrigió una carga de horas de ${entry.userId === user.id ? "sí mismo" : "otra persona"} a ${hours} h`,
      actorName: user.name,
    },
  });
  revalidatePath(`/solicitudes/${entry.request.key}`);
  revalidatePath("/bolsa");
  revalidatePath("/dashboard");
}

export async function deleteTimeEntry(entryId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const entry = await timeEntryForAction(user, entryId);
  if (!entry || entry.request.archivedAt) return;

  // Si nació de un bloque del calendario, el bloque se borra con ella: si
  // quedaba "sin confirmar", al volver a cargar las horas se cruzaba con el nuevo.
  await prisma.$transaction([
    prisma.scheduleBlock.deleteMany({ where: { timeEntryId: entryId } }),
    prisma.timeEntry.delete({ where: { id: entryId } }),
  ]);
  revalidatePath("/perfil");
  await prisma.activity.create({
    data: {
      requestId: entry.requestId,
      type: "time_edited",
      message: `Eliminó una carga de ${entry.hours} h`,
      actorName: user.name,
    },
  });
  revalidatePath(`/solicitudes/${entry.request.key}`);
  revalidatePath("/bolsa");
  revalidatePath("/dashboard");
}

// Menciones (@Nombre) de un comentario del equipo. Los ids vienen del
// autocompletado; solo cuentan los que siguen escritos en el texto (si
// borró la mención antes de enviar, no avisa). Si la persona no puede
// abrir la tarea (ej. rol con alcance "solo asignadas"), se la suma como
// colaboradora — si no, el link del aviso le daría 404.
async function notifyMentions(
  req: { id: string; key: string },
  author: { id: string; name: string },
  body: string,
  ids: string[],
): Promise<Set<string>> {
  const notified = new Set<string>();
  const candidates = [...new Set(ids)].filter((id) => id && id !== author.id).slice(0, 20);
  for (const id of candidates) {
    const u = await loadAuthzUser(id);
    if (!u || u.role === "CLIENTE" || !body.includes(`@${u.name}`)) continue;
    const full = await prisma.request.findUnique({
      where: { id: req.id },
      include: { client: true, collaborators: true },
    });
    if (!full) return notified;
    if (!canViewRequest(u, full)) {
      await prisma.requestCollaborator.create({ data: { requestId: req.id, userId: u.id } });
      await prisma.activity.create({
        data: {
          requestId: req.id,
          type: "collaborator_added",
          message: `Sumó a ${u.name} como colaborador al mencionarlo`,
          actorName: author.name,
        },
      });
    }
    await notifyMention({ to: u.email, requestId: req.id, requestKey: req.key, authorName: author.name, body });
    notified.add(u.id);
  }
  return notified;
}

export async function addComment(formData: FormData) {
  const user = await getSessionUser();
  const requestId = String(formData.get("requestId") || "");
  const body = String(formData.get("body") || "").trim();
  const isClient = String(formData.get("isClient") || "") === "1";
  const isInternal = !isClient && String(formData.get("internal") || "") === "1";
  if (!requestId || !body) return;
  if (await requestLocked(requestId)) return;
  const req = await prisma.request.findUnique({
    where: { id: requestId },
    include: { assignee: true, client: true },
  });
  if (!req) return;

  // El comentario de cliente exige sesión de portal dueña de la solicitud
  // (evita comentar o suplantar en solicitudes de otros clientes); el de
  // equipo exige sesión interna. El autor sale de la sesión, no del form.
  let authorName: string;
  if (isClient) {
    if (!user || req.internal || !(await canActAsClient(user, req.clientId))) return;
    authorName = user.email;
  } else {
    if (!user || !isTeamRole(user.role)) return;
    authorName = user.name;
  }

  // Cita: solo vale un comentario de esta misma solicitud.
  const replyToId = String(formData.get("replyToId") || "");
  const replyTo = replyToId
    ? await prisma.comment.findFirst({
        where: { id: replyToId, requestId },
        select: { id: true, author: { select: { id: true, email: true, role: true, isActive: true } } },
      })
    : null;

  await prisma.comment.create({
    data: {
      requestId,
      body,
      isClient,
      isInternal,
      authorId: isClient ? null : user!.id,
      authorName,
      replyToId: replyTo?.id,
    },
  });
  await prisma.activity.create({
    data: {
      requestId,
      type: "comment",
      message: isInternal ? "Agregó un comentario interno" : "Agregó un comentario",
      actorName: authorName,
    },
  });
  const mentioned = isClient
    ? new Set<string>()
    : await notifyMentions(req, user!, body, formData.getAll("mentions").map(String));
  // Respuesta: avisa al autor del comentario citado (solo equipo — el
  // cliente ya recibe "Nuevo comentario"), salvo que se responda a sí
  // mismo o ya le llegó el aviso por mención en este mismo comentario.
  const repliedTo = replyTo?.author;
  if (
    repliedTo &&
    repliedTo.isActive &&
    repliedTo.role !== "CLIENTE" &&
    repliedTo.id !== user!.id &&
    !mentioned.has(repliedTo.id)
  ) {
    await notifyReply({ to: repliedTo.email, requestId, requestKey: req.key, authorName, body });
  }
  if (!isClient && !isInternal && !req.internal && req.requesterEmail) {
    await notifyClient({
      to: req.requesterEmail,
      requestId,
      title: `Nuevo comentario en ${req.key}`,
      body,
      email: emailsRequester(req, user!.email),
    });
  }
  if (isClient) {
    for (const to of await teamAlertEmails(req.assignee?.email)) {
      await notifyTeam({
        to,
        requestId,
        title: `Feedback del cliente en ${req.key}`,
        body: `${req.client.name} comentó en "${req.title}": ${body.slice(0, 140)}`,
      });
    }
  }
  if (req) {
    revalidatePath(`/solicitudes/${req.key}`);
    revalidatePath(`/portal/solicitud/${req.key}`);
  }
  revalidatePath("/portal");
}

// Rec. #33 — solo el autor puede editar/eliminar su propio comentario, y
// solo comentarios de equipo (authorId real): los del portal del cliente
// se guardan con authorId null (ver addComment), fuera de alcance acá.
export async function editComment(commentId: string, body: string) {
  const user = await getSessionUser();
  if (!user) return;
  const trimmed = body.trim();
  if (!trimmed) return;
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    include: { request: { select: { key: true, archivedAt: true } } },
  });
  if (!comment || comment.request.archivedAt || !comment.authorId || comment.authorId !== user.id) return;

  await prisma.comment.update({ where: { id: commentId }, data: { body: trimmed } });
  revalidatePath(`/solicitudes/${comment.request.key}`);
}

export async function deleteComment(commentId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    include: { request: { select: { key: true, archivedAt: true } } },
  });
  if (!comment || comment.request.archivedAt || !comment.authorId || comment.authorId !== user.id) return;

  await prisma.comment.delete({ where: { id: commentId } });
  revalidatePath(`/solicitudes/${comment.request.key}`);
}

// Marcar/desmarcar resuelto: cualquiera del equipo que pueda actuar
// sobre la solicitud (no solo el autor — se resuelve el del cliente).
export async function setCommentResolved(commentId: string, resolved: boolean) {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return;
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    include: { request: { include: { client: true, collaborators: true } } },
  });
  if (!comment || comment.request.archivedAt || !canActOnRequest(user, comment.request)) return;

  await prisma.comment.update({
    where: { id: commentId },
    data: resolved
      ? { resolvedAt: new Date(), resolvedByName: user.name }
      : { resolvedAt: null, resolvedByName: null },
  });
  revalidatePath(`/solicitudes/${comment.request.key}`);
}

export async function addUrlAttachment(formData: FormData) {
  const user = await getSessionUser();
  const requestId = String(formData.get("requestId") || "");
  const name = String(formData.get("name") || "Enlace").trim();
  const url = String(formData.get("url") || "").trim();
  if (!requestId || !url) return;
  if (await requestLocked(requestId)) return;
  const req = await prisma.request.findUnique({
    where: { id: requestId },
    include: { client: true, collaborators: true },
  });
  if (!user || !req || !canActOnRequest(user, req)) return;
  await prisma.attachment.create({
    data: { requestId, kind: "url", name: name || url, url },
  });
  revalidatePath(`/solicitudes/${req.key}`);
}

// Rec. #34 — mismo permiso que agregar un adjunto (canActOnRequest), no
// "solo quien lo subió": Attachment no registra quién lo subió, y
// exigirlo obligaría a migrar datos existentes por un ítem P2.
export async function deleteAttachment(attachmentId: string) {
  const user = await getSessionUser();
  if (!user) return;
  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
    include: { request: { include: { client: true, collaborators: true } } },
  });
  if (!attachment || attachment.request.archivedAt || !canActOnRequest(user, attachment.request)) return;

  await prisma.attachment.delete({ where: { id: attachmentId } });
  if (attachment.kind !== "url") {
    const filename = attachment.url.split("/").pop();
    if (filename) await deleteFromStorage(filename).catch(() => {});
  }
  revalidatePath(`/solicitudes/${attachment.request.key}`);
}

export async function setClientPriority(
  requestId: string,
  value: number,
): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  const v = Math.round(value);
  if (!user || v < 1 || v > 5) return { ok: false };
  if (await requestLocked(requestId)) return { ok: false };
  const existing = await prisma.request.findUnique({
    where: { id: requestId },
    select: { clientId: true, internal: true },
  });
  if (!existing || existing.internal || !(await canActAsClient(user, existing.clientId))) return { ok: false };
  const req = await prisma.request.update({
    where: { id: requestId },
    data: { clientPriority: v },
    include: { assignee: true, client: true },
  });
  for (const to of await teamAlertEmails(req.assignee?.email)) {
    await notifyTeam({
      to,
      requestId,
      title: `${req.client.name} cambió la prioridad de ${req.key}`,
      body: `"${req.title}" ahora tiene prioridad ${v}/5 para el cliente.`,
    });
  }
  revalidatePath("/portal");
  revalidatePath(`/solicitudes/${req.key}`);
  revalidatePath("/solicitudes");
  revalidatePath("/mi-espacio");
  return { ok: true };
}

// Traspaso de tarea entre perfiles (ej: diseño → desarrollo). Notifica al
// colaborador que la recibe; al cliente solo se le informa si además cambia
// el estado (nunca "Finalizada" desde aquí — eso ocurre al terminar de verdad).
export async function handoffRequest(formData: FormData) {
  const user = await getSessionUser();
  if (!user) return;
  const requestId = String(formData.get("requestId") || "");
  const toUserId = String(formData.get("toUserId") || "");
  const note = String(formData.get("note") || "").trim();
  const newStatus = String(formData.get("newStatus") || "KEEP");
  if (!requestId || !toUserId) return;
  if (await requestLocked(requestId)) return;

  const [to, req] = await Promise.all([
    prisma.user.findUnique({ where: { id: toUserId } }),
    prisma.request.findUnique({
      where: { id: requestId },
      include: { client: true, collaborators: true },
    }),
  ]);
  if (!to || !req) return;
  if (!canActOnRequest(user, req)) return;

  const statusMap = await getStatusMap();
  const statusChanges =
    newStatus !== "KEEP" &&
    !statusMap[newStatus]?.isFinal &&
    !!statusMap[newStatus] &&
    newStatus !== req.status;
  await prisma.request.update({
    where: { id: requestId },
    data: {
      assigneeId: to.id,
      teamId: to.teamId ?? undefined,
      ...(statusChanges
        ? { status: newStatus, statusChanges: { create: { status: newStatus, actorName: user.name } } }
        : {}),
    },
  });
  await prisma.activity.create({
    data: {
      requestId,
      type: "handoff",
      message: `Envió la tarea a ${to.name}${note ? ` — ${note}` : ""}`,
      actorName: user.name,
    },
  });
  await notifyTeam({
    to: to.email,
    requestId,
    title: `${user.name} te envió la tarea ${req.key}`,
    body: `"${req.title}" (${req.client.name})${note ? ` — ${note}` : ""}`,
  });
  if (statusChanges) {
    await notifyStatusChange(req, statusMap[newStatus]?.label ?? newStatus, user.email);
  }
  refreshLists(req.key);
  revalidatePath("/portal");
}

export async function markTeamAlertsRead() {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return;
  await prisma.notification.updateMany({
    where: { recipientEmail: user.email, channel: "team", read: false },
    data: { read: true },
  });
  revalidatePath("/mi-espacio");
}

// Borrar notificaciones propias: una (id) o todas las ya leídas (sin id).
export async function deleteTeamAlerts(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return;
  const id = formData.get("id");
  await prisma.notification.deleteMany({
    where: {
      recipientEmail: user.email,
      channel: "team",
      ...(typeof id === "string" && id ? { id } : { read: true }),
    },
  });
  revalidatePath("/mi-espacio");
}

export async function submitRequest(formData: FormData) {
  // Solo equipo interno con sesión: el cliente ingresa las suyas desde su
  // portal (submitClientRequest).
  const sessionUser = await getSessionUser();
  if (!sessionUser || sessionUser.role === "CLIENTE") redirect("/login");

  const ip = await clientIp();
  if (!rateLimit(`solicitar:${ip}`, 5, 10 * 60 * 1000)) {
    redirect("/solicitar?error=rate_limit");
  }

  const clientId = String(formData.get("clientId") || "");
  const requesterEmail = String(formData.get("requesterEmail") || "").trim();
  const type = String(formData.get("type") || "Solicitud");
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const rawPriority = String(formData.get("priority") || "MEDIA");
  const priority = PRIORITY_MAP[rawPriority] ? rawPriority : "MEDIA";
  const dueStr = String(formData.get("dueDate") || "");
  const emailRequester = formData.get("emailRequester") === "1";
  if (!clientId || !title) redirect("/solicitar?error=datos");
  // Cliente archivado: no recibe solicitudes por ninguna vía (el select ya
  // no lo muestra; esto cubre un POST armado a mano).
  if (!(await clientIsActive(clientId))) redirect("/solicitar?error=datos");
  if (!isValidEmail(requesterEmail)) redirect("/solicitar?error=correo");
  // Sitio/proyecto opcional: solo si pertenece a la empresa elegida.
  const rawProject = String(formData.get("projectId") || "");
  const project = rawProject
    ? await prisma.project.findFirst({
        where: { id: rawProject, clientId, archivedAt: null },
        select: { id: true },
      })
    : null;

  // Responsable opcional: solo cuenta con permiso de asignar (mismo permiso
  // que assignRequest) y si el perfil está asociado a ESE cliente
  // (encargado de cuenta o miembro).
  const rawAssignee = String(formData.get("assigneeId") || "");
  const assignee =
    rawAssignee && hasAccess(sessionUser.capabilities, "requests.assign")
      ? await prisma.user.findFirst({
          where: {
            id: rawAssignee,
            role: { not: "CLIENTE" },
            isActive: true,
            OR: [{ managedClients: { some: { id: clientId } } }, { clientMemberships: { some: { clientId } } }],
          },
          select: { id: true, name: true, email: true, teamId: true },
        })
      : null;

  const clientCode = await clientFolioCode(clientId);
  const req = await withKeyRetry(clientCode, (key) =>
    prisma.request.create({
      data: {
        key,
        title,
        type,
        description,
        priority,
        requesterEmail,
        notifyEmails: parseEmailList(String(formData.get("notifyEmails") || "")).filter(
          (e) => e !== requesterEmail.toLowerCase(),
        ),
        emailRequester,
        clientId,
        projectId: project?.id ?? null,
        assigneeId: assignee?.id ?? null,
        teamId: assignee?.teamId ?? null,
        status: "SIN_TRIAGE",
        dueDate: dueStr ? parseLocalDate(dueStr) : null,
      },
      include: { client: true },
    }),
  );
  // La solicitud ya existe: un archivo que falla se avisa, pero no la bota
  // (reintentar el formulario la duplicaría).
  const files = formData.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  const stored = await Promise.all(
    files.map((f) =>
      storeUploadedFile(req.id, f).catch((e) => {
        console.error("Adjunto de solicitud", req.key, e);
        return null;
      }),
    ),
  );
  const failedFiles = stored.filter((s) => !s).length;
  await prisma.activity.create({
    data: {
      requestId: req.id,
      type: "created",
      message: `Creó la solicitud para ${requesterEmail}`,
      actorName: sessionUser.name,
    },
  });
  if (assignee) {
    await prisma.activity.create({
      data: {
        requestId: req.id,
        type: "assigned",
        message: `Asignó a ${assignee.name}`,
        actorName: sessionUser.name,
      },
    });
    if (assignee.id !== sessionUser.id) {
      await notifyNewTask({
        to: assignee.email,
        requestId: req.id,
        requestKey: req.key,
        title: `Tienes una nueva tarea: ${req.key}`,
        body: `${sessionUser.name} creó "${title}" (${req.client.name}) y te la asignó.`,
      });
    }
  }
  await notifyStatusRecipients(
    req,
    {
      title: `Recibimos tu solicitud ${req.key}`,
      body: `Recibimos tu solicitud "${title}" para ${req.client.name}. Su folio es ${req.key} y su estado es "Sin triaje". Te avisaremos por correo cada cambio de estado.`,
    },
    sessionUser.email,
  );
  refreshLists();
  redirect(`/solicitar/gracias?key=${req.key}${failedFiles ? `&adjuntos=${failedFiles}` : ""}`);
}

// ── Portal del cliente ──────────────────────────────────────────
// El login del portal usa la misma acción `login` (arriba) con
// sin distinción de pantalla (un solo /login); logout usa la misma `logout`.

// Selector "ver como cliente": solo acepta clientes a los que el usuario
// tiene acceso (getPortalContext ignora cualquier otro valor).
export async function setPortalClient(formData: FormData) {
  const user = await getSessionUser();
  if (!user) return;
  const clientId = String(formData.get("clientId") || "");
  if (await canActAsClient(user, clientId)) {
    (await cookies()).set(PORTAL_CLIENT_COOKIE, clientId, { path: "/", httpOnly: true, sameSite: "lax" });
  }
  redirect("/portal");
}

export async function submitClientRequest(formData: FormData) {
  const ctx = await getPortalContext();
  if (!ctx) redirect("/portal");
  const email = ctx.user.email;
  const client = ctx.client;
  if (!client.isActive) redirect("/portal");

  const type = String(formData.get("type") || "Otro");
  // Sitio/proyecto opcional: solo si pertenece a este cliente.
  const rawProject = String(formData.get("projectId") || "");
  const project = rawProject
    ? await prisma.project.findFirst({
        where: { id: rawProject, clientId: client.id, archivedAt: null },
        select: { id: true },
      })
    : null;
  const description = String(formData.get("description") || "").trim();
  const rawPriority = String(formData.get("priority") || "MEDIA");
  const priority = PRIORITY_MAP[rawPriority] ? rawPriority : "MEDIA";
  const dueStr = String(formData.get("dueDate") || "");
  const file = formData.get("file") as File | null;
  if (!description) redirect("/portal/nueva?error=descripcion");

  const firstLine = description.split("\n")[0];
  const title =
    firstLine.length > 70 ? `${firstLine.slice(0, 67).trimEnd()}…` : firstLine;

  const clientCode = client.code ?? (await clientFolioCode(client.id));
  const req = await withKeyRetry(clientCode, (key) =>
    prisma.request.create({
      data: {
        key,
        title: `${type} — ${title}`,
        type,
        description,
        priority,
        requesterEmail: email,
        clientId: client.id,
        projectId: project?.id ?? null,
        status: "SIN_TRIAGE",
        dueDate: dueStr ? parseLocalDate(dueStr) : null,
      },
    }),
  );

  await storeUploadedFile(req.id, file);

  await prisma.activity.create({
    data: {
      requestId: req.id,
      type: "created",
      message: "Creó la solicitud desde el portal del cliente",
      actorName: email,
    },
  });
  // Llega sin responsable: avisa a los encargados de cuenta para que la asignen.
  const managers = await prisma.user.findMany({
    where: { isActive: true, managedClients: { some: { id: client.id } } },
    select: { email: true },
  });
  for (const m of managers) {
    await notifyNewTask({
      to: m.email,
      requestId: req.id,
      requestKey: req.key,
      title: `Nueva solicitud de ${client.name}: ${req.key}`,
      body: `${email} ingresó "${req.title}" desde el portal. Está sin asignar.`,
    });
  }
  await notifyClient({
    to: email,
    requestId: req.id,
    title: `Recibimos tu solicitud ${req.key}`,
    body: `Recibimos tu solicitud de ${type} para ${client.name}. Su folio es ${req.key} y su estado es "Sin triaje". Te avisaremos por correo cada cambio de estado.`,
  });
  refreshLists();
  revalidatePath("/portal", "layout");
  redirect(`/portal/solicitudes?ok=${req.key}`);
}

// ---------- Administración: clientes, usuarios, equipos (Rec. #27-#30) ----------
// Todo restringido a ADMIN por ahora — ver docs/integracion-codiatask/03-decisiones.md
// (ADR-011): Líder de área/Coordinador ganan esto recién en la fusión con Codia Task.

function revalidateAdmin() {
  revalidatePath("/admin/clientes");
  revalidatePath("/clientes");
  revalidatePath("/bolsa");
  revalidatePath("/solicitar");
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/equipos");
  revalidatePath("/equipo");
}

// Personas asignadas a un cliente (solo equipo interno; ids inválidos se descartan).
async function validMemberIds(formData: FormData) {
  const ids = formData.getAll("memberIds").map(String).filter(Boolean);
  if (ids.length === 0) return [];
  const found = await prisma.user.findMany({
    where: { id: { in: ids }, role: { not: "CLIENTE" } },
    select: { id: true },
  });
  return found.map((u) => u.id);
}

// Equipos que atienden al cliente (más de uno = "Continuidad" en el reporte).
async function validTeamIds(formData: FormData) {
  const ids = formData.getAll("teamIds").map(String).filter(Boolean);
  if (ids.length === 0) return [];
  return (await prisma.team.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((t) => t.id);
}

export async function createClient(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !canManageClients(user)) redirect("/mi-espacio");

  const name = String(formData.get("name") || "").trim();
  if (!name) redirect("/admin/clientes/nuevo?error=nombre");

  const slug = await uniqueSlug(name, async (s) => (await prisma.client.count({ where: { slug: s } })) > 0);
  const rawCode = String(formData.get("code") || "").trim().toUpperCase();
  if (rawCode && (await clientCodeTaken(rawCode))) redirect("/admin/clientes/nuevo?error=codigo_existente");
  const code = rawCode || (await uniqueClientCode(name, clientCodeTaken));
  const client = await prisma.client.create({
    data: {
      name,
      slug,
      code,
      contactEmail: String(formData.get("contactEmail") || "").trim() || null,
      contractedHours: Number(formData.get("contractedHours") || 0) || 0,
      cycleMonths: Math.max(1, Number(formData.get("cycleMonths") || 1) || 1),
      carryoverMonths: Math.max(0, Math.floor(Number(formData.get("carryoverMonths") ?? 0)) || 0),
      cycleStartDate: (() => {
        const s = String(formData.get("cycleStartDate") || "");
        return s ? parseLocalDate(s) : null;
      })(),
      color: String(formData.get("color") || "").trim() || null,
      accountManagerId: String(formData.get("accountManagerId") || "") || null,
      isActive: formData.get("isActive") === "on",
      members: { create: (await validMemberIds(formData)).map((userId) => ({ userId })) },
      servicio: String(formData.get("servicio") || "").trim() || null,
      nombreReporte: String(formData.get("nombreReporte") || "").trim() || null,
      teams: { connect: (await validTeamIds(formData)).map((id) => ({ id })) },
    },
  });
  await logAudit({
    type: "admin_client_created",
    actorId: user.id,
    actorEmail: user.email,
    detail: `clientId=${client.id}, name=${client.name}`,
  });
  revalidateAdmin();
  redirect("/admin/clientes");
}

export async function updateClient(id: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user || !canManageClients(user)) redirect("/mi-espacio");

  const name = String(formData.get("name") || "").trim();
  if (!name) redirect(`/admin/clientes/${id}?error=nombre`);

  // Vacío = no tocar el código (es el prefijo de sus folios; nulearlo
  // dejaría huérfano el contador de sus solicitudes ya creadas).
  const rawCode = String(formData.get("code") || "").trim().toUpperCase();
  if (rawCode && (await prisma.client.count({ where: { code: rawCode, id: { not: id } } })) > 0) {
    redirect(`/admin/clientes/${id}?error=codigo_existente`);
  }

  const memberIds = await validMemberIds(formData);
  await prisma.client.update({
    where: { id },
    data: {
      members: { deleteMany: {}, create: memberIds.map((userId) => ({ userId })) },
      servicio: String(formData.get("servicio") || "").trim() || null,
      nombreReporte: String(formData.get("nombreReporte") || "").trim() || null,
      teams: { set: (await validTeamIds(formData)).map((id) => ({ id })) },
      name,
      code: rawCode || undefined,
      contactEmail: String(formData.get("contactEmail") || "").trim() || null,
      contractedHours: Number(formData.get("contractedHours") || 0) || 0,
      cycleMonths: Math.max(1, Number(formData.get("cycleMonths") || 1) || 1),
      carryoverMonths: Math.max(0, Math.floor(Number(formData.get("carryoverMonths") ?? 0)) || 0),
      cycleStartDate: (() => {
        const s = String(formData.get("cycleStartDate") || "");
        return s ? parseLocalDate(s) : null;
      })(),
      color: String(formData.get("color") || "").trim() || null,
      accountManagerId: String(formData.get("accountManagerId") || "") || null,
    },
  });
  // Activo/archivado no se escribe directo: archivar tiene efectos (ver
  // setClientActive), que no hace nada si el valor no cambió.
  await setClientActive(id, formData.get("isActive") === "on");
  await logAudit({
    type: "admin_client_updated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `clientId=${id}`,
  });
  revalidateAdmin();
  redirect("/admin/clientes");
}

// Archivar un cliente (isActive=false) lo deja como histórico de solo
// lectura, en un solo lote con la MISMA marca de tiempo T:
//  - sus tareas pendientes pasan a Finalizada y TODAS las no archivadas
//    quedan archivadas (archivedAt=T); sus proyectos abiertos se cierran (T);
//  - sus usuarios de portal (CLIENTE) se desactivan — pierden la sesión.
// Nada de esto avisa por correo (sería uno por tarea).
// Reactivarlo deshace exactamente ese lote (archivedAt == T, el máximo de
// sus tareas: con el cliente archivado nada más puede archivarse ni
// restaurarse): las que finalizó el archivado (finalizedAt == T) vuelven
// en pausa, sin correos; las que ya estaban finalizadas siguen así. Lo
// archivado a mano antes, y los usuarios de portal, quedan como están.
export async function setClientActive(id: string, isActive: boolean) {
  const user = await getSessionUser();
  if (!user || !canManageClients(user)) return;
  const client = await prisma.client.findUnique({ where: { id }, select: { isActive: true } });
  if (!client || client.isActive === isActive) return;
  const counts = isActive ? await reactivateClientBatch(id) : await archiveClientBatch(id, user.name);
  await logAudit({
    type: isActive ? "admin_client_reactivated" : "admin_client_deactivated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `clientId=${id} ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(" ")}`,
  });
  revalidateAdmin();
  refreshLists();
}

async function archiveClientBatch(clientId: string, actorName: string) {
  const now = new Date();
  const finalCodes = (await getStatuses()).filter((s) => s.isFinal).map((s) => s.code);
  const status = finalCodes[0];
  const open = status
    ? await prisma.request.findMany({
        where: { clientId, archivedAt: null, status: { notIn: finalCodes } },
        select: { id: true },
      })
    : [];
  const ids = open.map((r) => r.id);
  const [, , , , archived, projects, users] = await prisma.$transaction([
    prisma.client.update({ where: { id: clientId }, data: { isActive: false } }),
    prisma.request.updateMany({ where: { id: { in: ids } }, data: { status, finalizedAt: now } }),
    prisma.statusChange.createMany({ data: ids.map((requestId) => ({ requestId, status, at: now, actorName })) }),
    prisma.activity.createMany({
      data: ids.map((requestId) => ({
        requestId,
        type: "status_change",
        message: "Finalizada y archivada al archivar el cliente",
        actorName,
      })),
    }),
    prisma.request.updateMany({ where: { clientId, archivedAt: null }, data: { archivedAt: now } }),
    prisma.project.updateMany({ where: { clientId, archivedAt: null }, data: { archivedAt: now } }),
    prisma.user.updateMany({ where: { clientId, role: "CLIENTE", isActive: true }, data: { isActive: false } }),
  ]);
  await autoResolveFollowUps(ids);
  revalidateFollowUps();
  return { finalizadas: ids.length, archivadas: archived.count, proyectos: projects.count, usuarios_portal: users.count };
}

async function reactivateClientBatch(clientId: string) {
  const [lastReq, lastProject] = await Promise.all([
    prisma.request.aggregate({ where: { clientId }, _max: { archivedAt: true } }),
    prisma.project.aggregate({ where: { clientId }, _max: { archivedAt: true } }),
  ]);
  const batch = lastReq._max.archivedAt ?? lastProject._max.archivedAt;
  // "En pausa" no escala SLA ni avisa a nadie; si Admin lo quitó, el primer
  // estado opcional abierto, y si tampoco hay, el primero abierto.
  const statuses = await getStatuses();
  const pause =
    statuses.find((s) => s.code === "EN_PAUSA" && !s.isFinal) ??
    statuses.find((s) => s.isOptional && !s.isFinal) ??
    statuses.find((s) => !s.isFinal);
  const ids =
    batch && pause
      ? (
          await prisma.request.findMany({
            where: { clientId, archivedAt: batch, finalizedAt: batch },
            select: { id: true },
          })
        ).map((r) => r.id)
      : [];
  const now = new Date();
  const [, , , , restored, projects] = await prisma.$transaction([
    prisma.client.update({ where: { id: clientId }, data: { isActive: true } }),
    prisma.request.updateMany({ where: { id: { in: ids } }, data: { status: pause?.code, finalizedAt: null } }),
    prisma.statusChange.createMany({
      data: ids.map((requestId) => ({ requestId, status: pause!.code, at: now, actorName: "Sistema" })),
    }),
    prisma.activity.createMany({
      data: ids.map((requestId) => ({
        requestId,
        type: "status_change",
        message: `Restaurada en "${pause!.label}" al reactivar el cliente`,
        actorName: "Sistema",
      })),
    }),
    prisma.request.updateMany({ where: { clientId, archivedAt: batch ?? new Date(0) }, data: { archivedAt: null } }),
    prisma.project.updateMany({ where: { clientId, archivedAt: batch ?? new Date(0) }, data: { archivedAt: null } }),
  ]);
  return { restauradas: restored.count, en_pausa: ids.length, proyectos: projects.count };
}

export async function createHoursAdjustment(clientId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user || !canManageClients(user)) redirect("/mi-espacio");

  const hours = Number(formData.get("hours") || 0);
  if (!hours) redirect(`/admin/clientes/${clientId}?error=ajuste_invalido`);

  await prisma.hoursAdjustment.create({
    data: {
      clientId,
      hours,
      note: String(formData.get("note") || "").trim() || null,
      actorId: user.id,
      actorName: user.name,
    },
  });
  await logAudit({
    type: "admin_hours_adjustment",
    actorId: user.id,
    actorEmail: user.email,
    detail: `clientId=${clientId}, hours=${hours}`,
  });
  revalidateAdmin();
  revalidatePath(`/admin/clientes/${clientId}`);
  redirect(`/admin/clientes/${clientId}`);
}

// Clientes que un usuario de equipo puede ver/usar como cliente en el
// portal (solo aplica a cuentas de equipo; ids inexistentes se descartan).
async function validPortalClientIds(formData: FormData, isClientAccount: boolean) {
  if (isClientAccount) return [];
  const ids = formData.getAll("portalClientIds").map(String).filter(Boolean);
  if (ids.length === 0) return [];
  const found = await prisma.client.findMany({ where: { id: { in: ids } }, select: { id: true } });
  return found.map((c) => c.id);
}

// Clientes para los que trabaja un usuario de equipo (asignación al cliente).
async function validMemberClientIds(formData: FormData, isClientAccount: boolean) {
  if (isClientAccount) return [];
  const ids = formData.getAll("memberClientIds").map(String).filter(Boolean);
  if (ids.length === 0) return [];
  const found = await prisma.client.findMany({ where: { id: { in: ids } }, select: { id: true } });
  return found.map((c) => c.id);
}

// Datos del reporte de dedicación (solo los ve/edita Admin: este formulario
// vive bajo /admin/(solo-admin)).
function reportFields(formData: FormData) {
  const text = (k: string) => String(formData.get(k) || "").trim() || null;
  const sen = Number(String(formData.get("seniority") || "").replace(",", "."));
  return {
    nombres: text("nombres"),
    apellidos: text("apellidos"),
    perfil: text("perfil"),
    seniority: String(formData.get("seniority") || "").trim() && Number.isFinite(sen) ? sen : null,
  };
}

export async function createUser(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");

  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  // Nuevo #3 — CLIENTE sigue siendo un valor especial de User.role
  // (portal), separado del sistema de roles/permisos de equipo. Un
  // usuario de equipo puede tener uno o varios roles (checkboxes).
  const isClientAccount = String(formData.get("accountType") || "STAFF") === "CLIENTE";
  const roleIds = isClientAccount ? [] : formData.getAll("roleIds").map(String).filter(Boolean);
  if (!name || !email || (!isClientAccount && roleIds.length === 0)) {
    redirect("/admin/usuarios/nuevo?error=datos");
  }
  if (!isValidEmail(email)) redirect("/admin/usuarios/nuevo?error=correo");

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) redirect("/admin/usuarios/nuevo?error=email_existente");

  const clientId = isClientAccount ? String(formData.get("clientId") || "") || null : null;
  if (isClientAccount && !clientId) redirect("/admin/usuarios/nuevo?error=cliente_requerido");

  const roles = isClientAccount
    ? []
    : await prisma.role.findMany({ where: { id: { in: roleIds }, archivedAt: null } });
  if (!isClientAccount && roles.length === 0) redirect("/admin/usuarios/nuevo?error=datos");

  const created = await prisma.user.create({
    data: {
      name,
      email,
      // Ya no decide permisos — solo respaldo legible (ver nota en schema).
      role: isClientAccount ? "CLIENTE" : roles[0].code,
      color: String(formData.get("color") || "").trim() || null,
      ...reportFields(formData),
      teamId: isClientAccount ? null : String(formData.get("teamId") || "") || null,
      clientId,
      isActive: true,
      mustChangePassword: true,
      roles: isClientAccount ? undefined : { create: roles.map((r) => ({ roleId: r.id })) },
      portalAccess: {
        create: (await validPortalClientIds(formData, isClientAccount)).map((clientId) => ({ clientId })),
      },
      clientMemberships: {
        create: (await validMemberClientIds(formData, isClientAccount)).map((clientId) => ({ clientId })),
      },
    },
  });
  await logAudit({
    type: "admin_user_created",
    actorId: user.id,
    actorEmail: user.email,
    detail: `userId=${created.id}, email=${created.email}, roles=${isClientAccount ? "CLIENTE" : roles.map((r) => r.code).join(",")}`,
  });

  const rawToken = await issuePasswordResetToken(created.id, INVITE_TOKEN_TTL_MS);
  await sendWelcomeEmail({
    to: created.email,
    name: created.name,
    resetUrl: `/restablecer-contrasena?token=${rawToken}`,
  });

  revalidateAdmin();
  redirect("/admin/usuarios");
}

export async function updateUser(id: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");

  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const isClientAccount = String(formData.get("accountType") || "STAFF") === "CLIENTE";
  const roleIds = isClientAccount ? [] : formData.getAll("roleIds").map(String).filter(Boolean);
  if (!name || !email || (!isClientAccount && roleIds.length === 0)) {
    redirect(`/admin/usuarios/${id}?error=datos`);
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && existing.id !== id) redirect(`/admin/usuarios/${id}?error=email_existente`);

  const clientId = isClientAccount ? String(formData.get("clientId") || "") || null : null;
  if (isClientAccount && !clientId) redirect(`/admin/usuarios/${id}?error=cliente_requerido`);

  const roles = isClientAccount
    ? []
    : await prisma.role.findMany({ where: { id: { in: roleIds }, archivedAt: null } });
  if (!isClientAccount && roles.length === 0) redirect(`/admin/usuarios/${id}?error=datos`);

  const portalClientIds = await validPortalClientIds(formData, isClientAccount);
  const memberClientIds = await validMemberClientIds(formData, isClientAccount);
  await prisma.$transaction([
    prisma.userRole.deleteMany({ where: { userId: id } }),
    prisma.userClientAccess.deleteMany({ where: { userId: id } }),
    prisma.user.update({
      where: { id },
      data: {
        name,
        email,
        role: isClientAccount ? "CLIENTE" : roles[0].code,
        color: String(formData.get("color") || "").trim() || null,
        ...reportFields(formData),
        teamId: isClientAccount ? null : String(formData.get("teamId") || "") || null,
        clientId,
        isActive: formData.get("isActive") === "on",
        roles: isClientAccount ? undefined : { create: roles.map((r) => ({ roleId: r.id })) },
        portalAccess: { create: portalClientIds.map((clientId) => ({ clientId })) },
        clientMemberships: { deleteMany: {}, create: memberClientIds.map((clientId) => ({ clientId })) },
      },
    }),
  ]);
  await logAudit({
    type: "admin_user_updated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `userId=${id}`,
  });
  revalidateAdmin();
  redirect("/admin/usuarios");
}

export async function setUserActive(id: string, isActive: boolean) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return;
  await prisma.user.update({ where: { id }, data: { isActive } });
  await logAudit({
    type: isActive ? "admin_user_reactivated" : "admin_user_deactivated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `userId=${id}`,
  });
  revalidateAdmin();
}

// Mismo criterio que deleteTeam: solo se puede borrar un usuario sin
// actividad real (nada asignado, sin horas cargadas, no es cuenta
// gerente de ningún cliente) — si tiene algo de eso, se desactiva en vez
// de borrar (Rmap #10: no hace falta una papelera separada). No se deja
// borrar la propia cuenta, para no quedar sin ningún Admin con acceso.
// Reenvía el link de alta a quien aún no define contraseña (el anterior queda
// invalidado por issuePasswordResetToken).
export async function resendInvite(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return { ok: false, error: "Sin permiso" };
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target || !target.isActive) return { ok: false, error: "Usuario inactivo o inexistente" };
  if (target.passwordHash) return { ok: false, error: "Ya definió su contraseña" };
  try {
    const rawToken = await issuePasswordResetToken(target.id, INVITE_TOKEN_TTL_MS);
    await sendWelcomeEmail({
      to: target.email,
      name: target.name,
      resetUrl: `/restablecer-contrasena?token=${rawToken}`,
    });
  } catch {
    return { ok: false, error: "No se pudo enviar el correo" };
  }
  await logAudit({
    type: "admin_invite_resent",
    actorId: user.id,
    actorEmail: user.email,
    detail: `userId=${target.id}, email=${target.email}`,
  });
  revalidateAdmin();
  return { ok: true };
}

// Borrado DEFINITIVO de un cliente (solo ADMIN, y solo si ya está
// archivado — el archivado es el paso reversible, éste no). Se lleva todo
// lo suyo: solicitudes (y en cascada comentarios, horas, adjuntos,
// actividad), proyectos, ajustes de bolsa y accesos. Sus usuarios de
// portal quedan desactivados y sin cliente (clientId → null), no se borran.
export async function deleteClient(id: string) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return;
  // Relación anidada a propósito: no pasa por el filtro de papelera de
  // lib/db.ts, así también se cuentan las solicitudes eliminadas.
  const client = await prisma.client.findUnique({
    where: { id },
    select: { name: true, isActive: true, requests: { select: { id: true } } },
  });
  if (!client || client.isActive) return;

  const requestIds = client.requests.map((r) => r.id);
  const files = await prisma.attachment.findMany({
    where: { requestId: { in: requestIds }, kind: { not: "url" } },
    select: { url: true },
  });
  const [, , , , requests] = await prisma.$transaction([
    prisma.user.updateMany({ where: { clientId: id, role: "CLIENTE" }, data: { isActive: false } }),
    prisma.notification.deleteMany({ where: { requestId: { in: requestIds } } }),
    prisma.slaAlertLog.deleteMany({ where: { requestId: { in: requestIds } } }),
    prisma.hoursAlertLog.deleteMany({ where: { clientId: id } }),
    // Un solo deleteMany: padres y subtareas caen en la misma sentencia.
    prisma.request.deleteMany({ where: { clientId: id } }),
    prisma.project.deleteMany({ where: { clientId: id } }),
    prisma.client.delete({ where: { id } }),
  ]);
  for (const f of files) {
    const filename = f.url.split("/").pop();
    if (filename) await deleteFromStorage(filename).catch(() => {});
  }
  await logAudit({
    type: "admin_client_deleted",
    actorId: user.id,
    actorEmail: user.email,
    detail: `clientId=${id} name=${client.name} solicitudes=${requests.count} archivos=${files.length}`,
  });
  revalidateAdmin();
  refreshLists();
  redirect("/admin/clientes");
}

export async function deleteUser(id: string) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return;
  if (id === user.id) return;

  const target = await prisma.user.findUnique({
    where: { id },
    include: {
      assigned: { select: { id: true } },
      timeEntries: { select: { id: true } },
      managedClients: { select: { id: true } },
    },
  });
  if (
    !target ||
    target.assigned.length > 0 ||
    target.timeEntries.length > 0 ||
    target.managedClients.length > 0
  ) {
    return;
  }

  // Metadata sin FK en cascada (Comment.authorId no se toca — un
  // comentario sí cuenta como actividad real, pero no lo filtramos arriba
  // porque un usuario recién creado nunca tiene uno; si algún día lo
  // tiene, prisma.user.delete fallará por la FK y no se romperá nada).
  await prisma.$transaction([
    prisma.nudgeShown.deleteMany({ where: { userId: id } }),
    prisma.aiMemoryNote.deleteMany({ where: { userId: id } }),
    prisma.commentRead.deleteMany({ where: { userId: id } }),
    prisma.requestCollaborator.deleteMany({ where: { userId: id } }),
    prisma.user.delete({ where: { id } }),
  ]);
  await logAudit({
    type: "admin_user_deleted",
    actorId: user.id,
    actorEmail: user.email,
    detail: `userId=${id}, email=${target.email}`,
  });
  revalidateAdmin();
}

export async function createTeam(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");

  const name = String(formData.get("name") || "").trim();
  if (!name) redirect("/admin/equipos/nuevo?error=nombre");

  const memberIds = formData.getAll("memberIds").map(String).filter(Boolean);
  const leadIds = [...new Set(formData.getAll("leadIds").map(String).filter(Boolean))];
  const team = await prisma.team.create({
    data: {
      name,
      color: String(formData.get("color") || "").trim() || null,
      leads: { create: leadIds.map((userId) => ({ userId })) },
    },
  });
  if (memberIds.length > 0) {
    await prisma.user.updateMany({
      where: { id: { in: memberIds } },
      data: { teamId: team.id },
    });
  }
  await logAudit({
    type: "admin_team_created",
    actorId: user.id,
    actorEmail: user.email,
    detail: `teamId=${team.id}, name=${team.name}`,
  });
  revalidateAdmin();
  redirect("/admin/equipos");
}

export async function updateTeam(id: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) redirect("/mi-espacio");

  const name = String(formData.get("name") || "").trim();
  if (!name) redirect(`/admin/equipos/${id}?error=nombre`);

  const memberIds = formData.getAll("memberIds").map(String).filter(Boolean);
  const leadIds = [...new Set(formData.getAll("leadIds").map(String).filter(Boolean))];
  await prisma.team.update({
    where: { id },
    data: {
      name,
      color: String(formData.get("color") || "").trim() || null,
      // A cargo del equipo (dailys): se reemplaza el conjunto completo.
      leads: { deleteMany: {}, create: leadIds.map((userId) => ({ userId })) },
    },
  });
  // User.teamId es 1-a-muchos (sin tabla intermedia): se reconcilia
  // desasignando a quien se sacó y asignando a los seleccionados.
  await prisma.user.updateMany({
    where: { teamId: id, id: { notIn: memberIds } },
    data: { teamId: null },
  });
  if (memberIds.length > 0) {
    await prisma.user.updateMany({
      where: { id: { in: memberIds } },
      data: { teamId: id },
    });
  }
  await logAudit({
    type: "admin_team_updated",
    actorId: user.id,
    actorEmail: user.email,
    detail: `teamId=${id}`,
  });
  revalidateAdmin();
  redirect("/admin/equipos");
}

export async function deleteTeam(id: string) {
  const user = await getSessionUser();
  if (!user || !user.roleCodes.includes("ADMIN")) return;
  const team = await prisma.team.findUnique({
    where: { id },
    include: { members: { select: { id: true } }, requests: { select: { id: true } } },
  });
  if (!team || team.members.length > 0 || team.requests.length > 0) return;
  await prisma.team.delete({ where: { id } });
  await logAudit({
    type: "admin_team_deleted",
    actorId: user.id,
    actorEmail: user.email,
    detail: `teamId=${id}, name=${team.name}`,
  });
  revalidateAdmin();
}

// ── Perfil personal: calendario de bloques de horario (etapa 1) ────────
// No son server actions ligadas a un <form> — se llaman desde el cliente
// (useTransition) porque el calendario necesita el resultado (choques de
// horario, id creado) para actualizar la vista sin recargar la página.

type ScheduleResult = { ok: boolean; overlaps?: { key: string; title: string; start: string; end: string }[] };

function parseDateTimeLocal(s: string): Date | null {
  // <input type="datetime-local"> entrega "YYYY-MM-DDTHH:mm" en hora de
  // Chile (así lo arma toLocalInput en el cliente) — zonedTimeToUtc, no
  // new Date(s), porque acá corre con la zona horaria del proceso, que en
  // Vercel es UTC y no Chile.
  return zonedTimeToUtc(s);
}

async function ownedBlock(userId: string, blockId: string) {
  const block = await prisma.scheduleBlock.findUnique({ where: { id: blockId } });
  return block && block.userId === userId ? block : null;
}

async function overlapWarnings(userId: string, start: Date, end: Date, excludeId?: string) {
  const blocks = await prisma.scheduleBlock.findMany({
    where: { userId, id: excludeId ? { not: excludeId } : undefined, request: { deletedAt: null } },
    include: { request: { select: { key: true, title: true } } },
  });
  return overlapsOf(blocks, start, end).map((b) => ({
    key: b.request.key,
    title: b.request.title,
    start: b.start.toISOString(),
    end: b.end.toISOString(),
  }));
}

// Tareas finalizadas en las que la persona participó (o cargó horas), para el
// buscador del calendario. Se piden al abrir el formulario y no con la página:
// son muchas más que las abiertas y casi nunca se necesitan.
export async function myFinishedTasks() {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return [];
  const finalCodes = (await getStatuses()).filter((s) => s.isFinal).map((s) => s.code);
  const rows = await prisma.request.findMany({
    where: {
      archivedAt: null,
      deletedAt: null,
      status: { in: finalCodes },
      OR: [
        { assigneeId: user.id },
        { collaborators: { some: { userId: user.id } } },
        { timeEntries: { some: { userId: user.id } } },
      ],
    },
    select: { id: true, key: true, title: true, client: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
    take: 1000, // ponytail: tope por persona; buscar en el servidor si alguien lo supera
  });
  return rows.map((r) => ({ id: r.id, key: r.key, title: r.title, clientName: r.client.name, done: true }));
}

// Crea el bloque, ligado a una tarea existente o a una nueva creada al
// vuelo con los mismos campos que una tarea común (tipo, cliente,
// prioridad, etc.). El choque de horario nunca bloquea: solo se informa.
// Si viene de una reunión de Google Calendar (googleEventId), además
// registra de una vez las horas indicadas; con `register`, las del bloque.
export async function createScheduleBlock(formData: FormData): Promise<ScheduleResult> {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return { ok: false };

  const start = parseDateTimeLocal(String(formData.get("start") || ""));
  const end = parseDateTimeLocal(String(formData.get("end") || ""));
  if (!start || !end || end <= start) return { ok: false };

  const googleEventId = String(formData.get("googleEventId") || "").slice(0, 1024) || null;
  const hours = parseFloat(String(formData.get("hours") || "0"));
  if (googleEventId) {
    if (!hours || hours <= 0) return { ok: false };
    const already = await prisma.scheduleBlock.findUnique({
      where: { userId_googleEventId: { userId: user.id, googleEventId } },
    });
    if (already) return { ok: false };
  }

  const mode = String(formData.get("mode") || "existing");
  let requestId = String(formData.get("requestId") || "");

  if (mode === "new") {
    const clientId = String(formData.get("clientId") || "");
    const title = String(formData.get("title") || "").trim();
    if (!clientId || !title) return { ok: false };
    if (!(await clientIsActive(clientId))) return { ok: false };
    const rawProject = String(formData.get("projectId") || "");
    const project = rawProject
      ? await prisma.project.findFirst({ where: { id: rawProject, clientId, archivedAt: null }, select: { id: true } })
      : null;
    const type = String(formData.get("type") || "Otro");
    const rawPriority = String(formData.get("priority") || "MEDIA");
    const priority = PRIORITY_MAP[rawPriority] ? rawPriority : "MEDIA";
    const clientCode = await clientFolioCode(clientId);
    const req = await withKeyRetry(clientCode, (key) =>
      prisma.request.create({
        data: {
          key,
          title,
          type,
          description: String(formData.get("description") || ""),
          priority,
          clientId,
          projectId: project?.id ?? null,
          assigneeId: user.id,
          status: "POR_HACER",
        },
      }),
    );
    await prisma.activity.create({
      data: { requestId: req.id, type: "created", message: "Creó la tarea desde su calendario", actorName: user.name },
    });
    requestId = req.id;
  } else {
    if (!requestId) return { ok: false };
    if (await requestLocked(requestId)) return { ok: false };
  }

  const note = String(formData.get("note") || "").trim();
  const block = await prisma.scheduleBlock.create({
    data: { userId: user.id, requestId, start, end, note: note || null, googleEventId },
  });
  if (googleEventId) await logBlockHours(user, block.id, requestId, hours, note, start, "una reunión de Google Calendar");
  else if (formData.get("register")) {
    const blockHours = minutesToHours((end.getTime() - start.getTime()) / 60000);
    await logBlockHours(user, block.id, requestId, blockHours, note, start, "su calendario");
  }
  const overlaps = await overlapWarnings(user.id, start, end, block.id);
  revalidatePath("/perfil");
  return { ok: true, overlaps };
}

// TimeEntry real a partir de un bloque, y lo enlaza — compartido entre
// "Registrar horas" de un bloque y cargar una reunión de Google.
async function logBlockHours(
  user: { id: string; name: string },
  blockId: string,
  requestId: string,
  hours: number,
  note: string,
  date: Date,
  source: string,
) {
  const entry = await prisma.timeEntry.create({
    data: { requestId, userId: user.id, hours, note: note || null, date, ...(await timeEntrySnapshot(user.id, requestId)) },
  });
  await prisma.scheduleBlock.update({ where: { id: blockId }, data: { timeEntryId: entry.id } });
  await prisma.activity.create({
    data: {
      requestId,
      type: "time_logged",
      message: `Cargó ${hours} h desde ${source}${note ? ` — ${note}` : ""}`,
      actorName: user.name,
    },
  });
  revalidatePath("/bolsa");
  revalidatePath("/dashboard");
}

// Desvincula Google Calendar: borra el token y lo revoca en Google. Los
// bloques ya cargados desde reuniones se mantienen.
export async function disconnectGoogleCalendar(): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;
  const link = await prisma.googleCalendarLink.findUnique({ where: { userId: user.id } });
  if (!link) return;
  await prisma.googleCalendarLink.delete({ where: { userId: user.id } });
  const token = decryptToken(link.refreshToken);
  if (token) await revokeToken(token);
  revalidatePath("/perfil");
}

// Mover o redimensionar un bloque (arrastrar en el calendario).
export async function updateScheduleBlock(blockId: string, start: string, end: string): Promise<ScheduleResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false };
  const block = await ownedBlock(user.id, blockId);
  if (!block) return { ok: false };
  const s = parseDateTimeLocal(start);
  const e = parseDateTimeLocal(end);
  if (!s || !e || e <= s) return { ok: false };
  // Con horas registradas, el bloque y sus horas se mueven juntos; una
  // archivada es histórico de solo lectura.
  if (block.timeEntryId && (await requestLocked(block.requestId))) return { ok: false };

  await prisma.scheduleBlock.update({ where: { id: blockId }, data: { start: s, end: e } });
  if (block.timeEntryId) {
    // Solo si cambió la duración: mover un bloque no pisa horas corregidas a mano.
    const resized = e.getTime() - s.getTime() !== block.end.getTime() - block.start.getTime();
    const hours = Math.round(((e.getTime() - s.getTime()) / 3_600_000) * 100) / 100;
    await prisma.timeEntry.update({
      where: { id: block.timeEntryId },
      data: { ...(resized ? { hours } : {}), ...(chileDateKey(s) !== chileDateKey(block.start) ? { date: s } : {}) },
    });
    if (resized) {
      await prisma.activity.create({
        data: {
          requestId: block.requestId,
          type: "time_edited",
          message: `Ajustó a ${hours} h una carga desde su calendario`,
          actorName: user.name,
        },
      });
    }
    revalidatePath("/bolsa");
    revalidatePath("/dashboard");
  }
  const overlaps = await overlapWarnings(user.id, s, e, blockId);
  revalidatePath("/perfil");
  return { ok: true, overlaps };
}

// Botón de /perfil (solo ADMIN): reescribe la planilla de dedicación ya,
// sin el resto del cron diario (que manda avisos).
export async function launchDedicacionSync(): Promise<void> {
  const user = await getSessionUser();
  if (!user?.roleCodes.includes("ADMIN")) return;
  const result = await syncDedicacion();
  redirect(`/perfil?planilla=${encodeURIComponent(String(result))}`);
}

// Jornada laboral propia (horas netas por día, lun..dom) — solo afecta la
// comparación "registradas / esperadas" del calendario.
export async function updateWorkHours(formData: FormData): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;
  const workHours = Array.from({ length: 7 }, (_, i) => {
    const h = Number(formData.get(`h${i}`));
    return Number.isFinite(h) ? Math.min(Math.max(h, 0), 24) : 0;
  });
  await prisma.user.update({ where: { id: user.id }, data: { workHours } });
  revalidatePath("/perfil");
}

export async function deleteScheduleBlock(blockId: string): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user) return { ok: false };
  const block = await ownedBlock(user.id, blockId);
  if (!block) return { ok: false };
  await prisma.scheduleBlock.delete({ where: { id: blockId } });
  revalidatePath("/perfil");
  return { ok: true };
}

// Confirma el bloque como horas reales: crea el TimeEntry (editable antes
// de guardar, precargado con la duración del bloque) y lo enlaza.
export async function confirmScheduleBlockHours(blockId: string, formData: FormData): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user) return { ok: false };
  const block = await ownedBlock(user.id, blockId);
  if (!block || block.timeEntryId) return { ok: false };
  if (await requestLocked(block.requestId)) return { ok: false };
  const hours = parseFloat(String(formData.get("hours") || "0"));
  if (!hours || hours <= 0) return { ok: false };
  const note = String(formData.get("note") || "").trim();
  const dateStr = String(formData.get("date") || "");

  await logBlockHours(
    user,
    blockId,
    block.requestId,
    hours,
    note,
    dateStr ? parseLocalDate(dateStr) : block.start,
    "su calendario",
  );
  revalidatePath("/perfil");
  return { ok: true };
}

// Foto de perfil propia. Llega ya recortada a 256x256 JPEG (AvatarUpload);
// igual se valida tamaño y tipo real por magic number.
export async function setAvatar(formData: FormData): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  const file = formData.get("avatar");
  if (!user || !(file instanceof File) || file.size === 0 || file.size > 300 * 1024) return { ok: false };
  const bytes = Buffer.from(await file.arrayBuffer());
  if (sniffFile(bytes)?.contentType !== "image/jpeg") return { ok: false };
  await prisma.$transaction([
    prisma.userAvatar.upsert({
      where: { userId: user.id },
      create: { userId: user.id, data: bytes },
      update: { data: bytes },
    }),
    prisma.user.update({ where: { id: user.id }, data: { avatarUpdatedAt: new Date() } }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeAvatar() {
  const user = await getSessionUser();
  if (!user) return;
  await prisma.$transaction([
    prisma.userAvatar.deleteMany({ where: { userId: user.id } }),
    prisma.user.update({ where: { id: user.id }, data: { avatarUpdatedAt: null } }),
  ]);
  revalidatePath("/", "layout");
}

// ── Seguimientos (dailys, etapa 1) ─────────────────────────────────────
// Completar/posponer: quien lo ve (anotó, responsable, participantes o
// followups.view_all). Editar/reasignar/eliminar: canManageFollowUp.

// Si la fecha es hoy o ya pasó, no se avisa: se está viendo en este
// momento. Posponer a futuro limpia alertedAt para que vuelva a avisar.
function followUpDate(key: string) {
  return { dueDate: parseLocalDate(key), alertedAt: key <= chileDateKey(new Date()) ? new Date() : null };
}

function revalidateFollowUps() {
  revalidatePath("/seguimientos");
  revalidatePath("/mi-espacio");
}

// Buscador de solicitudes (TaskPicker en modo `search`): solo las que la
// persona puede ver; cada palabra debe aparecer en folio, título o cliente.
export async function searchRequestsForPicker(q: string) {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return [];
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const rows = await prisma.request.findMany({
    where: {
      AND: [
        requestVisibilityWhere(user),
        ...words.map((w) => ({
          OR: [
            { key: { contains: w, mode: "insensitive" as const } },
            { title: { contains: w, mode: "insensitive" as const } },
            { client: { name: { contains: w, mode: "insensitive" as const } } },
          ],
        })),
      ],
    },
    select: { id: true, key: true, title: true, client: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
    take: 6,
  });
  return rows.map((r) => ({ id: r.id, key: r.key, title: r.title, clientName: r.client.name }));
}

// Campos compartidos por crear y editar, ya validados contra lo que la
// persona puede ver. null = formulario inválido.
async function readFollowUpForm(user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>, formData: FormData) {
  const text = String(formData.get("text") || "").trim().slice(0, 500);
  const date = String(formData.get("date") || "");
  if (!text || !isDateKey(date)) return null;

  let clientId = String(formData.get("clientId") || "") || null;
  // Varias tareas: la primera queda en requestId (de ella sale el cliente).
  const wanted = [...new Set(formData.getAll("requestIds").map(String).filter(Boolean))].slice(0, 20);
  const found = await prisma.request.findMany({
    where: { id: { in: wanted }, deletedAt: null },
    include: { client: true, collaborators: true },
  });
  // No se vincula una solicitud que no puede ver.
  const linked = wanted
    .map((id) => found.find((r) => r.id === id))
    .filter((r): r is (typeof found)[number] => !!r && canViewRequest(user, r));
  const requestId = linked[0]?.id ?? null;
  const extraRequestIds = linked.slice(1).map((r) => r.id);
  if (linked[0]) clientId = linked[0].clientId;
  if (!requestId && clientId && !(await prisma.client.count({ where: { AND: [{ id: clientId }, workClientsWhere(user)] } }))) {
    clientId = null;
  }

  const team = new Map(
    (
      await prisma.user.findMany({
        where: { isActive: true, role: { not: "CLIENTE" } },
        select: { id: true, email: true },
      })
    ).map((u) => [u.id, u]),
  );
  const pickTeam = (v: FormDataEntryValue | null) => (team.has(String(v)) ? String(v) : null);
  const assigneeId = pickTeam(formData.get("assigneeId")) ?? user.id;
  const waitingOnId = pickTeam(formData.get("waitingOnId"));
  const participantIds = [...new Set(formData.getAll("participantIds").map(String))].filter(
    (id) => team.has(id) && id !== assigneeId,
  );

  // Reunión: una existente, "new" (se crea con título/fecha) o ninguna.
  let meetingId = String(formData.get("meetingId") || "") || null;
  if (meetingId === "new") {
    const mDate = String(formData.get("meetingDate") || "");
    const title = String(formData.get("meetingTitle") || "").trim().slice(0, 120) || null;
    meetingId = (
      await prisma.meeting.create({
        data: { title, date: parseLocalDate(isDateKey(mDate) ? mDate : chileDateKey(new Date())), createdById: user.id },
      })
    ).id;
  } else if (meetingId && !(await prisma.meeting.count({ where: { id: meetingId } }))) {
    meetingId = null;
  }

  return { text, date, clientId, requestId, extraRequestIds, assigneeId, waitingOnId, participantIds, meetingId, team };
}

// Aviso inmediato (solo campana) a quien recién queda involucrado; el
// correo llega el día del seguimiento.
async function notifyFollowUpInvolved(opts: {
  actorId: string;
  actorName: string;
  team: Map<string, { email: string }>;
  assigneeId: string | null; // null = no cambió
  participantIds: string[];
  text: string;
  date: string;
}) {
  const send = async (userId: string, how: string) => {
    const to = userId !== opts.actorId ? opts.team.get(userId)?.email : undefined;
    if (!to) return;
    await notifyTeam({
      to,
      url: "/seguimientos",
      title: `${opts.actorName} te ${how} un seguimiento`,
      body: `${opts.text.slice(0, 200)} · ${shortDateKey(opts.date)}`,
    });
  };
  if (opts.assigneeId) await send(opts.assigneeId, "asignó");
  for (const id of opts.participantIds) await send(id, "sumó a");
}

export async function createFollowUp(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return;
  const f = await readFollowUpForm(user, formData);
  if (!f) return;
  await prisma.followUp.create({
    data: {
      text: f.text,
      ...followUpDate(f.date),
      ownerId: user.id,
      assigneeId: f.assigneeId,
      clientId: f.clientId,
      requestId: f.requestId,
      extraRequests: { connect: f.extraRequestIds.map((id) => ({ id })) },
      waitingOnId: f.waitingOnId,
      meetingId: f.meetingId,
      participants: { create: f.participantIds.map((userId) => ({ userId })) },
    },
  });
  await notifyFollowUpInvolved({ actorId: user.id, actorName: user.name, ...f });
  revalidateFollowUps();
}

// Editar / reasignar / participantes: quien lo anotó o followups.manage.
export async function updateFollowUp(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return;
  const id = String(formData.get("id") || "");
  const existing = await prisma.followUp.findUnique({ where: { id }, include: { participants: true } });
  if (!existing || !canManageFollowUp(user, existing)) return;
  const f = await readFollowUpForm(user, formData);
  if (!f) return;

  const dateChanged = chileDateKey(existing.dueDate) !== f.date;
  await prisma.$transaction([
    prisma.followUp.update({
      where: { id },
      data: {
        text: f.text,
        ...(dateChanged ? followUpDate(f.date) : {}),
        assigneeId: f.assigneeId,
        clientId: f.clientId,
        requestId: f.requestId,
        extraRequests: { set: f.extraRequestIds.map((id) => ({ id })) },
        waitingOnId: f.waitingOnId,
        meetingId: f.meetingId,
      },
    }),
    prisma.followUpParticipant.deleteMany({ where: { followUpId: id } }),
    prisma.followUpParticipant.createMany({ data: f.participantIds.map((userId) => ({ followUpId: id, userId })) }),
  ]);

  // Solo se avisa a quien recién entra (nuevo responsable o participante).
  const before = new Set([existing.assigneeId, ...existing.participants.map((p) => p.userId)]);
  await notifyFollowUpInvolved({
    actorId: user.id,
    actorName: user.name,
    team: f.team,
    assigneeId: before.has(f.assigneeId) ? null : f.assigneeId,
    participantIds: f.participantIds.filter((uid) => !before.has(uid)),
    text: f.text,
    date: f.date,
  });
  revalidateFollowUps();
}

// Renombrar una reunión: quien la creó o followups.manage.
export async function renameMeeting(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return;
  const id = String(formData.get("id") || "");
  const meeting = await prisma.meeting.findUnique({
    where: { id },
    select: { createdById: true, series: { select: { teamId: true } } },
  });
  if (!meeting) return;
  // Daily automática: su createdBy es quien encabeza la rotación, no un autor real.
  const allowed = meeting.series
    ? canManageDailyTeam(user, meeting.series.teamId)
    : canManageFollowUp(user, { ownerId: meeting.createdById });
  if (!allowed) return;
  const title = String(formData.get("title") || "").trim().slice(0, 120) || null;
  await prisma.meeting.update({ where: { id }, data: { title } });
  revalidateFollowUps();
}

function shortDateKey(key: string) {
  const [y, m, d] = key.split("-");
  return `${d}-${m}-${y}`;
}

async function ownFollowUpId(formData: FormData): Promise<string | null> {
  const user = await getSessionUser();
  const id = String(formData.get("id") || "");
  if (!user || !isTeamRole(user.role) || !id) return null;
  return (await prisma.followUp.count({ where: { AND: [{ id }, followUpVisibilityWhere(user)] } })) ? id : null;
}

// done=1 lo marca resuelto; done=0 lo reabre. Solo quien lo anotó: un
// participante que lo cerraba se lo "desaparecía" al creador (pasa al
// historial de resueltos, nunca se borra).
export async function setFollowUpDone(formData: FormData) {
  const user = await getSessionUser();
  const id = String(formData.get("id") || "");
  if (!user || !isTeamRole(user.role) || !id) return;
  const done = formData.get("done") === "1";
  await prisma.followUp.updateMany({
    where: { id, ownerId: user.id },
    data: done ? { doneAt: new Date(), doneById: user.id, doneAuto: false } : { doneAt: null, doneById: null, doneAuto: false },
  });
  revalidateFollowUps();
}

// days=N pospone N días desde HOY (no desde la fecha vieja: lo típico es
// "vuelvo a preguntar mañana"); o date=YYYY-MM-DD para una fecha puntual.
export async function postponeFollowUp(formData: FormData) {
  const id = await ownFollowUpId(formData);
  if (!id) return;
  const days = Number(formData.get("days"));
  const key =
    Number.isInteger(days) && days > 0 && days <= 365
      ? addDaysKey(chileDateKey(new Date()), days)
      : String(formData.get("date") || "");
  if (!isDateKey(key)) return;
  await prisma.followUp.update({ where: { id }, data: { ...followUpDate(key), doneAt: null, doneAuto: false } });
  revalidateFollowUps();
}

// Eliminar: quien lo anotó o followups.manage (no basta con verlo).
export async function deleteFollowUp(formData: FormData) {
  const user = await getSessionUser();
  if (!user || !isTeamRole(user.role)) return;
  const id = String(formData.get("id") || "");
  const f = await prisma.followUp.findUnique({ where: { id }, select: { ownerId: true } });
  if (!f || !canManageFollowUp(user, f)) return;
  await prisma.followUp.delete({ where: { id } });
  revalidateFollowUps();
}

// ── Dailys por equipo (etapa 2) ────────────────────────────────────────
// Configurar y cambiar fechas: dailys.manage — Admin en todos los equipos;
// Director/Líder en los suyos (propio + a cargo). Ver: lib/authz dailyAccess.

async function dailyManager(teamId: string | null | undefined) {
  const user = await getSessionUser();
  return user && teamId && isTeamRole(user.role) && canManageDailyTeam(user, teamId) ? user : null;
}

// Equipo de la daily planificada (para validar permisos sobre esa fecha).
async function meetingTeamId(id: string) {
  return (await prisma.meeting.findUnique({ where: { id }, select: { series: { select: { teamId: true } } } }))?.series
    ?.teamId;
}

function revalidateDailys() {
  revalidatePath("/seguimientos/dailys");
  revalidatePath("/seguimientos");
  revalidatePath("/mi-espacio");
}

// Días (1=lun…7=dom), hora y orden de rotación; replanifica lo futuro
// automático (lo cambiado a mano y lo que ya tiene acuerdos se respeta).
export async function saveDailySeries(formData: FormData) {
  const teamId = String(formData.get("teamId") || "");
  const user = await dailyManager(teamId);
  if (!user) return;
  if (!(await prisma.team.count({ where: { id: teamId } }))) return;
  const weekdays = [...new Set(formData.getAll("weekdays").map(Number))].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort();
  // Hora propia de cada día elegido (time_1 … time_7).
  const dayTimes: Record<string, string> = {};
  for (const d of weekdays) {
    const t = String(formData.get(`time_${d}`) || "");
    if (!isTime(t)) return;
    dayTimes[String(d)] = t;
  }
  const time = dayTimes[String(weekdays[0])] ?? "09:30"; // general, para lo que no tenga hora propia
  const requested = [...new Set(formData.getAll("memberIds").map(String))];
  const valid = new Set(
    (await prisma.user.findMany({ where: { id: { in: requested }, isActive: true, role: { not: "CLIENTE" } }, select: { id: true } })).map(
      (u) => u.id,
    ),
  );
  const memberIds = requested.filter((id) => valid.has(id));

  const series = await prisma.dailySeries.upsert({
    where: { teamId },
    create: { teamId, weekdays, time, dayTimes, memberIds },
    update: { weekdays, time, dayTimes, memberIds },
  });
  await replanSeries(series.id);
  revalidateDailys();
}

const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

// Otra hora solo para esa fecha (y se vuelve a avisar con la hora nueva).
export async function setDailyTime(formData: FormData) {
  const id = String(formData.get("id") || "");
  const time = String(formData.get("time") || "");
  const user = await dailyManager(await meetingTeamId(id));
  if (!user || !isTime(time)) return;
  await prisma.meeting.updateMany({
    where: { id, seriesId: { not: null } },
    data: { time, manualAt: new Date(), dayBeforeNotifiedAt: null, dayOfNotifiedAt: null },
  });
  revalidateDailys();
}

// Otra persona lidera esa fecha (y se le vuelve a avisar).
export async function setDailyFacilitator(formData: FormData) {
  const id = String(formData.get("id") || "");
  const user = await dailyManager(await meetingTeamId(id));
  if (!user) return;
  const facilitatorId = String(formData.get("facilitatorId") || "");
  if (!(await prisma.user.count({ where: { id: facilitatorId, isActive: true, role: { not: "CLIENTE" } } }))) return;
  await prisma.meeting.updateMany({
    where: { id, seriesId: { not: null } },
    data: { facilitatorId, manualAt: new Date(), dayBeforeNotifiedAt: null, dayOfNotifiedAt: null },
  });
  revalidateDailys();
}

// cancel=1 la cancela; cancel=0 la restaura (ej. un feriado en que sí hubo daily).
export async function setDailyCancelled(formData: FormData) {
  const id = String(formData.get("id") || "");
  const user = await dailyManager(await meetingTeamId(id));
  if (!user) return;
  const cancel = formData.get("cancel") === "1";
  await prisma.meeting.updateMany({
    where: { id, seriesId: { not: null } },
    data: cancel
      ? { cancelledAt: new Date(), cancelReason: `Cancelada por ${user.name}`, manualAt: new Date() }
      : { cancelledAt: null, cancelReason: null, manualAt: new Date(), dayBeforeNotifiedAt: null, dayOfNotifiedAt: null },
  });
  revalidateDailys();
}
