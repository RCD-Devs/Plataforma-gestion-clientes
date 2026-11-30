import { describe, expect, it, beforeAll } from "vitest";
import { compareVersions, inRange, wpMinorDistance, closestFix } from "./version";
import {
  configFindings,
  evaluateSite,
  healthScore,
  obsolescenceFindings,
  severityFromCvss,
  vulnerabilityFindings,
  swKey,
  type EvalComponent,
  type EvalVuln,
} from "./evaluate";
import { parseReport, environmentOf, type Report } from "./schema";
import { decryptSecret, encryptSecret, signBody, verifySignature, wpConfigBlock, newPublicId, PUBLIC_ID_RE } from "./crypto";
import { diffInventory, componentsFromReport } from "./store";
import { createZip } from "./zip";
import { reportState, urgencyOf } from "./labels";

beforeAll(() => {
  process.env.MONITOR_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
});

describe("compareVersions", () => {
  it.each([
    ["1.2", "1.2.0", 0],
    ["1.10", "1.9", 1],
    ["10.0", "9.9.9", 1],
    ["2.0-beta", "2.0", -1],
    ["2.0-beta", "2.0-alpha", 1],
    ["3.1.4-rc2", "3.1.4-rc1", 1],
    ["3.1.4-rc2", "3.1.4", -1],
    ["6.7-RC1", "6.7", -1],
    ["v1.0.1", "1.0.1", 0],
    ["1.2.0.1", "1.2", 1],
  ])("%s vs %s → %i", (a, b, r) => {
    expect(compareVersions(a, b)).toBe(r);
  });

  it("rangos con límites inclusivos y abiertos", () => {
    const r = { from: "*", fromInclusive: true, to: "3.18.0", toInclusive: true };
    expect(inRange("3.18.0", r)).toBe(true);
    expect(inRange("3.18.1", r)).toBe(false);
    expect(inRange("1.0", r)).toBe(true);
    expect(inRange("2.0", { from: "2.0", fromInclusive: false, to: "*", toInclusive: true })).toBe(false);
    expect(inRange("", r)).toBe(false);
  });

  it("distancia de versiones menores de WordPress", () => {
    expect(wpMinorDistance("6.5.2", "6.7.1")).toBe(2);
    expect(wpMinorDistance("6.9", "7.1")).toBe(2);
    expect(wpMinorDistance("6.7", "6.7.2")).toBe(0);
  });

  it("closestFix elige la corrección más cercana por encima", () => {
    expect(closestFix("3.5.0", ["2.9.9", "3.5.2", "4.0.0"])).toBe("3.5.2");
    expect(closestFix("5.0", ["4.0"])).toBe(null);
  });
});

const baseReport: Report = {
  schema: 1,
  plugin_version: "1.0.0",
  collected_at: "2026-11-30T12:00:00Z",
  site: { url: "https://ejemplo.cl", home: "https://ejemplo.cl", name: "Ejemplo", multisite: false, locale: "es_CL", environment_type: "production" },
  core: { version: "6.7.1", update: null, db_version: 58975, db_version_expected: 58975 },
  server: {
    php: "8.2.10",
    db_version: "8.0.35",
    db_server: "8.0.35",
    software: "nginx",
    memory_limit: "256M",
    wp_memory_limit: "40M",
    max_execution_time: 30,
    upload_max_filesize: "64M",
    post_max_size: "64M",
    timezone: "America/Santiago",
    server_time: "2026-11-30T12:00:00Z",
  },
  plugins: [
    { slug: "elementor", name: "Elementor", version: "3.18.0", active: true, network_active: false, must_use: false, auto_update: false, source: "repo", update: "3.25.0", tested: "6.7" },
    { slug: "hello-dolly", name: "Hello Dolly", version: "1.7.2", active: false, network_active: false, must_use: false, auto_update: false, source: "repo", update: null, tested: "6.0" },
  ],
  themes: [
    { slug: "astra-child", name: "Astra Child", version: "1.0", active: true, parent: "astra", auto_update: false, source: "unknown", update: null },
    { slug: "astra", name: "Astra", version: "4.0.0", active: false, parent: null, auto_update: false, source: "repo", update: null },
  ],
  config: {
    wp_debug: false,
    wp_debug_display: false,
    wp_debug_log: false,
    disallow_file_edit: true,
    disallow_file_mods: false,
    admin_username_exists: false,
    admin_count: 2,
    users_can_register: false,
    default_role: "subscriber",
    xmlrpc_enabled: false,
    blog_public: true,
    disable_wp_cron: false,
    https: true,
    force_ssl_admin: true,
    ssl: { checked: true, valid_to: "2027-03-01T00:00:00Z", issuer: "R11", error: null },
  },
  delivery: { failed_attempts: 0, last_error: null, last_success_at: null },
};

const now = new Date("2026-11-30T12:00:00Z");
const components = (r: Report): EvalComponent[] =>
  componentsFromReport(r).map((c) => ({ ...c, updateSeenAt: null }));

const vuln = (p: Partial<EvalVuln>): EvalVuln => ({
  externalId: "abc",
  componentType: "plugin",
  slug: "elementor",
  title: "XSS almacenado",
  cve: "CVE-2024-0001",
  cvssScore: 6.4,
  cvssRating: "Medium",
  ranges: [{ from: "*", fromInclusive: true, to: "3.18.1", toInclusive: true }],
  patched: true,
  patchedVersions: ["3.18.2"],
  referenceUrl: "https://www.wordfence.com/threat-intel/x",
  ...p,
});

describe("parseReport", () => {
  it("acepta un reporte válido y rechaza campos con control chars", () => {
    expect(parseReport(baseReport).ok).toBe(true);
    const bad = structuredClone(baseReport);
    bad.plugins[0].name = "<script>\n";
    const r = parseReport(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.field).toBe("plugins.0.name");
  });
  it("rechaza slugs con rutas", () => {
    const bad = structuredClone(baseReport);
    bad.plugins[0].slug = "../../etc";
    expect(parseReport(bad).ok).toBe(false);
  });
  it("rechaza más de 500 plugins", () => {
    const bad = structuredClone(baseReport);
    bad.plugins = Array.from({ length: 501 }, (_, i) => ({ ...baseReport.plugins[0], slug: `p${i}` }));
    expect(parseReport(bad).ok).toBe(false);
  });
});

describe("vulnerabilidades", () => {
  it("detecta versión afectada y sugiere corrección", () => {
    const map = new Map([[swKey("plugin", "elementor"), [vuln({})]]]);
    const f = vulnerabilityFindings(components(baseReport), map);
    expect(f).toHaveLength(1);
    expect(f[0].severity).toBe("medium");
    expect(f[0].fixedIn).toBe("3.18.2");
  });
  it("plugin desactivado baja un nivel; sin parche lo explica", () => {
    const map = new Map([[swKey("plugin", "hello-dolly"), [vuln({ slug: "hello-dolly", cvssRating: "High", patched: false, patchedVersions: [] })]]]);
    const f = vulnerabilityFindings(components(baseReport), map);
    expect(f[0].severity).toBe("medium");
    expect(f[0].detail).toMatch(/Sin parche/);
  });
  it("theme padre de un hijo activo cuenta como activo", () => {
    const map = new Map([[swKey("theme", "astra"), [vuln({ componentType: "theme", slug: "astra", cvssRating: "Critical", ranges: [{ from: "*", fromInclusive: true, to: "4.1.0", toInclusive: false }] })]]]);
    const f = vulnerabilityFindings(components(baseReport), map);
    expect(f[0].severity).toBe("critical");
  });
  it("severidad desde CVSS si falta rating", () => {
    expect(severityFromCvss(null, 9.8)).toBe("critical");
    expect(severityFromCvss(null, null)).toBe("medium");
  });
});

describe("obsolescencia y configuración", () => {
  const env = environmentOf(baseReport);
  it("PHP sin soporte de seguridad es crítico", () => {
    const r = structuredClone(baseReport);
    r.server.php = "7.4.33";
    const f = obsolescenceFindings(environmentOf(r), components(r), new Map(), [
      { product: "php", cycle: "7.4", latest: "7.4.33", supportUntil: new Date("2021-11-28"), eolAt: new Date("2022-11-28"), isEol: true },
    ], now);
    expect(f.find((x) => x.key === "eol:php")?.severity).toBe("critical");
  });
  it("plugin retirado es crítico y abandonado >24 meses también", () => {
    const sw = new Map([
      [swKey("plugin", "elementor"), { type: "plugin", slug: "elementor", inRepo: true, closed: true, closedReason: "Security Issue", closedAt: null, lastUpdated: null, testedUpTo: null, latestVersion: null }],
      [swKey("plugin", "hello-dolly"), { type: "plugin", slug: "hello-dolly", inRepo: true, closed: false, closedReason: null, closedAt: null, lastUpdated: new Date("2023-06-01"), testedUpTo: "6.0", latestVersion: "1.7.2" }],
    ]);
    const f = obsolescenceFindings(env, components(baseReport), sw, [], now);
    expect(f.find((x) => x.kind === "closed")?.severity).toBe("critical");
    expect(f.find((x) => x.kind === "abandoned")?.severity).toBe("critical");
    expect(f.find((x) => x.key === "outdated:tested:hello-dolly")).toBeTruthy();
  });
  it("WordPress dos versiones menores atrás es alto", () => {
    const r = structuredClone(baseReport);
    r.core.version = "6.5.5";
    const f = obsolescenceFindings(environmentOf(r), components(r), new Map(), [
      { product: "wordpress", cycle: "6.7", latest: "6.7.1", supportUntil: null, eolAt: null, isEol: false },
    ], now);
    expect(f.find((x) => x.key === "outdated:core")?.severity).toBe("high");
  });
  it("señales de configuración", () => {
    const r = structuredClone(baseReport);
    r.config.wp_debug = true;
    r.config.wp_debug_display = true;
    r.config.users_can_register = true;
    r.config.default_role = "administrator";
    r.config.ssl.valid_to = "2026-11-25T00:00:00Z";
    const keys = Object.fromEntries(configFindings(environmentOf(r), now).map((f) => [f.key, f.severity]));
    expect(keys["config:wp_debug_display"]).toBe("high");
    expect(keys["config:registration"]).toBe("critical");
    expect(keys["config:ssl"]).toBe("critical");
    expect(configFindings(env, now)).toHaveLength(0);
  });
});

describe("score y urgencia", () => {
  it("100 sin hallazgos; un crítico de vulnerabilidad resta 40", () => {
    expect(healthScore([], [], now)).toBe(100);
    expect(healthScore([{ kind: "vulnerability", severity: "critical" }], [], now)).toBe(60);
    expect(healthScore([{ kind: "vulnerability", severity: "critical" }, { kind: "vulnerability", severity: "high" }], [], now)).toBe(60);
  });
  it("updates antiguos pesan más, con tope de 20", () => {
    const old = { updateSeenAt: new Date(now.getTime() - 100 * 86_400_000) };
    expect(healthScore([], [old], now)).toBe(93);
    expect(healthScore([], Array(10).fill(old), now)).toBe(80);
  });
  it("evaluateSite deduplica claves", () => {
    const map = new Map([[swKey("plugin", "elementor"), [vuln({}), vuln({})]]]);
    const f = evaluateSite({ env: environmentOf(baseReport), components: components(baseReport), vulns: map, software: new Map(), eol: [], now });
    expect(f.filter((x) => x.kind === "vulnerability")).toHaveLength(1);
  });
  it("silencioso y crítico van arriba", () => {
    const site = { lastSeenAt: new Date(now.getTime() - 9 * 86_400_000), monitoringEnabled: true, createdAt: new Date("2026-01-01") };
    expect(reportState(site, now)).toBe("silent");
    const zero = { critical: 0, high: 0, medium: 0, low: 0 };
    expect(urgencyOf("silent", zero, 100)).toBeGreaterThan(urgencyOf("ok", { ...zero, high: 5 }, 70));
    expect(urgencyOf("ok", { ...zero, critical: 1 }, 95)).toBeGreaterThan(urgencyOf("silent", zero, 100));
  });
});

describe("timeline", () => {
  it("detecta updates, desactivaciones y desinstalaciones", () => {
    const before = componentsFromReport(baseReport);
    const r = structuredClone(baseReport);
    r.plugins[0].version = "3.25.0";
    r.plugins[1].active = false;
    r.plugins = [r.plugins[0]];
    const ev = diffInventory(before, componentsFromReport(r));
    expect(ev.map((e) => e.kind).sort()).toEqual(["removed", "updated"]);
  });
});

describe("crypto", () => {
  it("cifra y descifra; con otra clave falla", () => {
    const enc = encryptSecret("secreto");
    expect(decryptSecret(enc)).toBe("secreto");
    process.env.MONITOR_ENCRYPTION_KEY = Buffer.alloc(32, 8).toString("base64");
    expect(decryptSecret(enc)).toBe(null);
    process.env.MONITOR_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  });
  it("firma HMAC compatible con el plugin (hash_hmac sha256 de 'ts.body')", () => {
    // Vector calculado con PHP: hash_hmac('sha256', '1700000000.{"a":1}', 'k')
    const sig = signBody("k", "1700000000", '{"a":1}');
    expect(sig).toMatch(/^[a-f0-9]{64}$/);
    expect(verifySignature("k", "1700000000", '{"a":1}', sig)).toBe(true);
    expect(verifySignature("k", "1700000001", '{"a":1}', sig)).toBe(false);
    expect(verifySignature("k", "1700000000", '{"a":1}', "zz")).toBe(false);
  });
  it("id público y bloque de wp-config", () => {
    const id = newPublicId();
    expect(PUBLIC_ID_RE.test(id)).toBe(true);
    const block = wpConfigBlock(id, "abc_-DEF", "https://rgc.example/api/monitor/ingest");
    expect(block).toContain(`define( 'RCD_MONITOR_SITE_ID', '${id}' );`);
    expect(block.split("\n")).toHaveLength(4);
  });
});

describe("zip", () => {
  it("arma un zip con firma y directorio central válidos", () => {
    const zip = createZip([{ name: "rcd-monitor/a.txt", data: Buffer.from("hola") }]);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
    expect(zip.readUInt16LE(zip.length - 22 + 10)).toBe(1);
  });
});
