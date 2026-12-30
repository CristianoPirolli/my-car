import type { Task } from "@/modules/garage/types";
import { daysBetween, decimalText, thousands } from "@/shared/format";
import type { CarEvent, OilLevel } from "./types";

export const LEVELS: { id: OilLevel; label: string }[] = [
  { id: "max", label: "No máximo" }, { id: "mid", label: "Entre as marcas" }, { id: "min", label: "No mínimo" }, { id: "below", label: "Abaixo do mínimo" },
];

export function describeCheck(e: CarEvent): string {
  const level = LEVELS.find((l) => l.id === e.oil_level)!.label.toLowerCase();
  return e.oil_added_ml ? `${level}, completou ${thousands(e.oil_added_ml)} ml` : level;
}

export interface OilStretch { km: number; ml: number }
/**
 * Óleo consumido entre duas vezes com o nível no máximo. A troca de óleo
 * recomeça a conta, porque o que faltava antes dela não foi medido.
 */
export function oilStretches(events: CarEvent[], changeTaskId: string | undefined): OilStretch[] {
  const result: OilStretch[] = [];
  let start: number | null = null;
  let ml = 0;
  const steps = events
    .filter((e) => e.km !== null && (e.kind === "oil" || (changeTaskId !== undefined && e.tasks.includes(changeTaskId))))
    // No mesmo dia e km, a troca vem antes da conferência.
    .sort((a, b) => a.date.localeCompare(b.date) || a.km! - b.km! || Number(a.kind === "oil") - Number(b.kind === "oil"));
  for (const e of steps) {
    if (e.kind !== "oil") {
      start = e.km!;
      ml = 0;
      continue;
    }
    ml += e.oil_added_ml ?? 0;
    if (!e.oil_full) continue;
    if (start !== null && e.km! > start) result.push({ km: e.km! - start, ml });
    if (start === null || e.km! > start) ml = 0;
    start = e.km!;
  }
  return result;
}

/** Litros a cada 1.000 km. Com menos de 500 km medidos, a leitura da vareta erra demais. */
export function oilRate(list: OilStretch[]): number | null {
  const km = list.reduce((sum, s) => sum + s.km, 0);
  return km < 500 ? null : list.reduce((sum, s) => sum + s.ml, 0) / km;
}

export const changeTask = (tasks: Task[]) => tasks.find((t) => t.kind === "maintenance" && t.position === 1)?.id;

/**
 * Não existe limite único: o do manual manda. Como referência geral, 1 litro a
 * cada 5.000 km é tranquilo e mais de 1 litro a cada 1.000 km pede oficina.
 */
export function oilVerdict(rate: number, list: OilStretch[]): { tone: "ok" | "soon" | "late"; text: string } {
  if (rate > 1) return { tone: "late", text: "Passou de 1 litro a cada 1.000 km. Leve ao mecânico: pode ser desgaste ou vazamento." };
  const before = oilRate(list.slice(0, -1));
  const last = oilRate(list.slice(-1));
  if (before !== null && last !== null && last > 0.2 && last > before * 1.5) {
    return { tone: "soon", text: "O consumo subiu em relação às medições anteriores. Vale mostrar ao mecânico." };
  }
  return rate <= 0.2
    ? { tone: "ok", text: "Baixo. Até 1 litro a cada 5.000 km é considerado tranquilo." }
    : { tone: "ok", text: "Aceitável num motor rodado. Continue acompanhando e procure o mecânico se passar de 1 litro a cada 1.000 km." };
}
export const rateText = (rate: number) => `${decimalText(Math.round(rate * 100) / 100)} litro a cada 1.000 km`;

export const lastCheck = (events: CarEvent[]) =>
  events.filter((e) => e.kind === "oil").sort((a, b) => b.date.localeCompare(a.date) || b.km! - a.km!)[0];

/** Motivo para conferir agora, ou nulo se a última verificação é recente e ficou boa. */
export function oilCheckDue(events: CarEvent[], now: string): string | null {
  const last = lastCheck(events);
  if (!last) return "Ainda não há nenhuma verificação. Leva um minuto e evita o pior estrago num motor.";
  const days = daysBetween(last.date, now);
  if ((last.oil_level === "below" || last.oil_level === "min") && !last.oil_added_ml) return "Na última vez estava baixo e não foi completado.";
  return days >= 14 ? `Faz ${days} dias desde a última verificação.` : null;
}
