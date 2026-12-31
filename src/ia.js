import { CATEGORIAS } from "./categorias.js";
import { hojeBrasil } from "./formato.js";

export const LIMITE_TEXTO = 500;

const instrucoes = () => `Você transforma mensagens financeiras em português em JSON. Hoje é ${hojeBrasil()}.
Responda SOMENTE com um objeto JSON válido, sem texto extra nem explicações:
{"acao":"registrar"|"resumo"|"investimentos"|"salvar_cartao"|"cartoes"|"remover_cartao"|"salvar_orcamento"|"orcamentos"|"remover_orcamento"|"apagar_ultimo"|"outro",
 "lancamentos":[{"tipo":"gasto"|"investimento"|"saldo"|"receita"|"resgate","valor":null,"categoria":"","descricao":"","data":"AAAA-MM-DD","produto":null,"pct_cdi":null}],
 "mes":null,
 "cartao":{"nome":null,"dia":null,"antecedencia":null},
 "orcamento":{"nome":null,"categorias":[],"limite":null}}
Regras:
- Preencha apenas o que foi mencionado ou claramente inferido; use null (ou [] em listas) quando não informado.
- "valor" e "limite" em reais, número positivo com ponto decimal (1.500,50 vira 1500.5; "2 mil" vira 2000).
- "registrar" só com dinheiro já movimentado (ou que a pessoa já tem) e valor informado. Planos, metas, limites e perguntas não são registro.
- "saldo" é um investimento que a pessoa já possui ("tenho X no CDB"). "investimento" é uma nova aplicação.
- Para "investimento", "saldo" e "resgate", "produto" é o nome do ativo (CDB, LCI, caixinha...). Preencha "pct_cdi" apenas quando o percentual do CDI for informado.
- Categorias de gasto: ${CATEGORIAS.map(c => c.nome).join(", ")}.
- "ontem" e outras datas relativas partem de hoje (${hojeBrasil()}).
- "resumo" é pedido de análise ou quanto gastou. Preencha "mes" como "AAAA-MM" quando outro mês for citado (ex.: "mês passado"); caso contrário use null.
- "salvar_cartao" é informar o dia de virada ou fechamento da fatura. "antecedencia" é quantos dias antes avisar (use 0 se pedir aviso só no dia, null se não informar).
- "remover_cartao" preenche "cartao.nome" com o cartão a remover.
- "salvar_orcamento" é definir ou alterar um limite mensal para uma ou mais categorias em conjunto (ex.: "limite de X em delivery", "orçamento de X para aluguel, transporte e mercado"). Preencha "orcamento.categorias" com cada categoria citada e "orcamento.limite". Preencha "orcamento.nome" apenas se a pessoa der um nome explícito ao grupo (ex.: "orçamento Essenciais de X para..."), caso contrário use null. Se ela quiser só alterar o valor de um orçamento já nomeado, preencha "orcamento.nome" e "orcamento.limite".
- "orcamentos" é consultar os limites/orçamentos definidos (pode preencher "mes" como "AAAA-MM" se outro mês for citado).
- "remover_orcamento" é excluir um limite individual ou conjunto; preencha "orcamento.categorias" e/ou "orcamento.nome".`;

function tentarParseObjeto(trecho) {
  try {
    const valor = JSON.parse(trecho);
    return valor && typeof valor === "object" && !Array.isArray(valor) ? valor : null;
  } catch {
    return null;
  }
}

function extrairJson(texto) {
  // 1. Tenta bloco cercado por ```json ... ``` ou ``` ... ```
  const cercado = texto.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (cercado) {
    const obj = tentarParseObjeto(cercado[1]);
    if (obj) return obj;
  }

  // 2. Varre objetos {...} balanceados, respeitando strings e escapes
  let inicio = -1;
  let nivel = 0;
  let emString = false;
  let escape = false;

  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (escape) { escape = false; continue; }
    if (ch === "\\" && emString) { escape = true; continue; }
    if (ch === '"') { emString = !emString; continue; }
    if (emString) continue;

    if (ch === "{") {
      if (nivel === 0) inicio = i;
      nivel++;
    } else if (ch === "}" && nivel > 0) {
      nivel--;
      if (nivel === 0 && inicio !== -1) {
        const obj = tentarParseObjeto(texto.slice(inicio, i + 1));
        if (obj) return obj;
        inicio = -1;
      }
    }
  }
  return null;
}

export async function interpretar(texto, env) {
  const r = await env.AI.run(env.MODELO, {
    messages: [
      { role: "system", content: instrucoes() },
      { role: "user", content: String(texto ?? "").slice(0, LIMITE_TEXTO) }
    ],
    temperature: 0,
    max_completion_tokens: 1024,
    // Parâmetro específico da família Gemma em uso no wrangler.jsonc
    chat_template_kwargs: { enable_thinking: false }
  });

  const saida = r?.choices?.[0]?.message?.content ?? r?.response ?? "";
  if (saida && typeof saida === "object" && !Array.isArray(saida)) return saida;

  const textoSaida = typeof saida === "string" ? saida.trim() : "";
  const parseado = extrairJson(textoSaida);
  if (!parseado) throw new Error(`Resposta da IA sem JSON válido: ${textoSaida.slice(0, 300)}`);
  return parseado;
}
