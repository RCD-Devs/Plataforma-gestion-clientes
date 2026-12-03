import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { isMonitorConfigured } from "@/lib/monitor/crypto";
import { pluginVersion } from "@/lib/monitor/zip";

export const dynamic = "force-dynamic";

// Procedimientos escritos (sección 11 de la especificación): los ejecuta
// cualquiera del equipo, así que tienen que estar a mano.
export default async function MonitorGuiaPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasAccess(user.capabilities, "monitor.view")) redirect("/mi-espacio");
  let version = "—";
  try {
    version = pluginVersion();
  } catch {
    /* archivos del plugin no incluidos en este deploy */
  }

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e4e8ec] bg-white px-6 py-3">
        <Link href="/monitor" className="text-xs text-[#5d6b77] hover:underline">
          ← Monitor WP
        </Link>
        <h1 className="mt-1 font-brand text-base font-semibold">Guía de Monitor WP</h1>
      </header>

      <div className="relative flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl space-y-5 text-sm leading-relaxed text-[#2b3640]">
          <nav className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {[
              ["#alta", "Conectar un sitio"],
              ["#cron", "Cron real"],
              ["#problemas", "Problemas comunes"],
              ["#rotar", "Rotar el secreto"],
              ["#baja", "Dar de baja"],
              ["#hallazgos", "Hallazgos y score"],
              ["#rgc", "Configuración de RGC"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="text-[#08a89f] hover:underline">
                {label}
              </a>
            ))}
          </nav>

          <Section id="alta" title="Conectar un sitio (5 minutos)">
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                Monitor WP → <strong>Agregar sitio</strong>. Completa nombre, URL y cliente.
              </li>
              <li>
                En la ficha del sitio, <strong>Ver bloque para wp-config.php</strong> → Copiar.
              </li>
              <li>
                Pégalo en el <code>wp-config.php</code> del sitio (FTP, administrador de archivos del hosting o SSH), justo antes de{" "}
                <code>{"/* That's all, stop editing! */"}</code>.
              </li>
              <li>
                <a href="/api/monitor/plugin" className="font-semibold text-[#08a89f] hover:underline">
                  Descarga el plugin (v{version})
                </a>{" "}
                y súbelo en Plugins → Añadir nuevo → Subir plugin. Actívalo.
              </li>
              <li>
                En WordPress: Ajustes → <strong>Monitor WP RCD</strong> → <strong>Enviar ahora</strong>. Debe decir «Conectado».
              </li>
              <li>Recarga la ficha en RGC: aparece el inventario. Los hallazgos de vulnerabilidades se completan con la próxima sincronización del feed (diaria).</li>
            </ol>
            <Note>
              El bloque es secreto: no lo mandes por correo ni chat. Si tienes que pasárselo a alguien del hosting, rótalo cuando termine.
            </Note>
          </Section>

          <Section id="cron" title="Cron real (sitios con poco tráfico)">
            <p>
              WP-Cron solo corre cuando alguien visita el sitio. En sitios con poco tráfico el reporte puede atrasarse días y el sitio aparecerá
              como «atrasado» o «silencioso». Solución: una tarea programada en el hosting, cada 15 minutos o cada hora.
            </p>
            <p className="font-semibold">cPanel → Trabajos de cron:</p>
            <Code>{`wget -q -O - "https://SITIO/wp-cron.php?doing_wp_cron" >/dev/null 2>&1`}</Code>
            <p className="font-semibold">Con WP-CLI (una vez al día):</p>
            <Code>{`cd /ruta/al/sitio && wp rcd-monitor send --quiet`}</Code>
            <p>
              El plugin muestra estos comandos ya armados para cada sitio en su pestaña <em>Instalación</em>. Con el cron real funcionando,
              puede agregarse <code>define( &apos;DISABLE_WP_CRON&apos;, true );</code> en wp-config.php. Anota en «Notas internas» del sitio que
              tiene cron real.
            </p>
          </Section>

          <Section id="problemas" title="Problemas comunes">
            <dl className="space-y-2">
              <Dt term="«RGC rechazó las credenciales»">
                El bloque no corresponde a ese sitio, se rotó el secreto y no se pegó el nuevo, o el sitio está en pausa/dado de baja en RGC.
              </Dt>
              <Dt term="«No se pudo conectar con RGC»">
                El hosting bloquea conexiones salientes desde PHP. Pide al hosting que permita HTTPS saliente hacia el dominio de RGC.
              </Dt>
              <Dt term="«El reloj de este servidor está desfasado»">
                RGC acepta hasta 5 minutos de diferencia. El hosting debe sincronizar la hora (NTP).
              </Dt>
              <Dt term="«RGC rechazó el formato del reporte»">Plugin desactualizado: instala la última versión desde esta guía.</Dt>
              <Dt term="Sitio silencioso en RGC">
                Puede estar caído, con el plugin desactivado, sin WP-Cron o comprometido. Revisa el sitio y la pantalla del plugin; no lo des por
                bueno hasta que vuelva a reportar.
              </Dt>
            </dl>
          </Section>

          <Section id="rotar" title="Rotar el secreto">
            <p>
              Ficha del sitio → <strong>Rotar secreto</strong>. El anterior deja de funcionar al instante; pega el bloque nuevo en wp-config.php y
              presiona «Enviar ahora» en el plugin. Rótalo si el bloque se compartió por un canal inseguro, si cambia quién administra el
              servidor o si sospechas que el sitio fue comprometido.
            </p>
          </Section>

          <Section id="baja" title="Dar de baja un sitio">
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                Ficha del sitio → Editar → <strong>Dar de baja</strong>. RGC rechaza sus reportes y revoca el secreto de inmediato.
              </li>
              <li>En WordPress: desactiva y elimina el plugin, y borra el bloque RCD_MONITOR_* de wp-config.php.</li>
              <li>El historial queda archivado (Monitor WP → «Ver dados de baja»). Se puede reactivar con secreto nuevo o eliminar definitivamente.</li>
            </ol>
          </Section>

          <Section id="hallazgos" title="Hallazgos, score y estados">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Estados de reporte:</strong> al día (≤ 48 h), atrasado (2–7 días), <strong className="text-[#a01830]">silencioso</strong> (más
                de 7 días). Silencioso es tan grave como un crítico.
              </li>
              <li>
                <strong>Score 0–100:</strong> vulnerabilidades 40%, software sin soporte 25%, actualizaciones pendientes 20%, configuración 15%. Es
                para priorizar: un sitio con un crítico se marca en rojo aunque su score sea alto. No se reporta al cliente.
              </li>
              <li>
                <strong>Sin cobertura:</strong> plugins premium o a medida pueden no estar en el feed. Que no muestren hallazgos no significa que
                estén limpios.
              </li>
              <li>
                <strong>Ignorar:</strong> si un hallazgo es un falso positivo, márcalo como «revisado / no aplica» con el motivo. Queda registrado
                quién y por qué, y deja de afectar el score.
              </li>
              <li>
                <strong>Confidencial:</strong> esta información es un mapa de ataque de nuestra cartera. No se exporta ni se comparte fuera de RGC;
                cada vista de una ficha queda registrada.
              </li>
            </ul>
          </Section>

          <Section id="rgc" title="Configuración de RGC (una sola vez)">
            <p>
              Estado actual:{" "}
              {isMonitorConfigured() ? (
                <span className="font-semibold text-[#0a7a52]">MONITOR_ENCRYPTION_KEY configurada ✓</span>
              ) : (
                <span className="font-semibold text-[#a01830]">falta MONITOR_ENCRYPTION_KEY</span>
              )}
            </p>
            <table className="w-full text-left text-xs">
              <thead className="text-[#5d6b77]">
                <tr>
                  <th className="py-1 pr-3">Secreto</th>
                  <th className="py-1 pr-3">Dónde</th>
                  <th className="py-1">Para qué</th>
                </tr>
              </thead>
              <tbody className="align-top">
                <tr className="border-t border-[#f1f3f4]">
                  <td className="py-1.5 pr-3 font-mono">MONITOR_ENCRYPTION_KEY</td>
                  <td className="py-1.5 pr-3">Vercel</td>
                  <td className="py-1.5">Cifra los secretos de los sitios. Si se pierde, hay que rotar todos los sitios: guárdala también en el gestor de contraseñas.</td>
                </tr>
                <tr className="border-t border-[#f1f3f4]">
                  <td className="py-1.5 pr-3 font-mono">MONITOR_FEED_TOKEN</td>
                  <td className="py-1.5 pr-3">Vercel y GitHub (mismo valor)</td>
                  <td className="py-1.5">Autentica la GitHub Action que sincroniza el feed.</td>
                </tr>
                <tr className="border-t border-[#f1f3f4]">
                  <td className="py-1.5 pr-3 font-mono">MONITOR_RGC_URL</td>
                  <td className="py-1.5 pr-3">GitHub</td>
                  <td className="py-1.5">URL pública de RGC, para la Action.</td>
                </tr>
                <tr className="border-t border-[#f1f3f4]">
                  <td className="py-1.5 pr-3 font-mono">WORDFENCE_API_KEY</td>
                  <td className="py-1.5 pr-3">GitHub</td>
                  <td className="py-1.5">API key gratuita de Wordfence Intelligence (el feed v3 la exige).</td>
                </tr>
              </tbody>
            </table>
            <p>
              Generar los dos primeros: <code>openssl rand -base64 32</code> y <code>openssl rand -hex 32</code>. Detalle completo en{" "}
              <code>docs/monitor-wp.md</code> del repositorio.
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 space-y-3 rounded-2xl border border-[#e4e8ec] bg-white p-5">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-lg bg-[#081826] p-3 text-[12px] text-[#d6fffb]">{children}</pre>;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-[#fdf1e3] px-3 py-2 text-[#9a4a1e]">{children}</p>;
}

function Dt({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-semibold">{term}</dt>
      <dd className="text-[#4b5563]">{children}</dd>
    </div>
  );
}
