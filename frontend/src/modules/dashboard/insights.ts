import { average, pricePerLiter, spentIn, type Stretch, stretches } from "@/modules/events/stats";
import type { CarEvent, Kind } from "@/modules/events/types";
import type { Car } from "@/modules/garage/types";
import { addMonthsToDate, daysBetween, kml } from "@/shared/format";
import { money } from "@/shared/money";
import { addMonths, monthName, monthOf } from "@/shared/month";

export type Period = "1" | "3" | "12" | "all";
export type Group = "fuel" | "service" | "other";
export const GROUPS: { id: Group; label: string }[] = [
  { id: "fuel", label: "Combustível" }, { id: "service", label: "Manutenção" }, { id: "other", label: "Outros gastos" },
];
export const groupOf = (kind: Kind): Group => (kind === "oil" ? "service" : kind === "fuel" || kind === "service" ? kind : "other");

/** Primeiro dia do período. Meses de calendário, contando o atual. */
export function periodStart(period: Period, events: CarEvent[], now: string): string {
  if (period !== "all") return addMonths(monthOf(now), 1 - Number(period));
  return events.reduce((first, e) => (e.date < first ? e.date : first), now);
}
export const since = (events: CarEvent[], from: string) => events.filter((e) => e.date >= from);

const sum = (events: CarEvent[]) => events.reduce((total, e) => total + e.total_cents, 0);
const reads = (events: CarEvent[]) =>
  events.filter((e) => e.km !== null).sort((a, b) => a.date.localeCompare(b.date) || a.km! - b.km!);

/** Quilometragem num dia, em linha reta entre as leituras vizinhas. */
function kmAt(list: CarEvent[], date: string): number {
  const after = list.findIndex((e) => e.date >= date);
  if (after === -1) return list.at(-1)!.km!;
  const next = list[after]!;
  const before = list[after - 1];
  if (!before || next.date === date) return next.km!;
  return before.km! + ((next.km! - before.km!) * daysBetween(before.date, date)) / daysBetween(before.date, next.date);
}

export interface Summary {
  cents: number; km: number; liters: number; kml: number | null; best: Stretch | null; worst: Stretch | null;
  perKm: number | null; perMonth: number | null; tanks: Stretch[];
}
export function summarize(all: CarEvent[], from: string, now: string): Summary {
  const events = since(all, from);
  const list = reads(all);
  const tanks = stretches(all).filter((s) => s.date >= from);
  const sorted = [...tanks].sort((a, b) => b.kml - a.kml);
  const last = list.at(-1);
  const km = last && last.date >= from ? Math.round(last.km! - kmAt(list, from)) : 0;
  // O primeiro registro de todos pagou o que rodou antes dele, e o que veio
  // depois da última leitura ainda não tem km para dividir.
  const measured = events.filter((e) => e.id !== list[0]?.id && last !== undefined && e.date <= last.date);
  const firstDay = all.reduce((first, e) => (e.date < first ? e.date : first), now);
  const days = daysBetween(from > firstDay ? from : firstDay, now) + 1;
  return {
    cents: sum(events), km, tanks,
    liters: events.reduce((total, e) => total + (e.milliliters ?? 0), 0) / 1000,
    kml: average(tanks), best: sorted[0] ?? null, worst: sorted.at(-1) ?? null,
    perKm: km >= 100 ? sum(measured) / km : null,
    perMonth: days >= 45 ? (sum(events) / days) * 30.4 : null,
  };
}

export interface Slice { id: Group; label: string; cents: number; items: { name: string; cents: number; count: number }[] }
/** Quanto foi para cada coisa. Um serviço com vários itens aparece junto, porque só o total é conhecido. */
export function slices(events: CarEvent[], car: Pick<Car, "tasks">): Slice[] {
  return GROUPS.map(({ id, label }) => {
    const items = new Map<string, { cents: number; count: number }>();
    for (const e of events) {
      if (groupOf(e.kind) !== id || e.total_cents === 0) continue;
      const names = e.tasks.map((t) => car.tasks.find((x) => x.id === t)?.name).filter(Boolean).sort();
      const name = e.kind === "oil" ? e.category : id === "service" ? names.join(" + ") || e.note || "Outros serviços" : id === "fuel" ? e.place || "Posto não informado" : e.category;
      const item = items.get(name) ?? { cents: 0, count: 0 };
      items.set(name, { cents: item.cents + e.total_cents, count: item.count + 1 });
    }
    const list = [...items].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.cents - a.cents);
    return { id, label, items: list, cents: list.reduce((total, i) => total + i.cents, 0) };
  }).filter((s) => s.cents > 0);
}

export interface MonthBar { month: string; total: number; parts: Record<Group, number> }
export function monthBars(events: CarEvent[], now: string, count: number): MonthBar[] {
  return Array.from({ length: count }, (_, i) => addMonths(monthOf(now), i - count + 1)).map((month) => {
    const parts = { fuel: 0, service: 0, other: 0 };
    for (const e of events) if (monthOf(e.date) === month) parts[groupOf(e.kind)] += e.total_cents;
    return { month, parts, total: spentIn(events, month) };
  });
}

export interface Station { name: string; visits: number; price: number }
/** Preço médio do litro por posto, só do combustível que o carro mais usa. */
export function stations(events: CarEvent[]): Station[] {
  const fills = events.filter((e) => e.kind === "fuel" && e.place && e.total_cents > 0);
  const uses = new Map<string, number>();
  for (const e of fills) uses.set(e.fuel!, (uses.get(e.fuel!) ?? 0) + 1);
  const main = [...uses].sort((a, b) => b[1] - a[1])[0]?.[0];
  const byName = new Map<string, CarEvent[]>();
  for (const e of fills) if (e.fuel === main) byName.set(e.place, [...(byName.get(e.place) ?? []), e]);
  return [...byName].map(([name, list]) => ({
    name, visits: list.length, price: (sum(list) * 1000) / list.reduce((total, e) => total + e.milliliters!, 0),
  })).sort((a, b) => a.price - b.price);
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Frases curtas com o que os números mostram. Só entra o que tem dado suficiente. */
export function highlights(all: CarEvent[], from: string, car: Pick<Car, "tasks" | "city_kml" | "odometer">, now: string): string[] {
  const events = since(all, from);
  const out: string[] = [];
  const tanks = stretches(all);
  const last = tanks.at(-1);
  if (last && tanks.length >= 3) {
    const usual = average(tanks.slice(-6, -1))!;
    const change = last.kml / usual - 1;
    if (change < -0.08) out.push(`O último tanque rendeu ${percent(-change)} menos que o normal (${kml(last.kml)}). Confira a calibragem, o filtro de ar e as velas.`);
    if (change > 0.08) out.push(`O último tanque rendeu ${percent(change)} mais que o normal: ${kml(last.kml)}.`);
  }
  const mean = average(tanks.slice(-5));
  if (mean !== null && tanks.length >= 2 && car.city_kml && mean < car.city_kml * 0.85) {
    out.push(`A média de ${kml(mean)} está abaixo da referência de fábrica na cidade, de ${kml(car.city_kml)}.`);
  }

  // Mesmo pedaço dos dois meses, para o mês que ainda não acabou não parecer barato.
  const month = monthOf(now);
  const before = addMonths(month, -1);
  if (all.some((e) => e.date < month && e.date <= before) || all.some((e) => e.date === before)) {
    const current = sum(all.filter((e) => e.date >= month && e.date <= now));
    const limit = addMonthsToDate(now, -1);
    const previous = sum(all.filter((e) => e.date >= before && e.date <= limit));
    const diff = current - previous;
    if (previous > 0 && Math.abs(diff) / previous >= 0.1) {
      out.push(`Até o dia ${Number(now.slice(8))}, ${monthName(month)} está ${money(Math.abs(diff))} ${diff > 0 ? "acima" : "abaixo"} de ${monthName(before)}.`);
    }
  }

  const parts = slices(events, car);
  const total = parts.reduce((t, s) => t + s.cents, 0);
  const top = [...parts].sort((a, b) => b.cents - a.cents)[0];
  if (top && parts.length > 1) out.push(`${top.label} levou ${percent(top.cents / total)} do que você gastou no período.`);

  const places = stations(since(all, addMonths(month, -2)));
  const [cheap, dear] = [places[0], places.at(-1)];
  if (cheap && dear && dear.price - cheap.price >= 5) {
    out.push(`O litro saiu ${money(dear.price - cheap.price)} mais barato em ${cheap.name} do que em ${dear.name}, na média dos últimos meses.`);
  }

  const rate = car.odometer.km_per_day;
  const price = all.filter((e) => e.kind === "fuel" && e.total_cents > 0).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (rate && mean && price) {
    out.push(`No ritmo de ${Math.round(rate)} km por dia, você gasta cerca de ${money(Math.round(((rate * 30.4) / mean) * pricePerLiter(price) / 100) * 100)} por mês em combustível.`);
  }
  return out.slice(0, 5);
}
