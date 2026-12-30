import type { Fuel } from "@/modules/garage/types";

export type Kind = "fuel" | "service" | "expense" | "km" | "oil";
export type Finance = { mode: "none" } | { mode: "mine" } | { mode: "group"; group_id: string }
  | { mode: "card"; card: string; installments: number; first_month: string };
export type OilLevel = "max" | "mid" | "min" | "below";
export interface CarEvent {
  id: string;
  kind: Kind;
  date: string;
  km: number | null;
  total_cents: number;
  category: string;
  place: string;
  lat: number | null;
  lng: number | null;
  note: string;
  fuel: Fuel | null;
  milliliters: number | null;
  full_tank: boolean | null;
  missed: boolean;
  payment: "cash" | "card";
  photo_path: string | null;
  oil_level?: OilLevel | null;
  oil_added_ml?: number | null;
  /** Terminou na marca de máximo. */
  oil_full?: boolean | null;
  mine: boolean;
  author: string | null;
  tasks: string[];
  finance: Finance;
}
