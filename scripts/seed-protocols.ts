// Carga inicial de protocolos desde docs/ — corre en cada deploy vía
// prisma/seed.ts, pero solo crea los protocolos cuyo código todavía no
// existe: lo que se edite después en RGC nunca se pisa, y editar los docs
// no cambia lo ya cargado.
//  - PRT-LAN (checklist de lanzamiento): versión 1 publicada, lista para correr.
//  - Los 29 de protocolos.md: versión 1 en borrador, con el texto del
//    protocolo y, en los P0, los ítems de protocolos-items-p0.md. Cada dueño
//    la revisa y la publica.
import { existsSync, readFileSync } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { parseChecklist, parseProtocolItems, parseProtocols, protocolForItem, type DocItem } from "../lib/protocolDocs";
import { roleIdForArea } from "../lib/protocols";

const prisma = new PrismaClient();
const doc = (f: string) => readFileSync(path.join(__dirname, "..", "docs", f), "utf8");

const LAN_BODY = `Checklist previo al lanzamiento de un sitio. Se corre una vez por proyecto, idealmente al confirmar la cubicación, y se cierra después del lanzamiento con los ítems «Post».

**Nivel.** **B** (bloqueante): sin esto no se lanza; en los ítems «Post», sin esto no se cierra el proyecto. **I** (importante): solo se lanza sin esto con una excepción aprobada por el líder del proyecto, con motivo y fecha comprometida; en los ítems SEG la aprueba el dueño de PRT-SEG. **D** (deseable): no frena el lanzamiento.

**Momento.** Hasta cuándo tiene que estar cumplido el ítem, contado desde la fecha de lanzamiento del proyecto: Inicio, −4 sem, −2 sem, −1 sem, −3 días, Día 0 y Post.

**Aplica a.** Vacío: todos los proyectos. WP: WordPress. SHOP: Shopify. MED: a medida o headless. ECOM: venta en línea. MIG: reemplaza un sitio. MULTI: más de un idioma o país.

**Evidencia.** Una captura vale solo si muestra la fecha, la URL o el ambiente y quién la tomó.

El detalle está en docs/checklist-lanzamiento.md.`;

export async function seedProtocols(client: PrismaClient = prisma) {
  // Sin los docs (p. ej. si algún día se mueven) no se cae el deploy: solo no carga nada.
  if (!existsSync(path.join(__dirname, "..", "docs", "protocolos.md"))) {
    console.warn("seed-protocols: no están los docs, se omite la carga inicial");
    return;
  }
  const existing = new Set((await client.protocol.findMany({ select: { code: true } })).map((p) => p.code));
  const roles = await client.role.findMany({ where: { archivedAt: null }, select: { id: true, name: true } });
  const protocols = parseProtocols(doc("protocolos.md"));
  const p0Items = parseProtocolItems(doc("protocolos-items-p0.md"));

  const create = async (
    p: { code: string; title: string; status: string; priority: string; area: string; body: string },
    items: DocItem[],
    published: boolean,
  ) => {
    if (existing.has(p.code)) return;
    await client.protocol.create({
      data: {
        code: p.code,
        title: p.title,
        status: p.status,
        priority: p.priority,
        area: p.area,
        versions: {
          create: {
            version: 1,
            body: p.body,
            changelog: "Carga inicial desde docs/.",
            publishedAt: published ? new Date() : null,
            publishedByName: published ? "Carga inicial" : null,
            items: {
              create: items.map((i, idx) => ({
                code: i.code,
                section: i.section,
                text: i.text,
                area: i.area,
                roleId: roleIdForArea(i.area, roles),
                evidence: i.evidence,
                sortOrder: idx,
                level: i.level ?? null,
                moment: i.moment ?? null,
                appliesTo: i.appliesTo ?? [],
                refCode: i.refCode ?? null,
              })),
            },
          },
        },
      },
    });
    console.log(`protocolo ${p.code} creado (${items.length} ítems)`);
  };

  const checklist = parseChecklist(doc("checklist-lanzamiento.md")).map((i) => ({
    ...i,
    refCode: protocolForItem(i, protocols),
  }));
  await create(
    {
      code: "PRT-LAN",
      title: "Checklist de lanzamiento de sitios",
      status: "VIGENTE",
      priority: "P0",
      area: "Coordinación",
      body: LAN_BODY,
    },
    checklist,
    true,
  );
  for (const p of protocols) await create(p, p0Items.get(p.code) ?? [], false);
}

if (require.main === module) {
  seedProtocols()
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
      console.error(err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
