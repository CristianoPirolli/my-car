export type Fuel = "gasoline" | "ethanol" | "diesel" | "gnv";
export type CarFuel = Fuel | "flex";
export type Status = "late" | "soon" | "ok" | "unknown";

export interface Task {
  id: string;
  kind: "maintenance" | "document";
  name: string;
  every_km: number | null;
  every_months: number | null;
  due_date: string | null;
  critical: boolean;
  hint: string;
  /** Ordem dos itens que nascem com o carro. O 1 é sempre a troca de óleo. */
  position: number;
  last_km: number | null;
  last_date: string | null;
  next_km: number | null;
  next_date: string | null;
  km_left: number | null;
  days_left: number | null;
  /** Em quantos dias a km chega lá, no ritmo atual. */
  expected_days: number | null;
  progress: number | null;
  status: Status;
}
export interface Car {
  id: string;
  group_id: string | null;
  name: string;
  model: string;
  year: number | null;
  fuel: CarFuel;
  tank_liters: number | null;
  city_kml: number | null;
  road_kml: number | null;
  initial_km: number;
  parked_lat: number | null;
  parked_lng: number | null;
  parked_note: string | null;
  parked_at: string | null;
  mine: boolean;
  owner: string;
  odometer: { km_now: number; read_km: number; read_date: string; km_per_day: number | null; estimated: boolean };
  tasks: Task[];
}
/** Cartão cadastrado no Nossas Contas. */
export interface Card { id: string; name: string; due_day: number; closing_day: number | null }
export interface Home {
  me: { id: string; name: string };
  push_key: string | null;
  groups: { id: string; name: string; people: number }[];
  cards: Card[];
  cars: Car[];
}
export const FUEL_LABEL: Record<CarFuel, string> = {
  gasoline: "Gasolina", ethanol: "Álcool", diesel: "Diesel", gnv: "GNV", flex: "Flex",
};
