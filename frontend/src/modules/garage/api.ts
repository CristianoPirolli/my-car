import { useQuery } from "@tanstack/react-query";
import { setPushKey } from "@/modules/notifications/push";
import { rpc } from "@/shared/supabase";
import type { CarFuel, Home, Task } from "./types";

export const useHome = () => useQuery({
  queryKey: ["home"],
  queryFn: () => rpc<Home>("car_home"),
  select: (home) => { setPushKey(home.push_key); return home; },
});

export interface CarInput {
  id?: string; name: string; model: string; year: number | null; fuel: CarFuel; tank_liters: number | null;
  city_kml: number | null; road_kml: number | null; initial_km: number; group_id: string | null;
}
export const saveCar = (car: CarInput) => rpc<string>("car_save", { p_car: car });
export const deleteCar = (id: string) => rpc<void>("car_delete", { p_car: id });
export const setParked = (car: string, at: { lat: number; lng: number } | null, note = "") =>
  rpc<void>("car_set_parked", { p_car: car, p_lat: at?.lat ?? null, p_lng: at?.lng ?? null, p_note: note });

export type TaskInput = Pick<Task, "name" | "kind" | "every_km" | "every_months" | "due_date" | "last_km" | "last_date"> & { id?: string; car_id: string };
export const saveTask = (task: TaskInput) => rpc<string>("car_save_task", { p_task: task });
export const deleteTask = (id: string) => rpc<void>("car_delete_task", { p_task: id });
