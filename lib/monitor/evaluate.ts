// Motor de cruce (sección 7 de la especificación). Funciones puras: reciben
// el inventario de un sitio y los datos de referencia (feed, wordpress.org,
// endoflife.date) y devuelven los hallazgos y el score. La reconciliación
// con la BD (abrir/resolver/ignorar) vive en lib/monitor/store.ts.
import type { SiteEnvironment } from "./schema";
import type { Severity, FindingCounts } from "./labels";
import {
  closestFix,
  compareVersions,
  inRange,
  isValidVersion,
  majorMinor,
  wpMinorDistance,
  type VersionRange,
} from "./version";

export type EvalComponent = {
  type: string; // core | plugin | theme
  slug: string;
  name: string;
  version: string;
  isActive: boolean;
  parentSlug: string | null;
  updateVersion: string | null;
  updateSeenAt: Date | null;
  testedUpTo: string | null;
  source: string;
};

export type EvalVuln = {
  externalId: string;
  componentType: string;
  slug: string;
  title: string;
  cve: string | null;
  cvssScore: number | null;
  cvssRating: string | null;
  ranges: VersionRange[];
  patched: boolean;
  patchedVersions: string[];
  referenceUrl: string | null;
};

export type EvalSoftware = {
  type: string;
  slug: string;
  inRepo: boolean;
  closed: boolean;
  closedReason: string | null;
  closedAt: Date | null;
  lastUpdated: Date | null;
  testedUpTo: string | null;
  latestVersion: string | null;
};

export type EvalEol = {
  product: string;
  cycle: string;
  latest: string | null;
  supportUntil: Date | null;
  eolAt: Date | null;
  isEol: boolean;
};

export type FindingDraft = {
  key: string;
  kind: "vulnerability" | "eol" | "abandoned" | "closed" | "outdated" | "config";
  severity: Severity;
  title: string;
  detail: string | null;
  componentType: string | null;
  componentSlug: string | null;
  componentName: string | null;
  installed: string | null;
  fixedIn: string | null;
  cvss: number | null;
  cve: string | null;
  referenceUrl: string | null;
};

const DAY = 86_400_000;
const LOWER: Record<Severity, Severity> = { critical: "high", high: "medium", medium: "low", low: "low", info: "info" };

export const swKey = (type: string, slug: string) => `${type}:${slug.toLowerCase()}`;

export function severityFromCvss(rating: string | null, score: number | null): Severity {
  const r = (rating ?? "").toLowerCase();
  if (r === "critical") return "critical";
  if (r === "high") return "high";
  if (r === "medium") return "medium";
  if (r === "low" || r === "none") return "low";
  if (score === null) return "medium"; // sin dato: no lo escondemos como "bajo"
  if (score >= 9) return "critical";
  if (score >= 7) return "high";
  if (score >= 4) return "medium";
  return "low";
}

const fmtDate = (d: Date) =>
  new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(d);

function draft(p: Partial<FindingDraft> & Pick<FindingDraft, "key" | "kind" | "severity" | "title">): FindingDraft {
  return {
    detail: null,
    componentType: null,
    componentSlug: null,
    componentName: null,
    installed: null,
    fixedIn: null,
    cvss: null,
    cve: null,
    referenceUrl: null,
    ...p,
  };
}

// Theme activo: el hijo y también su padre (la vulnerabilidad suele estar
// en el padre, pero el que figura como activo es el hijo).
export function activeSet(components: EvalComponent[]): Set<string> {
  const active = new Set<string>();
  for (const c of components) {
    if (!c.isActive) continue;
    active.add(swKey(c.type, c.slug));
    if (c.type === "theme" && c.parentSlug) active.add(swKey("theme", c.parentSlug));
  }
  return active;
}

export function vulnerabilityFindings(
  components: EvalComponent[],
  vulnsBySoftware: Map<string, EvalVuln[]>,
): FindingDraft[] {
  const out: FindingDraft[] = [];
  const active = activeSet(components);
  for (const c of components) {
    const list = vulnsBySoftware.get(swKey(c.type, c.slug)) ?? [];
    for (const v of list) {
      if (!v.ranges.some((r) => inRange(c.version, r))) continue;
      const isActive = c.type === "core" || active.has(swKey(c.type, c.slug));
      let severity = severityFromCvss(v.cvssRating, v.cvssScore);
      const fixedIn = closestFix(c.version, v.patchedVersions);
      const notes: string[] = [];
      if (!isActive) {
        // Desactivado sigue siendo explotable en varios escenarios: no se
        // ignora, pero baja un nivel para distinguirlo.
        severity = LOWER[severity];
        notes.push(
          c.type === "theme"
            ? "El theme no está activo, pero sus archivos siguen en el servidor: si no se usa, elimínalo."
            : "El plugin está desactivado, pero sus archivos siguen en el servidor y pueden ser explotables: si no se usa, desinstálalo.",
        );
      }
      if (!fixedIn) {
        notes.push(
          v.patched
            ? "Hay parche en otra rama: revisa la versión recomendada por el autor."
            : "Sin parche disponible: hay que desinstalar, reemplazar o mitigar (no basta con esperar un update).",
        );
      }
      out.push(
        draft({
          key: `vuln:${v.externalId}:${c.type}:${c.slug}`,
          kind: "vulnerability",
          severity,
          title: v.title,
          detail: notes.join(" ") || null,
          componentType: c.type,
          componentSlug: c.slug,
          componentName: c.name,
          installed: c.version,
          fixedIn,
          cvss: v.cvssScore,
          cve: v.cve,
          referenceUrl: v.referenceUrl,
        }),
      );
    }
  }
  return out;
}

function findCycle(eol: EvalEol[], product: string, version: string | null | undefined): EvalEol | null {
  if (!version) return null;
  const cycles = eol.filter((e) => e.product === product);
  const mm = majorMinor(version);
  const major = /^(\d+)/.exec(version)?.[1];
  return (
    cycles.find((e) => e.cycle === mm) ??
    // MySQL 8.4/9.x, MariaDB 10.6, etc.: también puede venir por major.
    cycles.find((e) => e.cycle === major) ??
    null
  );
}

function eolFinding(
  eol: EvalEol[],
  product: "php" | "mysql" | "mariadb",
  label: string,
  version: string,
  now: Date,
  eolSeverity: Severity,
): FindingDraft | null {
  const cycle = findCycle(eol, product, version);
  if (!cycle) return null;
  const eolPast = cycle.isEol || (cycle.eolAt !== null && cycle.eolAt.getTime() <= now.getTime());
  if (eolPast) {
    return draft({
      key: `eol:${product}`,
      kind: "eol",
      severity: eolSeverity,
      title: `${label} ${cycle.cycle} sin soporte de seguridad`,
      detail: `${cycle.eolAt ? `Dejó de recibir parches de seguridad el ${fmtDate(cycle.eolAt)}. ` : ""}Hay que migrar a una versión soportada.`,
      componentType: "core",
      componentSlug: product,
      componentName: label,
      installed: version,
    });
  }
  if (cycle.eolAt && cycle.eolAt.getTime() - now.getTime() < 90 * DAY) {
    return draft({
      key: `eol:${product}`,
      kind: "eol",
      severity: "medium",
      title: `${label} ${cycle.cycle} pierde el soporte de seguridad el ${fmtDate(cycle.eolAt)}`,
      detail: "Planifica la migración antes de esa fecha.",
      componentType: "core",
      componentSlug: product,
      componentName: label,
      installed: version,
    });
  }
  if (product === "php" && cycle.supportUntil && cycle.supportUntil.getTime() <= now.getTime()) {
    return draft({
      key: `eol:${product}`,
      kind: "eol",
      severity: "low",
      title: `${label} ${cycle.cycle} sin soporte activo (solo parches de seguridad)`,
      detail: cycle.eolAt ? `El soporte de seguridad termina el ${fmtDate(cycle.eolAt)}.` : null,
      componentType: "core",
      componentSlug: product,
      componentName: label,
      installed: version,
    });
  }
  return null;
}

export function obsolescenceFindings(
  env: SiteEnvironment,
  components: EvalComponent[],
  software: Map<string, EvalSoftware>,
  eol: EvalEol[],
  now: Date,
): FindingDraft[] {
  const out: FindingDraft[] = [];

  // PHP: "sin soporte de seguridad" es lo grave; "sin soporte activo", aviso.
  const php = eolFinding(eol, "php", "PHP", env.server.php, now, "critical");
  if (php) out.push(php);

  // MySQL / MariaDB (db_server_info dice "MariaDB" cuando corresponde).
  const dbRaw = env.server.db_version ?? "";
  if (isValidVersion(dbRaw)) {
    const isMaria = /mariadb/i.test(`${env.server.db_server ?? ""} ${dbRaw}`);
    const ver = (/(\d+\.\d+(?:\.\d+)?)/.exec(isMaria ? (env.server.db_server ?? dbRaw).replace(/^5\.5\.5-/, "") : dbRaw) ?? [])[1];
    if (ver) {
      const db = eolFinding(eol, isMaria ? "mariadb" : "mysql", isMaria ? "MariaDB" : "MySQL", ver, now, "high");
      if (db) out.push(db);
    }
  }

  // WordPress core: más de una versión menor atrás.
  const wp = env.core.version;
  const latestWp = latestWordPress(eol, env.core.update);
  if (latestWp && isValidVersion(wp) && compareVersions(latestWp, wp) > 0) {
    const dist = wpMinorDistance(wp, latestWp);
    const severity: Severity = dist >= 2 ? "high" : "medium";
    out.push(
      draft({
        key: "outdated:core",
        kind: "outdated",
        severity,
        title:
          dist >= 2
            ? `WordPress ${wp}: ${dist} versiones menores atrás (última ${latestWp})`
            : dist === 1
              ? `WordPress ${wp}: hay una versión menor nueva (${latestWp})`
              : `WordPress ${wp}: hay una actualización de mantención/seguridad (${latestWp})`,
        detail: dist === 0 ? "Las versiones de parche de WordPress suelen traer correcciones de seguridad." : null,
        componentType: "core",
        componentSlug: "wordpress",
        componentName: "WordPress",
        installed: wp,
        fixedIn: latestWp,
      }),
    );
  }

  for (const c of components) {
    if (c.type === "core") continue;
    const info = software.get(swKey(c.type, c.slug));
    if (!info) continue;
    const what = c.type === "theme" ? "theme" : "plugin";
    if (info.closed) {
      // Retirado del repositorio: siempre crítico (a veces es por seguridad).
      out.push(
        draft({
          key: `closed:${c.type}:${c.slug}`,
          kind: "closed",
          severity: "critical",
          title: `${c.name}: ${what} retirado del repositorio de WordPress`,
          detail: [
            info.closedReason ? `Motivo informado: ${info.closedReason}.` : null,
            info.closedAt ? `Cerrado el ${fmtDate(info.closedAt)}.` : null,
            "No recibirá más actualizaciones por el repositorio: reemplázalo.",
          ]
            .filter(Boolean)
            .join(" "),
          componentType: c.type,
          componentSlug: c.slug,
          componentName: c.name,
          installed: c.version,
        }),
      );
      continue;
    }
    if (info.inRepo && info.lastUpdated) {
      const months = (now.getTime() - info.lastUpdated.getTime()) / (30.44 * DAY);
      if (months > 12) {
        out.push(
          draft({
            key: `abandoned:${c.type}:${c.slug}`,
            kind: "abandoned",
            severity: months > 24 ? "critical" : "medium",
            title: `${c.name}: sin actualizaciones del autor hace ${Math.floor(months)} meses`,
            detail: `Última actualización en el repositorio: ${fmtDate(info.lastUpdated)}. Un ${what} abandonado no recibirá parches si aparece una vulnerabilidad.`,
            componentType: c.type,
            componentSlug: c.slug,
            componentName: c.name,
            installed: c.version,
          }),
        );
      }
    }
    const tested = info.testedUpTo ?? c.testedUpTo;
    if (c.type === "plugin" && tested && isValidVersion(wp) && wpMinorDistance(tested, wp) >= 3) {
      out.push(
        draft({
          key: `outdated:tested:${c.slug}`,
          kind: "outdated",
          severity: "low",
          title: `${c.name}: probado hasta WordPress ${tested} (el sitio usa ${majorMinor(wp)})`,
          detail: "El autor no declara compatibilidad con la versión instalada de WordPress.",
          componentType: c.type,
          componentSlug: c.slug,
          componentName: c.name,
          installed: c.version,
        }),
      );
    }
  }
  return out;
}

export function latestWordPress(eol: EvalEol[], siteOffered: string | null): string | null {
  const candidates = eol.filter((e) => e.product === "wordpress" && e.latest).map((e) => e.latest!);
  if (siteOffered) candidates.push(siteOffered);
  const valid = candidates.filter(isValidVersion);
  valid.sort(compareVersions);
  return valid.at(-1) ?? null;
}

export function configFindings(env: SiteEnvironment, now: Date): FindingDraft[] {
  const c = env.config;
  const out: FindingDraft[] = [];
  const add = (key: string, severity: Severity, title: string, detail: string | null = null) =>
    out.push(draft({ key: `config:${key}`, kind: "config", severity, title, detail }));

  if (c.wp_debug_display) {
    add("wp_debug_display", "high", "Errores de PHP visibles en pantalla (WP_DEBUG_DISPLAY)", "Expone rutas y detalles internos a cualquier visitante. Desactívalo en producción.");
  } else if (c.wp_debug) {
    add("wp_debug", "low", "WP_DEBUG activo en producción", c.wp_debug_log ? "Revisa que wp-content/debug.log no sea accesible públicamente." : null);
  }
  if (!c.disallow_file_edit && !c.disallow_file_mods) {
    add("file_edit", "low", "Editor de archivos de wp-admin habilitado", "Agrega define( 'DISALLOW_FILE_EDIT', true ); en wp-config.php.");
  }
  if (c.admin_username_exists) {
    add("admin_user", "medium", "Existe un usuario con el login «admin»", "Es el primer nombre que prueban los ataques de fuerza bruta.");
  }
  if (c.admin_count > 3) {
    add("admin_count", "low", `${c.admin_count} usuarios con rol administrador`, "Revisa si todos necesitan ese nivel de acceso.");
  }
  if (c.users_can_register) {
    const role = (c.default_role ?? "").toLowerCase();
    if (role === "administrator") add("registration", "critical", "Registro abierto con rol por defecto «administrator»", "Cualquiera puede crearse una cuenta de administrador.");
    else if (["editor", "shop_manager", "author"].includes(role)) add("registration", "high", `Registro abierto con rol por defecto «${role}»`, "Cualquiera puede crearse una cuenta con permisos de publicación.");
    else add("registration", "info", "Registro de usuarios abierto", role ? `Rol por defecto: ${role}.` : null);
  }
  if (c.xmlrpc_enabled) {
    add("xmlrpc", "low", "XML-RPC habilitado", "Si no se usa (Jetpack, apps móviles), conviene bloquearlo: se usa para fuerza bruta amplificada.");
  }
  if (!c.https) {
    add("https", "high", "El sitio no usa HTTPS");
  } else if (c.ssl.valid_to) {
    const days = Math.floor((Date.parse(c.ssl.valid_to) - now.getTime()) / DAY);
    if (days < 0) add("ssl", "critical", `Certificado SSL vencido hace ${-days} días`);
    else if (days < 7) add("ssl", "high", `Certificado SSL vence en ${days} días`);
    else if (days < 21) add("ssl", "medium", `Certificado SSL vence en ${days} días`, "Si es Let's Encrypt, revisa que la renovación automática esté funcionando.");
  } else if (c.ssl.checked && c.ssl.error) {
    add("ssl", "medium", "No se pudo verificar el certificado SSL", c.ssl.error);
  }
  const envType = (env.site.environment_type || "production").toLowerCase();
  if (envType !== "production" && c.blog_public) {
    add("indexable_dev", "medium", `Sitio de ${envType} indexable por buscadores`, "Un sitio de desarrollo expuesto suele tener configuraciones más débiles.");
  } else if (envType === "production" && !c.blog_public) {
    add("not_indexable", "low", "Sitio de producción marcado como no indexable", "Ajustes → Lectura → «Pedir a los motores de búsqueda que no indexen este sitio».");
  }
  const { db_version, db_version_expected } = env.core;
  if (db_version !== null && db_version_expected !== null && db_version < db_version_expected) {
    add("db_upgrade", "medium", "Actualización de base de datos de WordPress pendiente", "Entra a wp-admin para completarla.");
  }
  return out;
}

export function evaluateSite(input: {
  env: SiteEnvironment;
  components: EvalComponent[];
  vulns: Map<string, EvalVuln[]>;
  software: Map<string, EvalSoftware>;
  eol: EvalEol[];
  now: Date;
}): FindingDraft[] {
  const all = [
    ...vulnerabilityFindings(input.components, input.vulns),
    ...obsolescenceFindings(input.env, input.components, input.software, input.eol, input.now),
    ...configFindings(input.env, input.now),
  ];
  // Claves únicas (por si un feed trae el mismo id dos veces).
  const seen = new Map<string, FindingDraft>();
  for (const f of all) if (!seen.has(f.key)) seen.set(f.key, f);
  return [...seen.values()];
}

// ── Score de salud (0–100) ─────────────────────────────────────────────
// Ponderación inicial de la especificación: vulnerabilidades 40%, software
// fuera de soporte 25%, updates pendientes 20%, configuración 15%. Es
// para priorizar, NO para reportar: un crítico pinta el sitio de rojo
// aunque el score sea alto (lib/monitor/labels.ts → scoreTone).
const PENALTY: Record<"vuln" | "support" | "config", Record<Severity, number>> = {
  vuln: { critical: 40, high: 25, medium: 12, low: 5, info: 0 },
  support: { critical: 25, high: 15, medium: 8, low: 3, info: 0 },
  config: { critical: 15, high: 8, medium: 4, low: 2, info: 0 },
};

export function healthScore(
  findings: { kind: string; severity: Severity }[],
  pendingUpdates: { updateSeenAt: Date | null }[],
  now: Date,
): number {
  let vuln = 0;
  let support = 0;
  let config = 0;
  for (const f of findings) {
    if (f.kind === "vulnerability") vuln += PENALTY.vuln[f.severity];
    else if (f.kind === "config") config += PENALTY.config[f.severity];
    else support += PENALTY.support[f.severity];
  }
  let updates = 0;
  for (const u of pendingUpdates) {
    const days = u.updateSeenAt ? (now.getTime() - u.updateSeenAt.getTime()) / DAY : 0;
    updates += 2 + (days > 30 ? 2 : 0) + (days > 90 ? 3 : 0);
  }
  const total = Math.min(40, vuln) + Math.min(25, support) + Math.min(20, updates) + Math.min(15, config);
  return Math.max(0, Math.round(100 - total));
}

export function countFindings(findings: { severity: Severity }[]): FindingCounts {
  const c: FindingCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) if (f.severity !== "info") c[f.severity]++;
  return c;
}
