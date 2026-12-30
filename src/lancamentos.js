import { categorizar, porNome, icone, simplificar } from "./categorias.js";
import { hojeBrasil, reais, dataBR, dataValida, escapar, LINHA } from "./formato.js";
import { verificarAlertasOrcamento } from "./orcamentos.js";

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

async function percentualCdi(item, produtoChave, cacheLote, env) {
  if (!["investimento", "saldo", "resgate"].includes(item.tipo)) return null;

  const informado = item.pct_cdi === null || item.pct_cdi === undefined || item.pct_cdi === ""
    ? NaN
    : Number(item.pct_cdi);
  if (Number.isFinite(informado) && informado > 0) return informado;

  // Considera aportes do mesmo produto já processados na mesma mensagem
  if (cacheLote.has(produtoChave)) return cacheLote.get(produtoChave);

  // Sem percentual informado: repete o da última aplicação no mesmo produto
  // (inclui fallback para registros antigos ainda sem produto_chave preenchido)
  const { results } = await env.DB.prepare(
    "SELECT produto, produto_chave, pct_cdi FROM lancamentos WHERE pct_cdi IS NOT NULL AND (produto_chave = ? OR produto_chave IS NULL) ORDER BY id DESC"
  ).bind(produtoChave).all();

  const anterior = results.find(r => (r.produto_chave || simplificar(r.produto)) === produtoChave);
  if (anterior) return anterior.pct_cdi;

  return item.tipo !== "resgate" && RENDA_CDI.test(produtoChave) ? 100 : null;
}

export async function registrar(lista, texto, id, env) {
  const itens = Array.isArray(lista) ? lista : [];
  const validos = itens.filter(i =>
    i && typeof i === "object" &&
    Object.hasOwn(TIPOS, i.tipo) &&
    Number.isFinite(i.valor) &&
    Math.round(i.valor * 100) > 0
  );
  if (!validos.length) return "🤔 Não encontrei o valor. Ex.: <i>gastei 50 no mercado</i>";

  const blocos = [];
  const comandos = [];
  const cacheLote = new Map();
  const gastosDoLote = new Map();

  for (const item of validos) {
    const data = dataValida(item.data) ? item.data : hojeBrasil();
    const centavos = Math.round(item.valor * 100);
    const categoria = categoriaDe(item, texto, validos.length === 1);
    const produto = item.tipo === "gasto" || item.tipo === "receita"
      ? null
      : (String(item.produto ?? "").trim() || "Outros");
    const produtoChave = produto ? simplificar(produto) : null;
    const pct = await percentualCdi(item, produtoChave, cacheLote, env);

    if (produtoChave && pct !== null) cacheLote.set(produtoChave, pct);
    if (item.tipo === "gasto") {
      const chaveLote = `${data.slice(0, 7)}|${simplificar(categoria)}`;
      gastosDoLote.set(chaveLote, (gastosDoLote.get(chaveLote) ?? 0) + centavos);
    }

    const tipo = TIPOS[item.tipo];
    const detalhe = produto
      ? `🏷️ ${escapar(produto)}${pct ? ` · ${pct}% do CDI` : ""}`
      : item.tipo === "gasto"
        ? `${icone(categoria)} ${escapar(categoria)}`
        : `🏷️ ${escapar(item.descricao || categoria)}`;
    blocos.push(`${tipo.icone} <b>${tipo.titulo}: ${reais(centavos)}</b>\n${detalhe}\n🗓️ ${dataBR(data)}`);

    comandos.push(env.DB.prepare(
      "INSERT INTO lancamentos (tipo, centavos, categoria, descricao, data, original, msg_id, produto, produto_chave, pct_cdi) VALUES (?,?,?,?,?,?,?,?,?,?)"
    ).bind(item.tipo, centavos, categoria, String(item.descricao ?? ""), data, texto, id, produto, produtoChave, pct));
  }

  await env.DB.batch(comandos);

  let resposta = `✅ <b>Anotado!</b>\n${LINHA}\n${blocos.join("\n\n")}`;
  const alertas = await verificarAlertasOrcamento(gastosDoLote, env);
  if (alertas.length) {
    resposta += `\n\n${LINHA}\n${alertas.join("\n\n")}`;
  }
  return resposta;
}

export async function apagarUltimo(env) {
  const item = await env.DB.prepare(
    "DELETE FROM lancamentos WHERE id = (SELECT MAX(id) FROM lancamentos) RETURNING tipo, centavos, categoria, descricao, produto, data"
  ).first();
  if (!item) return "Não há lançamentos para apagar.";

  const detalhe = item.produto || item.descricao || item.categoria;
  const extra = detalhe !== item.categoria ? ` · ${escapar(detalhe)}` : "";
  return `🗑️ <b>Apagado</b>\n${escapar(item.categoria)}${extra} · ${reais(item.centavos)}\n🗓️ ${dataBR(item.data)}`;
}
