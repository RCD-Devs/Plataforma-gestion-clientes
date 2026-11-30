// Comparación de versiones al estilo de PHP version_compare(), que es lo
// que usan WordPress y los feeds de vulnerabilidades. Comparar strings no
// sirve ("10.0" < "9.0" como texto). Soporta 1.2, 1.2.0, 1.2.0.1,
// 2.0-beta, 3.1.4-rc2, 6.7-RC1, v1.0.
//
// Reglas de PHP: se separa en partes numéricas y de texto; "1.2" y
// "1.2.0" se tratan como iguales (a diferencia de PHP, que los distingue:
// para rangos de vulnerabilidades eso generaba falsos positivos); los
// sufijos ordenan dev < alpha = a < beta = b < RC = rc < # < pl = p.

const SPECIAL: Record<string, number> = {
  dev: 0,
  alpha: 1,
  a: 1,
  beta: 2,
  b: 2,
  rc: 3,
  "#": 4, // número
  pl: 5,
  p: 5,
};

type Part = { num: number } | { word: number };

function tokenize(version: string): Part[] {
  const v = version
    .trim()
    .toLowerCase()
    .replace(/^v(?=\d)/, "")
    .replace(/[-_+]/g, ".")
    // Inserta punto entre número y letra: 1rc2 → 1.rc.2
    .replace(/(\d)([a-z])/g, "$1.$2")
    .replace(/([a-z])(\d)/g, "$1.$2");
  const parts: Part[] = [];
  for (const raw of v.split(".")) {
    if (raw === "") continue;
    if (/^\d+$/.test(raw)) parts.push({ num: parseInt(raw, 10) });
    else parts.push({ word: SPECIAL[raw] ?? -1 });
  }
  return parts;
}

function rank(p: Part | undefined): [number, number] {
  // Parte ausente: equivale a ".0" frente a números y queda por encima
  // de un sufijo pre-release (1.0 > 1.0-beta) pero bajo "pl" (1.0 < 1.0pl1).
  if (p === undefined) return [SPECIAL["#"], 0];
  if ("num" in p) return [SPECIAL["#"], p.num];
  return [p.word, 0];
}

export function compareVersions(a: string, b: string): number {
  const pa = tokenize(a);
  const pb = tokenize(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const [ka, va] = rank(pa[i]);
    const [kb, vb] = rank(pb[i]);
    if (ka !== kb) return ka < kb ? -1 : 1;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
}

export function isValidVersion(v: string | null | undefined): v is string {
  return !!v && /\d/.test(v);
}

export type VersionRange = {
  from: string; // "*" = sin límite inferior
  fromInclusive: boolean;
  to: string; // "*" = sin límite superior
  toInclusive: boolean;
};

export function inRange(version: string, r: VersionRange): boolean {
  if (!isValidVersion(version)) return false;
  if (r.from !== "*" && r.from !== "") {
    const c = compareVersions(version, r.from);
    if (c < 0 || (c === 0 && !r.fromInclusive)) return false;
  }
  if (r.to !== "*" && r.to !== "") {
    const c = compareVersions(version, r.to);
    if (c > 0 || (c === 0 && !r.toInclusive)) return false;
  }
  return true;
}

// "6.7.1" → "6.7"; "8.2.10" → "8.2". Para comparar ciclos (PHP 8.2, WP 6.7).
export function majorMinor(version: string): string | null {
  const m = /^(\d+)\.(\d+)/.exec(version.trim().replace(/^v/i, ""));
  return m ? `${m[1]}.${m[2]}` : null;
}

// Cuántas versiones menores separan a `older` de `newer` en la numeración
// de WordPress (x.0 … x.9, luego (x+1).0): 6.5 → 6.7 = 2; 6.9 → 7.1 = 2.
export function wpMinorDistance(older: string, newer: string): number {
  const a = majorMinor(older);
  const b = majorMinor(newer);
  if (!a || !b) return 0;
  const [am, an] = a.split(".").map(Number);
  const [bm, bn] = b.split(".").map(Number);
  return bm * 10 + bn - (am * 10 + an);
}

// Versión mínima de corrección por encima de la instalada (si hay varias
// ramas parchadas, la más cercana sirve como sugerencia).
export function closestFix(installed: string, patched: string[]): string | null {
  const above = patched.filter((p) => isValidVersion(p) && compareVersions(p, installed) > 0);
  above.sort(compareVersions);
  return above[0] ?? null;
}
