import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, dataHora, litros, hojeBrasilia } from "@/lib/formato";
import { calcularFechamento, carregarTanques, diaSemana, somarDias } from "@/lib/estoque";
import { salvarVendas } from "@/lib/acoes/estoque";
import { NOME_PAPEL_CONC, type EstadoConc } from "@/lib/viagens";
import { EstadoConciliacao } from "@/components/estados";
import { Formulario } from "@/components/formulario";
import { ExportarPlanilha } from "@/components/exportar-planilha";
import { HistoricoAlteracoes } from "@/components/historico";
import { ResultadoVenda } from "@/components/resultado-venda";
import { Celula, Secao, Tabela, Titulo, Vazio, estiloInput } from "@/components/ui";

type ConcComDescarga = {
  id: string;
  estado: EstadoConc;
  papel: string;
  exige_manifestacao: boolean;
  manifestacao_em: string | null;
  descargas: { data_hora_descarga: string; produto_id: string; descarga_destinos: { posto_id: string; volume_l: number }[] } | null;
};

export default async function FechamentoDia({ params, searchParams }: PageProps<"/estoque/[posto]/[data]">) {
  const { posto: postoId, data } = await params;
  const { medicao: medicaoConfirmada } = await searchParams;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) notFound();
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin" && usuario.papel !== "posto") redirect("/");
  const supabase = await criarClienteServidor();
  const { data: posto } = await supabase.from("postos").select("id, nome").eq("id", postoId).maybeSingle();
  if (!posto) notFound();
  const [{ data: produtos }, tanques, { data: concs }] = await Promise.all([
    supabase.from("produtos").select("id, nome"),
    carregarTanques(postoId),
    supabase
      .from("conciliacoes")
      .select("id, estado, papel, exige_manifestacao, manifestacao_em, descargas(data_hora_descarga, produto_id, descarga_destinos(posto_id, volume_l))")
      .eq("posto_id", postoId),
  ]);
  const nomeProduto = (id: string) => produtos?.find((p) => p.id === id)?.nome ?? "produto";
  const f = await calcularFechamento(postoId, data, tanques);
  const seguinte = somarDias(data, 1);
  const doDia = ((concs ?? []) as unknown as ConcComDescarga[]).filter(
    (c) => c.descargas && new Date(new Date(c.descargas.data_hora_descarga).getTime() - 3 * 3600e3).toISOString().slice(0, 10) === data,
  );
  const { data: vendasIds } = await supabase.from("estoque_vendas").select("id").eq("posto_id", postoId).eq("data", data);
  const linhas = f.linhas.filter((l) => l.inicial !== null || l.final !== null || l.descargas > 0 || l.informada !== null || tanques.some((t) => t.ativo && t.produto_id === l.produto_id));

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href={`/estoque/${postoId}`} className="text-blue-700 hover:underline">
          ← Estoque de {posto.nome}
        </Link>
      </p>
      <Titulo>
        Fechamento de {diaSemana(data)}, {fData(data)}
      </Titulo>
      {typeof medicaoConfirmada === "string" && (
        <p className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          Estoque de 00:00 de {fData(medicaoConfirmada)} confirmado. Agora confira as descargas recebidas em {fData(data)}, informe a venda do dia e faça a conciliação.
        </p>
      )}
      <div className="mb-4 flex gap-3 text-sm">
        <Link href={`/estoque/${postoId}/${somarDias(data, -1)}`} className="text-blue-700 hover:underline">
          ← dia anterior
        </Link>
        <Link href={`/estoque/${postoId}/${seguinte}`} className="text-blue-700 hover:underline">
          dia seguinte →
        </Link>
      </div>

      <Secao titulo="Cálculo por produto">
        <p className="mb-3 text-sm text-slate-600">
          Venda estimada = estoque às 00:00 de {fData(data)} + descargas recebidas no dia − estoque às 00:00 de {fData(seguinte)}. Os tanques do mesmo produto são somados.
        </p>
        <Tabela cabecalho={["Produto", `Estoque 00:00 de ${fData(data)}`, "+ Descargas do dia", `− Estoque 00:00 de ${fData(seguinte)}`, "= Venda estimada", "Venda informada", "Resultado"]}>
          {linhas.map((l) => (
            <tr key={l.produto_id}>
              <Celula className="font-medium">{nomeProduto(l.produto_id)}</Celula>
              <Celula>{l.inicial === null ? <span className="italic text-slate-400">sem estoque lançado</span> : litros(l.inicial)}</Celula>
              <Celula>
                {litros(l.descargas)}
                {l.qtdDescargas > 0 && <span className="block text-xs text-slate-500">{l.qtdDescargas} descarga(s)</span>}
              </Celula>
              <Celula>{l.final === null ? <span className="italic text-slate-400">sem estoque lançado</span> : litros(l.final)}</Celula>
              <Celula className="font-semibold">{l.estimada === null ? "—" : litros(l.estimada)}</Celula>
              <Celula>{l.informada === null ? <span className="italic text-slate-400">não informada</span> : litros(l.informada)}</Celula>
              <Celula>
                <ResultadoVenda diferenca={l.diferenca} />
              </Celula>
            </tr>
          ))}
        </Tabela>
        {(!f.inicial || !f.final) && (
          <p className="mt-3 text-sm text-amber-800">
            Para calcular, falta o estoque de 00:00 de{" "}
            {[!f.inicial && fData(data), !f.final && fData(seguinte)].filter(Boolean).join(" e ")}, que é lançado pelo administrador.{" "}
            {usuario.papel === "admin" && (
              <Link href={`/calculadora/${postoId}?data=${!f.final ? seguinte : data}`} className="font-medium underline">
                Lançar na calculadora
              </Link>
            )}
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">Sobra: ficou mais produto nos tanques do que a venda informada indica. Falta: ficou menos produto do que deveria.</p>
      </Secao>

      <Secao titulo={`Venda de ${fData(data)} informada pelo sistema do posto`}>
        {!linhas.length ? (
          <Vazio>Sem produtos para este posto.</Vazio>
        ) : (
          <Formulario acao={salvarVendas.bind(null, postoId, data)} textoBotao="Salvar vendas">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {linhas.map((l) => (
                <label key={l.produto_id} className="block">
                  <input type="hidden" name="produto" value={l.produto_id} />
                  <span className="text-sm font-medium text-slate-700">{nomeProduto(l.produto_id)} (L)</span>
                  <input name={`venda_${l.produto_id}`} aria-label={`Venda ${nomeProduto(l.produto_id)}`} inputMode="numeric" defaultValue={l.informada ?? ""} className={estiloInput} />
                </label>
              ))}
            </div>
            {f.vendasRegistradas && (
              <label className="block max-w-xl">
                <span className="text-sm font-medium text-slate-700">Motivo (obrigatório para corrigir uma venda já registrada)</span>
                <input name="motivo_alteracao" className={estiloInput} />
              </label>
            )}
          </Formulario>
        )}
      </Secao>

      <ExportarPlanilha postoId={postoId} anoAtual={Number(hojeBrasilia().slice(0, 4))} />

      <Secao titulo={`Descargas recebidas em ${fData(data)}: conciliação`}>
        {!doDia.length ? (
          <Vazio>Nenhuma descarga registrada pelos motoristas para este posto neste dia.</Vazio>
        ) : (
          <Tabela cabecalho={["Horário", "Produto", "Volume recebido", "Papel", "Estado", ""]}>
            {doDia.map((c) => (
              <tr key={c.id}>
                <Celula>{dataHora(c.descargas!.data_hora_descarga)}</Celula>
                <Celula>{nomeProduto(c.descargas!.produto_id)}</Celula>
                <Celula>{litros(c.descargas!.descarga_destinos.find((d) => d.posto_id === postoId)?.volume_l ?? 0)}</Celula>
                <Celula>{NOME_PAPEL_CONC[c.papel as keyof typeof NOME_PAPEL_CONC]}</Celula>
                <Celula>
                  <EstadoConciliacao estado={c.estado} />
                  {c.exige_manifestacao && !c.manifestacao_em && <span className="block text-xs font-medium text-red-700">manifestação obrigatória pendente</span>}
                </Celula>
                <Celula>
                  <Link href={`/conciliacao/${c.id}`} className="font-medium text-blue-700 hover:underline">
                    Conciliar
                  </Link>
                </Celula>
              </tr>
            ))}
          </Tabela>
        )}
      </Secao>

      {usuario.papel === "admin" && <HistoricoAlteracoes titulo="Histórico das vendas informadas" filtros={[{ tabela: "estoque_vendas", ids: (vendasIds ?? []).map((v) => v.id) }]} />}
    </div>
  );
}
