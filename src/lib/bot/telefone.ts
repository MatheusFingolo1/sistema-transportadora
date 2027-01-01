/**
 * Celular no formato usado pelo WhatsApp: só números, com 55 + DDD.
 * "(21) 99999-8888" -> "5521999998888". Inválido -> null.
 */
export function normalizarCelular(v: string): string | null {
  let d = v.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return /^55\d{10,11}$/.test(d) ? d : null;
}

/** Para comparar números do WhatsApp, que às vezes chegam sem o 9 do celular. */
export function variantesCelular(d: string): string[] {
  const set = new Set([d]);
  const m = d.match(/^55(\d{2})(\d{8,9})$/);
  if (m) {
    const [, ddd, num] = m;
    if (num.length === 8) set.add(`55${ddd}9${num}`);
    if (num.length === 9 && num.startsWith("9")) set.add(`55${ddd}${num.slice(1)}`);
  }
  return [...set];
}

/** "5521999998888" -> "(21) 99999-8888" */
export function formatarCelular(d: string | null | undefined) {
  const m = d?.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (d ?? "");
}
