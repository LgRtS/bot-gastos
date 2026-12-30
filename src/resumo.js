// Análise mensal com porcentagem por área.
import { categorizar, porNome, icone } from "./categorias.js";
import { hojeBrasil, reais, dataBR, porcento, barra, LINHA } from "./formato.js";

const mesAnterior = mes => {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, m - 2, 1)).toISOString().slice(0, 7);
};

async function doMes(mes, env) {
  const { results } = await env.DB.prepare(
    "SELECT tipo, categoria, SUM(centavos) AS total FROM lancamentos WHERE substr(data,1,7) = ? GROUP BY tipo, categoria"
  ).bind(mes).all();

  const totais = {};
  const areas = new Map();
  for (const { tipo, categoria, total } of results) {
    totais[tipo] = (totais[tipo] ?? 0) + total;
    if (tipo !== "gasto") continue;
    // Padroniza também os registros feitos pela versão anterior
    const nome = porNome(categoria)?.nome ?? categorizar(categoria) ?? "Outros";
    areas.set(nome, (areas.get(nome) ?? 0) + total);
  }
  return { totais, areas: [...areas].sort((a, b) => b[1] - a[1]) };
}

export async function resumo(mes, env) {
  if (!/^\d{4}-\d{2}$/.test(mes ?? "")) mes = hojeBrasil().slice(0, 7);
  const [atual, anterior] = await Promise.all([doMes(mes, env), doMes(mesAnterior(mes), env)]);
  const { gasto = 0, receita = 0, investimento = 0, resgate = 0 } = atual.totais;
  if (!gasto && !receita && !investimento && !resgate) return `📭 Nenhum lançamento em ${dataBR(mes)}.`;

  const linhas = [`📊 <b>Resumo de ${dataBR(mes)}</b>`, LINHA];
  if (receita) linhas.push(`💰 Receitas: <b>${reais(receita)}</b>`);
  linhas.push(`💸 Gastos: <b>${reais(gasto)}</b>`);
  if (investimento) linhas.push(`📈 Investido: <b>${reais(investimento)}</b>`);
  if (resgate) linhas.push(`↩️ Resgatado: <b>${reais(resgate)}</b>`);

  if (gasto) {
    linhas.push("", "<b>Para onde foi o dinheiro</b>");
    for (const [nome, total] of atual.areas) {
      linhas.push(`${icone(nome)} ${nome} — <b>${porcento(total, gasto)}</b>`);
      linhas.push(`<code>${barra(total, gasto)}</code> ${reais(total)}`);
    }

    linhas.push("", "<b>🔎 Análise</b>");
    const [maior, valor] = atual.areas[0];
    linhas.push(`• Maior área: ${maior} (${porcento(valor, gasto)})`);

    const antes = anterior.totais.gasto;
    if (antes) {
      const sentido = gasto > antes ? "a mais" : "a menos";
      linhas.push(`• ${porcento(Math.abs(gasto - antes), antes)} ${sentido} que no mês anterior inteiro`);
    }
    if (receita) linhas.push(`• Os gastos consomem ${porcento(gasto, receita)} da receita`);
  }
  return linhas.join("\n");
}
