const AJUDA = `Exemplos:
• gastei 123 reais no mercado com compras
• investi 500 no CDB
• recebi 3000 de salário
• resgatei 200 da poupança
• quanto gastei este mês?
• resumo do mês passado
• apagar o último`;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Abra uma vez no navegador para ligar o Telegram a este Worker
    if (url.pathname === "/configurar") {
      if (!env.WEBHOOK_SECRET || url.searchParams.get("chave") !== env.WEBHOOK_SECRET) {
        return new Response("negado", { status: 403 });
      }
      const r = await telegram("setWebhook", {
        url: `${url.origin}/webhook`,
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ["message"]
      }, env);
      return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
    }
    if (url.pathname !== "/webhook") return new Response("Bot no ar");
    if (request.method !== "POST") return new Response("método inválido", { status: 405 });
    if (!env.WEBHOOK_SECRET || request.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) {
      return new Response("não autorizado", { status: 401 });
    }

    const update = await request.json();
    // Responde 200 logo e processa em segundo plano
    if (update.message) ctx.waitUntil(tratar(update, env));
    return new Response("ok");
  }
};

async function tratar(update, env) {
  const msg = update.message;
  if (msg.chat.type !== "private") return;

  // Enquanto MEU_CHAT_ID não existir, o bot só informa o seu ID
  if (!env.MEU_CHAT_ID) return enviar(msg.chat.id, `Seu ID é ${msg.chat.id}. Cadastre-o como MEU_CHAT_ID.`, env);
  if (String(msg.chat.id) !== String(env.MEU_CHAT_ID).trim()) return; // só você usa o bot

  // Evita gravar duas vezes se o Telegram reenviar a mesma mensagem
  const id = `tg-${update.update_id}`;
  const novo = await env.DB.prepare("INSERT OR IGNORE INTO processadas (id) VALUES (?)").bind(id).run();
  if (!novo.meta.changes) return;

  let resposta;
  try {
    if (!msg.text) resposta = "Por enquanto só entendo mensagens de texto.";
    else if (msg.text.startsWith("/")) resposta = AJUDA;
    else resposta = await executar({ id, text: { body: msg.text } }, env);
  } catch (erro) {
    console.error(erro.stack ?? erro);
    resposta = "Deu um erro e não consegui concluir. Tente de novo.";
    await env.DB.prepare("DELETE FROM processadas WHERE id = ?").bind(id).run();
  }
  await enviar(msg.chat.id, resposta, env);
}

export const hojeBrasil = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const reais = c => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = d => d.split("-").reverse().join("/");

async function interpretar(texto, env) {
  const hoje = hojeBrasil();
  const sistema = `Você transforma mensagens financeiras em português em JSON. Hoje é ${hoje}.
Responda SOMENTE com um objeto JSON:
{"acao":"registrar"|"resumo"|"apagar_ultimo"|"outro",
 "lancamentos":[{"tipo":"gasto"|"investimento"|"receita"|"resgate","valor":123.45,"categoria":"mercado","descricao":"compras","data":"AAAA-MM-DD"}],
 "mes":"AAAA-MM"}
Regras: "valor" é número em reais com ponto decimal (1.500,50 vira 1500.5; "2 mil" vira 2000).
Use "registrar" apenas se a mensagem disser que o dinheiro já foi movimentado e informar o valor. Planos e perguntas não são registro.
Categorias sugeridas: mercado, alimentação, transporte, moradia, saúde, lazer, educação, contas, renda fixa, ações, poupança, salário, outros.
"ontem" e outras datas relativas partem de hoje. "mes" só é usado em "resumo".`;

  const r = await env.AI.run(env.MODELO, {
    messages: [{ role: "system", content: sistema }, { role: "user", content: texto.slice(0, 500) }],
    temperature: 0,
    max_completion_tokens: 1024,
    chat_template_kwargs: { enable_thinking: false }
  });
  const saida = r.choices?.[0]?.message?.content ?? r.response ?? "";
  if (typeof saida === "object") return saida;
  const json = saida.match(/\{[\s\S]*\}/);
  if (!json) throw new Error("Resposta da IA sem JSON: " + saida);
  return JSON.parse(json[0]);
}

async function executar(msg, env) {
  const p = await interpretar(msg.text.body, env);
  if (p.acao === "registrar") return registrar(p.lancamentos, msg, env);
  if (p.acao === "resumo") return resumo(p.mes, env);
  if (p.acao === "apagar_ultimo") return apagarUltimo(env);
  return "Não identifiquei um lançamento.\n\n" + AJUDA;
}

async function registrar(lista, msg, env) {
  const tipos = ["gasto", "investimento", "receita", "resgate"];
  const validos = (lista ?? []).filter(l => tipos.includes(l.tipo) && Number.isFinite(l.valor) && l.valor > 0);
  if (!validos.length) return "Não entendi o valor. Ex.: gastei 50 no mercado";

  const linhas = [];
  const comandos = validos.map(l => {
    const data = /^\d{4}-\d{2}-\d{2}$/.test(l.data ?? "") ? l.data : hojeBrasil();
    const centavos = Math.round(l.valor * 100);
    const categoria = String(l.categoria || "outros").toLowerCase();
    linhas.push(`✅ ${l.tipo}: ${reais(centavos)} (${categoria}) em ${dataBR(data)}`);
    return env.DB.prepare("INSERT INTO lancamentos (tipo, centavos, categoria, descricao, data, original, msg_id) VALUES (?,?,?,?,?,?,?)")
      .bind(l.tipo, centavos, categoria, String(l.descricao ?? ""), data, msg.text.body, msg.id);
  });
  await env.DB.batch(comandos);
  return linhas.join("\n") + '\n\nErrou? Envie "apagar o último".';
}

async function resumo(mes, env) {
  if (!/^\d{4}-\d{2}$/.test(mes ?? "")) mes = hojeBrasil().slice(0, 7);
  const { results } = await env.DB.prepare(
    "SELECT tipo, categoria, SUM(centavos) AS total FROM lancamentos WHERE substr(data,1,7) = ? GROUP BY tipo, categoria ORDER BY tipo, total DESC"
  ).bind(mes).all();
  const nome = dataBR(mes);
  if (!results.length) return `Nenhum lançamento em ${nome}.`;

  let texto = `📊 Resumo de ${nome}`;
  for (const tipo of ["receita", "gasto", "investimento", "resgate"]) {
    const itens = results.filter(r => r.tipo === tipo);
    if (!itens.length) continue;
    texto += `\n\n${tipo.toUpperCase()}: ${reais(itens.reduce((s, r) => s + r.total, 0))}`;
    for (const r of itens) texto += `\n• ${r.categoria}: ${reais(r.total)}`;
  }
  return texto;
}

async function apagarUltimo(env) {
  const u = await env.DB.prepare("DELETE FROM lancamentos WHERE id = (SELECT MAX(id) FROM lancamentos) RETURNING tipo, centavos, categoria").first();
  return u ? `🗑️ Apagado: ${u.tipo} de ${reais(u.centavos)} (${u.categoria})` : "Não há lançamentos para apagar.";
}

const telegram = (metodo, corpo, env) => fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${metodo}`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(corpo)
});

async function enviar(chat_id, text, env) {
  const r = await telegram("sendMessage", { chat_id, text }, env);
  if (!r.ok) console.error("Falha ao responder:", r.status, await r.text());
}
