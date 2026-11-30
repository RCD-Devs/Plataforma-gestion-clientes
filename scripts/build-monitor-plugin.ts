// Empaqueta wordpress-plugin/rcd-monitor como .zip instalable:
//   npm run monitor:plugin  →  dist/rcd-monitor-<versión>.zip
// Es el mismo zip que se descarga desde RGC (/api/monitor/plugin). Antes de
// armarlo verifica que la versión del encabezado coincida con la constante
// RCD_MONITOR_VERSION y con el "Stable tag" del readme.
import fs from "fs";
import path from "path";
import { buildPluginZip, PLUGIN_DIR, PLUGIN_SLUG } from "../lib/monitor/zip";

const main = fs.readFileSync(path.join(PLUGIN_DIR, `${PLUGIN_SLUG}.php`), "utf8");
const readme = fs.readFileSync(path.join(PLUGIN_DIR, "readme.txt"), "utf8");
const header = /^\s*\*\s*Version:\s*(\S+)/m.exec(main)?.[1];
const constant = /define\(\s*'RCD_MONITOR_VERSION',\s*'([^']+)'\s*\)/.exec(main)?.[1];
const stable = /^Stable tag:\s*(\S+)/m.exec(readme)?.[1];

if (!header || header !== constant || header !== stable) {
  console.error(`Versiones distintas: encabezado ${header}, RCD_MONITOR_VERSION ${constant}, readme ${stable}. Alinéalas antes de empaquetar.`);
  process.exit(1);
}

const { zip, version, files } = buildPluginZip();
const outDir = path.join(process.cwd(), "dist");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `${PLUGIN_SLUG}-${version}.zip`);
fs.writeFileSync(out, zip);
console.log(`✓ ${path.relative(process.cwd(), out)} (${files} archivos, ${(zip.length / 1024).toFixed(1)} KB)`);
