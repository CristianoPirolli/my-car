import { useQuery } from "@tanstack/react-query";
import { rpc, supabase } from "@/shared/supabase";
import { ApiError } from "@/shared/supabase";
import type { CarEvent } from "./types";

export const useEvents = (carId: string) =>
  useQuery({ queryKey: ["events", carId], queryFn: () => rpc<CarEvent[]>("car_list_events", { p_car: carId }) });

const receipts = () => supabase.storage.from("car-receipts");

/** Reduz a foto no aparelho: a nota continua legível e gasta pouco espaço. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Não deu para ler a foto."))), "image/jpeg", 0.75));
}

export async function uploadPhoto(carId: string, eventId: string, file: File): Promise<string> {
  const blob = await shrink(file).catch(() => { throw new Error("Não deu para ler a foto. Tente outra."); });
  const path = `${carId}/${eventId}.jpg`;
  const { error } = await receipts().upload(path, blob, { upsert: true, contentType: "image/jpeg" });
  if (error) throw new ApiError("Não deu para enviar a foto. Tente de novo.", undefined, !navigator.onLine || /fetch|load failed|network/i.test(error.message));
  return path;
}
export async function photoUrl(path: string): Promise<string> {
  const { data, error } = await receipts().createSignedUrl(path, 600);
  if (error) throw new Error("Não deu para abrir a foto.");
  return data.signedUrl;
}
export async function deletePhoto(path: string) {
  const { error } = await receipts().remove([path]);
  if (error) console.error("foto não apagada", error);
}
export async function deleteEvent(id: string) {
  const path = await rpc<string | null>("car_delete_event", { p_id: id });
  if (path) await deletePhoto(path);
}
