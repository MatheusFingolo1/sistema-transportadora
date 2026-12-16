import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, dataHora, hojeBrasilia, litros } from "@/lib/formato";
import { calcularFechamento, carregarTanques, diaSemana, estoqueEstimadoAtual, lerMedicao, somarDias } from "@/lib/estoque";
import { salvarMedicao } from "@/lib/acoes/estoque";
import { Formulario } from "@/components/formulario";
import { ExportarPlanilha } from "@/components/exportar-planilha";
import { ResultadoVenda } from "@/components/resultado-venda";
import { Celula, Etiqueta, Secao, Tabela, Titulo, Vazio, estiloInput } from "@/components/ui";

export default async function EstoquePosto({ params, searchParams }: PageProps<"/estoque/[posto]">) {
  const { posto: postoId } = await params;
  const { data: dataParam } = await searchParams;
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin" && usuario.papel !== "posto") redirect("/");
  const supabase = await criarClienteServidor();
  const { data: posto } = await supabase.from("postos").select("id, nome").eq("id", postoId).maybeSingle();
  if (!posto) notFound();
  const { data: produtos } = await supabase.from("produtos").select("id, nome");
  const nomeProduto = (id: string) => produtos?.find((p) => p.id === id)?.nome ?? "produto";

  const tanques = await carregarTanques(postoId);
  const ativos = tanques.filter((t) => t.ativo);
  const hoje = hojeBrasilia();
  const dataMedicao = typeof dataParam === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) && dataParam <= hoje ? dataParam : hoje;
  const [medicao, atual, ultimos] = await Promise.all([
    lerMedicao(postoId, dataMedicao),
    estoqueEstimadoAtual(postoId, tanques),
    Promise.all(Array.from({ length: 7 }, (_, i) => somarDias(hoje, -(i + 1))).map(async (d) => ({ data: d, f: await calcularFechamento(postoId, d, tanques) }))),
  ]);

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/estoque" className="text-blue-700 hover:underline">
          ← Estoque
        </Link>
      </p>
      <Titulo>Estoque: {posto.nome}</Titulo>

      {!ativos.length ? (
        <Secao titulo="Tanques">
          <Vazio>Este posto ainda não tem tanques cadastrados.</Vazio>
          {usuario.papel === "admin" && (
            <p className="mt-2 text-sm">
              <Link href={`/informacoes/postos/${postoId}#tanques`} className="text-blue-700 hover:underline">
                Cadastrar os tanques na ficha do posto
              </Link>
            </p>
          )}
        </Secao>
      ) : (
        <Secao titulo={`Medição dos tanques às 00:00 de ${fData(dataMedicao)} (${diaSemana(dataMedicao)})`}>
          <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
            <label>
              Outra data
              <input type="date" name="data" max={hoje} defaultValue={dataMedicao} className={`${estiloInput} mt-0`} />
            </label>
            <button className="rounded-md border border-slate-300 bg-white px-3 py-2">Abrir</button>
          </form>
          {medicao && (
            <p className="mb-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
              Medição já registrada em {dataHora(medicao.registrado_em)}. Para corrigir, altere os valores e informe o motivo.
            </p>
          )}
          <Formulario acao={salvarMedicao.bind(null, postoId)} textoBotao={medicao ? "Salvar correção" : "Confirmar medição"}>
            <input type="hidden" name="data" value={dataMedicao} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ativos.map((t) => (
                <label key={t.id} className="block rounded-md border border-slate-200 p-3">
                  <span className="text-sm font-semibold text-slate-800">
                    Tanque {t.numero}: {nomeProduto(t.produto_id)}
                  </span>
                  <span className="block text-xs text-slate-500">Capacidade máxima: {litros(t.capacidade_l)}</span>
                  <input
                    name={`tanque_${t.id}`}
                    aria-label={`Tanque ${t.numero}`}
                    inputMode="numeric"
                    required
                    placeholder="litros"
                    defaultValue={medicao?.tanques.find((x) => x.tanque_id === t.id)?.volume_l ?? ""}
                    className={estiloInput}
                  />
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Observações</span>
                <input name="observacoes" defaultValue={medicao?.observacoes ?? ""} className={estiloInput} />
              </label>
              {medicao && (
                <label className="block">
                  <span className="text-sm font-medium text-slate-700">Motivo da correção *</span>
                  <input name="motivo_alteracao" className={estiloInput} />
                </label>
              )}
            </div>
            <p className="text-xs text-slate-500">Depois de confirmar, você segue para o fechamento do dia anterior: descargas recebidas, venda informada e conciliação.</p>
          </Formulario>
        </Secao>
      )}

      {atual && (
        <Secao titulo="Estoque geral estimado agora (por produto)">
          <p className="mb-3 text-sm text-slate-600">
            Medição de 00:00 de {fData(atual.data)} somada às descargas confirmadas pelos motoristas depois disso. O motorista não informa o tanque, por isso a soma é feita por produto.
          </p>
          <Tabela cabecalho={["Produto", "Medido às 00:00", "Descargas depois", "Estoque estimado", "Capacidade dos tanques"]}>
            {atual.linhas.map((l) => (
              <tr key={l.produto_id}>
                <Celula>{nomeProduto(l.produto_id)}</Celula>
                <Celula>{litros(l.medido)}</Celula>
                <Celula>{litros(l.descargas)}</Celula>
                <Celula className="font-semibold">
                  {litros(l.estimado)} {l.capacidade > 0 && l.estimado > l.capacidade && <Etiqueta tipo="alerta">passa da capacidade</Etiqueta>}
                </Celula>
                <Celula>{litros(l.capacidade)}</Celula>
              </tr>
            ))}
          </Tabela>
        </Secao>
      )}

      <Secao titulo="Fechamento dos últimos dias">
        <Tabela cabecalho={["Dia da venda", "Produto", "Venda estimada", "Venda informada", "Resultado"]}>
          {ultimos.flatMap(({ data: d, f }) => {
            const linhas = f.linhas.filter((l) => l.inicial !== null || l.final !== null || l.descargas > 0 || l.informada !== null);
            if (!linhas.length)
              return [
                <tr key={d}>
                  <Celula>
                    <Link href={`/estoque/${postoId}/${d}`} className="text-blue-700 hover:underline">
                      {fData(d)} ({diaSemana(d)})
                    </Link>
                  </Celula>
                  <Celula className="italic text-slate-400">sem medições</Celula>
                  <Celula>—</Celula>
                  <Celula>—</Celula>
                  <Celula>—</Celula>
                </tr>,
              ];
            return linhas.map((l, i) => (
              <tr key={`${d}-${l.produto_id}`}>
                <Celula>
                  {i === 0 && (
                    <Link href={`/estoque/${postoId}/${d}`} className="text-blue-700 hover:underline">
                      {fData(d)} ({diaSemana(d)})
                    </Link>
                  )}
                </Celula>
                <Celula>{nomeProduto(l.produto_id)}</Celula>
                <Celula>{l.estimada === null ? <span className="italic text-slate-400">falta medição</span> : litros(l.estimada)}</Celula>
                <Celula>{l.informada === null ? <span className="italic text-slate-400">não informada</span> : litros(l.informada)}</Celula>
                <Celula>
                  <ResultadoVenda diferenca={l.diferenca} />
                </Celula>
              </tr>
            ));
          })}
        </Tabela>
      </Secao>

      <ExportarPlanilha postoId={postoId} anoAtual={Number(hoje.slice(0, 4))} />
    </div>
  );
}
