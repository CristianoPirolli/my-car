import { describe, expect, it } from "vitest";
import type { CarEvent } from "@/modules/events/types";
import { highlights, monthBars, periodStart, slices, stations, summarize } from "./insights";

let n = 0;
const event = (more: Partial<CarEvent>): CarEvent => ({
  id: String(++n), kind: "expense", date: "2027-03-10", km: null, total_cents: 0, category: "Outros", place: "", lat: null, lng: null,
  note: "", fuel: null, milliliters: null, full_tank: null, missed: false, payment: "cash", photo_path: null, mine: true, author: null,
  tasks: [], finance: { mode: "none" }, ...more,
});
const fuel = (date: string, km: number, liters: number, cents: number, place = "A") =>
  event({ kind: "fuel", date, km, milliliters: liters * 1000, total_cents: cents, category: "Combustível", fuel: "gasoline", full_tank: true, place });
const car = { tasks: [{ id: "oil", name: "Óleo" }, { id: "air", name: "Filtro de ar" }], city_kml: 12.8, odometer: { km_per_day: 20 } } as never;
const NOW = "2027-03-20";

const events = [
  fuel("2027-01-01", 1000, 40, 24000),
  fuel("2027-02-01", 1310, 25, 15000),
  fuel("2027-03-01", 1590, 25, 16000, "B"),
  event({ kind: "service", date: "2027-02-15", tasks: ["oil"], total_cents: 18000, category: "Manutenção" }),
  event({ kind: "service", date: "2027-03-05", tasks: ["oil", "air"], total_cents: 9000, category: "Manutenção" }),
  event({ date: "2027-03-10", category: "Multa", total_cents: 13000 }),
];

describe("painel", () => {
  it("período começa no dia 1 e conta o mês atual", () => {
    expect(periodStart("1", events, NOW)).toBe("2027-03-01");
    expect(periodStart("3", events, NOW)).toBe("2027-01-01");
    expect(periodStart("12", events, NOW)).toBe("2026-04-01");
    expect(periodStart("all", events, NOW)).toBe("2027-01-01");
  });
  it("resume tudo", () => {
    const s = summarize(events, "2027-01-01", NOW);
    expect(s.cents).toBe(95000);
    expect(s.km).toBe(590);
    expect(s.liters).toBe(90);
    expect(s.kml).toBeCloseTo(590 / 50);
    expect([s.best!.kml, s.worst!.kml]).toEqual([12.4, 11.2]);
    // Até a última leitura, sem o primeiro tanque: 150 + 160 + 180.
    expect(s.perKm).toBeCloseTo(49000 / 590);
  });
  it("km do período é interpolada na virada", () => {
    // 01/02 a 01/03 são 28 dias e 280 km. Em 15/02 faltavam 14 dias.
    expect(summarize(events, "2027-02-15", NOW).km).toBe(140);
    expect(summarize(events, "2027-03-15", NOW).km).toBe(0);
    expect(summarize([], "2027-03-01", NOW)).toMatchObject({ cents: 0, km: 0, kml: null, perKm: null, perMonth: null });
  });
  it("separa por coisa, sem inventar a divisão de um serviço com vários itens", () => {
    const parts = slices(events, car);
    expect(parts.map((p) => [p.id, p.cents])).toEqual([["fuel", 55000], ["service", 27000], ["other", 13000]]);
    expect(parts[1]!.items.map((i) => i.name)).toEqual(["Óleo", "Filtro de ar + Óleo"]);
    expect(parts.reduce((t, p) => t + p.cents, 0)).toBe(summarize(events, "2027-01-01", NOW).cents);
  });
  it("meses somam o total", () => {
    const bars = monthBars(events, NOW, 3);
    expect(bars.map((b) => b.total)).toEqual([24000, 33000, 38000]);
    expect(bars.every((b) => b.parts.fuel + b.parts.service + b.parts.other === b.total)).toBe(true);
  });
  it("ordena postos pelo preço", () => {
    expect(stations(events).map((s) => [s.name, Math.round(s.price), s.visits])).toEqual([["A", 600, 2], ["B", 640, 1]]);
  });
  it("destaca o que os dados sustentam", () => {
    const text = highlights(events, "2027-01-01", car, NOW).join("\n");
    expect(text).toContain("Combustível levou 58%");
    // Março até 20: 380. Fevereiro até 20: 330.
    expect(text).toContain("março está R$ 50,00 acima de fevereiro");
    expect(text).toContain("R$ 0,40 mais barato em A do que em B");
    // 20 x 30,4 / 11,8 x 6,40 = 329,76
    expect(text).toContain("cerca de R$ 330,00 por mês");
    expect(highlights([], NOW, { ...(car as object), odometer: { km_per_day: null } } as never, NOW)).toEqual([]);
  });
});
