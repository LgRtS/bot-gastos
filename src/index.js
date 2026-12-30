// Ponto de entrada: recebe o Telegram e executa o alerta diário.
import { executar } from "./acoes.js";
import { avisarViradas } from "./cartoes.js";
import { configurar, enviar } from "./telegram.js";
import { escapar } from "./formato.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/configurar") {
      if (!env.WEBHOOK_SECRET || url.searchParams.get("chave") !== env.WEBHOOK_SECRET) {
        return new Response("negado", { status: 403 });
      }
      return configurar(url.origin, env);
    }

    if (url.pathname !== "/webhook") return new Response("Bot no ar");

    const segredo = request.headers.get("x-telegram-bot-api-secret-token");
    if (request.method !== "POST" || !env.WEBHOOK_SECRET || segredo !== env.WEBHOOK_SECRET) {
      return new Response("não autorizado", { status: 401 });
    }

    const update = await request.json();
    if (update.message) ctx.waitUntil(tratar(update, env));
    return new Response("ok");
  },

  // Chamado pelo Cron Trigger definido no wrangler.jsonc
  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(avisarViradas(env));
  }
};

async function tratar({ update_id, message }, env) {
  const chat = message.chat;
  if (chat.type !== "private") return;
  if (!env.MEU_CHAT_ID) return enviar(chat.id, `Seu ID é <code>${chat.id}</code>. Cadastre-o como MEU_CHAT_ID.`, env);
  if (String(chat.id) !== String(env.MEU_CHAT_ID).trim()) return;

  // Impede registro duplicado quando o Telegram reenvia a mensagem
  const id = `tg-${update_id}`;
  const novo = await env.DB.prepare("INSERT OR IGNORE INTO processadas (id) VALUES (?)").bind(id).run();
  if (!novo.meta.changes) return;

  let resposta;
  try {
    resposta = message.text
      ? await executar(message.text, id, env)
      : "Por enquanto só entendo mensagens de texto.";
  } catch (erro) {
    console.error(erro.stack ?? erro);
    resposta = `⚠️ ${escapar("Não consegui concluir. Tente de novo.")}`;
    await env.DB.prepare("DELETE FROM processadas WHERE id = ?").bind(id).run();
  }
  await enviar(chat.id, resposta, env);
}
