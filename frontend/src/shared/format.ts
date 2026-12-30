import { today } from "./month";

const int = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const km = (value: number) => `${int.format(value)} km`;
export const thousands = (value: number | null) => (value === null ? "" : int.format(value));
export const kml = (value: number) => `${one.format(value)} km/l`;
export const tripKm = (meters: number) => `${one.format(meters / 1000)} km`;

export const intFromTyping = (text: string): number | null => {
  const digits = text.replace(/\D/g, "").slice(0, 7);
  return digits === "" ? null : Number(digits);
};

/** "32,45" ou "32.45" vira 32.45. Aceita só número positivo. */
export function decimal(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 ? value : null;
}
export const decimalText = (value: number | null) => (value === null ? "" : String(value).replace(".", ","));

const utc = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86_400_000);
export const longDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

/** Soma meses sem pular o fim do mês: 31/01 mais 1 mês é 28/02. */
export function addMonthsToDate(date: string, months: number): string {
  const total = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month + 1)}-${pad(Math.min(last, Number(date.slice(8, 10))))}`;
}

export function when(date: string, now = today()): string {
  const days = daysBetween(date, now);
  return days === 0 ? "hoje" : days === 1 ? "ontem" : longDate(date);
}

export function duration(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
}
