// Análise mensal com porcentagem por área e status dos orçamentos.
import { simplificar, icone, normalizarCategoria } from "./categorias.js";
import { hojeBrasil, reais, dataBR, mesValido, mesDeslocado, porcento, barra, escapar, LINHA } from "./formato.js";
import { todosOrcamentos, chavesDoOrcamento, statusOrcamento } from "./orcamentos.js";

async function doMes(mes, env) {
  const inicio = `${mes}-01`;
  const fim = `${mesDeslocado(mes, 1)}-01`;
  const { results } = await env.DB.prepare(
    "SELECT tipo, categoria, SUM(centavos) AS total FROM lancamentos WHERE data >= ? AND data < ? GROUP BY tipo, categoria"
  ).bind(inicio, fim).all();

  const totais = {};
  const areas = new Map();
  for (const { tipo, categoria, total } of results) {
    totais[tipo] = (totais[tipo] ?? 0) + total;
    if (tipo !== "gasto") continue;
    // Padroniza também os registros feitos pela versão anterior
    const nome = normalizarCategoria(categoria);
    areas.set(nome, (areas.get(nome) ?? 0) + total);
  }
  return { totais, areas: [...areas].sort((a, b) => b[1] - a[1]) };
}

export async function resumo(mes, env) {
  const mesAtual = hojeBrasil().slice(0, 7);
  if (!mesValido(mes)) mes = mesAtual;

  const [atual, anterior, orcamentos] = await Promise.all([
    doMes(mes, env),
    doMes(mesDeslocado(mes, -1), env),
    todosOrcamentos(env)
  ]);

  const orcIndividual = new Map();
  const orcConjuntos = [];
  for (const o of orcamentos) {
    const chaves = chavesDoOrcamento(o);
    if (chaves.length === 1) orcIndividual.set(chaves[0], o.limite_centavos);
    else if (chaves.length > 1) orcConjuntos.push({ ...o, chaves });
  }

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
      linhas.push(`${icone(nome)} ${escapar(nome)} — <b>${porcento(total, gasto)}</b>`);
      linhas.push(`<code>${barra(total, gasto)}</code> ${reais(total)}`);
      const limite = orcIndividual.get(simplificar(nome));
      if (limite) {
        const status = total >= limite ? "🚨" : total * 5 >= limite * 4 ? "⚠️" : "🎯";
        linhas.push(`${status} Limite: ${reais(total)} / ${reais(limite)} (${porcento(total, limite)})`);
      }
    }

    if (orcConjuntos.length) {
      const gastosPorChave = new Map(atual.areas.map(([nome, total]) => [simplificar(nome), total]));
      linhas.push("", "<b>Orçamentos conjuntos</b>");
      for (const o of orcConjuntos) {
        const totalConjunto = o.chaves.reduce((s, k) => s + (gastosPorChave.get(k) ?? 0), 0);
        const status = statusOrcamento(totalConjunto, o.limite_centavos);
        linhas.push(`${status} 🗂️ ${escapar(o.categoria)}: ${reais(totalConjunto)} / ${reais(o.limite_centavos)} (${porcento(totalConjunto, o.limite_centavos)})`);
      }
    }

    linhas.push("", "<b>🔎 Análise</b>");
    const [maior, valor] = atual.areas[0];
    linhas.push(`• Maior área: ${escapar(maior)} (${porcento(valor, gasto)})`);

    const antes = anterior.totais.gasto;
    if (antes) {
      const referencia = mes === mesAtual ? "no mês anterior inteiro" : "no mês anterior";
      if (gasto === antes) {
        linhas.push(`• Mesmo total de gastos que ${referencia}`);
      } else {
        const sentido = gasto > antes ? "a mais" : "a menos";
        linhas.push(`• ${porcento(Math.abs(gasto - antes), antes)} ${sentido} que ${referencia}`);
      }
    }
    if (receita) linhas.push(`• Os gastos consomem ${porcento(gasto, receita)} da receita`);
  }
  return linhas.join("\n");
}
