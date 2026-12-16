import Link from "next/link";
import type { DescargaCompleta } from "@/lib/descargas";
import { data as fData, dataHora, litros } from "@/lib/formato";
import { NOME_TRATAMENTO } from "@/lib/programacao";
import { Celula, Dado, Etiqueta, Secao, Tabela } from "./ui";

/** Programado x informado pelo motorista, lado a lado, com as diferenças destacadas. */
export function ResumoDescarga({ r, linkViagem }: { r: DescargaCompleta; linkViagem?: boolean }) {
  const { descarga: d, nomes } = r;
  const n = (m: Record<string, string>, v: string | null | undefined) => (v && m[v]) || "não informado";
  return (
    <>
      <Secao titulo="Viagem">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Dado rotulo="Data da retirada">
            {linkViagem && r.viagem ? (
              <Link href={`/viagens/${r.viagem.id}`} className="text-blue-700 hover:underline">
                {fData(r.viagem.data_retirada)}
              </Link>
            ) : (
              fData(r.viagem?.data_retirada)
            )}
            {r.viagem?.ordem ? ` (${r.viagem.ordem}ª)` : ""}
          </Dado>
          <Dado rotulo="Motorista">{n(nomes.motoristas, r.viagem?.motorista_id)}</Dado>
          <Dado rotulo="Caminhão">{n(nomes.caminhoes, r.viagem?.caminhao_id)}</Dado>
          <Dado rotulo="Nº do pedido na base">{r.item?.numero_pedido ?? "não informado"}</Dado>
        </dl>
      </Secao>

      <Secao titulo="Programado x informado pelo motorista">
        <Tabela cabecalho={["", "Programado", "Informado pelo motorista"]}>
          <tr>
            <Celula className="font-medium">Base</Celula>
            <Celula>
              {n(nomes.bases, r.base?.base_id)} ({r.base?.horario_previsto?.slice(0, 5) ?? "—"})
            </Celula>
            <Celula>{n(nomes.bases, d.base_efetiva_id)}</Celula>
          </tr>
          <tr>
            <Celula className="font-medium">Posto indicado na nota</Celula>
            <Celula>{n(nomes.postos, r.entrega?.posto_nota_id)}</Celula>
            <Celula>{n(nomes.postos, d.posto_nota_id)}</Celula>
          </tr>
          <tr>
            <Celula className="font-medium">Produto</Celula>
            <Celula>{n(nomes.produtos, r.item?.produto_id)}</Celula>
            <Celula>{n(nomes.produtos, d.produto_id)}</Celula>
          </tr>
          <tr>
            <Celula className="font-medium">Posto(s) de descarga e volume</Celula>
            <Celula>
              {n(nomes.postos, r.destinoProgramado)}: {litros(r.item?.volume_l)}
              {r.entrega && !r.entrega.descarrega_no_posto_nota && r.entrega.tratamento && (
                <span className="block text-xs text-slate-600">
                  Tratamento previsto: {NOME_TRATAMENTO[r.entrega.tratamento as keyof typeof NOME_TRATAMENTO]}
                  {r.entrega.tratamento === "devolucao" &&
                    ` (posto ${n(nomes.postos, r.entrega.devolucao_posto_id)}, pedido original ${r.entrega.devolucao_pedido_original ?? "—"})`}
                </span>
              )}
            </Celula>
            <Celula>
              <ul>
                {r.destinos.map((x) => (
                  <li key={x.posto_id}>
                    {n(nomes.postos, x.posto_id)}: {litros(x.volume_l)}
                  </li>
                ))}
              </ul>
              <span className="text-xs text-slate-600">Total: {litros(r.totalDescarregado)}</span>
            </Celula>
          </tr>
          <tr>
            <Celula className="font-medium">Compartimento(s)</Celula>
            <Celula>{r.alocacoes.map((a) => `${a.compartimento_numero} (${litros(a.volume_l)})`).join(", ") || "não informado"}</Celula>
            <Celula>{d.compartimentos ?? "não informado"}</Celula>
          </tr>
          <tr>
            <Celula className="font-medium">Descarga</Celula>
            <Celula>—</Celula>
            <Celula>
              {d.parcial ? <Etiqueta tipo="alerta">Parcial</Etiqueta> : <Etiqueta tipo="real">Completa</Etiqueta>} em {dataHora(d.data_hora_descarga)}
            </Celula>
          </tr>
        </Tabela>
        {r.diferencas.length > 0 ? (
          <div className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200">
            <p className="font-semibold">Diferenças encontradas:</p>
            <ul className="list-disc pl-5">
              {r.diferencas.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">Sem diferenças em relação à programação.</p>
        )}
        {d.ocorrencias && (
          <p className="mt-3 text-sm">
            <strong>Ocorrências e observações do motorista:</strong> {d.ocorrencias}
          </p>
        )}
        <p className="mt-2 text-xs text-slate-500">Relatório enviado em {dataHora(d.registrado_em)}.</p>
      </Secao>
    </>
  );
}
