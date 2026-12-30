// Decide o que fazer com cada mensagem.
import { interpretar, LIMITE_TEXTO } from "./ia.js";
import { registrar, apagarUltimo } from "./lancamentos.js";
import { resumo } from "./resumo.js";
import { investimentos } from "./investimentos.js";
import { salvarCartao, listarCartoes, removerCartao } from "./cartoes.js";
import { simplificar } from "./categorias.js";
import { LINHA } from "./formato.js";

const AJUDA = `<b>💼 Seu assistente financeiro</b>
${LINHA}
<b>Registrar</b>
<i>gastei 123 no mercado</i>
<i>pedi 45 no iFood</i>
<i>recebi 3000 de salário</i>

<b>Investir</b>
<i>tenho 5000 no CDB a 110% do CDI</i>
<i>investi 500 no CDB a 110% do CDI</i>
<i>resgatei 200 do CDB</i>

<b>Cartões</b>
<i>a fatura do Ourocard vira dia 5, me avise 3 dias antes</i>
<i>remover o cartão Ourocard</i>

<b>Consultar</b>
<i>resumo do mês passado</i>
<i>apagar o último</i>`;

// Atalhos dos botões e do menu: não gastam IA
const ATALHOS = {
  resumo: env => resumo(undefined, env),
  investimentos: env => investimentos(env),
  cartoes: env => listarCartoes(env),
  apagar: env => apagarUltimo(env),
  ajuda: () => AJUDA,
  start: () => AJUDA
};

export async function executar(texto, id, env) {
  const comando = simplificar(texto)
    .replace(/^[^a-z/]+/, "")
    .replace(/^\//, "")
    .replace(/@\S+$/, "")
    .trim();
  if (Object.hasOwn(ATALHOS, comando)) return ATALHOS[comando](env);

  const pedido = await interpretar(texto, env);
  let resposta;
  switch (pedido?.acao) {
    case "registrar":      resposta = await registrar(pedido.lancamentos, texto, id, env); break;
    case "resumo":         resposta = await resumo(pedido.mes, env); break;
    case "investimentos":  resposta = await investimentos(env); break;
    case "salvar_cartao":  resposta = await salvarCartao(pedido.cartao, env); break;
    case "cartoes":        resposta = await listarCartoes(env); break;
    case "remover_cartao": resposta = await removerCartao(pedido.cartao?.nome, env); break;
    case "apagar_ultimo":  resposta = await apagarUltimo(env); break;
    default:               return `🤔 Não entendi.\n\n${AJUDA}`;
  }

  if (texto.length > LIMITE_TEXTO && pedido?.acao === "registrar") {
    resposta += `\n\n⚠️ <i>Sua mensagem passou de ${LIMITE_TEXTO} caracteres; apenas o início foi analisado.</i>`;
  }
  return resposta;
}
