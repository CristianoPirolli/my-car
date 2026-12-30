// Avisos do carro. O agendador do banco chama esta função todo dia de manhã.
//
// Na primeira execução ela cria o par de chaves dos avisos e guarda no banco,
// então não há segredo para cadastrar à mão. Só o banco conhece a chave exigida
// no cabeçalho x-car-key.

import { withSupabase } from "npm:@supabase/server@^1";
import { generateRequestDetails, generateVAPIDKeys } from "npm:web-push@^4";
import { buildMessage, isPushService, type Reminder } from "./message.ts";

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

    const { data, error } = await admin.rpc("car_claim_reminders", { p_key: key });
    if (error) throw error;

    let sent = 0;
    await Promise.allSettled((data as Reminder[]).flatMap((reminder) => {
      const payload = JSON.stringify(buildMessage(reminder));
      return reminder.subscriptions.map(async (sub) => {
        if (!isPushService(sub.endpoint)) return;
        const request = generateRequestDetails(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { vapidDetails, TTL: 24 * 60 * 60 },
        );
        const response = await fetch(request.endpoint, {
          method: request.method,
          headers: request.headers as Record<string, string>,
          body: request.body as BodyInit,
          redirect: "error",
        });
        if (response.ok) sent++;
        else if (response.status === 404 || response.status === 410) {
          // O aparelho desinstalou o app ou desligou os avisos.
          await admin.from("car_push_subscriptions").delete().eq("endpoint", sub.endpoint);
        } else console.error("push recusado", response.status, await response.text());
      });
    }));
    return Response.json({ cars: data.length, sent });
  }),
};
