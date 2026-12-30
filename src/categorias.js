// Edite esta lista para ensinar novas palavras ao bot.
// A ordem importa: a primeira categoria que casar vence.
export const CATEGORIAS = [
  { nome: "Delivery",     icone: "🛵", palavras: ["delivery", "ifood", "i food", "rappi", "ze delivery", "aiqfome", "pedi uma pizza", "pedi comida", "uaiqfome"] },
  { nome: "Compras",      icone: "🛍️", palavras: ["mercado livre", "shopee", "amazon", "roupa", "tenis", "sapato", "presente", "shopping", "loja", "online", "on-line"] },
  { nome: "Aluguel",      icone: "🏠", palavras: ["aluguel", "condominio", "iptu"] },
  { nome: "Contas",       icone: "🧾", palavras: ["luz", "energia", "agua", "internet", "celular", "telefone", "gas", "boleto"] },
  { nome: "Mercado",      icone: "🛒", palavras: ["mercado", "supermercado", "atacadao", "assai", "hortifruti", "feira", "acougue"] },
  { nome: "Alimentação",  icone: "🍽️", palavras: ["restaurante", "lanche", "almoco", "jantar", "padaria", "pizza", "cafe", "lanchonete"] },
  { nome: "Transporte",   icone: "🚗", palavras: ["uber", "99 pop", "taxi", "gasolina", "combustivel", "etanol", "posto", "onibus", "metro", "estacionamento", "pedagio", "oficina"] },
  { nome: "Saúde",        icone: "💊", palavras: ["farmacia", "remedio", "medico", "dentista", "consulta", "exame", "academia", "plano de saude"] },
  { nome: "Assinaturas",  icone: "📺", palavras: ["netflix", "spotify", "prime video", "disney", "youtube", "assinatura"] },
  { nome: "Lazer",        icone: "🎉", palavras: ["cinema", "show", "bar", "cerveja", "viagem", "hotel", "jogo", "festa", "eletronico"] },
  { nome: "Educação",     icone: "📚", palavras: ["curso", "faculdade", "escola", "livro", "mensalidade"] },
  { nome: "Outros",       icone: "📦", palavras: [] }
];

export const simplificar = texto =>
  String(texto ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const contem = (texto, palavra) => new RegExp(`\\b${palavra}(s|es)?\\b`).test(texto);

export function categorizar(...textos) {
  for (const texto of textos.map(simplificar)) {
    const achada = CATEGORIAS.find(c => c.palavras.some(p => contem(texto, p)));
    if (achada) return achada.nome;
  }
  return null;
}

export const porNome = nome =>
  CATEGORIAS.find(c => simplificar(c.nome) === simplificar(nome));

export const icone = nome => porNome(nome)?.icone ?? "📦";
