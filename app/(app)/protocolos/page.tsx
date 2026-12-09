import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { PROTOCOL_STATUSES } from "@/lib/protocols";
import { createProtocol } from "./actions";

export const dynamic = "force-dynamic";

const inputCls = "rounded-lg border border-[#e4e8ec] bg-white px-2.5 py-2 text-sm outline-none focus:border-[#0bdbcf]";
const STATUS_TONE: Record<string, string> = {
  POR_CREAR: "bg-[#f3f4f6] text-[#5d6b77]",
  EN_CONSTRUCCION: "bg-[#fef3c7] text-[#92400e]",
  VIGENTE: "bg-[#d1fae5] text-[#047857]",
  OBSOLETO: "bg-[#fee2e2] text-[#991b1b]",
};
const ERRORS: Record<string, string> = {
  codigo: "El código tiene que empezar con PRT- (por ejemplo PRT-QA) y el protocolo necesita un título.",
  existe: "Ya existe un protocolo con ese código.",
};

export default async function ProtocolosPage({
  searchParams,
}: {
  searchParams: Promise<{ prioridad?: string; estado?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const canManage = hasAccess(user.capabilities, "protocols.manage");

  const protocols = await prisma.protocol.findMany({
    where: { ...(sp.prioridad && { priority: sp.prioridad }), ...(sp.estado && { status: sp.estado }) },
    include: {
      owner: { select: { name: true } },
      versions: {
        orderBy: { version: "desc" },
        select: {
          version: true,
          publishedAt: true,
          _count: { select: { items: true } },
          runs: { where: { closedAt: null }, select: { id: true } },
        },
      },
    },
    orderBy: [{ priority: "asc" }, { code: "asc" }],
  });

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e8ec] bg-white px-6 py-3">
        <div>
          <h1 className="font-brand text-base font-semibold">Protocolos</h1>
          <p className="text-xs text-[#5d6b77]">
            Cada protocolo se corre en un proyecto como una planilla. El checklist de lanzamiento es PRT-LAN.
          </p>
        </div>
        <form className="flex flex-wrap items-center gap-2">
          <select name="prioridad" defaultValue={sp.prioridad ?? ""} className={inputCls}>
            <option value="">Prioridad</option>
            {["P0", "P1", "P2"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <select name="estado" defaultValue={sp.estado ?? ""} className={inputCls}>
            <option value="">Estado</option>
            {PROTOCOL_STATUSES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <button className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf]">Filtrar</button>
        </form>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto p-6">
        {sp.error && ERRORS[sp.error] && (
          <div className="rounded-xl border border-[#d21f3c] bg-[#fdeef0] px-4 py-3 text-sm text-[#a01830]">{ERRORS[sp.error]}</div>
        )}

        <div className="overflow-x-auto rounded-xl border border-[#e4e8ec] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#e4e8ec] text-xs text-[#5d6b77]">
              <tr>
                <th className="px-4 py-2 font-medium">Código</th>
                <th className="px-4 py-2 font-medium">Protocolo</th>
                <th className="px-4 py-2 font-medium">Estado</th>
                <th className="px-4 py-2 font-medium">Prioridad</th>
                <th className="px-4 py-2 font-medium">Dueño</th>
                <th className="px-4 py-2 font-medium">Versión</th>
                <th className="px-4 py-2 font-medium">Ítems</th>
                <th className="px-4 py-2 font-medium">Corriendo en</th>
              </tr>
            </thead>
            <tbody>
              {protocols.map((p) => {
                const current = p.versions.find((v) => v.publishedAt);
                const draft = p.versions.find((v) => !v.publishedAt);
                const openRuns = p.versions.reduce((a, v) => a + v.runs.length, 0);
                return (
                  <tr key={p.id} className="border-b border-[#f1f3f5] last:border-0 hover:bg-[#fafbfc]">
                    <td className="px-4 py-2 font-mono text-xs">
                      <Link href={`/protocolos/${p.code}`} className="text-[#08a89f] hover:underline">
                        {p.code}
                      </Link>
                    </td>
                    <td className="px-4 py-2">
                      <Link href={`/protocolos/${p.code}`} className="hover:underline">
                        {p.title}
                      </Link>
                    </td>
                    <td className="px-4 py-2">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_TONE[p.status] ?? ""}`}>
                        {PROTOCOL_STATUSES.find((s) => s.key === p.status)?.label ?? p.status}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-xs">{p.priority}</td>
                    <td className="px-4 py-2 text-xs text-[#5d6b77]">{p.owner?.name || p.area || "—"}</td>
                    <td className="px-4 py-2 text-xs text-[#5d6b77]">
                      {current ? `v${current.version}` : "—"}
                      {draft && <span className="ml-1 text-[#b45309]">· borrador</span>}
                    </td>
                    <td className="px-4 py-2 text-xs text-[#5d6b77]">{(current ?? draft)?._count.items ?? 0}</td>
                    <td className="px-4 py-2 text-xs text-[#5d6b77]">
                      {openRuns > 0 ? `${openRuns} proyecto${openRuns === 1 ? "" : "s"}` : "—"}
                    </td>
                  </tr>
                );
              })}
              {protocols.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-[#7f7f7f]">
                    No hay protocolos con esos filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {canManage && (
          <details className="rounded-xl border border-[#e4e8ec] bg-white p-4">
            <summary className="cursor-pointer text-sm font-semibold">+ Nuevo protocolo</summary>
            <form action={createProtocol} className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-xs text-[#5d6b77]">
                Código
                <input name="code" required placeholder="PRT-XXX" className={`mt-1 block w-32 font-mono ${inputCls}`} />
              </label>
              <label className="min-w-64 flex-1 text-xs text-[#5d6b77]">
                Título
                <input name="title" required className={`mt-1 block w-full ${inputCls}`} />
              </label>
              <label className="text-xs text-[#5d6b77]">
                Prioridad
                <select name="priority" defaultValue="P1" className={`mt-1 block ${inputCls}`}>
                  {["P0", "P1", "P2"].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-[#5d6b77]">
                Área dueña
                <input name="area" placeholder="Desarrollo" className={`mt-1 block w-40 ${inputCls}`} />
              </label>
              <button className="rounded-lg bg-[#0bdbcf] px-3 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]">
                Crear y editar
              </button>
            </form>
            <p className="mt-2 text-xs text-[#7f7f7f]">El código no se puede cambiar después.</p>
          </details>
        )}
      </div>
    </div>
  );
}
