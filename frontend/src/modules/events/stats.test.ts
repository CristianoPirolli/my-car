import { describe, expect, it } from "vitest";
import { average, byCategory, costPerKm, lastMonths, stretches } from "./stats";
import type { CarEvent } from "./types";

let n = 0;
const fuel = (date: string, km: number, liters: number, more: Partial<CarEvent> = {}): CarEvent => ({
  id: String(++n), kind: "fuel", date, km, total_cents: liters * 600, category: "Combustível", place: "", lat: null, lng: null,
  note: "", fuel: "gasoline", milliliters: liters * 1000, full_tank: true, missed: false, payment: "cash", photo_path: null,
  mine: true, author: null, tasks: [], finance: { mode: "none" }, ...more,
});

describe("consumo", () => {
  it("mede de tanque cheio a tanque cheio, em qualquer ordem", () => {
    const list = stretches([fuel("2027-01-20", 1400, 30), fuel("2027-01-01", 1000, 40)]);
    expect(list).toHaveLength(1);
    expect(list[0]!.kml).toBeCloseTo(400 / 30);
  });
  it("soma o abastecimento parcial do meio", () => {
    const list = stretches([fuel("2027-01-01", 1000, 40), fuel("2027-01-10", 1200, 10, { full_tank: false }), fuel("2027-01-20", 1480, 30)]);
    expect(list.map((s) => s.kml)).toEqual([12]);
  });
  it("não atravessa um abastecimento esquecido", () => {
    const list = stretches([fuel("2027-01-01", 1000, 40), fuel("2027-01-10", 2000, 30, { missed: true }), fuel("2027-01-20", 2360, 30)]);
    expect(list.map((s) => s.kml)).toEqual([12]);
  });
  it("pesa a média pelos litros", () => {
    expect(average(stretches([fuel("2027-01-01", 0, 1), fuel("2027-01-02", 100, 10), fuel("2027-01-03", 400, 20)]))).toBeCloseTo(400 / 30);
    expect(average([])).toBeNull();
  });
});

describe("gastos", () => {
  it("custo por km ignora o que pagou os km anteriores", () => {
    expect(costPerKm([fuel("2027-01-01", 1000, 40), fuel("2027-01-20", 1400, 30)])).toBe(18000 / 400);
    expect(costPerKm([fuel("2027-01-01", 1000, 40)])).toBeNull();
  });
  it("separa por mês e categoria", () => {
    const events = [fuel("2026-12-31", 1, 10), fuel("2027-01-01", 2, 10), fuel("2027-01-05", 3, 10, { category: "Multa", total_cents: 9000 })];
    expect(lastMonths(events, "2027-01-01", 2).map((m) => m.cents)).toEqual([6000, 15000]);
    expect(byCategory(events, "2027-01-01")).toEqual([{ name: "Multa", cents: 9000 }, { name: "Combustível", cents: 6000 }]);
  });
});
