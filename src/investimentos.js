// Posição dos investimentos com rendimento pela taxa CDI do Banco Central.
import { hojeBrasil, reais, dataBR, porcento, escapar, LINHA } from "./formato.js";
import { simplificar } from "./categorias.js";

// Série 12 do SGS: CDI diário, em % ao dia
async function buscarCdi(desde) {
  const url = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json" +
    `&dataInicial=${dataBR(desde)}&dataFinal=${dataBR(hojeBrasil())}`;
  try {
    const r = await fetch(url, { headers: { accept: "application/json" } });
    if (r.status === 404) return []; // ainda não há taxa publicada no período
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()).map(d => ({ data: d.data.split("/").reverse().join("-"), taxa: Number(d.valor) / 100 }));
  } catch (erro) {
    console.error("CDI indisponível:", erro.message);
    return null;
  }
}

export const corrigir = (centavos, pct, desde, cdi, hoje = hojeBrasil()) =>
  cdi.filter(d => d.data >= desde && d.data < hoje)
     .reduce((valor, d) => valor * (1 + d.taxa * pct / 100), centavos);

export async function investimentos(env) {
  const { results } = await env.DB.prepare(
    "SELECT tipo, centavos, data, produto, pct_cdi FROM lancamentos WHERE tipo IN ('investimento','saldo','resgate') ORDER BY data"
  ).all();
  if (!results.length) return "📭 Nenhum investimento registrado.";

  const comCdi = results.filter(r => r.pct_cdi);
  const cdi = comCdi.length ? await buscarCdi(comCdi[0].data) : [];

  const carteira = new Map();
  for (const item of results) {
    const nome = item.produto || "Outros";
    const chave = simplificar(nome);
    const p = carteira.get(chave) ?? { nome, aplicado: 0, atual: 0, pct: null };
    const sinal = item.tipo === "resgate" ? -1 : 1;
    p.aplicado += sinal * item.centavos;
    p.atual += sinal * (item.pct_cdi && cdi ? corrigir(item.centavos, item.pct_cdi, item.data, cdi) : item.centavos);
    p.pct = item.pct_cdi ?? p.pct;
    carteira.set(chave, p);
  }

  const posicoes = [...carteira.values()].filter(p => Math.round(p.atual) > 0).sort((a, b) => b.atual - a.atual);
  if (!posicoes.length) return "📭 Não há saldo investido.";
  const total = posicoes.reduce((s, p) => s + p.atual, 0);

  const linhas = [`📈 <b>Seus investimentos</b>`, LINHA, `Total: <b>${reais(total)}</b>`];
  for (const p of posicoes) {
    linhas.push("", `🏷️ <b>${escapar(p.nome)}</b>${p.pct ? ` · ${p.pct}% do CDI` : ""}`);
    linhas.push(`${reais(p.atual)} (${porcento(p.atual, total)} da carteira)`);
    if (p.pct && cdi) linhas.push(`Rendimento bruto: ${reais(p.atual - p.aplicado)}`);
  }
  linhas.push("", cdi
    ? "<i>Estimativa bruta, sem IR e IOF. Confira o valor oficial no app do BB.</i>"
    : "⚠️ <i>Taxa CDI indisponível agora. Valores sem rendimento.</i>");
  return linhas.join("\n");
}
