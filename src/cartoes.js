// Dias de virada da fatura e alertas.
import { enviar } from "./telegram.js";
import { simplificar } from "./categorias.js";
import { hojeBrasil, dataBR, escapar, LINHA } from "./formato.js";

const DIA_MS = 86_400_000;

// Em meses curtos, o dia 31 (ou 30) cai no último dia do mês
export function proximaVirada(dia, hoje = hojeBrasil()) {
  const [ano, mes] = hoje.split("-").map(Number);
  const noMes = m => {
    const ultimo = new Date(Date.UTC(ano, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(ano, m, Math.min(dia, ultimo))).toISOString().slice(0, 10);
  };
  const data = noMes(mes - 1) >= hoje ? noMes(mes - 1) : noMes(mes);
  return { data, faltam: (Date.parse(data) - Date.parse(hoje)) / DIA_MS };
}

const prazo = faltam => faltam === 0 ? "é hoje" : faltam === 1 ? "é amanhã" : `em ${faltam} dias`;

const todos = async env => (await env.DB.prepare("SELECT * FROM cartoes ORDER BY nome").all()).results;

const chaveDe = cartao => cartao.nome_chave || simplificar(cartao.nome);

export async function salvarCartao(cartao, env) {
  const c = cartao && typeof cartao === "object" ? cartao : {};
  const nome = String(c.nome ?? "").trim() || "Cartão";
  const chave = simplificar(nome);
  const dia = Number(c.dia);
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    return "🤔 Qual o dia da virada? Ex.: <i>a fatura do Ourocard vira dia 5</i>";
  }

  // Trata null/undefined/"" explicitamente para não virar Number(null) === 0
  const pedida = c.antecedencia === null || c.antecedencia === undefined || c.antecedencia === ""
    ? NaN
    : Number(c.antecedencia);
  const antecedencia = Number.isInteger(pedida) && pedida >= 0 && pedida <= 20 ? pedida : 3;

  const existente = (await todos(env)).find(item => chaveDe(item) === chave);
  if (existente) {
    await env.DB.prepare(
      "UPDATE cartoes SET nome = ?, nome_chave = ?, dia = ?, antecedencia = ? WHERE nome = ?"
    ).bind(nome, chave, dia, antecedencia, existente.nome).run();
  } else {
    await env.DB.prepare(
      "INSERT INTO cartoes (nome, nome_chave, dia, antecedencia) VALUES (?,?,?,?) ON CONFLICT(nome) DO UPDATE SET nome_chave = excluded.nome_chave, dia = excluded.dia, antecedencia = excluded.antecedencia"
    ).bind(nome, chave, dia, antecedencia).run();
  }

  const { data, faltam } = proximaVirada(dia);
  const avisoTexto = antecedencia === 0
    ? "🔔 Aviso no dia da virada"
    : `🔔 Aviso ${antecedencia} dia(s) antes (e na véspera/no dia)`;
  return `💳 <b>${escapar(nome)} salvo!</b>\n🗓️ Próxima virada: ${dataBR(data)} (${prazo(faltam)})\n${avisoTexto}`;
}

export async function listarCartoes(env) {
  const cartoes = await todos(env);
  if (!cartoes.length) return "💳 Nenhum cartão. Ex.: <i>a fatura do Ourocard vira dia 5</i>";
  const itens = cartoes.map(c => {
    const { data, faltam } = proximaVirada(c.dia);
    return `💳 <b>${escapar(c.nome)}</b> · dia ${c.dia}\n${dataBR(data)} (${prazo(faltam)})`;
  });
  return `<b>Viradas de fatura</b>\n${LINHA}\n${itens.join("\n\n")}`;
}

export async function removerCartao(nome, env) {
  const chave = simplificar(nome);
  if (!chave) return "Não encontrei esse cartão. Toque em 💳 Cartões para ver os nomes.";
  const existente = (await todos(env)).find(item => chaveDe(item) === chave);
  if (!existente) return "Não encontrei esse cartão. Toque em 💳 Cartões para ver os nomes.";
  await env.DB.prepare("DELETE FROM cartoes WHERE nome = ?").bind(existente.nome).run();
  return `🗑️ Cartão <b>${escapar(existente.nome)}</b> removido.`;
}

// Avisa na antecedência escolhida, na véspera e no dia (ou só no dia se antecedencia = 0)
export async function avisarViradas(env, hoje = hojeBrasil()) {
  if (!env.MEU_CHAT_ID) return;
  for (const c of await todos(env)) {
    const { data, faltam } = proximaVirada(c.dia, hoje);
    const diasAviso = c.antecedencia === 0 ? [0] : [c.antecedencia, 1, 0];
    if (!diasAviso.includes(faltam)) continue;
    try {
      await enviar(
        env.MEU_CHAT_ID,
        `🔔 <b>A fatura do ${escapar(c.nome)} vira ${prazo(faltam)}</b>\n🗓️ ${dataBR(data)}`,
        env
      );
    } catch (erro) {
      console.error(`Erro ao avisar cartão ${c.nome}:`, erro.message);
    }
  }
}
