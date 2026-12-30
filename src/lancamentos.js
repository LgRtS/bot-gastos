import { categorizar, porNome, icone, simplificar } from "./categorias.js";
import { hojeBrasil, reais, dataBR, escapar, LINHA } from "./formato.js";

const TIPOS = {
  gasto:        { icone: "💸", titulo: "Gasto" },
  receita:      { icone: "💰", titulo: "Receita" },
  investimento: { icone: "📈", titulo: "Investimento" },
  saldo:        { icone: "🏦", titulo: "Saldo investido" },
  resgate:      { icone: "↩️", titulo: "Resgate" }
};
const RENDA_CDI = /\b(cdi|cdb|lci|lca|rdb|caixinha)\b/;

function categoriaDe(item, texto, unico) {
  if (item.tipo !== "gasto") return TIPOS[item.tipo].titulo;
  // Com vários itens, a mensagem inteira confundiria as categorias
  const achada = categorizar(item.descricao, unico ? texto : "");
  return achada ?? porNome(item.categoria)?.nome ?? "Outros";
}

async function percentualCdi(item, produto, env) {
  if (!["investimento", "saldo", "resgate"].includes(item.tipo)) return null;
  if (Number(item.pct_cdi) > 0) return Number(item.pct_cdi);

  // Sem percentual informado: repete o da última aplicação no mesmo produto
  const anterior = await env.DB.prepare(
    "SELECT pct_cdi FROM lancamentos WHERE lower(produto) = lower(?) AND pct_cdi IS NOT NULL ORDER BY id DESC LIMIT 1"
  ).bind(produto).first();
  if (anterior) return anterior.pct_cdi;

  return item.tipo !== "resgate" && RENDA_CDI.test(simplificar(produto)) ? 100 : null;
}

export async function registrar(lista = [], texto, id, env) {
  const validos = lista.filter(i => Object.hasOwn(TIPOS, i.tipo) && Number.isFinite(i.valor) && i.valor > 0);
  if (!validos.length) return "🤔 Não encontrei o valor. Ex.: <i>gastei 50 no mercado</i>";

  const blocos = [];
  const comandos = [];
  for (const item of validos) {
    const data = /^\d{4}-\d{2}-\d{2}$/.test(item.data ?? "") ? item.data : hojeBrasil();
    const centavos = Math.round(item.valor * 100);
    const categoria = categoriaDe(item, texto, validos.length === 1);
    const produto = item.tipo === "gasto" || item.tipo === "receita" ? null : String(item.produto || "Outros").trim();
    const pct = await percentualCdi(item, produto, env);

    const tipo = TIPOS[item.tipo];
    const detalhe = produto
      ? `🏷️ ${escapar(produto)}${pct ? ` · ${pct}% do CDI` : ""}`
      : item.tipo === "gasto"
        ? `${icone(categoria)} ${categoria}`
        : `🏷️ ${escapar(item.descricao || categoria)}`;
    blocos.push(`${tipo.icone} <b>${tipo.titulo}: ${reais(centavos)}</b>\n${detalhe}\n🗓️ ${dataBR(data)}`);

    comandos.push(env.DB.prepare(
      "INSERT INTO lancamentos (tipo, centavos, categoria, descricao, data, original, msg_id, produto, pct_cdi) VALUES (?,?,?,?,?,?,?,?,?)"
    ).bind(item.tipo, centavos, categoria, String(item.descricao ?? ""), data, texto, id, produto, pct));
  }
  await env.DB.batch(comandos);
  return `✅ <b>Anotado!</b>\n${LINHA}\n${blocos.join("\n\n")}`;
}

export async function apagarUltimo(env) {
  const item = await env.DB.prepare(
    "DELETE FROM lancamentos WHERE id = (SELECT MAX(id) FROM lancamentos) RETURNING tipo, centavos, categoria"
  ).first();
  return item
    ? `🗑️ <b>Apagado</b>\n${escapar(item.categoria)} · ${reais(item.centavos)}`
    : "Não há lançamentos para apagar.";
}
