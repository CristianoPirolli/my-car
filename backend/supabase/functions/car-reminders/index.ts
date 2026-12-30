// Avisos do carro. O agendador do banco chama esta função todo dia de manhã.
//
// Na primeira execução ela cria o par de chaves dos avisos e guarda no banco,
// então não há segredo para cadastrar à mão. Só o banco conhece a chave exigida
// no cabeçalho x-car-key.

import { withSupabase } from "npm:@supabase/server@^1";
import { generateRequestDetails, generateVAPIDKeys } from "npm:web-push@^4";
import { buildMessage, isPushService, type Reminder, withRetry } from "./message.ts";

const SUBJECT = "https://github.com/CristianoPirolli/my-car";

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    const key = req.headers.get("x-car-key");
    if (!key) return Response.json({ error: "não autorizado" }, { status: 401 });
    // deno-lint-ignore no-explicit-any
    const admin = ctx.supabaseAdmin as any;

    const fresh = generateVAPIDKeys();
    const keys = await admin.rpc("car_push_keys", { p_key: key, p_public: fresh.publicKey, p_private: fresh.privateKey });
    if (keys.error) throw keys.error;
    if (!keys.data) return Response.json({ error: "não autorizado" }, { status: 401 });
    const vapidDetails = { subject: SUBJECT, publicKey: keys.data.public, privateKey: keys.data.private };

    const { retry } = await req.json().catch(() => ({ retry: false }));
    const { data, error } = await admin.rpc("car_due_reminders", { p_key: key, p_retry: retry === true });
    if (error) throw error;

    let sent = 0;
    let failed = 0;
    await Promise.all((data as Reminder[]).map(async (reminder) => {
      const payload = JSON.stringify(buildMessage(reminder));
      const results = await Promise.allSettled(reminder.subscriptions.map(async (sub) => {
        if (!isPushService(sub.endpoint)) return false;
        const request = generateRequestDetails(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { vapidDetails, TTL: 24 * 60 * 60 },
        );
        const response = await withRetry(() => fetch(request.endpoint, {
          method: request.method,
          headers: request.headers as Record<string, string>,
          body: request.body as BodyInit,
          redirect: "error",
        }));
        if (response.ok) return true;
        if (response.status === 404 || response.status === 410) {
          // O aparelho desinstalou o app ou desligou os avisos.
          await admin.from("car_push_subscriptions").delete().eq("endpoint", sub.endpoint);
        } else console.error("push recusado", response.status, await response.text());
        return false;
      }));
      for (const r of results) if (r.status === "rejected") console.error("push não enviado", r.reason);
      if (results.some((r) => r.status === "fulfilled" && r.value)) {
        sent++;
        // Sem esta confirmação, o agendador tenta de novo mais tarde.
        const done = await admin.rpc("car_confirm_reminder", { p_key: key, p_car: reminder.car_id, p_due: reminder.due });
        if (done.error) console.error("aviso enviado, mas não confirmado", done.error);
      } else failed++;
    }));
    return Response.json({ cars: data.length, sent, failed });
  }),
};
