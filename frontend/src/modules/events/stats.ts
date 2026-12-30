import { addMonths, type Month, monthOf } from "@/shared/month";
import type { CarEvent } from "./types";

export interface Stretch { id: string; date: string; km: number; liters: number; kml: number }

const oldestFirst = (a: CarEvent, b: CarEvent) => a.date.localeCompare(b.date) || (a.km ?? 0) - (b.km ?? 0);

/**
 * Consumo medido de tanque cheio a tanque cheio. Os litros parciais do meio
 * entram na conta. Um abastecimento não registrado quebra a sequência.
 */
export function stretches(events: CarEvent[]): Stretch[] {
  const result: Stretch[] = [];
  let start: number | null = null;
  let milliliters = 0;
  for (const e of events.filter((x) => x.kind === "fuel").sort(oldestFirst)) {
    if (e.missed) start = null;
    if (start !== null) milliliters += e.milliliters!;
    if (!e.full_tank) continue;
    if (start !== null && e.km! > start) {
      const liters = milliliters / 1000;
      result.push({ id: e.id, date: e.date, km: e.km! - start, liters, kml: (e.km! - start) / liters });
    }
    start = e.km!;
    milliliters = 0;
  }
  return result;
}

export function average(list: Stretch[]): number | null {
  const liters = list.reduce((sum, s) => sum + s.liters, 0);
  return liters === 0 ? null : list.reduce((sum, s) => sum + s.km, 0) / liters;
}

/** Centavos por km, somando tudo o que se gastou entre a primeira e a última leitura. */
export function costPerKm(events: CarEvent[]): number | null {
  const reads = events.filter((e) => e.km !== null).sort(oldestFirst);
  if (reads.length < 2) return null;
  const [first, last] = [reads[0]!, reads.at(-1)!];
  const distance = last.km! - first.km!;
  if (distance < 100) return null;
  // O primeiro registro pagou o que rodou antes dele.
  const spent = events.filter((e) => e.id !== first.id && e.date >= first.date && e.date <= last.date)
    .reduce((sum, e) => sum + e.total_cents, 0);
  return spent / distance;
}

export const pricePerLiter = (e: CarEvent) => (e.milliliters ? (e.total_cents * 1000) / e.milliliters : 0);

export const spentIn = (events: CarEvent[], month: Month) =>
  events.reduce((sum, e) => sum + (monthOf(e.date) === month ? e.total_cents : 0), 0);

export const lastMonths = (events: CarEvent[], month: Month, count: number) =>
  Array.from({ length: count }, (_, i) => addMonths(month, i - count + 1)).map((m) => ({ month: m, cents: spentIn(events, m) }));

export function byCategory(events: CarEvent[], month: Month): { name: string; cents: number }[] {
  const totals = new Map<string, number>();
  for (const e of events) {
    if (monthOf(e.date) === month && e.total_cents > 0) totals.set(e.category, (totals.get(e.category) ?? 0) + e.total_cents);
  }
  return [...totals].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents);
}
