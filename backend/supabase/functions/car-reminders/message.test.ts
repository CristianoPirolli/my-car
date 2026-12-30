import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { buildMessage, type Due, isPushService, withRetry } from "./message.ts";

const due = (name: string, status: Due["status"], km_left: number | null, days_left: number | null): Due => ({ name, status, km_left, days_left });
const reminder = (items: Due[]) => ({ car: "Corsa", car_id: "c", due: items, subscriptions: [] });

Deno.test("vencidos vão para o título", () => {
  assertEquals(buildMessage(reminder([due("Óleo", "late", -20, 40), due("Seguro", "soon", null, 1)])), {
    title: "Corsa: 1 item vencido", body: "Óleo: venceu\nSeguro: vence amanhã", carId: "c",
  });
});

Deno.test("por km quando o prazo em dias está longe", () => {
  const message = buildMessage(reminder([due("Óleo", "soon", 400, 90)]));
  assertEquals(message.title, "Corsa: está chegando a hora");
  assertEquals(message.body, "Óleo: faltam cerca de 400 km");
});

Deno.test("resume lista comprida", () => {
  const items = ["a", "b", "c", "d", "e", "f"].map((n) => due(n, "late", null, -3));
  assertEquals(buildMessage(reminder(items)).body.endsWith("e mais 2"), true);
});

Deno.test("só aceita serviços de push conhecidos", () => {
  assertEquals(isPushService("https://web.push.apple.com/abc"), true);
  assertEquals(isPushService("https://web.push.apple.com.exemplo.com/abc"), false);
  assertEquals(isPushService("https://127.0.0.1/abc"), false);
});

Deno.test("tenta até três vezes quando o serviço falha", async () => {
  const replies = [503, 429, 201];
  let calls = 0;
  const response = await withRetry(() => Promise.resolve(new Response(null, { status: replies[calls++] })), async () => {});
  assertEquals([response.status, calls], [201, 3]);
});

Deno.test("não insiste numa recusa definitiva", async () => {
  let calls = 0;
  const response = await withRetry(() => { calls++; return Promise.resolve(new Response(null, { status: 410 })); }, async () => {});
  assertEquals([response.status, calls], [410, 1]);
});

Deno.test("sem rede, desiste depois da terceira", async () => {
  let calls = 0;
  const failed = await withRetry(() => { calls++; return Promise.reject(new Error("rede")); }, async () => {}).catch((e) => e.message);
  assertEquals([failed, calls], ["rede", 3]);
});
