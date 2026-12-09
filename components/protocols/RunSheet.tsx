"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addCustomItem, setRunState, updateRunItem, type RunItemPatch } from "@/app/(app)/protocolos/actions";
import { deriveRunItem } from "@/app/actions";
import { isClosed, ITEM_STATUSES, itemStatus } from "@/lib/protocols";
import { REQUEST_TYPES } from "@/lib/constants";

export type SheetItem = {
  id: string;
  code: string;
  section: string;
  text: string;
  area: string;
  evidenceHint: string;
  level: string | null;
  moment: string | null;
  refCode: string | null;
  custom: boolean;
  status: string;
  responsibleId: string | null;
  responsibleName: string | null;
  notes: string;
  evidenceUrl: string;
  dueDate: string | null;
  overdue: boolean;
  exceptionApprovedBy: string | null;
  exceptionDueDate: string | null;
  updatedAt: string;
  canEdit: boolean;
  canNote: boolean;
  tasks: { key: string; title: string; assignee: string; done: boolean }[];
  openBugs: number;
  blockingBugs: number;
  events: { id: string; actor: string; message: string; at: string }[];
};

const cell = "w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs outline-none hover:border-[#e4e8ec] focus:border-[#0bdbcf] focus:bg-white disabled:hover:border-transparent";
const fmt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CL", { day: "numeric", month: "short" });

export function RunSheet({
  runId,
  items,
  users,
  canRun,
  closed,
}: {
  runId: string;
  items: SheetItem[];
  users: { id: string; name: string }[];
  canRun: boolean;
  closed: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<{ id: string; msg: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [f, setF] = useState({ status: "", person: "", section: "", overdue: false });

  const save = async (id: string, patch: RunItemPatch) => {
    setError(null);
    const res = await updateRunItem(id, patch);
    if (res.error) setError({ id, msg: res.error });
    router.refresh();
  };

  const sections = useMemo(() => [...new Set(items.map((i) => i.section))], [items]);
  const filtered = items.filter(
    (i) =>
      (!f.status || (f.status === "ABIERTOS" ? !isClosed(i.status) : i.status === f.status)) &&
      (!f.person || (f.person === "__nadie" ? !i.responsibleId : i.responsibleId === f.person)) &&
      (!f.section || i.section === f.section) &&
      (!f.overdue || i.overdue),
  );
  const showMeta = items.some((i) => i.level || i.moment);
  const filterCls = "rounded-lg border border-[#e4e8ec] bg-white px-2 py-1.5 text-xs outline-none focus:border-[#0bdbcf]";
  const cols = showMeta ? 9 : 8;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={filterCls}>
          <option value="">Todos los estados</option>
          <option value="ABIERTOS">Abiertos</option>
          {ITEM_STATUSES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <select value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} className={filterCls}>
          <option value="">Todas las personas</option>
          <option value="__nadie">Sin responsable</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        {sections.length > 1 && (
          <select value={f.section} onChange={(e) => setF({ ...f, section: e.target.value })} className={filterCls}>
            <option value="">Todas las secciones</option>
            {sections.map((s) => (
              <option key={s} value={s}>
                {s || "Sin sección"}
              </option>
            ))}
          </select>
        )}
        <label className="flex items-center gap-1 text-xs text-[#5d6b77]">
          <input type="checkbox" checked={f.overdue} onChange={(e) => setF({ ...f, overdue: e.target.checked })} />
          Solo vencidos
        </label>
        <span className="ml-auto text-xs text-[#5d6b77]">
          {filtered.length} de {items.length} ítems
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#e4e8ec] bg-white">
        <table className="w-full min-w-[1100px] text-left text-xs">
          <thead className="sticky top-0 border-b border-[#e4e8ec] bg-white text-[#5d6b77]">
            <tr>
              <th className="w-16 px-2 py-2 font-medium">ID</th>
              <th className="px-2 py-2 font-medium">Ítem</th>
              <th className="w-36 px-2 py-2 font-medium">Responsable</th>
              <th className="w-32 px-2 py-2 font-medium">Estado</th>
              {showMeta && <th className="w-20 px-2 py-2 font-medium">Nivel</th>}
              <th className="w-20 px-2 py-2 font-medium">Fecha</th>
              <th className="w-56 px-2 py-2 font-medium">Notas</th>
              <th className="w-40 px-2 py-2 font-medium">Evidencia</th>
              <th className="w-32 px-2 py-2 font-medium">Tareas</th>
            </tr>
          </thead>
          {sections.map((section) => {
            const rows = filtered.filter((i) => i.section === section);
            if (rows.length === 0) return null;
            const all = items.filter((i) => i.section === section);
            const done = all.filter((i) => isClosed(i.status)).length;
            return (
              <tbody key={section}>
                <tr className="bg-[#f9fafb]">
                  <td colSpan={cols} className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#5d6b77]">
                    {section || "Ítems"} <span className="font-normal normal-case">· {done} de {all.length} cerrados</span>
                  </td>
                </tr>
                {rows.map((i) => {
                  const st = itemStatus(i.status);
                  const k = `${i.id}-${i.updatedAt}`;
                  return (
                    <Fragment key={i.id}>
                      <tr className="border-t border-[#f1f3f5] align-top">
                        <td className="px-2 py-1.5 font-mono">{i.code}</td>
                        <td className="px-2 py-1.5">
                          <span className="text-[#1f2937]">{i.text}</span>
                          {i.refCode && (
                            <Link href={`/protocolos/${i.refCode}`} className="ml-1 font-mono text-[#08a89f] hover:underline">
                              {i.refCode}
                            </Link>
                          )}
                          {error?.id === i.id && <p className="mt-1 text-[#d21f3c]">{error.msg}</p>}
                        </td>
                        <td className="px-1 py-1">
                          {canRun ? (
                            <select
                              key={k}
                              defaultValue={i.responsibleId ?? ""}
                              onChange={(e) => save(i.id, { responsibleId: e.target.value || null })}
                              className={cell}
                            >
                              <option value="">{i.area ? `Sin persona (${i.area})` : "Sin persona"}</option>
                              {users.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="block px-1.5 py-1">{i.responsibleName ?? (i.area ? `Sin persona (${i.area})` : "—")}</span>
                          )}
                        </td>
                        <td className="px-1 py-1">
                          <select
                            key={k}
                            defaultValue={i.status}
                            disabled={!i.canEdit || closed}
                            onChange={(e) => save(i.id, { status: e.target.value })}
                            className={`${cell} font-medium`}
                            style={{ color: st.color, backgroundColor: st.bg }}
                          >
                            {ITEM_STATUSES.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                          {i.status === "EXCEPCION" && i.exceptionApprovedBy && (
                            <p className="mt-0.5 px-1.5 text-[10px] text-[#92400e]">
                              Aprobó {i.exceptionApprovedBy}
                              {i.exceptionDueDate && ` · hasta ${fmt(i.exceptionDueDate)}`}
                            </p>
                          )}
                        </td>
                        {showMeta && (
                          <td className="px-2 py-1.5 text-[#5d6b77]">{[i.level, i.moment].filter(Boolean).join(" · ")}</td>
                        )}
                        <td className={`px-2 py-1.5 ${i.overdue ? "font-semibold text-[#d21f3c]" : "text-[#5d6b77]"}`}>
                          {i.dueDate ? fmt(i.dueDate) : "—"}
                        </td>
                        <td className="px-1 py-1">
                          <textarea
                            key={k}
                            defaultValue={i.notes}
                            disabled={!i.canNote || closed}
                            rows={1}
                            placeholder={i.canNote && !closed ? "Agregar nota" : ""}
                            onBlur={(e) => e.target.value.trim() !== i.notes && save(i.id, { notes: e.target.value })}
                            className={`${cell} resize-y`}
                          />
                        </td>
                        <td className="px-1 py-1">
                          <div className="flex items-center gap-1">
                            <input
                              key={k}
                              defaultValue={i.evidenceUrl}
                              disabled={!i.canEdit || closed}
                              placeholder={i.canEdit && !closed ? "https://…" : ""}
                              title={i.evidenceHint}
                              onBlur={(e) => e.target.value.trim() !== i.evidenceUrl && save(i.id, { evidenceUrl: e.target.value })}
                              className={cell}
                            />
                            {i.evidenceUrl && (
                              <a href={i.evidenceUrl} target="_blank" rel="noreferrer" className="text-[#08a89f]" aria-label="Abrir evidencia">
                                ↗
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-1.5">
                          {i.tasks.length > 0 && (
                            <div className="text-[#5d6b77]">
                              {i.tasks.filter((t) => t.done).length}/{i.tasks.length}
                              {i.openBugs > 0 && (
                                <span className={i.blockingBugs ? "font-semibold text-[#d21f3c]" : ""}>
                                  {" "}
                                  · {i.openBugs} falla{i.openBugs === 1 ? "" : "s"}
                                  {i.blockingBugs > 0 && ` (${i.blockingBugs} bloq.)`}
                                </span>
                              )}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => setOpen(open === i.id ? null : i.id)}
                            className="text-[#08a89f] hover:underline"
                          >
                            {open === i.id ? "Cerrar" : i.canEdit && !closed ? "Derivar · detalle" : "Detalle"}
                          </button>
                        </td>
                      </tr>
                      {open === i.id && (
                        <tr className="bg-[#fafbfc]">
                          <td />
                          <td colSpan={cols - 1} className="px-2 pb-4 pt-2">
                            <ItemDetail item={i} users={users} closed={closed} onSave={(p) => save(i.id, p)} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>

      {canRun && (
        <details className="rounded-xl border border-[#e4e8ec] bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold">+ Ítem propio del proyecto</summary>
          <form
            action={async (fd) => {
              await addCustomItem(runId, fd);
              router.refresh();
            }}
            className="mt-3 flex flex-wrap items-end gap-2"
          >
            <label className="text-xs text-[#5d6b77]">
              Sección
              <input name="section" list="run-sections" placeholder="Ítems propios" className={`mt-1 block w-44 ${filterCls}`} />
              <datalist id="run-sections">
                {sections.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>
            <label className="min-w-64 flex-1 text-xs text-[#5d6b77]">
              Ítem
              <input name="text" required className={`mt-1 block w-full ${filterCls}`} />
            </label>
            <label className="text-xs text-[#5d6b77]">
              Responsable
              <select name="responsibleId" className={`mt-1 block ${filterCls}`}>
                <option value="">Sin persona</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="rounded-lg bg-[#0bdbcf] px-3 py-1.5 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]">Agregar</button>
          </form>
        </details>
      )}
    </div>
  );
}

function ItemDetail({
  item,
  users,
  closed,
  onSave,
}: {
  item: SheetItem;
  users: { id: string; name: string }[];
  closed: boolean;
  onSave: (p: RunItemPatch) => void;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const inputCls = "rounded border border-[#e4e8ec] bg-white px-2 py-1 text-xs outline-none focus:border-[#0bdbcf]";

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3">
        {item.evidenceHint && (
          <p className="text-[#5d6b77]">
            <span className="font-semibold">Evidencia esperada:</span> {item.evidenceHint}
          </p>
        )}
        {item.level === "I" && item.canEdit && !closed && (
          <label className="block text-[#5d6b77]">
            Fecha comprometida (para una excepción)
            <input
              type="date"
              defaultValue={item.exceptionDueDate ?? ""}
              onChange={(e) => onSave({ exceptionDueDate: e.target.value || null })}
              className={`ml-2 ${inputCls}`}
            />
          </label>
        )}
        {item.tasks.length > 0 && (
          <div>
            <p className="mb-1 font-semibold text-[#374151]">Tareas derivadas</p>
            <ul className="space-y-0.5">
              {item.tasks.map((t) => (
                <li key={t.key}>
                  <Link href={`/solicitudes/${t.key}`} className="text-[#08a89f] hover:underline">
                    {t.key}
                  </Link>{" "}
                  {t.title} · {t.assignee} {t.done && <span className="text-[#047857]">✓</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {item.canEdit && !closed && (
          <form
            action={async (fd) => {
              setPending(true);
              const res = await deriveRunItem(item.id, fd);
              setPending(false);
              setMsg(res.error ? { ok: false, text: res.error } : { ok: true, text: `Tarea ${res.key} creada.` });
              if (!res.error) router.refresh();
            }}
            className="space-y-2 rounded-lg border border-[#e4e8ec] bg-white p-3"
          >
            <p className="font-semibold text-[#374151]">Derivar trabajo</p>
            <p className="text-[#5d6b77]">
              Crea una tarea interna del proyecto para cualquier persona del equipo. No la ve el cliente. Las fallas se
              registran como subtareas de tipo «Bug / Corrección».
            </p>
            <input name="title" required placeholder="Ej.: Recorrido de navegación: menús, enlaces, buscador y 404" className={`w-full ${inputCls}`} />
            <div className="flex flex-wrap gap-2">
              <select name="assigneeId" required defaultValue="" className={inputCls}>
                <option value="" disabled>
                  Persona
                </option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <select name="type" defaultValue="QA" className={inputCls}>
                {REQUEST_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <input type="date" name="dueDate" defaultValue={item.dueDate ?? ""} className={inputCls} />
              <button disabled={pending} className="rounded bg-[#0bdbcf] px-3 py-1 font-semibold text-[#081826] disabled:opacity-50">
                Crear tarea
              </button>
            </div>
            {msg && <p className={msg.ok ? "text-[#047857]" : "text-[#d21f3c]"}>{msg.text}</p>}
          </form>
        )}
      </div>
      <div>
        <p className="mb-1 font-semibold text-[#374151]">Historial</p>
        {item.events.length === 0 ? (
          <p className="text-[#7f7f7f]">Sin cambios todavía.</p>
        ) : (
          <ul className="space-y-1">
            {item.events.map((e) => (
              <li key={e.id} className="text-[#5d6b77]">
                <span className="text-[#374151]">{e.actor}</span> · {e.message}{" "}
                <span className="text-[10px]">{new Date(e.at).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function RunStateButtons({
  runId,
  ready,
  closed,
  hasGate,
  blockers,
}: {
  runId: string;
  ready: boolean;
  closed: boolean;
  hasGate: boolean;
  blockers: number;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const act = async (a: "ready" | "unready" | "close" | "reopen") => {
    setError("");
    const res = await setRunState(runId, a);
    if (res.error) setError(res.error);
    router.refresh();
  };
  const btn = "rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf] disabled:opacity-50";
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap gap-2">
        {hasGate && !closed && (
          <button
            type="button"
            onClick={() => act(ready ? "unready" : "ready")}
            disabled={!ready && blockers > 0}
            title={!ready && blockers > 0 ? `${blockers} ítems bloquean el lanzamiento` : undefined}
            className={btn}
          >
            {ready ? "Quitar «Lista para lanzar»" : "Marcar lista para lanzar"}
          </button>
        )}
        <button type="button" onClick={() => act(closed ? "reopen" : "close")} className={btn}>
          {closed ? "Reabrir corrida" : "Cerrar corrida"}
        </button>
      </div>
      {error && <p className="text-xs text-[#d21f3c]">{error}</p>}
    </div>
  );
}
