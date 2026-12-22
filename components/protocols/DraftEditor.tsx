"use client";

import { useActionState, useState } from "react";
import { discardDraft, saveDraft } from "@/app/(app)/protocolos/actions";
import { MOMENTS } from "@/lib/protocols";

type Item = {
  code: string;
  section: string;
  text: string;
  roleId: string | null;
  area: string;
  evidence: string;
  level: string | null;
  moment: string | null;
  appliesTo: string[];
  refCode: string | null;
};

const cell = "w-full rounded border border-[#e4e8ec] bg-white px-2 py-1 text-xs outline-none focus:border-[#0bdbcf]";

export function DraftEditor({
  versionId,
  version,
  body,
  changelog,
  securityChange,
  items,
  roles,
  canDiscard,
}: {
  versionId: string;
  version: number;
  body: string;
  changelog: string;
  securityChange: boolean;
  items: Item[];
  roles: { id: string; name: string }[];
  canDiscard: boolean;
}) {
  // Cada fila con una llave estable: los inputs no son controlados, así
  // que reordenar o borrar no pierde lo escrito.
  const [rows, setRows] = useState(() => items.map((it, i) => ({ key: `r${i}`, existing: true, it })));
  const [showMeta, setShowMeta] = useState(() => items.some((i) => i.level || i.moment || i.appliesTo.length > 0));
  const [state, formAction, pending] = useActionState(
    async (_prev: { error?: string; saved?: boolean }, fd: FormData): Promise<{ error?: string; saved?: boolean }> => ({
      ...(await saveDraft(versionId, fd)),
      saved: true,
    }),
    {},
  );

  const move = (i: number, d: number) =>
    setRows((r) => {
      const j = i + d;
      if (j < 0 || j >= r.length) return r;
      const next = [...r];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const add = () =>
    setRows((r) => [
      ...r,
      {
        key: `n${Date.now()}`,
        existing: false,
        it: {
          code: "",
          section: r[r.length - 1]?.it.section ?? "",
          text: "",
          roleId: null,
          area: "",
          evidence: "",
          level: null,
          moment: null,
          appliesTo: [],
          refCode: null,
        },
      },
    ]);

  return (
    <form action={formAction} className="space-y-5">
      <section className="rounded-xl border border-[#e4e8ec] bg-white p-5">
        <h2 className="mb-1 text-sm font-semibold">Procedimiento</h2>
        <p className="mb-2 text-xs text-[#5d6b77]">
          Objetivo, cuándo se aplica, alcance, roles, requisitos previos, pasos, evidencia y errores frecuentes. Admite
          **negrita**, `código`, viñetas con «- » y tablas.
        </p>
        <textarea name="body" defaultValue={body} rows={14} className={`${cell} min-h-40 font-mono text-sm field-sizing-content`} />
      </section>

      <section className="rounded-xl border border-[#e4e8ec] bg-white p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Ítems ({rows.length})</h2>
          <label className="flex items-center gap-1.5 text-xs text-[#5d6b77]">
            <input type="checkbox" checked={showMeta} onChange={(e) => setShowMeta(e.target.checked)} />
            Nivel, momento, «Aplica a» y protocolo de referencia
          </label>
        </div>
        <p className="mb-3 text-xs text-[#5d6b77]">
          Un ítem es un paso que se marca en la planilla del proyecto. El ID de un ítem existente no cambia; deja vacío el
          de uno nuevo y RGC le da el siguiente número.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="text-[#5d6b77]">
              <tr>
                <th className="w-20 pb-1 pr-2 font-medium">ID</th>
                <th className="w-36 pb-1 pr-2 font-medium">Sección</th>
                <th className="pb-1 pr-2 font-medium">Ítem</th>
                <th className="w-40 pb-1 pr-2 font-medium">Rol responsable</th>
                <th className="w-48 pb-1 pr-2 font-medium">Evidencia</th>
                {showMeta && <th className="w-64 pb-1 pr-2 font-medium">Nivel · Momento · Aplica a · Ref.</th>}
                <th className="w-20 pb-1" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, existing, it }, i) => {
                const roleValue = it.roleId ?? (it.area === "Cliente" ? "__cliente" : "");
                return (
                  <tr key={key} className="align-top">
                    <td className="py-1 pr-2">
                      <input
                        name="itemCode"
                        defaultValue={it.code}
                        readOnly={existing}
                        placeholder="auto"
                        className={`${cell} font-mono ${existing ? "bg-[#f9fafb] text-[#5d6b77]" : ""}`}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <input name="itemSection" defaultValue={it.section} className={cell} />
                    </td>
                    <td className="py-1 pr-2">
                      <textarea name="itemText" defaultValue={it.text} rows={2} className={`${cell} field-sizing-content`} />
                    </td>
                    <td className="py-1 pr-2">
                      <select name="itemRole" defaultValue={roleValue} className={cell}>
                        <option value="">{it.area && !it.roleId && it.area !== "Cliente" ? `${it.area} (sin rol)` : "Sin rol"}</option>
                        <option value="__cliente">Cliente</option>
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1 pr-2">
                      <input name="itemEvidence" defaultValue={it.evidence} className={cell} />
                    </td>
                    <td className={showMeta ? "py-1 pr-2" : "hidden"}>
                      <div className="grid grid-cols-2 gap-1">
                        <select name="itemLevel" defaultValue={it.level ?? ""} className={cell}>
                          <option value="">Nivel</option>
                          <option value="B">B</option>
                          <option value="I">I</option>
                          <option value="D">D</option>
                        </select>
                        <select name="itemMoment" defaultValue={it.moment ?? ""} className={cell}>
                          <option value="">Momento</option>
                          {MOMENTS.map((m) => (
                            <option key={m}>{m}</option>
                          ))}
                        </select>
                        <input name="itemAppliesTo" defaultValue={it.appliesTo.join(" ")} placeholder="WP ECOM" className={cell} />
                        <input name="itemRefCode" defaultValue={it.refCode ?? ""} placeholder="PRT-…" className={`${cell} font-mono`} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap py-1 text-[#5d6b77]">
                      <button type="button" onClick={() => move(i, -1)} aria-label="Subir" className="px-1 hover:text-black">
                        ↑
                      </button>
                      <button type="button" onClick={() => move(i, 1)} aria-label="Bajar" className="px-1 hover:text-black">
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => setRows((r) => r.filter((x) => x.key !== key))}
                        aria-label="Quitar ítem"
                        className="px-1 hover:text-[#d21f3c]"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={add} className="mt-2 rounded-lg border border-[#e4e8ec] px-3 py-1.5 text-xs hover:border-[#0bdbcf]">
          + Ítem
        </button>
      </section>

      <section className="rounded-xl border border-[#e4e8ec] bg-white p-5">
        <h2 className="mb-2 text-sm font-semibold">Publicar la versión {version}</h2>
        <label className="block text-xs text-[#5d6b77]">
          Qué cambió y por qué {version > 1 && "(obligatorio para publicar)"}
          <textarea name="changelog" defaultValue={changelog} rows={2} className={`mt-1 ${cell} field-sizing-content`} />
        </label>
        <label className="mt-2 flex items-center gap-1.5 text-xs text-[#5d6b77]">
          <input type="checkbox" name="securityChange" value="1" defaultChecked={securityChange} />
          Cambio de seguridad: avisa a todas las corridas abiertas
        </label>
        {state.error && <p className="mt-3 text-sm text-[#d21f3c]">{state.error}</p>}
        {state.saved && !state.error && !pending && <p className="mt-3 text-sm text-[#047857]">Borrador guardado.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            disabled={pending}
            className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm hover:border-[#0bdbcf] disabled:opacity-50"
          >
            Guardar borrador
          </button>
          <button
            name="publish"
            value="1"
            disabled={pending}
            className="rounded-lg bg-[#0bdbcf] px-3 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba] disabled:opacity-50"
          >
            Guardar y publicar
          </button>
          {canDiscard && (
            <button
              type="submit"
              formAction={discardDraft.bind(null, versionId)}
              formNoValidate
              className="ml-auto rounded-lg px-3 py-2 text-sm text-[#d21f3c] hover:bg-[#fdeef0]"
            >
              Descartar borrador
            </button>
          )}
        </div>
      </section>
    </form>
  );
}
