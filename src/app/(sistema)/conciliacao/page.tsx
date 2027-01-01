import Link from "next/link";
import { redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { data as fData, hojeBrasilia, litros } from "@/lib/formato";
import { NOME_ESTADO_CONC, NOME_PAPEL_CONC, nomesPorIds, type EstadoConc } from "@/lib/viagens";
import { EstadoConciliacao } from "@/components/estados";
import { Celula, Etiqueta, Secao, Tabela, Titulo, Vazio, estiloInput } from "@/components/ui";

export default async function Conciliacoes({ searchParams }: PageProps<"/conciliacao">) {
  const usuario = await obterUsuario();
  if (usuario.papel === "motorista") redirect("/viagens");
  const { estado, ate } = await searchParams;
  const supabase = await criarClienteServidor();
  let consulta = supabase
    .from("conciliacoes")
    .select("id, descarga_id, posto_id, papel, data_solicitada, estado, exige_manifestacao, manifestacao_em, estoque_informado_em")
    .order("data_solicitada", { ascending: false })
    .limit(300);
  if (typeof estado === "string" && estado) consulta = consulta.eq("estado", estado);
  if (typeof ate === "string" && ate) consulta = consulta.lte("data_solicitada", ate);
  const { data } = await consulta;
  const concs = data ?? [];

  // Dados das descargas já filtradas pelas permissões acima
  const idsDescargas = [...new Set(concs.map((c) => c.descarga_id))];
  const { data: descargas } = idsDescargas.length
    ? await criarClienteAdmin().from("descargas").select("id, viagem_id, produto_id, posto_nota_id, parcial, data_hora_descarga, descarga_destinos(posto_id, volume_l)").in("id", idsDescargas)
    : { data: [] };
  const nomes = await nomesPorIds({
    postos: [...concs.map((c) => c.posto_id), ...(descargas ?? []).map((d) => d.posto_nota_id)],
    produtos: (descargas ?? []).map((d) => d.produto_id),
  });
  const hoje = hojeBrasilia();
  const contagem = (e: EstadoConc) => concs.filter((c) => c.estado === e).length;

  return (
    <div>
      <Titulo>Conciliação das descargas</Titulo>
      <div className="mb-4 flex flex-wrap gap-3 text-sm">
        {(Object.keys(NOME_ESTADO_CONC) as EstadoConc[]).map((e) => (
          <Link key={e} href={`/conciliacao?estado=${e}`} className="flex items-center gap-2 rounded-md bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50">
            <EstadoConciliacao estado={e} curto /> <strong>{contagem(e)}</strong>
          </Link>
        ))}
        <Link href="/conciliacao" className="rounded-md px-3 py-2 text-blue-700 hover:underline">
          ver todas
        </Link>
      </div>
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <label className="text-sm">
          Estado
          <select name="estado" defaultValue={typeof estado === "string" ? estado : ""} className={`${estiloInput} mt-0`}>
            <option value="">Todos</option>
            {Object.entries(NOME_ESTADO_CONC).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Solicitadas até
          <input type="date" name="ate" defaultValue={typeof ate === "string" ? ate : ""} className={`${estiloInput} mt-0`} />
        </label>
        <button className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm">Filtrar</button>
      </form>
      <Secao titulo="Solicitações">
        {!concs.length ? (
          <Vazio>Nenhuma solicitação de conciliação encontrada.</Vazio>
        ) : (
          <Tabela cabecalho={["Solicitada para", "Posto", "Papel", "Produto", "Posto da nota → recebido", "Providência", "Estado"]}>
            {concs.map((c) => {
              const d = (descargas ?? []).find((x) => x.id === c.descarga_id);
              const recebido = (d?.descarga_destinos ?? []).map((x: { posto_id: string; volume_l: number }) => `${nomes.postos[x.posto_id] ?? "—"} ${litros(x.volume_l)}`).join(", ");
              const falta = c.exige_manifestacao && !c.manifestacao_em;
              return (
                <tr key={c.id} className="hover:bg-slate-50">
                  <Celula>
                    <Link href={`/conciliacao/${c.id}`} className="font-medium text-blue-700 hover:underline">
                      {fData(c.data_solicitada)}
                    </Link>
                    {c.estado !== "concluida" && c.data_solicitada <= hoje && (
                      <span className="block">
                        <Etiqueta tipo="alerta">aguardando o escritório</Etiqueta>
                      </span>
                    )}
                  </Celula>
                  <Celula>{nomes.postos[c.posto_id] ?? "—"}</Celula>
                  <Celula>{NOME_PAPEL_CONC[c.papel as keyof typeof NOME_PAPEL_CONC]}</Celula>
                  <Celula>
                    {(d && nomes.produtos[d.produto_id]) || "—"}
                    {d?.parcial && " (parcial)"}
                  </Celula>
                  <Celula>
                    {(d && nomes.postos[d.posto_nota_id]) || "—"} → {recebido || "—"}
                  </Celula>
                  <Celula>
                    {falta ? (
                      <span className="font-medium text-red-700">Manifestação obrigatória do escritório do posto da nota</span>
                    ) : c.estado === "concluida" ? (
                      "Nenhuma"
                    ) : c.papel !== "nota" && !c.estoque_informado_em ? (
                      <span className="font-medium text-red-700">Informar estoque inicial, descarga e estoque final</span>
                    ) : (
                      "Confirmar ou explicar"
                    )}
                  </Celula>
                  <Celula>
                    <EstadoConciliacao estado={c.estado as EstadoConc} />
                  </Celula>
                </tr>
              );
            })}
          </Tabela>
        )}
      </Secao>
      <Secao titulo="Conciliação com o estoque diário dos postos">
        <p className="text-sm text-slate-600">
          A comparação das descargas com os relatórios diários de estoque ainda aguarda a definição das regras (tolerância, descargas que atravessam a meia-noite e relatórios
          enviados com atraso).
        </p>
      </Secao>
    </div>
  );
}
