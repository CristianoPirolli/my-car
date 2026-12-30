import { km, longDate } from "@/shared/format";
import type { Status, Task } from "./types";

const RANK: Record<Status, number> = { late: 0, soon: 1, unknown: 2, ok: 3 };

/** O que pede atenção primeiro. */
export const byUrgency = (a: Task, b: Task) =>
  RANK[a.status] - RANK[b.status] || Number(b.critical) - Number(a.critical) || (b.progress ?? 0) - (a.progress ?? 0);

const inDays = (days: number) => {
  if (days <= 0) return "vence hoje";
  if (days === 1) return "vence amanhã";
  if (days < 60) return `em ${days} dias`;
  return `em cerca de ${Math.round(days / 30)} meses`;
};

/** Situação em poucas palavras, pelo que vencer primeiro: km ou tempo. */
export function describe(task: Task): string {
  const { status, km_left, days_left, expected_days } = task;
  if (status === "unknown") return task.kind === "document" ? "Informe o vencimento" : "Sem registro da última vez";
  if (status === "late") {
    if (km_left !== null && km_left <= 0) return km_left === 0 ? "Venceu agora" : `Venceu há ${km(-km_left)}`;
    return days_left === -1 ? "Venceu ontem" : `Venceu há ${-days_left!} dias`;
  }
  const kmFirst = km_left !== null && (days_left === null || (expected_days ?? Infinity) < days_left);
  if (!kmFirst && days_left !== null) {
    const text = inDays(days_left);
    return km_left !== null && expected_days === null ? `Faltam ${km(km_left)}, ou ${text}` : text[0]!.toUpperCase() + text.slice(1);
  }
  return `Faltam ${km(km_left!)}${expected_days !== null ? `, ${inDays(expected_days)}` : ""}`;
}

export function interval(task: Pick<Task, "every_km" | "every_months">): string {
  const parts = [
    task.every_km !== null && km(task.every_km),
    task.every_months !== null && (task.every_months === 1 ? "1 mês" : `${task.every_months} meses`),
  ].filter(Boolean);
  return parts.length === 0 ? "Sem repetição" : `A cada ${parts.join(" ou ")}`;
}

export function lastTime(task: Task): string {
  const parts = [task.last_date && longDate(task.last_date), task.last_km !== null && km(task.last_km)].filter(Boolean);
  return parts.length === 0 ? "não registrada" : parts.join(", ");
}
export function nextTime(task: Task): string {
  const parts = [task.next_km !== null && km(task.next_km), task.next_date && longDate(task.next_date)].filter(Boolean);
  return parts.length === 0 ? "a calcular" : parts.join(" ou ");
}
