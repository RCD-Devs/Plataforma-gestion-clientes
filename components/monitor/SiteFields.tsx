// Campos compartidos por "Agregar sitio" y "Editar sitio" (Monitor WP).
export const inputCls =
  "w-full rounded-lg border border-[#e4e8ec] px-3 py-2 text-sm outline-none focus:border-[#0bdbcf]";
export const labelCls = "mb-1 block text-xs font-semibold text-[#5d6b77]";

export const SITE_FORM_ERRORS: Record<string, string> = {
  nombre: "El nombre del sitio es obligatorio.",
  url: "La URL no es válida. Usa la dirección pública del sitio, por ejemplo https://www.cliente.cl.",
  duplicado: "Ya hay un sitio activo registrado con esa URL.",
  config: "Falta configurar MONITOR_ENCRYPTION_KEY en Vercel: sin ella no se pueden generar secretos. Revisa la guía.",
};

export function SiteFields({
  clients,
  hostings,
  site,
}: {
  clients: { id: string; name: string }[];
  hostings: string[];
  site?: { name: string; url: string; clientId: string | null; hosting: string | null; notes: string | null };
}) {
  return (
    <>
      <div>
        <label className={labelCls} htmlFor="name">
          Nombre del sitio *
        </label>
        <input id="name" name="name" required maxLength={120} defaultValue={site?.name} placeholder="Ej. Sitio corporativo ACHS" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="url">
          URL pública *
        </label>
        <input id="url" name="url" required maxLength={300} defaultValue={site?.url} placeholder="https://www.cliente.cl" className={inputCls} />
        <p className="mt-1 text-[11px] text-[#7f7f7f]">Solo para identificarlo en RGC: el sitio se autentica con su secreto, no con la URL.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="clientId">
            Cliente
          </label>
          <select id="clientId" name="clientId" defaultValue={site?.clientId ?? ""} className={inputCls}>
            <option value="">Sin cliente asignado</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="hosting">
            Hosting
          </label>
          <input
            id="hosting"
            name="hosting"
            list="hostings"
            maxLength={80}
            defaultValue={site?.hosting ?? ""}
            placeholder="Ej. cPanel HostGator, VPS propio…"
            className={inputCls}
          />
          <datalist id="hostings">
            {hostings.map((h) => (
              <option key={h} value={h} />
            ))}
          </datalist>
        </div>
      </div>
      <div>
        <label className={labelCls} htmlFor="notes">
          Notas internas
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          maxLength={1000}
          defaultValue={site?.notes ?? ""}
          placeholder="Ej. cron real configurado en cPanel; contacto técnico del hosting…"
          className={inputCls}
        />
      </div>
    </>
  );
}
