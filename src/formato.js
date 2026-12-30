export const hojeBrasil = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export const reais = centavos =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const dataBR = data => data.split("-").reverse().join("/");

export const porcento = (parte, total) =>
  `${(total ? (parte / total) * 100 : 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export const barra = (parte, total, tamanho = 10) => {
  const cheios = Math.max(0, Math.min(tamanho, Math.round((parte / total) * tamanho)));
  return "▰".repeat(cheios) + "▱".repeat(tamanho - cheios);
};

export const escapar = texto =>
  String(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const LINHA = "━━━━━━━━━━━━━━";
