export const hojeBrasil = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export const reais = centavos =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const dataBR = data =>
  typeof data === "string" ? data.split("-").reverse().join("/") : "";

export function dataValida(texto) {
  if (typeof texto !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [ano, mes, dia] = texto.split("-").map(Number);
  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  return dt.getUTCFullYear() === ano && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === dia;
}

export const mesValido = texto =>
  typeof texto === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(texto);

export const mesDeslocado = (mes, delta) => {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, m - 1 + delta, 1)).toISOString().slice(0, 7);
};

export const porcento = (parte, total) => {
  const pct = Number.isFinite(total) && total > 0 ? (parte / total) * 100 : 0;
  return `${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
};

export const barra = (parte, total, tamanho = 10) => {
  if (!Number.isFinite(total) || total <= 0) return "▱".repeat(tamanho);
  const cheios = Math.max(0, Math.min(tamanho, Math.round((parte / total) * tamanho)));
  return "▰".repeat(cheios) + "▱".repeat(tamanho - cheios);
};

export const escapar = texto =>
  String(texto ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const LINHA = "━━━━━━━━━━━━━━";
