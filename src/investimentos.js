// Posição dos investimentos com rendimento pela taxa CDI do Banco Central.
import { hojeBrasil, reais, dataBR, porcento, escapar, LINHA } from "./formato.js";
import { simplificar } from "./categorias.js";

// Série 12 do SGS: CDI diário, em % ao dia
async function buscarCdi(desde, hoje = hojeBrasil()) {
  if (!desde || desde > hoje) return [];
  const url = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json" +
    `&dataInicial=${dataBR(desde)}&dataFinal=${dataBR(hoje)}`;
  try {
    const r = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(5000)
    });
    if (r.status === 404) return []; // ainda não há taxa publicada no período
    if (!r.ok) throw new Error(`HTTP ${r.status}`);

    const dados = await r.json();
    if (!Array.isArray(dados)) throw new Error("Formato de resposta inesperado do BCB");

    return dados
      .map(d => {
        if (typeof d?.data !== "string" || !/^\d{2}\/\d{2}\/\d{4}$/.test(d.data)) return null;
        const taxa = Number(d.valor) / 100;
        if (!Number.isFinite(taxa)) return null;
        return { data: d.data.split("/").reverse().join("-"), taxa };
      })
      .filter(Boolean);
  } catch (erro) {
    console.error("CDI indisponível:", erro.message);
    return null;
  }
}

export const corrigir = (centavos, pct, desde, cdi, hoje = hojeBrasil()) => {
  if (!Array.isArray(cdi) || !cdi.length) return centavos;
  return cdi
    .filter(d => d.data >= desde && d.data < hoje)
    .reduce((valor, d) => valor * (1 + (d.taxa * pct) / 100), centavos);
};

export async function investimentos(env) {
  const { results } = await env.DB.prepare(
    "SELECT tipo, centavos, data, produto, produto_chave, pct_cdi FROM lancamentos WHERE tipo IN ('investimento','saldo','resgate') ORDER BY data, id"
  ).all();
  if (!results.length) return "📭 Nenhum investimento registrado.";

  const hoje = hojeBrasil();
  const comCdi = results.filter(r => r.pct_cdi && r.data <= hoje);
  const cdi = comCdi.length ? await buscarCdi(comCdi[0].data, hoje) : [];

  const carteira = new Map();
  for (const item of results) {
    const nome = item.produto || "Outros";
    const chave = item.produto_chave || simplificar(nome);
    const p = carteira.get(chave) ?? {
      nome,
      aplicado: 0,
      atual: 0,
      pct: null,
      pcts: new Set(),
      temResgateSemCdi: false
    };
    const sinal = item.tipo === "resgate" ? -1 : 1;
    p.aplicado += sinal * item.centavos;
    p.atual += sinal * (item.pct_cdi && Array.isArray(cdi) ? corrigir(item.centavos, item.pct_cdi, item.data, cdi, hoje) : item.centavos);
    if (item.pct_cdi) {
      p.pct = item.pct_cdi;
      p.pcts.add(item.pct_cdi);
    } else if (item.tipo === "resgate") {
      p.temResgateSemCdi = true;
    }
    carteira.set(chave, p);
  }

  // Arredonda cada posição antes de somar para evitar diferença de R$ 0,01 no total
  const posicoes = [...carteira.values()]
    .map(p => ({ ...p, aplicado: Math.round(p.aplicado), atual: Math.round(p.atual) }))
    .filter(p => p.atual > 0)
    .sort((a, b) => b.atual - a.atual);

  if (!posicoes.length) return "📭 Não há saldo investido.";
  const total = posicoes.reduce((s, p) => s + p.atual, 0);

  const linhas = ["📈 <b>Seus investimentos</b>", LINHA, `Total: <b>${reais(total)}</b>`];
  for (const p of posicoes) {
    const rotuloPct = p.pcts.size === 1
      ? ` · ${p.pct}% do CDI`
      : p.pcts.size > 1
        ? ` · CDI variado (${[...p.pcts].join("% / ")}%)`
        : "";
    linhas.push("", `🏷️ <b>${escapar(p.nome)}</b>${rotuloPct}`);
    linhas.push(`${reais(p.atual)} (${porcento(p.atual, total)} da carteira)`);
    if (p.pcts.size > 0 && Array.isArray(cdi)) {
      linhas.push(`Rendimento bruto: ${reais(p.atual - p.aplicado)}`);
      if (p.temResgateSemCdi) {
        linhas.push("<i>Obs.: há resgate sem % do CDI registrado neste ativo.</i>");
      }
    }
  }
  linhas.push("", Array.isArray(cdi)
    ? "<i>Estimativa bruta, sem IR e IOF. Confira o valor oficial no app do seu banco.</i>"
    : "⚠️ <i>Taxa CDI indisponível agora. Valores sem rendimento.</i>");
  return linhas.join("\n");
}
