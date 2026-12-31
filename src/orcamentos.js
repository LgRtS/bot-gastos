// Orçamentos mensais (individuais ou conjuntos) com alertas ao atingir 80% e 100%.
import { CATEGORIAS, simplificar, porNome, categorizar, icone, normalizarCategoria } from "./categorias.js";
import { hojeBrasil, reais, dataBR, mesValido, mesDeslocado, porcento, barra, escapar, LINHA } from "./formato.js";

// Equivalência exata sem ponto flutuante para 80% (centavos * 5 >= limite * 4)
const atingiu80 = (centavos, limite) => centavos * 5 >= limite * 4;
const valor80 = limite => Math.ceil((limite * 4) / 5);

const limparTexto = valor => String(valor ?? "").trim().replace(/\s+/g, " ");

const nomeDaChave = chave => porNome(chave)?.nome ?? chave;

const formatarLista = nomes => {
  if (nomes.length <= 1) return nomes[0] ?? "";
  if (nomes.length === 2) return `${nomes[0]} e ${nomes[1]}`;
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
};

const formatarNomes = chaves => formatarLista(chaves.map(nomeDaChave));

const chaveDoGrupo = chaves => [...chaves].sort().join("+");

const iconeOrcamento = chaves => (chaves.length === 1 ? icone(chaves[0]) : "🗂️");

export const statusOrcamento = (gasto, limite) => {
  if (gasto >= limite) return "🚨";
  if (atingiu80(gasto, limite)) return "⚠️";
  return "🟢";
};

const linhaSaldo = (gasto, limite) => {
  if (gasto > limite) return `Excedido em ${reais(gasto - limite)}`;
  if (gasto === limite) return "Limite atingido";
  return `Restam ${reais(limite - gasto)}`;
};

export function chavesDoOrcamento(orcamento) {
  if (orcamento?.categorias_json) {
    try {
      const lista = JSON.parse(orcamento.categorias_json);
      if (Array.isArray(lista)) {
        const unicas = [...new Set(lista.map(simplificar).filter(Boolean))].sort();
        if (unicas.length) return unicas;
      }
    } catch {
      // Fallback para o formato de categoria_chave
    }
  }
  return [...new Set(String(orcamento?.categoria_chave ?? "").split("+").map(simplificar).filter(Boolean))].sort();
}

const temNomePersonalizado = (orcamento, chaves) =>
  chaves.length > 1 && simplificar(orcamento.categoria) !== simplificar(formatarNomes(chaves));

const resolverCategoria = entrada => {
  const texto = limparTexto(entrada);
  if (!texto) return null;
  const direta = porNome(texto);
  if (direta) return direta;
  const inferida = categorizar(texto);
  return inferida ? porNome(inferida) : null;
};

const DELIMITADORES = /\s*[,;+/]\s*|\s+e\s+/i;

function extrairCategorias(entrada) {
  const o = typeof entrada === "string"
    ? { categoria: entrada }
    : (entrada && typeof entrada === "object" ? entrada : {});

  const brutos = [];
  if (Array.isArray(o.categorias)) brutos.push(...o.categorias);
  if (typeof o.categoria === "string" && o.categoria.trim()) brutos.push(o.categoria);

  const encontradas = new Map();
  const naoReconhecidas = [];

  for (const item of brutos) {
    const texto = limparTexto(item);
    if (!texto) continue;

    const exata = porNome(texto);
    if (exata) {
      encontradas.set(simplificar(exata.nome), exata);
      continue;
    }

    if (DELIMITADORES.test(texto)) {
      const partes = texto.split(DELIMITADORES).map(limparTexto).filter(Boolean);
      const resolvidas = partes.map(parte => ({ parte, cat: resolverCategoria(parte) }));
      const algumaResolvida = resolvidas.some(r => r.cat);

      if (!algumaResolvida) {
        const inteira = resolverCategoria(texto);
        if (inteira) {
          encontradas.set(simplificar(inteira.nome), inteira);
          continue;
        }
      }

      for (const { parte, cat } of resolvidas) {
        if (cat) encontradas.set(simplificar(cat.nome), cat);
        else naoReconhecidas.push(parte);
      }
      continue;
    }

    const inferida = resolverCategoria(texto);
    if (inferida) encontradas.set(simplificar(inferida.nome), inferida);
    else naoReconhecidas.push(texto);
  }

  const chaves = [...encontradas.keys()].sort();
  return { chaves, naoReconhecidas: [...new Set(naoReconhecidas)] };
}

function somaGrupo(chaves, gastos) {
  return chaves.reduce((total, chave) => total + (gastos.get(chave) ?? 0), 0);
}

function linhaDetalheConjunto(chaves, gastos, exibirNomes = false) {
  if (chaves.length <= 1) return null;
  const itens = chaves
    .map(chave => ({ chave, valor: gastos.get(chave) ?? 0 }))
    .filter(item => exibirNomes || item.valor > 0);
  if (!itens.length) return null;

  const partes = itens.map(item => `${icone(item.chave)} ${escapar(nomeDaChave(item.chave))}: ${reais(item.valor)}`);
  return `└ ${partes.join(" · ")}`;
}

const exemploUso = () =>
  "Ex.: <i>limite de 600 em delivery</i>\nOu conjunto: <i>orçamento de 1500 para aluguel, transporte e mercado</i>";

const lerLimiteCentavos = o => {
  const rawLimite = o.limite ?? o.valor;
  const valor = rawLimite === null || rawLimite === undefined || rawLimite === ""
    ? NaN
    : Number(rawLimite);
  return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
};

export const todosOrcamentos = async env =>
  (await env.DB.prepare(
    "SELECT categoria_chave, categoria, categorias_json, limite_centavos FROM orcamentos ORDER BY categoria"
  ).all()).results;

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

function formatarConfirmacao(titulo, rotulo, chaves, limiteCentavos, gastos, notas = []) {
  const gastoAtual = somaGrupo(chaves, gastos);
  const nomePersonalizado = chaves.length > 1 && simplificar(rotulo) !== simplificar(formatarNomes(chaves));
  const detalhe = linhaDetalheConjunto(chaves, gastos, nomePersonalizado);

  const linhas = [
    `🎯 <b>${titulo}</b>`,
    LINHA,
    `${iconeOrcamento(chaves)} <b>${escapar(rotulo)}</b> · ${reais(limiteCentavos)}/mês`
  ];
  if (nomePersonalizado) {
    linhas.push(`Categorias: ${escapar(formatarNomes(chaves))}`);
  }
  linhas.push(
    `🔔 Avisos em 80% (${reais(valor80(limiteCentavos))}) e 100% (${reais(limiteCentavos)})`,
    "",
    `Mês atual: <b>${reais(gastoAtual)}</b> (${porcento(gastoAtual, limiteCentavos)})`,
    `<code>${barra(gastoAtual, limiteCentavos)}</code>`
  );
  if (detalhe) linhas.push(detalhe);

  if (gastoAtual >= limiteCentavos) {
    linhas.push(`🚨 <i>${gastoAtual > limiteCentavos ? "Você já ultrapassou o novo limite" : "Você já atingiu 100% do novo limite"}.</i>`);
  } else if (atingiu80(gastoAtual, limiteCentavos)) {
    linhas.push("⚠️ <i>Você já passou de 80% do novo limite.</i>");
  }
  for (const nota of notas) {
    linhas.push(`<i>${nota}</i>`);
  }
  return linhas.join("\n");
}

export async function salvarOrcamento(orcamento, env) {
  const o = orcamento && typeof orcamento === "object" ? orcamento : {};
  const nomeInformado = limparTexto(o.nome);
  const limiteCentavos = lerLimiteCentavos(o);
  let { chaves, naoReconhecidas } = extrairCategorias(o);

  const existentes = await todosOrcamentos(env);

  // Permite atualizar o limite apenas pelo nome (ex.: "mudar orçamento Essenciais para 1800")
  if (!chaves.length) {
    const candidatoNome = nomeInformado || (naoReconhecidas.length === 1 ? naoReconhecidas[0] : "");
    if (candidatoNome) {
      const alvo = simplificar(candidatoNome);
      const porRotulo = existentes.find(item => simplificar(item.categoria) === alvo);
      if (porRotulo) {
        if (limiteCentavos <= 0) {
          return `🤔 Qual o novo valor para <b>${escapar(porRotulo.categoria)}</b>?\nEx.: <i>mudar orçamento ${escapar(porRotulo.categoria)} para 1800</i>`;
        }
        await env.DB.prepare(
          "UPDATE orcamentos SET limite_centavos = ? WHERE categoria_chave = ?"
        ).bind(limiteCentavos, porRotulo.categoria_chave).run();

        const gastos = await gastosPorCategoriaNoMes(hojeBrasil().slice(0, 7), env);
        return formatarConfirmacao("Orçamento atualizado!", porRotulo.categoria, chavesDoOrcamento(porRotulo), limiteCentavos, gastos);
      }

      // Fallback se a IA colocou uma categoria única no campo "nome"
      const catDoNome = resolverCategoria(nomeInformado);
      if (catDoNome && !naoReconhecidas.length) {
        chaves = [simplificar(catDoNome.nome)];
      }
    }
  }

  if (naoReconhecidas.length) {
    const opcoes = CATEGORIAS.map(c => c.nome).join(", ");
    const invalida = naoReconhecidas.map(escapar).join(", ");
    return `🤔 Não reconheci: <b>${invalida}</b>.\nCategorias válidas: ${opcoes}.\n${exemploUso()}`;
  }

  if (!chaves.length) {
    const opcoes = CATEGORIAS.map(c => c.nome).join(", ");
    return `🤔 Qual categoria (ou categorias) deseja limitar?\nCategorias válidas: ${opcoes}.\n${exemploUso()}`;
  }

  if (limiteCentavos <= 0) {
    const exemplo = simplificar(formatarNomes(chaves));
    return `🤔 Qual o valor do limite?\nEx.: <i>limite de 1500 para ${escapar(exemplo)}</i>\nPara remover: <i>remover limite de ${escapar(exemplo)}</i>`;
  }

  const chave = chaveDoGrupo(chaves);
  const nomeAuto = formatarNomes(chaves);
  const notas = [];
  let rotulo = nomeAuto;
  let substituiuPorNome = null;

  if (chaves.length > 1 && nomeInformado) {
    if (porNome(nomeInformado)) {
      notas.push(`Nome mantido como "${escapar(nomeAuto)}" para não confundir com a categoria individual.`);
    } else {
      rotulo = nomeInformado;
      const alvoNome = simplificar(nomeInformado);
      substituiuPorNome = existentes.find(item =>
        item.categoria_chave !== chave &&
        chavesDoOrcamento(item).length > 1 &&
        simplificar(item.categoria) === alvoNome
      ) ?? null;
    }
  }

  const categoriasJson = JSON.stringify(chaves);
  const comandos = [];
  if (substituiuPorNome) {
    comandos.push(env.DB.prepare("DELETE FROM orcamentos WHERE categoria_chave = ?").bind(substituiuPorNome.categoria_chave));
    notas.push(`Substituiu a definição anterior de "${escapar(substituiuPorNome.categoria)}".`);
  }
  comandos.push(env.DB.prepare(
    "INSERT INTO orcamentos (categoria_chave, categoria, categorias_json, limite_centavos) VALUES (?,?,?,?) " +
    "ON CONFLICT(categoria_chave) DO UPDATE SET categoria = excluded.categoria, categorias_json = excluded.categorias_json, limite_centavos = excluded.limite_centavos"
  ).bind(chave, rotulo, categoriasJson, limiteCentavos));

  await env.DB.batch(comandos);

  const gastos = await gastosPorCategoriaNoMes(hojeBrasil().slice(0, 7), env);
  const titulo = substituiuPorNome ? "Orçamento atualizado!" : "Orçamento salvo!";
  return formatarConfirmacao(titulo, rotulo, chaves, limiteCentavos, gastos, notas);
}

export async function listarOrcamentos(mes, env) {
  const alvo = mesValido(mes) ? mes : hojeBrasil().slice(0, 7);
  const [orcamentos, gastos] = await Promise.all([
    todosOrcamentos(env),
    gastosPorCategoriaNoMes(alvo, env)
  ]);

  if (!orcamentos.length) {
    return `🎯 Nenhum orçamento definido ainda.\n${exemploUso()}`;
  }

  const categoriasVistas = new Set();
  let temSobreposicao = false;

  const itens = orcamentos
    .map(o => {
      const chaves = chavesDoOrcamento(o);
      for (const k of chaves) {
        if (categoriasVistas.has(k)) temSobreposicao = true;
        categoriasVistas.add(k);
      }
      const gasto = somaGrupo(chaves, gastos);
      const ratio = gasto / o.limite_centavos;
      return { ...o, chaves, gasto, ratio };
    })
    .sort((a, b) => b.ratio - a.ratio || a.categoria.localeCompare(b.categoria, "pt-BR"));

  const linhas = [`🎯 <b>Orçamentos de ${dataBR(alvo)}</b>`, LINHA];

  if (itens.length > 1 && !temSobreposicao) {
    const totalLimite = itens.reduce((s, i) => s + i.limite_centavos, 0);
    const totalGasto = itens.reduce((s, i) => s + i.gasto, 0);
    linhas.push(`Total: <b>${reais(totalGasto)}</b> / ${reais(totalLimite)} (${porcento(totalGasto, totalLimite)})`);
  }

  for (const item of itens) {
    const nomePersonalizado = temNomePersonalizado(item, item.chaves);
    const detalhe = linhaDetalheConjunto(item.chaves, gastos, nomePersonalizado);
    linhas.push(
      "",
      `${statusOrcamento(item.gasto, item.limite_centavos)} ${iconeOrcamento(item.chaves)} <b>${escapar(item.categoria)}</b> — <b>${porcento(item.gasto, item.limite_centavos)}</b>`,
      `<code>${barra(item.gasto, item.limite_centavos)}</code> ${reais(item.gasto)} / ${reais(item.limite_centavos)}`,
      linhaSaldo(item.gasto, item.limite_centavos)
    );
    if (detalhe) linhas.push(detalhe);
  }

  if (temSobreposicao) {
    linhas.push("", "<i>Algumas categorias fazem parte de mais de um orçamento; por isso não há soma total única.</i>");
  }
  return linhas.join("\n");
}

export async function removerOrcamento(entrada, env) {
  const o = typeof entrada === "string"
    ? { categoria: entrada }
    : (entrada && typeof entrada === "object" ? entrada : {});
  const nomeInformado = limparTexto(o.nome);
  const { chaves, naoReconhecidas } = extrairCategorias(o);

  const existentes = await todosOrcamentos(env);
  if (!existentes.length) return "Não há orçamentos cadastrados. Use /orcamentos para verificar.";

  // 1. Correspondência exata pelo conjunto de categorias (independe da ordem)
  if (chaves.length > 0 && !naoReconhecidas.length) {
    const chaveAlvo = chaveDoGrupo(chaves);
    const direto = existentes.find(item => item.categoria_chave === chaveAlvo);
    if (direto) {
      await env.DB.prepare("DELETE FROM orcamentos WHERE categoria_chave = ?").bind(direto.categoria_chave).run();
      return `🗑️ Orçamento de <b>${escapar(direto.categoria)}</b> removido.`;
    }

    // Evita remover um orçamento conjunto por engano quando só uma categoria dele foi citada
    if (chaves.length === 1) {
      const unica = chaves[0];
      const conjuntos = existentes.filter(item => {
        const membros = chavesDoOrcamento(item);
        return membros.length > 1 && membros.includes(unica);
      });
      if (conjuntos.length) {
        const lista = conjuntos.map(c => `<b>${escapar(c.categoria)}</b>`).join(", ");
        const exemplo = escapar(conjuntos[0].categoria);
        return `ℹ️ ${escapar(nomeDaChave(unica))} não tem orçamento individual, mas faz parte de: ${lista}.\nPara remover o conjunto, envie: <i>remover orçamento ${exemplo}</i>`;
      }
    }
  }

  // 2. Correspondência pelo nome exibido (ex.: "Essenciais")
  const candidatosNome = [
    nomeInformado,
    limparTexto(o.categoria),
    ...(Array.isArray(o.categorias) && o.categorias.length === 1 ? [limparTexto(o.categorias[0])] : [])
  ].filter(Boolean);

  for (const candidato of candidatosNome) {
    const alvo = simplificar(candidato);
    const porRotulo = existentes.find(item => simplificar(item.categoria) === alvo);
    if (porRotulo) {
      await env.DB.prepare("DELETE FROM orcamentos WHERE categoria_chave = ?").bind(porRotulo.categoria_chave).run();
      return `🗑️ Orçamento de <b>${escapar(porRotulo.categoria)}</b> removido.`;
    }
  }

  return "Não encontrei esse orçamento. Use /orcamentos para ver os limites ativos.";
}

// Recebe o mapa de gastos somados neste lote (chave "AAAA-MM|categoria_chave")
// e retorna os alertas disparados ao cruzar 80% ou 100% (depois do INSERT já gravado).
export async function verificarAlertasOrcamento(adicionados, env) {
  if (!adicionados || !adicionados.size) return [];

  const orcamentos = await todosOrcamentos(env);
  if (!orcamentos.length) return [];

  // Agrupa por (mês, orçamento) para somar corretamente gastos de várias categorias no mesmo lote
  const tarefas = new Map();
  const mesesAfetados = new Set();

  const orcComChaves = orcamentos.map(o => ({ ...o, chaves: chavesDoOrcamento(o) }));
  for (const [chaveLote, soma] of adicionados.entries()) {
    if (soma <= 0) continue;
    const [mes, catChave] = chaveLote.split("|");
    for (const orc of orcComChaves) {
      if (!orc.chaves.includes(catChave)) continue;
      const idTarefa = `${mes}|${orc.categoria_chave}`;
      const atual = tarefas.get(idTarefa) ?? { mes, orc, somaLote: 0 };
      atual.somaLote += soma;
      tarefas.set(idTarefa, atual);
      mesesAfetados.add(mes);
    }
  }

  if (!tarefas.size) return [];

  const gastosPorMes = new Map();
  await Promise.all([...mesesAfetados].map(async mes => {
    gastosPorMes.set(mes, await gastosPorCategoriaNoMes(mes, env));
  }));

  const mesAtual = hojeBrasil().slice(0, 7);
  const alertas = [];

  for (const { mes, orc, somaLote } of tarefas.values()) {
    const gastos = gastosPorMes.get(mes) ?? new Map();
    const depois = somaGrupo(orc.chaves, gastos);
    const antes = Math.max(0, depois - somaLote);
    const limite = orc.limite_centavos;
    const sufixoMes = mes === mesAtual ? "" : ` (${dataBR(mes)})`;
    const rotulo = escapar(orc.categoria);
    const detalhe = linhaDetalheConjunto(orc.chaves, gastos, temNomePersonalizado(orc, orc.chaves));

    let msg = null;
    if (antes < limite && depois >= limite) {
      const titulo = depois > limite ? "Limite ultrapassado" : "Limite atingido";
      msg =
        `🚨 <b>${titulo} · ${rotulo}${sufixoMes}</b>\n` +
        `Você atingiu <b>${porcento(depois, limite)}</b>: ${reais(depois)} de ${reais(limite)}\n` +
        linhaSaldo(depois, limite);
    } else if (!atingiu80(antes, limite) && atingiu80(depois, limite)) {
      msg =
        `⚠️ <b>Alerta de orçamento · ${rotulo}${sufixoMes}</b>\n` +
        `Você atingiu <b>${porcento(depois, limite)}</b>: ${reais(depois)} de ${reais(limite)}\n` +
        linhaSaldo(depois, limite);
    }

    if (msg) {
      alertas.push(detalhe ? `${msg}\n${detalhe}` : msg);
    }
  }
  return alertas;
}
