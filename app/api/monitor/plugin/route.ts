import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { buildPluginZip, PLUGIN_SLUG } from "@/lib/monitor/zip";

export const dynamic = "force-dynamic";

// GET /api/monitor/plugin — descarga el plugin Monitor WP RCD como .zip
// instalable, armado al vuelo desde wordpress-plugin/rcd-monitor (siempre
// la versión del deploy actual). El zip no lleva secretos: la
// configuración de cada sitio va en su wp-config.php.
export async function GET() {
  const user = await getSessionUser();
  if (!user || !hasAccess(user.capabilities, "monitor.view")) {
    return new Response("No autorizado", { status: 401 });
  }
  const { zip, version } = buildPluginZip();
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${PLUGIN_SLUG}-${version}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
