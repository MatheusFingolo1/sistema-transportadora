import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { data as fData, hojeBrasilia } from "@/lib/formato";
import { somarDias } from "@/lib/estoque";
import { MINIMO_PEDIDO, calcularCabeAmanha, textoCabeAmanha } from "@/lib/cabe-amanha";
import { CopiarTexto } from "@/components/copiar-texto";
import { Secao, Titulo, Vazio, estiloInput } from "@/components/ui";

const fmt = new Intl.NumberFormat("pt-BR");
const lit = (v: number) => `${fmt.format(v)} L`;
const ORIGEM: Record<string, string> = { calculadora: "", fixa: " (fixa)", descargas: " (descargas)", "sem venda": "", "sem chegada": "" };

export default async function CabeAmanha({ searchParams }: PageProps<"/calculadora/amanha">) {
  await exigirAdmin();
  const { data: dataParam } = await searchParams;
  const hoje = hojeBrasilia();
  const data = typeof dataParam === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) && dataParam <= somarDias(hoje, 7) ? dataParam : hoje;
  const postos = await calcularCabeAmanha(data);
  const texto = textoCabeAmanha(data, hoje, postos);
  const pendentes = postos.filter((p) => !p.lancado);

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/calculadora" className="text-blue-700 hover:underline">
          ← Calculadora de pedido
        </Link>
      </p>
      <Titulo>O que cabe amanhã</Titulo>
      <p className="mb-4 text-sm text-slate-600">
        Quanto cabe em cada posto na manhã de {fData(somarDias(data, 1))}: capacidade dos tanques − (estoque das 00:00 de {fData(data)} − venda do dia + chegada do
        dia). A venda vem da calculadora ou, se estiver vazia, da venda fixa. A chegada vem da calculadora ou, se estiver vazia, das descargas registradas no dia.
        Abaixo de {fmt.format(MINIMO_PEDIDO)} L aparece “-----”, com o valor entre parênteses.
      </p>

      <form className="mb-4 flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Estoque de</span>
          <input type="date" name="data" defaultValue={data} className={estiloInput} />
        </label>
        <button className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50">Abrir</button>
      </form>

      {pendentes.length > 0 && (
        <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Estoque de {fData(data)} ainda não lançado em: <strong>{pendentes.map((p) => p.nome).join(", ")}</strong>.{" "}
          {pendentes.map((p, i) => (
            <span key={p.id}>
              {i > 0 && " · "}
              <Link href={`/calculadora/${p.id}?data=${data}`} className="text-blue-700 underline">
                lançar {p.nome}
              </Link>
            </span>
          ))}
        </div>
      )}

      {!postos.length ? (
        <Vazio>Nenhum posto com tanques cadastrados.</Vazio>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_1fr]">
          <Secao titulo="Mensagem para copiar">
            <pre aria-label="Relatório cabe amanhã" className="mb-3 whitespace-pre-wrap rounded-md bg-slate-50 p-3 font-sans text-sm text-slate-800">
              {texto}
            </pre>
            <CopiarTexto texto={texto} rotulo="Copiar relatório" />
          </Secao>
          <Secao titulo="Detalhe das contas">
            <div className="space-y-4">
              {postos.map((p) => (
                <div key={p.id} data-posto={p.nome}>
                  <h3 className="mb-1 font-semibold text-slate-800">
                    <Link href={`/calculadora/${p.id}?data=${data}`} className="hover:underline">
                      {p.nome}
                    </Link>
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                          <th className="px-2 py-1">Produto</th>
                          <th className="px-2 py-1">Capacidade</th>
                          <th className="px-2 py-1">Estoque 00:00</th>
                          <th className="px-2 py-1">Venda</th>
                          <th className="px-2 py-1">Chegada</th>
                          <th className="px-2 py-1">Cabe amanhã</th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.linhas.map((l) => (
                          <tr key={l.produto} className="border-b border-slate-100">
                            <td className="px-2 py-1 font-medium">{l.produto}</td>
                            <td className="px-2 py-1">{lit(l.capacidade)}</td>
                            <td className="px-2 py-1">{l.estoque === null ? <span className="italic text-slate-400">não lançado</span> : lit(l.estoque)}</td>
                            <td className="px-2 py-1">{lit(l.venda) + ORIGEM[l.vendaOrigem]}</td>
                            <td className="px-2 py-1">{lit(l.chegada) + ORIGEM[l.chegadaOrigem]}</td>
                            <td className={`px-2 py-1 font-semibold ${l.cabe !== null && l.cabe < 0 ? "text-red-700" : ""}`}>
                              {l.cabe === null ? "—" : lit(l.cabe)}
                              {l.cabe !== null && l.cabe < 0 && <span className="block text-xs font-normal">passa da capacidade</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </Secao>
        </div>
      )}
    </div>
  );
}
