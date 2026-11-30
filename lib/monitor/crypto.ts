import crypto from "crypto";

// ── Secretos de Monitor WP ─────────────────────────────────────────────
// Cada sitio firma sus envíos con HMAC-SHA256 usando su propio secreto
// (definido en el wp-config.php del sitio). Para verificar un HMAC hace
// falta el secreto original, así que RGC lo guarda cifrado (AES-256-GCM)
// con MONITOR_ENCRYPTION_KEY, que vive solo en las variables de entorno
// de Vercel: un volcado de la base de RGC no sirve sin esa clave.

const KEY_VERSION = "v1";

function encryptionKey(): Buffer {
  const raw = process.env.MONITOR_ENCRYPTION_KEY;
  if (!raw) throw new Error("Falta MONITOR_ENCRYPTION_KEY en las variables de entorno");
  const key = Buffer.from(raw.trim(), "base64");
  if (key.length !== 32) {
    throw new Error("MONITOR_ENCRYPTION_KEY debe ser de 32 bytes en base64 (genérala con: openssl rand -base64 32)");
  }
  return key;
}

export function isMonitorConfigured(): boolean {
  try {
    encryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [KEY_VERSION, ...[iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url"))].join(".");
}

export function decryptSecret(stored: string): string | null {
  try {
    const [version, iv, tag, data] = stored.split(".");
    if (version !== KEY_VERSION) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// Identificador público del sitio (va en wp-config y en cada request; no
// es secreto, pero tampoco es adivinable para no facilitar enumeración).
export function newPublicId(): string {
  return `ws_${crypto.randomBytes(12).toString("hex")}`;
}

// 48 bytes aleatorios → 64 caracteres base64url (sin comillas ni barras,
// se pega tal cual dentro de un define() de PHP).
export function newSiteSecret(): string {
  return crypto.randomBytes(48).toString("base64url");
}

export const PUBLIC_ID_RE = /^ws_[a-f0-9]{24}$/;

export function signBody(secret: string, timestamp: string, body: string): string {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) {
    // Igual se compara algo del mismo largo para no filtrar por tiempo.
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

export function verifySignature(secret: string, timestamp: string, body: string, signature: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  return safeEqual(signBody(secret, timestamp, body), signature);
}

// Bearer de la GitHub Action que sincroniza el feed (MONITOR_FEED_TOKEN).
export function checkFeedToken(authorization: string | null): boolean {
  const token = process.env.MONITOR_FEED_TOKEN;
  if (!token || token.length < 32 || !authorization) return false;
  return safeEqual(authorization, `Bearer ${token}`);
}

// Bloque para pegar en wp-config.php. El secreto solo contiene
// [A-Za-z0-9_-] y el id [a-z0-9_], así que no hay nada que escapar.
export function wpConfigBlock(publicId: string, secret: string, endpoint: string): string {
  return [
    "/* Monitor WP RCD — no compartir: identifica y autentica a este sitio ante RGC. */",
    `define( 'RCD_MONITOR_SITE_ID', '${publicId}' );`,
    `define( 'RCD_MONITOR_SECRET', '${secret}' );`,
    `define( 'RCD_MONITOR_ENDPOINT', '${endpoint}' );`,
  ].join("\n");
}

export function ingestEndpoint(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/api/monitor/ingest`;
}
