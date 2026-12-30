const BOTOES = [["📊 Resumo", "📈 Investimentos"], ["💳 Cartões", "❓ Ajuda"]];

const chamar = (metodo, corpo, env) =>
  fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${metodo}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo)
  });

export async function enviar(chat_id, text, env) {
  const resposta = await chamar("sendMessage", {
    chat_id,
    text,
    parse_mode: "HTML",
    reply_markup: { keyboard: BOTOES, resize_keyboard: true, is_persistent: true }
  }, env);
  if (!resposta.ok) console.error("Telegram:", resposta.status, await resposta.text());
  return resposta.ok;
}

export async function configurar(origem, env) {
  await chamar("setMyCommands", {
    commands: [
      { command: "resumo", description: "Análise dos gastos do mês" },
      { command: "investimentos", description: "Posição e rendimento" },
      { command: "cartoes", description: "Viradas de fatura" },
      { command: "apagar", description: "Apagar o último lançamento" },
      { command: "ajuda", description: "Como usar" }
    ]
  }, env);
  const r = await chamar("setWebhook", {
    url: `${origem}/webhook`,
    secret_token: env.WEBHOOK_SECRET,
    allowed_updates: ["message"]
  }, env);
  return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
}
