#!/usr/bin/env node
// Sincronización diaria del feed de Monitor WP. La ejecuta la GitHub
// Action .github/workflows/monitor-feed.yml (también se puede correr a
// mano). Sin dependencias: solo Node 20+ (fetch nativo).
//
// 1. Pide a RGC la lista de slugs instalados (sin sitios ni versiones).
// 2. Descarga el feed completo de Wordfence Intelligence y lo filtra a
//    esos slugs (+ core). Todo el peso queda en GitHub, no en Vercel.
// 3. Consulta wordpress.org por cada slug (última actualización, cerrado).
// 4. Descarga fechas de fin de soporte de endoflife.date.
// 5. Envía a RGC por lotes: begin → chunk × n → finish.
//
// IMPORTANTE: el repo es público y los logs de Actions también. Este
// script imprime SOLO totales. Nunca nombres de slugs, sitios ni hallazgos.
//
// Variables: MONITOR_RGC_URL, MONITOR_FEED_TOKEN (obligatorias);
// WORDFENCE_API_KEY (si el feed la exige). --dry-run: no envía a RGC.

const DRY_RUN = process.argv.includes("--dry-run");
// Solo para diagnosticar en --dry-run: prueba wordpress.org y endoflife.date sin la API key.
const SKIP_WF = DRY_RUN && process.argv.includes("--skip-wordfence");
const RGC = (process.env.MONITOR_RGC_URL || "").replace(/\/+$/, "");
const TOKEN = process.env.MONITOR_FEED_TOKEN || "";
const WF_KEY = process.env.WORDFENCE_API_KEY || "";
const WF_URL = process.env.WORDFENCE_FEED_URL || "https://www.wordfence.com/api/intelligence/v3/vulnerabilities/production";
const CHUNK = 500;
const UA = "RCD-Monitor-FeedSync/1.0 (+https://www.rompecabeza.cl)";

const log = (msg) => console.log(`[monitor-feed] ${msg}`);

function fail(msg) {
  throw new Error(msg);
}

async function fetchRetry(url, init = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...init, headers: { "User-Agent": UA, ...(init.headers || {}) } });
      if (res.status >= 500 || res.status === 429) {
        last = new Error(`HTTP ${res.status}`);
      } else {
        return res;
      }
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
  }
  throw last;
}

async function rgc(path, init = {}) {
  const res = await fetchRetry(`${RGC}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const text = await res.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    /* cuerpo no JSON */
  }
  if (!res.ok) fail(`RGC ${path} respondió HTTP ${res.status}${body.error ? ` (${body.error}${body.field ? `: ${body.field}` : ""})` : ""}`);
  return body;
}

// ── Wordfence ──────────────────────────────────────────────────────────
// Formato v3: objeto { "<uuid>": { id, title, software: [{ type, slug,
// affected_versions: { "<etiqueta>": { from_version, from_inclusive,
// to_version, to_inclusive } }, patched, patched_versions }], informational,
// references, cvss: { score, rating }, cve, published } }. Se lee de forma
// defensiva: si cambia el formato, falla con un mensaje claro en vez de
// sincronizar un feed vacío (un panel verde por un feed roto es peor que
// no tener panel).

function str(v, max) {
  return typeof v === "string" ? v.slice(0, max) : null;
}

function normalizeRecord(rec, wanted) {
  if (!rec || typeof rec !== "object" || rec.informational === true) return [];
  const id = str(rec.id, 100);
  const title = str(rec.title, 500);
  if (!id || !title || !Array.isArray(rec.software)) return [];
  const refs = Array.isArray(rec.references) ? rec.references.filter((r) => typeof r === "string" && r.startsWith("https://")) : [];
  const referenceUrl =
    refs.find((r) => r.includes("wordfence.com")) ?? refs[0] ?? `https://www.wordfence.com/threat-intel/vulnerabilities/id/${encodeURIComponent(id)}`;
  const score = typeof rec.cvss?.score === "number" ? rec.cvss.score : typeof rec.cvss?.score === "string" ? Number(rec.cvss.score) : null;
  const published = str(rec.published, 40);

  const out = [];
  for (const sw of rec.software) {
    const type = sw?.type;
    const slug = str(sw?.slug, 190);
    if (!slug || !["core", "plugin", "theme"].includes(type)) continue;
    if (type !== "core" && !wanted[type].has(slug.toLowerCase())) continue;
    const ranges = Object.values(sw.affected_versions && typeof sw.affected_versions === "object" ? sw.affected_versions : {})
      .filter((r) => r && typeof r === "object")
      .map((r) => ({
        from: String(r.from_version ?? "*").slice(0, 64),
        fromInclusive: r.from_inclusive !== false,
        to: String(r.to_version ?? "*").slice(0, 64),
        toInclusive: r.to_inclusive !== false,
      }))
      .slice(0, 50);
    if (ranges.length === 0) continue;
    out.push({
      externalId: id,
      componentType: type,
      slug: type === "core" ? "wordpress" : slug,
      title,
      cve: str(rec.cve, 40),
      cvssScore: Number.isFinite(score) ? Math.min(10, Math.max(0, score)) : null,
      cvssRating: str(rec.cvss?.rating, 20),
      ranges,
      patched: sw.patched === true,
      patchedVersions: Array.isArray(sw.patched_versions) ? sw.patched_versions.filter((v) => typeof v === "string").map((v) => v.slice(0, 64)).slice(0, 50) : [],
      referenceUrl: referenceUrl.slice(0, 500),
      publishedAt: published && !Number.isNaN(Date.parse(published.replace(" ", "T") + "Z")) ? new Date(published.replace(" ", "T") + "Z").toISOString() : null,
    });
  }
  return out;
}

async function wordfence(wanted) {
  const headers = { Accept: "application/json" };
  if (WF_KEY) headers.Authorization = `Bearer ${WF_KEY}`;
  const res = await fetchRetry(WF_URL, { headers });
  if (res.status === 401 || res.status === 403) {
    fail(`Wordfence rechazó la descarga (HTTP ${res.status}). ${WF_KEY ? "Revisa WORDFENCE_API_KEY." : "El feed exige una API key: crea una gratis en wordfence.com y guárdala como secreto WORDFENCE_API_KEY."}`);
  }
  if (!res.ok) fail(`Wordfence respondió HTTP ${res.status}`);
  const data = await res.json();
  const records = Array.isArray(data) ? data : data && typeof data === "object" ? Object.values(data) : [];
  if (records.length < 1000) fail(`El feed de Wordfence trajo solo ${records.length} registros: formato inesperado o feed incompleto. No se sincroniza.`);
  const out = records.flatMap((r) => normalizeRecord(r, wanted));
  log(`Wordfence: ${records.length} registros en el feed, ${out.length} relevantes para la cartera.`);
  return out;
}

// ── wordpress.org ──────────────────────────────────────────────────────

function parseWpOrgDate(s) {
  if (typeof s !== "string") return null;
  // Plugins: "2024-11-11 4:51pm GMT"; themes: "2024-11-12" o "2024-11-12 10:20:30".
  const m = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?)?/i.exec(s.trim());
  if (!m) return null;
  let h = m[2] ? Number(m[2]) : 0;
  if (m[4]) h = (h % 12) + (m[4].toLowerCase() === "pm" ? 12 : 0);
  const d = new Date(`${m[1]}T${String(h).padStart(2, "0")}:${m[3] ?? "00"}:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function wpOrgInfo(type, slug) {
  const base =
    type === "plugin"
      ? "https://api.wordpress.org/plugins/info/1.2/?action=plugin_information"
      : "https://api.wordpress.org/themes/info/1.2/?action=theme_information";
  const fields = ["sections", "description", "reviews", "screenshots", "banners", "icons", "contributors", "versions", "ratings", "downloadlink", "tags"]
    .map((f) => `&request[fields][${f}]=0`)
    .join("");
  const res = await fetchRetry(`${base}&request[slug]=${encodeURIComponent(slug)}${fields}`);
  let body = {};
  try {
    body = await res.json();
  } catch {
    /* respuesta vacía = no existe */
  }
  const base_ = { type, slug, inRepo: false, closed: false, closedReason: null, closedAt: null, lastUpdated: null, testedUpTo: null, latestVersion: null };
  if (body && body.closed === true) {
    return {
      ...base_,
      inRepo: true,
      closed: true,
      closedReason: str(body.reason_text, 200) ?? str(body.reason, 200),
      closedAt: typeof body.closed_date === "string" && !Number.isNaN(Date.parse(body.closed_date)) ? new Date(body.closed_date).toISOString() : null,
    };
  }
  if (!res.ok || !body || body.error || !body.slug) return base_;
  return {
    ...base_,
    inRepo: true,
    lastUpdated: parseWpOrgDate(body.last_updated),
    testedUpTo: str(body.tested, 64),
    latestVersion: str(body.version, 64),
  };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          out[i] = await fn(items[i]);
        } catch {
          out[i] = null; // un slug que falla no tumba la sincronización
        }
      }
    }),
  );
  return out.filter(Boolean);
}

// ── endoflife.date ─────────────────────────────────────────────────────

function eolDate(v) {
  return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
}

async function endoflife() {
  const out = [];
  for (const product of ["php", "wordpress", "mysql", "mariadb"]) {
    try {
      const res = await fetchRetry(`https://endoflife.date/api/${product}.json`, { headers: { Accept: "application/json" } });
      if (!res.ok) continue;
      const cycles = await res.json();
      if (!Array.isArray(cycles)) continue;
      const now = Date.now();
      for (const c of cycles.slice(0, 200)) {
        const cycle = str(String(c.cycle ?? ""), 20);
        if (!cycle) continue;
        const eolAt = eolDate(c.eol);
        out.push({
          product,
          cycle,
          latest: str(c.latest, 64),
          supportUntil: eolDate(c.support),
          eolAt,
          isEol: c.eol === true || (eolAt !== null && Date.parse(eolAt) <= now),
        });
      }
    } catch {
      log(`endoflife.date: no se pudo leer ${product} (se conserva lo anterior).`);
    }
  }
  log(`endoflife.date: ${out.length} ciclos.`);
  return out;
}

// ── Main ───────────────────────────────────────────────────────────────

async function main() {
  if (!DRY_RUN && (!RGC || TOKEN.length < 32)) fail("Faltan MONITOR_RGC_URL o MONITOR_FEED_TOKEN (mínimo 32 caracteres).");

  // En --dry-run sin RGC, DRY_RUN_PLUGINS / DRY_RUN_THEMES (separados por coma) simulan la cartera.
  const fromEnv = (v) => (v || "").split(",").map((s) => s.trim()).filter(Boolean);
  const slugs =
    DRY_RUN && !RGC
      ? { plugins: fromEnv(process.env.DRY_RUN_PLUGINS), themes: fromEnv(process.env.DRY_RUN_THEMES) }
      : await rgc("/api/monitor/feed/slugs");
  const wanted = {
    plugin: new Set((slugs.plugins || []).map((s) => String(s).toLowerCase())),
    theme: new Set((slugs.themes || []).map((s) => String(s).toLowerCase())),
  };
  log(`Cartera: ${wanted.plugin.size} plugins y ${wanted.theme.size} themes distintos.`);

  let syncId = null;
  try {
    const [vulns, eol] = await Promise.all([SKIP_WF ? [] : wordfence(wanted), endoflife()]);
    const software = await mapLimit(
      [...[...wanted.plugin].map((slug) => ["plugin", slug]), ...[...wanted.theme].map((slug) => ["theme", slug])],
      8,
      ([type, slug]) => wpOrgInfo(type, slug),
    );
    log(`wordpress.org: ${software.length} consultados, ${software.filter((s) => !s.inRepo).length} fuera del repositorio, ${software.filter((s) => s.closed).length} retirados.`);

    if (DRY_RUN) {
      if (process.env.DRY_RUN_VERBOSE) console.log(JSON.stringify({ software, eol: eol.filter((e) => !e.isEol).slice(0, 8) }, null, 1));
      log("--dry-run: no se envía nada a RGC.");
      return;
    }
    syncId = (await rgc("/api/monitor/feed", { method: "POST", body: JSON.stringify({ phase: "begin", source: "wordfence" }) })).syncId;
    for (let i = 0; i < vulns.length; i += CHUNK) {
      await rgc("/api/monitor/feed", { method: "POST", body: JSON.stringify({ phase: "chunk", syncId, vulnerabilities: vulns.slice(i, i + CHUNK) }) });
    }
    const done = await rgc("/api/monitor/feed", {
      method: "POST",
      body: JSON.stringify({ phase: "finish", syncId, slugsCount: wanted.plugin.size + wanted.theme.size, software, eol }),
    });
    log(`Listo: ${vulns.length} registros cargados, ${done.evaluated ?? 0} sitios reevaluados, ${done.pruned ?? 0} snapshots antiguos depurados.`);
  } catch (e) {
    const message = String(e?.message || e).slice(0, 450);
    if (!DRY_RUN && RGC && TOKEN) {
      await rgc("/api/monitor/feed", { method: "POST", body: JSON.stringify({ phase: "fail", ...(syncId ? { syncId } : {}), error: message }) }).catch(() => {});
    }
    throw new Error(message);
  }
}

main().catch((e) => {
  console.error(`[monitor-feed] ERROR: ${e.message}`);
  process.exit(1);
});
