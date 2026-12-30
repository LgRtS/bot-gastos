// Edite esta lista para ensinar novas palavras ao bot.
// A ordem importa: a primeira categoria que casar vence.
export const CATEGORIAS = [
  { nome: "Delivery",     icone: "🛵", palavras: ["delivery", "ifood", "i food", "rappi", "ze delivery", "aiqfome", "pedi uma pizza", "pedi pizza", "pedi comida", "uaiqfome"] },
  { nome: "Compras",      icone: "🛍️", palavras: ["mercado livre", "shopee", "amazon", "roupa", "tenis", "sapato", "presente", "shopping", "loja", "online", "on-line"] },
  { nome: "Aluguel",      icone: "🏠", palavras: ["aluguel", "condominio", "iptu"] },
  { nome: "Contas",       icone: "🧾", palavras: ["luz", "energia", "agua", "internet", "celular", "telefone", "gas", "boleto"] },
  { nome: "Mercado",      icone: "🛒", palavras: ["mercado", "supermercado", "atacadao", "assai", "hortifruti", "feira", "acougue"] },
  { nome: "Alimentação",  icone: "🍽️", palavras: ["restaurante", "lanche", "almoco", "jantar", "padaria", "pizza", "cafe", "lanchonete"] },
  { nome: "Transporte",   icone: "🚗", palavras: ["uber", "99 pop", "taxi", "gasolina", "combustivel", "etanol", "posto", "onibus", "metro", "estacionamento", "pedagio", "oficina"] },
  { nome: "Saúde",        icone: "💊", palavras: ["farmacia", "remedio", "medico", "dentista", "consulta", "exame", "academia", "plano de saude", "posto de saude"] },
  { nome: "Assinaturas",  icone: "📺", palavras: ["netflix", "spotify", "prime video", "disney", "youtube", "assinatura"] },
  { nome: "Lazer",        icone: "🎉", palavras: ["cinema", "show", "bar", "cerveja", "viagem", "hotel", "jogo", "festa", "eletronico"] },
  { nome: "Educação",     icone: "📚", palavras: ["curso", "faculdade", "escola", "livro", "mensalidade"] },
  { nome: "Outros",       icone: "📦", palavras: [] }
];

export const simplificar = texto =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");

const escaparRegex = texto => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Palavras que não devem aceitar plural automático (ex.: "2 metros de tecido" ≠ "metrô")
const SEM_PLURAL = new Set(["metro"]);

// Evita falsos positivos específicos sem quebrar a ordem simples das categorias
const EXCECOES = {
  agua: /\b(agua (mineral|com gas|sem gas)|padaria|restaurante|lanchonete|lanche|almoco|jantar|mercado|supermercado|bar)\b/,
  gas: /\b(agua com gas|agua sem gas|restaurante|padaria|bar)\b/,
  posto: /\bposto de saude\b/
};

const REGRAS = CATEGORIAS.map(categoria => ({
  nome: categoria.nome,
  padroes: categoria.palavras.map(palavra => {
    const limpa = simplificar(palavra);
    const sufixo = SEM_PLURAL.has(limpa) ? "" : "(s|es)?";
    return {
      limpa,
      regex: new RegExp(`(?<![a-z0-9])${escaparRegex(limpa)}${sufixo}(?![a-z0-9])`),
      evitar: EXCECOES[limpa] ?? null
    };
  })
}));

export function categorizar(...textos) {
  for (const texto of textos.map(simplificar)) {
    if (!texto) continue;
    const achada = REGRAS.find(c =>
      c.padroes.some(p => p.regex.test(texto) && (!p.evitar || !p.evitar.test(texto)))
    );
    if (achada) return achada.nome;
  }
  return null;
}

export const porNome = nome => {
  const alvo = simplificar(nome);
  if (!alvo) return undefined;
  return CATEGORIAS.find(c => simplificar(c.nome) === alvo);
};

export const icone = nome => porNome(nome)?.icone ?? "📦";

export const normalizarCategoria = categoria =>
  porNome(categoria)?.nome ?? categorizar(categoria) ?? "Outros";
