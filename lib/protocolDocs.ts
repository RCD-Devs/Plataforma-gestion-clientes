// Lee docs/protocolos.md, docs/protocolos-items-p0.md y
// docs/checklist-lanzamiento.md para la carga inicial de protocolos
// (scripts/seed-protocols.ts). Puro: recibe el texto, no toca archivos.

export type DocItem = {
  code: string;
  section: string;
  text: string;
  area: string;
  evidence: string;
  level?: string;
  moment?: string;
  appliesTo?: string[];
  refCode?: string;
};

export type DocProtocol = {
  code: string;
  title: string;
  status: string;
  priority: string;
  area: string;
  blocks: string; // columna «Bloques del checklist» del mapa
  body: string;
};

const STATUS_BY_LABEL: Record<string, string> = {
  "por crear": "POR_CREAR",
  "en construcción": "EN_CONSTRUCCION",
  vigente: "VIGENTE",
  obsoleto: "OBSOLETO",
};

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
const plain = (s: string) => s.replace(/\*\*/g, "").replace(/`/g, "").trim();

export function parseProtocols(md: string): DocProtocol[] {
  const lines = md.split(/\r?\n/);
  const bodies = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of lines) {
    const head = line.match(/^#### `(PRT-[A-Z-]+)`/);
    if (head) {
      current = [];
      bodies.set(head[1], current);
      continue;
    }
    if (/^#{1,4} /.test(line)) current = null;
    else if (current) current.push(line);
  }
  const out: DocProtocol[] = [];
  for (const line of lines) {
    const c = cells(line);
    const m = c[0]?.match(/^`(PRT-[A-Z-]+)`$/);
    if (!m || c.length < 6) continue;
    out.push({
      code: m[1],
      title: plain(c[1]),
      status: STATUS_BY_LABEL[plain(c[2]).toLowerCase()] ?? "POR_CREAR",
      priority: plain(c[3]),
      area: plain(c[4]),
      blocks: c[5],
      body: (bodies.get(m[1]) ?? []).join("\n").trim(),
    });
  }
  return out;
}

// docs/protocolos-items-p0.md: «## `PRT-XX`» y una tabla Código | Sección | Ítem | Rol | Evidencia.
export function parseProtocolItems(md: string): Map<string, DocItem[]> {
  const out = new Map<string, DocItem[]>();
  let items: DocItem[] | null = null;
  for (const line of md.split(/\r?\n/)) {
    const head = line.match(/^## `(PRT-[A-Z-]+)`/);
    if (head) {
      items = [];
      out.set(head[1], items);
      continue;
    }
    if (!items || !line.startsWith("|")) continue;
    const [code, section, text, area, evidence] = cells(line);
    if (!/^\d+$/.test(code)) continue; // encabezado o separador
    items.push({ code, section, text, area, evidence: evidence ?? "" });
  }
  return out;
}

// docs/checklist-lanzamiento.md: solo las tablas de los bloques numerados
// («## 1. GOB — …» hasta «## 15. POS — …»), no los ítems candidatos.
export function parseChecklist(md: string): DocItem[] {
  const out: DocItem[] = [];
  let section: string | null = null;
  for (const line of md.split(/\r?\n/)) {
    if (line.startsWith("## ")) {
      section = /^## \d+[AB]?\. /.test(line) ? line.slice(3).trim() : null;
      continue;
    }
    if (!section || !line.startsWith("|")) continue;
    const [code, text, area, applies, level, moment, evidence] = cells(line);
    if (!/^[A-Z]+-\d+$/.test(code)) continue;
    out.push({
      code,
      section,
      text,
      area,
      evidence: evidence ?? "",
      level: level || undefined,
      moment: moment || undefined,
      appliesTo: applies.match(/[A-Z]+/g) ?? [],
    });
  }
  return out;
}

// Qué protocolo respalda cada ítem del checklist, según la columna
// «Bloques del checklist» del mapa: un ID exacto gana a un rango
// («SEG-03 a SEG-05»), y un rango a un bloque entero («SEG», «QA 12A»).
export function protocolForItem(item: DocItem, protocols: DocProtocol[]): string | undefined {
  const [prefix, n] = [item.code.split("-")[0], Number(item.code.split("-")[1])];
  let best: { code: string; rank: number } | undefined;
  for (const p of protocols) {
    for (const raw of p.blocks.split(",")) {
      const tok = plain(raw);
      let rank = 0;
      const range = tok.match(/^([A-Z]+)-(\d+) a ([A-Z]+)-(\d+)$/);
      const block = tok.match(/^([A-Z]+)(?: (\d+[AB]))?$/);
      if (tok === item.code) rank = 3;
      else if (range && range[1] === prefix && n >= Number(range[2]) && n <= Number(range[4])) rank = 2;
      else if (block && block[1] === prefix && (!block[2] || item.section.startsWith(block[2] + "."))) rank = 1;
      if (rank && (!best || rank > best.rank)) best = { code: p.code, rank };
    }
  }
  return best?.code;
}
