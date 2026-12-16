import { Secao } from "./ui";

/** Botões para baixar a planilha de estoque e vendas do posto (ano atual e anterior). */
export function ExportarPlanilha({ postoId, anoAtual }: { postoId: string; anoAtual: number }) {
  return (
    <Secao titulo="Exportar planilha">
      <p className="text-sm text-slate-600">
        Baixa um arquivo do Excel com o estoque das 00:00, as vendas e as chegadas de produto, dia por dia, uma aba por mês. Só volumes, sem valores em dinheiro.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" data-exportar-planilha>
        {[anoAtual, anoAtual - 1].map((ano) => (
          <a key={ano} href={`/estoque/${postoId}/exportar?ano=${ano}`} download className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
            Baixar planilha {ano}
          </a>
        ))}
      </div>
    </Secao>
  );
}
