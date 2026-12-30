import { useQuery } from "@tanstack/react-query";
import { rpc } from "@/shared/supabase";
import type { Point } from "./distance";

export interface SavedTrip {
  id: string; name: string; started_at: string; ended_at: string; meters: number; incomplete: boolean; path: Point[];
  mine: boolean; author: string | null;
}
export const useTrips = (carId: string) =>
  useQuery({ queryKey: ["trips", carId], queryFn: () => rpc<SavedTrip[]>("car_list_trips", { p_car: carId }) });
export const deleteTrip = (id: string) => rpc<void>("car_delete_trip", { p_id: id });
export const mapsUrl = (lat: number, lng: number, walk = false) =>
  walk ? `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=w` : `https://maps.apple.com/?ll=${lat},${lng}&q=${lat},${lng}`;
