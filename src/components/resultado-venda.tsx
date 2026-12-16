import { L } from "@/lib/programacao";

/** Resultado da comparação: venda informada x venda estimada pelos estoques. */
export function ResultadoVenda({ diferenca }: { diferenca: number | null }) {
  if (diferenca === null) return <span className="text-xs italic text-slate-500">aguardando dados</span>;
  if (diferenca === 0)
    return <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-300">✔ Bateu</span>;
  return diferenca > 0 ? (
    <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">▲ Sobra de {L(diferenca)}</span>
  ) : (
    <span className="inline-flex rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-900 ring-1 ring-red-300">▼ Falta de {L(-diferenca)}</span>
  );
}
