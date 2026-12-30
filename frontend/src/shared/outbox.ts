import { useSyncExternalStore } from "react";
import { readLocal, writeLocal } from "./storage";
import { ApiError, rpc } from "./supabase";

// Registros feitos sem internet esperam aqui. O id nasce no aparelho, então
// enviar duas vezes não cria dois.
export interface Pending { id: string; name: string; args: Record<string, unknown>; label: string; error?: string }

const KEY = "fila";
let items = readLocal<Pending[]>(KEY, []);
let busy = false;
const listeners = new Set<() => void>();

function set(next: Pending[]) {
  items = next;
  writeLocal(KEY, items);
  listeners.forEach((listen) => listen());
}
export const useOutbox = () => useSyncExternalStore(
  (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  () => items,
);
export const discard = (id: string) => set(items.filter((i) => i.id !== id));
export const clearOutbox = () => set([]);

/** Envia agora ou guarda para depois. Devolve "queued" quando ficou guardado. */
export async function send(id: string, name: string, args: Record<string, unknown>, label: string): Promise<"sent" | "queued"> {
  try {
    await rpc(name, args);
    if (items.some((i) => i.id === id)) discard(id);
    return "sent";
  } catch (error) {
    if (!(error instanceof ApiError && error.offline)) throw error;
    set([...items.filter((i) => i.id !== id), { id, name, args, label }]);
    return "queued";
  }
}

/** Tenta enviar tudo, na ordem. O que o servidor recusar fica com o motivo, para a pessoa decidir. */
export async function flush(onSent: () => void, call: typeof rpc = rpc) {
  if (busy) return;
  busy = true;
  let sent = false;
  try {
    for (const item of items.filter((i) => !i.error)) {
      try {
        await call(item.name, item.args);
        discard(item.id);
        sent = true;
      } catch (error) {
        if (error instanceof ApiError && error.offline) break;
        // Login vencendo não é recusa: tenta de novo na próxima.
        if (error instanceof ApiError && error.code === "PGRST301") break;
        set(items.map((i) => (i.id === item.id ? { ...i, error: (error as Error).message } : i)));
      }
    }
  } finally {
    busy = false;
    if (sent) onSent();
  }
}
