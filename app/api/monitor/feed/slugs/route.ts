import { checkFeedToken } from "@/lib/monitor/crypto";
import { installedSlugs } from "@/lib/monitor/feed";

export const dynamic = "force-dynamic";

// GET /api/monitor/feed/slugs — lista de slugs instalados en la cartera,
// para que la GitHub Action filtre el feed. Solo nombres de plugins y
// themes: nunca en qué sitio están ni qué versión tienen.
export async function GET(req: Request) {
  if (!checkFeedToken(req.headers.get("authorization"))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json(await installedSlugs(), { headers: { "Cache-Control": "no-store" } });
}
