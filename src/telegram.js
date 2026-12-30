const BOTOES = [
  ["📊 Resumo", "🎯 Orçamentos"],
  ["📈 Investimentos", "💳 Cartões"],
  ["❓ Ajuda"]
];
const LIMITE_TELEGRAM = 4096;

const chamar = (metodo, corpo, env) =>
  fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${metodo}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(10_000)
  });

const htmlParaTexto = html =>
  String(html ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

function dividirMensagem(texto, limite = LIMITE_TELEGRAM) {
  const s = String(texto ?? "");
  if (s.length <= limite) return [s];

  const partes = [];
  let atual = "";
  for (const linha of s.split("\n")) {
    const candidata = atual ? `${atual}\n${linha}` : linha;
    if (candidata.length <= limite) {
      atual = candidata;
      continue;
    }
    if (atual) {
      partes.push(atual);
      atual = "";
    }
    if (linha.length <= limite) {
      atual = linha;
    } else {
      for (let i = 0; i < linha.length; i += limite) {
        partes.push(linha.slice(i, i + limite));
      }
    }
  }
  if (atual) partes.push(atual);
  return partes;
}

export async function enviar(chat_id, text, env) {
  const partes = dividirMensagem(text);
  const markup = { keyboard: BOTOES, resize_keyboard: true, is_persistent: true };
  let tudoOk = true;

  for (let i = 0; i < partes.length; i++) {
    const corpo = {
      chat_id,
      text: partes[i],
      parse_mode: "HTML",
      ...(i === partes.length - 1 ? { reply_markup: markup } : {})
    };
    let resposta = await chamar("sendMessage", corpo, env);

    // Fallback sem HTML se a API rejeitar a formatação (evita falha silenciosa)
    if (resposta.status === 400) {
      console.error("Telegram HTML rejeitado, reenviando texto simples:", await resposta.text());
      resposta = await chamar("sendMessage", {
        chat_id,
        text: htmlParaTexto(partes[i]),
        ...(i === partes.length - 1 ? { reply_markup: markup } : {})
      }, env);
    }

    if (!resposta.ok) {
      tudoOk = false;
      console.error("Telegram:", resposta.status, await resposta.text());
    }
  }
  return tudoOk;
}

export async function configurar(origem, env) {
  const rComandos = await chamar("setMyCommands", {
    commands: [
      { command: "resumo", description: "Análise dos gastos do mês" },
      { command: "orcamentos", description: "Limites e gastos por categoria" },
      { command: "investimentos", description: "Posição e rendimento" },
      { command: "cartoes", description: "Viradas de fatura" },
      { command: "apagar", description: "Apagar o último lançamento" },
      { command: "ajuda", description: "Como usar" }
    ]
  }, env);
  if (!rComandos.ok) {
    console.error("Telegram setMyCommands:", rComandos.status, await rComandos.text());
  }

  const r = await chamar("setWebhook", {
    url: `${origem}/webhook`,
    secret_token: env.WEBHOOK_SECRET,
    allowed_updates: ["message"]
  }, env);
  return new Response(await r.text(), {
    status: r.status,
    headers: { "content-type": "application/json" }
  });
}
