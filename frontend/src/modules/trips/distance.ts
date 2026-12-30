export type Point = [lat: number, lng: number];
export interface Fix { lat: number; lng: number; accuracy: number; at: number }
export interface Trip {
  id: string;
  carId: string;
  startedAt: number;
  meters: number;
  path: Point[];
  last: { lat: number; lng: number; at: number } | null;
  /** O GPS ficou sem sinal, ou a tela apagou, com o carro andando. */
  incomplete: boolean;
}

const rad = Math.PI / 180;
export function meters(a: Point, b: Point): number {
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2
    + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(h));
}

const MAX_POINTS = 1500;
const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** Soma uma leitura do GPS, descartando ruído de carro parado e saltos impossíveis. */
export function advance(trip: Trip, fix: Fix): Trip {
  if (fix.accuracy > 50) return trip;
  const here: Point = [fix.lat, fix.lng];
  const last = { lat: fix.lat, lng: fix.lng, at: fix.at };
  if (!trip.last) return { ...trip, last, path: [[round(fix.lat), round(fix.lng)]] };
  const moved = meters([trip.last.lat, trip.last.lng], here);
  const seconds = (fix.at - trip.last.at) / 1000;
  // Parado, a posição dança alguns metros. Só anda quando passa da margem de erro.
  if (seconds <= 0 || moved < Math.max(10, fix.accuracy)) return trip;
  if (moved / seconds > 70) return trip;
  let path = trip.path;
  if (meters(path.at(-1)!, here) >= 25) {
    path = [...path, [round(fix.lat), round(fix.lng)]];
    if (path.length > MAX_POINTS) path = path.filter((_, i) => i % 2 === 0 || i === path.length - 1);
  }
  return {
    ...trip, last, path, meters: trip.meters + moved,
    incomplete: trip.incomplete || (seconds > 20 && moved > 300),
  };
}

/** Desenha o caminho num quadro, com o norte para cima e sem distorcer. */
export function project(path: Point[], width: number, height: number, margin = 12): string {
  if (path.length === 0) return "";
  const scaleLng = Math.cos(path[0]![0] * rad);
  const xs = path.map((p) => p[1] * scaleLng);
  const ys = path.map((p) => -p[0]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((width - 2 * margin) / (maxX - minX || 1e-9), (height - 2 * margin) / (maxY - minY || 1e-9), 1e7);
  const offX = (width - (maxX - minX) * scale) / 2;
  const offY = (height - (maxY - minY) * scale) / 2;
  return xs.map((x, i) => `${(offX + (x - minX) * scale).toFixed(1)},${(offY + (ys[i]! - minY) * scale).toFixed(1)}`).join(" ");
}
