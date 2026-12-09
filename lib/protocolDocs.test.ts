import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { parseChecklist, parseProtocolItems, parseProtocols, protocolForItem } from "./protocolDocs";
import { itemApplies, launchBlockers, nextItemCode, roleIdForArea } from "./protocols";

const doc = (f: string) => readFileSync(path.join(__dirname, "..", "docs", f), "utf8");

describe("carga inicial desde docs/", () => {
  const protocols = parseProtocols(doc("protocolos.md"));
  const checklist = parseChecklist(doc("checklist-lanzamiento.md"));
  const p0 = parseProtocolItems(doc("protocolos-items-p0.md"));

  it("lee los 29 protocolos del mapa con su texto", () => {
    expect(protocols).toHaveLength(29);
    expect(protocols.filter((p) => p.priority === "P0")).toHaveLength(10);
    const seg = protocols.find((p) => p.code === "PRT-SEG")!;
    expect(seg.status).toBe("EN_CONSTRUCCION");
    expect(protocols.every((p) => p.body.length > 0)).toBe(true);
  });

  it("lee los 185 ítems del checklist, sin los candidatos", () => {
    expect(checklist).toHaveLength(185);
    expect(new Set(checklist.map((i) => i.code)).size).toBe(185);
    const gob1 = checklist.find((i) => i.code === "GOB-01")!;
    expect(gob1).toMatchObject({ area: "Coordinación", level: "B", moment: "Inicio", appliesTo: [] });
    expect(checklist.find((i) => i.code.startsWith("QA-"))!.section).toMatch(/^12A\. /);
  });

  it("lee ítems para los 10 P0", () => {
    expect([...p0.keys()].sort()).toEqual(protocols.filter((p) => p.priority === "P0").map((p) => p.code).sort());
    for (const items of p0.values()) expect(items.length).toBeGreaterThan(5);
  });

  it("enlaza cada ítem del checklist con su protocolo", () => {
    const ref = (code: string) => protocolForItem(checklist.find((i) => i.code === code)!, protocols);
    expect(ref("SEG-04")).toBe("PRT-CRE"); // rango gana al bloque SEG
    expect(ref("SEG-01")).toBe("PRT-SEG");
    expect(ref("DEV-07")).toBe("PRT-QA");
    const qa12b = checklist.find((i) => i.section.startsWith("12B."))!;
    expect(protocolForItem(qa12b, protocols)).toBe("PRT-UAT");
  });
});

describe("reglas de corrida", () => {
  const profile = { platform: "WP", ecommerce: false, migration: true, multilang: false };
  it("filtra por «Aplica a»", () => {
    expect(itemApplies([], profile)).toBe(true);
    expect(itemApplies(["WP", "MED"], profile)).toBe(true);
    expect(itemApplies(["SHOP"], profile)).toBe(false);
    expect(itemApplies(["WP", "MIG"], profile)).toBe(true);
    expect(itemApplies(["ECOM"], profile)).toBe(false);
    expect(itemApplies(["SHOP"], { ...profile, platform: null })).toBe(true);
  });
  it("bloquea con B abiertos e I sin excepción antes del Día 0", () => {
    const items = [
      { code: "a", level: "B", moment: "−1 sem", status: "EN_CURSO" },
      { code: "b", level: "B", moment: "Día 0", status: "PENDIENTE" },
      { code: "c", level: "I", moment: "−2 sem", status: "EXCEPCION" },
      { code: "d", level: "I", moment: "Inicio", status: "PENDIENTE" },
      { code: "e", level: "B", moment: "Inicio", status: "NO_APLICA" },
      { code: "f", level: "D", moment: "Inicio", status: "PENDIENTE" },
    ];
    expect(launchBlockers(items).map((i) => i.code)).toEqual(["a", "d"]);
  });
  it("asigna rol por área y numera ítems nuevos", () => {
    const roles = [{ id: "r1", name: "Coordinador de cuenta" }, { id: "r2", name: "Líder técnico" }];
    expect(roleIdForArea("Coordinación", roles)).toBe("r1");
    expect(roleIdForArea("Líder Técnico", roles)).toBe("r2");
    expect(roleIdForArea("Cliente", roles)).toBeNull();
    expect(nextItemCode(["01", "07", "GOB-12"])).toBe("13");
  });
});
