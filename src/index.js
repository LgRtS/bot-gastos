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

    if (url.pathname === "/privacidade") {
      return new Response("Bot de uso pessoal. Os dados enviados são usados apenas para registrar as finanças do próprio dono e não são vendidos nem compartilhados para publicidade. As mensagens passam pela Meta (WhatsApp) e pela Cloudflare. Para excluir os dados, o dono apaga o banco de dados.",
        { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    if (url.pathname !== "/webhook") return new Response("Bot no ar");

    // Verificação inicial feita pela Meta
    if (request.method === "GET") {
      const ok = url.searchParams.get("hub.mode") === "subscribe" &&
        url.searchParams.get("hub.verify_token") === env.VERIFY_TOKEN;
      return new Response(ok ? url.searchParams.get("hub.challenge") : "negado", { status: ok ? 200 : 403 });
    }
    if (request.method !== "POST") return new Response("método inválido", { status: 405 });

    const corpo = await request.text();
    if (!(await assinaturaValida(corpo, request.headers.get("x-hub-signature-256"), env.APP_SECRET))) {
      return new Response("assinatura inválida", { status: 401 });
    }

    const dados = JSON.parse(corpo);
    const mensagens = (dados.entry ?? []).flatMap(e => e.changes ?? []).flatMap(c => c.value?.messages ?? []);
    // Responde 200 logo e processa em segundo plano
    ctx.waitUntil((async () => {
      for (const m of mensagens) await tratar(m, env);
    })());
    return new Response("ok");
  }
};

async function assinaturaValida(corpo, cabecalho, segredo) {
  if (!cabecalho?.startsWith("sha256=") || !segredo) return false;
  const enc = new TextEncoder();
  const chave = await crypto.subtle.importKey("raw", enc.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", chave, enc.encode(corpo)));
  const esperado = "sha256=" + [...mac].map(b => b.toString(16).padStart(2, "0")).join("");
  if (esperado.length !== cabecalho.length) return false;
  let dif = 0;
  for (let i = 0; i < esperado.length; i++) dif |= esperado.charCodeAt(i) ^ cabecalho.charCodeAt(i);
  return dif === 0;
}

// Celulares brasileiros às vezes chegam sem o 9 extra
export function normalizar(numero) {
  const n = String(numero ?? "").replace(/\D/g, "");
  return n.length === 13 && n.startsWith("55") && n[4] === "9" ? n.slice(0, 4) + n.slice(5) : n;
}

async function tratar(msg, env) {
  if (normalizar(msg.from) !== normalizar(env.MEU_NUMERO)) return; // só você usa o bot

  // Evita gravar duas vezes se a Meta reenviar a mesma mensagem
  const novo = await env.DB.prepare("INSERT OR IGNORE INTO processadas (id) VALUES (?)").bind(msg.id).run();
  if (!novo.meta.changes) return;

  let resposta;
  try {
    resposta = msg.type === "text" ? await executar(msg, env) : "Por enquanto só entendo mensagens de texto.";
  } catch (erro) {
    console.error(erro.stack ?? erro);
    resposta = "Deu um erro e não consegui concluir. Tente de novo.";
    await env.DB.prepare("DELETE FROM processadas WHERE id = ?").bind(msg.id).run();
  }
  await enviar(msg.from, resposta, env);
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
    texto += `\n\n*${tipo}: ${reais(itens.reduce((s, r) => s + r.total, 0))}*`;
    for (const r of itens) texto += `\n• ${r.categoria}: ${reais(r.total)}`;
  }
  return texto;
}

async function apagarUltimo(env) {
  const u = await env.DB.prepare("DELETE FROM lancamentos WHERE id = (SELECT MAX(id) FROM lancamentos) RETURNING tipo, centavos, categoria").first();
  return u ? `🗑️ Apagado: ${u.tipo} de ${reais(u.centavos)} (${u.categoria})` : "Não há lançamentos para apagar.";
}

async function enviar(para, texto, env) {
  const r = await fetch(`https://graph.facebook.com/${env.GRAPH_VERSION}/${env.PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", text: { body: texto } })
  });
  if (!r.ok) console.error("Falha ao responder:", r.status, await r.text());
}
