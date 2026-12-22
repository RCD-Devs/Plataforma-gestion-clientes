import { describe, expect, it } from "vitest";
import { computeLedger, cycleGrants } from "./hoursLedger";

// Caso Habitat: 280h/mes, uso jun 52.8, jul 85.5, ago 58, sep 24.
const d = (s: string) => new Date(`${s}T12:00:00`);
const client = (carryoverMonths: number) => ({
  id: "h",
  contractedHours: 280,
  cycleMonths: 1,
  carryoverMonths,
  cycleStartDate: d("2026-06-01"),
  createdAt: d("2026-06-01"),
});
const timeEntries = [
  { hours: 52.8, date: d("2026-06-15") },
  { hours: 85.5, date: d("2026-07-15") },
  { hours: 58, date: d("2026-08-15") },
  { hours: 24, date: d("2026-09-15") },
];
const ledger = (carry: number) => {
  const asOf = d("2026-09-24");
  return computeLedger({ grants: cycleGrants(client(carry), asOf), adjustments: [], timeEntries, asOf });
};

describe("arrastre de horas sobrantes", () => {
  it("1 mes: sobrante de agosto + saldo de septiembre", () => {
    expect(ledger(1).available).toBeCloseTo(222 + 256);
  });
  it("2 meses: suma también el sobrante de julio", () => {
    expect(ledger(2).available).toBeCloseTo(194.5 + 222 + 256);
  });
  it("0 meses: solo el ciclo vigente", () => {
    expect(ledger(0).available).toBeCloseTo(256);
  });
  it("el exceso de un mes toma del arrastre, no genera extra", () => {
    const asOf = d("2026-07-24");
    const l = computeLedger({
      grants: cycleGrants(client(1), asOf),
      adjustments: [],
      timeEntries: [{ hours: 100, date: d("2026-06-10") }, { hours: 300, date: d("2026-07-10") }],
      asOf,
    });
    expect(l.currentExtra).toBe(0);
    expect(l.available).toBeCloseTo(160); // 180 de junio - 20 de exceso de julio
  });
});

describe("horas extra por ciclo", () => {
  const extraOf = (cycles: { start: Date; extra: number }[], month: number) =>
    cycles.find((c) => c.start.getMonth() === month)!.extra;

  it("el exceso de un ciclo anterior queda en su historial, no en el vigente", () => {
    const asOf = d("2026-08-20");
    const l = computeLedger({
      grants: cycleGrants(client(0), asOf),
      adjustments: [],
      timeEntries: [{ hours: 300, date: d("2026-06-10") }, { hours: 10, date: d("2026-08-05") }],
      asOf,
    });
    expect(extraOf(l.cycles, 5)).toBeCloseTo(20);
    expect(l.currentExtra).toBe(0);
  });

  it("el exceso del ciclo vigente es el que se informa como actual", () => {
    const asOf = d("2026-07-20");
    const l = computeLedger({
      grants: cycleGrants(client(0), asOf),
      adjustments: [],
      timeEntries: [{ hours: 290, date: d("2026-07-05") }],
      asOf,
    });
    expect(l.currentExtra).toBeCloseTo(10);
  });

  it("lo registrado antes del inicio del contrato no es extra ni consume bolsa", () => {
    const asOf = d("2026-06-20");
    const l = computeLedger({
      grants: cycleGrants(client(0), asOf),
      adjustments: [],
      timeEntries: [{ hours: 500, date: d("2026-05-10") }, { hours: 30, date: d("2026-06-10") }],
      asOf,
    });
    expect(l.currentExtra).toBe(0);
    expect(l.cycles.every((c) => c.extra === 0)).toBe(true);
    expect(l.available).toBeCloseTo(250);
  });

  it("un ajuste positivo cargado después regulariza el exceso de su mismo ciclo", () => {
    const asOf = d("2026-07-25");
    const l = computeLedger({
      grants: cycleGrants(client(0), asOf),
      adjustments: [{ hours: 15, createdAt: d("2026-07-20") }],
      timeEntries: [{ hours: 290, date: d("2026-07-05") }],
      asOf,
    });
    expect(l.currentExtra).toBe(0);
    expect(l.available).toBeCloseTo(5);
  });

  it("un ajuste positivo no reescribe el exceso de un ciclo anterior", () => {
    const asOf = d("2026-07-25");
    const l = computeLedger({
      grants: cycleGrants(client(0), asOf),
      adjustments: [{ hours: 15, createdAt: d("2026-07-20") }],
      timeEntries: [{ hours: 290, date: d("2026-06-10") }],
      asOf,
    });
    expect(extraOf(l.cycles, 5)).toBeCloseTo(10);
    expect(l.available).toBeCloseTo(280 + 15);
  });

  it("los ajustes manuales se usan después del arrastre que vence", () => {
    const asOf = d("2026-08-05");
    const l = computeLedger({
      grants: cycleGrants(client(1), asOf),
      adjustments: [{ hours: 10, createdAt: d("2026-05-15") }],
      timeEntries: [{ hours: 270, date: d("2026-06-10") }, { hours: 285, date: d("2026-07-10") }],
      asOf,
    });
    // El exceso de julio (5h) sale del sobrante de junio, que vence el 1/8;
    // el ajuste queda entero. Hoy: agosto (280) + ajuste (10).
    expect(l.available).toBeCloseTo(280 + 10);
    expect(l.currentExtra).toBe(0);
  });

  it("cliente sin bolsa no tiene horas extra", () => {
    const asOf = d("2026-07-25");
    const l = computeLedger({
      grants: cycleGrants({ ...client(0), contractedHours: 0 }, asOf),
      adjustments: [],
      timeEntries: [{ hours: 40, date: d("2026-07-10") }],
      asOf,
    });
    expect(l.currentExtra).toBe(0);
    expect(l.cycles).toHaveLength(0);
  });
});

describe("ajustes manuales", () => {
  it("positivo suma y negativo resta del saldo", () => {
    const asOf = d("2026-09-24");
    const l = computeLedger({
      grants: cycleGrants(client(0), asOf),
      adjustments: [
        { hours: 10, createdAt: d("2026-09-02") },
        { hours: -5, createdAt: d("2026-09-03") },
      ],
      timeEntries,
      asOf,
    });
    expect(l.available).toBeCloseTo(256 + 10 - 5);
  });
});

describe("historial por ciclo", () => {
  it("separa lo registrado en cada mes del sobrante que sigue vivo", () => {
    const { cycles } = ledger(3);
    const sep = cycles.at(-1)!;
    expect(sep.logged).toBeCloseTo(24);
    expect(sep.remaining).toBeCloseTo(256);
    const jun = cycles.find((c) => c.start.getMonth() === 5)!;
    expect(jun.logged).toBeCloseTo(52.8);
    expect(jun.expired).toBe(false);
  });
});
