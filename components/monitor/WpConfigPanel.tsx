"use client";

import { useState, useTransition } from "react";
import { revealWpConfig, rotateSiteSecret, type ConfigResult } from "@/app/(app)/monitor/actions";

// Muestra el bloque de wp-config.php solo a pedido (cada vista queda en
// AuditLog) y lo vuelve a ocultar al salir. El secreto nunca viaja en el
// HTML de la página: llega solo como respuesta de la Server Action.
export function WpConfigPanel({
  siteId,
  canManage,
  autoOpen = false,
}: {
  siteId: string;
  canManage: boolean;
  autoOpen?: boolean;
}) {
  const [result, setResult] = useState<ConfigResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  if (!canManage) {
    return <p className="text-sm text-[#5d6b77]">Solo quienes pueden gestionar Monitor WP ven la configuración del sitio.</p>;
  }

  const reveal = () =>
    start(async () => {
      setCopied(false);
      setResult(await revealWpConfig(siteId));
    });
  const rotate = () => {
    if (
      !window.confirm(
        "Se generará un secreto nuevo y el actual dejará de funcionar de inmediato. El sitio no podrá reportar hasta que pegues el bloque nuevo en su wp-config.php. ¿Continuar?",
      )
    )
      return;
    start(async () => {
      setCopied(false);
      setResult(await rotateSiteSecret(siteId));
    });
  };
  const copy = async () => {
    if (result?.ok) {
      await navigator.clipboard.writeText(result.block);
      setCopied(true);
    }
  };

  return (
    <div className="space-y-3">
      {!result?.ok && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={reveal}
            disabled={pending}
            className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60 ${
              autoOpen ? "bg-[#0bdbcf] text-[#081826] hover:bg-[#09c4ba]" : "border border-[#e4e8ec] bg-white hover:border-[#0bdbcf]"
            }`}
          >
            {pending ? "Cargando…" : "Ver bloque para wp-config.php"}
          </button>
          <button
            type="button"
            onClick={rotate}
            disabled={pending}
            className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-2 text-sm text-[#a01830] hover:border-[#d21f3c] disabled:opacity-60"
          >
            Rotar secreto
          </button>
        </div>
      )}
      {result && !result.ok && (
        <div className="rounded-lg border border-[#fda565] bg-[#feede6] px-3 py-2 text-sm text-[#9a4a1e]">{result.error}</div>
      )}
      {result?.ok && (
        <div className="space-y-2">
          <p className="text-xs text-[#5d6b77]">
            Pégalo en <code className="rounded bg-[#f1f3f4] px-1">wp-config.php</code>, justo antes de la línea{" "}
            <code className="rounded bg-[#f1f3f4] px-1">{"/* That's all, stop editing! */"}</code>. No lo envíes por correo ni chat: si
            se filtra, rótalo.
          </p>
          <pre className="overflow-x-auto rounded-lg bg-[#081826] p-3 text-[12px] leading-relaxed text-[#d6fffb]">{result.block}</pre>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copy}
              className="rounded-lg bg-[#0bdbcf] px-3 py-1.5 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]"
            >
              {copied ? "✓ Copiado" : "Copiar"}
            </button>
            <button
              type="button"
              onClick={() => setResult(null)}
              className="rounded-lg border border-[#e4e8ec] bg-white px-3 py-1.5 text-sm hover:border-[#0bdbcf]"
            >
              Ocultar
            </button>
            <span className="text-[11px] text-[#7f7f7f]">Esta vista quedó registrada en la bitácora de seguridad.</span>
          </div>
        </div>
      )}
    </div>
  );
}
