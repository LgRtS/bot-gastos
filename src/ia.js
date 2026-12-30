import { CATEGORIAS } from "./categorias.js";
import { hojeBrasil } from "./formato.js";

const instrucoes = () => `Você transforma mensagens financeiras em português em JSON. Hoje é ${hojeBrasil()}.
Responda SOMENTE com um objeto JSON:
{"acao":"registrar"|"resumo"|"investimentos"|"salvar_cartao"|"cartoes"|"remover_cartao"|"apagar_ultimo"|"outro",
 "lancamentos":[{"tipo":"gasto"|"investimento"|"saldo"|"receita"|"resgate","valor":123.45,"categoria":"","descricao":"","data":"AAAA-MM-DD","produto":"CDB BB","pct_cdi":110}],
 "mes":"AAAA-MM",
 "cartao":{"nome":"","dia":5,"antecedencia":3}}
Regras:
- "valor" em reais, número com ponto decimal (1.500,50 vira 1500.5; "2 mil" vira 2000).
- "registrar" só com dinheiro já movimentado (ou que a pessoa já tem) e valor informado. Planos e perguntas não são registro.
- "saldo" é um investimento que a pessoa já possui ("tenho 5000 no CDB"). "investimento" é uma nova aplicação.
- Para investimentos e resgates, "produto" é o nome (CDB, LCI, caixinha...). "pct_cdi" só quando for informado o percentual do CDI.
- Categorias de gasto: ${CATEGORIAS.map(c => c.nome).join(", ")}.
- "ontem" e outras datas relativas partem de hoje.
- "resumo" é pedido de análise ou quanto gastou.
- "salvar_cartao" é informar o dia de virada ou fechamento da fatura. "antecedencia" é quantos dias antes avisar.`;

export async function interpretar(texto, env) {
  const r = await env.AI.run(env.MODELO, {
    messages: [
      { role: "system", content: instrucoes() },
      { role: "user", content: texto.slice(0, 500) }
    ],
    temperature: 0,
    max_completion_tokens: 1024,
    chat_template_kwargs: { enable_thinking: false }
  });

  const saida = r.choices?.[0]?.message?.content ?? r.response ?? "";
  if (typeof saida === "object") return saida;
  const json = saida.match(/\{[\s\S]*\}/);
  if (!json) throw new Error(`Resposta da IA sem JSON: ${saida}`);
  return JSON.parse(json[0]);
}
