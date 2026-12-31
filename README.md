# 💼 Bot Financeiro para Telegram

Assistente pessoal que registra gastos, receitas e investimentos a partir de mensagens em linguagem natural, como *"eu acabei de gastar 123 reais no mercado com compras"*.

Roda na Cloudflare, com o código hospedado no GitHub, usando os planos gratuitos dos serviços.

> ⚠️ O bot **não se conecta ao Banco do Brasil** nem a qualquer outro banco. Ele registra apenas o que você informa. Nunca envie senhas, números de cartão ou dados de acesso.

## 📑 Sumário

- [Funcionalidades](#-funcionalidades)
- [Como usar](#-como-usar)
- [Arquitetura](#-arquitetura)
- [Teoria e processos](#-teoria-e-processos)
- [Estrutura do projeto](#-estrutura-do-projeto)
- [Instalação](#-instalação)
- [Segurança e privacidade](#-segurança-e-privacidade)
- [Limitações](#-limitações)
- [Solução de problemas](#-solução-de-problemas)

## ✨ Funcionalidades

- Registro por frases livres, inclusive com vários lançamentos na mesma mensagem
- Categorização por palavras-chave, com apoio de IA
- Resumo mensal com porcentagem por área
- Orçamentos mensais por categoria ou em conjunto (várias categorias) com alertas em 80% e 100%
- Acompanhamento de investimentos atrelados ao CDI
- Alertas de virada da fatura do cartão
- Botões e menu de comandos no Telegram

## 💬 Como usar

| Objetivo | Exemplo |
|---|---|
| Registrar gasto | `gastei 123 no mercado` |
| Registrar receita | `recebi 3000 de salário` |
| Informar saldo já investido | `tenho 5000 no CDB a 110% do CDI` |
| Nova aplicação | `investi 500 no CDB` |
| Resgate | `resgatei 200 do CDB` |
| Cadastrar cartão | `a fatura do Ourocard vira dia 5, me avise 3 dias antes` |
| Remover cartão | `remover o cartão Ourocard` |
| Definir orçamento | `limite de 600 em delivery` |
| Orçamento conjunto | `definir orçamento de 1500 para aluguel, transporte e mercado` |
| Orçamento conjunto nomeado | `orçamento Essenciais de 1500 para aluguel, transporte e mercado` |
| Consultar orçamentos | `meus orçamentos` |
| Remover orçamento | `remover limite de delivery` |
| Consultar outro mês | `resumo do mês passado` |

| Comando | Função |
|---|---|
| `/resumo` | Análise do mês atual |
| `/orcamentos` | Limites e gastos por categoria |
| `/investimentos` | Posição e rendimento |
| `/cartoes` | Próximas viradas |
| `/apagar` | Apaga o último lançamento |
| `/ajuda` | Exemplos de uso |

## 🏗 Arquitetura

```mermaid
flowchart LR
    U[Você no Telegram] --> T[Telegram Bot API]
    T -- webhook --> W[Cloudflare Worker]
    W <--> AI[Workers AI]
    W <--> DB[(Banco D1)]
    W <--> BC[API do Banco Central]
    C[Cron diário] --> W
    W --> T
    G[GitHub] -- deploy automático --> W
```

| Componente | Papel |
|---|---|
| **Telegram Bot API** | Interface de conversa |
| **Cloudflare Workers** | Executa o código sob demanda |
| **Workers AI** | Interpreta as frases |
| **Cloudflare D1** | Banco de dados SQL (SQLite) |
| **API SGS do Banco Central** | Fornece a taxa CDI diária |
| **GitHub** | Versiona o código e dispara o deploy |

## 🧠 Teoria e processos

### Serverless e webhook

Não há um servidor ligado esperando mensagens. O Telegram envia uma requisição HTTP (o *webhook*) para o Worker sempre que chega uma mensagem. O Worker acorda, processa e encerra.

O Worker responde `200 OK` imediatamente e continua o trabalho em segundo plano (`ctx.waitUntil`), para o Telegram não ficar esperando a IA.

### Caminho de uma mensagem

1. Confere o cabeçalho secreto enviado pelo Telegram.
2. Confere se a conversa é privada e pertence ao dono (`MEU_CHAT_ID`).
3. Grava o identificador da mensagem para evitar duplicidade.
4. Se for um botão ou comando, executa direto, sem usar IA.
5. Caso contrário, a IA converte a frase em JSON.
6. O código valida o JSON, categoriza e grava no banco.
7. O bot responde com a confirmação.

### Interpretação com IA

O modelo de linguagem atua como um **extrator de dados**: recebe a frase e a data atual e devolve a intenção e os campos.

```json
{
  "acao": "registrar",
  "lancamentos": [{ "tipo": "gasto", "valor": 123, "descricao": "compras", "data": "2026-12-30" }]
}
```

A resposta da IA não é aceita sem conferência: o tipo precisa ser conhecido e o valor precisa ser um número positivo. Os cálculos são feitos pelo código, não pelo modelo. Ainda assim, a IA pode errar, por isso confira a confirmação.

### Categorização híbrida

A classificação dos gastos segue esta ordem:

1. **Palavras-chave** de `src/categorias.js`, ignorando acentos e maiúsculas
2. **Sugestão da IA**, se nenhuma palavra casar
3. **Outros**, como último recurso

A ordem da lista importa. "Mercado Livre" é reconhecido como *Compras* porque essa categoria é testada antes de *Mercado*.

Para ensinar uma nova palavra, acrescente-a à lista da categoria, em minúsculas e sem acentos:

```js
{ nome: "Delivery", icone: "🛵", palavras: ["ifood", "rappi", "nova palavra"] }
```

### Valores em centavos

Os valores são guardados como números inteiros (`R$ 123,45` vira `12345`). Isso evita erros de arredondamento com casas decimais.

### Idempotência

O Telegram pode reenviar uma mensagem em caso de falha. Cada atualização tem um identificador, salvo na tabela `processadas`, para que o mesmo gasto não entre duas vezes.

### Rendimento pelo CDI

Cada aplicação é corrigida desde a sua data com a taxa diária da série 12 do Banco Central:

```
valor atual = valor aplicado × Π (1 + CDI do dia × percentual do CDI)
```

Exemplo: com CDI diário de 0,05% e um CDB a 110%, R$ 5.000 rendem cerca de R$ 2,75 em um dia útil (a taxa do exemplo é ilustrativa).

- Um resgate entra como um lançamento negativo, corrigido a partir da data do resgate.
- Sem percentual informado, o bot repete o último usado no mesmo produto. Para CDB, LCI, LCA, RDB, caixinha ou CDI sem histórico, assume 100%.
- O resultado é **bruto**: não desconta IR nem IOF.

### Análise dos gastos

```
participação da área = total da área ÷ total de gastos × 100
```

O resumo mostra também a maior área, a comparação com o total do mês anterior e quanto os gastos representam da receita. No mês em andamento, a comparação é entre um mês parcial e um completo.

### Alertas de fatura

Um *Cron Trigger* executa o Worker todos os dias às 12h UTC (9h de Brasília) para enviar alertas de fatura e limpar registros com mais de 30 dias da tabela `processadas`. O aviso é enviado na antecedência escolhida (padrão de 3 dias, máximo de 20), na véspera e no dia — ou somente no dia, quando definida como `0`. Em meses curtos, os dias 29, 30 e 31 passam para o último dia do mês.

## 📁 Estrutura do projeto

```
.
├── src/
│   ├── index.js          # entrada: webhook e cron
│   ├── acoes.js          # direciona cada pedido
│   ├── ia.js             # interpretação das mensagens
│   ├── categorias.js     # palavras-chave
│   ├── lancamentos.js    # registro e exclusão
│   ├── resumo.js         # análise mensal
│   ├── orcamentos.js     # limites por categoria e alertas
│   ├── investimentos.js  # carteira e CDI
│   ├── cartoes.js        # faturas e alertas
│   ├── telegram.js       # envio e configuração
│   └── formato.js        # datas, moeda e barras
├── schema.sql            # esquema consolidado (v5, instalações novas)
├── atualizacao.sql       # migração legada v1 → v2
├── atualizacao_v3.sql    # migração v2 → v3 (chaves, data e índices)
├── atualizacao_v4.sql    # migração v3 → v4 (tabela orcamentos)
├── atualizacao_v5.sql    # migração v4 → v5 (orçamentos conjuntos)
├── wrangler.jsonc        # configuração da Cloudflare
└── package.json
```

### Banco de dados

| Tabela | Conteúdo |
|---|---|
| `lancamentos` | Tipo, valor, categoria, data, produto, chave normalizada, % do CDI e mensagem original |
| `cartoes` | Nome, chave normalizada, dia da virada e antecedência |
| `orcamentos` | Chave, rótulo, lista JSON de categorias e limite mensal em centavos |
| `processadas` | Identificadores e data de processamento (limpos após 30 dias) |

## 🚀 Instalação

### Pré-requisitos

Contas no GitHub, na Cloudflare e no Telegram.

### Passos

1. **Bot:** no Telegram, converse com o `@BotFather`, envie `/newbot` e guarde o token.
2. **Repositório:** faça um *fork* ou envie os arquivos para um repositório seu.
3. **Banco:** na Cloudflare, crie um banco D1 chamado `gastos`. Para instalações novas, execute apenas `schema.sql` no Console. Para atualizar um banco existente da v4, execute apenas `atualizacao_v5.sql` (ou `atualizacao_v4.sql` e depois `atualizacao_v5.sql` se vier da v3).
4. **Configuração:** em `wrangler.jsonc`, informe o ID do seu banco.

   ```jsonc
   {
     "name": "bot-gastos",
     "main": "src/index.js",
     "compatibility_date": "2026-12-01",
     "triggers": { "crons": ["0 12 * * *"] },
     "observability": { "enabled": true },
     "ai": { "binding": "AI" },
     "d1_databases": [
       { "binding": "DB", "database_name": "gastos", "database_id": "SEU_ID" }
     ],
     "vars": { "MODELO": "@cf/google/gemma-4-26b-a4b-it" }
   }
   ```

5. **Deploy:** em **Workers & Pages**, importe o repositório.
6. **Segredos:** em **Settings → Variables and Secrets**, cadastre:

   | Nome | Valor |
   |---|---|
   | `TELEGRAM_TOKEN` | Token do BotFather |
   | `WEBHOOK_SECRET` | Senha longa com letras, números, `_` ou `-` |
   | `MEU_CHAT_ID` | Seu ID (veja o passo 8) |

7. **Webhook:** abra `https://SEU-ENDERECO.workers.dev/configurar?chave=SEU_WEBHOOK_SECRET` (ou, para não deixar o segredo no histórico do navegador, chame `setWebhook` via `curl` diretamente na API do Telegram).
8. **Identificação:** envie uma mensagem ao bot. Ele informa o seu ID, que deve ser cadastrado em `MEU_CHAT_ID`.

## 🔒 Segurança e privacidade

- Nunca grave tokens ou senhas no repositório.
- O webhook só aceita requisições com o segredo correto.
- Após configurado `MEU_CHAT_ID`, o bot ignora outras pessoas.
- O endereço de `/configurar` contém o segredo e pode ficar no histórico do navegador. Não o compartilhe.
- Conversas com bots no Telegram **não têm criptografia de ponta a ponta**. Os dados passam pelo Telegram e pela Cloudflare.

## ⚠️ Limitações

- Somente mensagens de texto, com até 500 caracteres analisados pela IA (o bot avisa quando uma mensagem de registro excede esse limite)
- `/apagar` remove um lançamento por vez, o mais recente
- O bot não associa compras a um cartão nem calcula o total da fatura
- O rendimento é uma estimativa. O valor oficial é o do banco
- Os planos gratuitos têm limites e podem mudar

## 🛠 Solução de problemas

| Sintoma | O que verificar |
|---|---|
| Build falha com `src/index.js was not found` | A pasta `src` precisa estar no repositório |
| Bot não responde | Logs do Worker, `TELEGRAM_TOKEN` e a rota `/configurar` |
| Erro ao registrar ou usar orçamentos | Se `schema.sql` (novo) ou `atualizacao_v5.sql` (atualização da v4) foi executado |
| Sem alertas | Linha `triggers` no `wrangler.jsonc` e cartão cadastrado |
| "Taxa CDI indisponível" | A API do Banco Central não respondeu; tente mais tarde |
