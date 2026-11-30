import { prisma } from "@/lib/db";
import { decryptSecret, PUBLIC_ID_RE, verifySignature } from "@/lib/monitor/crypto";
import { parseReport } from "@/lib/monitor/schema";
import { storeReport } from "@/lib/monitor/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/monitor/ingest — único punto de entrada del plugin Monitor WP
// RCD (sección 6 de la especificación). Headers:
//   X-RCD-Site:      RCD_MONITOR_SITE_ID
//   X-RCD-Timestamp: epoch en segundos
//   X-RCD-Signature: hex(HMAC-SHA256(secret, "<timestamp>.<body>"))
// El secreto nunca viaja. "Sitio no existe", "firma inválida" y "sitio
// dado de baja" responden exactamente igual (401 genérico) para no
// permitir enumerar sitios registrados. Recién con una firma válida se
// devuelven errores específicos (reloj, replay, esquema) que ayudan a
// diagnosticar sin revelar nada a un tercero.

const MAX_BODY = 1_000_000; // un sitio con 500 plugins pesa ~150 KB
const WINDOW_MS = 5 * 60_000;
const MAX_PER_HOUR = 6;
// Para que un sitio inexistente tome el mismo tiempo que uno real.
const DUMMY_SECRET = "monitor-wp-rcd-dummy-secret-for-constant-time-verification";

const deny = () => Response.json({ error: "unauthorized" }, { status: 401 });

export async function POST(req: Request) {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY) return Response.json({ error: "payload_too_large" }, { status: 413 });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return Response.json({ error: "payload_too_large" }, { status: 413 });

  const publicId = req.headers.get("x-rcd-site") ?? "";
  const ts = req.headers.get("x-rcd-timestamp") ?? "";
  const signature = (req.headers.get("x-rcd-signature") ?? "").toLowerCase();
  if (!PUBLIC_ID_RE.test(publicId) || !/^\d{9,11}$/.test(ts)) return deny();

  const site = await prisma.monitoredSite.findUnique({
    where: { publicId },
    select: { id: true, secretEnc: true, monitoringEnabled: true, archivedAt: true, lastSignedAt: true },
  });
  const secret = site ? decryptSecret(site.secretEnc) : null;
  const validSignature = verifySignature(secret ?? DUMMY_SECRET, ts, raw, signature);
  if (!site || !secret || !validSignature || !site.monitoringEnabled || site.archivedAt) return deny();

  // Desde acá el emisor demostró tener el secreto del sitio.
  const signedAt = new Date(Number(ts) * 1000);
  if (Math.abs(Date.now() - signedAt.getTime()) > WINDOW_MS) {
    return Response.json(
      { error: "timestamp_out_of_window", server_time: Math.floor(Date.now() / 1000) },
      { status: 401 },
    );
  }
  if (site.lastSignedAt && signedAt.getTime() <= site.lastSignedAt.getTime()) {
    return Response.json({ error: "replayed" }, { status: 409 });
  }

  const recent = await prisma.monitorSnapshot.count({
    where: { siteId: site.id, receivedAt: { gt: new Date(Date.now() - 3600_000) } },
  });
  if (recent >= MAX_PER_HOUR) {
    return Response.json({ error: "rate_limited", retry_after: 3600 }, { status: 429, headers: { "Retry-After": "3600" } });
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 422 });
  }
  const parsed = parseReport(json);
  if (!parsed.ok) {
    return Response.json({ error: "invalid_payload", field: parsed.field, message: parsed.message }, { status: 422 });
  }

  await storeReport(site.id, parsed.report, signedAt);
  return Response.json({ ok: true, received_at: new Date().toISOString() });
}
