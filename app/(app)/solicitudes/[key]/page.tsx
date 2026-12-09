import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/Nav";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { canViewRequest } from "@/lib/authz";
import { canOnClient, clientScopeWhere } from "@/lib/permissions";
import { TimeEntryActions } from "@/components/TimeEntryActions";
import { LogHoursForm } from "@/components/LogHoursForm";
import {
  StatusSelect,
  AssigneeSelect,
  PrioritySelect,
  ClientSelect,
  EmailRequesterToggle,
} from "@/components/controls";
import { avatarSrc, Avatar, ClientTag } from "@/components/ui";
import {
  addUrlAttachment,
  createSubtask,
  saveCustomFieldValues,
  markCommentsRead,
} from "@/app/actions";
import { hoursLabel, longDate, shortDate, relative } from "@/lib/format";
import { RequestEditPanel } from "@/components/RequestEditPanel";
import { ArchiveButton, DeleteRequestButton } from "@/components/ArchiveButton";
import { CommentActions, ResolveButton } from "@/components/CommentActions";
import { CommentForm, CommentBody, CommentQuote } from "@/components/CommentForm";
import { AttachmentDeleteButton } from "@/components/AttachmentDeleteButton";
import { CollaboratorsPanel } from "@/components/CollaboratorsPanel";
import { SubmitButton } from "@/components/SubmitButton";
import { FileInput } from "@/components/FileInput";
import { MAX_FILE_SIZE_MB } from "@/lib/constants";
import { getStatusMap, getStatuses, softBg } from "@/lib/statuses";

export const dynamic = "force-dynamic";

const inputCls =
  "w-full rounded-lg border border-[#e6e8eb] px-3 py-2 text-sm outline-none focus:border-[#0bdbcf]";

export default async function RequestDetail({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ responder?: string; comentarios?: string }>;
}) {
  const { key } = await params;
  const { responder, comentarios } = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const req = await prisma.request.findUnique({
    where: { key },
    include: {
      client: true,
      assignee: true,
      team: true,
      project: true,
      stage: true,
      parent: { select: { key: true, title: true } },
      subtasks: {
        where: { deletedAt: null },
        orderBy: { createdAt: "asc" },
        include: { assignee: true, timeEntries: { select: { hours: true } } },
      },
      collaborators: { include: { user: true } },
      customFieldValues: { include: { field: true } },
      attachments: { orderBy: { createdAt: "desc" } },
      comments: { orderBy: { createdAt: "asc" }, include: { author: true } },
      timeEntries: { orderBy: { date: "desc" }, include: { user: true, scheduleBlock: true } },
      activities: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!req) notFound();
  if (!canViewRequest(user, req)) notFound();
  const canManageHours = canOnClient(user.capabilities, "hours.manage", user.id, req.client, user.ownClientIds);
  // Las subtareas siguen al padre: solo la solicitud principal cambia de cliente.
  const canChangeClient =
    !req.parentId &&
    canOnClient(user.capabilities, "requests.change_client", user.id, req.client, user.ownClientIds);

  const canUnarchive = canOnClient(user.capabilities, "requests.unarchive", user.id, req.client, user.ownClientIds);

  const [users, projects, stages, customFields, statuses, statusMap, clients] = await Promise.all([
    // select explícito: esto viaja a componentes de cliente, y la fila
    // completa incluía passwordHash.
    prisma.user.findMany({
      where: { role: { not: "CLIENTE" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, color: true, isActive: true },
    }),
    prisma.project.findMany({
      where: { clientId: req.clientId, archivedAt: null },
      orderBy: { name: "asc" },
    }),
    prisma.projectStage.findMany({
      where: { project: { clientId: req.clientId, archivedAt: null } },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, projectId: true },
    }),
    prisma.customFieldDefinition.findMany({
      where: { archivedAt: null },
      orderBy: { sortOrder: "asc" },
    }),
    getStatuses(),
    getStatusMap(),
    canChangeClient
      ? prisma.client.findMany({
          where: {
            OR: [
              { id: req.clientId },
              { isActive: true, ...clientScopeWhere(user.capabilities, "requests.change_client", user.id) },
            ],
          },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : [],
  ]);
  const mentionNames = users.map((u) => u.name);
  const commentById = new Map(req.comments.map((c) => [c.id, c]));
  const commentAuthor = (c: (typeof req.comments)[number]) => c.authorName || c.author?.name || "?";
  const replyingTo = responder ? commentById.get(responder) : undefined;
  const openComments = req.comments.filter((c) => !c.resolvedAt);
  const shownComments =
    comentarios === "resueltos" ? req.comments.filter((c) => c.resolvedAt) : openComments;
  // Total mostrado = propias + subtareas (solo visual: cada hora sigue
  // guardada en su tarea, y bolsa/reportes la cuentan una sola vez).
  const ownHours = req.timeEntries.reduce((a, t) => a + t.hours, 0);
  const subtaskHours = req.subtasks.reduce((a, s) => a + s.timeEntries.reduce((b, t) => b + t.hours, 0), 0);
  const totalHours = ownHours + subtaskHours;
  const customFieldValueMap = new Map(
    req.customFieldValues.map((v) => [v.fieldId, v.value]),
  );

  if (user.role !== "CLIENTE") {
    await markCommentsRead(req.id);
  }

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e6e8eb] bg-white px-6 py-3">
        <BackLink />
        <div className="mt-1 flex items-center gap-2">
          <ClientTag name={req.client.name} />
          <span className="text-xs text-[#6b7280]">{req.key}</span>
          {req.internal && (
            <span
              title="No aparece en el portal del cliente ni le envía correos"
              className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-medium text-[#5d6b77]"
            >
              Interna
            </span>
          )}
          {req.project && (
            <span className="rounded bg-[#e0fbf9] px-1.5 py-0.5 text-[10px] font-medium text-[#08a89f]">
              {req.project.name}
            </span>
          )}
          {req.parent && (
            <Link
              href={`/solicitudes/${req.parent.key}`}
              className="text-[10px] text-[#08a89f] hover:underline"
            >
              Subtarea de {req.parent.key} · {req.parent.title}
            </Link>
          )}
          {req.archivedAt && (
            <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-medium text-[#6b7280]">
              Archivada · {shortDate(req.archivedAt)}
            </span>
          )}
        </div>
        <div className="mt-1 flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">{req.title}</h1>
          {/* Archivada = histórico: restaurar pide requests.unarchive, y con el cliente
              archivado ni eso (se reactiva el cliente). */}
          <div className="flex items-center gap-4">
            {(!req.archivedAt || (canUnarchive && req.client.isActive)) && (
              <ArchiveButton requestId={req.id} archived={!!req.archivedAt} />
            )}
            {!req.archivedAt && <DeleteRequestButton requestId={req.id} />}
          </div>
        </div>
      </header>

      {req.archivedAt && (
        <div className="border-b border-[#e6e8eb] bg-[#f3f4f6] px-6 py-2 text-xs text-[#5d6b77]">
          {req.client.isActive
            ? "Solicitud archivada: histórico de solo lectura."
            : `Solicitud archivada junto con el cliente ${req.client.name}: histórico de solo lectura.`}
        </div>
      )}
      {/* fieldset disabled apaga de una vez todo input/select/botón de la
          ficha; el servidor igual rechaza cambios (requestLocked). */}
      <fieldset disabled={!!req.archivedAt} className="contents">
      <div className="border-b border-[#e6e8eb] bg-white px-6 py-2">
        <RequestEditPanel
          requestId={req.id}
          title={req.title}
          description={req.description}
          type={req.type}
          dueDate={req.dueDate}
          projectId={req.projectId}
          projects={projects}
          stageId={req.stageId}
          stages={stages}
          requesterEmail={req.requesterEmail}
          notifyEmails={req.notifyEmails}
        />
      </div>

      <div className="relative flex flex-1 gap-6 overflow-y-auto p-6">
        <div className="min-w-0 flex-1 space-y-6">
          <section>
            <h2 className="mb-2 text-sm font-semibold text-[#6b7280]">
              Descripción
            </h2>
            <div className="whitespace-pre-wrap rounded-xl border border-[#e6e8eb] bg-white p-4 text-sm">
              {req.description || "—"}
            </div>
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold text-[#6b7280]">
              Adjuntos
            </h2>
            <div className="space-y-2">
              {req.attachments.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center gap-2 rounded-lg border border-[#e6e8eb] bg-white px-3 py-2 text-sm hover:bg-[#f9fafb]"
                >
                  <a
                    href={a.url}
                    target="_blank"
                    className="flex min-w-0 flex-1 items-center gap-2"
                  >
                    <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-medium text-[#6b7280]">
                      {a.kind === "pdf"
                        ? "PDF"
                        : a.kind === "png"
                          ? "IMG"
                          : a.kind === "url"
                            ? "URL"
                            : "FILE"}
                    </span>
                    <span className="truncate">{a.name}</span>
                  </a>
                  <AttachmentDeleteButton attachmentId={a.id} />
                </div>
              ))}
              {req.attachments.length === 0 && (
                <div className="text-sm text-[#6b7280]">Sin adjuntos.</div>
              )}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <form action={addUrlAttachment} className="flex gap-2">
                <input type="hidden" name="requestId" value={req.id} />
                <input name="name" placeholder="Nombre" className={inputCls} />
                <input
                  name="url"
                  placeholder="https://…"
                  className={inputCls}
                  required
                />
                <button className="shrink-0 rounded-lg border border-[#e6e8eb] px-3 text-sm hover:bg-[#f3f4f6]">
                  + URL
                </button>
              </form>
              <form
                action="/api/upload"
                method="post"
                encType="multipart/form-data"
                className="flex items-center gap-2 rounded-lg border border-dashed border-[#cfd5db] bg-[#f9fafb] p-2"
              >
                <input type="hidden" name="requestId" value={req.id} />
                <label className="relative min-w-0 flex-1">
                  <span className="sr-only">Archivo a adjuntar</span>
                  <FileInput
                    required
                    className="block w-full cursor-pointer text-xs text-[#6b7280] file:mr-2 file:cursor-pointer file:rounded-md file:border-0 file:bg-[#e0fbf9] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#08a89f] hover:file:bg-[#c9f5f1]"
                  />
                  <span className="mt-1 block text-[10px] text-[#9ca3af]">PDF, PNG, JPG o GIF · hasta {MAX_FILE_SIZE_MB} MB</span>
                </label>
                <button className="shrink-0 rounded-lg bg-[#0bdbcf] px-3 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]">
                  Subir
                </button>
              </form>
            </div>
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold text-[#6b7280]">
              Subtareas
            </h2>
            <div className="space-y-2">
              {req.subtasks.map((s) => (
                <Link
                  key={s.id}
                  href={`/solicitudes/${s.key}`}
                  className="flex items-center justify-between rounded-lg border border-[#e6e8eb] bg-white px-3 py-2 text-sm hover:bg-[#f9fafb]"
                >
                  <span className="min-w-0 truncate">
                    <span className="text-xs text-[#6b7280]">{s.key}</span>{" "}
                    {s.title}
                  </span>
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                    style={{
                      background: statusMap[s.status]
                        ? softBg(statusMap[s.status].color)
                        : undefined,
                      color: statusMap[s.status]?.color,
                    }}
                  >
                    {statusMap[s.status]?.label ?? s.status}
                  </span>
                </Link>
              ))}
              {req.subtasks.length === 0 && (
                <div className="text-sm text-[#6b7280]">Sin subtareas.</div>
              )}
            </div>
            <form
              action={createSubtask.bind(null, req.id)}
              className="mt-3 flex gap-2"
            >
              <input
                name="title"
                placeholder="Título de la subtarea…"
                className={inputCls}
                required
              />
              <button className="shrink-0 rounded-lg border border-[#e6e8eb] px-3 text-sm hover:bg-[#f3f4f6]">
                + Subtarea
              </button>
            </form>
          </section>

          {customFields.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-[#6b7280]">
                Campos personalizados
              </h2>
              <form
                action={saveCustomFieldValues.bind(null, req.id)}
                className="space-y-3 rounded-xl border border-[#e6e8eb] bg-white p-4"
              >
                {customFields.map((f) => {
                  const value = customFieldValueMap.get(f.id) ?? "";
                  return (
                    <div key={f.id}>
                      <label className="mb-1 block text-xs font-semibold text-[#6b7280]">
                        {f.label}
                      </label>
                      {f.type === "textarea" ? (
                        <textarea
                          name={`field_${f.id}`}
                          defaultValue={value}
                          rows={3}
                          className={`${inputCls} resize-y`}
                        />
                      ) : f.type === "select" ? (
                        <select
                          name={`field_${f.id}`}
                          defaultValue={value}
                          className={inputCls}
                        >
                          <option value="">—</option>
                          {f.options.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      ) : f.type === "checkbox" ? (
                        <input
                          type="checkbox"
                          name={`field_${f.id}`}
                          defaultChecked={value === "true"}
                          className="h-4 w-4 accent-[#0bdbcf]"
                        />
                      ) : (
                        <input
                          type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                          name={`field_${f.id}`}
                          defaultValue={value}
                          className={inputCls}
                        />
                      )}
                    </div>
                  );
                })}
                <SubmitButton className="rounded-lg border border-[#e6e8eb] px-3 py-1.5 text-xs hover:bg-[#f3f4f6]">
                  Guardar campos
                </SubmitButton>
              </form>
            </section>
          )}

          <section>
            <div className="mb-2 flex items-center gap-3 text-sm">
              <h2 className="font-semibold text-[#6b7280]">Comentarios</h2>
              {[
                { tab: undefined, label: "Abiertos", n: openComments.length },
                { tab: "resueltos", label: "Resueltos", n: req.comments.length - openComments.length },
              ].map((t) => (
                <Link
                  key={t.label}
                  href={`/solicitudes/${req.key}${t.tab ? `?comentarios=${t.tab}` : ""}`}
                  scroll={false}
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                    (comentarios === "resueltos") === Boolean(t.tab)
                      ? "bg-[#081826] text-white"
                      : "text-[#6b7280] hover:bg-[#f3f4f6]"
                  }`}
                >
                  {t.label} ({t.n})
                </Link>
              ))}
            </div>
            <div className="space-y-3">
              {shownComments.map((c) => {
                const quoted = c.replyToId ? commentById.get(c.replyToId) : undefined;
                return (
                <div key={c.id} id={`c-${c.id}`} className="flex scroll-mt-4 gap-2">
                  <Avatar
                    name={c.authorName || c.author?.name || "?"}
                    photo={avatarSrc(c.author)}
                    color={c.isClient ? "#0ea5e9" : c.author?.color}
                    size={28}
                  />
                  <div
                    className={`min-w-0 flex-1 rounded-lg border p-3 ${
                      c.resolvedAt
                        ? "border-[#86efac] bg-[#f0fdf4]"
                        : c.isInternal
                          ? "border-[#f5c78a] bg-[#fffaf2]"
                          : "border-[#e6e8eb] bg-white"
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-xs text-[#6b7280]">
                      <span className="font-medium text-[#374151]">
                        {c.authorName || c.author?.name}
                      </span>
                      {c.isInternal && (
                        <span className="rounded bg-[#fdebd0] px-1.5 py-0.5 text-[10px] text-[#9a5a25]">
                          Interno
                        </span>
                      )}
                      {c.isClient && (
                        <span className="rounded bg-[#e0f2fe] px-1.5 py-0.5 text-[10px] text-[#0369a1]">
                          Cliente
                        </span>
                      )}
                      <span>· {relative(c.createdAt)}</span>
                      {c.resolvedAt && (
                        <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 text-[10px] text-[#15803d]">
                          ✓ Resuelto{c.resolvedByName ? ` por ${c.resolvedByName}` : ""}
                        </span>
                      )}
                    </div>
                    {quoted && (
                      <div className="mb-1.5">
                        <CommentQuote
                          author={commentAuthor(quoted)}
                          body={quoted.body}
                          href={`/solicitudes/${req.key}${quoted.resolvedAt ? "?comentarios=resueltos" : ""}#c-${quoted.id}`}
                        />
                      </div>
                    )}
                    <div className="whitespace-pre-wrap text-sm">
                      <CommentBody body={c.body} names={mentionNames} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-[#6b7280]">
                      <Link
                        href={`/solicitudes/${req.key}?responder=${c.id}#comentar`}
                        className="hover:text-[#374151] hover:underline"
                      >
                        ↩ Responder
                      </Link>
                      <ResolveButton commentId={c.id} resolved={Boolean(c.resolvedAt)} />
                      {c.authorId === user.id && (
                        <CommentActions commentId={c.id} body={c.body} />
                      )}
                    </div>
                  </div>
                </div>
                );
              })}
              {shownComments.length === 0 && (
                <div className="text-sm text-[#6b7280]">
                  {comentarios === "resueltos" ? "No hay comentarios resueltos." : "No hay comentarios abiertos."}
                </div>
              )}
            </div>
            <CommentForm
              replyTo={
                replyingTo
                  ? { id: replyingTo.id, author: commentAuthor(replyingTo), body: replyingTo.body }
                  : undefined
              }
              requestId={req.id}
              users={users.filter((u) => u.isActive && u.id !== user.id).map((u) => ({ id: u.id, name: u.name }))}
            />
          </section>
        </div>

        <aside className="w-80 shrink-0 space-y-4">
          <div className="rounded-xl border border-[#e6e8eb] bg-white p-4">
            <div className="space-y-3 text-sm">
              <Row label="Estado">
                <StatusSelect requestId={req.id} value={req.status} statuses={statuses} />
              </Row>
              <Row label="Responsable">
                <AssigneeSelect
                  requestId={req.id}
                  value={req.assigneeId}
                  // Inactivos fuera, salvo el responsable actual (si no, el
                  // select mostraría otra persona).
                  users={users.filter((u) => u.isActive || u.id === req.assigneeId)}
                />
              </Row>
              <Row label="Prioridad">
                <PrioritySelect requestId={req.id} value={req.priority} />
              </Row>
              <Row label="Tipo">
                <span>{req.type}</span>
              </Row>
              <Row label="Cliente">
                {canChangeClient ? (
                  <ClientSelect requestId={req.id} value={req.clientId} clients={clients} />
                ) : (
                  <span>{req.client.name}</span>
                )}
              </Row>
              <Row label="Proyecto">
                <span>
                  {req.project?.name ?? "—"}
                  {req.stage ? ` · ${req.stage.name}` : ""}
                </span>
              </Row>
              <Row label="Solicitante">
                <span className="truncate">{req.requesterEmail || "—"}</span>
              </Row>
              {req.notifyEmails.length > 0 && (
                <Row label="Otros avisos de estado">
                  <span className="break-all">{req.notifyEmails.join(", ")}</span>
                </Row>
              )}
              {!req.internal && (req.requesterEmail || req.notifyEmails.length > 0) && (
                <Row label="Avisos por correo">
                  <EmailRequesterToggle requestId={req.id} value={req.emailRequester} />
                </Row>
              )}
              <Row label="Prioridad cliente">
                <span>{req.clientPriority ? `${req.clientPriority}/5` : "—"}</span>
              </Row>
              <Row label="Fecha límite">
                <span>{longDate(req.dueDate)}</span>
              </Row>
              <Row label="Creada">
                <span>{longDate(req.createdAt)}</span>
              </Row>
            </div>
          </div>

          <div className="rounded-xl border border-[#e6e8eb] bg-white p-4">
            <h3 className="mb-2 text-sm font-semibold">Colaboradores</h3>
            <p className="mb-2 text-[11px] text-[#6b7280]">
              Además del responsable principal, también pueden actuar sobre
              esta tarea.
            </p>
            <CollaboratorsPanel
              requestId={req.id}
              collaborators={req.collaborators.map((c) => ({
                id: c.user.id,
                name: c.user.name,
                color: c.user.color,
                photo: avatarSrc(c.user),
              }))}
              users={users.filter((u) => u.isActive)}
            />
          </div>

          <div className="rounded-xl border border-[#e6e8eb] bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Horas</h3>
              <span className="text-right text-sm font-semibold text-[#08a89f]">
                {hoursLabel(totalHours)}
                {subtaskHours > 0 && (
                  <span className="block text-[11px] font-normal text-[#6b7280]">
                    {hoursLabel(ownHours)} propias + {hoursLabel(subtaskHours)} de subtareas
                  </span>
                )}
              </span>
            </div>
            <div className="divide-y divide-[#f0f1f3]">
              {req.timeEntries.map((t) => (
                <div key={t.id} className="py-2.5 text-xs first:pt-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium text-[#374151]">
                      <Avatar name={t.user.name} photo={avatarSrc(t.user)} color={t.user.color} size={18} />
                      <span className="truncate">{t.user.name}</span>
                    </span>
                    <span className="shrink-0 font-semibold">{hoursLabel(t.hours)}</span>
                  </div>
                  <div className="mt-1 text-[#6b7280]">
                    {shortDate(t.date)}
                    {t.scheduleBlock &&
                      ` · ${clockTime(t.scheduleBlock.start)}–${clockTime(t.scheduleBlock.end)}`}
                  </div>
                  {t.note && (
                    <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-[#374151]">
                      {t.note}
                    </p>
                  )}
                  {canManageHours && (
                    <div className="mt-1 flex justify-end">
                      <TimeEntryActions entryId={t.id} hours={t.hours} date={t.date} note={t.note} />
                    </div>
                  )}
                </div>
              ))}
              {req.timeEntries.length === 0 && (
                <div className="text-xs text-[#6b7280]">
                  Sin horas cargadas.
                </div>
              )}
            </div>
            <LogHoursForm requestId={req.id} />
          </div>

          <div className="rounded-xl border border-[#e6e8eb] bg-white p-4">
            <h3 className="mb-2 text-sm font-semibold">Actividad</h3>
            <div className="space-y-2">
              {req.activities.slice(0, 12).map((a) => (
                <div key={a.id} className="text-xs text-[#6b7280]">
                  <span className="font-medium text-[#374151]">
                    {a.actorName}
                  </span>{" "}
                  {a.message}
                  <span className="text-[#6b7280]">
                    {" "}
                    · {relative(a.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
      </fieldset>
    </div>
  );
}

// Hora de Chile explícita: en Vercel el proceso corre en UTC.
const clockFmt = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  hour: "2-digit",
  minute: "2-digit",
});
const clockTime = (d: Date) => clockFmt.format(d);

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[#6b7280]">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}
