import { describe, expect, it } from "vitest";
import { addMonthsToDate, decimal } from "@/shared/format";
import { byUrgency, describe as text } from "./tasks";
import type { Task } from "./types";

const task = (more: Partial<Task>): Task => ({
  id: "1", kind: "maintenance", name: "Óleo", every_km: 5000, every_months: 6, due_date: null, critical: false, hint: "", position: 1, last_km: null,
  last_date: null, next_km: null, next_date: null, km_left: null, days_left: null, expected_days: null, progress: null, status: "ok", ...more,
});

describe("cuidados", () => {
  it("fala pelo que vence primeiro", () => {
    expect(text(task({ km_left: 900, days_left: 100, expected_days: 30 }))).toBe("Faltam 900 km, em 30 dias");
    expect(text(task({ km_left: 4000, days_left: 20, expected_days: 130 }))).toBe("Em 20 dias");
    expect(text(task({ km_left: 4000, days_left: 150 }))).toBe("Faltam 4.000 km, ou em cerca de 5 meses");
    expect(text(task({ status: "late", km_left: -220, days_left: 10 }))).toBe("Venceu há 220 km");
    expect(text(task({ status: "late", km_left: 100, days_left: -3 }))).toBe("Venceu há 3 dias");
    expect(text(task({ status: "soon", kind: "document", days_left: 0 }))).toBe("Vence hoje");
  });
  it("ordena por urgência", () => {
    const list = [task({ id: "ok" }), task({ id: "?", status: "unknown" }), task({ id: "!", status: "unknown", critical: true }), task({ id: "v", status: "late" })];
    expect(list.sort(byUrgency).map((t) => t.id)).toEqual(["v", "!", "?", "ok"]);
  });
});

describe("campos", () => {
  it("lê litros com vírgula", () => {
    expect(decimal("32,45")).toBe(32.45);
    expect(decimal("1.234,5")).toBeNull();
    expect(decimal("0")).toBeNull();
  });
  it("soma meses no fim do mês", () => {
    expect(addMonthsToDate("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonthsToDate("2026-12-15", 12)).toBe("2027-12-15");
  });
});
