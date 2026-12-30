// Parte pura dos avisos: texto e checagem do destino.

export interface Due {
  id?: string;
  mark?: string;
  name: string;
  status: "late" | "soon";
  km_left: number | null;
  days_left: number | null;
}
export interface Reminder {
  car_id: string;
  car: string;
  due: Due[];
  subscriptions: { endpoint: string; p256dh: string; auth: string }[];
}

/** O endereço vem do aparelho da pessoa, então só aceitamos serviços de push conhecidos. */
export function isPushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && url.port === "" &&
      (["fcm.googleapis.com", "updates.push.services.mozilla.com"].includes(url.hostname) ||
        url.hostname.endsWith(".push.apple.com") ||
        url.hostname.endsWith(".notify.windows.com"));
  } catch {
    return false;
  }
}

/**
 * Tenta de novo quando o serviço está fora do ar ou ocupado. Recusa definitiva
 * (aparelho que saiu, chave errada) volta na hora.
 */
export async function withRetry(
  send: () => Promise<Response>,
  wait = (ms: number) => new Promise((done) => setTimeout(done, ms)),
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await send();
      if (attempt === 3 || (response.status !== 429 && response.status < 500)) return response;
      await response.body?.cancel();
    } catch (error) {
      if (attempt === 3) throw error;
    }
    await wait(attempt * 2000);
  }
}

function detail({ status, km_left, days_left }: Due): string {
  if (status === "late") return "venceu";
  if (days_left !== null && days_left <= 30) {
    return days_left === 0 ? "vence hoje" : days_left === 1 ? "vence amanhã" : `vence em ${days_left} dias`;
  }
  return `faltam cerca de ${km_left} km`;
}

export function buildMessage({ car, car_id, due }: Reminder) {
  const lines = due.slice(0, 4).map((d) => `${d.name}: ${detail(d)}`);
  if (due.length > 4) lines.push(`e mais ${due.length - 4}`);
  const late = due.filter((d) => d.status === "late").length;
  const title = late > 0
    ? `${car}: ${late === 1 ? "1 item vencido" : `${late} itens vencidos`}`
    : `${car}: está chegando a hora`;
  return { title, body: lines.join("\n"), carId: car_id };
}
