// Decide o que fazer com cada mensagem.
import { interpretar } from "./ia.js";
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
  const comando = simplificar(texto).replace(/^[^a-z/]+/, "").replace(/^\//, "").trim();
  if (Object.hasOwn(ATALHOS, comando)) return ATALHOS[comando](env);

  const pedido = await interpretar(texto, env);
  switch (pedido.acao) {
    case "registrar":      return registrar(pedido.lancamentos, texto, id, env);
    case "resumo":         return resumo(pedido.mes, env);
    case "investimentos":  return investimentos(env);
    case "salvar_cartao":  return salvarCartao(pedido.cartao, env);
    case "cartoes":        return listarCartoes(env);
    case "remover_cartao": return removerCartao(pedido.cartao?.nome, env);
    case "apagar_ultimo":  return apagarUltimo(env);
    default:               return `🤔 Não entendi.\n\n${AJUDA}`;
  }
}
