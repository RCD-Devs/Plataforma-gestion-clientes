import { checkFeedToken } from "@/lib/monitor/crypto";
import { feedRequestSchema, handleFeedRequest } from "@/lib/monitor/feed";

export const dynamic = "force-dynamic";
// "finish" recalcula todos los sitios; con cientos puede tardar un poco.
export const maxDuration = 300;

const MAX_BODY = 4_000_000; // bajo el tope de 4,5 MB de Vercel

// POST /api/monitor/feed — lo llama solo la GitHub Action de
// sincronización (Authorization: Bearer MONITOR_FEED_TOKEN). Fases:
// begin → chunk × n → finish (o fail).
export async function POST(req: Request) {
  if (!checkFeedToken(req.headers.get("authorization"))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY) return Response.json({ error: "payload_too_large" }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 422 });
  }
  const parsed = feedRequestSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json(
      { error: "invalid_payload", field: issue?.path.map(String).join("."), message: issue?.message },
      { status: 422 },
    );
  }
  const { status, body } = await handleFeedRequest(parsed.data);
  return Response.json(body, { status });
}
