export const NAO_INFORMADO = "não informado";

const numero = new Intl.NumberFormat("pt-BR");
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function litros(v: number | string | null | undefined) {
  if (v === null || v === undefined || v === "") return NAO_INFORMADO;
  return `${numero.format(Number(v))} L`;
}

export function km(v: number | string | null | undefined) {
  if (v === null || v === undefined || v === "") return NAO_INFORMADO;
  return `${numero.format(Number(v))} km`;
}

export function reais(v: number | string | null | undefined) {
  if (v === null || v === undefined || v === "") return NAO_INFORMADO;
  return moeda.format(Number(v));
}

export function texto(v: string | null | undefined) {
  return v && v.trim() ? v : NAO_INFORMADO;
}

/** Datas "AAAA-MM-DD" (sem fuso) exibidas como DD/MM/AAAA. */
export function data(v: string | null | undefined) {
  if (!v) return NAO_INFORMADO;
  const [a, m, d] = v.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function dataHora(v: string | null | undefined) {
  if (!v) return NAO_INFORMADO;
  return new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/** Lê um campo de formulário: texto vazio vira null. */
export function campo(form: FormData, nome: string): string | null {
  const v = form.get(nome);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}

/** Lê um número inteiro de formulário (aceita "25.000"). Retorna NaN se inválido. */
export function campoInteiro(form: FormData, nome: string): number | null {
  const v = campo(form, nome);
  if (v === null) return null;
  const limpo = v.replace(/\./g, "").replace(/\s/g, "").replace(/l$/i, "");
  return /^\d+$/.test(limpo) ? Number(limpo) : NaN;
}

/** Lê um número decimal de formulário (aceita "1.234,56" ou "1234.56"). */
export function campoDecimal(form: FormData, nome: string): number | null {
  const v = campo(form, nome);
  if (v === null) return null;
  const limpo = v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : NaN;
}

export type EstadoForm = { erro?: string; ok?: string; extra?: string } | undefined;

/** Data de hoje (AAAA-MM-DD) no horário de Brasília. */
export function hojeBrasilia() {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
