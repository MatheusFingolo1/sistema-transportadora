import Link from "next/link";
import type { ReactNode } from "react";

export function Titulo({ children, acoes }: { children: ReactNode; acoes?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold text-slate-900">{children}</h1>
      {acoes && <div className="flex gap-2">{acoes}</div>}
    </div>
  );
}

export function Secao({ titulo, children, acoes }: { titulo: string; children: ReactNode; acoes?: ReactNode }) {
  return (
    <section className="mb-6 rounded-lg border border-slate-200 border-t-2 border-t-[#0B2545] bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-800">{titulo}</h2>
        {acoes}
      </div>
      {children}
    </section>
  );
}

export function BotaoLink({ href, children, variante = "primario" }: { href: string; children: ReactNode; variante?: "primario" | "secundario" }) {
  const estilo =
    variante === "primario"
      ? "bg-blue-700 text-white hover:bg-blue-800"
      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50";
  return (
    <Link href={href} className={`inline-block rounded-md px-4 py-2 text-sm font-medium ${estilo}`}>
      {children}
    </Link>
  );
}

/**
 * Etiquetas que deixam claro a natureza do dado:
 * real (informado), calculado (feito pelo sistema), pendente, exemplo (demonstração),
 * alerta (precisa revisão), restrito (acesso limitado).
 */
const CORES = {
  real: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  calculado: "bg-sky-50 text-sky-800 ring-sky-200",
  pendente: "bg-amber-50 text-amber-800 ring-amber-200",
  exemplo: "bg-purple-50 text-purple-800 ring-purple-200",
  alerta: "bg-red-50 text-red-800 ring-red-200",
  neutro: "bg-slate-100 text-slate-700 ring-slate-200",
  restrito: "bg-slate-800 text-white ring-slate-800",
};
export type TipoEtiqueta = keyof typeof CORES;

export function Etiqueta({ tipo, children }: { tipo: TipoEtiqueta; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${CORES[tipo]}`}>
      {children}
    </span>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="text-sm italic text-slate-500">{children}</p>;
}

export function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{rotulo}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{children}</dd>
    </div>
  );
}

export function Tabela({ cabecalho, children }: { cabecalho: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50">
          <tr>
            {cabecalho.map((c) => (
              <th key={c} className="px-3 py-2 text-left font-medium text-slate-600">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Celula({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`px-3 py-2 align-top text-slate-800 ${className}`}>{children}</td>;
}

export const estiloInput =
  "mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600";

export function Campo({
  rotulo,
  nome,
  tipo = "text",
  padrao,
  obrigatorio,
  ajuda,
  placeholder,
  ...resto
}: {
  rotulo: string;
  nome: string;
  tipo?: string;
  padrao?: string | number | null;
  obrigatorio?: boolean;
  ajuda?: string;
  placeholder?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "name" | "defaultValue" | "required">) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">
        {rotulo}
        {obrigatorio && <span className="text-red-600"> *</span>}
      </span>
      <input
        type={tipo}
        name={nome}
        defaultValue={padrao ?? ""}
        required={obrigatorio}
        placeholder={placeholder}
        className={estiloInput}
        {...resto}
      />
      {ajuda && <span className="mt-1 block text-xs text-slate-500">{ajuda}</span>}
    </label>
  );
}

export function AreaTexto({ rotulo, nome, padrao }: { rotulo: string; nome: string; padrao?: string | null }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">{rotulo}</span>
      <textarea name={nome} defaultValue={padrao ?? ""} rows={3} className={estiloInput} />
    </label>
  );
}

export function Selecao({
  rotulo,
  nome,
  opcoes,
  padrao,
  obrigatorio,
  vazio,
}: {
  rotulo: string;
  nome: string;
  opcoes: { valor: string; texto: string }[];
  padrao?: string | null;
  obrigatorio?: boolean;
  vazio?: string;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">
        {rotulo}
        {obrigatorio && <span className="text-red-600"> *</span>}
      </span>
      <select name={nome} defaultValue={padrao ?? ""} required={obrigatorio} className={estiloInput}>
        {vazio !== undefined && <option value="">{vazio}</option>}
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </label>
  );
}
