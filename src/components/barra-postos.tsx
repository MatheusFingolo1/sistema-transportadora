import Link from "next/link";

type PostoBarra = { id: string; nome: string; situacao: "lancado" | "pendente" | "sem-tanques" };

const COR: Record<PostoBarra["situacao"], string> = {
  lancado: "bg-emerald-500",
  pendente: "bg-amber-400",
  "sem-tanques": "bg-slate-300",
};

/** Barra para trocar de posto na calculadora, mantendo a data escolhida. */
export function BarraPostos({ postos, atual, data }: { postos: PostoBarra[]; atual: string; data: string }) {
  const i = postos.findIndex((p) => p.id === atual);
  const anterior = i > 0 ? postos[i - 1] : null;
  const proximo = i >= 0 && i < postos.length - 1 ? postos[i + 1] : null;
  const href = (id: string) => `/calculadora/${id}?data=${data}`;
  return (
    <nav className="mb-5 rounded-lg border border-slate-200 bg-white p-3 shadow-sm" aria-label="Trocar de posto" data-barra-postos>
      <div className="flex flex-wrap gap-1.5">
        {postos.map((p) => (
          <Link
            key={p.id}
            href={href(p.id)}
            aria-current={p.id === atual ? "page" : undefined}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${
              p.id === atual ? "bg-blue-700 font-semibold text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${COR[p.situacao]}`} aria-hidden />
            {p.nome}
          </Link>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          {anterior && (
            <Link href={href(anterior.id)} className="text-blue-700 hover:underline">
              ← {anterior.nome}
            </Link>
          )}
        </span>
        <span className="flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> estoque lançado nesta data
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> pendente
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-300" /> sem tanques
          </span>
        </span>
        <span>
          {proximo && (
            <Link href={href(proximo.id)} className="font-medium text-blue-700 hover:underline" data-proximo-posto>
              {proximo.nome} →
            </Link>
          )}
        </span>
      </div>
    </nav>
  );
}
