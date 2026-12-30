import { useSyncExternalStore } from "react";
import { readLocal, writeLocal } from "@/shared/storage";
import { advance, type Trip } from "./distance";

// A gravação vive fora das telas: trocar de aba não interrompe.
// O iPhone só entrega a posição com o app aberto e a tela acesa.
const KEY = "viagem";

export interface Recording {
  trip: Trip | null;
  /** Falso quando há uma viagem guardada que o iPhone interrompeu. */
  running: boolean;
  /** A tela está travada acesa? */
  awake: boolean;
  speed: number | null;
  error: string | null;
}
let state: Recording = { trip: readLocal<Trip | null>(KEY, null), running: false, awake: false, speed: null, error: null };
const listeners = new Set<() => void>();
let watch: number | null = null;
let lock: WakeLockSentinel | null = null;
let savedAt = 0;

function set(change: Partial<Recording>) {
  state = { ...state, ...change };
  listeners.forEach((listen) => listen());
}
function persist(force = false) {
  if (!force && Date.now() - savedAt < 5000) return;
  savedAt = Date.now();
  writeLocal(KEY, state.trip);
}

async function keepAwake() {
  if (!state.running || document.visibilityState !== "visible") return;
  try {
    lock = await navigator.wakeLock.request("screen");
    lock.addEventListener("release", () => set({ awake: false }));
    set({ awake: true });
  } catch {
    set({ awake: false });
  }
}
function onVisibility() {
  if (document.visibilityState === "visible") void keepAwake();
  else persist(true);
}

function listen() {
  watch = navigator.geolocation.watchPosition(
    ({ coords }) => {
      if (!state.trip) return;
      // O horário que vem do GPS não é confiável em todo Safari. O do aparelho é.
      const trip = advance(state.trip, { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, at: Date.now() });
      set({ trip, speed: coords.speed, error: null });
      persist();
    },
    (error) => {
      if (error.code === error.PERMISSION_DENIED) {
        stopListening();
        set({ running: false, error: LOCATION_DENIED });
      } else set({ error: "Procurando o sinal do GPS…" });
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
  );
  document.addEventListener("visibilitychange", onVisibility);
  set({ running: true, error: null });
  void keepAwake();
}
function stopListening() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  document.removeEventListener("visibilitychange", onVisibility);
  void lock?.release().catch(() => {});
  lock = null;
}

export const LOCATION_DENIED =
  "O app está sem acesso à localização. Libere em Ajustes do iPhone, Privacidade e Segurança, Serviços de Localização, Sites do Safari.";

export const recorder = {
  start(carId: string) {
    if (state.trip) return;
    set({ trip: { id: crypto.randomUUID(), carId, startedAt: Date.now(), meters: 0, path: [], last: null, incomplete: false } });
    persist(true);
    listen();
  },
  resume() {
    if (state.trip && !state.running) listen();
  },
  /** Para o GPS e mantém a viagem guardada até salvar ou descartar. */
  stop() {
    stopListening();
    set({ running: false, speed: null });
    persist(true);
  },
  clear() {
    stopListening();
    set({ trip: null, running: false, speed: null, error: null });
    persist(true);
  },
};

export const useRecording = () => useSyncExternalStore(
  (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  () => state,
);

/** Posição de agora, uma vez só. */
export function currentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
    (error) => reject(new Error(error.code === error.PERMISSION_DENIED ? LOCATION_DENIED : "Não achei sua localização. Tente num lugar mais aberto.")),
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
  ));
}
