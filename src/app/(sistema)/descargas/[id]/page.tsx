import Link from "next/link";
import { notFound } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData } from "@/lib/formato";
import { lerDescarga } from "@/lib/descargas";
import { NOME_PAPEL_CONC, type EstadoConc } from "@/lib/viagens";
import { Anexos } from "@/components/anexos";
import { EnviarFotoNota } from "@/components/enviar-foto-nota";
import { EstadoConciliacao } from "@/components/estados";
import { HistoricoAlteracoes } from "@/components/historico";
import { ResumoDescarga } from "@/components/resumo-descarga";
import { Celula, Secao, Tabela, Titulo } from "@/components/ui";

export default async function Descarga({ params, searchParams }: PageProps<"/descargas/[id]">) {
  const { id } = await params;
  const { novo } = await searchParams;
  const usuario = await obterUsuario();
  const r = await lerDescarga(id);
  if (!r) notFound();
  const supabase = await criarClienteServidor();
  const [{ data: concs }, { count: fotos }] = await Promise.all([
    supabase.from("conciliacoes").select("id, posto_id, papel, estado, data_solicitada, exige_manifestacao, manifestacao_em").eq("descarga_id", id),
    supabase.from("anexos").select("id", { count: "exact", head: true }).eq("entidade", "descarga").eq("entidade_id", id).is("removido_em", null),
  ]);
  const ehMotorista = usuario.papel === "motorista";
  const n = (v: string) => r.nomes.postos[v] ?? "posto";

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href={r.viagem ? `/viagens/${r.viagem.id}` : "/viagens"} className="text-blue-700 hover:underline">
          ← Voltar para a viagem
        </Link>
      </p>
      <Titulo>Relatório de descarga</Titulo>
      {novo && <p className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">Relatório enviado. Agora anexe a foto da nota fiscal.</p>}
      {!fotos && (
        <p className="mb-4 rounded-md bg-red-50 p-3 text-sm font-medium text-red-800 ring-1 ring-red-200">
          ● Foto da nota fiscal pendente{ehMotorista ? ": envie abaixo." : "."}
        </p>
      )}

      <ResumoDescarga r={r} linkViagem />

      <Anexos
        entidade="descarga"
        entidadeId={id}
        caminhoPagina={`/descargas/${id}`}
        titulo="Foto da nota fiscal"
        envio={ehMotorista ? <EnviarFotoNota descargaId={id} /> : null}
      />

      <Secao titulo="Solicitações de conciliação">
        <Tabela cabecalho={["Posto", "Papel", "Solicitada para", "Manifestação", "Estado"]}>
          {(concs ?? []).map((c) => (
            <tr key={c.id}>
              <Celula>
                {usuario.papel === "motorista" ? (
                  n(c.posto_id)
                ) : (
                  <Link href={`/conciliacao/${c.id}`} className="text-blue-700 hover:underline">
                    {n(c.posto_id)}
                  </Link>
                )}
              </Celula>
              <Celula>{NOME_PAPEL_CONC[c.papel as keyof typeof NOME_PAPEL_CONC]}</Celula>
              <Celula>{fData(c.data_solicitada)}</Celula>
              <Celula>{c.exige_manifestacao ? (c.manifestacao_em ? "registrada" : "obrigatória, pendente") : "não exigida"}</Celula>
              <Celula>
                <EstadoConciliacao estado={c.estado as EstadoConc} />
              </Celula>
            </tr>
          ))}
        </Tabela>
      </Secao>

      {usuario.papel === "admin" && (
        <HistoricoAlteracoes filtros={[{ tabela: "descargas", ids: [id] }, { tabela: "conciliacoes", ids: (concs ?? []).map((c) => c.id) }]} />
      )}
    </div>
  );
}
