// Dias de virada da fatura e alertas.
import { enviar } from "./telegram.js";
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

export async function salvarCartao(cartao = {}, env) {
  const nome = String(cartao.nome || "Cartão BB").trim();
  const dia = Number(cartao.dia);
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    return "🤔 Qual o dia da virada? Ex.: <i>a fatura do Ourocard vira dia 5</i>";
  }
  const pedida = Number(cartao.antecedencia);
  const antecedencia = Number.isInteger(pedida) && pedida > 0 && pedida <= 20 ? pedida : 3;

  await env.DB.prepare(
    "INSERT INTO cartoes (nome, dia, antecedencia) VALUES (?,?,?) ON CONFLICT(nome) DO UPDATE SET dia = excluded.dia, antecedencia = excluded.antecedencia"
  ).bind(nome, dia, antecedencia).run();

  const { data, faltam } = proximaVirada(dia);
  return `💳 <b>${escapar(nome)} salvo!</b>\n🗓️ Próxima virada: ${dataBR(data)} (${prazo(faltam)})\n🔔 Aviso ${antecedencia} dia(s) antes`;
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
  const r = await env.DB.prepare("DELETE FROM cartoes WHERE lower(nome) = lower(?)").bind(String(nome ?? "")).run();
  return r.meta.changes ? "🗑️ Cartão removido." : "Não encontrei esse cartão. Toque em 💳 Cartões para ver os nomes.";
}

// Avisa na antecedência escolhida, na véspera e no dia
export async function avisarViradas(env, hoje = hojeBrasil()) {
  if (!env.MEU_CHAT_ID) return;
  for (const c of await todos(env)) {
    const { data, faltam } = proximaVirada(c.dia, hoje);
    if (![c.antecedencia, 1, 0].includes(faltam)) continue;
    await enviar(env.MEU_CHAT_ID,
      `🔔 <b>A fatura do ${escapar(c.nome)} vira ${prazo(faltam)}</b>\n🗓️ ${dataBR(data)}`, env);
  }
}
