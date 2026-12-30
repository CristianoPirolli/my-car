import { describe, expect, it } from "vitest";
import { firstBill } from "./cards";
import { oilCheckDue, oilRate, oilStretches, oilVerdict } from "./oil";
import type { CarEvent, OilLevel } from "./types";

const base: CarEvent = {
  id: "x", kind: "oil", date: "2027-01-01", km: 0, total_cents: 0, category: "", place: "", lat: null, lng: null, note: "", fuel: null,
  milliliters: null, full_tank: null, missed: false, payment: "cash", photo_path: null, mine: true, author: null, tasks: [], finance: { mode: "none" },
};
const check = (date: string, km: number, level: OilLevel, ml = 0, full = true): CarEvent =>
  ({ ...base, date, km, oil_level: level, oil_added_ml: ml, oil_full: level === "max" || (ml > 0 && full) });
const change = (date: string, km: number): CarEvent => ({ ...base, kind: "service", date, km, tasks: ["troca"] });

describe("óleo", () => {
  it("mede de máximo a máximo, somando o que completou no meio", () => {
    const list = oilStretches([check("2027-01-01", 1000, "max"), check("2027-01-15", 1600, "min", 200, false), check("2027-02-01", 2000, "mid", 300)], "troca");
    expect(list).toEqual([{ km: 1000, ml: 500 }]);
    expect(oilRate(list)).toBe(0.5);
  });
  it("a troca recomeça a conta", () => {
    const list = oilStretches([check("2027-01-01", 1000, "max"), check("2027-01-10", 1500, "min", 0), change("2027-01-20", 2000), check("2027-02-20", 3000, "mid", 100)], "troca");
    expect(list).toEqual([{ km: 1000, ml: 100 }]);
  });
  it("não conclui com pouca distância", () => {
    expect(oilRate(oilStretches([check("2027-01-01", 1000, "max"), check("2027-01-02", 1100, "mid", 200)], undefined))).toBeNull();
    expect(oilRate([])).toBeNull();
  });
  it("alerta no excesso e na subida", () => {
    expect(oilVerdict(1.2, []).tone).toBe("late");
    expect(oilVerdict(0.1, [{ km: 1000, ml: 100 }]).tone).toBe("ok");
    expect(oilVerdict(0.35, [{ km: 1000, ml: 200 }, { km: 1000, ml: 500 }]).tone).toBe("soon");
  });
  it("lembra de conferir", () => {
    expect(oilCheckDue([], "2027-01-20")).toContain("Ainda não há");
    expect(oilCheckDue([check("2027-01-10", 1, "max")], "2027-01-20")).toBeNull();
    expect(oilCheckDue([check("2027-01-01", 1, "max")], "2027-01-20")).toContain("19 dias");
    expect(oilCheckDue([check("2027-01-19", 1, "min")], "2027-01-20")).toContain("não foi completado");
  });
});

// Mesmos casos do Nossas Contas.
describe("fatura da compra", () => {
  it.each([
    ["2027-01-02", 10, 3, "2027-01-01"], ["2027-01-03", 10, 3, "2027-02-01"], ["2027-01-27", 5, 28, "2027-02-01"],
    ["2027-01-28", 5, 28, "2027-03-01"], ["2027-02-28", 7, 31, "2027-04-01"], ["2026-12-30", 7, 25, "2027-02-01"],
  ])("%s, vence %i, fecha %i", (date, due, closing, bill) => expect(firstBill(date, due, closing)).toBe(bill));
});
