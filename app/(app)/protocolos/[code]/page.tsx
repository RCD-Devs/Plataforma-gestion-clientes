import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { isClosed, PROTOCOL_STATUSES } from "@/lib/protocols";
import { shortDate } from "@/lib/format";
import { SimpleMarkdown } from "@/components/SimpleMarkdown";
import { vigenteCodes } from "@/lib/protocolRefs";
import { startDraft, updateProtocolMeta } from "../actions";

export const dynamic = "force-dynamic";

const inputCls = "rounded-lg border border-[#e4e8ec] bg-white px-2.5 py-2 text-sm outline-none focus:border-[#0bdbcf]";

export default async function ProtocoloPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const canManage = hasAccess(user.capabilities, "protocols.manage");

  const protocol = await prisma.protocol.findUnique({
    where: { code: decodeURIComponent(code).toUpperCase() },
    include: {
      owner: { select: { id: true, name: true } },
      versions: {
        orderBy: { version: "desc" },
        include: {
          items: { orderBy: { sortOrder: "asc" }, include: { role: { select: { name: true } } } },
          runs: {
            where: { closedAt: null },
            include: {
              project: { include: { client: { select: { name: true } } } },
              items: { select: { status: true } },
            },
          },
        },
      },
    },
  });
  if (!protocol) notFound();
  const current = protocol.versions.find((v) => v.publishedAt);
  const draft = protocol.versions.find((v) => !v.publishedAt);
  const shown = current ?? draft;
  const runs = protocol.versions.flatMap((v) => v.runs.map((r) => ({ ...r, version: v.version })));
  const users = canManage
    ? await prisma.user.findMany({
        where: { isActive: true, role: { not: "CLIENTE" } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    : [];

  const vigentes = await vigenteCodes((shown?.items ?? []).map((i) => i.refCode));
  const sections = new Map<string, NonNullable<typeof shown>["items"]>();
  for (const it of shown?.items ?? []) sections.set(it.section, [...(sections.get(it.section) ?? []), it]);
  const hasMeta = shown?.items.some((i) => i.level || i.moment || i.appliesTo.length > 0);

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e8ec] bg-white px-6 py-3">
        <div>
          <Link href="/protocolos" className="text-xs text-[#6b7280] hover:underline">
            ← Protocolos
          </Link>
          <h1 className="font-brand text-base font-semibold">
            <span className="font-mono text-[#08a89f]">{protocol.code}</span> · {protocol.title}
          </h1>
          <p className="text-xs text-[#5d6b77]">
            {PROTOCOL_STATUSES.find((s) => s.key === protocol.status)?.label} · {protocol.priority} · Dueño:{" "}
            {protocol.owner?.name || protocol.area || "sin definir"} ·{" "}
            {current ? `versión ${current.version} publicada el ${shortDate(current.publishedAt)}` : "sin versión publicada"}
            {draft && " · hay un borrador"}
          </p>
        </div>
        {canManage && (
          <form action={startDraft.bind(null, protocol.id)}>
            <button className="rounded-lg bg-[#0bdbcf] px-3 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]">
              {draft ? "Seguir editando el borrador" : "Editar (versión nueva)"}
            </button>
          </form>
        )}
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto p-6">
        {!current && (
          <div className="rounded-xl border border-[#fda565] bg-[#feede6] px-4 py-3 text-sm text-[#9a4a1e]">
            Este protocolo todavía no tiene una versión publicada, así que no se puede correr en un proyecto. Lo que ves es
            el borrador{canManage ? ": revísalo y publícalo desde «Seguir editando el borrador»." : "."}
          </div>
        )}

        {canManage && (
          <details className="rounded-xl border border-[#e4e8ec] bg-white p-4">
            <summary className="cursor-pointer text-sm font-semibold">Datos del protocolo</summary>
            <form action={updateProtocolMeta.bind(null, protocol.id)} className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-64 flex-1 text-xs text-[#5d6b77]">
                Título
                <input name="title" defaultValue={protocol.title} className={`mt-1 block w-full ${inputCls}`} />
              </label>
              <label className="text-xs text-[#5d6b77]">
                Estado
                <select name="status" defaultValue={protocol.status} className={`mt-1 block ${inputCls}`}>
                  {PROTOCOL_STATUSES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-[#5d6b77]">
                Prioridad
                <select name="priority" defaultValue={protocol.priority} className={`mt-1 block ${inputCls}`}>
                  {["P0", "P1", "P2"].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-[#5d6b77]">
                Área dueña
                <input name="area" defaultValue={protocol.area} className={`mt-1 block w-44 ${inputCls}`} />
              </label>
              <label className="text-xs text-[#5d6b77]">
                Dueño
                <select name="ownerId" defaultValue={protocol.owner?.id ?? ""} className={`mt-1 block ${inputCls}`}>
                  <option value="">Sin persona</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">Guardar</button>
            </form>
          </details>
        )}

        {shown?.body && (
          <section className="rounded-xl border border-[#e4e8ec] bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold">Procedimiento</h2>
            <SimpleMarkdown text={shown.body} />
          </section>
        )}

        <section className="rounded-xl border border-[#e4e8ec] bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold">Ítems ({shown?.items.length ?? 0})</h2>
          {(shown?.items.length ?? 0) === 0 ? (
            <p className="text-sm text-[#7f7f7f]">Todavía no tiene ítems.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-[#5d6b77]">
                  <tr>
                    <th className="py-1 pr-3 font-medium">ID</th>
                    <th className="py-1 pr-3 font-medium">Ítem</th>
                    <th className="py-1 pr-3 font-medium">Responsable</th>
                    {hasMeta && <th className="py-1 pr-3 font-medium">Nivel · Momento · Aplica a</th>}
                    <th className="py-1 font-medium">Evidencia</th>
                  </tr>
                </thead>
                {[...sections.entries()].map(([section, items]) => (
                  <tbody key={section}>
                    {section && (
                      <tr>
                        <td colSpan={5} className="pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-[#5d6b77]">
                          {section}
                        </td>
                      </tr>
                    )}
                    {items.map((it) => (
                      <tr key={it.id} className="border-t border-[#f1f3f5] align-top">
                        <td className="py-1.5 pr-3 font-mono text-xs">{it.code}</td>
                        <td className="py-1.5 pr-3">
                          {it.text}
                          {it.refCode && it.refCode !== protocol.code && vigentes.has(it.refCode) && (
                            <Link href={`/protocolos/${it.refCode}`} className="ml-1 font-mono text-xs text-[#08a89f] hover:underline">
                              {it.refCode}
                            </Link>
                          )}
                        </td>
                        <td className="py-1.5 pr-3 text-xs text-[#5d6b77]">{it.role?.name ?? (it.area || "—")}</td>
                        {hasMeta && (
                          <td className="py-1.5 pr-3 text-xs text-[#5d6b77]">
                            {[it.level, it.moment, it.appliesTo.join(" ")].filter(Boolean).join(" · ")}
                          </td>
                        )}
                        <td className="py-1.5 text-xs text-[#5d6b77]">{it.evidence}</td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-[#e4e8ec] bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold">Corridas abiertas</h2>
          {runs.length === 0 ? (
            <p className="text-sm text-[#7f7f7f]">No se está corriendo en ningún proyecto. Se corre desde la ficha del proyecto.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {runs.map((r) => {
                const done = r.items.filter((i) => isClosed(i.status)).length;
                return (
                  <li key={r.id}>
                    <Link href={`/protocolos/corridas/${r.id}`} className="text-[#08a89f] hover:underline">
                      {r.project.client.name} · {r.project.name}
                      {r.name && ` · ${r.name}`}
                    </Link>{" "}
                    <span className="text-xs text-[#5d6b77]">
                      v{r.version} · {done} de {r.items.length} cerrados
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-[#e4e8ec] bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold">Versiones</h2>
          <ul className="space-y-2 text-sm">
            {protocol.versions.map((v) => (
              <li key={v.id}>
                <span className="font-semibold">v{v.version}</span>{" "}
                <span className="text-xs text-[#5d6b77]">
                  {v.publishedAt ? `publicada el ${shortDate(v.publishedAt)} por ${v.publishedByName}` : "borrador"}
                </span>
                {v.securityChange && (
                  <span className="ml-1 rounded bg-[#fee2e2] px-1.5 py-0.5 text-[10px] font-medium text-[#991b1b]">
                    cambio de seguridad
                  </span>
                )}
                {v.changelog && <p className="text-xs text-[#5d6b77]">{v.changelog}</p>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
