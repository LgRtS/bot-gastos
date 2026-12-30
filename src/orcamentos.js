// Orçamentos mensais por categoria, com alertas ao atingir 80% e 100%.
import { CATEGORIAS, simplificar, porNome, categorizar, icone, normalizarCategoria } from "./categorias.js";
import { hojeBrasil, reais, dataBR, mesValido, mesDeslocado, porcento, barra, escapar, LINHA } from "./formato.js";

// Equivalência exata sem ponto flutuante para 80% (centavos * 5 >= limite * 4)
const atingiu80 = (centavos, limite) => centavos * 5 >= limite * 4;
const valor80 = limite => Math.ceil((limite * 4) / 5);

const resolverCategoria = entrada => {
  const texto = String(entrada ?? "").trim();
  if (!texto) return null;
  const direta = porNome(texto);
  if (direta) return direta;
  const inferida = categorizar(texto);
  return inferida ? porNome(inferida) : null;
};

export const todosOrcamentos = async env =>
  (await env.DB.prepare("SELECT categoria_chave, categoria, limite_centavos FROM orcamentos ORDER BY categoria").all()).results;

export async function gastosPorCategoriaNoMes(mes, env) {
  const inicio = `${mes}-01`;
  const fim = `${mesDeslocado(mes, 1)}-01`;
  const { results } = await env.DB.prepare(
    "SELECT categoria, SUM(centavos) AS total FROM lancamentos WHERE tipo = 'gasto' AND data >= ? AND data < ? GROUP BY categoria"
  ).bind(inicio, fim).all();

  const mapa = new Map();
  for (const { categoria, total } of results) {
    const chave = simplificar(normalizarCategoria(categoria));
    mapa.set(chave, (mapa.get(chave) ?? 0) + total);
  }
  return mapa;
}

function statusEmoji(gasto, limite) {
  if (gasto >= limite) return "🚨";
  if (atingiu80(gasto, limite)) return "⚠️";
  return "🟢";
}

function linhaSaldo(gasto, limite) {
  if (gasto > limite) return `Excedido em ${reais(gasto - limite)}`;
  if (gasto === limite) return "Limite atingido";
  return `Restam ${reais(limite - gasto)}`;
}

export async function salvarOrcamento(orcamento, env) {
  const o = orcamento && typeof orcamento === "object" ? orcamento : {};
  const categoria = resolverCategoria(o.categoria);
  if (!categoria) {
    const opcoes = CATEGORIAS.map(c => c.nome).join(", ");
    return `🤔 Não reconheci a categoria. Opções: ${opcoes}.\nEx.: <i>limite de 600 em delivery</i>`;
  }

  const rawLimite = o.limite ?? o.valor;
  const valor = rawLimite === null || rawLimite === undefined || rawLimite === ""
    ? NaN
    : Number(rawLimite);
  const limiteCentavos = Number.isFinite(valor) ? Math.round(valor * 100) : 0;

  if (limiteCentavos <= 0) {
    const exemplo = simplificar(categoria.nome);
    return `🤔 Qual o valor do limite? Ex.: <i>limite de 600 em ${escapar(exemplo)}</i>\nPara remover: <i>remover limite de ${escapar(exemplo)}</i>`;
  }

  const chave = simplificar(categoria.nome);
  await env.DB.prepare(
    "INSERT INTO orcamentos (categoria_chave, categoria, limite_centavos) VALUES (?,?,?) " +
    "ON CONFLICT(categoria_chave) DO UPDATE SET categoria = excluded.categoria, limite_centavos = excluded.limite_centavos"
  ).bind(chave, categoria.nome, limiteCentavos).run();

  const gastos = await gastosPorCategoriaNoMes(hojeBrasil().slice(0, 7), env);
  const gastoAtual = gastos.get(chave) ?? 0;

  const linhas = [
    "🎯 <b>Orçamento salvo!</b>",
    LINHA,
    `${icone(categoria.nome)} <b>${escapar(categoria.nome)}</b> · ${reais(limiteCentavos)}/mês`,
    `🔔 Avisos em 80% (${reais(valor80(limiteCentavos))}) e 100% (${reais(limiteCentavos)})`,
    "",
    `Mês atual: <b>${reais(gastoAtual)}</b> (${porcento(gastoAtual, limiteCentavos)})`,
    `<code>${barra(gastoAtual, limiteCentavos)}</code>`
  ];

  if (gastoAtual >= limiteCentavos) {
    linhas.push(`🚨 <i>${gastoAtual > limiteCentavos ? "Você já ultrapassou o novo limite" : "Você já atingiu 100% do novo limite"}.</i>`);
  } else if (atingiu80(gastoAtual, limiteCentavos)) {
    linhas.push("⚠️ <i>Você já passou de 80% do novo limite.</i>");
  }
  return linhas.join("\n");
}

export async function listarOrcamentos(mes, env) {
  const alvo = mesValido(mes) ? mes : hojeBrasil().slice(0, 7);
  const [orcamentos, gastos] = await Promise.all([
    todosOrcamentos(env),
    gastosPorCategoriaNoMes(alvo, env)
  ]);

  if (!orcamentos.length) {
    return "🎯 Nenhum orçamento definido ainda.\nEx.: <i>limite de 600 em delivery</i>";
  }

  const itens = orcamentos
    .map(o => {
      const gasto = gastos.get(o.categoria_chave) ?? 0;
      const ratio = gasto / o.limite_centavos;
      return { ...o, gasto, ratio };
    })
    .sort((a, b) => b.ratio - a.ratio || a.categoria.localeCompare(b.categoria, "pt-BR"));

  const linhas = [`🎯 <b>Orçamentos de ${dataBR(alvo)}</b>`, LINHA];

  if (itens.length > 1) {
    const totalLimite = itens.reduce((s, i) => s + i.limite_centavos, 0);
    const totalGasto = itens.reduce((s, i) => s + i.gasto, 0);
    linhas.push(`Total: <b>${reais(totalGasto)}</b> / ${reais(totalLimite)} (${porcento(totalGasto, totalLimite)})`);
  }

  for (const item of itens) {
    linhas.push(
      "",
      `${statusEmoji(item.gasto, item.limite_centavos)} ${icone(item.categoria)} <b>${escapar(item.categoria)}</b> — <b>${porcento(item.gasto, item.limite_centavos)}</b>`,
      `<code>${barra(item.gasto, item.limite_centavos)}</code> ${reais(item.gasto)} / ${reais(item.limite_centavos)}`,
      linhaSaldo(item.gasto, item.limite_centavos)
    );
  }
  return linhas.join("\n");
}

export async function removerOrcamento(categoriaEntrada, env) {
  const resolvida = resolverCategoria(categoriaEntrada);
  const chave = resolvida ? simplificar(resolvida.nome) : simplificar(categoriaEntrada);
  if (!chave) return "Não encontrei esse orçamento. Use /orcamentos para ver os limites ativos.";

  const r = await env.DB.prepare(
    "DELETE FROM orcamentos WHERE categoria_chave = ? RETURNING categoria"
  ).bind(chave).first();

  return r
    ? `🗑️ Orçamento de <b>${escapar(r.categoria)}</b> removido.`
    : "Não encontrei orçamento para essa categoria. Use /orcamentos para ver os limites ativos.";
}

// Recebe o mapa de gastos somados neste lote (chave "AAAA-MM|categoria_chave")
// e retorna os alertas disparados ao cruzar 80% ou 100% (depois do INSERT já gravado).
export async function verificarAlertasOrcamento(adicionados, env) {
  if (!adicionados || !adicionados.size) return [];

  const orcamentos = await todosOrcamentos(env);
  if (!orcamentos.length) return [];

  const orcMap = new Map(orcamentos.map(o => [o.categoria_chave, o]));
  const mesesAfetados = new Set();
  for (const chaveLote of adicionados.keys()) {
    const [mes, catChave] = chaveLote.split("|");
    if (orcMap.has(catChave)) mesesAfetados.add(mes);
  }
  if (!mesesAfetados.size) return [];

  const gastosPorMes = new Map();
  await Promise.all([...mesesAfetados].map(async mes => {
    gastosPorMes.set(mes, await gastosPorCategoriaNoMes(mes, env));
  }));

  const mesAtual = hojeBrasil().slice(0, 7);
  const alertas = [];

  for (const [chaveLote, somaLote] of adicionados.entries()) {
    const [mes, catChave] = chaveLote.split("|");
    const orc = orcMap.get(catChave);
    if (!orc || somaLote <= 0) continue;

    const depois = gastosPorMes.get(mes)?.get(catChave) ?? 0;
    const antes = Math.max(0, depois - somaLote);
    const limite = orc.limite_centavos;
    const sufixoMes = mes === mesAtual ? "" : ` (${dataBR(mes)})`;
    const nome = escapar(orc.categoria);

    if (antes < limite && depois >= limite) {
      const titulo = depois > limite ? "Limite ultrapassado" : "Limite atingido";
      alertas.push(
        `🚨 <b>${titulo} · ${nome}${sufixoMes}</b>\n` +
        `Você atingiu <b>${porcento(depois, limite)}</b>: ${reais(depois)} de ${reais(limite)}\n` +
        linhaSaldo(depois, limite)
      );
    } else if (!atingiu80(antes, limite) && atingiu80(depois, limite)) {
      alertas.push(
        `⚠️ <b>Alerta de orçamento · ${nome}${sufixoMes}</b>\n` +
        `Você atingiu <b>${porcento(depois, limite)}</b>: ${reais(depois)} de ${reais(limite)}\n` +
        linhaSaldo(depois, limite)
      );
    }
  }
  return alertas;
}
